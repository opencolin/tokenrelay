import { resolveClaudeModel } from "../claude/defaults.js";
import { HARNESS } from "../harness.js";
import { defineHarness } from "../harness-types.js";
import { resolveNebiusApiKey, resolveNebiusBaseUrl, missingApiKeyMessage } from "../nebius-core.js";
import { claudeRunsInBackground, runClaudeNebius } from "../claude/core.js";
import {
  cleanupTavilyMcpConfig,
  shouldInjectTavilyMcp,
  writeTavilyMcpConfig,
} from "../claude/tavily-mcp.js";
import { chooseAgentModel } from "../model-flag.js";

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

    const selectedModel = await chooseAgentModel("claude", ctx.main, resolveClaudeModel);
    // Tavily MCP auto-inject: when a Tavily key is configured, hand the
    // session Tavily's remote MCP server via an ephemeral --mcp-config (see
    // claude/tavily-mcp.ts for the skip conditions and key handling).
    const passthrough = ctx.passthrough ?? [];
    const tavilyKey = process.env.TAVILY_API_KEY?.trim();
    const tavilyMcp =
      tavilyKey && shouldInjectTavilyMcp(passthrough, process.env)
        ? writeTavilyMcpConfig(tavilyKey)
        : undefined;
    const args = tavilyMcp ? [...passthrough, "--mcp-config", tavilyMcp.path] : passthrough;

    const launchOptions = {
      apiKey,
      baseUrl: resolveNebiusBaseUrl(),
      modelId: selectedModel.alias,
      ...(args.length > 0 ? { args } : {}),
      ...(tavilyMcp ? { tavilyMcpInjected: true } : {}),
    };
    try {
      const result = await runClaudeNebius(launchOptions);
      if (typeof result.status === "number") {
        process.exitCode = result.status;
      }
    } finally {
      // In --bg mode Claude Code outlives the foreground process; leave the
      // config file for the detached worker (tmpdir cleanup owns it then).
      if (tavilyMcp && !claudeRunsInBackground(args)) {
        cleanupTavilyMcpConfig(tavilyMcp.dir);
      }
    }
    return {};
  },
});
