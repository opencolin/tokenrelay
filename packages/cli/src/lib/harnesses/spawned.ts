/**
 * Shared plumbing for the spawned harnesses that only need an
 * OpenAI-compatible endpoint (Qwen Code, Crush, Goose, Kimi Code, Copilot CLI).
 *
 * Each one is pointed at Nebius either through environment variables alone or
 * through a config directory Token Relay owns (`~/.tokenrelay/agents/<id>`),
 * selected with the agent's own "config home" variable. The user's everyday
 * settings for that agent are never read or edited, the API key only ever
 * travels in the child's environment, and nothing turns off the agent's
 * permission prompts.
 */

import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { getCodexSupportedModels, resolveCodexModel } from "../codex/defaults.js";
import { relayEnv } from "../env.js";
import { HARNESS_BIN, HARNESS_LABEL, type HarnessId } from "../harness.js";
import type { HarnessContext, HarnessResult } from "../harness-types.js";
import { resolveNebiusApiKey, resolveNebiusBaseUrl } from "../nebius-core.js";

/** The variable every generated config reads the key from. */
export const NEBIUS_KEY_ENV = "NEBIUS_API_KEY";
export const NEBIUS_PROVIDER_ID = "nebius";
export const NEBIUS_PROVIDER_NAME = "Nebius Token Factory";

export type AgentModel = { id: string; name: string; context: number; output: number };

export type AgentSetup = {
  apiKey: string;
  /** Nebius OpenAI-compatible base URL, ending in /v1. */
  baseUrl: string;
  /** The model this session starts on. */
  model: AgentModel;
  /** Every model the user can switch to, the selected one included. */
  models: AgentModel[];
};

export async function resolveAgentSetup(ctx: HarnessContext): Promise<AgentSetup> {
  const apiKey = await resolveNebiusApiKey({ apiKey: ctx.apiKey, home: ctx.home });
  if (!apiKey) {
    throw new Error("No Nebius API key found. Pass --api-key or set NEBIUS_API_KEY.");
  }
  const toAgentModel = ({ definition }: ReturnType<typeof resolveCodexModel>): AgentModel => ({
    id: definition.id,
    name: definition.name,
    context: definition.limit.context,
    output: definition.limit.output,
  });
  return {
    apiKey,
    baseUrl: resolveNebiusBaseUrl().replace(/\/+$/, ""),
    model: toAgentModel(resolveCodexModel(ctx.main)),
    models: getCodexSupportedModels().map(toAgentModel),
  };
}

/** `~/.tokenrelay/agents/<id>`: the config home Token Relay owns for an agent. */
export function agentHome(ctx: HarnessContext, id: HarnessId): string {
  const relayHome = relayEnv("HOME") || join(ctx.home || homedir(), ".tokenrelay");
  return join(relayHome, "agents", id);
}

/** Writes a generated config file (private to the user), creating its folder. */
export function writeAgentFile(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(path, content, { encoding: "utf8", mode: 0o600 });
}

export async function runAgent(options: {
  id: HarnessId;
  setup: AgentSetup;
  args?: string[];
  env?: Record<string, string>;
  passthrough?: string[] | undefined;
}): Promise<HarnessResult> {
  const { id, setup } = options;
  const bin = HARNESS_BIN[id];
  const label = HARNESS_LABEL[id];
  const args = [...(options.args ?? []), ...(options.passthrough ?? [])];

  if (relayEnv("DEBUG") === "1") {
    process.stderr.write(`[relay ${id}] model: ${setup.model.id}\n`);
    process.stderr.write(`[relay ${id}] base url: ${setup.baseUrl}\n`);
    for (const [key, value] of Object.entries(options.env ?? {})) {
      const shown = /KEY|TOKEN|SECRET/.test(key) ? "(hidden)" : value;
      process.stderr.write(`[relay ${id}] env ${key}=${shown}\n`);
    }
  }

  process.stderr.write(`TokenRelay ▸ Launching ${label} with Nebius Token Factory.\n`);
  const child = spawn(bin, args, {
    env: { ...process.env, ...options.env, [NEBIUS_KEY_ENV]: setup.apiKey },
    stdio: "inherit",
  });

  const status = await new Promise<number | null>((resolve) => {
    child.on("error", (err) => {
      process.stderr.write(`TokenRelay ▸ Failed to launch ${bin}: ${err.message}.\n`);
      resolve(1);
    });
    child.on("exit", (code) => resolve(code));
  });

  if (typeof status === "number") {
    process.exitCode = status;
  }
  return {};
}
