import { resolveClaudeModel } from "../claude/defaults.js";
import { HARNESS } from "../harness.js";
import { defineHarness } from "../harness-types.js";
import { resolveNebiusApiKey, resolveNebiusBaseUrl, missingApiKeyMessage } from "../nebius-core.js";
import { claudeRunsInBackground, runClaudeNebius } from "../claude/core.js";
import { cleanupTavilyMcpConfig, writeToolServersMcpConfig } from "../claude/tavily-mcp.js";
import {
  claudeUserMcpServerNames,
  hasToolServer,
  resolveToolServers,
  toolServersBanner,
} from "../tool-servers.js";
import { readAgentModelPreference, recordAgentModel } from "../model-preferences.js";

/** Resolve a Claude model, falling back to the default if the value is invalid. */
function resolveClaudeModelSafe(value: string | undefined) {
  try {
    return resolveClaudeModel(value);
  } catch {
    return resolveClaudeModel(undefined);
  }
}

export default defineHarness({
  id: HARNESS.CLAUDE,
  label: "Claude Code",

  async run(ctx) {
    const apiKey = await resolveNebiusApiKey({
      apiKey: ctx.apiKey,
      home: ctx.home,
    });
    if (!apiKey) {
      throw new Error(missingApiKeyMessage("Pass --api-key"));
    }

    // Model precedence: explicit --model/--main wins and is remembered;
    // otherwise the last model used (persisted by the daemon on /model changes),
    // then the default. A stale/invalid stored id safely falls back.
    const requested = ctx.main ?? (await readAgentModelPreference("claude"));
    const selectedModel = resolveClaudeModelSafe(requested);
    if (ctx.main) {
      await recordAgentModel("claude", selectedModel.definition.id);
    }
    // Tool-server auto-inject: hand the session AIsa's and Tavily's remote MCP
    // servers (whichever have a key) via an ephemeral --mcp-config. Skipped
    // under --strict-mcp-config ("use exactly the servers I passed"), and for
    // any server the user already has under the same name.
    const passthrough = ctx.passthrough ?? [];
    const servers = passthrough.includes("--strict-mcp-config")
      ? []
      : resolveToolServers(process.env, claudeUserMcpServerNames(ctx.home, process.cwd()));
    const mcpConfig = servers.length > 0 ? writeToolServersMcpConfig(servers) : undefined;
    const args = mcpConfig ? [...passthrough, "--mcp-config", mcpConfig.path] : passthrough;

    const launchOptions = {
      apiKey,
      baseUrl: resolveNebiusBaseUrl(),
      modelId: selectedModel.alias,
      ...(args.length > 0 ? { args } : {}),
      ...(hasToolServer(servers, "tavily") ? { tavilyMcpInjected: true } : {}),
      ...(mcpConfig ? { toolsBanner: toolServersBanner(servers, "claude mcp list") } : {}),
    };
    try {
      const result = await runClaudeNebius(launchOptions);
      if (typeof result.status === "number") {
        process.exitCode = result.status;
      }
    } finally {
      // In --bg mode Claude Code outlives the foreground process; leave the
      // config file for the detached worker (tmpdir cleanup owns it then).
      if (mcpConfig && !claudeRunsInBackground(args)) {
        cleanupTavilyMcpConfig(mcpConfig.dir);
      }
    }
    return {};
  },
});
