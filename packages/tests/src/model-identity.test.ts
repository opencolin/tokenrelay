import { afterEach, describe, expect, test } from "vitest";
import { GLM_5_2, setActiveProvider, type ModelDefinition } from "@tokenrelay/models";
import { toOpenAIMessages } from "../../cli/src/lib/claude/translate-request.js";
import {
  EMPTY_CODEX_TOOL_TRANSLATION,
  toChatPayload,
} from "../../cli/src/lib/codex/translate-request.js";
import { toCodexModelCatalogEntry } from "../../cli/src/lib/codex/catalog.js";
import { modelIdentityPrompt } from "../../cli/src/lib/model-identity.js";

const NEON = {
  ...GLM_5_2,
  id: "google/gemini-4-neon",
  name: "Gemini 4 Neon",
} as ModelDefinition;

const ALL = ["Anthropic Claude", "OpenAI GPT", "xAI Grok", "Google Gemini"];
const denied = (text: string) => {
  const list = /You are not (.+?);/.exec(text)?.[1] ?? "";
  return ALL.filter((vendor) => list.includes(vendor));
};

afterEach(() => setActiveProvider("nebius"));

describe("model identity text", () => {
  test("on Nebius: open-weight, Nebius, and none of the closed vendors", () => {
    const text = modelIdentityPrompt(GLM_5_2);
    expect(text).toContain("an open-weight model served by Nebius Token Factory");
    expect(denied(text)).toEqual(ALL);
  });

  test("on another provider: names it, and says nothing about Nebius or open weights", () => {
    setActiveProvider("openrouter");
    for (const text of [modelIdentityPrompt(NEON), modelIdentityPrompt()]) {
      expect(text).toContain("served by OpenRouter");
      expect(text).not.toMatch(/nebius|open-weight/i);
    }
  });

  test.each([
    ["google/gemini-4-neon", "Gemini 4 Neon", "Google Gemini"],
    ["anthropic/claude-sonnet-5.5", "Claude Sonnet 5.5", "Anthropic Claude"],
    ["openai/gpt-5.4", "GPT-5.4", "OpenAI GPT"],
    ["o4-mini", "o4-mini", "OpenAI GPT"],
    ["x-ai/grok-4.7", "Grok 4.7", "xAI Grok"],
  ])("%s is not told it is not %s", (id, name, vendor) => {
    setActiveProvider("openrouter");
    const text = modelIdentityPrompt({ id, name });
    expect(text).toContain(`answer "${name}"`);
    expect(denied(text)).toEqual(ALL.filter((other) => other !== vendor));
  });

  test.each([
    ["openrouter", "openrouter/auto"],
    ["trustedrouter", "trustedrouter/zdr"],
  ])("%s: the route %s makes no claim about the model behind it", (provider, id) => {
    setActiveProvider(provider);
    const text = modelIdentityPrompt({ id, name: "Route" });
    expect(text).toContain("picks a model for each request");
    expect(denied(text)).toEqual([]);
  });
});

describe("identity in the requests", () => {
  test("Claude Code", () => {
    setActiveProvider("openrouter");
    const [system] = toOpenAIMessages({ messages: [{ role: "user", content: "hi" }] }, NEON);
    expect(system?.content).toBe(modelIdentityPrompt(NEON));
  });

  test("Codex names the model answering, not the one the session started on", () => {
    setActiveProvider("aisa");
    const payload = toChatPayload(
      { model: NEON.id, input: "hi" },
      {
        modelId: GLM_5_2.id,
        targetModelId: GLM_5_2.id,
        modelName: GLM_5_2.name,
        modelDefinition: GLM_5_2,
      },
      false,
      EMPTY_CODEX_TOOL_TRANSLATION,
      { requestedModelId: NEON.id, targetModelId: NEON.id, definition: NEON, memory: false },
      10,
    ) as { messages: Array<{ content: string }> };
    expect(payload.messages[0]?.content).toBe(modelIdentityPrompt(NEON));
  });
});

test("Codex is only told about input types it accepts", () => {
  const definition = {
    ...NEON,
    modalities: { input: ["text", "image", "video", "audio", "pdf"], output: ["text"] },
  } as ModelDefinition;
  expect(toCodexModelCatalogEntry({ id: NEON.id, definition }).input_modalities).toEqual([
    "text",
    "image",
  ]);
});
