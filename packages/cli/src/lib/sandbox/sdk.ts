/**
 * Sandbox SDK backend (`@opencoredev/sandbox-sdk`): one code path for every
 * provider that SDK supports. It sits BESIDE the direct Tenki/Luxor backend
 * (./tenki.ts) and the Nebius ConTree client (./contree.ts); neither is
 * replaced. See docs/SANDBOX-AGENTS-PLAN.md.
 *
 * Everything is lazy-imported so non-sandbox commands never pay for it. Keys
 * travel as `secrets`: in the sandbox environment, redacted by the SDK from
 * all output and errors, never on a command line.
 */

import type { Sandbox } from "@opencoredev/sandbox-sdk";
import type { Provider } from "@opencoredev/sandbox-sdk/provider";
import type { SdkSandboxProviderName } from "./provider.js";
import { buildHarnessBootstrap, shellQuote, type HarnessSandboxSpec } from "./run.js";
import type { TenkiRunResult, TenkiRunSpec } from "./tenki.js";

/** Where each provider's credential comes from, for `sandbox status` and errors. */
export const SDK_PROVIDER_INFO: Record<
  SdkSandboxProviderName,
  { label: string; credential: string | undefined; docs: string }
> = {
  e2b: { label: "E2B", credential: "E2B_API_KEY", docs: "https://e2b.dev" },
  daytona: { label: "Daytona", credential: "DAYTONA_API_KEY", docs: "https://daytona.io" },
  docker: {
    label: "local Docker",
    credential: undefined,
    docs: "https://docs.docker.com/get-started/get-docker/",
  },
};

/** True when the provider's credential is present (or it needs none). */
export function sdkProviderConfigured(
  name: SdkSandboxProviderName,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const variable = SDK_PROVIDER_INFO[name].credential;
  return variable === undefined || Boolean(env[variable]?.trim());
}

/** The repo is cloned under the SDK's working directory, which the sandbox user owns. */
export const SDK_WORK_DIR = "/workspace/work";

/**
 * The socket of the Docker context the user has selected. The SDK only reads
 * DOCKER_HOST and otherwise assumes /var/run/docker.sock, which is wrong for
 * Colima, OrbStack and any non-default context, so ask the docker CLI. Returns
 * undefined (SDK default) when DOCKER_HOST is set, the CLI is missing, or the
 * endpoint is not a unix socket.
 */
export async function activeDockerHost(
  env: NodeJS.ProcessEnv = process.env,
): Promise<string | undefined> {
  if (env.DOCKER_HOST?.trim()) {
    return undefined;
  }
  try {
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const { stdout } = await promisify(execFile)(
      "docker",
      ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"],
      { timeout: 5000 },
    );
    const host = stdout.trim();
    return host.startsWith("unix:///") ? host : undefined;
  } catch {
    return undefined;
  }
}

export type SdkProviderLoader = (name: SdkSandboxProviderName) => Promise<Provider>;

/** Loads one provider adapter. Each import is literal so the bundler can inline it. */
export const loadSdkProvider: SdkProviderLoader = async (name) => {
  switch (name) {
    case "e2b":
      return (await import("@opencoredev/sandbox-sdk/e2b")).e2b();
    case "daytona":
      return (await import("@opencoredev/sandbox-sdk/daytona")).daytona();
    case "docker": {
      const dockerHost = await activeDockerHost();
      return (await import("@opencoredev/sandbox-sdk/local")).local(
        dockerHost ? { dockerHost } : {},
      );
    }
  }
};

export type SdkRunSpec = TenkiRunSpec & { provider: SdkSandboxProviderName };

export type SdkRunDeps = {
  load?: SdkProviderLoader;
  /** Receives output as it arrives. Defaults to the process's own streams. */
  onChunk?: (chunk: { stream: "stdout" | "stderr"; text: string }) => void;
};

function defaultOnChunk(chunk: { stream: "stdout" | "stderr"; text: string }): void {
  (chunk.stream === "stderr" ? process.stderr : process.stdout).write(chunk.text);
}

/**
 * Creates the sandbox with a hard lifetime so an orphan expires by itself.
 * A provider that cannot enforce one says so with `unsupported`; that is
 * retried without the lifetime, and the `finally` in the caller still
 * destroys the sandbox on every normal exit.
 */
async function createWithLifetime(
  provider: Provider,
  secrets: Record<string, string> | undefined,
  lifetimeMs: number,
): Promise<Sandbox> {
  const { createSandbox, SandboxError } = await import("@opencoredev/sandbox-sdk");
  const base = { labels: { app: "tokenrelay" }, ...(secrets ? { secrets } : {}) };
  try {
    return await createSandbox(provider, { ...base, timeoutMs: lifetimeMs });
  } catch (err) {
    if (err instanceof SandboxError && err.code === "unsupported") {
      return await createSandbox(provider, base);
    }
    throw err;
  }
}

/**
 * One command in a disposable sandbox: create, run under `sh -lc` with output
 * streamed live, read any requested files while the sandbox is alive, destroy.
 * Returns the same result shape as the Tenki backend so the command layer
 * renders every provider the same way; stdout/stderr in the result are what
 * was already streamed.
 */
export async function runSdkCommand(
  spec: SdkRunSpec,
  deps: SdkRunDeps = {},
): Promise<TenkiRunResult> {
  const onChunk = deps.onChunk ?? defaultOnChunk;
  const provider = await (deps.load ?? loadSdkProvider)(spec.provider);
  const timeoutMs = (spec.timeoutSeconds ?? 900) * 1000;
  // Room for the create and the file reads on top of the command itself.
  const box = await createWithLifetime(provider, spec.env, timeoutMs + 5 * 60_000);
  const artifacts = new Map<string, Uint8Array>();
  const fetchErrors = new Map<string, string>();
  try {
    const handle = box.run(`sh -lc ${shellQuote(spec.command)}`, { timeoutMs });
    for await (const chunk of handle) {
      onChunk(chunk);
    }
    const result = await handle;
    for (const path of spec.fetches ?? []) {
      try {
        artifacts.set(path, await box.files.read(path, { as: "bytes" }));
      } catch (err) {
        fetchErrors.set(path, err instanceof Error ? err.message : String(err));
      }
    }
    // A killed command (timeout) has no exit code; 124 is what timeout(1) uses.
    const exitCode = result.exitCode ?? 124;
    return {
      status: {
        raw: {},
        state: result.ok ? "succeeded" : "failed",
        stdout: result.stdout,
        stderr: result.timedOut
          ? `${result.stderr}\nsandbox command timed out after ${timeoutMs / 1000}s\n`
          : result.stderr,
        exitCode,
        resultImageUuid: undefined,
      },
      artifacts,
      fetchErrors,
    };
  } finally {
    await box.destroy().catch(() => {});
  }
}

/**
 * Headless harness session: the same `command -v`-guarded bootstrap the other
 * backends use (install tooling, clone pushed state, run the harness), with
 * the inference and Tavily keys passed as secrets.
 */
export async function runSdkHarness(
  spec: HarnessSandboxSpec & {
    provider: SdkSandboxProviderName;
    fetches?: string[] | undefined;
  },
  deps: SdkRunDeps = {},
): Promise<TenkiRunResult> {
  const env: Record<string, string> = {
    NEBIUS_API_KEY: spec.apiKey,
    ...(spec.tavilyApiKey ? { TAVILY_API_KEY: spec.tavilyApiKey } : {}),
  };
  return runSdkCommand(
    {
      provider: spec.provider,
      command: buildHarnessBootstrap({ ...spec, workDir: spec.workDir ?? SDK_WORK_DIR }),
      env,
      timeoutSeconds: spec.timeoutSeconds ?? 1800,
      fetches: spec.fetches,
    },
    deps,
  );
}
