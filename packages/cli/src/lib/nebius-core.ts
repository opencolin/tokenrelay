import { readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { ensurePrivateDir } from "./paths.js";
import {
  NEBIUS_BASE_URL as SHARED_NEBIUS_BASE_URL,
  getActiveProviderId,
  getProvider,
  isNativeProvider,
  type ProviderId,
} from "@tokenrelay/models";
import type { HarnessContext } from "./harness-types.js";

// Re-exported from the shared @tokenrelay/models manifest so the base URL
// stays in one place; kept here to preserve this module's existing import surface.
export const NEBIUS_BASE_URL = SHARED_NEBIUS_BASE_URL;
export const NEBIUS_API_KEY_ENV_REF = "{env:NEBIUS_API_KEY}";
export const TAVILY_API_KEY_ENV_REF = "{env:TAVILY_API_KEY}";

/**
 * Resolve the Nebius API root from the trusted launcher environment.
 * Repository .env loading intentionally excludes NEBIUS_BASE_URL.
 */
export function resolveNebiusBaseUrl(
  env: NodeJS.ProcessEnv = process.env,
  provider: ProviderId = getActiveProviderId(),
): string {
  // Despite the name (kept for its many importers), this returns the API root
  // of the active provider: Nebius unless the user chose AIsa.
  const definition = getProvider(provider);
  const override = env[definition.baseUrlEnv]?.trim();
  if (!override) {
    return definition.baseUrl;
  }
  const normalized = override.replace(/\/+$/, "");
  // Nebius and AIsa roots end in /v1, so a bare host gets it added. Catalog
  // providers use other roots too (/v3, /openai, ...): theirs is taken as given.
  if (!isNativeProvider(provider)) {
    return normalized;
  }
  return normalized.endsWith("/v1") ? normalized : `${normalized}/v1`;
}

export type JsonObject = Record<string, unknown>;

export async function readJsonIfExists<T extends JsonObject = JsonObject>(
  filePath: string,
): Promise<T> {
  try {
    const raw = await readFile(filePath, "utf8");
    return raw.trim() ? (JSON.parse(raw) as T) : ({} as T);
  } catch (err) {
    if (isNodeError(err) && err.code === "ENOENT") {
      return {} as T;
    }
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to read ${filePath}: ${message}`);
  }
}

export async function writeJsonAtomic(filePath: string, value: unknown): Promise<void> {
  // This is the writer behind config.json (the Nebius + Tavily keys) and the
  // install id, so the containing directory is created owner-only rather than
  // at the ambient umask. The file mode below is 0600 either way; the
  // directory mode is what keeps a listing private too.
  await ensurePrivateDir(path.dirname(filePath));
  const serialized = `${JSON.stringify(value, null, 2)}\n`;
  const tmpPath = `${filePath}.tmp-${process.pid}`;
  await writeFile(tmpPath, serialized, { mode: 0o600 });
  await rename(tmpPath, filePath);
}

/**
 * Key resolution order: explicit flag > global config > the provider's env var
 * (NEBIUS_API_KEY or AISA_API_KEY). Despite the name, this resolves the key of
 * the active provider unless `provider` says otherwise.
 */
type ResolveNebiusApiKeyOptions = {
  apiKey?: string | undefined;
  home?: string | undefined;
  provider?: ProviderId | undefined;
};

export async function resolveNebiusApiKey({
  apiKey,
  home,
  provider = getActiveProviderId(),
}: ResolveNebiusApiKeyOptions): Promise<string> {
  if (apiKey?.trim()) {
    return apiKey.trim();
  }
  if (home) {
    const { readGlobalConfig, storedProviderKey } = await import("./global-config.js");
    const globalKey = storedProviderKey(await readGlobalConfig(home), provider);
    if (globalKey) {
      return globalKey;
    }
  }
  return process.env[getProvider(provider).keyEnv]?.trim() ?? "";
}

/** The active provider's name as shown to the user in launch lines and model menus. */
export function activeProviderName(): string {
  const id = getActiveProviderId();
  return id === "nebius" ? "Nebius Token Factory" : getProvider(id).label;
}

/** The "no key" error for the active provider, naming its own variable. */
export function missingApiKeyMessage(
  remedy = "Run `relay configure`",
  provider: ProviderId = getActiveProviderId(),
): string {
  const { label, keyEnv } = getProvider(provider);
  // A bare `relay configure` sets up the saved provider, which may be another one.
  const fix = remedy.replace("`relay configure`", `\`relay configure --provider ${provider}\``);
  return `No ${label} API key found. ${fix} or set ${keyEnv}.`;
}

function isNodeError(err: unknown): err is NodeJS.ErrnoException {
  return err instanceof Error && "code" in err;
}
