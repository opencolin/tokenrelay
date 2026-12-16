import { resolveCodexModel } from "../codex/defaults.js";
import { runCodexNebius } from "../codex/core.js";
import { HARNESS } from "../harness.js";
import { defineHarness, type HarnessContext, type HarnessResult } from "../harness-types.js";
import { resolveNebiusApiKey, resolveNebiusBaseUrl, missingApiKeyMessage } from "../nebius-core.js";
import { chooseAgentModel } from "../model-flag.js";

export default defineHarness({
  id: HARNESS.CODEX,
  label: "Codex",

  async run(ctx: HarnessContext): Promise<HarnessResult> {
    const apiKey = await resolveNebiusApiKey({
      apiKey: ctx.apiKey,
      home: ctx.home,
    });
    if (!apiKey) {
      throw new Error(missingApiKeyMessage("Pass --api-key"));
    }

    const selectedModel = await chooseAgentModel("codex", ctx.main, resolveCodexModel);
    const result = await runCodexNebius({
      apiKey,
      baseUrl: resolveNebiusBaseUrl(),
      home: ctx.home,
      modelId: selectedModel.id,
      ...(ctx.passthrough ? { args: ctx.passthrough } : {}),
    });
    if (typeof result.status === "number") {
      process.exitCode = result.status;
    }
    return {};
  },
});
