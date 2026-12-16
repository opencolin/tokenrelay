import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { codexModelCatalogJson } from "./catalog.js";
import { CODEX_AUTH_ENV, CODEX_PROVIDER_ID, resolveCodexModel } from "./defaults.js";
import {
  codexArgsIgnoreUserConfig,
  codexUserMcpServerNames,
  ensureCodexGenericUserDefaults,
  readCodexUserConfig,
} from "./user-config.js";
import { TAVILY_MCP_BASE_URL, resolveTavilyMcpKey } from "../tavily-mcp-key.js";
import { getActiveProviderId } from "@tokenrelay/models";
import {} from "../daemon/launch.js";
import { activeProviderName } from "../nebius-core.js";
import { runProxiedSession, type ProxiedSessionResult } from "../proxied-session.js";

export type CodexLaunchOptions = {
  apiKey: string;
  baseUrl: string;
  home: string;
  modelId?: string;
  args?: string[];
};

export type CodexLaunchResult = {
  status: number | null;
  signal: NodeJS.Signals | null;
};

const MODEL_OVERRIDE_FLAGS = new Set(["--model", "-m"]);

/**
 * `--no-mcp` is a tokenrelay convenience for a fast, tool-light session. Codex
 * loads tools from three places: ChatGPT connectors ("apps"), plugins, and the
 * `[mcp_servers.*]` tables in config.toml. Together they can add hundreds of
 * tool definitions (seconds of startup, and more tokens than a small model's
 * whole window). The flag turns all three off for this run only:
 * `--disable apps --disable plugins`, plus an `enabled=false` override per
 * configured server (Codex has no single switch, and `-c mcp_servers={}` does
 * not clear the table). Unlike Codex's `--ignore-user-config`, this works in
 * interactive sessions as well as `exec`, and keeps the rest of the config.
 */
export function codexNoMcpArgs(args: string[], userConfig: string): string[] {
  if (!args.includes(NO_MCP_FLAG)) {
    return args;
  }
  const out = args.filter((arg) => arg !== NO_MCP_FLAG);
  out.push("--disable", "apps", "--disable", "plugins");
  for (const name of codexUserMcpServerNames(userConfig)) {
    const key = /^[A-Za-z0-9_-]+$/.test(name) ? name : JSON.stringify(name);
    out.push("-c", `mcp_servers.${key}.enabled=false`);
  }
  return out;
}

const NO_MCP_FLAG = "--no-mcp";

export async function runCodexNebius(options: CodexLaunchOptions): Promise<CodexLaunchResult> {
  const rawArgs = options.args ?? [];
  const noMcp = rawArgs.includes(NO_MCP_FLAG);
  const ignoreUserConfig = codexArgsIgnoreUserConfig(rawArgs);
  if (!ignoreUserConfig) {
    await ensureCodexGenericUserDefaults(options.home);
  }
  const userConfig = ignoreUserConfig ? "" : await readCodexUserConfig(options.home);
  const args = codexNoMcpArgs(rawArgs, userConfig);
  // Tavily MCP auto-inject, mirroring reclaude: hand the session Tavily's remote
  // MCP server when a key is configured. Codex sends the key itself via
  // bearer_token_env_var, so the launch flags carry only the env var NAME -
  // never the key. Skipped under --no-mcp / --ignore-user-config (the user
  // asked for an MCP-free or config-free startup), and when the user already
  // defines a `tavily` server: our `-c` keys would merge into their table and
  // Codex rejects the mix ("url is not supported for stdio"), failing to start.
  const tavilyMcpInjected =
    Boolean(resolveTavilyMcpKey()) &&
    !noMcp &&
    !ignoreUserConfig &&
    !codexUserMcpServerNames(userConfig).includes("tavily");

  const selectedModel = resolveCodexModel(options.modelId);
  let catalog: { path: string; cleanup: () => void } | undefined;
  const result: ProxiedSessionResult = await runProxiedSession({
    agent: "codex",
    apiKey: options.apiKey,
    baseUrl: options.baseUrl,
    modelId: selectedModel.definition.id,
    targetModelId: selectedModel.definition.id,
    modelName: selectedModel.definition.name,
    modelDefinition: selectedModel.definition,
    args,
    binary: "codex",
    keepaliveLabel: "Codex session",
    ...(tavilyMcpInjected ? { extraRegistration: { tavilyMcpInjected: true } } : {}),
    banner: (modelName) =>
      `TokenRelay ▸ Routing Codex → ${activeProviderName()} (${modelName}).${getActiveProviderId() === "openai" ? "" : " Not OpenAI."}\n` +
      (tavilyMcpInjected
        ? "TokenRelay ▸ Tavily MCP injected for this session (ephemeral - won't appear in `codex mcp list`).\n"
        : ""),
    beforeSpawn: () => {
      catalog = writeCodexModelCatalog();
      return catalog;
    },
    buildEnv: ({ authToken }) => buildCodexEnv(authToken),
    buildArgs: ({ proxyUrl, authToken, modelId, beforeSpawnResult }) => [
      ...codexArgsWithoutModelOverrides(args),
      ...codexConfigArgs(
        proxyUrl,
        authToken,
        modelId,
        (beforeSpawnResult as { path: string; cleanup: () => void } | undefined)?.path ?? "",
      ),
      ...(tavilyMcpInjected ? codexTavilyMcpConfigArgs() : []),
    ],
    afterDeregister: () => catalog?.cleanup(),
  });
  return result;
}

/**
 * `-c` overrides defining Tavily's remote MCP server for this run only.
 * `bearer_token_env_var` makes codex read the key from TAVILY_API_KEY in its
 * own environment (verified live: Tavily's MCP endpoint accepts
 * `Authorization: Bearer`), so neither argv nor any config file ever carries
 * the key, and nothing durable is written to ~/.codex.
 */
export function codexTavilyMcpConfigArgs(): string[] {
  return [
    "-c",
    `mcp_servers.tavily.url="${TAVILY_MCP_BASE_URL}"`,
    "-c",
    `mcp_servers.tavily.bearer_token_env_var="TAVILY_API_KEY"`,
  ];
}

function buildCodexEnv(authToken: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    [CODEX_AUTH_ENV]: authToken,
  };
}

function codexConfigArgs(
  proxyUrl: string,
  authToken: string,
  modelId: string,
  catalogPath: string,
): string[] {
  void authToken;
  return [
    "-c",
    `model_provider="${CODEX_PROVIDER_ID}"`,
    "-c",
    `model="${modelId}"`,
    "-c",
    `model_catalog_json="${catalogPath}"`,
    "-c",
    `model_providers.${CODEX_PROVIDER_ID}.name="TokenRelay"`,
    "-c",
    `model_providers.${CODEX_PROVIDER_ID}.base_url="${proxyUrl}/v1"`,
    "-c",
    `model_providers.${CODEX_PROVIDER_ID}.wire_api="responses"`,
    "-c",
    `model_providers.${CODEX_PROVIDER_ID}.env_key="${CODEX_AUTH_ENV}"`,
  ];
}

function writeCodexModelCatalog(): { path: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), "tokenrelay-codex-catalog-"));
  const path = join(dir, "models.json");
  writeFileSync(path, codexModelCatalogJson(), "utf8");
  return {
    path,
    cleanup: () => {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // best-effort
      }
    },
  };
}

function codexArgsWithoutModelOverrides(args: string[]): string[] {
  const sanitized: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === undefined) {
      continue;
    }
    if (MODEL_OVERRIDE_FLAGS.has(arg)) {
      i += 1;
      continue;
    }
    if (arg.startsWith("--model=")) {
      continue;
    }
    sanitized.push(arg);
  }
  return sanitized;
}
