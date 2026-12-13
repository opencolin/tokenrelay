/**
 * Single source of truth for the Nebius models tokenrelay routes to:
 * ids, capabilities, modalities, and per-token cost. Both harnesses (Claude
 * Code's local proxy and OpenCode's ephemeral config) import from here so the
 * facts can't drift between them.
 *
 * The catalog is DYNAMIC: at startup the CLI/daemon fetches the live Nebius
 * Token Factory catalog (`GET /v1/models?verbose=true`) and builds the model
 * list from it, so the set of models and - critically - each model's modality
 * (which ones accept images) always match what Nebius actually serves. The
 * verbose endpoint returns id, name, context_length, `architecture.modality`
 * ("text->text" vs "text+image->text"), and per-token pricing.
 *
 * A small curated override table (`CURATED_OVERRIDES`) supplies only the facts
 * that endpoint does NOT expose or misreports: max-output limits, Claude
 * aliases, and a floor for the placeholder context window Nebius returns for a
 * few flagships (it reports 8000 for GLM-5.2 et al., which is wrong). Modality
 * and pricing are always taken from the API.
 *
 * When the live fetch has not run or fails, everything falls back to
 * CATALOG_SNAPSHOT (a captured copy of the live endpoint), so the tool works
 * offline. The named constants (GLM_5_2, VISION_MODELS, ...) are built from
 * that snapshot and are what the test-suite imports; production code uses the
 * dynamic getters (getSelectableModels(), getVisionModels(), ...).
 */

import { CATALOG_SNAPSHOT } from "./catalog-snapshot.js";
import {
  AISA_CATALOG_SNAPSHOT,
  DEFAULT_PROVIDER_ID,
  PROVIDERS,
  aisaRowsToApiModels,
  getProvider,
  isNativeProvider,
  nearestModelOn,
  translateModelId,
  type AisaApiModel,
  type ProviderId,
} from "./providers.js";

export * from "./providers.js";

export const NEBIUS_BASE_URL = PROVIDERS.nebius.baseUrl;

export type ModelCost = {
  /** USD per 1M input tokens. */
  input: number;
  /** USD per 1M output tokens. */
  output: number;
  /** USD per 1M cached input tokens (Nebius shared prefix cache). 0 if none. */
  cache_read: number;
};

export type ModelLimit = {
  /** Max input context window in tokens. */
  context: number;
  /** Max output tokens per response. */
  output: number;
};

export type Modality = "text" | "audio" | "image" | "video" | "pdf";

export type ModelModalities = {
  input: readonly Modality[];
  output: readonly Modality[];
};

export type ModelDefinition = {
  /** The Nebius API model id, e.g. "zai-org/GLM-5.2". */
  id: string;
  /** Human-readable display name. */
  name: string;
  /** Claude Code's ANTHROPIC_MODEL alias for this model, or null for non-primary. */
  anthropicAlias: string | null;
  cost: ModelCost;
  limit: ModelLimit;
  /** Accepts image attachments (vision). Derived from the API modality. */
  attachment: boolean;
  /** Supports reasoning/thinking tokens. */
  reasoning: boolean;
  /** Accepts a temperature setting. */
  temperature: boolean;
  /** Supports tool/function calling. */
  tool_call: boolean;
  modalities: ModelModalities;
};

const TOKENS_PER_MILLION = 1_000_000;

/** Convert a per-1M-token price to a per-token price. */
export function costPerToken(costPerMillion: number): number {
  return costPerMillion / TOKENS_PER_MILLION;
}

// ---------------------------------------------------------------------------
// Live Nebius catalog: fetch, parse, merge with curated overrides
// ---------------------------------------------------------------------------

/**
 * One row from `GET /v1/models?verbose=true`. Only the fields buildCatalog()
 * reads are typed; the endpoint returns more (quantization, per_request_limits)
 * that we ignore.
 */
export type NebiusApiModel = {
  id: string;
  name?: string | null;
  description?: string | null;
  context_length?: number | null;
  architecture?: { modality?: string | null } | null;
  pricing?: {
    prompt?: string | number | null;
    completion?: string | number | null;
    /** Per-token price for cached (prefix-cache hit) input tokens. */
    input_cache_read?: string | number | null;
    image?: string | number | null;
  } | null;
};

/**
 * Curated metadata the verbose endpoint can't be trusted for, keyed by Nebius
 * id. Modality and pricing are NEVER overridden here (they come from the API);
 * this only fills gaps: output caps the API omits, Claude aliases, a context
 * floor for the placeholder 8000 Nebius reports for a few flagships, the
 * picker order, and the vision-failover rank. Models absent from this map still
 * appear, built entirely from their API row with sane defaults.
 */
export type ModelOverride = {
  name?: string;
  anthropicAlias?: string | null;
  /** Max output tokens (the API has no such field). */
  outputLimit?: number;
  /** Floor for context_length when the API returns a known-bad small value. */
  minContext?: number;
  reasoning?: boolean;
  temperature?: boolean;
  tool_call?: boolean;
  /** Sort priority in the selectable picker (lower first); flagships get one. */
  order?: number;
  /** Position in the image-description failover list (lower first). */
  visionRank?: number;
};

const CURATED_OVERRIDES: Record<string, ModelOverride> = {
  // Token Relay's flagship. Probed live 2026-12-02 together with every other
  // chat model on Nebius: tool calls + reasoning_effort verified.
  "zai-org/GLM-5.4": {
    name: "GLM 5.4 · default",
    anthropicAlias: "nebius-glm-5-4",
    // No published output cap; reasoning tokens count against max_tokens, so
    // allow a generous budget for agent loops.
    outputLimit: 131_072,
    order: 0,
  },
  "zai-org/GLM-5.3": {
    name: "GLM 5.3",
    anthropicAlias: "nebius-glm-5-3",
    outputLimit: 131_072,
    order: 3,
  },
  "zai-org/GLM-5.3-Flash": {
    name: "GLM 5.3 Flash · fast, vision",
    anthropicAlias: "nebius-glm-5-3-flash",
    outputLimit: 65_536,
    order: 4,
    visionRank: 0, // cheapest capable vision model: primary for image description
  },
  "zai-org/GLM-5.2": {
    name: "GLM 5.2",
    anthropicAlias: "nebius-glm-5-2",
    outputLimit: 131_072,
    order: 5,
  },
  "nvidia/Nemotron-3-Ultra-550b-a55b": {
    name: "Nemotron 3 Ultra 550B",
    anthropicAlias: "nebius-nemotron-3-ultra",
    outputLimit: 131_072,
    order: 10, // nemocode's default
  },
  "nvidia/nemotron-3-super-120b-a12b": {
    name: "Nemotron 3 Super 120B",
    anthropicAlias: "nebius-nemotron-3-super",
    outputLimit: 65_536,
    order: 20,
  },
  "nvidia/Nemotron-3.5-Super-VL": {
    name: "Nemotron 3.5 Super VL · vision",
    outputLimit: 65_536,
    order: 22,
    visionRank: 1, // vision fallback
  },
  "nvidia/NVIDIA-Nemotron-3-Nano-30B-A3B": {
    name: "Nemotron 3 Nano 30B · fast",
    anthropicAlias: "nebius-nemotron-3-nano",
    outputLimit: 32_768,
    order: 25,
  },
  "moonshotai/Kimi-K3.1-Pro": {
    name: "Kimi K3.1 Pro",
    outputLimit: 131_072,
    order: 30,
    visionRank: 2,
  },
  "deepseek-ai/DeepSeek-V4-Pro-0813": {
    name: "DeepSeek V4 Pro",
    outputLimit: 384_000,
    order: 40,
  },
  "MiniMaxAI/MiniMax-M3": {
    name: "MiniMax M3",
    outputLimit: 128_000,
    order: 50,
  },
  "Qwen/Qwen3-30B-A3B-Instruct-2507": {
    name: "Qwen3 30B A3B Instruct",
    reasoning: false, // instruct (non-thinking) variant
  },
  "google/gemma-3-27b-it": {
    name: "Gemma 3 27B",
    reasoning: false,
    // Probed 2026-12-02: ignored the tools and answered in prose after 46s, so
    // it cannot drive a coding agent. Kept in the catalog, out of the picker.
    tool_call: false,
  },
};

/**
 * The pinned default model id. Kept stable so both harnesses agree. Token
 * Relay defaults to Z.ai GLM-5.4 on Nebius Token Factory (nemocode, which this
 * is forked from, defaults to Nemotron 3 Ultra). If Nebius ever drops it from
 * the live catalog, buildCatalog() falls back to the first selectable model.
 */
export const DEFAULT_MODEL_ID = PROVIDERS.nebius.defaultModelId;

/**
 * Model ids confirmed to accept the OpenAI `reasoning_effort` parameter. Kept
 * for reference and tests only: since 2026-12-02 every reasoning model gets
 * the parameter (a live probe of all 24 Nebius chat models returned 200 for
 * it), and a model that ever rejects it is caught at request time - the relay
 * strips the field, retries, and remembers (see markReasoningEffortRejected).
 */
export const REASONING_EFFORT_MODEL_IDS: ReadonlySet<string> = new Set([
  // Verified by the Nebius GLM-5.4 cookbook (2026-12-02): accepts
  // none|low|medium|high|max and returns reasoning_content.
  "zai-org/GLM-5.4",
  "zai-org/GLM-5.2",
  // UNVERIFIED: the ids below exist on Nebius (catalog read 2026-08-16), but
  // whether they accept `reasoning_effort` has not been confirmed with a live
  // call - a model that rejects the parameter fails the whole request. Nemotron
  // Nano is deliberately absent: it backs the Haiku tier, where the pre-existing
  // behaviour was to send no effort at all.
  "nvidia/Nemotron-3-Ultra-550b-a55b",
  "nvidia/nemotron-3-super-120b-a12b",
]);

const REASONING_EFFORT_REJECTED = new Set<string>();

/**
 * Whether to send `reasoning_effort` to a model: any reasoning model in the
 * catalog (or an id we don't know yet), unless Nebius has rejected the
 * parameter for it during this process's lifetime.
 */
export function acceptsReasoningEffort(modelId: string): boolean {
  if (REASONING_EFFORT_REJECTED.has(modelId)) {
    return false;
  }
  return findModelById(modelId)?.reasoning ?? true;
}

/** Record that Nebius rejected `reasoning_effort` for a model. */
export function markReasoningEffortRejected(modelId: string): void {
  REASONING_EFFORT_REJECTED.add(modelId);
}

const ORDER_FALLBACK = 1_000;
const DEFAULT_OUTPUT_LIMIT = 32_768;
const DEFAULT_CONTEXT = 131_072;
const PLACEHOLDER_CONTEXT_MAX = 8_192;

/**
 * Capabilities string Claude Code reads from
 * ANTHROPIC_CUSTOM_MODEL_OPTION_SUPPORTED_CAPABILITIES. Mirrors what the
 * default model (GLM-5.4) supports on Nebius: adjustable reasoning
 * effort (incl. xhigh/max), thinking, adaptive thinking, and interleaved
 * thinking.
 */
export const DEFAULT_ANTHROPIC_CAPABILITIES =
  "effort,xhigh_effort,max_effort,thinking,adaptive_thinking,interleaved_thinking";

function priceToMillion(value: string | number | null | undefined): number {
  const perToken = typeof value === "string" ? Number.parseFloat(value) : (value ?? 0);
  if (!Number.isFinite(perToken) || perToken <= 0) {
    return 0;
  }
  return perToken * TOKENS_PER_MILLION;
}

/**
 * Parse a Nebius `architecture.modality` string ("text+image->text",
 * "text->text", "text->embedding") into input/output modality lists.
 */
export function parseModalities(modality: string | null | undefined): ModelModalities {
  const known: readonly Modality[] = ["text", "audio", "image", "video", "pdf"];
  const isKnown = (v: string): v is Modality => (known as readonly string[]).includes(v);
  const [inputRaw = "text", outputRaw = "text"] = (modality ?? "text->text").split("->");
  const parse = (side: string): Modality[] => {
    const parts = side
      .split("+")
      .map((p) => p.trim().toLowerCase())
      .filter(isKnown);
    return parts.length > 0 ? parts : ["text"];
  };
  return { input: parse(inputRaw), output: parse(outputRaw) };
}

/** Whether a model's raw modality produces text output (i.e. a chat model). */
function rawOutputIsText(modality: string | null | undefined): boolean {
  const output = (modality ?? "text->text").split("->")[1] ?? "text";
  return output
    .split("+")
    .map((part) => part.trim().toLowerCase())
    .includes("text");
}

/** Build a ModelDefinition from a live API row plus any curated override. */
function mapApiModel(api: NebiusApiModel, override: ModelOverride | undefined): ModelDefinition {
  const modalities = parseModalities(api.architecture?.modality);
  const attachment = modalities.input.includes("image");
  // Nebius has reported a placeholder 8000 for some flagships; a window that
  // small is never real for a modern chat model, so treat it as unknown rather
  // than strangling an uncurated model to 8K.
  const apiContext =
    typeof api.context_length === "number" && api.context_length > PLACEHOLDER_CONTEXT_MAX
      ? api.context_length
      : 0;
  const context = Math.max(apiContext, override?.minContext ?? 0) || DEFAULT_CONTEXT;
  const output = override?.outputLimit ?? Math.min(context, DEFAULT_OUTPUT_LIMIT);
  return {
    id: api.id,
    name: override?.name ?? api.name ?? api.id,
    anthropicAlias: override?.anthropicAlias ?? null,
    cost: {
      input: priceToMillion(api.pricing?.prompt),
      output: priceToMillion(api.pricing?.completion),
      cache_read: priceToMillion(api.pricing?.input_cache_read),
    },
    limit: { context, output },
    attachment,
    reasoning: override?.reasoning ?? true,
    temperature: override?.temperature ?? true,
    tool_call: override?.tool_call ?? true,
    modalities,
  };
}

export type NebiusCatalog = {
  /** The provider these models are served by. */
  provider: ProviderId;
  /** Every chat model (text output), unordered map access below. */
  all: readonly ModelDefinition[];
  /** Chat models for the picker, flagship-ordered. */
  selectable: readonly ModelDefinition[];
  /** Vision-capable models for image description, failover-ordered. */
  vision: readonly ModelDefinition[];
  byId: ReadonlyMap<string, ModelDefinition>;
  defaultModel: ModelDefinition;
  /**
   * A cheaper, faster model for background work (Claude Code's Haiku tier).
   * Only set for catalog providers, and only when one is clearly identifiable.
   */
  smallModel?: ModelDefinition;
};

/**
 * Build a catalog from live (or snapshot) API rows. Embedding-only models
 * (output modality != text) are dropped - they aren't chat backends. The
 * selectable list is flagship-first (curated `order`) then the rest by name,
 * so a newly added Nebius model appears automatically at the tail.
 */
export function buildCatalog(
  apiModels: readonly NebiusApiModel[],
  options: {
    provider?: ProviderId;
    /** Curated facts by model id. Defaults to the Nebius table. */
    overrides?: Readonly<Record<string, ModelOverride>>;
  } = {},
): NebiusCatalog {
  const provider = options.provider ?? DEFAULT_PROVIDER_ID;
  const overrides = options.overrides ?? CURATED_OVERRIDES;
  const defs = apiModels
    .filter((m) => m && typeof m.id === "string" && m.id.length > 0)
    // Chat models only: the output side of the modality must be text. This
    // drops embedding models ("text->embedding") that can't back a coding
    // agent. Read the raw modality so an unrecognized output token (e.g.
    // "embedding") is excluded rather than defaulting to text.
    .filter((m) => rawOutputIsText(m.architecture?.modality))
    .map((m) => mapApiModel(m, overrides[m.id]));

  const orderOf = (d: ModelDefinition): number => overrides[d.id]?.order ?? ORDER_FALLBACK;
  // Coding agents are tool loops: a model that can't call tools can't back one.
  const selectable = defs
    .filter((d) => d.tool_call)
    .sort((a, b) => orderOf(a) - orderOf(b) || a.name.localeCompare(b.name));

  const visionRankOf = (d: ModelDefinition): number =>
    overrides[d.id]?.visionRank ?? ORDER_FALLBACK;
  const vision = defs
    .filter((d) => d.attachment)
    .sort((a, b) => visionRankOf(a) - visionRankOf(b) || a.name.localeCompare(b.name));

  const byId = new Map(defs.map((d) => [d.id, d]));
  const definition = getProvider(provider);
  const defaultModel =
    (definition.defaultModelId ? byId.get(definition.defaultModelId) : undefined) ??
    selectable[0] ??
    defs[0];
  if (!defaultModel) {
    throw new Error(`${definition.label} catalog is empty: no chat models available.`);
  }

  return { provider, all: defs, selectable, vision, byId, defaultModel };
}

/**
 * Curated facts for AIsa ids, the counterpart of CURATED_OVERRIDES. AIsa's
 * list has no context window or output cap, so the flagships get both here;
 * every other model falls back to the conservative defaults.
 */
const AISA_OVERRIDES: Record<string, ModelOverride> = {
  "qwen4-max": { name: "Qwen4 Max · default", order: 0 },
  "glm-5.3": {
    name: "GLM 5.3",
    anthropicAlias: "aisa-glm-5-3",
    outputLimit: 131_072,
    order: 2,
  },
  "glm-5.3-flash": {
    name: "GLM 5.3 Flash · fast",
    anthropicAlias: "aisa-glm-5-3-flash",
    outputLimit: 65_536,
    order: 1,
    visionRank: 0,
  },
  "deepseek-v4-pro-0813": { name: "DeepSeek V4 Pro", outputLimit: 131_072, order: 10 },
  "deepseek-v4.1-flash": { name: "DeepSeek V4.1 Flash", order: 11 },
  "kimi-k3": { name: "Kimi K3", outputLimit: 131_072, order: 20 },
  "MiniMax-M3": { name: "MiniMax M3", outputLimit: 128_000, order: 30 },
  "gpt-6.2-astra": { name: "GPT-6.2 Astra", outputLimit: 131_072, order: 40 },
  "gpt-6.2-sol": { name: "GPT-6.2 Sol", outputLimit: 131_072, order: 41 },
  "claude-sonnet-5-5": { name: "Claude Sonnet 5.5", outputLimit: 65_536, order: 50 },
};

/** Build a catalog from AIsa `GET /v1/models` rows (live or snapshot). */
export function buildAisaCatalog(rows: readonly AisaApiModel[]): NebiusCatalog {
  const { models, capabilities } = aisaRowsToApiModels(rows);
  const overrides: Record<string, ModelOverride> = {};
  for (const model of models) {
    const caps = capabilities.get(model.id);
    overrides[model.id] = {
      ...(caps ? { tool_call: caps.tool_call, reasoning: caps.reasoning } : {}),
      ...AISA_OVERRIDES[model.id],
    };
  }
  return buildCatalog(models, { provider: "aisa", overrides });
}

// ---------------------------------------------------------------------------
// Catalog providers: models.dev rows
// ---------------------------------------------------------------------------

/**
 * One model from models.dev (https://models.dev/api.json), trimmed to the
 * fields the relay reads. This is the cached row shape for catalog providers.
 */
export type ModelsDevModel = {
  id: string;
  name?: string | null;
  family?: string | null;
  attachment?: boolean | null;
  reasoning?: boolean | null;
  tool_call?: boolean | null;
  temperature?: boolean | null;
  release_date?: string | null;
  status?: string | null;
  type?: string | null;
  modalities?: { input?: readonly string[] | null; output?: readonly string[] | null } | null;
  limit?: { context?: number | null; output?: number | null } | null;
  cost?: { input?: number | null; output?: number | null; cache_read?: number | null } | null;
};

/** A row of an OpenRouter-format `GET /models`, as TrustedRouter serves it. */
export type OpenRouterApiModel = {
  id: string;
  name?: string | null;
  created?: number | null;
  context_length?: number | null;
  architecture?: {
    input_modalities?: readonly string[] | null;
    output_modalities?: readonly string[] | null;
  } | null;
  /** Dollars per token, as decimal strings. */
  pricing?: {
    prompt?: string | null;
    completion?: string | null;
    input_cache_read?: string | null;
  } | null;
  top_provider?: { context_length?: number | null; max_completion_tokens?: number | null } | null;
  supported_parameters?: readonly string[] | null;
};

const perMillion = (perToken: string | null | undefined): number | null => {
  const value = Number(perToken);
  // Rounded so 0.00000002532 * 1e6 reads 0.02532, not 0.025320000000000002.
  return perToken != null && Number.isFinite(value) && value >= 0
    ? Math.round(value * 1e12) / 1e6
    : null;
};

/** An OpenRouter-format model row in the shape the models.dev catalog builder reads. */
export function openRouterRowToModelsDev(row: OpenRouterApiModel): ModelsDevModel {
  const params = row.supported_parameters ?? [];
  const input = row.architecture?.input_modalities ?? ["text"];
  const output = row.architecture?.output_modalities ?? ["text"];
  const created = row.created && row.created > 0 ? new Date(row.created * 1000) : undefined;
  return {
    id: row.id,
    name: row.name ?? null,
    attachment: input.includes("image"),
    reasoning: params.includes("reasoning") || params.includes("include_reasoning"),
    tool_call: params.includes("tools"),
    temperature: params.includes("temperature"),
    release_date: created ? created.toISOString().slice(0, 10) : null,
    // Anything that does not write text (images, speech, embeddings) is not a chat model.
    type: output.includes("text") ? "chat" : "other",
    modalities: { input, output },
    limit: {
      context: row.context_length ?? row.top_provider?.context_length ?? null,
      output: row.top_provider?.max_completion_tokens ?? null,
    },
    cost: {
      input: perMillion(row.pricing?.prompt),
      output: perMillion(row.pricing?.completion),
      cache_read: perMillion(row.pricing?.input_cache_read),
    },
  };
}

/** Keep only the fields ModelsDevModel names, so the on-disk cache stays small. */
export function trimModelsDevModel(row: ModelsDevModel): ModelsDevModel {
  return {
    id: row.id,
    name: row.name ?? null,
    family: row.family ?? null,
    attachment: row.attachment ?? null,
    reasoning: row.reasoning ?? null,
    tool_call: row.tool_call ?? null,
    temperature: row.temperature ?? null,
    release_date: row.release_date ?? null,
    status: row.status ?? null,
    type: row.type ?? null,
    modalities: row.modalities
      ? { input: row.modalities.input ?? null, output: row.modalities.output ?? null }
      : null,
    limit: row.limit
      ? { context: row.limit.context ?? null, output: row.limit.output ?? null }
      : null,
    cost: row.cost
      ? {
          input: row.cost.input ?? null,
          output: row.cost.output ?? null,
          cache_read: row.cost.cache_read ?? null,
        }
      : null,
  };
}

const KNOWN_MODALITIES: readonly Modality[] = ["text", "audio", "image", "video", "pdf"];
const toModalities = (list: readonly string[] | null | undefined): Modality[] => {
  const parsed = (list ?? []).filter((v): v is Modality =>
    (KNOWN_MODALITIES as readonly string[]).includes(v),
  );
  return parsed.length > 0 ? parsed : ["text"];
};
const positive = (value: number | null | undefined): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;

function mapModelsDevModel(row: ModelsDevModel): ModelDefinition {
  const modalities = {
    input: toModalities(row.modalities?.input),
    output: toModalities(row.modalities?.output),
  };
  const context = positive(row.limit?.context) || DEFAULT_CONTEXT;
  return {
    id: row.id,
    name: row.name ?? row.id,
    anthropicAlias: null,
    cost: {
      input: positive(row.cost?.input),
      output: positive(row.cost?.output),
      cache_read: positive(row.cost?.cache_read),
    },
    limit: {
      context,
      output: positive(row.limit?.output) || Math.min(context, DEFAULT_OUTPUT_LIMIT),
    },
    attachment: Boolean(row.attachment) && modalities.input.includes("image"),
    reasoning: Boolean(row.reasoning),
    temperature: row.temperature ?? true,
    tool_call: Boolean(row.tool_call),
    modalities,
  };
}

/** Ids that name a reduced-size or special-purpose variant, not a flagship. */
const SMALL_VARIANT =
  /(^|[-_./:])(mini|nano|flash|lite|small|haiku|fast|tiny|instant|air)([-_./:]|$)/i;
const NOT_A_CODING_MODEL = /guard|embed|rerank|whisper|tts|audio|speech|ocr|moderation|safety/i;
/** Ids that name a special edition of a model rather than the model itself. */
const SPECIAL_EDITION =
  /:(free|tee|nitro|extended)$|healthcare|highspeed|ultrafast|turbo|safeguard|preview|deep-research|-prime$|\/routers\//i;
/** A window below this strains a coding agent's system prompt and tools. */
const MIN_AGENT_CONTEXT = 100_000;

const releasedAt = (row: ModelsDevModel): number => {
  const time = Date.parse(row.release_date ?? "");
  return Number.isNaN(time) ? 0 : time;
};

/**
 * The model a catalog provider starts a session on when the user has not
 * chosen one: the newest tool-calling, reasoning model with a large window
 * and a listed price that is neither a reduced-size variant nor a special
 * edition, the cheaper one on a tie. This is a ranking, not a recommendation
 * from the provider; `relay configure` lets the user choose instead.
 */
export function pickDefaultModel(rows: readonly ModelsDevModel[]): string | undefined {
  const usable = rows.filter(isUsableModelsDevModel);
  const byNewest = (list: readonly ModelsDevModel[]) =>
    [...list].sort(
      (a, b) =>
        releasedAt(b) - releasedAt(a) ||
        positive(a.cost?.output) - positive(b.cost?.output) ||
        a.id.localeCompare(b.id),
    )[0]?.id;
  const large = usable.filter((row) => positive(row.limit?.context) >= MIN_AGENT_CONTEXT);
  const flagships = large.filter((row) => !SMALL_VARIANT.test(row.id));
  const standard = flagships.filter(
    (row) => row.reasoning && !SPECIAL_EDITION.test(row.id) && positive(row.cost?.output) > 0,
  );
  return (
    byNewest(standard) ??
    byNewest(flagships.filter((row) => row.reasoning)) ??
    byNewest(flagships) ??
    byNewest(large) ??
    byNewest(usable)
  );
}

/**
 * A cheaper sibling of the default model for background work: a reduced-size
 * variant from the same family that costs less and still has a large window.
 * Undefined when there is no clear one, in which case the default model is used.
 */
function pickSmallModel(rows: readonly ModelsDevModel[], defaultId: string): string | undefined {
  const main = rows.find((row) => row.id === defaultId);
  const family = main?.family?.split("-")[0];
  const mainCost = positive(main?.cost?.input);
  if (!main || !family || mainCost === 0) {
    return undefined;
  }
  return rows
    .filter(isUsableModelsDevModel)
    .filter(
      (row) =>
        row.id !== defaultId &&
        row.family?.split("-")[0] === family &&
        SMALL_VARIANT.test(row.id) &&
        positive(row.limit?.context) >= MIN_AGENT_CONTEXT &&
        positive(row.cost?.input) > 0 &&
        positive(row.cost?.input) < mainCost,
    )
    .sort((a, b) => releasedAt(b) - releasedAt(a) || a.id.localeCompare(b.id))[0]?.id;
}

/** A chat model that can drive a coding agent: text out, tools, not retired. */
function isUsableModelsDevModel(row: ModelsDevModel): boolean {
  return (
    Boolean(row.tool_call) &&
    row.status !== "deprecated" &&
    (row.type == null || row.type === "chat") &&
    (row.modalities?.output ?? ["text"]).includes("text") &&
    !NOT_A_CODING_MODEL.test(row.id)
  );
}

/**
 * Build a catalog provider's catalog from its models.dev rows. `defaultModelId`
 * is the user's saved choice; without one (or when the provider dropped it) the
 * ranking in pickDefaultModel decides.
 */
export function buildModelsDevCatalog(
  provider: ProviderId,
  rows: readonly ModelsDevModel[],
  options: { defaultModelId?: string | undefined } = {},
): NebiusCatalog {
  const { label, defaultModelId: providerDefault } = getProvider(provider);
  const valid = rows.filter(
    (row) =>
      row &&
      typeof row.id === "string" &&
      row.id.length > 0 &&
      (row.type == null || row.type === "chat") &&
      (row.modalities?.output ?? ["text"]).includes("text"),
  );
  const defs = valid.map(mapModelsDevModel);
  const byId = new Map(defs.map((d) => [d.id, d]));
  const usableIds = new Set(valid.filter(isUsableModelsDevModel).map((row) => row.id));

  // The user's saved choice, then the provider's own starting model, then a ranking.
  const defaultId =
    [options.defaultModelId, providerDefault].find((id) => id && usableIds.has(id)) ??
    pickDefaultModel(valid);
  const defaultModel = (defaultId ? byId.get(defaultId) : undefined) ?? defs[0];
  if (!defaultModel) {
    throw new Error(`${label} catalog is empty: no chat models available.`);
  }

  // The default leads the picker; the rest follow by name.
  const selectable = defs
    .filter((d) => usableIds.has(d.id))
    .sort(
      (a, b) =>
        Number(b.id === defaultModel.id) - Number(a.id === defaultModel.id) ||
        a.name.localeCompare(b.name),
    );
  // Cheapest priced vision model first: it only describes images for the main model.
  const priced = (d: ModelDefinition) => (d.cost.input > 0 ? d.cost.input : Number.MAX_VALUE);
  const vision = defs
    .filter((d) => d.attachment && usableIds.has(d.id))
    .sort((a, b) => priced(a) - priced(b) || a.name.localeCompare(b.name));

  const smallId = pickSmallModel(valid, defaultModel.id);
  const smallModel = smallId ? byId.get(smallId) : undefined;
  return {
    provider,
    all: defs,
    selectable,
    vision,
    byId,
    defaultModel,
    ...(smallModel ? { smallModel } : {}),
  };
}

export class NebiusCatalogError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "NebiusCatalogError";
  }
}

/**
 * Fetch the live catalog from `GET {baseUrl}/models?verbose=true` and build it.
 * Throws NebiusCatalogError on a non-2xx response or unparseable body; callers
 * are expected to catch and fall back to the snapshot.
 */
export async function fetchNebiusCatalog(opts: {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<NebiusCatalog> {
  const base = (opts.baseUrl ?? NEBIUS_BASE_URL).replace(/\/$/, "");
  const doFetch = opts.fetchImpl ?? fetch;
  const res = await doFetch(`${base}/models?verbose=true`, {
    headers: { Authorization: `Bearer ${opts.apiKey}` },
    ...(opts.signal ? { signal: opts.signal } : {}),
  });
  if (!res.ok) {
    throw new NebiusCatalogError(`GET /models?verbose=true failed: ${res.status}`, res.status);
  }
  let body: { data?: NebiusApiModel[] };
  try {
    body = (await res.json()) as { data?: NebiusApiModel[] };
  } catch {
    throw new NebiusCatalogError("GET /models?verbose=true returned non-JSON");
  }
  const rows = Array.isArray(body.data) ? body.data : [];
  if (rows.length === 0) {
    throw new NebiusCatalogError("GET /models?verbose=true returned no models");
  }
  return buildCatalog(rows);
}

// ---------------------------------------------------------------------------
// Snapshot-backed constants (deterministic) + live singleton (dynamic)
// ---------------------------------------------------------------------------

/** The catalog built from the shipped offline snapshot. Deterministic. */
export const SNAPSHOT_CATALOG: NebiusCatalog = buildCatalog(CATALOG_SNAPSHOT);
/** The offline AIsa catalog. Deterministic. */
export const AISA_SNAPSHOT_CATALOG: NebiusCatalog = buildAisaCatalog(AISA_CATALOG_SNAPSHOT);

function fromSnapshot(id: string): ModelDefinition {
  const model = SNAPSHOT_CATALOG.byId.get(id);
  if (!model) {
    throw new Error(`Snapshot is missing required model "${id}".`);
  }
  return model;
}

/**
 * Named model constants, resolved from the offline snapshot. These are stable
 * fixtures (the test-suite imports them); production code that needs the live
 * catalog uses the getters below instead.
 */
export const GLM_5_4: ModelDefinition = fromSnapshot("zai-org/GLM-5.4");
export const GLM_5_3: ModelDefinition = fromSnapshot("zai-org/GLM-5.3");
export const GLM_5_3_FLASH: ModelDefinition = fromSnapshot("zai-org/GLM-5.3-Flash");
export const GLM_5_2: ModelDefinition = fromSnapshot("zai-org/GLM-5.2");
export const NEMOTRON_3_ULTRA: ModelDefinition = fromSnapshot("nvidia/Nemotron-3-Ultra-550b-a55b");
export const NEMOTRON_3_SUPER: ModelDefinition = fromSnapshot("nvidia/nemotron-3-super-120b-a12b");
export const NEMOTRON_3_NANO: ModelDefinition = fromSnapshot(
  "nvidia/NVIDIA-Nemotron-3-Nano-30B-A3B",
);
export const NEMOTRON_3_5_SUPER_VL: ModelDefinition = fromSnapshot("nvidia/Nemotron-3.5-Super-VL");
export const KIMI_K3_1_PRO: ModelDefinition = fromSnapshot("moonshotai/Kimi-K3.1-Pro");
export const MINIMAX_M3: ModelDefinition = fromSnapshot("MiniMaxAI/MiniMax-M3");
export const DEEPSEEK_V4_PRO: ModelDefinition = fromSnapshot("deepseek-ai/DeepSeek-V4-Pro-0813");

/** Selectable models from the offline snapshot (deterministic). */
export const SELECTABLE_MODELS: readonly ModelDefinition[] = SNAPSHOT_CATALOG.selectable;
/** Vision models from the offline snapshot (deterministic). */
export const VISION_MODELS: readonly ModelDefinition[] = SNAPSHOT_CATALOG.vision;
/** Primary vision model from the offline snapshot (deterministic). */
export const VISION_PRIMARY: ModelDefinition = SNAPSHOT_CATALOG.vision[0] ?? GLM_5_2;

// The live singleton starts as the snapshot and is replaced by applyCatalog()
// once the daemon/CLI fetches the real catalog. Getters read it, so every
// consumer that uses a getter tracks the live data after refresh.
//
// There is one catalog per provider and one active provider. A process that
// serves several providers at once (the daemon) installs a scope resolver so
// each request reads the catalog of the provider its session uses.
//
// Nebius and AIsa start from their bundled snapshots. A catalog provider has
// no snapshot: its catalog exists once initModelCatalog() has loaded it.
const catalogs = new Map<ProviderId, NebiusCatalog>([
  ["nebius", SNAPSHOT_CATALOG],
  ["aisa", AISA_SNAPSHOT_CATALOG],
]);
let activeProviderId: ProviderId = DEFAULT_PROVIDER_ID;
let scopeResolver: (() => ProviderId | undefined) | undefined;

/** Store a provider's (live) catalog. It is read whenever that provider is active. */
export function applyCatalog(catalog: NebiusCatalog): void {
  catalogs.set(catalog.provider, catalog);
}

/** Choose the provider the getters below read from. */
export function setActiveProvider(provider: ProviderId): void {
  activeProviderId = provider;
}

/** The provider the getters read from right now (scope first, then the process default). */
export function getActiveProviderId(): ProviderId {
  return scopeResolver?.() ?? activeProviderId;
}

/**
 * Install a function that names the provider for the current unit of work
 * (the daemon passes one backed by AsyncLocalStorage). Return undefined to
 * fall back to the process-wide provider.
 */
export function setProviderScopeResolver(resolver: (() => ProviderId | undefined) | undefined) {
  scopeResolver = resolver;
}

/** A provider's catalog (live if fetched, else its snapshot). */
export function getCatalogFor(provider: ProviderId): NebiusCatalog {
  const catalog = catalogs.get(provider);
  if (!catalog) {
    const label = isNativeProvider(provider) ? provider : getProvider(provider).label;
    throw new Error(
      `The model list for ${label} has not been loaded. Check your network connection and try again.`,
    );
  }
  return catalog;
}

/** Whether a provider's catalog is available (always true for Nebius and AIsa). */
export function hasCatalogFor(provider: ProviderId): boolean {
  return catalogs.has(provider);
}

/** The current active catalog (live if fetched, else snapshot). */
export function getCatalog(): NebiusCatalog {
  return getCatalogFor(getActiveProviderId());
}

/** Fetch the live catalog and install it as the active one. Returns it. */
export async function refreshCatalog(opts: {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<NebiusCatalog> {
  const catalog = await fetchNebiusCatalog(opts);
  applyCatalog(catalog);
  return catalog;
}

/** Selectable models from the live catalog (falls back to snapshot). */
export function getSelectableModels(): readonly ModelDefinition[] {
  return getCatalog().selectable;
}

/** Vision models from the live catalog (falls back to snapshot). */
export function getVisionModels(): readonly ModelDefinition[] {
  return getCatalog().vision;
}

/** Primary vision model from the live catalog. */
export function getVisionPrimary(): ModelDefinition {
  return getCatalog().vision[0] ?? VISION_PRIMARY;
}

/** The default model from the live catalog. */
export function getDefaultModel(): ModelDefinition {
  return getCatalog().defaultModel;
}

/**
 * Find a model definition by its Nebius id in the live catalog. Returns
 * undefined if the model is not in the current catalog.
 */
export function findModelById(id: string): ModelDefinition | undefined {
  return getCatalog().byId.get(id);
}

/**
 * Whether a model accepts image input (vision-capable). Used to pick the right
 * OpenCode build-agent system prompt: vision primaries receive images directly,
 * text-only primaries must route to the `@vision` subagent.
 */
export function isVisionModel(model: ModelDefinition): boolean {
  return model.attachment && model.modalities.input.includes("image");
}

/**
 * Resolve a model from a list by trying each candidate key against `value`,
 * falling back to the model whose id is `defaultId` (or the first in the list)
 * when no value is given. Returns undefined only when a value is given but no
 * model matches - the caller decides whether that is an error. Pure: no I/O,
 * no throwing; the per-harness "Unsupported <harness> model" error is a cli
 * policy that lives in the thin wrappers, not here.
 */
export function resolveModelByKeys(
  list: readonly ModelDefinition[],
  value: string | undefined,
  keys: ReadonlyArray<(model: ModelDefinition) => string | null | undefined>,
  defaultId: string,
): ModelDefinition | undefined {
  const defaultModel = list.find((model) => model.id === defaultId) ?? list[0];
  if (!value) {
    return defaultModel;
  }
  const match = (wanted: string) => list.find((model) => keys.some((key) => key(model) === wanted));
  const direct = match(value);
  if (direct) {
    return direct;
  }
  // A choice saved or typed under another provider: the same model here, if
  // both serve it. "nebius-glm-5-3" and "aisa-glm-5-3" are the same alias.
  const provider = getActiveProviderId();
  const twin = translateModelId(value, provider);
  if (twin) {
    return match(twin);
  }
  const alias = /^(nebius|aisa)-(.+)$/.exec(value);
  return alias && alias[1] !== provider ? match(`${provider}-${alias[2]}`) : undefined;
}

/**
 * A sentence for the "unsupported model" errors when the model exists on
 * another provider, naming the nearest model on the active one. Empty when
 * there is nothing useful to say.
 */
export function otherProviderHint(value: string): string {
  const provider = getActiveProviderId();
  const elsewhere = [...catalogs.keys()].find(
    (other) => other !== provider && catalogs.get(other)?.byId.has(value),
  );
  if (!elsewhere) {
    return "";
  }
  const nearest = nearestModelOn(value, provider);
  return ` "${value}" is served by ${getProvider(elsewhere).label}, not ${getProvider(provider).label}.${
    nearest ? ` The nearest model here is ${nearest}.` : ""
  }`;
}

/**
 * Prompt for the image-description sub-call. Shared by the Claude proxy (which
 * injects it on its own vision fetch) and the OpenCode `@vision` subagent
 * (which uses it as the agent system prompt). Keep it perception-focused and
 * concise so the main model reasons over a tight description.
 */
export const VISION_PROMPT =
  "Describe this image for a coding assistant that cannot see it. " +
  "Be concise but specific: layout, UI elements, colors, any text (quote it " +
  "verbatim), diagrams, charts, or notable details. If it is a screenshot, " +
  "describe the visible UI. Keep it under 150 words.";
