import { describe, expect, test } from "vitest";
import { memory } from "@opencoredev/sandbox-sdk/memory";
import { listSandboxes } from "@opencoredev/sandbox-sdk";
import {
  isSdkSandboxProvider,
  resolveSandboxProvider,
} from "../../cli/src/lib/sandbox/provider.js";
import {
  SDK_WORK_DIR,
  runSdkCommand,
  runSdkHarness,
  sdkProviderConfigured,
} from "../../cli/src/lib/sandbox/sdk.js";

/** An in-memory provider whose `sh` records what it was asked to run. */
function fakeProvider(behaviour?: { exitCode?: number; writes?: Record<string, string> }) {
  const scripts: string[] = [];
  const envs: Record<string, string>[] = [];
  const provider = memory({
    handlers: {
      sh: async (ctx) => {
        scripts.push(ctx.args.at(-1) ?? "");
        envs.push({ ...ctx.env });
        for (const [path, content] of Object.entries(behaviour?.writes ?? {})) {
          await ctx.files.write(path, content);
        }
        ctx.stdout(`out key=${ctx.env.NEBIUS_API_KEY ?? "none"}\n`);
        ctx.stderr("warn\n");
        return behaviour?.exitCode ?? 0;
      },
    },
  });
  return { provider, scripts, envs, load: async () => provider };
}

describe("sandbox provider selection", () => {
  test("Sandbox SDK providers resolve and are told apart from tenki and contree", () => {
    for (const name of ["e2b", "daytona", "docker"] as const) {
      expect(resolveSandboxProvider(name, {} as NodeJS.ProcessEnv)).toBe(name);
      expect(isSdkSandboxProvider(name)).toBe(true);
    }
    expect(isSdkSandboxProvider("tenki")).toBe(false);
    expect(isSdkSandboxProvider("contree")).toBe(false);
    // The default is still the direct Tenki/Luxor backend.
    expect(resolveSandboxProvider(undefined, {} as NodeJS.ProcessEnv)).toBe("tenki");
    expect(() => resolveSandboxProvider("nope", {} as NodeJS.ProcessEnv)).toThrow(/e2b, daytona/);
  });

  test("credential checks read each provider's own variable", () => {
    expect(sdkProviderConfigured("e2b", {} as NodeJS.ProcessEnv)).toBe(false);
    expect(sdkProviderConfigured("e2b", { E2B_API_KEY: "x" } as NodeJS.ProcessEnv)).toBe(true);
    expect(sdkProviderConfigured("daytona", { E2B_API_KEY: "x" } as NodeJS.ProcessEnv)).toBe(false);
    expect(sdkProviderConfigured("docker", {} as NodeJS.ProcessEnv)).toBe(true);
  });
});

describe("runSdkCommand", () => {
  test("streams output live, returns the result, and destroys the sandbox", async () => {
    const { provider, scripts, load } = fakeProvider();
    const chunks: { stream: string; text: string }[] = [];
    const result = await runSdkCommand(
      { provider: "docker", command: "echo it's fine" },
      { load, onChunk: (chunk) => chunks.push(chunk) },
    );
    expect(scripts).toEqual(["echo it's fine"]);
    expect(chunks.map((c) => c.stream).sort()).toEqual(["stderr", "stdout"]);
    expect(result.status.state).toBe("succeeded");
    expect(result.status.exitCode).toBe(0);
    expect(result.status.stdout).toContain("out key=none");
    expect(await listSandboxes(provider)).toEqual([]);
  });

  test("a failing command reports its exit code and still cleans up", async () => {
    const { provider, load } = fakeProvider({ exitCode: 3 });
    const result = await runSdkCommand(
      { provider: "docker", command: "false" },
      { load, onChunk: () => {} },
    );
    expect(result.status.state).toBe("failed");
    expect(result.status.exitCode).toBe(3);
    expect(await listSandboxes(provider)).toEqual([]);
  });

  test("fetches files from the live sandbox and reports missing ones", async () => {
    const { load } = fakeProvider({ writes: { "/workspace/out.txt": "artifact!" } });
    const result = await runSdkCommand(
      {
        provider: "docker",
        command: "make",
        fetches: ["/workspace/out.txt", "/workspace/missing.txt"],
      },
      { load, onChunk: () => {} },
    );
    expect(new TextDecoder().decode(result.artifacts.get("/workspace/out.txt"))).toBe("artifact!");
    expect(result.fetchErrors.has("/workspace/missing.txt")).toBe(true);
  });

  test("keys reach the sandbox as secrets and are redacted from output", async () => {
    const { envs, load } = fakeProvider();
    const chunks: string[] = [];
    const result = await runSdkCommand(
      { provider: "docker", command: "env", env: { NEBIUS_API_KEY: "nb-secret-value-123" } },
      { load, onChunk: (chunk) => chunks.push(chunk.text) },
    );
    expect(envs[0]?.NEBIUS_API_KEY).toBe("nb-secret-value-123");
    expect(chunks.join("")).not.toContain("nb-secret-value-123");
    expect(result.status.stdout).not.toContain("nb-secret-value-123");
  });
});

describe("runSdkHarness", () => {
  test("runs the shared bootstrap, cloning under the SDK work dir, with keys as secrets", async () => {
    const { scripts, envs, load } = fakeProvider();
    await runSdkHarness(
      {
        provider: "e2b",
        harness: "claude",
        passthrough: ["-p", "fix the test"],
        repoUrl: "https://github.com/example/repo.git",
        branch: "main",
        apiKey: "nb-key-abcdef-123456",
        tavilyApiKey: "tv-key-abcdef-123456",
      },
      { load, onChunk: () => {} },
    );
    const script = scripts[0] ?? "";
    expect(script).toContain(
      `git clone --depth 1 -b 'main' -- 'https://github.com/example/repo.git' '${SDK_WORK_DIR}'`,
    );
    expect(script).toContain(`cd '${SDK_WORK_DIR}'`);
    expect(script).toContain("reclaude '-p' 'fix the test'");
    expect(script).not.toContain("nb-key-abcdef-123456");
    expect(envs[0]?.NEBIUS_API_KEY).toBe("nb-key-abcdef-123456");
    expect(envs[0]?.TAVILY_API_KEY).toBe("tv-key-abcdef-123456");
  });
});
