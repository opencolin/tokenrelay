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
  kimiMcpConfigJson,
  kimiUserMcpServerNames,
  readJsonFile,
  resolveToolServers,
} from "../tool-servers.js";

/** Kimi Code names models by alias; a Nebius id has slashes, so flatten it. */
export function kimiAlias(modelId: string): string {
  return modelId.replace(/[^A-Za-z0-9._-]+/g, "-");
}

const toml = (value: string) => JSON.stringify(value);

/**
 * Kimi Code config.toml. "openai" is Chat Completions; the key comes from the
 * named env var. A model its catalogue does not know is assumed to have no
 * tools unless tagged, and max_context_size is required.
 */
export function buildKimiConfig(setup: AgentSetup): string {
  const provider = agentProvider(setup);
  const lines = [
    `default_model = ${toml(kimiAlias(setup.model.id))}`,
    "",
    `[providers.${provider.id}]`,
    `type = "openai"`,
    `base_url = ${toml(setup.baseUrl)}`,
    `api_key_env = ${toml(provider.keyEnv)}`,
  ];
  for (const model of setup.models) {
    lines.push(
      "",
      `[models.${toml(kimiAlias(model.id))}]`,
      `provider = ${toml(provider.id)}`,
      `model = ${toml(model.id)}`,
      `max_context_size = ${model.context}`,
      `capabilities = ["tool_use"]`,
    );
  }
  return `${lines.join("\n")}\n`;
}

export default defineHarness({
  id: HARNESS.KIMI,
  label: "Kimi Code",

  async run(ctx: HarnessContext): Promise<HarnessResult> {
    const setup = await resolveAgentSetup(ctx);
    const home = agentHome(ctx, HARNESS.KIMI);
    writeAgentFile(join(home, "config.toml"), buildKimiConfig(setup));
    // Rewritten every launch, so a server stops being offered once its key is
    // gone. It names the key's variable; the key itself is never in the file.
    const toolServers = resolveToolServers(process.env, kimiUserMcpServerNames(process.cwd()));
    const mcpFile = join(home, "mcp.json");
    writeAgentFile(
      mcpFile,
      `${JSON.stringify(kimiMcpConfigJson(toolServers, readJsonFile(mcpFile)), null, 2)}\n`,
    );
    // Declines Kimi's offer to import a legacy ~/.kimi setup into this home.
    writeAgentFile(join(home, ".skip-migration-from-kimi-cli"), "");
    return runAgent({
      id: HARNESS.KIMI,
      setup,
      env: { KIMI_CODE_HOME: home },
      passthrough: ctx.passthrough,
      toolServers,
    });
  },
});
