import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  LUXOR_SESSION_TAG,
  changeLuxorSession,
  listLuxorSessions,
  luxorSessionName,
  openInteractiveLuxorSession,
  resolveLuxorCredential,
  type LuxorClient,
  type LuxorSessionHandle,
  type LuxorSessionInfo,
} from "../../cli/src/lib/sandbox/luxor-session.js";
import { buildHarnessBootstrap, buildInteractiveBootstrap } from "../../cli/src/lib/sandbox/run.js";

/** A fake Luxor workspace that records what was done to each sandbox. */
function fakeLuxor(initial: LuxorSessionInfo[] = [], bootstrapExit = 0) {
  const sessions = initial.map((session) => ({ ...session }));
  const calls: string[] = [];
  const scripts: string[] = [];
  const created: Parameters<LuxorClient["create"]>[0][] = [];
  const handle = (info: LuxorSessionInfo): LuxorSessionHandle => ({
    ...info,
    run: async (argv) => {
      scripts.push(argv.at(-1) ?? "");
      return { exitCode: bootstrapExit };
    },
    resume: async () => {
      calls.push(`resume:${info.name}`);
      info.state = "RUNNING";
    },
    pause: async () => {
      calls.push(`pause:${info.name}`);
      info.state = "PAUSED";
    },
    close: async () => {
      calls.push(`close:${info.name}`);
      info.state = "TERMINATED";
    },
    release: async () => {
      calls.push(`release:${info.name}`);
    },
  });
  const client: LuxorClient = {
    list: async (tags) => sessions.filter((s) => tags.every((tag) => s.tags.includes(tag))),
    get: async (id) => {
      const found = sessions.find((s) => s.id === id);
      if (!found) {
        throw new Error("not found");
      }
      return handle(found);
    },
    create: async (opts) => {
      created.push(opts);
      const info = {
        id: `id-${sessions.length + 1}`,
        name: opts.name,
        state: "RUNNING",
        tags: opts.tags,
      };
      sessions.push(info);
      return handle(info);
    },
  };
  return { clientFactory: async () => client, sessions, calls, scripts, created };
}

const SPEC = {
  harness: "claude" as const,
  passthrough: [],
  repoUrl: "https://github.com/example/My.Repo.git",
  branch: "main",
  apiKey: "nb-key-abcdef",
  tavilyApiKey: undefined,
  authToken: "lx_test",
};

function attachRecorder() {
  const attached: { cli: string; id: string; command: string }[] = [];
  return {
    attached,
    attach: async (cli: string, id: string, command: string) => {
      attached.push({ cli, id, command });
      return 0;
    },
  };
}

describe("luxorSessionName", () => {
  test("is stable per harness and repository, and safe as a sandbox name", () => {
    expect(luxorSessionName("claude", "https://github.com/example/My.Repo.git")).toBe(
      "relay-claude-my-repo",
    );
    expect(luxorSessionName("codex", "git@github.com:example/nemocode.git")).toBe(
      "relay-codex-nemocode",
    );
    expect(luxorSessionName("claude", "")).toBe("relay-claude-repo");
  });
});

describe("resolveLuxorCredential", () => {
  test("the environment wins; otherwise the Luxor CLI login is used", async () => {
    const home = await mkdtemp(path.join(os.tmpdir(), "relay-luxor-"));
    expect(await resolveLuxorCredential({} as NodeJS.ProcessEnv, home)).toBeUndefined();
    await mkdir(path.join(home, ".config", "luxor"), { recursive: true });
    await writeFile(
      path.join(home, ".config", "luxor", "config.yaml"),
      'api_endpoint: https://api.example\nauth_token: "lx_from_cli"\n',
    );
    expect(await resolveLuxorCredential({} as NodeJS.ProcessEnv, home)).toEqual({
      token: "lx_from_cli",
      source: "luxor-cli",
    });
    expect(
      await resolveLuxorCredential({ LUXOR_API_KEY: "lx_env" } as NodeJS.ProcessEnv, home),
    ).toEqual({ token: "lx_env", source: "environment" });
  });
});

describe("openInteractiveLuxorSession", () => {
  test("creates a tagged, named sandbox with keys in env, prepares it, and attaches to tmux", async () => {
    const luxor = fakeLuxor();
    const { attached, attach } = attachRecorder();
    const result = await openInteractiveLuxorSession(SPEC, {
      clientFactory: luxor.clientFactory,
      findCli: async () => "/bin/luxor",
      attach,
      log: () => {},
    });
    expect(result).toMatchObject({ name: "relay-claude-my-repo", created: true, exitCode: 0 });
    expect(luxor.created).toHaveLength(1);
    expect(luxor.created[0]).toMatchObject({
      name: "relay-claude-my-repo",
      tags: [LUXOR_SESSION_TAG],
      env: { NEBIUS_API_KEY: "nb-key-abcdef" },
    });
    const script = luxor.scripts[0] ?? "";
    expect(script).toContain("tmux new-session -d -s relay 'reclaude'");
    expect(script).toContain("'/home/tenki/work'");
    expect(script).not.toContain("nb-key-abcdef");
    // Released (still running), never closed.
    expect(luxor.calls).toEqual(["release:relay-claude-my-repo"]);
    expect(attached[0]).toMatchObject({ cli: "/bin/luxor", id: result.id });
    expect(attached[0]?.command).toContain("tmux attach -t =relay");
  });

  test("re-attaches to a running sandbox without creating another", async () => {
    const luxor = fakeLuxor([
      { id: "id-1", name: "relay-claude-my-repo", state: "RUNNING", tags: [LUXOR_SESSION_TAG] },
    ]);
    const { attach } = attachRecorder();
    const result = await openInteractiveLuxorSession(SPEC, {
      clientFactory: luxor.clientFactory,
      findCli: async () => "/bin/luxor",
      attach,
      log: () => {},
    });
    expect(result).toMatchObject({ id: "id-1", created: false });
    expect(luxor.created).toHaveLength(0);
  });

  test("resumes a paused sandbox, and ignores terminated or untagged ones", async () => {
    const luxor = fakeLuxor([
      { id: "old", name: "relay-claude-my-repo", state: "TERMINATED", tags: [LUXOR_SESSION_TAG] },
      { id: "other", name: "relay-claude-my-repo", state: "RUNNING", tags: ["someone-else"] },
      { id: "mine", name: "relay-claude-my-repo", state: "PAUSED", tags: [LUXOR_SESSION_TAG] },
    ]);
    const { attach } = attachRecorder();
    const result = await openInteractiveLuxorSession(SPEC, {
      clientFactory: luxor.clientFactory,
      findCli: async () => "/bin/luxor",
      attach,
      log: () => {},
    });
    expect(result.id).toBe("mine");
    expect(luxor.calls[0]).toBe("resume:relay-claude-my-repo");
  });

  test("without the Luxor CLI it fails before creating anything", async () => {
    const luxor = fakeLuxor();
    await expect(
      openInteractiveLuxorSession(SPEC, {
        clientFactory: luxor.clientFactory,
        findCli: async () => undefined,
        log: () => {},
      }),
    ).rejects.toThrow(/Luxor CLI/);
    expect(luxor.created).toHaveLength(0);
  });

  test("a failed bootstrap keeps the sandbox and never attaches", async () => {
    const luxor = fakeLuxor([], 1);
    const { attached, attach } = attachRecorder();
    await expect(
      openInteractiveLuxorSession(SPEC, {
        clientFactory: luxor.clientFactory,
        findCli: async () => "/bin/luxor",
        attach,
        log: () => {},
      }),
    ).rejects.toThrow(/kept for inspection/);
    expect(attached).toHaveLength(0);
    expect(luxor.calls).not.toContain("close:relay-claude-my-repo");
  });
});

describe("kept sandbox lifecycle", () => {
  const mine = { id: "a", name: "relay-claude-x", state: "RUNNING", tags: [LUXOR_SESSION_TAG] };
  const theirs = { id: "b", name: "agentcamp-wisp", state: "RUNNING", tags: ["agentcamp-wisp"] };

  test("ls shows only tokenrelay sandboxes", async () => {
    const luxor = fakeLuxor([mine, theirs]);
    const listed = await listLuxorSessions("lx", { clientFactory: luxor.clientFactory });
    expect(listed.map((s) => s.name)).toEqual(["relay-claude-x"]);
  });

  test("pause and rm act on a tokenrelay sandbox and refuse anyone else's", async () => {
    const luxor = fakeLuxor([mine, theirs]);
    await changeLuxorSession("pause", "relay-claude-x", "lx", {
      clientFactory: luxor.clientFactory,
    });
    await changeLuxorSession("rm", "a", "lx", { clientFactory: luxor.clientFactory });
    expect(luxor.calls).toEqual(["pause:relay-claude-x", "close:relay-claude-x"]);
    await expect(
      changeLuxorSession("rm", "agentcamp-wisp", "lx", { clientFactory: luxor.clientFactory }),
    ).rejects.toThrow(/No tokenrelay sandbox/);
    expect(luxor.calls).toHaveLength(2);
  });
});

describe("bootstrap scripts", () => {
  test("system installs go through $SUDO so a non-root sandbox user works", () => {
    const script = buildHarnessBootstrap({
      harness: "claude",
      passthrough: ["-p", "x"],
      repoUrl: "https://github.com/example/repo.git",
      apiKey: "k",
    });
    expect(script).toContain('SUDO="sudo -n"');
    expect(script).toContain("$SUDO apt-get install -y -qq git");
    expect(script).not.toMatch(/\|\| \{ apt-get/);
  });

  test("the interactive bootstrap is safe to run twice", () => {
    const script = buildInteractiveBootstrap({
      harness: "codex",
      passthrough: [],
      repoUrl: "https://github.com/example/repo.git",
      branch: "dev",
      workDir: "/home/tenki/work",
    });
    expect(script).toContain("[ -d '/home/tenki/work'/.git ] || git clone -b 'dev' --");
    expect(script).toContain("tmux has-session -t =relay 2>/dev/null || tmux new-session");
    expect(script).toContain("'recodex'");
  });
});
