import path from "node:path";
import {
  applyCatalog,
  buildAisaCatalog,
  buildCatalog,
  buildModelsDevCatalog,
  getActiveProviderId,
  getProvider,
  isNativeProvider,
  openRouterRowToModelsDev,
  trimModelsDevModel,
  type AisaApiModel,
  type ModelsDevModel,
  type NebiusApiModel,
  type NebiusCatalog,
  type OpenRouterApiModel,
  type ProviderId,
} from "@tokenrelay/models";
import { readGlobalConfig, tokenrelayHome } from "./global-config.js";
import {
  readJsonIfExists,
  resolveNebiusApiKey,
  resolveNebiusBaseUrl,
  writeJsonAtomic,
} from "./nebius-core.js";

/**
 * Load a provider's live model catalog and install it.
 *
 * With AIsa active the list comes from its `GET /v1/models` (a different row
 * shape with no prices: see buildAisaCatalog) and is cached in its own file.
 * The rest of this comment describes Nebius.
 *
 * The catalog (which models exist and, crucially, each model's modality) comes
 * from `GET /v1/models?verbose=true` so it always matches what Nebius serves -
 * no hand-maintained list. Results are cached to `~/.tokenrelay/
 * model-catalog.json` and reused for CACHE_TTL_MS so repeat launches don't
 * re-fetch, and a stale cache (or the bundled snapshot) is used when the
 * network is unavailable. This is best-effort: any failure leaves the existing
 * catalog (snapshot at first, or a prior fetch) in place and never throws.
 *
 * Every other provider ("catalog" providers) has no bundled snapshot. Its
 * model list, limits and prices come from https://models.dev/api.json, cached
 * in `model-catalog-<provider>.json` for a day. That request needs no key and
 * sends nothing about the user. If models.dev cannot be reached and there is
 * no cache, the provider's own `GET /models` supplies the ids, with default
 * limits and no prices.
 *
 * TrustedRouter is the exception among them: models.dev lists only its routing
 * aliases, while its own `GET /models` is public and complete (windows, prices,
 * tool support), so that is read first and models.dev is the fallback. That
 * request sends no key either.
 */

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const FETCH_TIMEOUT_MS = 3000;
const MODELS_DEV_URL = "https://models.dev/api.json";
const MODELS_DEV_TTL_MS = 24 * 60 * 60 * 1000; // 1 day
// The models.dev file is several megabytes, and a catalog provider cannot
// start without it, so it gets longer than the best-effort Nebius refresh.
const MODELS_DEV_TIMEOUT_MS = 15_000;

type CatalogRow = NebiusApiModel | AisaApiModel | ModelsDevModel;

type CatalogCache = {
  fetchedAt: number;
  baseUrl: string;
  models: CatalogRow[];
};

function cachePath(home: string | undefined, provider: ProviderId): string {
  // The Nebius file keeps its original name so existing caches stay valid.
  const name = provider === "nebius" ? "model-catalog.json" : `model-catalog-${provider}.json`;
  return path.join(tokenrelayHome(home), name);
}

function build(provider: ProviderId, rows: CatalogRow[], defaultModelId?: string): NebiusCatalog {
  if (!isNativeProvider(provider)) {
    return buildModelsDevCatalog(provider, rows as ModelsDevModel[], { defaultModelId });
  }
  return provider === "aisa"
    ? buildAisaCatalog(rows as AisaApiModel[])
    : buildCatalog(rows as NebiusApiModel[]);
}

const inFlight = new Map<ProviderId, Promise<void>>();

export type InitModelCatalogOptions = {
  apiKey?: string;
  home?: string;
  baseUrl?: string;
  /** Which provider's catalog to load. Defaults to the active one. */
  provider?: ProviderId;
  /** Ignore a fresh cache and always re-fetch. */
  force?: boolean;
  now?: number;
};

/**
 * Idempotent per-process: concurrent callers share one load. Safe to call from
 * both the daemon boot and the CLI entry.
 */
export async function initModelCatalog(options: InitModelCatalogOptions = {}): Promise<void> {
  const provider = options.provider ?? getActiveProviderId();
  const pending = inFlight.get(provider);
  if (pending && !options.force) {
    return pending;
  }
  const run = loadCatalog({ ...options, provider }).catch(() => {
    // Best-effort: keep whatever catalog is active (snapshot or prior fetch).
  });
  inFlight.set(provider, run);
  return run;
}

async function loadCatalog(
  options: InitModelCatalogOptions & { provider: ProviderId },
): Promise<void> {
  const home = options.home;
  const provider = options.provider;
  const now = options.now ?? Date.now();
  const baseUrl = (options.baseUrl ?? resolveNebiusBaseUrl(process.env, provider)).replace(
    /\/$/,
    "",
  );
  const file = cachePath(home, provider);

  if (!isNativeProvider(provider)) {
    await loadCatalogProvider({ ...options, provider, now, baseUrl, file });
    return;
  }

  const cached = await readJsonIfExists<CatalogCache>(file);
  const cacheFresh =
    cached &&
    Array.isArray(cached.models) &&
    cached.models.length > 0 &&
    cached.baseUrl === baseUrl &&
    now - cached.fetchedAt < CACHE_TTL_MS;

  if (cacheFresh && !options.force) {
    applyCatalog(build(provider, cached.models));
    return;
  }

  const apiKey = await resolveNebiusApiKey({
    ...(options.apiKey !== undefined ? { apiKey: options.apiKey } : {}),
    ...(home !== undefined ? { home } : {}),
    provider,
  });
  if (!apiKey) {
    // No key yet (e.g. before `configure`). Use a stale cache if present,
    // else leave the bundled snapshot active.
    if (cached && Array.isArray(cached.models) && cached.models.length > 0) {
      applyCatalog(build(provider, cached.models));
    }
    return;
  }

  const models = await fetchModels(apiKey, baseUrl, provider);
  if (models.length === 0) {
    if (cached && Array.isArray(cached.models) && cached.models.length > 0) {
      applyCatalog(build(provider, cached.models));
    }
    return;
  }

  applyCatalog(build(provider, models));
  await writeJsonAtomic(file, {
    fetchedAt: now,
    baseUrl,
    models,
  } satisfies CatalogCache).catch(() => {
    // A cache-write failure is non-fatal; the fetch already succeeded.
  });
}

/** A catalog provider: models.dev first, then the provider's own model list. */
async function loadCatalogProvider(
  options: InitModelCatalogOptions & {
    provider: ProviderId;
    now: number;
    baseUrl: string;
    file: string;
  },
): Promise<void> {
  const { provider, now, baseUrl, file, home } = options;
  const defaultModelId = home
    ? (await readGlobalConfig(home).catch(() => undefined))?.providerModels[provider]
    : undefined;
  const install = (rows: CatalogRow[]) => applyCatalog(build(provider, rows, defaultModelId));

  const cached = await readJsonIfExists<CatalogCache>(file);
  const hasCache = Array.isArray(cached.models) && cached.models.length > 0;
  if (hasCache && !options.force && now - cached.fetchedAt < MODELS_DEV_TTL_MS) {
    install(cached.models);
    return;
  }

  let rows: CatalogRow[] =
    getProvider(provider).modelsFormat === "openrouter" ? await fetchOpenRouterModels(baseUrl) : [];
  if (rows.length === 0) {
    rows = await fetchModelsDev(provider);
  }
  if (rows.length === 0 && hasCache) {
    install(cached.models);
    return;
  }
  if (rows.length === 0) {
    // models.dev is unreachable and nothing is cached: ask the provider itself.
    // Its list has ids only, so every model is assumed to call tools.
    const apiKey = await resolveNebiusApiKey({
      ...(options.apiKey !== undefined ? { apiKey: options.apiKey } : {}),
      ...(home !== undefined ? { home } : {}),
      provider,
    });
    const live = apiKey ? await fetchModels(apiKey, baseUrl, provider).catch(() => []) : [];
    rows = (live as Array<{ id?: unknown }>)
      .filter((row) => typeof row?.id === "string")
      .map((row) => ({ id: row.id as string, tool_call: true }));
    if (rows.length === 0) {
      return;
    }
    // Not cached: the next launch should try models.dev again.
    install(rows);
    return;
  }

  install(rows);
  await writeJsonAtomic(file, {
    fetchedAt: now,
    baseUrl,
    models: rows,
  } satisfies CatalogCache).catch(() => {
    // A cache-write failure is non-fatal; the fetch already succeeded.
  });
}

/** A provider's own public, OpenRouter-format model list. Sends no key. */
async function fetchOpenRouterModels(baseUrl: string): Promise<ModelsDevModel[]> {
  try {
    const res = await fetch(`${baseUrl}/models`, {
      signal: AbortSignal.timeout(MODELS_DEV_TIMEOUT_MS),
    });
    if (!res.ok) {
      return [];
    }
    const body = (await res.json()) as { data?: OpenRouterApiModel[] };
    return (Array.isArray(body.data) ? body.data : [])
      .filter((row) => row && typeof row.id === "string")
      .map((row) => trimModelsDevModel(openRouterRowToModelsDev(row)));
  } catch {
    return [];
  }
}

async function fetchModelsDev(provider: ProviderId): Promise<ModelsDevModel[]> {
  try {
    const res = await fetch(MODELS_DEV_URL, { signal: AbortSignal.timeout(MODELS_DEV_TIMEOUT_MS) });
    if (!res.ok) {
      return [];
    }
    const body = (await res.json()) as Record<string, { models?: Record<string, ModelsDevModel> }>;
    return Object.values(body[provider]?.models ?? {})
      .filter((row) => row && typeof row.id === "string")
      .map(trimModelsDevModel);
  } catch {
    return [];
  }
}

async function fetchModels(
  apiKey: string,
  baseUrl: string,
  provider: ProviderId,
): Promise<CatalogRow[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`${baseUrl}/models${provider === "nebius" ? "?verbose=true" : ""}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
    });
    if (!res.ok) {
      return [];
    }
    const body = (await res.json()) as { data?: CatalogRow[] };
    return Array.isArray(body.data) ? body.data : [];
  } finally {
    clearTimeout(timer);
  }
}
