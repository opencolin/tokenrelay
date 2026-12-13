import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";

import {
  buildModelsDevCatalog,
  getCatalogFor,
  getProvider,
  isNativeProvider,
  listProviders,
  openRouterRowToModelsDev,
  primaryProviders,
  providerForBaseUrl,
  type OpenRouterApiModel,
} from "@tokenrelay/models";
import { setGlobalProviderModel } from "../../cli/src/lib/global-config.js";
import { initModelCatalog } from "../../cli/src/lib/model-catalog-init.js";
import { resolveNebiusApiKey, resolveNebiusBaseUrl } from "../../cli/src/lib/nebius-core.js";

const homes: string[] = [];
async function tempHome(): Promise<string> {
  const home = await mkdtemp(path.join(os.tmpdir(), "tokenrelay-trusted-"));
  homes.push(home);
  return home;
}

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await Promise.all(homes.splice(0).map((home) => rm(home, { recursive: true, force: true })));
});

// Rows in the shape of GET https://api.trustedrouter.com/v1/models.
const ROWS: OpenRouterApiModel[] = [
  {
    id: "trustedrouter/auto",
    name: "TrustedRouter Auto",
    created: 0,
    context_length: 1_048_576,
    architecture: { input_modalities: ["text", "image"], output_modalities: ["text"] },
    pricing: { prompt: "0.00000002532", completion: "0.00000007385" },
    top_provider: { context_length: 1_048_576, max_completion_tokens: null },
    supported_parameters: ["tools", "tool_choice", "max_tokens"],
  },
  {
    id: "z-ai/glm-5.4",
    name: "GLM-5.4",
    created: 1_795_000_000,
    context_length: 1_000_000,
    architecture: { input_modalities: ["text"], output_modalities: ["text"] },
    pricing: { prompt: "0.0000011", completion: "0.0000044", input_cache_read: "0.00000022" },
    top_provider: { max_completion_tokens: 131_072 },
    supported_parameters: ["tools", "reasoning", "temperature"],
  },
  {
    id: "black-forest-labs/flux-3",
    name: "FLUX 3",
    context_length: 4096,
    architecture: { input_modalities: ["text"], output_modalities: ["image"] },
    pricing: { prompt: "0", completion: "0" },
    supported_parameters: [],
  },
  {
    id: "meta-llama/llama-guard-5",
    name: "Llama Guard 5",
    context_length: 200_000,
    architecture: { input_modalities: ["text"], output_modalities: ["text"] },
    pricing: { prompt: "0.0000002", completion: "0.0000002" },
    supported_parameters: ["max_tokens"],
  },
];

const modelsResponse = () =>
  new Response(JSON.stringify({ object: "list", data: ROWS }), { status: 200 });

describe("TrustedRouter as a primary provider", () => {
  test("it is listed right after the hand-tuned providers", () => {
    expect(
      listProviders()
        .slice(0, 3)
        .map((provider) => provider.id),
    ).toEqual(["nebius", "aisa", "trustedrouter"]);
    expect(primaryProviders().map((provider) => provider.id)).toEqual([
      "nebius",
      "aisa",
      "trustedrouter",
    ]);
  });

  test("it has the documented URL, key variable and starting model", () => {
    const provider = getProvider("trustedrouter");
    expect(provider.baseUrl).toBe("https://api.trustedrouter.com/v1");
    expect(provider.keyEnv).toBe("TRUSTEDROUTER_API_KEY");
    expect(provider.baseUrlEnv).toBe("TRUSTEDROUTER_BASE_URL");
    expect(provider.defaultModelId).toBe("trustedrouter/auto");
    expect(provider.featured).toBe(true);
    // No bundled snapshot: its model list is loaded at runtime.
    expect(isNativeProvider("trustedrouter")).toBe(false);
    expect(providerForBaseUrl("https://api.trustedrouter.com/v1/")).toBe("trustedrouter");
  });

  test("the key is read from TRUSTEDROUTER_API_KEY and the URL is used as given", async () => {
    const home = await tempHome();
    vi.stubEnv("TRUSTEDROUTER_API_KEY", "sk-tr-test");
    expect(await resolveNebiusApiKey({ home, provider: "trustedrouter" })).toBe("sk-tr-test");
    expect(resolveNebiusBaseUrl({}, "trustedrouter")).toBe("https://api.trustedrouter.com/v1");
  });
});

describe("TrustedRouter's model list", () => {
  test("a row becomes a window, per-million prices and tool support", () => {
    const row = openRouterRowToModelsDev(ROWS[1]!);
    expect(row.tool_call).toBe(true);
    expect(row.reasoning).toBe(true);
    expect(row.attachment).toBe(false);
    expect(row.limit).toEqual({ context: 1_000_000, output: 131_072 });
    expect(row.cost).toEqual({ input: 1.1, output: 4.4, cache_read: 0.22 });
    expect(row.release_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(row.type).toBe("chat");
  });

  test("an image model is not offered as a chat model", () => {
    expect(openRouterRowToModelsDev(ROWS[2]!).type).toBe("other");
    const catalog = buildModelsDevCatalog("trustedrouter", ROWS.map(openRouterRowToModelsDev));
    expect(catalog.byId.has("black-forest-labs/flux-3")).toBe(false);
    // A text model that cannot call tools cannot drive an agent.
    expect(catalog.selectable.map((model) => model.id)).not.toContain("meta-llama/llama-guard-5");
  });

  test("sessions start on trustedrouter/auto unless the user chose another model", () => {
    const rows = ROWS.map(openRouterRowToModelsDev);
    expect(buildModelsDevCatalog("trustedrouter", rows).defaultModel.id).toBe("trustedrouter/auto");
    expect(
      buildModelsDevCatalog("trustedrouter", rows, { defaultModelId: "z-ai/glm-5.4" }).defaultModel
        .id,
    ).toBe("z-ai/glm-5.4");
    // A saved model the router no longer lists falls back to the starting model.
    expect(
      buildModelsDevCatalog("trustedrouter", rows, { defaultModelId: "gone/model" }).defaultModel
        .id,
    ).toBe("trustedrouter/auto");
  });

  test("the list is read from TrustedRouter without a key, then cached", async () => {
    const home = await tempHome();
    const fetchMock = vi.fn(async (_url: string | URL, _init?: RequestInit) => modelsResponse());
    vi.stubGlobal("fetch", fetchMock);

    await initModelCatalog({ home, provider: "trustedrouter", force: true });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("https://api.trustedrouter.com/v1/models");
    expect(JSON.stringify(init?.headers ?? {})).not.toMatch(/authorization/i);
    expect(getCatalogFor("trustedrouter").defaultModel.id).toBe("trustedrouter/auto");

    const cache = JSON.parse(
      await readFile(path.join(home, ".tokenrelay", "model-catalog-trustedrouter.json"), "utf8"),
    );
    expect(cache.models.map((model: { id: string }) => model.id)).toContain("z-ai/glm-5.4");
  });

  test("the model chosen in configure is kept across loads", async () => {
    const home = await tempHome();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => modelsResponse()),
    );
    await setGlobalProviderModel(home, "trustedrouter", "z-ai/glm-5.4");
    await initModelCatalog({ home, provider: "trustedrouter", force: true });
    expect(getCatalogFor("trustedrouter").defaultModel.id).toBe("z-ai/glm-5.4");
  });

  test("models.dev is the fallback when TrustedRouter's list cannot be read", async () => {
    const home = await tempHome();
    const fetchMock = vi.fn(async (url: string | URL) =>
      String(url).includes("models.dev")
        ? new Response(
            JSON.stringify({
              trustedrouter: {
                models: {
                  "trustedrouter/auto": {
                    id: "trustedrouter/auto",
                    tool_call: true,
                    limit: { context: 1_000_000 },
                  },
                },
              },
            }),
            { status: 200 },
          )
        : new Response("down", { status: 503 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await initModelCatalog({ home, provider: "trustedrouter", force: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(getCatalogFor("trustedrouter").defaultModel.id).toBe("trustedrouter/auto");
  });
});
