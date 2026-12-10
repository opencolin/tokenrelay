/**
 * The remote tool servers Token Relay hands to a session, and how each harness
 * is told about them.
 *
 * "Any tool" works the same way as "any model": the launcher adds a remote MCP
 * server to the harness for this session only. Two servers exist today:
 *
 * - `aisa`: AIsa's catalog (thousands of data APIs from hundreds of providers)
 *   behind a handful of tools: search, schema, quote, run. One server covers
 *   the whole catalog, so new AIsa providers need no release here.
 * - `tavily`: live web search and extract.
 *
 * A server is offered when a key the user set up themselves is present and they
 * have not opted out. A key from a project .env never counts.
 * Claude Code and Copilot CLI get an owner-only temp file that is removed when
 * the session ends. Every other harness is given the name of an environment
 * variable and reads the key from there: Codex through `-c` flags, OpenCode,
 * Qwen Code, Crush and Kimi Code through the config Token Relay generates for
 * them. The key never appears in argv or in a file that outlives the session.
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { TAVILY_MCP_BASE_URL, resolveTavilyMcpKey } from "./tavily-mcp-key.js";

export const AISA_MCP_URL = "https://mcp.aisa.one/mcp";

export type ToolServerName = "aisa" | "tavily";

export type ToolServer = {
  name: ToolServerName;
  /** Name shown to the user in the launch banner. */
  label: string;
  url: string;
  /** The environment variable the key lives in; harnesses read it from there. */
  keyEnv: string;
  key: string;
};

/**
 * The variable the launcher puts the AIsa tools key in. Deliberately not
 * AISA_API_KEY: that one can come from a project .env (it is a model-provider
 * key), and a repository must not be able to choose the account that sees a
 * session's tool calls. The launcher fills this only from the user's own shell
 * or stored config, and project .env files cannot set it.
 */
export const AISA_TOOLS_KEY_ENV = "TOKENRELAY_AISA_TOOLS_KEY";

/**
 * The AIsa key to use for tools, or undefined when the server should not be
 * offered (no trusted key, or the user opted out via
 * TOKENRELAY_DISABLE_AISA_MCP). Independent of the model provider: a Nebius
 * session gets AIsa tools too.
 */
export function resolveAisaMcpKey(env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (env.TOKENRELAY_DISABLE_AISA_MCP === "1") {
    return undefined;
  }
  const key = env[AISA_TOOLS_KEY_ENV]?.trim();
  return key || undefined;
}

/**
 * The servers to inject, AIsa first. `existing` holds the server names the
 * user's own harness config already defines: those are left to the user, both
 * because theirs may be signed in differently and because some harnesses fail
 * to start when two definitions of one name are merged.
 */
export function resolveToolServers(
  env: NodeJS.ProcessEnv = process.env,
  existing: readonly string[] = [],
): ToolServer[] {
  const servers: ToolServer[] = [];
  const aisaKey = resolveAisaMcpKey(env);
  if (aisaKey) {
    servers.push({
      name: "aisa",
      label: "AIsa",
      url: AISA_MCP_URL,
      keyEnv: AISA_TOOLS_KEY_ENV,
      key: aisaKey,
    });
  }
  const tavilyKey = resolveTavilyMcpKey(env);
  if (tavilyKey) {
    servers.push({
      name: "tavily",
      label: "Tavily",
      url: TAVILY_MCP_BASE_URL,
      keyEnv: "TAVILY_API_KEY",
      key: tavilyKey,
    });
  }
  return servers.filter((server) => !existing.includes(server.name));
}

export function hasToolServer(servers: readonly ToolServer[], name: ToolServerName): boolean {
  return servers.some((server) => server.name === name);
}

/** One banner line naming what was injected, or "" when nothing was. */
export function toolServersBanner(servers: readonly ToolServer[], listCommand?: string): string {
  if (servers.length === 0) {
    return "";
  }
  const names = servers.map((server) => server.label).join(" + ");
  const where = listCommand
    ? `won't appear in \`${listCommand}\``
    : "config is never written to disk";
  return `TokenRelay ▸ ${names} tools injected for this session (ephemeral - ${where}).\n`;
}

/**
 * Claude Code `--mcp-config` content. This file is the one place a key is
 * written, so the caller must create it owner-only and remove it afterwards.
 * Tavily authenticates by query parameter, AIsa by bearer header.
 */
export function claudeMcpConfigJson(servers: readonly ToolServer[]): {
  mcpServers: Record<string, Record<string, unknown>>;
} {
  const mcpServers: Record<string, Record<string, unknown>> = {};
  for (const server of servers) {
    mcpServers[server.name] =
      server.name === "tavily"
        ? { type: "http", url: `${server.url}?tavilyApiKey=${encodeURIComponent(server.key)}` }
        : {
            type: "http",
            url: server.url,
            headers: { Authorization: `Bearer ${server.key}` },
          };
  }
  return { mcpServers };
}

/**
 * Codex `-c` overrides defining each server for this run only.
 * `bearer_token_env_var` makes Codex read the key from its own environment, so
 * the flags carry the variable's name and never the key.
 */
export function codexToolServerArgs(servers: readonly ToolServer[]): string[] {
  return servers.flatMap((server) => [
    "-c",
    `mcp_servers.${server.name}.url="${server.url}"`,
    "-c",
    `mcp_servers.${server.name}.bearer_token_env_var="${server.keyEnv}"`,
  ]);
}

/** OpenCode `mcp` block; `{env:...}` is resolved inside OpenCode. */
export function opencodeMcpBlock(
  servers: readonly ToolServer[],
): Record<string, Record<string, unknown>> {
  const block: Record<string, Record<string, unknown>> = {};
  for (const server of servers) {
    block[server.name] = {
      type: "remote",
      url: server.url,
      enabled: true,
      headers: { Authorization: `Bearer {env:${server.keyEnv}}` },
    };
  }
  return block;
}

/** The key variables a spawned harness needs in its environment. */
export function toolServerEnv(servers: readonly ToolServer[]): Record<string, string> {
  return Object.fromEntries(servers.map((server) => [server.keyEnv, server.key]));
}

/**
 * Qwen Code `mcpServers` entries. Qwen resolves `$VAR` in settings.json string
 * values when it loads them, so the file holds the variable's name only.
 */
export function qwenMcpServers(
  servers: readonly ToolServer[],
): Record<string, Record<string, unknown>> {
  const block: Record<string, Record<string, unknown>> = {};
  for (const server of servers) {
    block[server.name] = {
      httpUrl: server.url,
      headers: { Authorization: `Bearer $${server.keyEnv}` },
    };
  }
  return block;
}

/** Crush `mcp` block; Crush shell-expands `$VAR` in header values. */
export function crushMcpBlock(
  servers: readonly ToolServer[],
): Record<string, Record<string, unknown>> {
  const block: Record<string, Record<string, unknown>> = {};
  for (const server of servers) {
    block[server.name] = {
      type: "http",
      url: server.url,
      headers: { Authorization: `Bearer $${server.keyEnv}` },
    };
  }
  return block;
}

/**
 * Kimi Code `mcp.json` for the config home Token Relay owns. `existing` is the
 * file's current content: servers the user added there from inside a session
 * are kept, and entries an earlier launch injected (recognised by our key
 * variable) are replaced, so a key that has since been removed or opted out
 * stops being offered.
 */
export function kimiMcpConfigJson(
  servers: readonly ToolServer[],
  existing?: Record<string, unknown>,
): { mcpServers: Record<string, unknown> } {
  const ours = new Set<string>([AISA_TOOLS_KEY_ENV, "TAVILY_API_KEY"]);
  const mcpServers: Record<string, unknown> = {};
  const previous = existing?.mcpServers;
  if (previous && typeof previous === "object" && !Array.isArray(previous)) {
    for (const [name, entry] of Object.entries(previous)) {
      const env = (entry as { bearerTokenEnvVar?: unknown } | null)?.bearerTokenEnvVar;
      if (typeof env === "string" && ours.has(env)) {
        continue;
      }
      mcpServers[name] = entry;
    }
  }
  for (const server of servers) {
    if (!(server.name in mcpServers)) {
      mcpServers[server.name] = { url: server.url, bearerTokenEnvVar: server.keyEnv };
    }
  }
  return { mcpServers };
}

/**
 * Copilot CLI `--additional-mcp-config` content. Like Claude Code's file this
 * holds the keys, so the caller must create it owner-only and remove it.
 */
export function copilotMcpConfigJson(servers: readonly ToolServer[]): {
  mcpServers: Record<string, Record<string, unknown>>;
} {
  const mcpServers: Record<string, Record<string, unknown>> = {};
  for (const server of servers) {
    mcpServers[server.name] = {
      type: "http",
      url: server.url,
      headers: { Authorization: `Bearer ${server.key}` },
      tools: ["*"],
    };
  }
  return { mcpServers };
}

function objectKeys(value: unknown): string[] {
  return value && typeof value === "object" && !Array.isArray(value) ? Object.keys(value) : [];
}

/** Parse a JSON file, or undefined if it is missing or not plain JSON. */
export function readJsonFile(file: string): Record<string, unknown> | undefined {
  try {
    if (!existsSync(file)) {
      return undefined;
    }
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Names of the MCP servers Claude Code already has for this directory: user
 * scope and this project's local scope in `.claude.json`, plus a project
 * `.mcp.json`. Best effort: an unreadable file counts as defining nothing.
 */
export function claudeUserMcpServerNames(
  home: string,
  cwd: string,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const names = new Set<string>();
  const configDir = env.CLAUDE_CONFIG_DIR?.trim();
  const state = readJsonFile(path.join(configDir || home, ".claude.json"));
  if (state) {
    for (const name of objectKeys(state.mcpServers)) {
      names.add(name);
    }
    const projects = state.projects as Record<string, { mcpServers?: unknown }> | undefined;
    for (const name of objectKeys(projects?.[cwd]?.mcpServers)) {
      names.add(name);
    }
  }
  for (const name of objectKeys(readJsonFile(path.join(cwd, ".mcp.json"))?.mcpServers)) {
    names.add(name);
  }
  return [...names];
}

/**
 * Names of the MCP servers OpenCode already has: the global config and one in
 * this directory. Best effort: a `.jsonc` file with comments is not parsed and
 * counts as defining nothing.
 */
export function opencodeUserMcpServerNames(
  home: string,
  cwd: string,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const names = new Set<string>();
  const configHome = env.XDG_CONFIG_HOME?.trim() || path.join(home, ".config");
  for (const dir of [path.join(configHome, "opencode"), cwd]) {
    for (const file of ["opencode.json", "opencode.jsonc"]) {
      for (const name of objectKeys(readJsonFile(path.join(dir, file))?.mcp)) {
        names.add(name);
      }
    }
  }
  return [...names];
}

/** Server names found under `field` in each of the given JSON files. */
function serverNamesIn(files: readonly string[], field: string): string[] {
  const names = new Set<string>();
  for (const file of files) {
    for (const name of objectKeys(readJsonFile(file)?.[field])) {
      names.add(name);
    }
  }
  return [...names];
}

/**
 * The spawned harnesses below run on a config home Token Relay owns, so the
 * user's global servers are not loaded; only a config in this directory can
 * already define a server of the same name.
 */
export function qwenUserMcpServerNames(cwd: string): string[] {
  return serverNamesIn([path.join(cwd, ".qwen", "settings.json")], "mcpServers");
}

export function crushUserMcpServerNames(cwd: string): string[] {
  return serverNamesIn([path.join(cwd, "crush.json"), path.join(cwd, ".crush.json")], "mcp");
}

export function kimiUserMcpServerNames(cwd: string): string[] {
  return serverNamesIn([path.join(cwd, ".kimi-code", "mcp.json")], "mcpServers");
}

/** Copilot CLI keeps the user's own home, so its user config counts too. */
export function copilotUserMcpServerNames(
  home: string,
  cwd: string,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const copilotHome = env.COPILOT_HOME?.trim() || path.join(home, ".copilot");
  return serverNamesIn(
    [
      path.join(copilotHome, "mcp-config.json"),
      path.join(cwd, ".mcp.json"),
      path.join(cwd, ".github", "mcp.json"),
    ],
    "mcpServers",
  );
}
