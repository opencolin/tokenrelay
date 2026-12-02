import { describe, expect, test } from "vitest";
import { SNAPSHOT_CATALOG, acceptsReasoningEffort, buildCatalog } from "@tokenrelay/models";
import {
  allowMissingThinkingOnRejection,
  stripRejectedReasoningEffort,
} from "../../cli/src/lib/nebius-client.js";
import { newToolCallIndexState, resolveToolCallIndex } from "../../cli/src/lib/nebius-stream.js";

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
      stripRejectedReasoningEffort(payload, '{"detail":"Unsupported parameter: reasoning_effort"}'),
    ).toBe(true);
    expect(payload.reasoning_effort).toBeUndefined();
    expect(acceptsReasoningEffort("acme/strict")).toBe(false);

    const other: Record<string, unknown> = { model: "acme/other", reasoning_effort: "low" };
    expect(stripRejectedReasoningEffort(other, '{"detail":"context length exceeded"}')).toBe(false);
    expect(other.reasoning_effort).toBe("low");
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
});
