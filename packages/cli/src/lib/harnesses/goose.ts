import { HARNESS } from "../harness.js";
import { defineHarness, type HarnessContext, type HarnessResult } from "../harness-types.js";
import { resolveAgentSetup, runAgent, type AgentSetup } from "./spawned.js";

/**
 * Goose reads its provider from the environment ahead of its config file, so
 * nothing is written. It wants the host and the request path separately and
 * joins them itself.
 */
export function buildGooseEnv(setup: AgentSetup): Record<string, string> {
  const url = new URL(setup.baseUrl);
  const prefix = url.pathname.replace(/^\/+|\/+$/g, "");
  const basePath = prefix ? `${prefix}/chat/completions` : "chat/completions";
  return {
    GOOSE_PROVIDER: "openai",
    GOOSE_MODEL: setup.model.id,
    OPENAI_HOST: url.origin,
    OPENAI_BASE_PATH: basePath,
    OPENAI_API_KEY: setup.apiKey,
  };
}

export default defineHarness({
  id: HARNESS.GOOSE,
  label: "Goose",

  async run(ctx: HarnessContext): Promise<HarnessResult> {
    const setup = await resolveAgentSetup(ctx);
    return runAgent({
      id: HARNESS.GOOSE,
      setup,
      env: buildGooseEnv(setup),
      passthrough: ctx.passthrough,
    });
  },
});
