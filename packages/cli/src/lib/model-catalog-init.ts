import path from "node:path";
import {
  applyCatalog,
  buildAisaCatalog,
  buildCatalog,
  getActiveProviderId,
  type AisaApiModel,
  type NebiusApiModel,
  type NebiusCatalog,
  type ProviderId,
} from "@tokenrelay/models";
import { tokenrelayHome } from "./global-config.js";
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
 */

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const FETCH_TIMEOUT_MS = 3000;

type CatalogRow = NebiusApiModel | AisaApiModel;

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

function build(provider: ProviderId, rows: CatalogRow[]): NebiusCatalog {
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
