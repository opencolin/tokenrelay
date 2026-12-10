import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HARNESS } from "../harness.js";
import { defineHarness, type HarnessContext, type HarnessResult } from "../harness-types.js";
import { resolveAgentSetup, runAgent, type AgentSetup } from "./spawned.js";
import {
  copilotMcpConfigJson,
  copilotUserMcpServerNames,
  resolveToolServers,
} from "../tool-servers.js";

/**
 * Copilot CLI's bring-your-own-model settings: an OpenAI-compatible endpoint,
 * a key and a model, all from the environment. Nothing is written, and the
 * user's Copilot home (sessions, sign-in) is left as it is.
 */
export function buildCopilotEnv(setup: AgentSetup): Record<string, string> {
  return {
    COPILOT_PROVIDER_TYPE: "openai",
    COPILOT_PROVIDER_BASE_URL: setup.baseUrl,
    COPILOT_PROVIDER_API_KEY: setup.apiKey,
    COPILOT_MODEL: setup.model.id,
  };
}

export default defineHarness({
  id: HARNESS.COPILOT,
  label: "Copilot CLI",

  async run(ctx: HarnessContext): Promise<HarnessResult> {
    const setup = await resolveAgentSetup(ctx);
    const toolServers = resolveToolServers(
      process.env,
      copilotUserMcpServerNames(ctx.home, process.cwd()),
    );
    if (toolServers.length === 0) {
      return runAgent({
        id: HARNESS.COPILOT,
        setup,
        env: buildCopilotEnv(setup),
        passthrough: ctx.passthrough,
      });
    }
    // Copilot takes extra servers for one session from a file. The file holds
    // the keys, so it is owner-only, outside argv, and removed afterwards.
    const dir = mkdtempSync(join(tmpdir(), "tokenrelay-mcp-"));
    const file = join(dir, "mcp.json");
    writeFileSync(file, JSON.stringify(copilotMcpConfigJson(toolServers)), { mode: 0o600 });
    try {
      return await runAgent({
        id: HARNESS.COPILOT,
        setup,
        args: ["--additional-mcp-config", `@${file}`],
        env: buildCopilotEnv(setup),
        passthrough: ctx.passthrough,
        toolServers,
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
});
