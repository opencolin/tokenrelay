import { relayEnv } from "../env.js";
import http, { type IncomingMessage, type ServerResponse, type Server } from "node:http";
import { once } from "node:events";
import { statSync } from "node:fs";
import { writeFile, unlink, mkdir } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { VERSION } from "../version.js";
import { CLAUDE_LOCAL_PROXY_HOST } from "../claude/defaults.js";
import {
  RequestBodyTooLargeError,
  constantTimeEqual,
  extractToken,
  isAuthorized,
  readJsonBody,
  requestPath,
  writeJson,
} from "../http-util.js";
import { INTERNAL_AUTH_HEADER, localProxyAuthToken } from "./local-auth.js";
import { handleProxyRequest } from "../claude/proxy.js";
import { writeAnthropicError, isNebiusApiError } from "../claude/nebius-call.js";
import { handleCodexProxyRequest, writeOpenAIError } from "../codex/proxy.js";
import { readAppRegistration } from "./app-registration.js";
import { tokenrelayHome } from "../paths.js";
import { AsyncLocalStorage } from "node:async_hooks";
import {
  hasCatalogFor,
  providerForBaseUrl,
  setProviderScopeResolver,
  type ProviderId,
} from "@tokenrelay/models";
import { initModelCatalog } from "../model-catalog-init.js";
import {
  sessions as defaultSessions,
  SessionRegistry,
  buildSession,
  toPublicSessionView,
  type RegisterSessionRequest,
  type SessionState,
  type UsageReportRequest,
  isProxiedAgent,
} from "./state.js";

/** Active registry - runDaemon may override this with an injected one. */
let activeSessions: SessionRegistry = defaultSessions;

export const DEFAULT_DAEMON_PORT = 7979; // nemocode uses 7878; keep both installable side by side

/** How often the daemon sweeps for sessions whose launcher has died. */
const SESSION_REAP_INTERVAL_MS = 30_000;

// Static route patterns, hoisted so they're compiled once rather than
// re-allocated on every request (the /v1/* hot path evaluates them first).
const COST_ROUTE = /^\/internal\/sessions\/([^/]+)\/cost$/;
const PID_ROUTE = /^\/internal\/sessions\/([^/]+)\/pid$/;
const USAGE_ROUTE = /^\/internal\/sessions\/([^/]+)\/usage$/;
const SESSION_ROUTE = /^\/internal\/sessions\/([^/]+)$/;
const RUNNING_DAEMON_IDENTITY = daemonIdentityAtStartup();

export type DaemonHealth = {
  ok: true;
  pid: number;
  version: string;
  home: string | null;
  scriptPath: string | null;
  scriptSize: number | null;
  scriptMtimeMs: number | null;
  activeSessionCount: number;
};

/**
 * Where the launcher and daemon agree the daemon's pid file lives. Honors
 * `TOKENRELAY_HOME` (matching autoupdate.ts/install.sh's install dir) so a
 * user with a custom install home keeps the pid file alongside the bundle.
 */
export function daemonPidPath(home = tokenrelayHome()): string {
  return path.join(home, "daemon.pid");
}

export function resolveDaemonPort(): number {
  const raw = relayEnv("PORT");
  const parsed = raw ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_DAEMON_PORT;
}

export function daemonUrl(port = resolveDaemonPort()): string {
  return `http://${CLAUDE_LOCAL_PROXY_HOST}:${port}`;
}

type DaemonOptions = {
  debug?: boolean;
  /**
   * Injected session registry - defaults to the process-wide singleton. Tests
   * pass a fresh registry to exercise the lifecycle in isolation rather than
   * booting a real daemon process (#5: the interface is the test surface).
   */
  sessions?: SessionRegistry;
};

/**
 * Bind the daemon server to its fixed port. If the port is already in use,
 * it's almost always a concurrent-spawn race: another launcher already brought
 * a healthy daemon up on this port. In that case exit 0 silently so only one
 * daemon survives. If the squatter isn't a healthy daemon, exit 1 with a clear
 * message (we don't try to kill the other process).
 */
async function listenOrExitOnRace(server: Server, port: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const onError = (err: NodeJS.ErrnoException) => {
      if (err.code === "EADDRINUSE") {
        // Don't reject here; handle the race after removing the listener.
        server.removeListener("error", onError);
        void probeHealthz(port).then((healthy) => {
          if (healthy) {
            process.exit(0);
          }
          process.stderr.write(`[relay daemon] port ${port} in use by a non-daemon process.\n`);
          process.exit(1);
        });
        return;
      }
      server.removeListener("error", onError);
      reject(err);
    };
    server.once("error", onError);
    server.listen(port, CLAUDE_LOCAL_PROXY_HOST, () => {
      server.removeListener("error", onError);
      resolve();
    });
  });
}

/**
 * Render an error from the daemon's top-level catch-all in the wire format the
 * requesting client actually speaks. Anthropic errors get the Anthropic shape;
 * Codex (Responses API) errors get the OpenAI shape; unknown agents default to
 * Anthropic (the original behavior) so we never regress the Claude path.
 *
 * This closes the cross-seam leak where Codex errors were always rendered as
 * Anthropic errors because the catch-all imported `isNebiusApiError` +
 * `writeAnthropicError` only from the Claude tree (see codex/proxy.ts for the
 * Codex-owned `writeOpenAIError`, which the old path never reached).
 */
export function renderDaemonError(
  res: ServerResponse,
  err: unknown,
  agent: string | undefined,
): void {
  // An oversized body is the caller's fault, not an upstream failure - report
  // it as 413 in the client's own wire format rather than a generic 500.
  const tooLarge = err instanceof RequestBodyTooLargeError;
  if (agent === "codex" || agent === "codex-app") {
    if (tooLarge) {
      writeOpenAIError(res, 413, "invalid_request_error", err.message);
      return;
    }
    if (isNebiusApiError(err)) {
      writeOpenAIError(res, err.anthropicStatus, err.anthropicType, err.message);
      return;
    }
    writeOpenAIError(res, 500, "api_error", err instanceof Error ? err.message : String(err));
    return;
  }
  if (tooLarge) {
    writeAnthropicError(res, 413, "invalid_request_error", err.message);
    return;
  }
  if (isNebiusApiError(err)) {
    writeAnthropicError(res, err.anthropicStatus, err.anthropicType, err.message);
    return;
  }
  writeAnthropicError(res, 500, "api_error", err instanceof Error ? err.message : String(err));
}

/**
 * Run the shared, persistent proxy daemon. One process serves every
 * `relay claude` session: each registers its token + credentials at
 * `POST /internal/sessions`, and the daemon resolves every `/v1/*` request to
 * that session (and its CostTracker) by the presented Bearer token. Runs
 * forever - the http server keeps the event loop alive - until SIGTERM/SIGINT.
 */
// One daemon serves sessions on different providers at once, so "the active
// catalog" is per request: each proxied request runs inside this scope and the
// catalog getters read the provider of the session that owns it.
const providerScope = new AsyncLocalStorage<ProviderId>();

/**
 * Load a session's provider catalog (shared per provider). Nebius and AIsa
 * have a bundled snapshot, so theirs refreshes in the background. Any other
 * provider has none: the request waits for its list, which is a disk read
 * once the CLI that started the session has cached it.
 */
async function loadSessionCatalog(session: {
  baseUrl: string;
  apiKey: string;
}): Promise<ProviderId> {
  const provider = providerForBaseUrl(session.baseUrl);
  if (!hasCatalogFor(provider)) {
    await initModelCatalog({ home: os.homedir(), provider, apiKey: session.apiKey });
  } else if (provider !== "nebius") {
    void initModelCatalog({ home: os.homedir(), provider, apiKey: session.apiKey });
  }
  return provider;
}

export async function runDaemon(options: DaemonOptions = {}): Promise<void> {
  const port = resolveDaemonPort();
  const debug = options.debug ?? relayEnv("DEBUG") === "1";
  setProviderScopeResolver(() => providerScope.getStore());
  activeSessions = options.sessions ?? defaultSessions;
  const restored = await activeSessions.restorePersisted();

  const server = http.createServer((req, res) => {
    // Per-request agent context: handleDaemonRequest sets this so the catch-all
    // renders errors in the wire format the client actually speaks. Without it,
    // Codex (Responses API) errors were being mis-rendered as Anthropic errors.
    //
    // This binding MUST stay inside the connection callback. One daemon serves
    // every session concurrently, so a single `let` hoisted to runDaemon's
    // scope is shared mutable state: a Codex request landing between a Claude
    // request's dispatch and its throw would flip the variable and render that
    // Claude error in the OpenAI shape - reintroducing the exact cross-seam
    // leak renderDaemonError exists to fix. One closure per request, no race.
    let requestAgent: string | undefined;
    handleDaemonRequest(req, res, {
      debug,
      setAgent: (a) => {
        requestAgent = a;
      },
    }).catch((err: unknown) => {
      renderDaemonError(res, err, requestAgent);
    });
  });

  await listenOrExitOnRace(server, port);

  // Refresh the live Nebius model catalog (modality, pricing, context) in the
  // background AFTER the socket is open. The daemon serves immediately from the
  // bundled snapshot; the live list swaps in when the fetch lands. This must
  // NOT block listen - a slow catalog fetch would otherwise push daemon-ready
  // past the launcher's health-poll timeout and the client would see
  // "error sending request for url". Best-effort: never throws.
  void initModelCatalog({ home: os.homedir() }).then(() => {
    if (debug) {
      process.stderr.write(`[relay daemon] model catalog loaded.\n`);
    }
  });

  await mkdir(path.dirname(daemonPidPath()), { recursive: true });
  await writeFile(daemonPidPath(), `${process.pid}\n`, { encoding: "utf8" });
  if (debug) {
    process.stderr.write(`[relay daemon] listening: ${daemonUrl(port)} (pid ${process.pid})\n`);
    if (restored > 0) {
      process.stderr.write(`[relay daemon] restored ${restored} active session(s).\n`);
    }
  }

  let closing = false;
  // Periodically reap sessions whose launcher (claude child) has died without
  // deregistering - e.g. the launcher was kill -9'd. Keeps the registry from
  // growing without bound over the daemon's lifetime.
  const reaper = setInterval(() => {
    const removed = activeSessions.reapDead();
    if (debug && removed > 0) {
      process.stderr.write(`[relay daemon] reaped ${removed} dead session(s).\n`);
    }
  }, SESSION_REAP_INTERVAL_MS);
  reaper.unref();

  const shutdown = async (signal: NodeJS.Signals) => {
    if (closing) {
      return;
    }
    closing = true;
    clearInterval(reaper);
    if (debug) {
      process.stderr.write(`[relay daemon] ${signal} - shutting down.\n`);
    }
    activeSessions.closeStore();
    server.close();
    try {
      await unlink(daemonPidPath());
    } catch {
      // pid file already gone; fine.
    }
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);

  // Keep the process alive for the lifetime of the server. `server.listen`
  // already does this, but be explicit: the daemon must never fall through.
  await once(server, "close");
}

type DaemonRequestOptions = {
  debug: boolean;
  /** Receives the resolved session agent so the catch-all can render errors in
   * the matching wire format (Anthropic vs OpenAI Responses). */
  setAgent?: (agent: string | undefined) => void;
};

async function handleDaemonRequest(
  req: IncomingMessage,
  res: ServerResponse,
  opts: DaemonRequestOptions,
): Promise<void> {
  const path_ = requestPath(req);
  if (opts.debug) {
    process.stderr.write(`[relay daemon] ${req.method} ${path_}\n`);
  }

  // Unauthenticated liveness + health (must work before any session exists).
  if (req.method === "HEAD" && path_ === "/") {
    res.writeHead(200);
    res.end();
    return;
  }
  if (req.method === "GET" && path_ === "/healthz") {
    writeJson(res, 200, {
      ok: true,
      pid: process.pid,
      version: VERSION,
      home: tokenrelayHome(),
      scriptPath: RUNNING_DAEMON_IDENTITY.scriptPath,
      scriptSize: RUNNING_DAEMON_IDENTITY.scriptSize,
      scriptMtimeMs: RUNNING_DAEMON_IDENTITY.scriptMtimeMs,
      activeSessionCount: activeSessions.size,
    } satisfies DaemonHealth);
    return;
  }

  if (req.method === "GET" && path_ === "/") {
    writeJson(res, 200, {
      ok: true,
      service: "relay daemon",
      version: VERSION,
      activeSessionCount: activeSessions.size,
    });
    return;
  }

  // Internal session-management endpoints. Loopback binding alone is not the
  // boundary: every process on the machine can reach loopback, and an
  // unauthenticated POST /internal/sessions let any of them register no-pid
  // sessions until the MAX_NO_PID_SESSIONS cap evicted the persistent
  // codex-app session (see enforceNoPidSessionLimit in state.ts). Gate the
  // whole prefix on the shared local-proxy token, which lives in a 0600 file
  // only the install's owner can read.
  if (path_.startsWith("/internal/")) {
    if (!(await isInternalCallerAuthorized(req))) {
      writeAnthropicError(res, 401, "authentication_error", "Unauthorized internal request.");
      return;
    }
  }

  if (path_ === "/internal/sessions") {
    if (req.method === "POST") {
      await registerSession(req, res);
      return;
    }
    if (req.method === "GET") {
      // Return only an aggregate count + per-session metadata, NOT the session
      // tokens: the token is the only secret gating a session's /v1/* requests
      // (it authorizes billing against that session's Nebius apiKey), so
      // publishing it here would let any local loopback process harvest a
      // victim's token and impersonate their session. Local callers only need
      // the count + agent/modelLabel/started; per-session detail
      // (cost/delete/usage) is keyed by a token only the owning launcher knows.
      writeJson(res, 200, {
        count: activeSessions.size,
        sessions: activeSessions.list().map(toPublicSessionView),
      });
      return;
    }
    writeAnthropicError(res, 405, "method_not_allowed", `Unsupported method ${req.method ?? ""}`);
    return;
  }

  const costMatch = path_.match(COST_ROUTE);
  if (costMatch && req.method === "GET") {
    const state = activeSessions.get(decodeURIComponent(costMatch[1] as string));
    if (!state) {
      writeAnthropicError(res, 404, "not_found_error", "Unknown session token.");
      return;
    }
    writeJson(res, 200, {
      summary: state.costTracker.summarize(),
      totals: state.costTracker.totals,
      totalsByModel: state.costTracker.totalsByModel,
      ...(state.proxyPerf !== undefined ? { proxyPerf: state.proxyPerf } : {}),
    });
    return;
  }

  const usageMatch = path_.match(USAGE_ROUTE);
  if (usageMatch && req.method === "POST") {
    const state = activeSessions.get(decodeURIComponent(usageMatch[1] as string));
    if (!state) {
      writeAnthropicError(res, 404, "not_found_error", "Unknown session token.");
      return;
    }
    const body = (await readJsonBody(req)) as UsageReportRequest;
    const promptTokens = typeof body?.promptTokens === "number" ? body.promptTokens : 0;
    const completionTokens = typeof body?.completionTokens === "number" ? body.completionTokens : 0;
    const cachedTokens = typeof body?.cachedTokens === "number" ? body.cachedTokens : 0;
    // Self-reported cost (e.g. OpenCode at exit, which goes direct to Nebius
    // and so isn't accounted by the proxy path). Account once against this
    // session's tracker so the cost endpoint shows it uniformly.
    if (promptTokens > 0 || completionTokens > 0) {
      state.costTracker.addUsage(
        promptTokens,
        cachedTokens,
        completionTokens,
        state.modelDefinition,
      );
    }
    if (typeof body?.summary === "string" && body.summary) {
      state.costTracker.setExternalSummary(body.summary);
    }
    activeSessions.updateUsage(
      state.token,
      typeof body?.summary === "string" && body.summary ? body.summary : undefined,
    );
    writeJson(res, 200, { ok: true });
    return;
  }

  const pidMatch = path_.match(PID_ROUTE);
  if (pidMatch && req.method === "POST") {
    const token = decodeURIComponent(pidMatch[1] as string);
    const state = activeSessions.get(token);
    if (!state) {
      writeAnthropicError(res, 404, "not_found_error", "Unknown session token.");
      return;
    }
    const body = (await readJsonBody(req)) as { pid?: number };
    if (typeof body?.pid === "number") {
      activeSessions.updatePid(token, body.pid);
    }
    writeJson(res, 200, { ok: true });
    return;
  }

  const deleteMatch = path_.match(SESSION_ROUTE);
  if (deleteMatch && req.method === "DELETE") {
    const removed = activeSessions.delete(decodeURIComponent(deleteMatch[1] as string));
    writeJson(res, removed ? 200 : 404, removed ? { ok: true } : { ok: false });
    return;
  }

  // Everything below is a proxied-agent-facing request that must belong to a
  // session. Self-reporting agents (OpenCode) never send traffic here - they go
  // direct to Nebius - so a request carrying their token is a
  // misconfiguration; refuse it clearly.
  const sessionRoute = localSessionRoute(req, path_);
  const token = sessionRoute?.token ?? extractToken(req);
  let session = token !== undefined ? activeSessions.get(token) : undefined;
  if (session === undefined && token !== undefined) {
    session = await restoreAppSession(token);
  }
  if (!session) {
    writeAnthropicError(res, 401, "authentication_error", "Unauthorized local proxy request.");
    return;
  }
  // Surface the agent to the catch-all BEFORE dispatch, so a throw from either
  // proxy handler is rendered in the client's own wire format.
  opts.setAgent?.(session.agent);
  if (!isProxiedAgent(session.agent) || session.options === undefined) {
    writeAnthropicError(
      res,
      404,
      "not_found_error",
      `This session's agent (${session.agent}) is not proxied by the daemon.`,
    );
    return;
  }

  // The secret session-URL path token already authenticated this request, but
  // the proxy handlers re-check the Authorization header against the session's
  // authToken. Claude Code 2.1.197+ overrides ANTHROPIC_AUTH_TOKEN with the
  // user's claude.ai OAuth token when they are logged in, so rewrite the header
  // to the expected token (this also keeps the OAuth credential out of any
  // downstream logging).
  if (sessionRoute !== undefined) {
    req.headers.authorization = `Bearer ${session.options.authToken}`;
    delete req.headers["x-api-key"];
  }

  if (session.agent === "codex" || session.agent === "codex-app") {
    const options = session.options;
    try {
      await providerScope.run(await loadSessionCatalog(session), () =>
        handleCodexProxyRequest(req, res, options),
      );
    } finally {
      sessionRoute?.restore();
    }
    return;
  }

  // Delegate to the Claude proxy request handler with this session's options
  // (its authToken + CostTracker + model fields), so every downstream function
  // keeps working unchanged.
  try {
    const options = session.options;
    await providerScope.run(await loadSessionCatalog(session), () =>
      handleProxyRequest(req, res, options),
    );
  } finally {
    sessionRoute?.restore();
  }
}

/**
 * Whether a caller may use the `/internal/*` control plane.
 *
 * The credential is the same local-proxy token the launcher already mints in
 * a 0600 file under the tokenrelay home, so "authorized" means "can read that
 * file" - the install's owner. Compared in constant time via `isAuthorized`,
 * which also accepts it as a Bearer/x-api-key value.
 *
 * Fails CLOSED when the token file cannot be read: if the daemon has no
 * credential to check against, it has no way to tell the owner apart from any
 * other local process, and the safe answer is to refuse.
 */
async function isInternalCallerAuthorized(req: IncomingMessage): Promise<boolean> {
  let expected: string;
  try {
    expected = await localProxyAuthToken();
  } catch {
    return false;
  }
  if (!expected) {
    return false;
  }
  const presented = req.headers[INTERNAL_AUTH_HEADER];
  if (typeof presented === "string" && constantTimeEqual(presented, expected)) {
    return true;
  }
  return isAuthorized(req, expected);
}

/**
 * Re-register the persistent codex-app session from its on-disk registration.
 * The Codex desktop app holds the stable local-proxy token in its config with
 * no launcher process alive to re-register when this daemon loses the session
 * (restart, idle reap, kill -9). Without this fallback every request from the
 * app 401s until the user re-runs `relay codex-app`.
 */
async function restoreAppSession(token: string): Promise<SessionState | undefined> {
  const registration = await readAppRegistration();
  if (registration === undefined || registration.token !== token) {
    return undefined;
  }
  const state = buildSession(registration);
  activeSessions.register(state);
  return state;
}

function localSessionRoute(
  req: IncomingMessage,
  path_: string,
): { token: string; restore: () => void } | undefined {
  const match = path_.match(/^\/session\/([^/]+)(\/.*)$/);
  if (!match) {
    return undefined;
  }
  const originalUrl = req.url;
  const url = new URL(req.url ?? path_, "http://127.0.0.1");
  url.pathname = match[2] as string;
  req.url = `${url.pathname}${url.search}`;
  return {
    token: decodeURIComponent(match[1] as string),
    restore: () => {
      req.url = originalUrl;
    },
  };
}
async function registerSession(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = (await readJsonBody(req)) as RegisterSessionRequest;
  // Agent-neutral core: every session needs a non-empty token + apiKey, a
  // modelDefinition (for CostTracker pricing), and a display modelLabel.
  const coreMissing =
    !body ||
    typeof body.token !== "string" ||
    !body.token ||
    typeof body.apiKey !== "string" ||
    !body.apiKey ||
    typeof body.modelLabel !== "string" ||
    !body.modelLabel ||
    typeof body.modelDefinition !== "object" ||
    body.modelDefinition === null;
  if (coreMissing) {
    writeAnthropicError(
      res,
      400,
      "invalid_request_error",
      "Malformed register body: requires token, apiKey, modelLabel, modelDefinition.",
    );
    return;
  }
  // Proxied agents (Claude) also need the model alias fields for the proxy's
  // model menu + per-request routing. Self-reporting agents (OpenCode) don't.
  const agent = body.agent ?? "claude";
  if (isProxiedAgent(agent)) {
    const proxyMissing =
      typeof body.modelId !== "string" ||
      !body.modelId ||
      typeof body.targetModelId !== "string" ||
      !body.targetModelId;
    if (proxyMissing) {
      writeAnthropicError(
        res,
        400,
        "invalid_request_error",
        `Agent "${agent}" is proxied and requires modelId + targetModelId.`,
      );
      return;
    }
  }
  const state = buildSession(body);
  activeSessions.register(state);
  writeJson(res, 200, {
    ok: true,
    session: {
      agent: state.agent,
      modelLabel: state.modelLabel,
      ...(state.pid !== undefined ? { pid: state.pid } : {}),
      startedAt: state.startedAt,
    },
  });
}

/**
 * Best-effort health probe. Exported so the launcher (`launch.ts`) can reuse
 * it. Resolves false on any failure (refused, timeout, non-200) rather than
 * rejecting.
 */
export async function probeHealthz(port: number): Promise<boolean> {
  return (await probeDaemonHealth(port)) !== undefined;
}

export async function probeDaemonHealth(port: number): Promise<DaemonHealth | undefined> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 300);
    const response = await fetch(`${daemonUrl(port)}/healthz`, { signal: controller.signal });
    clearTimeout(timer);
    if (!response.ok) {
      return undefined;
    }
    const body = (await response.json().catch(() => undefined)) as
      | Partial<DaemonHealth>
      | undefined;
    if (body?.ok !== true) {
      return undefined;
    }
    return {
      ok: true,
      pid: typeof body.pid === "number" ? body.pid : 0,
      version: typeof body.version === "string" ? body.version : "",
      home: typeof body.home === "string" ? body.home : null,
      scriptPath: typeof body.scriptPath === "string" ? body.scriptPath : null,
      scriptSize: typeof body.scriptSize === "number" ? body.scriptSize : null,
      scriptMtimeMs: typeof body.scriptMtimeMs === "number" ? body.scriptMtimeMs : null,
      activeSessionCount:
        typeof body.activeSessionCount === "number" ? body.activeSessionCount : -1,
    };
  } catch {
    return undefined;
  }
}

function daemonIdentityAtStartup(): Pick<
  DaemonHealth,
  "scriptPath" | "scriptSize" | "scriptMtimeMs"
> {
  const scriptPath = process.argv[1] ? path.resolve(process.argv[1]) : null;
  if (!scriptPath) {
    return { scriptPath: null, scriptSize: null, scriptMtimeMs: null };
  }
  try {
    const stat = statSync(scriptPath);
    return { scriptPath, scriptSize: stat.size, scriptMtimeMs: stat.mtimeMs };
  } catch {
    return { scriptPath, scriptSize: null, scriptMtimeMs: null };
  }
}
