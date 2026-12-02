/**
 * The CLI's environment-variable namespace.
 *
 * Every tunable is read through here rather than off `process.env` directly,
 * so the prefix lives in one place. Token Relay is a fork of nemocode and
 * deliberately does NOT read nemocode's NEMOCODE_/NEMORELAY_/KIMIRELAY_ names:
 * sharing them would point both tools at the same home, daemon and keys.
 */

/** Suffix after the namespace prefix, e.g. "HOME" for TOKENRELAY_HOME. */
export type EnvName = string;

/** Ordered most-current first. Everything after the first is legacy. */
const PREFIXES = ["TOKENRELAY_"] as const;

/** Read a namespaced variable, preferring the most current spelling. */
export function relayEnv(name: EnvName, env: NodeJS.ProcessEnv = process.env): string | undefined {
  for (const prefix of PREFIXES) {
    const value = env[`${prefix}${name}`];
    if (value !== undefined) {
      return value;
    }
  }
  return undefined;
}

/** True when the variable is set (any spelling) to exactly "1". */
export function relayEnvFlag(name: EnvName, env: NodeJS.ProcessEnv = process.env): boolean {
  return relayEnv(name, env) === "1";
}

/** Parse a namespaced variable as a base-10 integer, or undefined. */
export function relayEnvInt(
  name: EnvName,
  env: NodeJS.ProcessEnv = process.env,
): number | undefined {
  const raw = relayEnv(name, env);
  if (raw === undefined || raw === "") {
    return undefined;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** The current-spelling variable name, for use when SETTING a child's env. */
export function relayEnvKey(name: EnvName): string {
  return `${PREFIXES[0]}${name}`;
}

/** Home directory names, newest first, matching the prefix order above. */
export const HOME_DIR_NAMES = [".tokenrelay"] as const;
