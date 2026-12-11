import { describe, expect, test } from "vitest";
import type { ModelDefinition } from "../../models/src/index.js";
import { AISA_TOOLS_GUIDANCE, hasAisaTools } from "../../cli/src/lib/aisa-guidance.js";
import { toOpenAIMessages } from "../../cli/src/lib/claude/translate-request.js";
import {
  EMPTY_CODEX_TOOL_TRANSLATION,
  toChatPayload,
} from "../../cli/src/lib/codex/translate-request.js";
import type { ResponsesRequest } from "../../cli/src/lib/codex/wire-types.js";
import { buildOpencodeConfigJson } from "../../cli/src/lib/opencode/core.js";
import { OPENCODE_BUILD_PROMPT } from "../../cli/src/lib/opencode/defaults.js";
import { resolveToolServers } from "../../cli/src/lib/tool-servers.js";

const HEADING = "## AIsa tools";

const model: ModelDefinition = {
  id: "test/large",
  name: "Large",
  anthropicAlias: "large",
  cost: { input: 0, output: 0, cache_read: 0 },
  limit: { context: 100_000, output: 32_000 },
  attachment: false,
  reasoning: true,
  temperature: true,
  tool_call: true,
  modalities: { input: ["text"], output: ["text"] },
};

describe("guidance text", () => {
  test("names every step's tool in order and the spending rule", () => {
    const order = [
      "`search` with",
      "`batch_get_schema` with",
      "`batch_quote` with",
      "`batch_use` with",
    ];
    const positions = order.map((step) => AISA_TOOLS_GUIDANCE.indexOf(step));
    expect(positions.every((position) => position > 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(AISA_TOOLS_GUIDANCE).toContain("session_id");
    expect(AISA_TOOLS_GUIDANCE).toContain("auto_execute_eligible");
    expect(AISA_TOOLS_GUIDANCE).toContain("Never invent a tool name");
  });

  test("stays small, since it is sent with every request", () => {
    expect(AISA_TOOLS_GUIDANCE.length).toBeLessThan(2400);
  });
});

describe("hasAisaTools", () => {
  test("matches the aisa server's tools and nothing else", () => {
    expect(hasAisaTools([{ name: "Bash" }, { name: "mcp__aisa__search" }])).toBe(true);
    expect(hasAisaTools([{ name: "mcp__aisa", tools: [{ name: "search" }] }])).toBe(true);
    expect(
      hasAisaTools([{ name: "mcp__aisaother__search" }, { name: "mcp__tavily__search" }]),
    ).toBe(false);
    expect(hasAisaTools([{}, { name: "aisa" }])).toBe(false);
    expect(hasAisaTools(undefined)).toBe(false);
    expect(hasAisaTools([])).toBe(false);
  });
});

describe("Claude Code requests", () => {
  const system = (tools?: { name: string }[]) => {
    const [first] = toOpenAIMessages(
      {
        system: "You are Claude Code.",
        messages: [{ role: "user", content: "hi" }],
        ...(tools ? { tools } : {}),
      },
      model,
    );
    return String(first?.content);
  };

  test("guidance follows the harness prompt when the aisa tools are present", () => {
    const content = system([{ name: "Read" }, { name: "mcp__aisa__batch_quote" }]);
    expect(content.endsWith(AISA_TOOLS_GUIDANCE)).toBe(true);
    expect(content.indexOf("You are Claude Code.")).toBeLessThan(content.indexOf(HEADING));
  });

  test("guidance is present when the tools are only listed for lazy loading", () => {
    const listing = "Deferred tools: WebFetch mcp__aisa__account mcp__aisa__search";
    for (const content of [listing, [{ type: "text" as const, text: listing }]]) {
      const [first] = toOpenAIMessages(
        { messages: [{ role: "user", content }], tools: [{ name: "Read" }] },
        model,
      );
      expect(String(first?.content).endsWith(AISA_TOOLS_GUIDANCE)).toBe(true);
    }
  });

  test("no guidance without them", () => {
    expect(system([{ name: "Read" }])).not.toContain(HEADING);
    expect(system()).not.toContain(HEADING);
  });
});

describe("Codex requests", () => {
  const systems = (tools?: ResponsesRequest["tools"]) => {
    const request: ResponsesRequest = {
      instructions: "Codex base instructions.",
      input: [{ type: "message", role: "user", content: [{ type: "input_text", text: "Hi." }] }],
      ...(tools ? { tools } : {}),
    };
    const payload = toChatPayload(
      request,
      { modelId: model.id, targetModelId: model.id, modelName: model.name, modelDefinition: model },
      false,
      EMPTY_CODEX_TOOL_TRANSLATION,
      { requestedModelId: model.id, targetModelId: model.id, definition: model, memory: false },
      1000,
    );
    return (payload.messages as { role: string; content: unknown }[])
      .filter((message) => message.role === "system")
      .map((message) => String(message.content));
  };

  test("guidance is its own system message after the instructions", () => {
    const messages = systems([{ type: "function", name: "mcp__aisa__search" }]);
    expect(messages.at(-1)).toBe(AISA_TOOLS_GUIDANCE);
    expect(messages).toContain("Codex base instructions.");
  });

  test("a namespace entry for the server counts", () => {
    const messages = systems([
      { type: "namespace", name: "mcp__aisa__", tools: [{ name: "search" }] },
    ]);
    expect(messages.at(-1)).toBe(AISA_TOOLS_GUIDANCE);
  });

  test("no guidance without the aisa tools", () => {
    expect(systems([{ type: "function", name: "shell" }]).join("\n")).not.toContain(HEADING);
    expect(systems().join("\n")).not.toContain(HEADING);
  });
});

describe("OpenCode config", () => {
  const env = (values: Record<string, string>) => values as NodeJS.ProcessEnv;
  const buildPrompt = (toolServers: ReturnType<typeof resolveToolServers>) =>
    (buildOpencodeConfigJson({ toolServers }) as any).agent.build.prompt as string;

  test("the build agent's prompt gains the guidance when aisa is injected", () => {
    const prompt = buildPrompt(resolveToolServers(env({ TOKENRELAY_AISA_TOOLS_KEY: "k" })));
    expect(prompt).toBe(`${OPENCODE_BUILD_PROMPT}\n\n${AISA_TOOLS_GUIDANCE}`);
  });

  test("unchanged with Tavily only, or with no servers", () => {
    expect(buildPrompt(resolveToolServers(env({ TAVILY_API_KEY: "t" })))).toBe(
      OPENCODE_BUILD_PROMPT,
    );
    expect(buildPrompt([])).toBe(OPENCODE_BUILD_PROMPT);
  });
});
