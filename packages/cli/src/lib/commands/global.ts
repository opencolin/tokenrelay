import os from "node:os";
import {
  getActiveProviderId,
  getCatalogFor,
  getProvider,
  hasCatalogFor,
  isNativeProvider,
  listProviders,
  type ProviderId,
} from "@tokenrelay/models";
import * as clack from "@clack/prompts";
import { ALL_HARNESSES, HARNESS_LABEL, type HarnessId } from "../harness.js";
import { isHarnessImplemented } from "../harness-registry.js";
import { detectInstalledHarnesses } from "../detect.js";
import { isFromProjectEnv } from "../load-env.js";
import {
  readGlobalConfig,
  resolveStoredTavilyApiKey,
  setGlobalProvider,
  setGlobalProviderKey,
  setGlobalProviderModel,
  setGlobalTavilyApiKey,
  storedProviderKey,
} from "../global-config.js";
import { initModelCatalog } from "../model-catalog-init.js";
import { resolveNebiusBaseUrl } from "../nebius-core.js";
import { VERSION } from "../version.js";

export type NebiusKeyCheck = "valid" | "invalid" | "unreachable";

/**
 * Live-check a provider key (Nebius, or AIsa when `provider` says so) against
 * the models endpoint. Only a definitive
 * 401/403 marks it invalid - server errors and network failures return
 * "unreachable" so configure never blocks or discards a key it cannot judge.
 */
export async function checkNebiusKey(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  provider: ProviderId = getActiveProviderId(),
): Promise<NebiusKeyCheck> {
  try {
    const res = await fetchImpl(`${resolveNebiusBaseUrl(process.env, provider)}/models`, {
      headers: { authorization: `Bearer ${apiKey}` },
    });
    if (res.ok) {
      return "valid";
    }
    if (res.status === 401 || res.status === 403) {
      return "invalid";
    }
    return "unreachable";
  } catch {
    return "unreachable";
  }
}

export function printHelp() {
  console.log(`tokenrelay v${VERSION} - Nebius Token Factory, AIsa and ${listProviders().length - 2} more model providers for coding CLIs

Usage:
  relay configure [--provider <id>]
  relay models [--provider <id>] [--json]
  relay providers [search] [--json]       every provider id
  relay tools [list|search <task>|account]   tool servers added to each session
  relay whoami
  relay chatgpt [--model <model>] [--restore]  (alpha)
  relay codex [...]       (alias: recodex)
  relay claude [...]      (alias: reclaude)
  relay pi [...]          (alias: repi)
  relay opencode [...]    (alias: reopencode)
  relay qwen [...]        Qwen Code
  relay crush [...]       Crush
  relay goose [...]       Goose
  relay kimi [...]        Kimi Code
  relay copilot [...]     Copilot CLI
  relay sandbox status|project|run|fetch|prebake|advisory
                              Cloud sandboxes - tenki.cloud by default (set TENKI_API_KEY);
                              Nebius Token Factory Sandboxes via --provider contree (gated beta)

Extra args after the agent name are passed through.

Providers: Nebius Token Factory is the default. \`relay configure --provider aisa\`
stores an AIsa key and makes AIsa the default; \`relay --provider aisa claude\`
uses it for one run (the flag goes before the agent name). Sandboxes always
run on Nebius.

More providers: \`relay providers\` lists every OpenAI-compatible provider from
models.dev (OpenAI, Groq, OpenRouter, DeepSeek, ...). Set one up the same way,
\`relay configure --provider <id>\`, which also asks which model to start on.
Nebius and AIsa are tuned and tested; the others are not individually tested.

Sandbox sessions (default provider: tenki.cloud - open signup, set TENKI_API_KEY;
Nebius Token Factory with --provider contree needs Sandboxes beta access):
  reclaude --sandbox -p "<task>"     Claude Code on GLM-5.4 in a disposable microVM, 
                                  against your repo's pushed state. Headless only.
  recodex --sandbox exec "<task>"    Same for Codex.
ChatGPT App support is alpha; run \`relay chatgpt --restore\` (alias: codex-app) to restore the previous desktop config.

Codex flags:
  --no-mcp   Start without connectors, plugins or your config.toml MCP servers:
             a fast startup, and far fewer tool definitions for small models.

Your last-used model is remembered per tool: change it with /model (or --model
before the harness) and the next launch reuses it.

Docs: https://tokenrelay.sh/llms.txt
  LLM-readable documentation - if you are an AI agent asked to install, configure,
  or use tokenrelay (including headless use), read that file first.
`);
}

/**
 * A catalog provider names no default model, so ask which one sessions start
 * on. The ranked pick is preselected. Returns false if the user cancelled.
 */
async function chooseStartingModel(
  home: string,
  provider: ProviderId,
  apiKey: string,
): Promise<boolean> {
  const { label } = getProvider(provider);
  await initModelCatalog({ home, provider, apiKey });
  if (!hasCatalogFor(provider)) {
    clack.log.warn(
      `Could not load the model list for ${label} (models.dev and ${label} were both unreachable). Run \`relay configure --provider ${provider}\` again when you are online.`,
    );
    return true;
  }
  const catalog = getCatalogFor(provider);
  const price = (value: number) => (value > 0 ? `$${value.toFixed(2)}` : "?");
  const chosen = await clack.select({
    message: `Which ${label} model should sessions start on? (change later with /model or --model)`,
    initialValue: catalog.defaultModel.id,
    maxItems: 12,
    options: catalog.selectable.map((model) => ({
      value: model.id,
      label: model.id,
      hint: `${Math.round(model.limit.context / 1000)}K context, ${price(model.cost.input)}/${price(model.cost.output)} per 1M`,
    })),
  });
  if (clack.isCancel(chosen)) {
    clack.cancel("Cancelled.");
    return false;
  }
  await setGlobalProviderModel(home, provider, chosen);
  // Rebuild the catalog so this process sees the choice as the default.
  await initModelCatalog({ home, provider, apiKey, force: true });
  clack.log.success(`${label} sessions start on ${chosen}.`);
  return true;
}

export async function runConfigure(
  home = os.homedir(),
  checkKey: (apiKey: string) => Promise<NebiusKeyCheck> = checkNebiusKey,
  /** `--provider`: set up this provider and make it the default. */
  providerFlag?: ProviderId,
): Promise<boolean> {
  clack.intro("relay configure");
  const provider = providerFlag ?? (await readGlobalConfig(home)).provider;
  const { label, keyEnv, keyUrl } = getProvider(provider);
  // The injected checker (tests) takes only the key; the real one needs the
  // provider so an AIsa key is checked against AIsa.
  const check_ =
    checkKey === checkNebiusKey
      ? (apiKey: string) => checkNebiusKey(apiKey, fetch, provider)
      : checkKey;

  const detected = detectInstalledHarnesses();
  const notImplemented = ALL_HARNESSES.filter((h) => !isHarnessImplemented(h));

  const lines = ALL_HARNESSES.map((h) => {
    const found = detected[h].installed ? "found" : "not found";
    const support = isHarnessImplemented(h) ? " (ephemeral settings)" : " (support coming later)";
    return `  ${HARNESS_LABEL[h]}: ${found}${support}`;
  });
  clack.log.info(`Detected tools:\n${lines.join("\n")}`);

  const existing = storedProviderKey(await readGlobalConfig(home), provider);
  let apiKey = existing || process.env[keyEnv] || "";
  // A key from this project's .env was chosen by the repository. Storing it
  // makes it the user's own key everywhere (and, for AIsa, the account that
  // sees their tool calls), so ask before adopting it.
  if (!existing && apiKey && isFromProjectEnv(keyEnv)) {
    const adopt = await clack.confirm({
      message: `Found ${keyEnv} in this project's .env file. Save it as your ${label} key for every project?`,
      initialValue: false,
    });
    if (clack.isCancel(adopt)) {
      clack.cancel("Cancelled.");
      return false;
    }
    if (!adopt) {
      apiKey = "";
    }
  }
  // Live-check an existing key so a rotated/revoked one re-opens the prompt -
  // without this, configure silently keeps a dead stored key forever (the
  // stored key beats the environment, so even a fresh export can't fix it).
  if (apiKey) {
    const check = await check_(apiKey);
    if (check === "invalid") {
      clack.log.warn(
        `Your existing ${label} key was rejected by the API (unauthorized) - it may have been rotated or revoked. Enter a new one.`,
      );
      apiKey = "";
    } else if (check === "valid") {
      clack.log.success(`${label} key: valid.`);
    } else {
      clack.log.warn(`Could not reach ${label} to verify the existing key - keeping it.`);
    }
  }
  while (!apiKey) {
    const entered = await clack.password({
      message: `${label} API key (from ${keyUrl}):`,
      validate: (value) => (value.trim() ? undefined : "An API key is required"),
    });
    if (clack.isCancel(entered)) {
      clack.cancel("Cancelled.");
      return false;
    }
    const candidate = entered.trim();
    const check = await check_(candidate);
    if (check === "invalid") {
      clack.log.warn(`That key was rejected by ${label} (unauthorized) - check it and try again.`);
      continue;
    }
    if (check === "valid") {
      clack.log.success(`${label} key: valid.`);
    } else {
      clack.log.warn(`Could not reach ${label} to verify the key - storing it anyway.`);
    }
    apiKey = candidate;
  }
  await setGlobalProviderKey(home, provider, apiKey);
  if (providerFlag) {
    await setGlobalProvider(home, provider);
    clack.log.info(`${label} is now the default provider.`);
  }
  if (!isNativeProvider(provider) && !(await chooseStartingModel(home, provider, apiKey))) {
    return false;
  }

  // Tavily powers the proxy's native web_search emulation for Claude Code and
  // Codex. It's optional - without it, searches return a clear "TAVILY_API_KEY
  // not set" error rather than failing silently - so allow skipping.
  const existingTavily = resolveStoredTavilyApiKey((await readGlobalConfig(home)).tavilyApiKey);
  let tavilyApiKey = existingTavily || process.env.TAVILY_API_KEY || "";
  if (!tavilyApiKey) {
    const enteredTavily = await clack.password({
      message:
        "Tavily API key - OPTIONAL, press Enter to skip (recommended: unlocks live web search + Tavily tools; free key at https://app.tavily.com):",
      validate: (value) => (value.trim() || value === "" ? undefined : undefined),
    });
    if (clack.isCancel(enteredTavily)) {
      clack.cancel("Cancelled.");
      return false;
    }
    tavilyApiKey = enteredTavily.trim();
  }
  // `configure` is the explicit persistent-credential flow. Store the resolved
  // Tavily key just like the Nebius key above so it survives a cold start even
  // when the current shell's TAVILY_API_KEY does not. (This fixes the papercut
  // where a daemon started before configure kept failing web search.)
  await setGlobalTavilyApiKey(home, tavilyApiKey);
  if (tavilyApiKey) {
    clack.log.success("Tavily web search enabled.");
  } else {
    clack.log.info(
      "Tavily key skipped - agents run fine without it, just with no live web search. Add one anytime with `relay configure`.",
    );
  }

  const launchable = ALL_HARNESSES.filter(
    (h) => isHarnessImplemented(h) && detected[h as HarnessId].installed,
  );
  if (launchable.length > 0) {
    clack.log.info(
      `Ready to launch: ${launchable
        .map((h) => HARNESS_LABEL[h])
        .join(
          ", ",
        )}. Run \`relay <harness>\` to start - your agents' own settings are left untouched.`,
    );
  }

  if (notImplemented.length > 0) {
    clack.log.info(
      `${notImplemented.map((h) => HARNESS_LABEL[h]).join(" and ")} support is coming in a later phase (needs a local translation proxy).`,
    );
  }

  clack.outro("Done.");
  return true;
}
