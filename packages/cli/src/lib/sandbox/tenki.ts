/**
 * Luxor sandbox provider (formerly Tenki Cloud; still selected as `tenki`,
 * with `luxor` as an alias) - the ungated alternative to Token Factory
 * Sandboxes (see docs/TENKI-SANDBOXES-PRD.md). Built on the official
 * `@tenkicloud/sandbox` SDK (1.x, also published as `@luxorai/sandbox`),
 * lazy-imported so non-sandbox commands never pay
 * for it. Secrets travel via `create({ env })` - the API request body over
 * TLS - never argv and never disk, matching how ConTree receives them.
 */

import type { OperationStatus } from "./contree.js";
import { SANDBOX_DEFAULT_TENKI_CPU, SANDBOX_DEFAULT_TENKI_MEMORY_MB } from "./provider.js";
import { buildHarnessBootstrap, type HarnessSandboxSpec } from "./run.js";

export const TENKI_DOCS_URL = "https://luxor.ai/docs/sandbox/cli";

/**
 * The Luxor credential from env, or undefined (an `lx_…` or older `tk_…` key,
 * or a service token). Same order as the Luxor SDK: every LUXOR_* name wins
 * over its TENKI_* predecessor.
 */
export function resolveTenkiAuth(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return (
    env.LUXOR_AUTH_TOKEN?.trim() ||
    env.LUXOR_API_KEY?.trim() ||
    env.TENKI_AUTH_TOKEN?.trim() ||
    env.TENKI_API_KEY?.trim() ||
    undefined
  );
}

/** Luxor's guest user (`tenki`) owns its home; `/work` is not writable there. */
export const LUXOR_WORK_DIR = "/home/tenki/work";

export type TenkiOutputListener = (stream: "stdout" | "stderr", bytes: Uint8Array) => void;

/**
 * The slice of the SDK the provider uses, injectable for tests. The real
 * factory lazy-imports `@tenkicloud/sandbox` and adapts it to this shape.
 */
export type TenkiSession = {
  run(
    argv: string[],
    opts?: { env?: Record<string, string>; onOutput?: TenkiOutputListener | undefined },
  ): Promise<{ exitCode: number; stdout: Uint8Array; stderr: Uint8Array }>;
  readFile(path: string): Promise<Uint8Array>;
  close(): Promise<void>;
};

export type TenkiSessionFactory = (opts: {
  authToken: string;
  env?: Record<string, string> | undefined;
  maxDurationMs: number;
  cpuCores: number;
  memoryMb: number;
}) => Promise<TenkiSession>;

async function realSessionFactory(opts: Parameters<TenkiSessionFactory>[0]): Promise<TenkiSession> {
  const { LuxorSandbox } = await import("@tenkicloud/sandbox");
  const client = new LuxorSandbox({ authToken: opts.authToken });
  const session = await client.create({
    cpuCores: opts.cpuCores,
    memoryMb: opts.memoryMb,
    maxDurationMs: opts.maxDurationMs,
    allowOutbound: true,
    ...(opts.env ? { env: opts.env } : {}),
  });
  return {
    run: async (argv, runOpts) => {
      const env = runOpts?.env ? { env: runOpts.env } : {};
      const onOutput = runOpts?.onOutput;
      if (onOutput) {
        // Live output: read both streams as they arrive and keep our own copy,
        // so the SDK does not retain a second one.
        const proc = session.run(argv, { ...env, streamOnly: true });
        const [stdout, stderr, streamed] = await Promise.all([
          pump(proc.stdout, (bytes) => onOutput("stdout", bytes)),
          pump(proc.stderr, (bytes) => onOutput("stderr", bytes)),
          proc,
        ]);
        return { exitCode: streamed.exitCode, stdout, stderr };
      }
      const result = await session.run(argv, env);
      return {
        exitCode: result.exitCode,
        stdout: toBytes(result.stdout),
        stderr: toBytes(result.stderr),
      };
    },
    readFile: async (path: string) => toBytes(await session.readFile(path)),
    close: () => session.close(),
  };
}

/** Drains a byte stream, handing each chunk to `sink`, and returns everything read. */
async function pump(
  stream: ReadableStream<Uint8Array>,
  sink: (bytes: Uint8Array) => void,
): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      chunks.push(value);
      sink(value);
    }
  } finally {
    reader.releaseLock();
  }
  const all = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.byteLength, 0));
  let offset = 0;
  for (const chunk of chunks) {
    all.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return all;
}

function toBytes(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) {
    return value;
  }
  if (typeof value === "string") {
    return new TextEncoder().encode(value);
  }
  return new Uint8Array(0);
}

export type TenkiRunSpec = {
  command: string;
  env?: Record<string, string> | undefined;
  timeoutSeconds?: number | undefined;
  /** Files to read out of the live session after the command finishes. */
  fetches?: string[] | undefined;
  /** Receives output as it arrives; the result still carries all of it. */
  onOutput?: TenkiOutputListener | undefined;
};

export type TenkiRunResult = {
  status: OperationStatus;
  /** Fetched file contents keyed by requested path (missing files omitted). */
  artifacts: Map<string, Uint8Array>;
  /** Per-path errors for fetches that failed. */
  fetchErrors: Map<string, string>;
};

/**
 * One command in a disposable Tenki session: create → run (sh -lc) → read any
 * requested artifact files while the session is still alive → close. Returns
 * the same OperationStatus shape the contree path produces so the command
 * layer renders both providers identically.
 */
export async function runTenkiCommand(
  spec: TenkiRunSpec,
  factory: TenkiSessionFactory = realSessionFactory,
  auth: string | undefined = resolveTenkiAuth(),
): Promise<TenkiRunResult> {
  if (!auth) {
    throw new Error(
      `No Luxor credential found. Set LUXOR_API_KEY (an lx_… key from luxor.ai; TENKI_API_KEY still works) - see ${TENKI_DOCS_URL}`,
    );
  }
  const timeoutSeconds = spec.timeoutSeconds ?? 900;
  const session = await factory({
    authToken: auth,
    env: spec.env,
    maxDurationMs: timeoutSeconds * 1000,
    cpuCores: SANDBOX_DEFAULT_TENKI_CPU,
    memoryMb: SANDBOX_DEFAULT_TENKI_MEMORY_MB,
  });
  const artifacts = new Map<string, Uint8Array>();
  const fetchErrors = new Map<string, string>();
  try {
    const result = await session.run(
      ["sh", "-lc", spec.command],
      spec.onOutput ? { onOutput: spec.onOutput } : undefined,
    );
    for (const path of spec.fetches ?? []) {
      try {
        artifacts.set(path, await session.readFile(path));
      } catch (err) {
        fetchErrors.set(path, err instanceof Error ? err.message : String(err));
      }
    }
    const decoder = new TextDecoder();
    return {
      status: {
        raw: {},
        state: result.exitCode === 0 ? "succeeded" : "failed",
        stdout: decoder.decode(result.stdout),
        stderr: decoder.decode(result.stderr),
        exitCode: result.exitCode,
        resultImageUuid: undefined,
      },
      artifacts,
      fetchErrors,
    };
  } finally {
    await session.close().catch(() => {});
  }
}

/**
 * Headless harness session on Tenki: the exact same command -v-guarded
 * bootstrap script the contree path uses (install tooling, clone pushed
 * state, run the harness), with the Nebius/Tavily keys carried in the
 * session's env - request body over TLS, never argv.
 */
export async function runTenkiHarness(
  spec: HarnessSandboxSpec & {
    fetches?: string[] | undefined;
    onOutput?: TenkiOutputListener | undefined;
  },
  factory: TenkiSessionFactory = realSessionFactory,
  auth: string | undefined = resolveTenkiAuth(),
): Promise<TenkiRunResult> {
  const env: Record<string, string> = {
    NEBIUS_API_KEY: spec.apiKey,
    ...(spec.tavilyApiKey ? { TAVILY_API_KEY: spec.tavilyApiKey } : {}),
  };
  return runTenkiCommand(
    {
      command: buildHarnessBootstrap({ ...spec, workDir: spec.workDir ?? LUXOR_WORK_DIR }),
      env,
      timeoutSeconds: spec.timeoutSeconds ?? 1800,
      fetches: spec.fetches,
      onOutput: spec.onOutput,
    },
    factory,
    auth,
  );
}
