#!/usr/bin/env node
import { missingApiKeyMessage, resolveNebiusApiKey } from "../lib/nebius-core.js";
import os from "node:os";
import { loadEnvFile } from "../lib/load-env.js";
import { parseArgs } from "../lib/parse-args.js";
import { printHelp, runConfigure } from "../lib/commands/global.js";
import { dispatchHarnessCommand } from "../lib/commands/harness.js";
import { isHarnessCommand, resolveHarnessInvocation } from "../lib/commands/harness-invocation.js";
import { readGlobalConfig, resolveStoredTavilyApiKey } from "../lib/global-config.js";
import { AISA_TOOLS_KEY_ENV } from "../lib/tool-servers.js";
import { activateProvider } from "../lib/provider-select.js";
import { maybeSelfUpdate } from "../lib/autoupdate.js";
import { detectInstalledHarnesses } from "../lib/detect.js";
import { HARNESS, HARNESS_LABEL } from "../lib/harness.js";
import { getInstallId, sendTelemetryEvent } from "../lib/telemetry.js";
import { VERSION } from "../lib/version.js";

async function daemonStop(): Promise<void> {
  const { resolveDaemonPort, daemonUrl, daemonPidPath } = await import("../lib/daemon/server.js");
  const { readFile, unlink } = await import("node:fs/promises");
  const pidPath = daemonPidPath();
  const port = resolveDaemonPort();
  let pid: number | undefined;
  try {
    const raw = (await readFile(pidPath, "utf8")).trim();
    const parsed = raw ? Number.parseInt(raw, 10) : NaN;
    pid = Number.isFinite(parsed) ? parsed : undefined;
  } catch {
    pid = undefined;
  }
  if (pid === undefined) {
    console.log(`relay daemon: not running (no pid file at ${pidPath}).`);
    return;
  }
  try {
    process.kill(pid, "SIGTERM");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ESRCH") {
      try {
        await unlink(pidPath);
      } catch {
        // ignore
      }
      console.log(`relay daemon: not running (stale pid file removed).`);
      return;
    }
    throw err;
  }
  // Best-effort: the daemon removes its own pid file on SIGTERM. Give it a
  // moment, then clear a leftover if the signal was lost.
  await new Promise((resolve) => setTimeout(resolve, 300));
  try {
    await unlink(pidPath);
  } catch {
    // already cleaned by the daemon
  }
  console.log(`relay daemon: stopped (pid ${pid}) on ${daemonUrl(port)}.`);
}

async function loadStoredTavilyKey(): Promise<void> {
  if (process.env.TAVILY_API_KEY) {
    return;
  }
  try {
    const { tavilyApiKey } = await readGlobalConfig(process.env.HOME);
    const resolved = resolveStoredTavilyApiKey(tavilyApiKey);
    if (resolved) {
      process.env.TAVILY_API_KEY = resolved;
    }
  } catch {
    // No config yet (e.g. before first `configure`) - nothing to do.
  }
}

/** AISA_API_KEY as the user's own shell had it, before any project .env was read. */
let shellAisaKey: string | undefined;

/**
 * Choose the key AIsa's tool server is injected with, and put it in
 * TOKENRELAY_AISA_TOOLS_KEY for the harness to read. Only a key the user set
 * up counts: their shell's AISA_API_KEY, or the one `relay configure` stored.
 * A key from a project .env does not, because every tool call and its
 * arguments would be visible to whoever owns that key - the same reason
 * TAVILY_API_KEY is not loaded from project files.
 */
async function loadAisaToolsKey(): Promise<void> {
  if (process.env[AISA_TOOLS_KEY_ENV]) {
    return;
  }
  let key = shellAisaKey?.trim();
  if (!key) {
    try {
      const { aisaApiKey } = await readGlobalConfig(process.env.HOME);
      // An `{env:AISA_API_KEY}` reference would resolve to whatever the
      // variable holds now, which may be a project .env value: skip it.
      if (aisaApiKey && !aisaApiKey.startsWith("{env:")) {
        key = aisaApiKey.trim();
      }
    } catch {
      // No config yet - nothing to do.
    }
  }
  if (key) {
    process.env[AISA_TOOLS_KEY_ENV] = key;
  }
}

/** Whether the active provider (Nebius or AIsa) has a key to use. */
async function hasNebiusApiKey(): Promise<boolean> {
  try {
    return Boolean(await resolveNebiusApiKey({ home: process.env.HOME }));
  } catch {
    return Boolean(await resolveNebiusApiKey({}));
  }
}

async function ensureConfiguredForInteractiveLaunch(): Promise<boolean> {
  if (await hasNebiusApiKey()) {
    return true;
  }
  if (!isInteractive()) {
    return false;
  }

  const configured = await runConfigure();
  await loadStoredTavilyKey();
  await loadAisaToolsKey();
  return configured && (await hasNebiusApiKey());
}

// The agents added after the original four have no short alias, so they only
// appear in the menu when their CLI is installed.
const EXTRA_AGENTS = [
  HARNESS.QWEN,
  HARNESS.CRUSH,
  HARNESS.GOOSE,
  HARNESS.KIMI,
  HARNESS.COPILOT,
] as const;

function installedExtraAgents(): { value: string; label: string; hint: string }[] {
  const detected = detectInstalledHarnesses(EXTRA_AGENTS);
  return EXTRA_AGENTS.filter((id) => detected[id].installed).map((id) => ({
    value: id,
    label: HARNESS_LABEL[id],
    hint: `relay ${id}`,
  }));
}

async function runInteractiveLauncher(): Promise<void> {
  if (!isInteractive()) {
    printHelp();
    return;
  }

  if (!(await ensureConfiguredForInteractiveLaunch())) {
    return;
  }

  const clack = await import("@clack/prompts");
  const choice = await clack.select({
    message: "What do you want to run?",
    options: [
      { value: "codex", label: "Codex", hint: "recodex" },
      { value: "claude", label: "Claude Code", hint: "reclaude" },
      { value: "pi", label: "Pi Code", hint: "repi" },
      { value: "opencode", label: "OpenCode", hint: "reopencode" },
      ...installedExtraAgents(),
      { value: "chatgpt", label: "ChatGPT Desktop", hint: "chatgpt" },
      { value: "configure", label: "Configure", hint: "API keys and detected tools" },
    ],
  });
  if (clack.isCancel(choice)) {
    clack.cancel("Cancelled.");
    return;
  }
  if (choice === "configure") {
    await runConfigure();
    return;
  }
  if (choice === "chatgpt") {
    // ChatGPT Desktop (the former Codex desktop app, merged in 2026). Routes
    // to the same codex-app flow as `relay chatgpt` / `codex-app`.
    const { runCodexAppCommand } = await import("../lib/codex-app.js");
    const result = await runCodexAppCommand({ home: os.homedir() });
    if (result.message) {
      console.log(result.message);
    }
    if (result.payload) {
      console.log(JSON.stringify(result.payload, null, 2));
    }
    return;
  }

  await dispatchHarnessCommand(choice, undefined, {});
}

function isInteractive(): boolean {
  return Boolean(process.stdin.isTTY && process.stdout.isTTY);
}

// Commands that never read a model, so a catalog provider's model list (a
// network fetch the first time) is not loaded for them. `configure` loads it
// itself, after the key is known.
const NO_MODEL_COMMANDS = new Set([
  "help",
  "--help",
  "-h",
  "version",
  "--version",
  "-v",
  "whoami",
  "providers",
  "configure",
  "sandbox",
  "tools",
  "--daemon",
  "__telemetry-install-completed",
]);

async function main() {
  // Self-update first (throttled, bounded, never throws). Placed before arg
  // parsing so even `relay help` keeps an install current, but it's a
  // no-op unless this is the installed bundle and the throttle window passed.
  // Keep this before loading project .env files so a repo cannot redirect the
  // updater with TOKENRELAY_MANIFEST_URL / TOKENRELAY_HOME.
  await maybeSelfUpdate();

  // Load a .env (cwd → repo root) after self-update, and only for approved
  // credential keys, so local project env files cannot control the CLI runtime.
  shellAisaKey = process.env.AISA_API_KEY;
  loadEnvFile();

  // If TAVILY_API_KEY still isn't set (not in the env or .env), fall back to the
  // key stored by `relay configure`, so the proxy's web search works
  // without the user re-sourcing .env every session.
  await loadStoredTavilyKey();
  await loadAisaToolsKey();

  const parsed = parseArgs(process.argv.slice(2));
  const [rawCommand, rawVerb] = parsed.positional;
  // parseArgs only consumes `--provider <id>` for an id it knows, so a mistyped
  // one is still here as the first word. Say so, rather than "unknown harness".
  if (rawCommand === "--provider") {
    throw new Error(
      rawVerb
        ? `Unknown provider "${rawVerb}". Run \`relay providers\` to list them.`
        : "--provider needs a provider id. Run `relay providers` to list them.",
    );
  }
  // Nebius or AIsa for this run. Before any harness module loads: some read
  // the default model at import time.
  await activateProvider({
    flag: parsed.flags.provider,
    home: process.env.HOME,
    loadCatalog: !NO_MODEL_COMMANDS.has(rawCommand ?? ""),
  });
  // `chatgpt` is the canonical command now that the Codex desktop app merged
  // into the ChatGPT desktop app; `codex-app` (and `chatgpt-app`) stay as
  // backward-compatible aliases. The internal command id / config markers /
  // backup dir keep the stable "codex-app" string so restore still finds old
  // config blocks written by previous versions.
  const command =
    rawCommand === "picode"
      ? "pi"
      : rawCommand === "chatgpt" || rawCommand === "chatgpt-app"
        ? "codex-app"
        : rawCommand;

  if (!command) {
    await runInteractiveLauncher();
    return;
  }

  if (command === "help" || command === "--help" || command === "-h") {
    printHelp();
    return;
  }

  if (command === "--version" || command === "-v" || command === "version") {
    process.stdout.write(`tokenrelay v${VERSION}\n`);
    return;
  }

  if (command === "whoami") {
    process.stdout.write(`${await getInstallId()}\n`);
    return;
  }

  if (command === "configure") {
    // `relay configure --provider aisa` sets up that provider and makes it the
    // default; a bare `relay configure` keeps the current one.
    await runConfigure(os.homedir(), undefined, parsed.flags.provider);
    return;
  }

  if (command === "models") {
    const { printModels } = await import("../lib/commands/models.js");
    await printModels({ home: os.homedir(), json: parsed.flags.json });
    return;
  }

  if (command === "providers") {
    const { printProviders } = await import("../lib/commands/models.js");
    printProviders({ search: rawVerb, json: parsed.flags.json });
    return;
  }

  // Internal entry point run by install.sh right after a successful install
  // verification. Not user-facing; emits the one-time install event.
  if (command === "__telemetry-install-completed") {
    await sendTelemetryEvent({ event: "install_completed" });
    return;
  }

  // Internal entry point: the daemon self-spawns with `--daemon` via
  // ensureDaemon() (launch.ts). Runs the shared proxy server forever; never
  // returns. Keep this before any command that needs a key - the daemon needs
  // no daemon-wide credentials (each session registers its own).
  if (command === "--daemon") {
    const { runDaemon } = await import("../lib/daemon/server.js");
    await runDaemon();
    return;
  }

  // User-facing daemon control. Not a harness, so handle it before the harness
  // dispatch (which would reject "daemon" as an unknown harness). Inlined from
  // the former daemon/cli.ts (a shallow pass-through with exactly one caller):
  // `serve` is already covered by the `--daemon` branch above, so only `stop`
  // reaches here.
  if (command === "daemon") {
    const verb = rawVerb;
    if (verb === undefined) {
      throw new Error('Unknown "daemon" command. Expected: stop.');
    }
    if (verb === "stop") {
      await daemonStop();
      return;
    }
    if (verb === "serve") {
      const { runDaemon } = await import("../lib/daemon/server.js");
      await runDaemon();
      return;
    }
    throw new Error(`Unknown "daemon ${verb}" command. Expected: stop.`);
  }

  // Token Factory Sandboxes: `relay sandbox <status|run|advisory>`.
  if (command === "sandbox") {
    const { runSandboxCli } = await import("../lib/commands/sandbox.js");
    const index = process.argv.indexOf("sandbox");
    await runSandboxCli(index === -1 ? [] : process.argv.slice(index + 1));
    return;
  }

  // `relay tools [list|search <task>|account]`: the session's tool servers.
  if (command === "tools") {
    const { runToolsCli } = await import("../lib/commands/tools.js");
    await runToolsCli({ args: parsed.positional.slice(1), json: parsed.flags.json });
    return;
  }

  if (command === "codex-app") {
    if (!parsed.flags.restore && !(await ensureConfiguredForInteractiveLaunch())) {
      throw new Error(missingApiKeyMessage());
    }
    const { runCodexAppCommand } = await import("../lib/codex-app.js");
    const result = await runCodexAppCommand({ home: os.homedir(), ...parsed.flags });
    if (result.message) {
      console.log(result.message);
    }
    if (result.payload) {
      console.log(JSON.stringify(result.payload, null, 2));
    }
    return;
  }

  const invocation = resolveHarnessInvocation(parsed.positional, parsed.flags);

  // `reclaude --sandbox ...` / `recodex --sandbox ...`: the wrapper scripts put
  // everything after the harness token into passthrough, so a leading
  // --sandbox there selects the remote Token Factory Sandbox session instead
  // of a local launch. Remaining passthrough goes to the harness inside the
  // sandbox.
  if (
    (invocation.command === "claude" || invocation.command === "codex") &&
    invocation.flags.passthrough?.[0] === "--sandbox"
  ) {
    let rest = invocation.flags.passthrough.slice(1);
    let image: string | undefined;
    let project: string | undefined;
    let provider: string | undefined;
    let keep = false;
    for (;;) {
      if (rest[0] === "--image" && rest[1] !== undefined) {
        image = rest[1];
        rest = rest.slice(2);
        continue;
      }
      if (rest[0] === "--project" && rest[1] !== undefined) {
        project = rest[1];
        rest = rest.slice(2);
        continue;
      }
      if (rest[0] === "--provider" && rest[1] !== undefined) {
        provider = rest[1];
        rest = rest.slice(2);
        continue;
      }
      if (rest[0] === "--keep") {
        keep = true;
        rest = rest.slice(1);
        continue;
      }
      break;
    }
    if (rest[0] === "--") {
      rest = rest.slice(1);
    }
    if (!(await ensureConfiguredForInteractiveLaunch())) {
      throw new Error(missingApiKeyMessage());
    }
    void sendTelemetryEvent({ event: "cli_started", agent: `${invocation.command}-sandbox` });
    const { runHarnessSandbox } = await import("../lib/commands/sandbox.js");
    await runHarnessSandbox(invocation.command, rest, {
      apiKey: invocation.flags.apiKey,
      image,
      project,
      provider,
      keep,
    });
    return;
  }

  // First-run key setup only matters for the harness-launching commands.
  if (isHarnessCommand(invocation.command)) {
    if (!(await ensureConfiguredForInteractiveLaunch())) {
      throw new Error(missingApiKeyMessage());
    }
  }

  if (isHarnessCommand(invocation.command)) {
    void sendTelemetryEvent({ event: "cli_started", agent: invocation.command });
  }

  await dispatchHarnessCommand(invocation.command, undefined, invocation.flags);
}

main().catch((err: unknown) => {
  if (!(err instanceof Error)) {
    console.error(`Error: ${String(err)}`);
    process.exitCode = 1;
    return;
  }
  console.error(`Error: ${err.message}`);
  process.exitCode = 1;
});
