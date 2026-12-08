import { join } from "node:path";
import { HARNESS } from "../harness.js";
import { defineHarness, type HarnessContext, type HarnessResult } from "../harness-types.js";
import {
  agentHome,
  NEBIUS_KEY_ENV,
  NEBIUS_PROVIDER_ID,
  NEBIUS_PROVIDER_NAME,
  resolveAgentSetup,
  runAgent,
  writeAgentFile,
  type AgentSetup,
} from "./spawned.js";

// Crush's own cap on a single reply; Nebius models allow far more than an
// interactive turn needs.
const CRUSH_MAX_TOKENS = 32000;

/**
 * Crush ignores OPENAI_BASE_URL, so Nebius is declared as a provider of its
 * own. `$NEBIUS_API_KEY` is expanded by Crush from its environment. Setting
 * both the large and small model is what skips the provider picker.
 */
export function buildCrushConfig(setup: AgentSetup): Record<string, unknown> {
  const selected = { provider: NEBIUS_PROVIDER_ID, model: setup.model.id };
  return {
    $schema: "https://charm.land/crush.json",
    providers: {
      [NEBIUS_PROVIDER_ID]: {
        name: NEBIUS_PROVIDER_NAME,
        type: "openai-compat",
        base_url: setup.baseUrl,
        api_key: `$${NEBIUS_KEY_ENV}`,
        models: setup.models.map((model) => ({
          id: model.id,
          name: model.name,
          context_window: model.context,
          default_max_tokens: Math.min(model.output, CRUSH_MAX_TOKENS),
        })),
      },
    },
    models: { large: selected, small: selected },
    options: { disable_provider_auto_update: true },
  };
}

export default defineHarness({
  id: HARNESS.CRUSH,
  label: "Crush",

  async run(ctx: HarnessContext): Promise<HarnessResult> {
    const setup = await resolveAgentSetup(ctx);
    const home = agentHome(ctx, HARNESS.CRUSH);
    const configDir = join(home, "config");
    writeAgentFile(
      join(configDir, "crush.json"),
      `${JSON.stringify(buildCrushConfig(setup), null, 2)}\n`,
    );
    return runAgent({
      id: HARNESS.CRUSH,
      setup,
      // The data dir holds Crush's remembered model choice, which would
      // otherwise override this config with the user's usual provider.
      env: { CRUSH_GLOBAL_CONFIG: configDir, CRUSH_GLOBAL_DATA: join(home, "data") },
      passthrough: ctx.passthrough,
    });
  },
});
