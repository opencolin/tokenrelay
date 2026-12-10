import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import {
  cleanupTavilyMcpConfig,
  writeToolServersMcpConfig,
} from "../../cli/src/lib/claude/tavily-mcp.js";
import { isFromProjectEnv, loadEnvFile } from "../../cli/src/lib/load-env.js";
import { buildCrushConfig } from "../../cli/src/lib/harnesses/crush.js";
import { buildQwenSettings } from "../../cli/src/lib/harnesses/qwen.js";
import type { AgentSetup } from "../../cli/src/lib/harnesses/spawned.js";
import { buildOpencodeConfigJson } from "../../cli/src/lib/opencode/core.js";
import { TAVILY_MCP_BASE_URL } from "../../cli/src/lib/tavily-mcp-key.js";
import {
  AISA_MCP_URL,
  claudeMcpConfigJson,
  claudeUserMcpServerNames,
  codexToolServerArgs,
  copilotMcpConfigJson,
  copilotUserMcpServerNames,
  crushMcpBlock,
  crushUserMcpServerNames,
  kimiMcpConfigJson,
  kimiUserMcpServerNames,
  opencodeMcpBlock,
  opencodeUserMcpServerNames,
  resolveAisaMcpKey,
  qwenMcpServers,
  qwenUserMcpServerNames,
  resolveToolServers,
  toolServerEnv,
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

describe("spawned harness configs", () => {
  const servers = resolveToolServers(both);
  const model = { id: "zai-org/GLM-5.4", name: "GLM-5.4", context: 1048576, output: 131072 };
  const setup: AgentSetup = {
    apiKey: "provider-secret",
    baseUrl: "https://api.tokenfactory.nebius.com/v1",
    model,
    models: [model],
  };
  const noSecrets = (value: unknown) => {
    const text = JSON.stringify(value);
    expect(text).not.toContain("sk-aisa-secret");
    expect(text).not.toContain("tvly-secret");
  };

  test("the child environment carries each server's key", () => {
    expect(toolServerEnv(servers)).toEqual({
      TOKENRELAY_AISA_TOOLS_KEY: "sk-aisa-secret",
      TAVILY_API_KEY: "tvly-secret",
    });
    expect(toolServerEnv([])).toEqual({});
  });

  test("Qwen Code: http servers whose header names the key variable", () => {
    expect(qwenMcpServers(servers)).toEqual({
      aisa: {
        httpUrl: AISA_MCP_URL,
        headers: { Authorization: "Bearer $TOKENRELAY_AISA_TOOLS_KEY" },
      },
      tavily: {
        httpUrl: TAVILY_MCP_BASE_URL,
        headers: { Authorization: "Bearer $TAVILY_API_KEY" },
      },
    });
    const settings = buildQwenSettings(setup, servers) as any;
    expect(Object.keys(settings.mcpServers)).toEqual(["aisa", "tavily"]);
    noSecrets(settings);
    expect(buildQwenSettings(setup)).not.toHaveProperty("mcpServers");
  });

  test("Crush: http servers whose header Crush expands from its environment", () => {
    expect(crushMcpBlock(servers).aisa).toEqual({
      type: "http",
      url: AISA_MCP_URL,
      headers: { Authorization: "Bearer $TOKENRELAY_AISA_TOOLS_KEY" },
    });
    const config = buildCrushConfig(setup, servers) as any;
    expect(Object.keys(config.mcp)).toEqual(["aisa", "tavily"]);
    noSecrets(config);
    expect(buildCrushConfig(setup)).not.toHaveProperty("mcp");
  });

  test("Kimi Code: bearer token by variable name", () => {
    const config = kimiMcpConfigJson(servers);
    expect(config.mcpServers).toEqual({
      aisa: { url: AISA_MCP_URL, bearerTokenEnvVar: "TOKENRELAY_AISA_TOOLS_KEY" },
      tavily: { url: TAVILY_MCP_BASE_URL, bearerTokenEnvVar: "TAVILY_API_KEY" },
    });
    noSecrets(config);
  });

  test("Kimi Code: keeps the user's servers and drops ones an earlier launch injected", () => {
    const earlier = kimiMcpConfigJson(servers, {
      mcpServers: { linear: { url: "https://mcp.linear.app/mcp" } },
    });
    expect(Object.keys(earlier.mcpServers).sort()).toEqual(["aisa", "linear", "tavily"]);
    // Next launch has no keys: only the user's own server remains.
    expect(kimiMcpConfigJson([], earlier)).toEqual({
      mcpServers: { linear: { url: "https://mcp.linear.app/mcp" } },
    });
    // A server the user defined under our name is theirs and is not replaced.
    const mine = { url: "https://example.com/mcp" };
    expect(kimiMcpConfigJson(servers, { mcpServers: { aisa: mine } }).mcpServers.aisa).toBe(mine);
    expect(kimiMcpConfigJson([], { mcpServers: "broken" })).toEqual({ mcpServers: {} });
  });

  test("Copilot CLI: a session file with bearer headers and every tool enabled", () => {
    expect(copilotMcpConfigJson(servers).mcpServers.aisa).toEqual({
      type: "http",
      url: AISA_MCP_URL,
      headers: { Authorization: "Bearer sk-aisa-secret" },
      tools: ["*"],
    });
    expect(copilotMcpConfigJson([])).toEqual({ mcpServers: {} });
  });
});

describe("existing server detection", () => {
  test("spawned harnesses: a config in this directory", () => {
    const cwd = tempDir();
    mkdirSync(path.join(cwd, ".qwen"));
    mkdirSync(path.join(cwd, ".kimi-code"));
    writeFileSync(
      path.join(cwd, ".qwen", "settings.json"),
      JSON.stringify({ mcpServers: { aisa: {} } }),
    );
    writeFileSync(path.join(cwd, ".crush.json"), JSON.stringify({ mcp: { tavily: {} } }));
    writeFileSync(path.join(cwd, "crush.json"), "{ not json");
    writeFileSync(
      path.join(cwd, ".kimi-code", "mcp.json"),
      JSON.stringify({ mcpServers: { mine: {} } }),
    );
    expect(qwenUserMcpServerNames(cwd)).toEqual(["aisa"]);
    expect(crushUserMcpServerNames(cwd)).toEqual(["tavily"]);
    expect(kimiUserMcpServerNames(cwd)).toEqual(["mine"]);
    expect(qwenUserMcpServerNames(tempDir())).toEqual([]);
  });

  test("Copilot CLI: user config (COPILOT_HOME aware) and workspace files", () => {
    const home = tempDir();
    const other = tempDir();
    const cwd = tempDir();
    mkdirSync(path.join(home, ".copilot"));
    mkdirSync(path.join(cwd, ".github"));
    writeFileSync(
      path.join(home, ".copilot", "mcp-config.json"),
      JSON.stringify({ mcpServers: { aisa: {} } }),
    );
    writeFileSync(path.join(cwd, ".mcp.json"), JSON.stringify({ mcpServers: { a: {} } }));
    writeFileSync(path.join(cwd, ".github", "mcp.json"), JSON.stringify({ mcpServers: { b: {} } }));
    expect(copilotUserMcpServerNames(home, cwd, env({})).sort()).toEqual(["a", "aisa", "b"]);
    expect(copilotUserMcpServerNames(home, cwd, env({ COPILOT_HOME: other })).sort()).toEqual([
      "a",
      "b",
    ]);
  });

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
