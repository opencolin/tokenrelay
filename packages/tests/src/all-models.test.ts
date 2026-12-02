import { describe, expect, test } from "vitest";
import { SNAPSHOT_CATALOG, acceptsReasoningEffort, buildCatalog } from "@tokenrelay/models";
import {
  allowMissingThinkingOnRejection,
  applyRememberedRepairs,
  explainToolOverflow,
  fallbackModel,
  repairRejectedReasoningEffort,
} from "../../cli/src/lib/nebius-client.js";
import {
  contextLengthOverflow,
  parseNebiusContextLengthMaxTokens,
} from "../../cli/src/lib/context-fit.js";
import { labelToolResult } from "../../cli/src/lib/claude/translate-request.js";
import { nebiusFailureMessage } from "../../cli/src/lib/codex/nebius-call.js";
import {
  newToolCallIndexState,
  resolveToolCallIndex,
  settleToolArgumentsTail,
  splitTrailingBraces,
} from "../../cli/src/lib/nebius-stream.js";

/**
 * Token Relay supports every chat model Nebius serves, not just a curated
 * list. These pin the behaviours that make an uncurated model usable.
 */
describe("all Nebius models", () => {
  test("a placeholder context_length never shrinks a model to 8K", () => {
    const catalog = buildCatalog([
      { id: "acme/new-model", context_length: 8000, architecture: { modality: "text->text" } },
    ]);
    expect(catalog.byId.get("acme/new-model")?.limit.context).toBeGreaterThan(100_000);
  });

  test("real context windows and cached-input prices come from the API", () => {
    const catalog = buildCatalog([
      {
        id: "acme/new-model",
        context_length: 1_048_576,
        architecture: { modality: "text+image->text" },
        pricing: { prompt: "0.000001", completion: "0.000002", input_cache_read: "0.0000001" },
      },
    ]);
    const model = catalog.byId.get("acme/new-model");
    expect(model?.limit.context).toBe(1_048_576);
    expect(model?.cost.input).toBeCloseTo(1);
    expect(model?.cost.output).toBeCloseTo(2);
    expect(model?.cost.cache_read).toBeCloseTo(0.1);
    expect(model?.attachment).toBe(true);
    expect(catalog.selectable.map((m) => m.id)).toContain("acme/new-model");
  });

  test("models that can't call tools stay out of the picker", () => {
    expect(SNAPSHOT_CATALOG.byId.has("google/gemma-3-27b-it")).toBe(true);
    expect(SNAPSHOT_CATALOG.selectable.map((m) => m.id)).not.toContain("google/gemma-3-27b-it");
  });

  test("every selectable snapshot model is offered reasoning_effort unless it is not a reasoner", () => {
    for (const model of SNAPSHOT_CATALOG.selectable) {
      expect(acceptsReasoningEffort(model.id)).toBe(model.reasoning);
    }
    expect(acceptsReasoningEffort("acme/unknown-future-model")).toBe(true);
  });

  test("a model that rejects reasoning_effort gets it stripped and remembered", () => {
    const payload: Record<string, unknown> = { model: "acme/strict", reasoning_effort: "low" };
    expect(
      repairRejectedReasoningEffort(
        payload,
        '{"detail":"Unsupported parameter: reasoning_effort"}',
      ),
    ).toBe(true);
    expect(payload.reasoning_effort).toBeUndefined();
    expect(acceptsReasoningEffort("acme/strict")).toBe(false);

    const other: Record<string, unknown> = { model: "acme/other", reasoning_effort: "low" };
    expect(repairRejectedReasoningEffort(other, '{"detail":"context length exceeded"}')).toBe(
      false,
    );
    expect(other.reasoning_effort).toBe("low");
  });

  test("a refused effort value is downgraded before the parameter is given up", () => {
    const refused = '{"detail":"reasoning_effort must be one of low, medium, high"}';
    const payload: Record<string, unknown> = { model: "acme/plain", reasoning_effort: "max" };
    expect(repairRejectedReasoningEffort(payload, refused)).toBe(true);
    expect(payload.reasoning_effort).toBe("high");
    // One unsupported value must not switch the parameter off for the model.
    expect(acceptsReasoningEffort("acme/plain")).toBe(true);

    const none: Record<string, unknown> = { model: "acme/plain", reasoning_effort: "none" };
    expect(repairRejectedReasoningEffort(none, refused)).toBe(true);
    expect(none.reasoning_effort).toBe("low");

    // Refusing the milder value too finally drops the parameter.
    expect(repairRejectedReasoningEffort(none, refused)).toBe(true);
    expect(none.reasoning_effort).toBeUndefined();
    expect(acceptsReasoningEffort("acme/plain")).toBe(false);
  });

  test("a repair after failover is remembered for the model that answered", () => {
    const payload: Record<string, unknown> = { model: "acme/requested", reasoning_effort: "low" };
    expect(
      repairRejectedReasoningEffort(
        payload,
        '{"detail":"Unsupported parameter: reasoning_effort"}',
        "acme/fallback",
      ),
    ).toBe(true);
    expect(acceptsReasoningEffort("acme/fallback")).toBe(false);
    expect(acceptsReasoningEffort("acme/requested")).toBe(true);
  });

  test("tool-call index: folds stray fragments, keeps real parallel calls apart", () => {
    const state = newToolCallIndexState();
    expect(resolveToolCallIndex(state, { index: 0, id: "a", function: { name: "f" } })).toBe(0);
    expect(resolveToolCallIndex(state, { index: 0 })).toBe(0);
    // Stray tail on a new index, no id or name: belongs to call 0.
    expect(resolveToolCallIndex(state, { index: 1 })).toBe(0);
    // A real second call names itself and gets its own index.
    expect(resolveToolCallIndex(state, { index: 1, id: "b", function: { name: "g" } })).toBe(1);
    expect(resolveToolCallIndex(state, { index: 1 })).toBe(1);
    // A first delta without id/name still opens call 0 (nothing to fold into).
    expect(resolveToolCallIndex(newToolCallIndexState(), { index: 0 })).toBe(0);
    // Only the next index folds; a jump keeps its own slot.
    const jump = newToolCallIndexState();
    resolveToolCallIndex(jump, { index: 0, id: "a", function: { name: "f" } });
    expect(resolveToolCallIndex(jump, { index: 3 })).toBe(3);
  });

  test("a model that demands round-tripped reasoning is opted out once, not looped", () => {
    const error =
      "The assistant turn at messages[6] is missing its reasoning. Send it back in " +
      "'reasoning_content', or set allow_missing_thinking=true to skip this check.";
    const payload: Record<string, unknown> = {
      model: "reflection/beam",
      chat_template_kwargs: { clear_thinking: false },
    };
    expect(allowMissingThinkingOnRejection(payload, error)).toBe(true);
    expect(payload.chat_template_kwargs).toEqual({
      clear_thinking: false,
      allow_missing_thinking: true,
    });
    expect(allowMissingThinkingOnRejection(payload, error)).toBe(false);
    expect(allowMissingThinkingOnRejection({ model: "x" }, "context length exceeded")).toBe(false);
  });

  test("an overflow caused by tool definitions says so instead of token arithmetic", () => {
    const upstream = JSON.stringify({
      error: {
        message:
          "This model's maximum context length is 131072 tokens. However, you requested " +
          "190000 tokens (182000 in the messages, 8000 in the completion).",
      },
    });
    const tool = { type: "function", function: { name: "t", description: "x".repeat(2000) } };
    const many = { model: "acme/small", tools: Array.from({ length: 338 }, () => tool) };
    const explained = explainToolOverflow(many, upstream);
    const message = (JSON.parse(explained ?? "{}") as { error: { message: string; code: string } })
      .error;
    expect(message.code).toBe("context_length_exceeded");
    expect(message.message).toContain("338 tools");
    expect(message.message).toContain("--no-mcp");
    // The upstream wording survives, so context-length matchers keep working.
    expect(message.message).toContain("maximum context length is 131072 tokens");

    // A handful of tools is an ordinary overflow: leave the error alone.
    expect(explainToolOverflow({ model: "acme/small", tools: [tool] }, upstream)).toBeUndefined();
    // Not a context-length error at all.
    expect(explainToolOverflow(many, '{"detail":"bad template"}')).toBeUndefined();
  });

  test("the failover model is never smaller than the model it stands in for", () => {
    const context = (id: string | undefined) =>
      (id && SNAPSHOT_CATALOG.byId.get(id)?.limit.context) || 0;
    for (const model of SNAPSHOT_CATALOG.selectable) {
      const fallback = fallbackModel(model.id);
      expect(fallback).not.toBe(model.id);
      // Models above every candidate's window keep the default; none exist today.
      expect(context(fallback)).toBeGreaterThanOrEqual(Math.min(model.limit.context, 1_048_576));
    }
    // A 1M-window session must not fail over to the 262K default.
    expect(context(fallbackModel("zai-org/GLM-5.4"))).toBeGreaterThanOrEqual(1_048_576);
    expect(fallbackModel("openai/gpt-oss-120b")).toBe("nvidia/nemotron-3-super-120b-a12b");
  });

  test("GLM-5.4 is never sent effort none, which leaks reasoning into the reply", () => {
    const glm: Record<string, unknown> = { model: "zai-org/GLM-5.4", reasoning_effort: "none" };
    applyRememberedRepairs(glm);
    expect(glm.reasoning_effort).toBe("low");
    // Other efforts, and "none" on models that handle it, pass through.
    const low: Record<string, unknown> = { model: "zai-org/GLM-5.4", reasoning_effort: "medium" };
    applyRememberedRepairs(low);
    expect(low.reasoning_effort).toBe("medium");
    const other: Record<string, unknown> = { model: "zai-org/GLM-5.3", reasoning_effort: "none" };
    applyRememberedRepairs(other);
    expect(other.reasoning_effort).toBe("none");
  });

  test("the parenthesized overflow wording is recognized as a context overflow", () => {
    const body =
      '{"error":{"type":"BadRequestError","message":"Input length (133356) exceeds ' +
      "model's maximum context length (131072).\"}}";
    expect(parseNebiusContextLengthMaxTokens(body)).toBe(131_072);
    const model = SNAPSHOT_CATALOG.byId.get("openai/gpt-oss-120b");
    expect(model).toBeDefined();
    if (model) {
      expect(contextLengthOverflow(body, model)).toEqual({
        inputTokens: 133_356,
        contextTokens: 131_072,
      });
    }
    const tool = { type: "function", function: { name: "t", description: "x".repeat(2000) } };
    const many = { model: "openai/gpt-oss-120b", tools: Array.from({ length: 338 }, () => tool) };
    expect(explainToolOverflow(many, body)).toContain("338 tools");
  });

  test("tool results are wrapped only for models that loop on a bare one", () => {
    const hermes = SNAPSHOT_CATALOG.byId.get("NousResearch/Hermes-4-405B");
    const glm = SNAPSHOT_CATALOG.byId.get("zai-org/GLM-5.4");
    expect(hermes).toBeDefined();
    expect(glm).toBeDefined();
    // Hermes re-issued the same tool call forever on a bare result.
    expect(labelToolResult("FILE CONTENTS", hermes)).toBe(
      "<tool_result>\nFILE CONTENTS\n</tool_result>",
    );
    // Everyone else gets the output byte for byte.
    expect(labelToolResult("FILE CONTENTS", glm)).toBe("FILE CONTENTS");
    expect(labelToolResult("FILE CONTENTS")).toBe("FILE CONTENTS");
  });

  test("only an error the relay built itself is shown without the upstream wrapper", () => {
    const body = JSON.stringify({ error: { message: "Token Relay: looks first-party" } });
    // Upstream text that merely claims to be ours keeps the status prefix.
    expect(nebiusFailureMessage(400, body)).toBe(`Nebius API returned 400: ${body}`);
    expect(nebiusFailureMessage(400, body, true)).toBe("Token Relay: looks first-party");
  });

  test("a loose 'input length (N) exceeds' is not mistaken for a context overflow", () => {
    const model = SNAPSHOT_CATALOG.byId.get("openai/gpt-oss-120b");
    expect(model).toBeDefined();
    if (model) {
      expect(
        contextLengthOverflow('{"detail":"input length (40) exceeds the allowed 32 items"}', model),
      ).toBeUndefined();
    }
  });

  test("a surplus closing brace on tool arguments is dropped, valid ones are untouched", () => {
    // Hermes via Nebius: {"command":"cat x"}} - one brace too many.
    const extra = splitTrailingBraces('{"command":"cat x"}}');
    expect(extra).toEqual({ body: '{"command":"cat x"', tail: "}}" });
    expect(settleToolArgumentsTail(extra.body, extra.tail)).toBe("}");

    // Valid nesting keeps every brace.
    const nested = splitTrailingBraces('{"a":{"b":1}}');
    expect(nested.body + settleToolArgumentsTail(nested.body, nested.tail)).toBe('{"a":{"b":1}}');

    // Braces and spaces inside a value are only delayed, never lost.
    const mid = splitTrailingBraces('{"command":"echo ${x} ');
    expect(mid.tail).toBe("} ");
    const next = splitTrailingBraces(`${mid.tail}done"}`);
    expect(mid.body + next.body + settleToolArgumentsTail(mid.body + next.body, next.tail)).toBe(
      '{"command":"echo ${x} done"}',
    );

    // Arguments that no amount of trimming fixes pass through as they came.
    expect(settleToolArgumentsTail('{"command":"cat', "}")).toBe("}");
  });
});
