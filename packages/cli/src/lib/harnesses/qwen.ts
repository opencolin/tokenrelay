import { join } from "node:path";
import { HARNESS } from "../harness.js";
import { defineHarness, type HarnessContext, type HarnessResult } from "../harness-types.js";
import {
  agentHome,
  agentProvider,
  resolveAgentSetup,
  runAgent,
  writeAgentFile,
  type AgentSetup,
} from "./spawned.js";
import {
  qwenMcpServers,
  qwenUserMcpServerNames,
  resolveToolServers,
  type ToolServer,
} from "../tool-servers.js";

/**
 * Qwen Code settings: an "openai" provider entry per Nebius model. Selecting
 * the openai auth type is what skips Qwen's sign-in picker; the key is read
 * from the env var each entry names, never from this file.
 */
export function buildQwenSettings(
  setup: AgentSetup,
  toolServers: readonly ToolServer[] = [],
): Record<string, unknown> {
  return {
    ...(toolServers.length > 0 ? { mcpServers: qwenMcpServers(toolServers) } : {}),
    security: { auth: { selectedType: "openai" } },
    modelProviders: {
      openai: setup.models.map((model) => ({
        id: model.id,
        name: model.name,
        envKey: agentProvider(setup).keyEnv,
        baseUrl: setup.baseUrl,
      })),
    },
    model: { name: setup.model.id },
  };
}

export default defineHarness({
  id: HARNESS.QWEN,
  label: "Qwen Code",

  async run(ctx: HarnessContext): Promise<HarnessResult> {
    const setup = await resolveAgentSetup(ctx);
    const home = agentHome(ctx, HARNESS.QWEN);
    const toolServers = resolveToolServers(process.env, qwenUserMcpServerNames(process.cwd()));
    writeAgentFile(
      join(home, "settings.json"),
      `${JSON.stringify(buildQwenSettings(setup, toolServers), null, 2)}\n`,
    );
    return runAgent({
      id: HARNESS.QWEN,
      setup,
      env: { QWEN_HOME: home },
      toolServers,
      passthrough: ctx.passthrough,
    });
  },
});
