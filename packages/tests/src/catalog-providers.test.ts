import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";

import {
  PROVIDER_IDS,
  buildModelsDevCatalog,
  findProvider,
  getCatalogFor,
  getProvider,
  hasCatalogFor,
  isNativeProvider,
  isProviderId,
  listProviders,
  pickDefaultModel,
  providerForBaseUrl,
  setActiveProvider,
  type ModelsDevModel,
} from "@tokenrelay/models";
import { getClaudeHaikuSelection } from "../../cli/src/lib/claude/defaults.js";
import {
  readGlobalConfig,
  setGlobalProviderKey,
  setGlobalProviderModel,
  storedProviderKey,
} from "../../cli/src/lib/global-config.js";
import { buildCrushConfig } from "../../cli/src/lib/harnesses/crush.js";
import { buildKimiConfig } from "../../cli/src/lib/harnesses/kimi.js";
import type { AgentSetup } from "../../cli/src/lib/harnesses/spawned.js";
import { initModelCatalog } from "../../cli/src/lib/model-catalog-init.js";
import { resolveNebiusApiKey, resolveNebiusBaseUrl } from "../../cli/src/lib/nebius-core.js";
import { parseArgs } from "../../cli/src/lib/parse-args.js";

const homes: string[] = [];
async function tempHome(): Promise<string> {
  const home = await mkdtemp(path.join(os.tmpdir(), "tokenrelay-catalog-"));
  homes.push(home);
  return home;
}

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  setActiveProvider("nebius");
  await Promise.all(homes.splice(0).map((home) => rm(home, { recursive: true, force: true })));
});

const model = (id: string, extra: Partial<ModelsDevModel> = {}): ModelsDevModel => ({
  id,
  name: id,
  family: "acme",
  tool_call: true,
  reasoning: true,
  release_date: "2026-01-01",
  modalities: { input: ["text"], output: ["text"] },
  limit: { context: 200_000, output: 32_000 },
  cost: { input: 2, output: 8 },
  ...extra,
});

const ROWS: ModelsDevModel[] = [
  model("acme-pro-1", { release_date: "2026-03-01" }),
  model("acme-pro-2", {
    release_date: "2026-09-01",
    attachment: true,
    modalities: { input: ["text", "image"], output: ["text"] },
  }),
  model("acme-mini-2", { release_date: "2026-10-01", cost: { input: 0.2, output: 0.8 } }),
  model("acme-old", { release_date: "2026-11-01", status: "deprecated" }),
  model("acme-chatty", { release_date: "2026-11-15", tool_call: false }),
  model("acme-embed", { release_date: "2026-11-20", type: "embedding" }),
  model("acme-tiny-window", {
    release_date: "2026-11-25",
    limit: { context: 8_000, output: 4_000 },
  }),
];

describe("provider registry", () => {
  test("Nebius and AIsa stay hand-tuned, and the catalog adds the rest", () => {
    expect(PROVIDER_IDS).toEqual(["nebius", "aisa"]);
    expect(isNativeProvider("nebius")).toBe(true);
    expect(isNativeProvider("openai")).toBe(false);
    expect(listProviders().length).toBeGreaterThan(200);
    expect(
      listProviders()
        .slice(0, 2)
        .map((p) => p.id),
    ).toEqual(["nebius", "aisa"]);
  });

  test("a catalog provider has a URL, a key variable and no fixed default model", () => {
    const openai = getProvider("openai");
    expect(openai).toMatchObject({
      baseUrl: "https://api.openai.com/v1",
      keyEnv: "OPENAI_API_KEY",
      baseUrlEnv: "OPENAI_BASE_URL",
      source: "catalog",
    });
    expect(openai.defaultModelId).toBeUndefined();
  });

  test("the generated list never shadows a hand-tuned provider", () => {
    expect(getProvider("nebius").source).toBe("native");
    const ids = listProviders().map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("every catalog provider has an https URL without a trailing slash and one key variable", () => {
    for (const provider of listProviders()) {
      expect(provider.baseUrl, provider.id).toMatch(/^https:\/\/.+[^/]$/);
      expect(provider.keyEnv, provider.id).toMatch(/^[A-Z0-9_]+$/);
      expect(provider.baseUrlEnv, provider.id).toMatch(/^[A-Z0-9_]+_BASE_URL$/);
    }
  });

  test("unknown ids are rejected", () => {
    expect(isProviderId("no-such-provider")).toBe(false);
    expect(findProvider("no-such-provider")).toBeUndefined();
    expect(() => getProvider("no-such-provider")).toThrow(/relay providers/);
  });

  test("sandbox provider names are not model providers", () => {
    // `relay sandbox --provider tenki` must not be read as a model provider.
    expect(isProviderId("tenki")).toBe(false);
    expect(isProviderId("contree")).toBe(false);
    expect(parseArgs(["sandbox", "status", "--provider", "tenki"]).flags.provider).toBeUndefined();
    expect(parseArgs(["--provider", "groq", "claude"]).flags.provider).toBe("groq");
  });

  test("a session's base URL names its provider", () => {
    expect(providerForBaseUrl("https://api.openai.com/v1")).toBe("openai");
    expect(providerForBaseUrl("https://api.openai.com/v1/")).toBe("openai");
    expect(providerForBaseUrl("https://api.aisa.one/v1")).toBe("aisa");
    expect(providerForBaseUrl("https://example.invalid/v1")).toBe("nebius");
    expect(providerForBaseUrl(undefined)).toBe("nebius");
  });
});

describe("catalog from models.dev rows", () => {
  test("keeps only models that can drive a coding agent", () => {
    const catalog = buildModelsDevCatalog("openai", ROWS);
    expect(catalog.selectable.map((m) => m.id).sort()).toEqual([
      "acme-mini-2",
      "acme-pro-1",
      "acme-pro-2",
      "acme-tiny-window",
    ]);
    expect(catalog.byId.has("acme-embed")).toBe(false);
    // Known to the catalog (for cost and limits) but not offered.
    expect(catalog.byId.get("acme-chatty")?.tool_call).toBe(false);
  });

  test("starts on the newest full-size model, not a reduced or retired one", () => {
    expect(pickDefaultModel(ROWS)).toBe("acme-pro-2");
    const catalog = buildModelsDevCatalog("openai", ROWS);
    expect(catalog.defaultModel.id).toBe("acme-pro-2");
    expect(catalog.selectable[0]?.id).toBe("acme-pro-2");
  });

  test("the user's saved model wins, unless the provider dropped it", () => {
    expect(
      buildModelsDevCatalog("openai", ROWS, { defaultModelId: "acme-pro-1" }).defaultModel.id,
    ).toBe("acme-pro-1");
    expect(buildModelsDevCatalog("openai", ROWS, { defaultModelId: "gone" }).defaultModel.id).toBe(
      "acme-pro-2",
    );
    expect(
      buildModelsDevCatalog("openai", ROWS, { defaultModelId: "acme-old" }).defaultModel.id,
    ).toBe("acme-pro-2");
  });

  test("limits, prices and vision come from the rows", () => {
    const catalog = buildModelsDevCatalog("openai", ROWS);
    const pro = catalog.byId.get("acme-pro-2");
    expect(pro?.limit).toEqual({ context: 200_000, output: 32_000 });
    expect(pro?.cost).toMatchObject({ input: 2, output: 8 });
    expect(catalog.vision.map((m) => m.id)).toEqual(["acme-pro-2"]);
  });

  test("a row with no limits or price gets safe defaults", () => {
    const catalog = buildModelsDevCatalog("openai", [{ id: "bare", tool_call: true }]);
    const bare = catalog.defaultModel;
    expect(bare.limit.context).toBeGreaterThan(0);
    expect(bare.limit.output).toBeLessThanOrEqual(bare.limit.context);
    expect(bare.cost).toEqual({ input: 0, output: 0, cache_read: 0 });
  });

  test("the background tier is a cheaper sibling when there is a clear one", () => {
    expect(buildModelsDevCatalog("openai", ROWS).smallModel?.id).toBe("acme-mini-2");
    const noSibling = ROWS.filter((row) => row.id !== "acme-mini-2");
    expect(buildModelsDevCatalog("openai", noSibling).smallModel).toBeUndefined();
  });

  test("an empty list is an error, not an empty picker", () => {
    expect(() => buildModelsDevCatalog("openai", [])).toThrow(/OpenAI catalog is empty/);
  });
});

describe("loading a catalog provider", () => {
  const modelsDev = (rows: ModelsDevModel[]) =>
    new Response(
      JSON.stringify({ groq: { models: Object.fromEntries(rows.map((r) => [r.id, r])) } }),
    );

  test("reads models.dev, caches the rows, and reuses the cache", async () => {
    const home = await tempHome();
    const fetchMock = vi.fn(async () => modelsDev(ROWS));
    vi.stubGlobal("fetch", fetchMock);

    await initModelCatalog({ home, provider: "groq", force: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("https://models.dev/api.json");
    // The request to models.dev carries no key and no body.
    expect(fetchMock.mock.calls[0]?.[1]).not.toHaveProperty("headers");
    expect(getCatalogFor("groq").defaultModel.id).toBe("acme-pro-2");

    const cached = JSON.parse(
      await readFile(path.join(home, ".tokenrelay", "model-catalog-groq.json"), "utf8"),
    );
    expect(cached.models).toHaveLength(ROWS.length);

    // A second load inside the cache window does not touch the network.
    await initModelCatalog({ home, provider: "groq", force: false, now: Date.now() + 1000 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("the model chosen in configure becomes the default", async () => {
    const home = await tempHome();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => modelsDev(ROWS)),
    );
    await setGlobalProviderModel(home, "groq", "acme-pro-1");
    await initModelCatalog({ home, provider: "groq", force: true });
    expect(getCatalogFor("groq").defaultModel.id).toBe("acme-pro-1");
  });

  test("falls back to the provider's own list when models.dev is down", async () => {
    const home = await tempHome();
    const fetchMock = vi.fn(async (url: string | URL | Request) =>
      String(url).startsWith("https://models.dev")
        ? new Response("nope", { status: 503 })
        : new Response(JSON.stringify({ data: [{ id: "live-a" }, { id: "live-b" }] })),
    );
    vi.stubGlobal("fetch", fetchMock);
    await initModelCatalog({ home, provider: "cerebras", apiKey: "k", force: true });
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe("https://api.cerebras.ai/v1/models");
    expect(getCatalogFor("cerebras").selectable.map((m) => m.id)).toEqual(["live-a", "live-b"]);
  });

  test("with nothing reachable and no cache, the catalog stays unloaded with a clear error", async () => {
    const home = await tempHome();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    await initModelCatalog({ home, provider: "mistral", force: true });
    expect(hasCatalogFor("mistral")).toBe(false);
    expect(() => getCatalogFor("mistral")).toThrow(/model list for Mistral has not been loaded/);
  });
});

describe("keys and URLs", () => {
  test("each provider's key is stored apart and read from its own variable", async () => {
    const home = await tempHome();
    await setGlobalProviderKey(home, "nebius", "nebius-key");
    await setGlobalProviderKey(home, "groq", "groq-key");
    const config = await readGlobalConfig(home);
    expect(config.apiKey).toBe("nebius-key");
    expect(config.providerKeys).toEqual({ groq: "groq-key" });
    expect(storedProviderKey(config, "groq")).toBe("groq-key");
    expect(storedProviderKey(config, "openai")).toBe("");

    expect(await resolveNebiusApiKey({ home, provider: "groq" })).toBe("groq-key");
    vi.stubEnv("OPENAI_API_KEY", "from-env");
    expect(await resolveNebiusApiKey({ home, provider: "openai" })).toBe("from-env");
    // Another provider's key is never used as a stand-in.
    expect(await resolveNebiusApiKey({ home, provider: "mistral" })).toBe("");
  });

  test("a config written before catalog providers existed still reads", async () => {
    const home = await tempHome();
    const config = await readGlobalConfig(home);
    expect(config.providerKeys).toEqual({});
    expect(config.providerModels).toEqual({});
  });

  test("a catalog provider's URL override is taken as given", () => {
    expect(resolveNebiusBaseUrl({}, "deepinfra")).toBe("https://api.deepinfra.com/v1/openai");
    expect(
      resolveNebiusBaseUrl({ DEEPINFRA_BASE_URL: "https://proxy.test/openai/" }, "deepinfra"),
    ).toBe("https://proxy.test/openai");
    // Nebius keeps its historical "/v1 is added" behaviour.
    expect(resolveNebiusBaseUrl({ NEBIUS_BASE_URL: "https://proxy.test" }, "nebius")).toBe(
      "https://proxy.test/v1",
    );
  });
});

describe("agents on a catalog provider", () => {
  const setup: AgentSetup = {
    apiKey: "secret-key",
    baseUrl: "https://api.groq.com/openai/v1",
    provider: { id: "groq", name: "Groq", keyEnv: "TOKENRELAY_PROVIDER_KEY" },
    model: { id: "acme-pro-2", name: "Acme Pro 2", context: 200_000, output: 32_000 },
    models: [{ id: "acme-pro-2", name: "Acme Pro 2", context: 200_000, output: 32_000 }],
  };

  test("generated configs name the provider and never hold the key", () => {
    const crush = buildCrushConfig(setup) as {
      providers: Record<string, { name: string; api_key: string; base_url: string }>;
    };
    expect(crush.providers.groq).toMatchObject({
      name: "Groq",
      api_key: "$TOKENRELAY_PROVIDER_KEY",
      base_url: "https://api.groq.com/openai/v1",
    });
    expect(crush.providers.nebius).toBeUndefined();

    const kimi = buildKimiConfig(setup);
    expect(kimi).toContain("[providers.groq]");
    expect(kimi).toContain('api_key_env = "TOKENRELAY_PROVIDER_KEY"');
    expect(JSON.stringify(crush) + kimi).not.toContain("secret-key");
  });

  test("Claude Code's background tier follows the provider's catalog", async () => {
    const home = await tempHome();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ xai: { models: Object.fromEntries(ROWS.map((r) => [r.id, r])) } }),
          ),
      ),
    );
    await initModelCatalog({ home, provider: "xai", force: true });
    setActiveProvider("xai");
    expect(getClaudeHaikuSelection().definition.id).toBe("acme-mini-2");
  });
});
