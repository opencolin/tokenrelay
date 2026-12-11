/**
 * Persistent, interactive Luxor sandbox sessions: `reclaude --sandbox luxor`
 * with no task. The sandbox is created once and kept, the harness runs in
 * tmux inside it, and the user's terminal is handed to `luxor sandbox ssh`
 * attached to that tmux session. Running the command again re-attaches,
 * waking the sandbox first if Luxor paused it.
 *
 * The SDK does everything except the terminal: creating (keys travel in the
 * request body, never argv), finding, resuming and preparing the sandbox. The
 * Luxor CLI is used only for the ssh hand-off, because a real PTY is the
 * point. See docs/SANDBOX-AGENTS-PLAN.md, phases 2 and 3.
 */

import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { SANDBOX_DEFAULT_TENKI_CPU, SANDBOX_DEFAULT_TENKI_MEMORY_MB } from "./provider.js";
import {
  SANDBOX_TMUX_SESSION,
  buildInteractiveBootstrap,
  shellQuote,
  type HarnessSandboxSpec,
} from "./run.js";
import {
  LUXOR_WORK_DIR,
  TENKI_DOCS_URL,
  resolveTenkiAuth,
  type TenkiOutputListener,
} from "./tenki.js";

/** Tag on every sandbox this CLI keeps, so `relay sandbox ls` can find them. */
export const LUXOR_SESSION_TAG = "tokenrelay";
/**
 * How long a kept sandbox runs before Luxor pauses it. A paused sandbox keeps
 * its memory and disk, and the next attach resumes it.
 */
export const LUXOR_SESSION_MAX_MS = 2 * 60 * 60 * 1000;

/** What Luxor reports for a sandbox; only the fields this module reads. */
export type LuxorSessionInfo = {
  id: string;
  name: string;
  state: string;
  tags: string[];
};

/** A live handle on one sandbox. */
export type LuxorSessionHandle = LuxorSessionInfo & {
  run(argv: string[], onOutput?: TenkiOutputListener): Promise<{ exitCode: number }>;
  resume(): Promise<void>;
  pause(): Promise<void>;
  /** Terminates the sandbox. */
  close(): Promise<void>;
  /** Drops this handle's connection; the sandbox keeps running. */
  release(): Promise<void>;
};

/** The slice of the Luxor SDK client this module uses, injectable for tests. */
export type LuxorClient = {
  list(tags: string[]): Promise<LuxorSessionInfo[]>;
  get(id: string): Promise<LuxorSessionHandle>;
  create(opts: {
    name: string;
    env: Record<string, string>;
    tags: string[];
    maxDurationMs: number;
    cpuCores: number;
    memoryMb: number;
  }): Promise<LuxorSessionHandle>;
};

export type LuxorClientFactory = (authToken: string) => Promise<LuxorClient>;

/**
 * The Luxor credential: the environment first (same order as the Luxor SDK),
 * then the login the Luxor CLI saved with `luxor login`, so a user who is
 * signed in to the CLI does not have to export a key as well. The token is
 * only ever sent to Luxor.
 */
export async function resolveLuxorCredential(
  env: NodeJS.ProcessEnv = process.env,
  home: string = os.homedir(),
): Promise<{ token: string; source: "environment" | "luxor-cli" } | undefined> {
  const fromEnv = resolveTenkiAuth(env);
  if (fromEnv) {
    return { token: fromEnv, source: "environment" };
  }
  try {
    const config = await readFile(path.join(home, ".config", "luxor", "config.yaml"), "utf8");
    const match = /^auth_token:\s*["']?([^"'\s#]+)["']?\s*$/m.exec(config);
    if (match?.[1]) {
      return { token: match[1], source: "luxor-cli" };
    }
  } catch {
    // No CLI login on this machine.
  }
  return undefined;
}

export const NO_LUXOR_CREDENTIAL =
  "No Luxor credential found. Run `luxor login`, or set LUXOR_API_KEY (an lx_… key from luxor.ai; " +
  `TENKI_API_KEY still works) - see ${TENKI_DOCS_URL}`;

/**
 * A stable sandbox name for one harness on one repository, so the same
 * command finds the same sandbox: `relay-claude-nemocode`.
 */
export function luxorSessionName(harness: string, repoUrl: string): string {
  const repo =
    repoUrl
      .replace(/\.git$/i, "")
      .split(/[/:]/)
      .filter(Boolean)
      .at(-1) ?? "repo";
  const slug = repo
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `relay-${harness}-${slug || "repo"}`;
}

/** States in which a sandbox is gone for good. */
function isGone(state: string): boolean {
  return /TERMINAT|FAILED|ERROR|EXPIRED|DELETED/i.test(state);
}

async function realClientFactory(authToken: string): Promise<LuxorClient> {
  const { LuxorSandbox } = await import("@tenkicloud/sandbox");
  const client = new LuxorSandbox({ authToken });
  type Session = Awaited<ReturnType<typeof client.get>>;
  const info = (session: Session): LuxorSessionInfo => ({
    id: session.id,
    name: session.name ?? "",
    state: String(session.state ?? ""),
    tags: [...(session.tags ?? [])],
  });
  const handle = (session: Session): LuxorSessionHandle => ({
    ...info(session),
    run: async (argv, onOutput) => {
      if (!onOutput) {
        return { exitCode: (await session.run(argv)).exitCode };
      }
      const proc = session.run(argv, { streamOnly: true });
      const drain = async (stream: ReadableStream<Uint8Array>, name: "stdout" | "stderr") => {
        const reader = stream.getReader();
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) {
              break;
            }
            onOutput(name, value);
          }
        } finally {
          reader.releaseLock();
        }
      };
      const [, , result] = await Promise.all([
        drain(proc.stdout, "stdout"),
        drain(proc.stderr, "stderr"),
        proc,
      ]);
      return { exitCode: result.exitCode };
    },
    resume: async () => {
      await session.resume();
    },
    pause: async () => {
      await session.pause();
    },
    close: async () => {
      await session.close();
    },
    release: async () => {
      await session.release();
    },
  });
  return {
    list: async (tags) => (await client.list({ tags })).map(info),
    get: async (id) => handle(await client.get(id)),
    create: async (opts) =>
      handle(
        await client.create({
          name: opts.name,
          env: opts.env,
          tags: opts.tags,
          maxDurationMs: opts.maxDurationMs,
          cpuCores: opts.cpuCores,
          memoryMb: opts.memoryMb,
          allowOutbound: true,
        }),
      ),
  };
}

/** `luxor` (or the older `tenki`) on PATH, or undefined. */
export async function findLuxorCli(
  env: NodeJS.ProcessEnv = process.env,
): Promise<string | undefined> {
  const { access, constants } = await import("node:fs/promises");
  for (const name of ["luxor", "tenki"]) {
    for (const dir of (env.PATH ?? "").split(path.delimiter).filter(Boolean)) {
      const candidate = path.join(dir, name);
      try {
        await access(candidate, constants.X_OK);
        return candidate;
      } catch {
        // keep looking
      }
    }
  }
  return undefined;
}

/** Runs the Luxor CLI's ssh with this terminal attached; resolves with its exit code. */
async function realAttach(cli: string, sessionId: string, remoteCommand: string): Promise<number> {
  const { spawn } = await import("node:child_process");
  return await new Promise((resolve, reject) => {
    const child = spawn(cli, ["sandbox", "ssh", sessionId, "--", "-t", remoteCommand], {
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("exit", (code) => resolve(code ?? 0));
  });
}

export type LuxorSessionDeps = {
  clientFactory?: LuxorClientFactory;
  findCli?: () => Promise<string | undefined>;
  attach?: (cli: string, sessionId: string, remoteCommand: string) => Promise<number>;
  log?: (line: string) => void;
  onOutput?: TenkiOutputListener;
};

export type InteractiveLuxorSpec = Pick<
  HarnessSandboxSpec,
  "harness" | "passthrough" | "repoUrl" | "branch" | "apiKey" | "tavilyApiKey"
> & { authToken: string };

/**
 * Create-or-wake the sandbox for this harness and repository, make sure the
 * harness is running in tmux, and attach the terminal. Returns the ssh exit
 * code once the user detaches or the harness ends.
 */
export async function openInteractiveLuxorSession(
  spec: InteractiveLuxorSpec,
  deps: LuxorSessionDeps = {},
): Promise<{ exitCode: number; name: string; id: string; created: boolean }> {
  const log = deps.log ?? ((line: string) => console.log(line));
  const cli = await (deps.findCli ?? findLuxorCli)();
  if (!cli) {
    throw new Error(
      `An interactive Luxor sandbox needs the Luxor CLI for its terminal, and \`luxor\` is not on your PATH. ` +
        `Install it (${TENKI_DOCS_URL}), or pass a task to run headless: --sandbox luxor -p "<task>".`,
    );
  }
  const client = await (deps.clientFactory ?? realClientFactory)(spec.authToken);
  const name = luxorSessionName(spec.harness, spec.repoUrl);
  const existing = (await client.list([LUXOR_SESSION_TAG])).find(
    (session) => session.name === name && !isGone(session.state),
  );

  let session: LuxorSessionHandle;
  let created = false;
  if (existing) {
    session = await client.get(existing.id);
    if (/PAUS/i.test(session.state)) {
      log(`Luxor sandbox ${name} is paused - resuming it…`);
      await session.resume();
    } else {
      log(`Luxor sandbox ${name} is already running - re-attaching.`);
    }
  } else {
    log(
      `Creating Luxor sandbox ${name}: cloning ${spec.repoUrl}${spec.branch ? ` (${spec.branch})` : ""} - ` +
        `local uncommitted changes are NOT included.`,
    );
    session = await client.create({
      name,
      env: {
        NEBIUS_API_KEY: spec.apiKey,
        ...(spec.tavilyApiKey ? { TAVILY_API_KEY: spec.tavilyApiKey } : {}),
      },
      tags: [LUXOR_SESSION_TAG],
      maxDurationMs: LUXOR_SESSION_MAX_MS,
      cpuCores: SANDBOX_DEFAULT_TENKI_CPU,
      memoryMb: SANDBOX_DEFAULT_TENKI_MEMORY_MB,
    });
    created = true;
  }

  const bootstrap = buildInteractiveBootstrap({
    harness: spec.harness,
    passthrough: spec.passthrough,
    repoUrl: spec.repoUrl,
    branch: spec.branch,
    workDir: LUXOR_WORK_DIR,
  });
  const prepared = await session.run(["sh", "-lc", bootstrap], deps.onOutput);
  if (prepared.exitCode !== 0) {
    await session.release().catch(() => {});
    throw new Error(
      `Preparing Luxor sandbox ${name} failed (exit ${prepared.exitCode}). It was kept for inspection: ` +
        `\`luxor sandbox ssh ${name}\`, or remove it with \`relay sandbox rm ${name}\`.`,
    );
  }
  // The sandbox keeps running; only this process's data connection is dropped.
  await session.release().catch(() => {});

  log(`Attaching to ${name}. Detach with Ctrl-b d - the agent keeps running.`);
  const exitCode = await (deps.attach ?? realAttach)(
    cli,
    session.id,
    // If the harness has exited, fall back to a shell in the repo.
    `tmux attach -t =${SANDBOX_TMUX_SESSION} || { cd ${shellQuote(LUXOR_WORK_DIR)} 2>/dev/null; exec "$SHELL" -l; }`,
  );
  return { exitCode, name, id: session.id, created };
}

/** The sandboxes this CLI keeps on Luxor. */
export async function listLuxorSessions(
  authToken: string,
  deps: Pick<LuxorSessionDeps, "clientFactory"> = {},
): Promise<LuxorSessionInfo[]> {
  const client = await (deps.clientFactory ?? realClientFactory)(authToken);
  return (await client.list([LUXOR_SESSION_TAG])).filter((session) => !isGone(session.state));
}

/**
 * Pauses or terminates one kept sandbox, by name or id. Only sandboxes
 * carrying the tokenrelay tag are eligible, so this can never touch a sandbox
 * some other tool created.
 */
export async function changeLuxorSession(
  action: "pause" | "rm",
  nameOrId: string,
  authToken: string,
  deps: Pick<LuxorSessionDeps, "clientFactory"> = {},
): Promise<LuxorSessionInfo> {
  const client = await (deps.clientFactory ?? realClientFactory)(authToken);
  const sessions = (await client.list([LUXOR_SESSION_TAG])).filter(
    (session) => !isGone(session.state),
  );
  const target = sessions.find((session) => session.name === nameOrId || session.id === nameOrId);
  if (!target) {
    const known = sessions.map((session) => session.name).join(", ") || "none";
    throw new Error(`No tokenrelay sandbox named "${nameOrId}" on Luxor. Yours: ${known}.`);
  }
  const session = await client.get(target.id);
  if (action === "pause") {
    await session.pause();
  } else {
    await session.close();
  }
  return target;
}
