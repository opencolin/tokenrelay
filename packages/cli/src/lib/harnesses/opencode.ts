import { relayEnv } from "../env.js";
import { spawn } from "node:child_process";
import { OPENCODE_DEFAULT_MODEL, OPENCODE_PROVIDER_ID } from "../opencode/defaults.js";
import { buildOpencodeConfigJson, buildOpencodeEnv } from "../opencode/core.js";
import { resolveNebiusApiKey, missingApiKeyMessage } from "../nebius-core.js";
import { resolveTavilyMcpKey } from "../tavily-mcp-key.js";
import { getDefaultModel } from "@tokenrelay/models";
import { resolveCodexModel } from "../codex/defaults.js";
import { warnUnknownModel } from "../model-flag.js";
import { defineHarness } from "../harness-types.js";
import { HARNESS } from "../harness.js";
import type { HarnessContext, HarnessResult } from "../harness-types.js";

/**
 * Strips any `--model`/`-m`/`--model=` from passthrough args so a user can't
 * override the Nebius default. Parallel to Claude's
 * `claudeArgsWithoutModelOverrides`.
 */
function opencodeArgsWithoutModelOverrides(args: string[]): string[] {
  const sanitized: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === undefined) {
      continue;
    }
    if (arg === "--model" || arg === "-m") {
      i += 1;
      continue;
    }
    if (arg.startsWith("--model=")) {
      continue;
    }
    sanitized.push(arg);
  }
  return sanitized;
}

/**
 * The model id OpenCode starts on. Also accepts OpenCode's own provider/model
 * form (`nebius/<id>`), which is how its picker writes the ids.
 */
export function resolveOpencodeModelId(requested: string | undefined): string {
  if (!requested) {
    return OPENCODE_DEFAULT_MODEL;
  }
  const prefix = `${OPENCODE_PROVIDER_ID}/`;
  const candidates = requested.startsWith(prefix)
    ? [requested, requested.slice(prefix.length)]
    : [requested];
  for (const candidate of candidates) {
    try {
      return resolveCodexModel(candidate).id;
    } catch {
      // Not served under this spelling.
    }
  }
  warnUnknownModel(requested, getDefaultModel().name);
  return OPENCODE_DEFAULT_MODEL;
}

export default defineHarness({
  id: HARNESS.OPENCODE,
  label: "OpenCode",

  async run(ctx: HarnessContext): Promise<HarnessResult> {
    const apiKey = await resolveNebiusApiKey({
      apiKey: ctx.apiKey,
      home: ctx.home,
    });
    if (!apiKey) {
      throw new Error(missingApiKeyMessage("Pass --api-key"));
    }

    const modelId = resolveOpencodeModelId(ctx.main);
    // Tavily MCP auto-inject: OpenCode talks straight to Nebius (no relay
    // proxy, no emulated web_search), so the injected Tavily server is its
    // only live-web path. Config-only; the key resolves from the environment.
    const tavilyMcp = Boolean(resolveTavilyMcpKey());
    const configJson = buildOpencodeConfigJson({ modelId, tavilyMcp });
    const env = buildOpencodeEnv({ apiKey, configJson });
    if (tavilyMcp) {
      process.stderr.write(
        "TokenRelay ▸ Tavily MCP injected for this session (ephemeral - config is never written to disk).\n",
      );
    }

    if (relayEnv("DEBUG") === "1") {
      process.stderr.write(`[relay opencode] custom model: ${modelId}\n`);
      process.stderr.write(`[relay opencode] config: ${JSON.stringify(configJson)}\n`);
    }

    // Force our model via the CLI flag (highest precedence). Relying on the
    // injected config's `model` field alone is not enough: OpenCode merges the
    // user's own global config (~/.config/opencode), whose `model` default
    // otherwise wins and routes to the wrong provider. `-m provider/model` on
    // the CLI overrides that for both the TUI and `run`.
    const modelSelector = `${OPENCODE_PROVIDER_ID}/${modelId}`;
    const opencodeArgs = [
      "--model",
      modelSelector,
      ...opencodeArgsWithoutModelOverrides(ctx.passthrough ?? []),
    ];

    const child = spawn("opencode", opencodeArgs, {
      env,
      stdio: "inherit",
    });

    const result = await new Promise<{ status: number | null; signal: NodeJS.Signals | null }>(
      (resolve, reject) => {
        child.on("error", reject);
        child.on("exit", (status, signal) => resolve({ status, signal }));
      },
    );

    if (typeof result.status === "number") {
      process.exitCode = result.status;
    }
    return {};
  },
});
