/**
 * Tavily MCP auto-inject for reclaude. The proxy already emulates Claude Code's
 * native web_search via Tavily; this additionally hands the session Tavily's
 * remote MCP server (tavily_search / tavily_extract / ...) when a key is
 * configured. The config is written to an ephemeral 0600 temp file passed via
 * `--mcp-config` - argv never carries the key, and nothing durable is written.
 */

import { relayEnv } from "../env.js";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TAVILY_MCP_BASE_URL } from "../tavily-mcp-key.js";
import { claudeMcpConfigJson, type ToolServer } from "../tool-servers.js";

export const TAVILY_MCP_URL = TAVILY_MCP_BASE_URL;

export function shouldInjectTavilyMcp(args: string[], env: NodeJS.ProcessEnv): boolean {
  if (env.TOKENRELAY_DISABLE_TAVILY_MCP === "1") {
    return false;
  }
  if (!env.TAVILY_API_KEY?.trim()) {
    return false;
  }
  // --strict-mcp-config means "use exactly the servers I passed" - injecting
  // ours alongside would violate that.
  if (args.includes("--strict-mcp-config")) {
    return false;
  }
  return true;
}

export function writeTavilyMcpConfig(tavilyApiKey: string): { path: string; dir: string } {
  return writeToolServersMcpConfig([
    {
      name: "tavily",
      label: "Tavily",
      url: TAVILY_MCP_URL,
      keyEnv: "TAVILY_API_KEY",
      key: tavilyApiKey,
    },
  ]);
}

/**
 * Write the session's tool servers (AIsa, Tavily) to an ephemeral owner-only
 * `--mcp-config` file. The file holds the keys, so remove it with
 * `cleanupTavilyMcpConfig` when the session ends.
 */
export function writeToolServersMcpConfig(servers: readonly ToolServer[]): {
  path: string;
  dir: string;
} {
  const dir = mkdtempSync(join(tmpdir(), "tokenrelay-mcp-"));
  const path = join(dir, "mcp.json");
  writeFileSync(path, JSON.stringify(claudeMcpConfigJson(servers)), { mode: 0o600 });
  return { path, dir };
}

export function cleanupTavilyMcpConfig(dir: string): void {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // best-effort cleanup
  }
}
