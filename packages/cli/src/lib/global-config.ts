import os from "node:os";
import {
  DEFAULT_PROVIDER_ID,
  getProvider,
  isProviderId,
  type ProviderId,
} from "@tokenrelay/models";
import path from "node:path";
import { tokenrelayHome } from "./paths.js";
import {
  readJsonIfExists,
  writeJsonAtomic,
  NEBIUS_API_KEY_ENV_REF,
  TAVILY_API_KEY_ENV_REF,
} from "./nebius-core.js";

export type GlobalConfig = {
  /** The provider sessions use unless --provider says otherwise. */
  provider: ProviderId;
  /** The Nebius key. The field predates AIsa support, hence the bare name. */
  apiKey: string;
  aisaApiKey: string;
  /** Keys for every other provider, by provider id. */
  providerKeys: Record<string, string>;
  /** The model each provider starts on, chosen in `relay configure`, by provider id. */
  providerModels: Record<string, string>;
  tavilyApiKey: string;
  /** Nebius project id for Token Factory Sandboxes calls (not a secret). */
  sandboxProject: string;
};

// Re-exported rather than redefined: this module used to carry its own copy
// that ignored TOKENRELAY_HOME, which silently split custom-home installs (see
// the note in paths.ts). Existing importers keep their import path.
export { tokenrelayHome };

function globalConfigPath(home = os.homedir()): string {
  return path.join(tokenrelayHome(home), "config.json");
}

export async function readGlobalConfig(home = os.homedir()): Promise<GlobalConfig> {
  const config = await readJsonIfExists<Partial<GlobalConfig>>(globalConfigPath(home));
  return {
    provider: isProviderId(config.provider) ? config.provider : DEFAULT_PROVIDER_ID,
    apiKey: config.apiKey ?? "",
    aisaApiKey: config.aisaApiKey ?? "",
    providerKeys: stringMap(config.providerKeys),
    providerModels: stringMap(config.providerModels),
    tavilyApiKey: config.tavilyApiKey ?? "",
    sandboxProject: config.sandboxProject ?? "",
  };
}

export async function writeGlobalConfig(home: string, config: GlobalConfig): Promise<void> {
  await writeJsonAtomic(globalConfigPath(home), config);
}

export async function setGlobalApiKey(home: string, apiKey: string): Promise<void> {
  const config = await readGlobalConfig(home);
  config.apiKey = apiKey;
  await writeGlobalConfig(home, config);
}

// Nebius and AIsa keep the fields they had before other providers existed.
const KEY_FIELD: Record<string, "apiKey" | "aisaApiKey"> = { nebius: "apiKey", aisa: "aisaApiKey" };

function stringMap(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

export async function setGlobalProviderKey(
  home: string,
  provider: ProviderId,
  apiKey: string,
): Promise<void> {
  const config = await readGlobalConfig(home);
  const field = KEY_FIELD[provider];
  if (field) {
    config[field] = apiKey;
  } else {
    config.providerKeys[provider] = apiKey;
  }
  await writeGlobalConfig(home, config);
}

/** Remember the model a provider starts sessions on. */
export async function setGlobalProviderModel(
  home: string,
  provider: ProviderId,
  modelId: string,
): Promise<void> {
  const config = await readGlobalConfig(home);
  config.providerModels[provider] = modelId;
  await writeGlobalConfig(home, config);
}

export async function setGlobalProvider(home: string, provider: ProviderId): Promise<void> {
  const config = await readGlobalConfig(home);
  config.provider = provider;
  await writeGlobalConfig(home, config);
}

/** The stored key for a provider, with a `{env:...}` reference resolved. */
export function storedProviderKey(config: GlobalConfig, provider: ProviderId): string {
  const field = KEY_FIELD[provider];
  const stored = field ? config[field] : config.providerKeys[provider];
  if (!stored) {
    return "";
  }
  const { keyEnv } = getProvider(provider);
  if (stored === `{env:${keyEnv}}`) {
    return process.env[keyEnv]?.trim() ?? "";
  }
  return stored;
}

export async function setGlobalTavilyApiKey(home: string, tavilyApiKey: string): Promise<void> {
  const config = await readGlobalConfig(home);
  config.tavilyApiKey = tavilyApiKey;
  await writeGlobalConfig(home, config);
}

export async function setGlobalSandboxProject(home: string, sandboxProject: string): Promise<void> {
  const config = await readGlobalConfig(home);
  config.sandboxProject = sandboxProject;
  await writeGlobalConfig(home, config);
}

/**
 * Resolves a stored key value to the literal secret. Stored values are
 * either a literal key or the `{env:NEBIUS_API_KEY}` reference written
 * when the key came from the environment rather than `--api-key`.
 */
export function resolveStoredApiKey(stored: string | undefined): string {
  if (!stored) {
    return "";
  }
  if (stored === NEBIUS_API_KEY_ENV_REF) {
    return process.env.NEBIUS_API_KEY?.trim() ?? "";
  }
  return stored;
}

/**
 * Resolves the stored Tavily key to the literal secret. Supports the same
 * `{env:TAVILY_API_KEY}` reference pattern as the Nebius key, so a key that
 * came from the environment (e.g. the repo .env) isn't persisted as a literal.
 */
export function resolveStoredTavilyApiKey(stored: string | undefined): string {
  if (!stored) {
    return "";
  }
  if (stored === TAVILY_API_KEY_ENV_REF) {
    return process.env.TAVILY_API_KEY?.trim() ?? "";
  }
  return stored;
}
