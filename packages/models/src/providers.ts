/**
 * The upstream providers Token Relay can send a session to. Nebius Token
 * Factory is the original and the default; AIsa is the second. Both speak
 * OpenAI Chat Completions, which is the only wire protocol the relay uses
 * upstream, so a provider is mostly a base URL, a key, a catalog format and a
 * price source.
 *
 * This file must not import anything at runtime from ./index.js (index imports
 * from here), only types.
 */

import type { NebiusApiModel } from "./index.js";

export type ProviderId = "nebius" | "aisa";

export type ProviderDefinition = {
  id: ProviderId;
  /** Human-readable name, used in prompts and error messages. */
  label: string;
  /** OpenAI-compatible API root, ending in /v1. */
  baseUrl: string;
  /** Environment variable the API key is read from. */
  keyEnv: string;
  /** Environment variable that overrides the API root (trusted launcher env only). */
  baseUrlEnv: string;
  /** Where a user creates a key. */
  keyUrl: string;
  /** The model a session starts on when none is chosen. */
  defaultModelId: string;
};

export const AISA_BASE_URL = "https://api.aisa.one/v1";

export const PROVIDERS: Readonly<Record<ProviderId, ProviderDefinition>> = {
  nebius: {
    id: "nebius",
    label: "Nebius",
    baseUrl: "https://api.tokenfactory.nebius.com/v1",
    keyEnv: "NEBIUS_API_KEY",
    baseUrlEnv: "NEBIUS_BASE_URL",
    keyUrl: "https://tokenfactory.nebius.com/?modals=create-api-key",
    defaultModelId: "zai-org/GLM-5.4",
  },
  aisa: {
    id: "aisa",
    label: "AIsa",
    baseUrl: AISA_BASE_URL,
    keyEnv: "AISA_API_KEY",
    baseUrlEnv: "AISA_BASE_URL",
    keyUrl: "https://aisa.one",
    // GLM-5.4 is not on AIsa. Qwen4 Max is the default there; if the live list
    // ever lacks it, buildCatalog() falls back to the first selectable model.
    defaultModelId: "qwen4-max",
  },
};

export const PROVIDER_IDS: readonly ProviderId[] = ["nebius", "aisa"];
export const DEFAULT_PROVIDER_ID: ProviderId = "nebius";

export function isProviderId(value: unknown): value is ProviderId {
  return typeof value === "string" && (PROVIDER_IDS as readonly string[]).includes(value);
}

/** Which provider an API root belongs to. Unknown hosts count as Nebius. */
export function providerForBaseUrl(baseUrl: string | undefined): ProviderId {
  if (!baseUrl) {
    return DEFAULT_PROVIDER_ID;
  }
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host === "aisa.one" || host.endsWith(".aisa.one") ? "aisa" : DEFAULT_PROVIDER_ID;
  } catch {
    return DEFAULT_PROVIDER_ID;
  }
}

// ---------------------------------------------------------------------------
// AIsa catalog
// ---------------------------------------------------------------------------

/** One row from AIsa's `GET /v1/models` (OpenAI list format plus `aisa`). */
export type AisaApiModel = {
  id: string;
  owned_by?: string | null;
  aisa?: {
    display_name?: string | null;
    model_type?: string | null;
    capabilities?: readonly string[] | null;
    routes?: ReadonlyArray<{ path?: string | null; method?: string | null }> | null;
  } | null;
};

/**
 * AIsa's model list carries no prices, so costs come from this table, copied
 * from aisa.one/models on 2026-12-09: USD per 1M tokens, [input, output]. A
 * model missing here still works; its cost shows as $0. The relay's cost
 * figure for AIsa is therefore an estimate. AIsa's usage logs hold the real
 * charge.
 */
export const AISA_PRICES: Readonly<Record<string, readonly [number, number]>> = {
  "MiniMax-M3": [0.3, 1.2],
  "claude-sonnet-5-5": [2, 10],
  "deepseek-v4-flash-vision-exp": [0.3, 1.2],
  "deepseek-v4-pro": [1.65, 3.3],
  "deepseek-v4-pro-0813": [1.27, 3.82],
  "deepseek-v4.1-flash": [0.3, 1.2],
  "glm-5": [0.44, 1.81],
  "glm-5.1": [0.45, 1.82],
  "glm-5.2": [0.64, 2.23],
  "glm-5.3": [1.4, 4.4],
  "glm-5.3-flash": [0.15, 0.5],
  "glm-5v-turbo": [1.2, 4],
  "gpt-4.1-mini": [0.4, 1.6],
  "gpt-4o": [2.5, 10],
  "gpt-4o-mini": [0.15, 0.6],
  "gpt-5.1": [1.25, 10],
  "gpt-5.2": [1.75, 14],
  "gpt-5.2-pro": [21, 168],
  "gpt-5.3-codex": [1.75, 14],
  "gpt-5.4": [2.5, 15],
  "gpt-5.4-mini": [0.75, 4.5],
  "gpt-5.4-nano": [0.2, 1.25],
  "gpt-5.4-pro": [30, 180],
  "gpt-5.5": [5, 30],
  "gpt-5.5-pro": [30, 180],
  "gpt-5.6-luna": [0.2, 1.2],
  "gpt-5.6-sol": [5, 30],
  "gpt-5.6-terra": [2, 12],
  "gpt-6-astra": [10, 50],
  "gpt-6-luna": [0.1, 0.5],
  "gpt-6-sol": [2, 10],
  "gpt-6.1-sol": [2, 10],
  "gpt-6.1-terra": [1, 5],
  "gpt-6.2-astra": [8, 40],
  "gpt-6.2-sol": [2, 10],
  "grok-4.3": [1.25, 2.5],
  "grok-4.5": [2, 6],
  "grok-4.6": [2, 6],
  "grok-4.7": [2, 6],
  hy3: [0.14, 0.55],
  hy4: [0.42, 1.25],
  "hy4-flash": [0.07, 0.28],
  "kimi-k2.5": [0.44, 2.32],
  "kimi-k2.6": [0.69, 2.86],
  "kimi-k2.7-code": [0.79, 3.27],
  "kimi-k3": [3, 15],
  "mimo-v2.6-flash": [0.14, 0.28],
  "mimo-v2.6-pro": [0.43, 0.87],
  "qwen-flash": [0.026, 0.21],
  "qwen3-coder-flash": [0.21, 1.05],
  "qwen3-vl-plus": [0.14, 1.43],
  "qwen3.6-plus": [0.22, 1.3],
  "qwen3.7-flash": [0.029, 0.12],
  "qwen3.7-max": [1.27, 3.81],
  "qwen3.7-plus": [0.21, 0.85],
  "qwen3.8-max": [1.65, 4.95],
  "qwen4-max": [1.5, 4.5],
};

const CHAT_COMPLETIONS_PATH = "/v1/chat/completions";

/** Per-model facts read from an AIsa row that the Nebius row shape cannot carry. */
export type AisaCapabilities = { tool_call: boolean; reasoning: boolean };

/**
 * Convert AIsa rows to the row shape buildCatalog() reads. Only text models
 * with a Chat Completions route are kept, because that is the one protocol the
 * relay speaks upstream: Claude models (Messages only) and Gemini models
 * (GenerateContent only) are dropped here.
 */
export function aisaRowsToApiModels(rows: readonly AisaApiModel[]): {
  models: NebiusApiModel[];
  capabilities: Map<string, AisaCapabilities>;
} {
  const models: NebiusApiModel[] = [];
  const capabilities = new Map<string, AisaCapabilities>();
  for (const row of rows) {
    if (!row || typeof row.id !== "string" || row.id.length === 0) {
      continue;
    }
    const meta = row.aisa ?? {};
    if ((meta.model_type ?? "text") !== "text") {
      continue;
    }
    const routes = meta.routes ?? [];
    if (!routes.some((route) => route?.path === CHAT_COMPLETIONS_PATH)) {
      continue;
    }
    const caps = new Set((meta.capabilities ?? []).map((cap) => cap.toLowerCase()));
    const price = AISA_PRICES[row.id];
    models.push({
      id: row.id,
      name: meta.display_name ?? row.id,
      architecture: { modality: caps.has("vision") ? "text+image->text" : "text->text" },
      ...(price
        ? { pricing: { prompt: price[0] / 1_000_000, completion: price[1] / 1_000_000 } }
        : {}),
    });
    capabilities.set(row.id, { tool_call: caps.has("tools"), reasoning: caps.has("reasoning") });
  }
  return { models, capabilities };
}

const snapshotRow = (id: string, owned_by: string, capabilities: string[]): AisaApiModel => ({
  id,
  owned_by,
  aisa: {
    display_name: id,
    model_type: "text",
    capabilities,
    routes: [{ path: CHAT_COMPLETIONS_PATH, method: "POST" }],
  },
});

const AGENT_CAPS = ["chat", "tools", "reasoning"];

/**
 * Offline fallback for AIsa, used before a key is configured or when the live
 * list cannot be fetched. Ids and routes are from AIsa's public docs
 * (2026-12-09). The capability tags are assumed, not read from the API: the
 * live list replaces them as soon as it loads.
 */
export const AISA_CATALOG_SNAPSHOT: readonly AisaApiModel[] = [
  snapshotRow("glm-5.3", "Zhipu AI", AGENT_CAPS),
  snapshotRow("glm-5.3-flash", "Zhipu AI", AGENT_CAPS),
  snapshotRow("deepseek-v4-pro-0813", "DeepSeek", AGENT_CAPS),
  snapshotRow("deepseek-v4.1-flash", "DeepSeek", AGENT_CAPS),
  snapshotRow("kimi-k3", "Moonshot AI", AGENT_CAPS),
  snapshotRow("MiniMax-M3", "MiniMax", AGENT_CAPS),
  snapshotRow("gpt-6.2-astra", "OpenAI", AGENT_CAPS),
  snapshotRow("gpt-6.2-sol", "OpenAI", AGENT_CAPS),
  snapshotRow("gpt-6.1-terra", "OpenAI", AGENT_CAPS),
  snapshotRow("gpt-6-luna", "OpenAI", AGENT_CAPS),
  snapshotRow("claude-sonnet-5-5", "Anthropic", AGENT_CAPS),
  snapshotRow("grok-4.7", "xAI", AGENT_CAPS),
  snapshotRow("qwen4-max", "Alibaba", AGENT_CAPS),
];

// ---------------------------------------------------------------------------
// The same model on two providers
// ---------------------------------------------------------------------------

/**
 * Models both providers serve, by each provider's id. A model choice saved on
 * one provider (a remembered /model, a --model flag from muscle memory) is
 * translated through this table when the other provider is active.
 */
export const SHARED_MODELS: ReadonlyArray<Readonly<Record<ProviderId, string>>> = [
  { nebius: "zai-org/GLM-5.3", aisa: "glm-5.3" },
  { nebius: "zai-org/GLM-5.3-Flash", aisa: "glm-5.3-flash" },
  { nebius: "zai-org/GLM-5.2", aisa: "glm-5.2" },
  { nebius: "deepseek-ai/DeepSeek-V4-Pro-0813", aisa: "deepseek-v4-pro-0813" },
  { nebius: "deepseek-ai/DeepSeek-V4.1-Flash-1017", aisa: "deepseek-v4.1-flash" },
  { nebius: "moonshotai/Kimi-K3", aisa: "kimi-k3" },
  { nebius: "MiniMaxAI/MiniMax-M3", aisa: "MiniMax-M3" },
];

/**
 * A model with no twin on the other provider, mapped to the nearest model that
 * provider does serve. Only used to make the "not on this provider" error
 * useful; the relay never swaps a model silently.
 */
const NEAREST_ON: Readonly<Record<ProviderId, Readonly<Record<string, string>>>> = {
  aisa: {
    "zai-org/GLM-5.4": "glm-5.3",
    "moonshotai/Kimi-K3.1-Pro": "kimi-k3",
  },
  nebius: {},
};

/**
 * The id `provider` uses for a model named by another provider's id, or
 * undefined when that model has no twin there.
 */
export function translateModelId(value: string, provider: ProviderId): string | undefined {
  for (const row of SHARED_MODELS) {
    for (const other of PROVIDER_IDS) {
      if (other !== provider && row[other] === value) {
        return row[provider];
      }
    }
  }
  return undefined;
}

/** The nearest model on `provider` for an id only another provider serves. */
export function nearestModelOn(value: string, provider: ProviderId): string | undefined {
  return translateModelId(value, provider) ?? NEAREST_ON[provider][value];
}
