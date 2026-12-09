import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";

import {
  AISA_SNAPSHOT_CATALOG,
  PROVIDERS,
  SNAPSHOT_CATALOG,
  applyCatalog,
  buildAisaCatalog,
  getCatalog,
  getDefaultModel,
  getSelectableModels,
  otherProviderHint,
  providerForBaseUrl,
  resolveModelByKeys,
  setActiveProvider,
  setProviderScopeResolver,
  translateModelId,
  type AisaApiModel,
} from "@tokenrelay/models";
import { runConfigure } from "../../cli/src/lib/commands/global.js";
import { buildSession } from "../../cli/src/lib/daemon/state.js";
import { readGlobalConfig } from "../../cli/src/lib/global-config.js";
import { initModelCatalog } from "../../cli/src/lib/model-catalog-init.js";
import {
  missingApiKeyMessage,
  resolveNebiusApiKey,
  resolveNebiusBaseUrl,
} from "../../cli/src/lib/nebius-core.js";
import { parseArgs } from "../../cli/src/lib/parse-args.js";
import { activateProvider } from "../../cli/src/lib/provider-select.js";

const temporaryHomes: string[] = [];

async function tempHome(): Promise<string> {
  const home = await mkdtemp(path.join(os.tmpdir(), "tokenrelay-providers-"));
  temporaryHomes.push(home);
  return home;
}

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  setActiveProvider("nebius");
  setProviderScopeResolver(undefined);
  applyCatalog(SNAPSHOT_CATALOG);
  applyCatalog(AISA_SNAPSHOT_CATALOG);
  await Promise.all(
    temporaryHomes.splice(0).map((home) => rm(home, { recursive: true, force: true })),
  );
});

const row = (id: string, capabilities: string[], paths: string[], type = "text"): AisaApiModel => ({
  id,
  aisa: {
    display_name: id,
    model_type: type,
    capabilities,
    routes: paths.map((p) => ({ path: p, method: "POST" })),
  },
});

const CHAT = "/v1/chat/completions";
const LIVE_ROWS: AisaApiModel[] = [
  row("glm-5.3", ["chat", "tools", "reasoning"], [CHAT, "/v1/messages"]),
  row("glm-5.3-flash", ["chat", "tools", "vision"], [CHAT]),
  row("qwen4-max", ["chat", "tools"], [CHAT]),
  row("qwen-mt-flash", ["chat"], [CHAT]),
  row("claude-fable-5-2", ["chat", "tools", "reasoning"], ["/v1/messages"]),
  row("gemini-4-neon", ["chat", "tools"], ["/v1beta/models/{model}:generateContent"]),
  row("gpt-image-2.6-flare", ["image"], ["/v1/images/generations"], "image"),
  row("brand-new-model", ["chat", "tools"], [CHAT]),
];

describe("AIsa catalog", () => {
  test("keeps only text models the relay can reach over Chat Completions", () => {
    const catalog = buildAisaCatalog(LIVE_ROWS);
    expect(catalog.provider).toBe("aisa");
    expect(catalog.all.map((m) => m.id).sort()).toEqual([
      "brand-new-model",
      "glm-5.3",
      "glm-5.3-flash",
      "qwen-mt-flash",
      "qwen4-max",
    ]);
  });

  test("reads tools, reasoning and vision from the capability tags", () => {
    const catalog = buildAisaCatalog(LIVE_ROWS);
    // No "tools" tag: in the catalog, out of the picker.
    expect(catalog.selectable.map((m) => m.id)).not.toContain("qwen-mt-flash");
    expect(catalog.byId.get("glm-5.3")?.reasoning).toBe(true);
    expect(catalog.byId.get("glm-5.3-flash")?.reasoning).toBe(false);
    expect(catalog.vision.map((m) => m.id)).toEqual(["glm-5.3-flash"]);
  });

  test("defaults to Qwen4 Max and prices models from the curated table", () => {
    const catalog = buildAisaCatalog(LIVE_ROWS);
    expect(catalog.defaultModel.id).toBe("qwen4-max");
    expect(catalog.byId.get("glm-5.3")?.cost).toMatchObject({ input: 1.4, output: 4.4 });
    // A model the price table has not caught up with still loads, at $0.
    expect(catalog.byId.get("brand-new-model")?.cost).toMatchObject({ input: 0, output: 0 });
  });

  test("the bundled snapshot is usable offline", () => {
    expect(AISA_SNAPSHOT_CATALOG.defaultModel.id).toBe(PROVIDERS.aisa.defaultModelId);
    expect(AISA_SNAPSHOT_CATALOG.selectable.length).toBeGreaterThan(5);
    for (const shared of ["glm-5.3", "deepseek-v4-pro-0813", "kimi-k3", "MiniMax-M3"]) {
      expect(AISA_SNAPSHOT_CATALOG.byId.has(shared)).toBe(true);
    }
  });
});

describe("active provider", () => {
  test("Nebius stays the default, with its own default model", () => {
    expect(getCatalog().provider).toBe("nebius");
    expect(getDefaultModel().id).toBe("zai-org/GLM-5.4");
  });

  test("switching provider switches every getter", () => {
    setActiveProvider("aisa");
    expect(getDefaultModel().id).toBe("qwen4-max");
    expect(getSelectableModels().every((m) => !m.id.includes("/"))).toBe(true);
  });

  test("a scope resolver overrides the process-wide provider (daemon requests)", () => {
    let scoped: "aisa" | undefined = "aisa";
    setProviderScopeResolver(() => scoped);
    expect(getDefaultModel().id).toBe("qwen4-max");
    scoped = undefined;
    expect(getDefaultModel().id).toBe("zai-org/GLM-5.4");
  });

  test("maps a base URL back to its provider", () => {
    expect(providerForBaseUrl("https://api.aisa.one/v1")).toBe("aisa");
    expect(providerForBaseUrl("https://api.tokenfactory.nebius.com/v1")).toBe("nebius");
    expect(providerForBaseUrl("https://aisa.one.evil.example/v1")).toBe("nebius");
    expect(providerForBaseUrl(undefined)).toBe("nebius");
  });
});

describe("the same model on two providers", () => {
  const keys = [
    (m: { anthropicAlias: string | null }) => m.anthropicAlias,
    (m: { id: string }) => m.id,
  ] as const;

  test("translates shared model ids both ways", () => {
    expect(translateModelId("zai-org/GLM-5.3", "aisa")).toBe("glm-5.3");
    expect(translateModelId("glm-5.3", "nebius")).toBe("zai-org/GLM-5.3");
    expect(translateModelId("zai-org/GLM-5.4", "aisa")).toBeUndefined();
  });

  test("a model remembered on Nebius resolves to its AIsa twin", () => {
    setActiveProvider("aisa");
    const list = getSelectableModels();
    expect(resolveModelByKeys(list, "zai-org/GLM-5.3", keys, "glm-5.3")?.id).toBe("glm-5.3");
    expect(resolveModelByKeys(list, "nebius-glm-5-3", keys, "glm-5.3")?.id).toBe("glm-5.3");
    // Nebius-only: no silent swap, the caller decides.
    expect(resolveModelByKeys(list, "zai-org/GLM-5.4", keys, "glm-5.3")).toBeUndefined();
  });

  test("names the nearest model when one is only on the other provider", () => {
    setActiveProvider("aisa");
    expect(otherProviderHint("zai-org/GLM-5.4")).toContain("nearest model here is glm-5.3");
    expect(otherProviderHint("no-such-model")).toBe("");
  });
});

describe("keys, base URL and config", () => {
  test("each provider reads its own key variable and API root", async () => {
    vi.stubEnv("NEBIUS_API_KEY", "nebius-key");
    vi.stubEnv("AISA_API_KEY", "aisa-key");
    expect(await resolveNebiusApiKey({})).toBe("nebius-key");
    expect(resolveNebiusBaseUrl()).toBe("https://api.tokenfactory.nebius.com/v1");
    setActiveProvider("aisa");
    expect(await resolveNebiusApiKey({})).toBe("aisa-key");
    expect(resolveNebiusBaseUrl()).toBe("https://api.aisa.one/v1");
    // Sandboxes ask for the Nebius key explicitly, whatever is active.
    expect(await resolveNebiusApiKey({ provider: "nebius" })).toBe("nebius-key");
    expect(missingApiKeyMessage()).toContain("AISA_API_KEY");
  });

  test("a config written before AIsa support still reads as a Nebius setup", async () => {
    const home = await tempHome();
    const dir = path.join(home, ".tokenrelay");
    await import("node:fs/promises").then((fs) => fs.mkdir(dir, { recursive: true }));
    await writeFile(path.join(dir, "config.json"), JSON.stringify({ apiKey: "old-nebius-key" }));
    vi.stubEnv("TOKENRELAY_HOME", "");
    const config = await readGlobalConfig(home);
    expect(config).toMatchObject({ provider: "nebius", apiKey: "old-nebius-key", aisaApiKey: "" });
    expect(await resolveNebiusApiKey({ home })).toBe("old-nebius-key");
  });

  test("configure --provider aisa stores the AIsa key, keeps the Nebius one, and switches", async () => {
    const home = await tempHome();
    vi.stubEnv("TOKENRELAY_HOME", "");
    vi.stubEnv("TAVILY_API_KEY", "t");
    vi.stubEnv("NEBIUS_API_KEY", "nebius-key");
    await runConfigure(home, async () => "valid");
    vi.stubEnv("AISA_API_KEY", "aisa-key");
    await runConfigure(home, async () => "valid", "aisa");

    const config = await readGlobalConfig(home);
    expect(config).toMatchObject({
      provider: "aisa",
      apiKey: "nebius-key",
      aisaApiKey: "aisa-key",
    });
    const raw = await readFile(path.join(home, ".tokenrelay", "config.json"), "utf8");
    expect(JSON.parse(raw).provider).toBe("aisa");

    expect(await activateProvider({ home, env: {} })).toBe("aisa");
    // The flag and the environment both beat the saved default.
    expect(await activateProvider({ home, env: { TOKENRELAY_PROVIDER: "nebius" } })).toBe("nebius");
    expect(await activateProvider({ home, flag: "nebius", env: {} })).toBe("nebius");
    await expect(
      activateProvider({ home, env: { TOKENRELAY_PROVIDER: "no-such-provider" } }),
    ).rejects.toThrow(/unknown provider.*no-such-provider/);
  });
});

describe("--provider flag", () => {
  test("is read before the agent name", () => {
    const parsed = parseArgs(["--provider", "aisa", "claude", "-p", "hi"]);
    expect(parsed.flags.provider).toBe("aisa");
    expect(parsed.positional).toEqual(["claude"]);
    expect(parsed.flags.passthrough).toEqual(["-p", "hi"]);
  });

  test("leaves the sandbox command's own --provider alone", () => {
    const parsed = parseArgs(["sandbox", "run", "--provider", "tenki"]);
    expect(parsed.flags.provider).toBeUndefined();
    expect(parsed.positional).toEqual(["sandbox", "run", "--provider", "tenki"]);
  });
});

describe("live AIsa catalog", () => {
  test("loads from GET /v1/models with the AIsa key and caches in its own file", async () => {
    const home = await tempHome();
    vi.stubEnv("TOKENRELAY_HOME", "");
    vi.stubEnv("AISA_API_KEY", "aisa-key");
    const calls: Array<{ url: string; auth: string | undefined }> = [];
    vi.stubGlobal("fetch", async (url: string, init?: { headers?: Record<string, string> }) => {
      calls.push({ url, auth: init?.headers?.Authorization });
      return new Response(JSON.stringify({ object: "list", data: LIVE_ROWS }), { status: 200 });
    });

    await initModelCatalog({ home, provider: "aisa", force: true });

    expect(calls).toEqual([{ url: "https://api.aisa.one/v1/models", auth: "Bearer aisa-key" }]);
    setActiveProvider("aisa");
    expect(getCatalog().byId.has("brand-new-model")).toBe(true);
    // The Nebius catalog is untouched.
    setActiveProvider("nebius");
    expect(getCatalog().byId.has("brand-new-model")).toBe(false);
    const cached = JSON.parse(
      await readFile(path.join(home, ".tokenrelay", "model-catalog-aisa.json"), "utf8"),
    );
    expect(cached.baseUrl).toBe("https://api.aisa.one/v1");
  });
});

describe("daemon sessions", () => {
  const base = {
    token: "t",
    agent: "codex-app" as const,
    apiKey: "k",
    modelLabel: "m",
    modelId: "m",
    targetModelId: "m",
    modelDefinition: SNAPSHOT_CATALOG.defaultModel,
  };

  test("a registration with no base URL is a Nebius session, whatever is active", () => {
    setActiveProvider("aisa");
    expect(buildSession(base).baseUrl).toBe("https://api.tokenfactory.nebius.com/v1");
  });

  test("a registration keeps the base URL it names", () => {
    const state = buildSession({ ...base, baseUrl: "https://api.aisa.one/v1" });
    expect(state.baseUrl).toBe("https://api.aisa.one/v1");
    expect(state.options?.baseUrl).toBe("https://api.aisa.one/v1");
  });
});
