import { relayEnv } from "./env.js";
import { randomUUID } from "node:crypto";
import {
  findModelById,
  markReasoningEffortRejected,
  type ModelDefinition,
  getActiveProviderId,
  type ProviderId,
} from "@tokenrelay/models";
import { resolveNebiusBaseUrl } from "./nebius-core.js";
import { backoffMs, parseRetryAfter, sleep } from "./nebius-retry.js";
import { persistRequestDiagnostic } from "./request-diagnostics.js";
import {
  CONTEXT_FIT_MAX_ATTEMPTS,
  applyContextFit,
  emitContextTrimAlarm,
  jsonByteLength,
  newContextFitState,
  parseNebiusContextLengthMaxTokens,
} from "./context-fit.js";
import type { ContextTrimTelemetryInfo } from "./telemetry.js";

/**
 * The deep Nebius HTTP client - one place for the POST /chat/completions
 * retry loop that used to be copy-pasted three times (claude/nebius-call.ts,
 * claude/stream.ts:postNebiusStream, codex/nebius-call.ts). Carved out so
 * `nebius-core.ts`'s name finally earns its keep: the retry contract
 * (429/503 + Retry-After + exponential backoff, serialize-once) lives here
 * behind a small interface, testable through one seam instead of three.
 *
 * On top of the transient-fault retry, the client also owns the shared
 * *reactive context-fit* retry: when Nebius rejects a request with
 * `context_length_exceeded`, `fetchWithContextFit` mutates the (already
 * OpenAI-normalized) payload via `applyContextFit` and re-posts until it fits.
 * Both harnesses (Claude + Codex, stream + non-stream) inherit it for free -
 * see `context-fit.ts` and the plan in `.claude/plans`.
 *
 * Returns the raw `Response`. Each harness applies its own error-shape mapping
 * (Anthropic vs OpenAI Responses) on top - keeping the error contract where
 * the wire format lives, not here.
 */

// Transient upstream faults worth retrying. 429 = rate limited; 503 = temporary
// capacity. Everything else (401, 400, 402, 404, 5xx other than 503) is
// non-retryable - retrying a bad key or a malformed request just delays the
// same failure.
const RETRYABLE_STATUSES = new Set([429, 503]);

export const MAX_RETRIES = 3;
const DEFAULT_STREAM_RETRIES = 1;
// Time to wait for Nebius to return the first response headers before failing
// over. 45s catches genuinely-slow-but-working models (large prefill, light
// queuing) while failing over reasonably fast when a model's Nebius endpoint is
// down. On failover the request is retried on the fallback model (see
// withModelFallback), and the circuit breaker then routes subsequent turns
// straight to the fallback, so this timeout is only paid once per outage.
// Override with TOKENRELAY_RESPONSE_HEADER_TIMEOUT_MS.
const DEFAULT_RESPONSE_HEADER_TIMEOUT_MS = 45_000;

// Automatic model fallback: when a request's target model returns no response
// headers (its Nebius endpoint is down/overloaded), the relay transparently
// re-issues the SAME request on a healthy fallback model instead of surfacing
// an error - so a provider-side outage of one model (e.g. Nemotron 3 Ultra) doesn't
// break sessions mid-flight. A short-lived per-model circuit breaker then skips
// the dead model entirely for a cooldown window, so only the first failing turn
// pays the timeout. Configure with TOKENRELAY_FALLBACK_MODEL (set to
// "off"/"none" to disable) and TOKENRELAY_FALLBACK_COOLDOWN_MS.
const DEFAULT_FALLBACK_MODEL = "nvidia/nemotron-3-super-120b-a12b";
const DEFAULT_FALLBACK_COOLDOWN_MS = 60_000;

/** model id -> epoch ms of its last response-header timeout (circuit breaker). */
const unhealthySince = new Map<string, number>();

/**
 * Stand-ins tried in order when no fallback is configured. A fallback with a
 * smaller window than the failing model would either reject a long session or
 * force the context-fit loop to drop most of it, so the first candidate at
 * least as large as the failing model's window wins.
 */
const FALLBACK_CANDIDATES: Readonly<Record<string, readonly string[]>> = {
  nebius: [DEFAULT_FALLBACK_MODEL, "zai-org/GLM-5.3", "nvidia/Nemotron-3-Ultra-550b-a55b"],
  // A stand-in must exist on the provider the session is on.
  aisa: ["glm-5.3-flash", "glm-5.3", "deepseek-v4-pro-0813"],
};

export function fallbackModel(current?: string): string | undefined {
  const raw = relayEnv("FALLBACK_MODEL");
  if (raw === undefined) {
    const needed = current ? (findModelById(current)?.limit.context ?? 0) : 0;
    // Only Nebius and AIsa have stand-ins chosen. On any other provider a
    // failing model is reported rather than swapped for one nobody picked.
    const candidates = FALLBACK_CANDIDATES[getActiveProviderId()] ?? [];
    return (
      candidates.find(
        (id) => id !== current && (findModelById(id)?.limit.context ?? 0) >= needed,
      ) ?? candidates[0]
    );
  }
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (trimmed === "" || lower === "off" || lower === "none" || lower === "0") {
    return undefined;
  }
  return trimmed;
}

function fallbackCooldownMs(): number {
  const raw = Number.parseInt(relayEnv("FALLBACK_COOLDOWN_MS") ?? "", 10);
  return Number.isFinite(raw) && raw >= 0 ? raw : DEFAULT_FALLBACK_COOLDOWN_MS;
}

function markModelUnhealthy(model: string): void {
  unhealthySince.set(model, Date.now());
}

function isModelUnhealthy(model: string): boolean {
  const at = unhealthySince.get(model);
  return at !== undefined && Date.now() - at < fallbackCooldownMs();
}

/** Rewrite the `model` field of a serialized chat-completions body. */
function withModelReplaced(body: string, model: string): string {
  try {
    const parsed = JSON.parse(body) as Record<string, unknown>;
    parsed.model = model;
    return JSON.stringify(parsed);
  } catch {
    return body;
  }
}

function logFallback(reason: "circuit_open" | "header_timeout", from: string, to: string): void {
  void persistRequestDiagnostic({
    phase: "fallback",
    reason,
    clientRequestId: randomUUID(),
    model: to,
    error:
      reason === "circuit_open"
        ? `Model ${from} is in cooldown after a timeout; serving ${to} instead.`
        : `Model ${from} returned no response headers; failing over to ${to}.`,
  }).catch(() => undefined);
}

/**
 * Wrap a body-fetcher with automatic model fallback + circuit breaker. Covers
 * both harnesses (Claude via postChatCompletionStream, Codex via
 * postChatCompletion) since both fetch through this.
 */
function withModelFallback(
  fetcher: (body: string) => Promise<Response>,
  signal?: AbortSignal,
): (body: string) => Promise<Response> {
  return async (body: string): Promise<Response> => {
    const current = modelFromSerializedBody(body);
    const fallback = fallbackModel(current);

    // Circuit open: the target model recently timed out - skip it entirely.
    if (fallback && current && current !== fallback && isModelUnhealthy(current)) {
      logFallback("circuit_open", current, fallback);
      return fetcher(withModelReplaced(body, fallback));
    }

    try {
      return await fetcher(body);
    } catch (err) {
      if (
        err instanceof NebiusResponseHeaderTimeoutError &&
        !signal?.aborted &&
        fallback &&
        current &&
        current !== fallback
      ) {
        markModelUnhealthy(current);
        logFallback("header_timeout", current, fallback);
        return fetcher(withModelReplaced(body, fallback));
      }
      throw err;
    }
  };
}

export type NebiusResponseDiagnostics = {
  clientRequestId: string;
  upstreamRequestId?: string | undefined;
  /**
   * The model id actually sent upstream for this response. Usually the model
   * the caller asked for, but `withModelFallback` rewrites the body's `model`
   * when the target is down or in cooldown - and the caller never learns that
   * from the payload it built. Recording it here is what lets cost accounting
   * bill the model that really served the tokens (see servedModelDefinition).
   */
  servedModel?: string | undefined;
};

const responseDiagnostics = new WeakMap<Response, NebiusResponseDiagnostics>();

export class NebiusResponseHeaderTimeoutError extends Error {
  constructor(
    readonly timeoutMs: number,
    readonly requestId: string,
  ) {
    super(
      `Nebius returned no response headers within ${timeoutMs}ms ` +
        `(client request ID: ${requestId}).`,
    );
    this.name = "NebiusResponseHeaderTimeoutError";
  }
}

export function getNebiusResponseDiagnostics(
  response: Response,
): NebiusResponseDiagnostics | undefined {
  return responseDiagnostics.get(response);
}

/**
 * The model definition that should be billed for a response's tokens.
 *
 * Callers build their payload around a requested model and naturally reach for
 * that definition at accounting time - but `withModelFallback` may have served
 * the request on a different model entirely (target down, or circuit open
 * after a header timeout). Billing the requested model then charges the wrong
 * rates AND files the usage under a model that produced none of it, which is
 * exactly the per-model breakdown users read to understand a bill.
 *
 * Falls back to the requested definition when the served model is unknown to
 * the catalog, so a brand-new Nebius model still bills at *some* sane rate
 * rather than silently costing zero.
 */
export function servedModelDefinition(
  response: Response,
  requested: ModelDefinition,
): ModelDefinition {
  const served = responseDiagnostics.get(response)?.servedModel;
  if (!served || served === requested.id) {
    return requested;
  }
  return findModelById(served) ?? requested;
}

export type ServedResponseTracker = {
  /** Drop-in replacement for the caller's retry callback. */
  retry: () => Promise<Response>;
  /** The model behind the most recent response, for billing. */
  servedModel: (requested: ModelDefinition) => ModelDefinition;
};

/**
 * Follows which `Response` actually produced the events a streaming turn
 * consumed, so cost can be billed against the model that really served them.
 *
 * Two things move underneath a streaming turn. `readNebiusSseWithRetry` may
 * replace the response mid-turn on an idle timeout, and this client may fail
 * over to the fallback model on any of those attempts - rewriting the body's
 * `model` without the payload the harness built ever changing. So neither the
 * payload nor the first response answers "what am I paying for?"; only the
 * most recent response does. Wrap the retry callback with this and read
 * `servedModel` when the turn ends.
 */
export function trackServedResponse(
  initial: Response,
  retry: () => Promise<Response>,
): ServedResponseTracker {
  let latest = initial;
  return {
    retry: async () => {
      latest = await retry();
      return latest;
    },
    servedModel: (requested) => servedModelDefinition(latest, requested),
  };
}

export type NebiusClientOptions = {
  apiKey: string;
  /** Explicit for proxied sessions; defaults only for direct library callers. */
  baseUrl?: string;
  debug?: boolean | undefined;
};

/**
 * Enables the reactive context-fit retry. When present, the client repairs a
 * context-length rejection in place instead of surfacing it. `onContextTrim`
 * lets tests capture the alarm without real network/install-id I/O; production
 * leaves it undefined so the always-on stderr warning + telemetry fire.
 */
export type ContextFitConfig = {
  modelDefinition: ModelDefinition;
  onContextTrim?: ((info: ContextTrimTelemetryInfo) => void) | undefined;
  /** When true, log each applied context-fit rung to stderr (incl. the benign
   * max_tokens clamp, which the always-on trim alarm intentionally skips). */
  debug?: boolean | undefined;
};

/**
 * POST /chat/completions with automatic retry for transient faults (429/503)
 * and, when `fit` is provided, the shared context-fit retry. Serializes once
 * per attempt (the context-fit path re-serializes after each payload mutation).
 * Honors `Retry-After` when present, else exponential 1s→2s→4s with jitter.
 *
 * Returns the final `Response`. The caller reads the body and maps errors to
 * its wire format. On a terminal context-length 400 the body is a fresh
 * readable `Response` (the fit loop had to consume the original to inspect it).
 */
export async function postChatCompletion(
  payload: Record<string, unknown>,
  options: NebiusClientOptions,
  signal?: AbortSignal,
  fit?: ContextFitConfig,
): Promise<Response> {
  const doFetch = withModelFallback(
    (body: string) =>
      payload.stream === true
        ? streamFetchOnce(body, options, signal)
        : postChatCompletionOnce(body, options, signal),
    signal,
  );
  if (!fit) {
    return doFetch(JSON.stringify(payload));
  }
  return fetchWithContextFit(payload, fit, doFetch);
}

/** One transient-retry attempt-set against Nebius, sending `body` verbatim. */
async function postChatCompletionOnce(
  body: string,
  options: NebiusClientOptions,
  signal?: AbortSignal,
): Promise<Response> {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    let response: Response;
    try {
      response = await fetchNebiusResponse(body, options, signal, attempt);
    } catch (err) {
      // Header timeouts get one short, separately configurable retry and keep
      // their typed error. Other network failures use the legacy transient
      // retry budget and eventually become a 503 for existing error mapping.
      if (signal?.aborted) {
        throw err;
      }
      if (err instanceof NebiusResponseHeaderTimeoutError) {
        if (attempt < responseHeaderRetries()) {
          await sleep(backoffMs(attempt));
          continue;
        }
        throw err;
      }
      if (attempt < MAX_RETRIES) {
        await sleep(backoffMs(attempt));
        continue;
      }
      return syntheticOverloadedResponse(err instanceof Error ? err.message : String(err));
    }

    if (response.ok || !RETRYABLE_STATUSES.has(response.status) || attempt >= MAX_RETRIES) {
      return response;
    }
    // Drain the retryable response body before sleeping (the body is small for
    // 429/503 and we must not leak the stream).
    await response.arrayBuffer().catch(() => undefined);
    await sleep(parseRetryAfter(response.headers.get("retry-after")) ?? backoffMs(attempt));
  }
  // Unreachable: the loop returns on every path. Defensive fallback.
  return syntheticOverloadedResponse("Nebius request failed after retries.");
}

/**
 * POST /chat/completions as a streaming request. Response-header failures and
 * retryable pre-stream HTTP statuses are retried here because no SSE bytes can
 * have reached a harness yet. It also runs the shared context-fit retry when
 * `fit` is provided - that fires on a non-OK 400 before stream bytes flow.
 *
 * `body` lets callers that have already serialized the payload (e.g. the
 * native-tool continuation loop) resend identical bytes; in that mode the
 * context-fit retry is skipped (the caller owns (re)serialization).
 */
export async function postChatCompletionStream(
  payload: Record<string, unknown>,
  options: NebiusClientOptions,
  signal?: AbortSignal,
  body?: string,
  fit?: ContextFitConfig,
): Promise<Response> {
  const doFetch = withModelFallback((b: string) => streamFetchOnce(b, options, signal), signal);
  if (body !== undefined || !fit) {
    return doFetch(body ?? JSON.stringify(payload));
  }
  return fetchWithContextFit(payload, fit, doFetch);
}

async function streamFetchOnce(
  body: string,
  options: NebiusClientOptions,
  signal?: AbortSignal,
): Promise<Response> {
  const maxRetries = Math.max(streamRetries(), responseHeaderRetries());
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    let response: Response;
    try {
      response = await fetchNebiusResponse(body, options, signal, attempt);
    } catch (err) {
      const allowedRetries =
        err instanceof NebiusResponseHeaderTimeoutError ? responseHeaderRetries() : streamRetries();
      if (signal?.aborted || attempt >= allowedRetries) {
        throw err;
      }
      await sleep(backoffMs(attempt));
      continue;
    }
    if (response.ok || !RETRYABLE_STATUSES.has(response.status) || attempt >= maxRetries) {
      return response;
    }
    await response.arrayBuffer().catch(() => undefined);
    await sleep(parseRetryAfter(response.headers.get("retry-after")) ?? backoffMs(attempt));
  }
  throw new Error("Nebius stream request failed after retries.");
}

async function fetchNebiusResponse(
  body: string,
  options: NebiusClientOptions,
  signal: AbortSignal | undefined,
  attempt: number,
): Promise<Response> {
  const clientRequestId = randomUUID();
  const timeoutMs = responseHeaderTimeoutMs();
  const controller = new AbortController();
  let timeoutError: NebiusResponseHeaderTimeoutError | undefined;
  // This listener deliberately OUTLIVES the fetch. Response headers arriving
  // is not the end of the request: for a streamed completion the body is still
  // being read afterwards, and the caller's signal is how a client disconnect
  // cancels that live SSE stream. Detaching it on the success path (as a
  // tidy-up for the listener that `{ once: true }` leaves attached when the
  // event never fires) silently severs mid-stream cancellation - see the
  // "keeps caller cancellation connected after response headers arrive" test.
  //
  // The retained listeners are bounded by one inbound request: `signal` comes
  // from a per-request AbortController in the proxy handler, so the whole
  // controller - listeners included - becomes garbage when that request ends.
  const abortFromCaller = () => controller.abort(signal?.reason);
  if (signal?.aborted) {
    abortFromCaller();
  } else {
    signal?.addEventListener("abort", abortFromCaller, { once: true });
  }
  const timeout = setTimeout(() => {
    timeoutError = new NebiusResponseHeaderTimeoutError(timeoutMs, clientRequestId);
    controller.abort(timeoutError);
  }, timeoutMs);
  timeout.unref?.();

  try {
    const response = await fetch(`${options.baseUrl ?? resolveNebiusBaseUrl()}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        "Content-Type": "application/json",
        "X-Client-Request-ID": clientRequestId,
      },
      body,
      signal: controller.signal,
    });
    const responseRequestId = upstreamRequestId(response);
    const servedModel = modelFromSerializedBody(body);
    responseDiagnostics.set(response, {
      clientRequestId,
      ...(responseRequestId ? { upstreamRequestId: responseRequestId } : {}),
      ...(servedModel ? { servedModel } : {}),
    });
    return response;
  } catch (err) {
    // Only on failure: there is no stream left to cancel, so the listener can
    // go. On success it must stay (see the note where it is attached).
    signal?.removeEventListener("abort", abortFromCaller);
    const reason = timeoutError ? "timeout" : signal?.aborted ? "caller_abort" : "network_error";
    const surfaced = timeoutError ?? err;
    await persistRequestDiagnostic({
      phase: "response_headers",
      reason,
      clientRequestId,
      model: modelFromSerializedBody(body),
      attempt,
      ...(timeoutError ? { timeoutMs } : {}),
      error: surfaced instanceof Error ? surfaced.message : String(surfaced),
    }).catch(() => undefined);
    throw surfaced;
  } finally {
    clearTimeout(timeout);
  }
}

function responseHeaderTimeoutMs(): number {
  const raw = relayEnv("RESPONSE_HEADER_TIMEOUT_MS");
  const parsed = raw ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(parsed) && parsed > 0
    ? Math.max(100, parsed)
    : DEFAULT_RESPONSE_HEADER_TIMEOUT_MS;
}

function streamRetries(): number {
  const raw = relayEnv("STREAM_RETRIES");
  const parsed = raw ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : DEFAULT_STREAM_RETRIES;
}

function responseHeaderRetries(): number {
  const raw = relayEnv("RESPONSE_HEADER_RETRIES") ?? relayEnv("STREAM_RETRIES");
  const parsed = raw ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : DEFAULT_STREAM_RETRIES;
}

function upstreamRequestId(response: Response): string | undefined {
  return (
    response.headers.get("x-request-id") ??
    response.headers.get("request-id") ??
    response.headers.get("cf-ray") ??
    undefined
  );
}

function modelFromSerializedBody(body: string): string | undefined {
  try {
    const parsed = JSON.parse(body) as { model?: unknown };
    return typeof parsed.model === "string" ? parsed.model : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The shared reactive context-fit loop. Posts, and while Nebius returns a
 * context-length 400, mutates the payload via `applyContextFit` (max_tokens →
 * strip old images → trim text → drop oldest turns) and re-posts, using
 * Nebius's real reported token count each time so it converges.
 *
 * Invariants:
 *  - Never reads the body of an OK response - live SSE streams pass through
 *    untouched.
 *  - Non-context errors (any non-400, or a 400 that isn't a context overflow)
 *    pass through untouched for the caller to map.
 *  - On a terminal context-length 400 (nothing left to free, or attempts
 *    exhausted) it returns a fresh readable `Response` carrying the last error
 *    body, since inspecting it consumed the original.
 */
async function fetchWithContextFit(
  payload: Record<string, unknown>,
  fit: ContextFitConfig,
  doFetch: (body: string) => Promise<Response>,
): Promise<Response> {
  applyRememberedRepairs(payload);
  let response = await doFetch(JSON.stringify(payload));
  const state = newContextFitState(payload);
  for (let attempt = 0; attempt < CONTEXT_FIT_MAX_ATTEMPTS; attempt += 1) {
    if (response.ok || response.status !== 400) {
      return response;
    }
    // Repairs are remembered against the model that actually answered: after
    // a failover that is the fallback, not the model the payload names.
    const servedModel = responseDiagnostics.get(response)?.servedModel;
    const text = await response.text();
    if (repairRejectedRequest(payload, text, servedModel)) {
      response = await doFetch(JSON.stringify(payload));
      continue;
    }
    const outcome = applyContextFit(payload, text, fit.modelDefinition, state);
    if (!outcome.mutated) {
      // Not a context overflow (e.g. a template error) or the floor is reached:
      // hand the body back as a fresh readable Response.
      return errorResponseFor(payload, text, response.status);
    }
    if (fit.debug) {
      process.stderr.write(
        `[tokenrelay proxy] context-fit retry (${outcome.action}): ` +
          `input ${outcome.inputTokens} tokens vs window ${outcome.contextWindow}\n`,
      );
    }
    // A pure max_tokens clamp loses no context, so it isn't a trim alarm.
    if (outcome.action !== "max_tokens") {
      (fit.onContextTrim ?? emitContextTrimAlarm)({
        path: "retry",
        model: typeof payload.model === "string" ? payload.model : "",
        trimmedChars: outcome.freedChars,
        inputTokens: outcome.inputTokens,
        contextWindow: outcome.contextWindow,
        action: outcome.action,
        hard: outcome.hard,
      });
    }
    response = await doFetch(JSON.stringify(payload));
  }
  // Attempts exhausted while still overflowing: give the caller a readable body.
  if (!response.ok && response.status === 400) {
    const text = await response.text();
    return errorResponseFor(payload, text, response.status);
  }
  return response;
}

function errorResponseFor(
  payload: Record<string, unknown>,
  upstreamBody: string,
  status: number,
): Response {
  const explained = explainToolOverflow(payload, upstreamBody);
  return explained === undefined
    ? rebuildJsonResponse(upstreamBody, status)
    : relayAuthoredErrorResponse(explained, status);
}

/** Rough tokens-per-byte for JSON tool schemas; deliberately conservative. */
const TOOL_SCHEMA_BYTES_PER_TOKEN = 4;
/** Tool definitions filling this share of the window leave no room to trim into. */
const TOOL_OVERFLOW_WINDOW_FRACTION = 0.6;

/**
 * Trimming conversation history cannot fix an overflow caused by the tool
 * definitions themselves (a harness with hundreds of connector or MCP tools on
 * a small-window model). When a context-length 400 survives the fit loop and
 * the tools alone account for most of the window, replace Nebius's token
 * arithmetic with an error that names the cause and the way out. The upstream
 * text stays appended so anything matching on it keeps working. Returns the
 * new JSON body, or undefined when tools are not the cause.
 */
export function explainToolOverflow(
  payload: Record<string, unknown>,
  errorBody: string,
): string | undefined {
  const contextWindow = parseNebiusContextLengthMaxTokens(errorBody);
  const tools = payload.tools;
  if (contextWindow === undefined || !Array.isArray(tools) || tools.length === 0) {
    return undefined;
  }
  const toolTokens = Math.ceil(jsonByteLength(tools) / TOOL_SCHEMA_BYTES_PER_TOKEN);
  if (toolTokens < contextWindow * TOOL_OVERFLOW_WINDOW_FRACTION) {
    return undefined;
  }
  const model = typeof payload.model === "string" ? payload.model : "this model";
  const message =
    `Token Relay: this request defines ${tools.length} tools (about ` +
    `${toolTokens.toLocaleString("en-US")} tokens of tool definitions), which do not fit ` +
    `${model}'s ${contextWindow.toLocaleString("en-US")}-token context window. ` +
    `Shortening the conversation cannot fix this. Start the session with fewer tools ` +
    `(for Codex: recodex --no-mcp, or disable connectors and MCP servers you do not need) ` +
    `or pick a model with a larger window. Upstream error: ${upstreamErrorMessage(errorBody)}`;
  return JSON.stringify({
    error: { message, type: "invalid_request_error", code: "context_length_exceeded" },
  });
}

function upstreamErrorMessage(errorBody: string): string {
  try {
    const parsed = JSON.parse(errorBody) as {
      error?: { message?: unknown };
      detail?: unknown;
      message?: unknown;
    };
    const message = parsed.error?.message ?? parsed.detail ?? parsed.message;
    if (typeof message === "string") {
      return message;
    }
  } catch {
    // Not JSON: fall through to the raw text.
  }
  return errorBody;
}

/**
 * model id -> `reasoning_effort` values that must not be sent to it: learned
 * at runtime from a 400, or seeded here for a value the model accepts but
 * mishandles.
 *
 * GLM-5.4 with "none" and tools attached (2026-12-02, 4 of 5 replays of a
 * real Codex request): the reply's content came back as stray reasoning text,
 * a literal `</think>`, then the answer. "low", "medium" and no effort were
 * clean in every replay, as was "none" on GLM-5.3, 5.3-Flash and 5.2.
 */
const REJECTED_EFFORT_VALUES = new Map<string, Set<string>>([
  ["zai-org/GLM-5.4", new Set(["none"])],
]);

/**
 * The extremes are GLM's vocabulary; many models only take low|medium|high.
 * A refused extreme is retried as its nearest ordinary neighbour before the
 * parameter is given up on.
 */
const EFFORT_DOWNGRADE: Readonly<Record<string, string>> = { max: "high", none: "low" };

/**
 * Every reasoning model gets `reasoning_effort` (all of Nebius's chat models
 * accepted it in a 2026-12-02 probe), but not every model accepts every value.
 * On a 400 that names the parameter: first retry a refused "max" as "high" or
 * "none" as "low", remembering the refused value so later requests go straight
 * to the accepted one. Only when no milder value is left is the parameter
 * dropped and the model remembered as rejecting it outright - otherwise one
 * unsupported value would switch a model to its own (often high) default for
 * the daemon's whole lifetime. Returns whether the payload changed.
 */
export function repairRejectedReasoningEffort(
  payload: Record<string, unknown>,
  errorBody: string,
  servedModel?: string,
): boolean {
  const effort = payload.reasoning_effort;
  if (effort === undefined || !/reasoning[_ ]effort/i.test(errorBody)) {
    return false;
  }
  const model = servedModel ?? (typeof payload.model === "string" ? payload.model : undefined);
  const rejected = model ? rejectedEffortValues(model) : new Set<string>();
  if (typeof effort === "string") {
    rejected.add(effort);
    const milder = EFFORT_DOWNGRADE[effort];
    if (milder && !rejected.has(milder)) {
      payload.reasoning_effort = milder;
      return true;
    }
  }
  delete payload.reasoning_effort;
  if (model) {
    markReasoningEffortRejected(model);
  }
  return true;
}

function rejectedEffortValues(model: string): Set<string> {
  let values = REJECTED_EFFORT_VALUES.get(model);
  if (!values) {
    values = new Set();
    REJECTED_EFFORT_VALUES.set(model, values);
  }
  return values;
}

const ALLOW_MISSING_THINKING_MODELS = new Set<string>();

/**
 * Some reasoning models (Reflection Beam, 2026-12-02) refuse an assistant turn
 * that comes back without its reasoning. Codex history never carries Nebius
 * reasoning (by design: it must not be persisted), so on that 400 opt the model
 * out of the check via `chat_template_kwargs.allow_missing_thinking` - the only
 * placement Nebius honours - and remember it for the rest of the process.
 */
export function allowMissingThinkingOnRejection(
  payload: Record<string, unknown>,
  errorBody: string,
  servedModel?: string,
): boolean {
  if (!/allow_missing_thinking/.test(errorBody)) {
    return false;
  }
  const kwargs = asKwargs(payload.chat_template_kwargs);
  if (kwargs.allow_missing_thinking === true) {
    return false; // already set: retrying would loop
  }
  payload.chat_template_kwargs = { ...kwargs, allow_missing_thinking: true };
  const model = servedModel ?? (typeof payload.model === "string" ? payload.model : undefined);
  if (model) {
    ALLOW_MISSING_THINKING_MODELS.add(model);
  }
  return true;
}

/** Apply each request repair a model has needed before. */
export function applyRememberedRepairs(payload: Record<string, unknown>): void {
  if (typeof payload.model === "string" && typeof payload.reasoning_effort === "string") {
    const rejected = REJECTED_EFFORT_VALUES.get(payload.model);
    const milder = EFFORT_DOWNGRADE[payload.reasoning_effort];
    if (rejected?.has(payload.reasoning_effort) && milder && !rejected.has(milder)) {
      payload.reasoning_effort = milder;
    }
  }
  if (typeof payload.model === "string" && ALLOW_MISSING_THINKING_MODELS.has(payload.model)) {
    payload.chat_template_kwargs = {
      ...asKwargs(payload.chat_template_kwargs),
      allow_missing_thinking: true,
    };
  }
}

function asKwargs(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/** Fix a request Nebius rejected for a model-specific parameter quirk. */
export function repairRejectedRequest(
  payload: Record<string, unknown>,
  errorBody: string,
  servedModel?: string,
): boolean {
  return (
    repairRejectedReasoningEffort(payload, errorBody, servedModel) ||
    allowMissingThinkingOnRejection(payload, errorBody, servedModel)
  );
}

/** Error responses whose body the relay wrote itself (see explainToolOverflow). */
const relayAuthoredResponses = new WeakSet<Response>();

/**
 * Whether this error body was written by the relay rather than received from
 * Nebius. Callers may show a relay-authored message to the user as is; text
 * from the wire is never trusted on the strength of what it says.
 */
export function isRelayAuthoredResponse(response: Response): boolean {
  return relayAuthoredResponses.has(response);
}

function relayAuthoredErrorResponse(body: string, status: number): Response {
  const response = rebuildJsonResponse(body, status);
  relayAuthoredResponses.add(response);
  return response;
}

function rebuildJsonResponse(body: string, status: number): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "application/json" },
  });
}

function syntheticOverloadedResponse(message: string): Response {
  return new Response(JSON.stringify({ error: { message } }), {
    status: 503,
    headers: { "content-type": "application/json" },
  });
}

/** Whether a given HTTP status is in the retryable set (429/503). Exposed for
 * callers that need to decide whether to retry without re-issuing the fetch. */
export function isRetryableStatus(status: number): boolean {
  return RETRYABLE_STATUSES.has(status);
}
