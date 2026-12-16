import type { HarnessContext } from "./harness-types.js";
import { recordAgentModel, readAgentModelPreference } from "./model-preferences.js";
import { activeProviderName } from "./nebius-core.js";
import { getActiveProviderId } from "@tokenrelay/models";

/**
 * The model flags Token Relay answers for, per agent. These agents are launched
 * with a model Token Relay sets, so their own flag is removed from the
 * arguments; unless it is read here first, the choice is lost. The other agents
 * receive their model flag untouched.
 */
const MODEL_FLAGS: Readonly<Record<string, readonly string[]>> = {
  claude: ["--model", "-m"],
  codex: ["--model", "-m"],
  opencode: ["--model", "-m"],
  pi: ["--model"],
};

/**
 * Reads a model flag typed after the agent name (`relay claude --model x`,
 * `reclaude --model x`) as if it came before it. The later flag wins when both
 * are given. Everything after a `--` is the agent's own and is left alone.
 */
export function withModelFlagFromArgs<T extends Partial<HarnessContext>>(
  agent: string,
  flags: T,
): T {
  const names = MODEL_FLAGS[agent];
  const args = flags.passthrough;
  if (!names || !args) {
    return flags;
  }
  const rest: string[] = [];
  let model: string | undefined;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] as string;
    if (arg === "--") {
      rest.push(...args.slice(i));
      break;
    }
    if (names.includes(arg)) {
      model = args[i + 1];
      if (!model || model === "--") {
        throw new Error(`Flag ${arg} expects a value`);
      }
      i += 1;
      continue;
    }
    if (arg.startsWith("--model=")) {
      model = arg.slice("--model=".length);
      if (!model) {
        throw new Error("Flag --model expects a value");
      }
      continue;
    }
    rest.push(arg);
  }
  return model === undefined ? flags : { ...flags, main: model, passthrough: rest };
}

/**
 * The model a session starts on: the one asked for, else the agent's last-used
 * one, else the provider's default. A requested model the provider does not
 * serve is reported, and is not saved over the last-used one.
 */
export async function chooseAgentModel<T extends { definition: { id: string; name: string } }>(
  agent: "claude" | "codex",
  requested: string | undefined,
  resolve: (value: string | undefined) => T,
): Promise<T> {
  if (requested) {
    const selected = tryResolve(resolve, requested);
    if (selected) {
      await recordAgentModel(agent, selected.definition.id);
      return selected;
    }
  }
  const saved = await readAgentModelPreference(agent);
  const fallback = tryResolve(resolve, saved) ?? resolve(undefined);
  if (requested) {
    warnUnknownModel(requested, fallback.definition.name);
  }
  return fallback;
}

export function warnUnknownModel(requested: string, usedInstead: string): void {
  process.stderr.write(
    `TokenRelay ▸ ${activeProviderName()} has no model "${requested}". Starting on ${usedInstead} instead. ` +
      `To list its models: relay models --provider ${getActiveProviderId()}\n`,
  );
}

function tryResolve<T>(resolve: (value: string | undefined) => T, value: string | undefined) {
  try {
    return resolve(value);
  } catch {
    return undefined;
  }
}
