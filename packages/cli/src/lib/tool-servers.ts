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
 * Nothing durable is written: Claude Code gets an owner-only temp file, Codex
 * gets `-c` flags naming an env var, OpenCode gets a config block that reads
 * the env var. The key never appears in argv.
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

function objectKeys(value: unknown): string[] {
  return value && typeof value === "object" && !Array.isArray(value) ? Object.keys(value) : [];
}

/** Parse a JSON file, or undefined if it is missing or not plain JSON. */
function readJsonFile(file: string): Record<string, unknown> | undefined {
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
