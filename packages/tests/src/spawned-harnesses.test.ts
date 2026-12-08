import { describe, expect, it } from "vitest";
import {
  ALL_HARNESSES,
  HARNESS_BIN,
  HARNESS_INSTALL,
  HARNESS_LABEL,
} from "../../cli/src/lib/harness.js";
import { isHarnessImplemented } from "../../cli/src/lib/harness-registry.js";
import { buildCopilotEnv } from "../../cli/src/lib/harnesses/copilot.js";
import { buildCrushConfig } from "../../cli/src/lib/harnesses/crush.js";
import { buildGooseEnv } from "../../cli/src/lib/harnesses/goose.js";
import { buildKimiConfig, kimiAlias } from "../../cli/src/lib/harnesses/kimi.js";
import { buildQwenSettings } from "../../cli/src/lib/harnesses/qwen.js";
import type { AgentSetup } from "../../cli/src/lib/harnesses/spawned.js";

const KEY = "secret-key-value";
const glm = { id: "zai-org/GLM-5.4", name: "GLM-5.4", context: 1048576, output: 131072 };
const kimi = { id: "moonshotai/Kimi-K3.1", name: "Kimi K3.1", context: 262144, output: 16384 };
const setup: AgentSetup = {
  apiKey: KEY,
  baseUrl: "https://api.tokenfactory.nebius.com/v1",
  model: glm,
  models: [glm, kimi],
};

describe("spawned OpenAI-compatible harnesses", () => {
  it("registers every new agent with a binary, label, install hint and loader", () => {
    for (const id of ["qwen", "crush", "goose", "kimi", "copilot"] as const) {
      expect(ALL_HARNESSES).toContain(id);
      expect(HARNESS_BIN[id]).toBe(id);
      expect(HARNESS_LABEL[id]).toBeTruthy();
      expect(HARNESS_INSTALL[id].command).toBeTruthy();
      expect(isHarnessImplemented(id)).toBe(true);
    }
  });

  it("qwen: openai auth, one entry per model, key by env var name only", () => {
    const settings = buildQwenSettings(setup) as any;
    expect(settings.security.auth.selectedType).toBe("openai");
    expect(settings.model.name).toBe(glm.id);
    expect(settings.modelProviders.openai).toHaveLength(2);
    expect(settings.modelProviders.openai[0]).toMatchObject({
      id: glm.id,
      envKey: "NEBIUS_API_KEY",
      baseUrl: setup.baseUrl,
    });
    expect(JSON.stringify(settings)).not.toContain(KEY);
  });

  it("crush: openai-compat provider, both model slots set, key left for Crush to expand", () => {
    const config = buildCrushConfig(setup) as any;
    expect(config.providers.nebius).toMatchObject({
      type: "openai-compat",
      base_url: setup.baseUrl,
      api_key: "$NEBIUS_API_KEY",
    });
    expect(config.models.large).toEqual({ provider: "nebius", model: glm.id });
    expect(config.models.small).toEqual(config.models.large);
    expect(config.providers.nebius.models[0].default_max_tokens).toBe(32000);
    expect(config.providers.nebius.models[1].default_max_tokens).toBe(16384);
    expect(JSON.stringify(config)).not.toContain(KEY);
  });

  it("goose: host and request path are split the way Goose joins them", () => {
    expect(buildGooseEnv(setup)).toEqual({
      GOOSE_PROVIDER: "openai",
      GOOSE_MODEL: glm.id,
      OPENAI_HOST: "https://api.tokenfactory.nebius.com",
      OPENAI_BASE_PATH: "v1/chat/completions",
      OPENAI_API_KEY: KEY,
    });
  });

  it("kimi: aliases without slashes, tool_use tagged, key by env var name only", () => {
    expect(kimiAlias(glm.id)).toBe("zai-org-GLM-5.4");
    const toml = buildKimiConfig(setup);
    expect(toml).toContain('default_model = "zai-org-GLM-5.4"');
    expect(toml).toContain('[models."moonshotai-Kimi-K3.1"]');
    expect(toml).toContain('api_key_env = "NEBIUS_API_KEY"');
    expect(toml).toContain("max_context_size = 1048576");
    expect(toml.match(/capabilities = \["tool_use"\]/g)).toHaveLength(2);
    expect(toml).not.toContain(KEY);
  });

  it("copilot: bring-your-own-model variables", () => {
    expect(buildCopilotEnv(setup)).toEqual({
      COPILOT_PROVIDER_TYPE: "openai",
      COPILOT_PROVIDER_BASE_URL: setup.baseUrl,
      COPILOT_PROVIDER_API_KEY: KEY,
      COPILOT_MODEL: glm.id,
    });
  });
});
