import {
  DEFAULT_PROVIDER_ID,
  hasCatalogFor,
  isProviderId,
  setActiveProvider,
  type ProviderId,
} from "@tokenrelay/models";
import { readGlobalConfig } from "./global-config.js";
import { initModelCatalog } from "./model-catalog-init.js";

/** Environment override for the provider, e.g. for scripts and CI. */
export const PROVIDER_ENV = "TOKENRELAY_PROVIDER";

/**
 * Decide which provider this run uses and make it the active one, so the
 * catalog getters, key lookup and base URL all follow it.
 *
 * Order: `--provider` flag > TOKENRELAY_PROVIDER > the provider saved by
 * `relay configure` > Nebius. Call this once, before any harness module is
 * loaded: some of them read the default model at import time.
 *
 * Nebius and AIsa ship a model snapshot, so they are ready at once. Any other
 * provider's model list is loaded here (from its cache, else models.dev), since
 * nothing can run on it without one.
 */
export async function activateProvider(options: {
  flag?: ProviderId | undefined;
  home?: string | undefined;
  env?: NodeJS.ProcessEnv;
  /** False for commands that never read a model (help, version, the daemon). */
  loadCatalog?: boolean;
}): Promise<ProviderId> {
  const provider = await chooseProvider(options);
  setActiveProvider(provider);
  if (options.loadCatalog !== false && !hasCatalogFor(provider)) {
    await initModelCatalog({ ...(options.home ? { home: options.home } : {}), provider });
  }
  return provider;
}

async function chooseProvider(options: {
  flag?: ProviderId | undefined;
  home?: string | undefined;
  env?: NodeJS.ProcessEnv;
}): Promise<ProviderId> {
  if (options.flag) {
    return options.flag;
  }
  const fromEnv = (options.env ?? process.env)[PROVIDER_ENV]?.trim().toLowerCase();
  if (fromEnv) {
    if (!isProviderId(fromEnv)) {
      throw new Error(
        `${PROVIDER_ENV} names an unknown provider: "${fromEnv}". Run \`relay providers\` to list them.`,
      );
    }
    return fromEnv;
  }
  if (options.home) {
    try {
      return (await readGlobalConfig(options.home)).provider;
    } catch {
      // Unreadable config: fall through to the default.
    }
  }
  return DEFAULT_PROVIDER_ID;
}
