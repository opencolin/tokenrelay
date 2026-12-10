import { relayEnv } from "../env.js";
/**
 * Sandbox provider selection. Two backends share the sandbox surface:
 * `contree` (Nebius Token Factory Sandboxes - gated beta, same key as
 * inference) and `tenki` (tenki.cloud - open signup). See
 * docs/TENKI-SANDBOXES-PRD.md for the design and rationale.
 */

export type SandboxProviderName = "contree" | "tenki" | SdkSandboxProviderName;

/**
 * Providers reached through Sandbox SDK (`@opencoredev/sandbox-sdk`, see
 * ./sdk.ts and docs/SANDBOX-AGENTS-PLAN.md). Tenki/Luxor is deliberately NOT
 * in this list: it keeps its own direct backend (./tenki.ts).
 */
export const SDK_SANDBOX_PROVIDERS = ["e2b", "daytona", "docker"] as const;
export type SdkSandboxProviderName = (typeof SDK_SANDBOX_PROVIDERS)[number];

/**
 * True for a word that names a sandbox provider ("luxor", "tenki", "contree",
 * "e2b", "daytona", "docker"). Lets `--sandbox luxor` stand for
 * `--sandbox --provider luxor`.
 */
export function isSandboxProviderWord(value: string | undefined): value is string {
  const word = value?.trim().toLowerCase();
  return (
    word === "luxor" ||
    word === "tenki" ||
    word === "contree" ||
    (SDK_SANDBOX_PROVIDERS as readonly string[]).includes(word ?? "")
  );
}

export function isSdkSandboxProvider(name: SandboxProviderName): name is SdkSandboxProviderName {
  return (SDK_SANDBOX_PROVIDERS as readonly string[]).includes(name);
}

export const SANDBOX_DEFAULT_TENKI_CPU = 2;
export const SANDBOX_DEFAULT_TENKI_MEMORY_MB = 4096;

/**
 * First match wins: explicit flag → TOKENRELAY_SANDBOX_PROVIDER → tenki.
 * Deliberately no credential sniffing: credentials in the env never switch
 * providers on their own (2026-08-02 decision, see the PRD). Tenki is the
 * default (2026-08-02, Collin): open signup and CI-verified live, while
 * ConTree stays double-gated (beta access + per-key grants) - select it
 * explicitly with --provider contree.
 */
export function resolveSandboxProvider(
  flag: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): SandboxProviderName {
  const raw = (flag ?? env.TOKENRELAY_SANDBOX_PROVIDER)?.trim().toLowerCase();
  // Tenki Cloud is now Luxor; both names select the same backend.
  const requested = raw === "luxor" ? "tenki" : raw;
  if (
    requested === "tenki" ||
    requested === "contree" ||
    (SDK_SANDBOX_PROVIDERS as readonly string[]).includes(requested ?? "")
  ) {
    return requested as SandboxProviderName;
  }
  if (requested) {
    throw new Error(
      `Unknown sandbox provider "${requested}". Expected "luxor" (luxor.ai; "tenki" also works), "contree" (Nebius Token Factory), ` +
        `or one of ${SDK_SANDBOX_PROVIDERS.join(", ")} (via Sandbox SDK).`,
    );
  }
  return "tenki";
}
