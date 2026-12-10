import { describe, expect, test } from "vitest";
import {
  isSandboxProviderWord,
  resolveSandboxProvider,
} from "../../cli/src/lib/sandbox/provider.js";
import {
  resolveTenkiAuth,
  runTenkiCommand,
  runTenkiHarness,
  type TenkiSession,
  type TenkiSessionFactory,
} from "../../cli/src/lib/sandbox/tenki.js";

const encoder = new TextEncoder();

function fakeFactory(overrides?: {
  exitCode?: number;
  files?: Record<string, string>;
  onCreate?: (opts: Parameters<TenkiSessionFactory>[0]) => void;
}): { factory: TenkiSessionFactory; calls: { run: string[][]; closed: boolean[] } } {
  const calls = { run: [] as string[][], closed: [] as boolean[] };
  const factory: TenkiSessionFactory = async (opts) => {
    overrides?.onCreate?.(opts);
    const session: TenkiSession = {
      run: async (argv) => {
        calls.run.push(argv);
        return {
          exitCode: overrides?.exitCode ?? 0,
          stdout: encoder.encode("tenki-ok\n"),
          stderr: new Uint8Array(0),
        };
      },
      readFile: async (path) => {
        const content = overrides?.files?.[path];
        if (content === undefined) {
          throw new Error(`no such file: ${path}`);
        }
        return encoder.encode(content);
      },
      close: async () => {
        calls.closed.push(true);
      },
    };
    return session;
  };
  return { factory, calls };
}

describe("Luxor naming", () => {
  test("luxor is an alias for the tenki backend", () => {
    expect(resolveSandboxProvider("luxor", {} as NodeJS.ProcessEnv)).toBe("tenki");
    expect(
      resolveSandboxProvider(undefined, {
        TOKENRELAY_SANDBOX_PROVIDER: "Luxor",
      } as NodeJS.ProcessEnv),
    ).toBe("tenki");
  });

  test("provider words are recognised after --sandbox, other words are not", () => {
    for (const word of ["luxor", "Tenki", "contree", "e2b", "daytona", "docker"]) {
      expect(isSandboxProviderWord(word)).toBe(true);
    }
    for (const word of ["exec", "-p", "fix the test", "", undefined]) {
      expect(isSandboxProviderWord(word)).toBe(false);
    }
  });

  test("LUXOR_* credentials win over TENKI_*, which still work", () => {
    expect(resolveTenkiAuth({ TENKI_API_KEY: "tk_old" } as NodeJS.ProcessEnv)).toBe("tk_old");
    expect(
      resolveTenkiAuth({ TENKI_API_KEY: "tk_old", LUXOR_API_KEY: "lx_new" } as NodeJS.ProcessEnv),
    ).toBe("lx_new");
    expect(
      resolveTenkiAuth({
        LUXOR_API_KEY: "lx_new",
        LUXOR_AUTH_TOKEN: "lx_token",
      } as NodeJS.ProcessEnv),
    ).toBe("lx_token");
    expect(resolveTenkiAuth({} as NodeJS.ProcessEnv)).toBeUndefined();
  });

  test("a live-output listener is handed to the session and the result keeps the output", async () => {
    const seen: string[] = [];
    const factory: TenkiSessionFactory = async () => ({
      run: async (_argv, opts) => {
        opts?.onOutput?.("stdout", encoder.encode("live\n"));
        return { exitCode: 0, stdout: encoder.encode("live\n"), stderr: new Uint8Array(0) };
      },
      readFile: async () => new Uint8Array(0),
      close: async () => {},
    });
    const result = await runTenkiCommand(
      {
        command: "echo live",
        onOutput: (stream, bytes) => seen.push(`${stream}:${new TextDecoder().decode(bytes)}`),
      },
      factory,
      "lx_test",
    );
    expect(seen).toEqual(["stdout:live\n"]);
    expect(result.status.stdout).toBe("live\n");
  });
});

describe("resolveSandboxProvider", () => {
  test("explicit flag and env win, invalid values throw", () => {
    expect(resolveSandboxProvider("tenki", {} as NodeJS.ProcessEnv)).toBe("tenki");
    expect(
      resolveSandboxProvider(undefined, {
        TOKENRELAY_SANDBOX_PROVIDER: "tenki",
      } as NodeJS.ProcessEnv),
    ).toBe("tenki");
    expect(() => resolveSandboxProvider("podman", {} as NodeJS.ProcessEnv)).toThrow(
      /Unknown sandbox provider/,
    );
  });

  test("defaults to tenki - credentials never switch providers, explicit contree works", () => {
    expect(resolveSandboxProvider(undefined, {} as NodeJS.ProcessEnv)).toBe("tenki");
    expect(resolveSandboxProvider(undefined, { NEBIUS_API_KEY: "k" } as NodeJS.ProcessEnv)).toBe(
      "tenki",
    );
    expect(resolveSandboxProvider("contree", {} as NodeJS.ProcessEnv)).toBe("contree");
    expect(
      resolveSandboxProvider(undefined, {
        TOKENRELAY_SANDBOX_PROVIDER: "contree",
      } as NodeJS.ProcessEnv),
    ).toBe("contree");
  });
});

describe("runTenkiCommand", () => {
  test("wraps the command in sh -lc, closes the session, maps exit codes", async () => {
    const { factory, calls } = fakeFactory();
    const result = await runTenkiCommand({ command: "echo hi" }, factory, "tk_test");
    expect(calls.run).toEqual([["sh", "-lc", "echo hi"]]);
    expect(calls.closed).toEqual([true]);
    expect(result.status.state).toBe("succeeded");
    expect(result.status.stdout).toBe("tenki-ok\n");
  });

  test("reads --fetch artifacts from the live session and reports misses", async () => {
    const { factory } = fakeFactory({ files: { "/work/out.txt": "artifact!" } });
    const result = await runTenkiCommand(
      { command: "make", fetches: ["/work/out.txt", "/work/missing.txt"] },
      factory,
      "tk_test",
    );
    expect(new TextDecoder().decode(result.artifacts.get("/work/out.txt"))).toBe("artifact!");
    expect(result.fetchErrors.get("/work/missing.txt")).toMatch(/no such file/);
  });

  test("closes the session even when the run fails", async () => {
    const { factory, calls } = fakeFactory({ exitCode: 3 });
    const result = await runTenkiCommand({ command: "false" }, factory, "tk_test");
    expect(result.status.state).toBe("failed");
    expect(result.status.exitCode).toBe(3);
    expect(calls.closed).toEqual([true]);
  });

  test("refuses to run without a credential", async () => {
    const { factory } = fakeFactory();
    await expect(runTenkiCommand({ command: "echo" }, factory, undefined)).rejects.toThrow(
      /TENKI_API_KEY/,
    );
  });
});

describe("runTenkiHarness", () => {
  test("carries keys in the session env (request body), never the command", async () => {
    let created: Parameters<TenkiSessionFactory>[0] | undefined;
    const { factory, calls } = fakeFactory({ onCreate: (opts) => (created = opts) });
    await runTenkiHarness(
      {
        harness: "claude",
        passthrough: ["-p", "task"],
        repoUrl: "https://github.com/o/r.git",
        apiKey: "nebius-secret",
        tavilyApiKey: "tvly-secret",
      },
      factory,
      "tk_test",
    );
    expect(created?.env).toEqual({
      NEBIUS_API_KEY: "nebius-secret",
      TAVILY_API_KEY: "tvly-secret",
    });
    const script = calls.run[0]?.[2] ?? "";
    expect(script).toContain("git clone");
    expect(script).toContain("reclaude");
    expect(script).not.toContain("nebius-secret");
    expect(script).not.toContain("tvly-secret");
  });
});

describe("resolveTenkiAuth", () => {
  test("prefers TENKI_AUTH_TOKEN over TENKI_API_KEY", () => {
    expect(
      resolveTenkiAuth({
        TENKI_AUTH_TOKEN: "ory_st_1",
        TENKI_API_KEY: "tk_2",
      } as NodeJS.ProcessEnv),
    ).toBe("ory_st_1");
    expect(resolveTenkiAuth({ TENKI_API_KEY: "tk_2" } as NodeJS.ProcessEnv)).toBe("tk_2");
    expect(resolveTenkiAuth({} as NodeJS.ProcessEnv)).toBeUndefined();
  });
});
