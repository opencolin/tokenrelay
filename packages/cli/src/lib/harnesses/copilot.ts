import { HARNESS } from "../harness.js";
import { defineHarness, type HarnessContext, type HarnessResult } from "../harness-types.js";
import { resolveAgentSetup, runAgent, type AgentSetup } from "./spawned.js";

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
    return runAgent({
      id: HARNESS.COPILOT,
      setup,
      env: buildCopilotEnv(setup),
      passthrough: ctx.passthrough,
    });
  },
});
