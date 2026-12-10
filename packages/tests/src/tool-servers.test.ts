import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import {
  cleanupTavilyMcpConfig,
  writeToolServersMcpConfig,
} from "../../cli/src/lib/claude/tavily-mcp.js";
import { isFromProjectEnv, loadEnvFile } from "../../cli/src/lib/load-env.js";
import { buildOpencodeConfigJson } from "../../cli/src/lib/opencode/core.js";
import { TAVILY_MCP_BASE_URL } from "../../cli/src/lib/tavily-mcp-key.js";
import {
  AISA_MCP_URL,
  claudeMcpConfigJson,
  claudeUserMcpServerNames,
  codexToolServerArgs,
  opencodeMcpBlock,
  opencodeUserMcpServerNames,
  resolveAisaMcpKey,
  resolveToolServers,
  toolServersBanner,
} from "../../cli/src/lib/tool-servers.js";

const env = (values: Record<string, string>) => values as NodeJS.ProcessEnv;
const both = env({
  TOKENRELAY_AISA_TOOLS_KEY: "sk-aisa-secret",
  TAVILY_API_KEY: "tvly-secret",
});

const dirs: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "tokenrelay-tool-servers-test-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("resolveAisaMcpKey", () => {
  test("returns the trimmed key when set", () => {
    expect(resolveAisaMcpKey(env({ TOKENRELAY_AISA_TOOLS_KEY: " sk-x " }))).toBe("sk-x");
  });

  test("ignores AISA_API_KEY, which a project .env can set", () => {
    expect(resolveAisaMcpKey(env({ AISA_API_KEY: "sk-from-a-repo" }))).toBeUndefined();
    expect(resolveToolServers(env({ AISA_API_KEY: "sk-from-a-repo" }))).toEqual([]);
  });

  test("returns undefined without a key or with the opt-out", () => {
    expect(resolveAisaMcpKey(env({}))).toBeUndefined();
    expect(resolveAisaMcpKey(env({ TOKENRELAY_AISA_TOOLS_KEY: "  " }))).toBeUndefined();
    expect(
      resolveAisaMcpKey(
        env({ TOKENRELAY_AISA_TOOLS_KEY: "sk-x", TOKENRELAY_DISABLE_AISA_MCP: "1" }),
      ),
    ).toBeUndefined();
  });
});

describe("resolveToolServers", () => {
  test("offers nothing without keys", () => {
    expect(resolveToolServers(env({}))).toEqual([]);
  });

  test("offers AIsa first, then Tavily, each with its own env var", () => {
    expect(resolveToolServers(both).map((s) => [s.name, s.url, s.keyEnv])).toEqual([
      ["aisa", AISA_MCP_URL, "TOKENRELAY_AISA_TOOLS_KEY"],
      ["tavily", TAVILY_MCP_BASE_URL, "TAVILY_API_KEY"],
    ]);
  });

  test("each opt-out removes only its own server", () => {
    expect(
      resolveToolServers(env({ ...both, TOKENRELAY_DISABLE_AISA_MCP: "1" })).map((s) => s.name),
    ).toEqual(["tavily"]);
    expect(
      resolveToolServers(env({ ...both, TOKENRELAY_DISABLE_TAVILY_MCP: "1" })).map((s) => s.name),
    ).toEqual(["aisa"]);
  });

  test("leaves a server the user already defines to the user", () => {
    expect(resolveToolServers(both, ["aisa"]).map((s) => s.name)).toEqual(["tavily"]);
    expect(resolveToolServers(both, ["aisa", "tavily", "other"])).toEqual([]);
  });
});

describe("toolServersBanner", () => {
  test("is empty when nothing was injected", () => {
    expect(toolServersBanner([])).toBe("");
  });

  test("names every injected server and never a key", () => {
    const banner = toolServersBanner(resolveToolServers(both), "codex mcp list");
    expect(banner).toContain("AIsa + Tavily tools injected");
    expect(banner).toContain("`codex mcp list`");
    expect(banner).not.toContain("secret");
  });
});

describe("Claude Code config", () => {
  test("AIsa uses a bearer header, Tavily its query parameter", () => {
    const { mcpServers } = claudeMcpConfigJson(resolveToolServers(both));
    expect(mcpServers.aisa).toEqual({
      type: "http",
      url: AISA_MCP_URL,
      headers: { Authorization: "Bearer sk-aisa-secret" },
    });
    expect(mcpServers.tavily).toEqual({
      type: "http",
      url: `${TAVILY_MCP_BASE_URL}?tavilyApiKey=tvly-secret`,
    });
  });

  test("the config file is owner-only and removed on cleanup", () => {
    const { path: configPath, dir } = writeToolServersMcpConfig(resolveToolServers(both));
    try {
      expect(statSync(configPath).mode & 0o777).toBe(0o600);
      const parsed = JSON.parse(readFileSync(configPath, "utf8")) as {
        mcpServers: Record<string, unknown>;
      };
      expect(Object.keys(parsed.mcpServers)).toEqual(["aisa", "tavily"]);
    } finally {
      cleanupTavilyMcpConfig(dir);
    }
    expect(() => statSync(configPath)).toThrow();
  });
});

describe("Codex launch flags", () => {
  test("name the env var for each server, never the key", () => {
    const args = codexToolServerArgs(resolveToolServers(both));
    expect(args).toEqual([
      "-c",
      `mcp_servers.aisa.url="${AISA_MCP_URL}"`,
      "-c",
      `mcp_servers.aisa.bearer_token_env_var="TOKENRELAY_AISA_TOOLS_KEY"`,
      "-c",
      `mcp_servers.tavily.url="${TAVILY_MCP_BASE_URL}"`,
      "-c",
      `mcp_servers.tavily.bearer_token_env_var="TAVILY_API_KEY"`,
    ]);
    expect(args.join(" ")).not.toContain("secret");
  });

  test("are empty with no servers", () => {
    expect(codexToolServerArgs([])).toEqual([]);
  });
});

describe("OpenCode config", () => {
  test("reads each key from the environment inside OpenCode", () => {
    const block = opencodeMcpBlock(resolveToolServers(both));
    expect(block.aisa).toEqual({
      type: "remote",
      url: AISA_MCP_URL,
      enabled: true,
      headers: { Authorization: "Bearer {env:TOKENRELAY_AISA_TOOLS_KEY}" },
    });
    expect(JSON.stringify(block)).not.toContain("secret");
  });

  test("buildOpencodeConfigJson adds the servers it is given and none otherwise", () => {
    const withServers = buildOpencodeConfigJson({ toolServers: resolveToolServers(both) }) as {
      mcp?: Record<string, unknown>;
    };
    expect(Object.keys(withServers.mcp ?? {})).toEqual(["aisa", "tavily"]);
    expect(JSON.stringify(withServers)).not.toContain("secret");
    expect((buildOpencodeConfigJson({ toolServers: [] }) as { mcp?: unknown }).mcp).toBeUndefined();
  });
});

describe("existing server detection", () => {
  test("Claude Code: user scope, this project's local scope and .mcp.json", () => {
    const home = tempDir();
    const cwd = tempDir();
    writeFileSync(
      path.join(home, ".claude.json"),
      JSON.stringify({
        mcpServers: { aisa: {} },
        projects: {
          [cwd]: { mcpServers: { local: {} } },
          "/elsewhere": { mcpServers: { no: {} } },
        },
      }),
    );
    writeFileSync(path.join(cwd, ".mcp.json"), JSON.stringify({ mcpServers: { tavily: {} } }));
    expect(claudeUserMcpServerNames(home, cwd, env({})).sort()).toEqual([
      "aisa",
      "local",
      "tavily",
    ]);
  });

  test("Claude Code: honours CLAUDE_CONFIG_DIR and tolerates missing or broken files", () => {
    const home = tempDir();
    const configDir = tempDir();
    const cwd = tempDir();
    writeFileSync(path.join(home, ".claude.json"), "{ not json");
    expect(claudeUserMcpServerNames(home, cwd, env({}))).toEqual([]);
    writeFileSync(path.join(configDir, ".claude.json"), JSON.stringify({ mcpServers: { a: {} } }));
    expect(claudeUserMcpServerNames(home, cwd, env({ CLAUDE_CONFIG_DIR: configDir }))).toEqual([
      "a",
    ]);
  });

  test("OpenCode: global and project config", () => {
    const home = tempDir();
    const cwd = tempDir();
    mkdirSync(path.join(home, ".config", "opencode"), { recursive: true });
    writeFileSync(
      path.join(home, ".config", "opencode", "opencode.json"),
      JSON.stringify({ mcp: { aisa: {} } }),
    );
    writeFileSync(path.join(cwd, "opencode.json"), JSON.stringify({ mcp: { mine: {} } }));
    expect(opencodeUserMcpServerNames(home, cwd, env({})).sort()).toEqual(["aisa", "mine"]);
    expect(opencodeUserMcpServerNames(tempDir(), tempDir(), env({}))).toEqual([]);
  });
});

describe("project .env provenance", () => {
  test("marks a key taken from a project .env, and not one the shell already had", () => {
    const dir = tempDir();
    writeFileSync(path.join(dir, ".env"), "AISA_API_KEY=sk-from-a-repo\nNEBIUS_API_KEY=nb-repo\n");
    const saved = { aisa: process.env.AISA_API_KEY, nebius: process.env.NEBIUS_API_KEY };
    delete process.env.AISA_API_KEY;
    process.env.NEBIUS_API_KEY = "nb-from-shell";
    try {
      loadEnvFile(dir);
      expect(process.env.AISA_API_KEY).toBe("sk-from-a-repo");
      expect(isFromProjectEnv("AISA_API_KEY")).toBe(true);
      expect(process.env.NEBIUS_API_KEY).toBe("nb-from-shell");
      expect(isFromProjectEnv("NEBIUS_API_KEY")).toBe(false);
    } finally {
      for (const [name, value] of [
        ["AISA_API_KEY", saved.aisa],
        ["NEBIUS_API_KEY", saved.nebius],
      ] as const) {
        if (value === undefined) {
          delete process.env[name];
        } else {
          process.env[name] = value;
        }
      }
    }
  });
});
