import { describe, expect, test } from "vitest";
import { SNAPSHOT_CATALOG, acceptsReasoningEffort, buildCatalog } from "@tokenrelay/models";
import { stripRejectedReasoningEffort } from "../../cli/src/lib/nebius-client.js";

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
});
