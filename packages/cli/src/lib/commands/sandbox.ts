import { relayEnv } from "../env.js";
import { writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { resolveNebiusApiKey } from "../nebius-core.js";
import {
  readGlobalConfig,
  resolveStoredTavilyApiKey,
  setGlobalSandboxProject,
} from "../global-config.js";
import {
  ContreeClient,
  SANDBOX_PROJECT_HINT,
  SandboxAccessError,
  SandboxApiError,
  isMissingProjectError,
  type OperationStatus,
} from "../sandbox/contree.js";
import {
  SANDBOX_ADVISORY_BLOCK,
  buildPrebakeBootstrap,
  createOutputRenderer,
  detectGitOrigin,
  remoteHasBranch,
  runHarnessInSandbox,
  runSandboxCommand,
  writeAdvisoryBlock,
} from "../sandbox/run.js";
import { isSdkSandboxProvider, resolveSandboxProvider } from "../sandbox/provider.js";
import {
  SDK_PROVIDER_INFO,
  runSdkCommand,
  runSdkHarness,
  sdkProviderConfigured,
} from "../sandbox/sdk.js";
import {
  NO_LUXOR_CREDENTIAL,
  changeLuxorSession,
  listLuxorSessions,
  openInteractiveLuxorSession,
  resolveLuxorCredential,
} from "../sandbox/luxor-session.js";
import {
  TENKI_DOCS_URL,
  runTenkiCommand,
  runTenkiHarness,
  type TenkiRunResult,
} from "../sandbox/tenki.js";

const USAGE = `Usage:
  relay sandbox status [--project <id>]   Report your key's Sandboxes permissions
  relay sandbox project [<id>|--clear]    Show, store, or clear the Nebius project id
                                              sent on contree (Token Factory) calls
  relay sandbox run [--image <tag>] [--timeout <s>] [--keep] [--fetch <path>]... <command...>
                                              Run a shell command in a sandbox. --keep
                                              snapshots the filesystem into a result image;
                                              --fetch (implies --keep) downloads files from
                                              it afterwards
  relay sandbox fetch <image-uuid> <path> [--out <file>]
                                              Download one file from a result/checkpoint image
  relay sandbox prebake [--image <base>] [--tag <name>]
                                              Bake tokenrelay + both agent CLIs into a reusable
                                              image (default tag tokenrelay:prebaked); later runs
                                              with --image tag:tokenrelay:prebaked skip the cold
                                              bootstrap
  relay sandbox advisory [--write]        Print (or append) the agent-instructions
                                              block steering agents toward sandboxes
  relay sandbox ls                        List the Luxor sandboxes kept by interactive
                                              sessions (reclaude --sandbox luxor)
  relay sandbox pause <name>              Pause one of them (the next attach resumes it)
  relay sandbox rm <name>                 Terminate one of them for good

Providers: Luxor (luxor or tenki, open signup - set LUXOR_API_KEY) and Nebius
Token Factory Sandboxes (contree, gated beta). Default is Luxor; select
Nebius with --provider contree or TOKENRELAY_SANDBOX_PROVIDER=contree.
Also, through Sandbox SDK: --provider e2b (E2B_API_KEY), daytona
(DAYTONA_API_KEY) or docker (a local Docker daemon, no account).
See docs/TENKI-SANDBOXES-PRD.md.

Some accounts require a Nebius project on every contree call; pass it with
--project, set NEBIUS_PROJECT, or store it once with
"relay sandbox project <id>" (the id is in the Token Factory console -
there is no API to discover it).

Remote harness sessions (require a pushed git repo):
  reclaude --sandbox -p "<task>"                Claude Code on GLM-5.4 inside a sandbox, headless
  recodex --sandbox exec "<task>"               Codex inside a sandbox, headless
  reclaude --sandbox luxor                      Interactive: a kept Luxor sandbox with the agent
                                                in tmux, attached to this terminal (needs the
                                                Luxor CLI). Run it again to re-attach.

Sandboxes is a Nebius Token Factory beta; access: https://tokenfactory.nebius.com/sandboxes/about`;

type SandboxCliOptions = {
  image?: string;
  timeoutSeconds?: number;
  apiKey?: string;
  project?: string;
  provider?: string;
  write?: boolean;
  keep?: boolean;
  fetches: string[];
  out?: string;
  tag?: string;
  rest: string[];
};

/**
 * The Nebius project the Sandboxes API should bill/authorize against. Some
 * accounts require it on every call (the API answers 400 "Missing Project
 * header" otherwise). There is no discovery API - the id only exists in the
 * Token Factory console - so `relay sandbox project <id>` stores it once
 * in the global config as the last-resort fallback.
 */
export async function resolveSandboxProject(
  flag?: string,
  env: NodeJS.ProcessEnv = process.env,
  home = os.homedir(),
): Promise<string | undefined> {
  const direct = flag?.trim() || env.NEBIUS_PROJECT?.trim();
  if (direct) {
    return direct;
  }
  try {
    return (await readGlobalConfig(home)).sandboxProject.trim() || undefined;
  } catch {
    return undefined;
  }
}

function parseSandboxArgs(args: string[]): SandboxCliOptions {
  const opts: SandboxCliOptions = { fetches: [], rest: [] };
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (token === undefined) {
      continue;
    }
    if (
      token === "--image" ||
      token === "--timeout" ||
      token === "--api-key" ||
      token === "--project" ||
      token === "--provider" ||
      token === "--fetch" ||
      token === "--out" ||
      token === "--tag"
    ) {
      const value = args[i + 1];
      if (value === undefined) {
        throw new Error(`Flag ${token} expects a value`);
      }
      if (token === "--image") {
        opts.image = value;
      } else if (token === "--timeout") {
        const parsed = Number.parseInt(value, 10);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          throw new Error(`--timeout expects a positive number of seconds, got "${value}"`);
        }
        opts.timeoutSeconds = parsed;
      } else if (token === "--project") {
        opts.project = value;
      } else if (token === "--provider") {
        opts.provider = value;
      } else if (token === "--fetch") {
        opts.fetches.push(value);
      } else if (token === "--out") {
        opts.out = value;
      } else if (token === "--tag") {
        opts.tag = value;
      } else {
        opts.apiKey = value;
      }
      i += 1;
      continue;
    }
    if (token === "--write") {
      opts.write = true;
      continue;
    }
    if (token === "--keep") {
      opts.keep = true;
      continue;
    }
    if (token === "--") {
      opts.rest.push(...args.slice(i + 1));
      break;
    }
    opts.rest.push(token);
  }
  return opts;
}

const SANDBOX_NEEDS_NEBIUS_KEY =
  "No Nebius API key found. Sandboxes run on Nebius, so they need a Nebius key even when AIsa is your model provider. Run `relay configure --provider nebius` or set NEBIUS_API_KEY.";

async function buildClient(apiKeyFlag?: string, projectFlag?: string): Promise<ContreeClient> {
  // Sandboxes are a Nebius product: always the Nebius key, whatever the model provider.
  const apiKey = await resolveNebiusApiKey({
    apiKey: apiKeyFlag,
    home: os.homedir(),
    provider: "nebius",
  });
  if (!apiKey) {
    throw new Error(SANDBOX_NEEDS_NEBIUS_KEY);
  }
  const project = await resolveSandboxProject(projectFlag);
  return new ContreeClient({ apiKey, ...(project ? { project } : {}) });
}

async function resolveTavilyKey(): Promise<string | undefined> {
  if (process.env.TAVILY_API_KEY) {
    return process.env.TAVILY_API_KEY;
  }
  try {
    const { tavilyApiKey } = await readGlobalConfig(os.homedir());
    return resolveStoredTavilyApiKey(tavilyApiKey) || undefined;
  } catch {
    return undefined;
  }
}

export async function runSandboxCli(args: string[]): Promise<void> {
  const [verb, ...rest] = args;
  if (!verb || verb === "help" || verb === "--help") {
    console.log(USAGE);
    return;
  }

  if (verb === "project") {
    const [value] = rest;
    if (value === undefined) {
      const effective = await resolveSandboxProject();
      if (!effective) {
        console.log(
          "No Nebius project configured. Store one with `relay sandbox project <id>` " +
            "(the id is shown in the Token Factory console).",
        );
        return;
      }
      const source = process.env.NEBIUS_PROJECT?.trim() ? "NEBIUS_PROJECT" : "stored config";
      console.log(`Nebius project: ${effective} (from ${source}).`);
      return;
    }
    if (value === "--clear") {
      await setGlobalSandboxProject(os.homedir(), "");
      console.log("Cleared the stored Nebius project.");
      return;
    }
    await setGlobalSandboxProject(os.homedir(), value.trim());
    console.log(
      `Stored Nebius project ${value.trim()} in ~/.tokenrelay/config.json - ` +
        "contree sandbox calls now send it automatically.",
    );
    return;
  }

  if (verb === "status") {
    const opts = parseSandboxArgs(rest);
    const provider = resolveSandboxProvider(opts.provider);
    const luxorCredential = await resolveLuxorCredential();
    const tenkiAuth = luxorCredential?.token;
    if (isSdkSandboxProvider(provider)) {
      console.log(`Provider: ${provider} (via Sandbox SDK).`);
    } else {
      console.log(
        `Provider: ${provider}${opts.provider || relayEnv("SANDBOX_PROVIDER") ? "" : " (default)"}. ` +
          `Luxor credential: ${
            luxorCredential
              ? luxorCredential.source === "luxor-cli"
                ? "from your `luxor login`"
                : "set in the environment"
              : `not set (run \`luxor login\` or set LUXOR_API_KEY - ${TENKI_DOCS_URL})`
          }.`,
      );
    }
    if (isSdkSandboxProvider(provider)) {
      const info = SDK_PROVIDER_INFO[provider];
      if (!sdkProviderConfigured(provider)) {
        console.log(`${info.label}: ${info.credential} is not set (${info.docs}).`);
        process.exitCode = 1;
        return;
      }
      console.log(
        `${info.label} (via Sandbox SDK): ${info.credential ? "credential present" : "no credential needed"}; ` +
          `prove it end to end with: relay sandbox run --provider ${provider} -- echo ok`,
      );
      return;
    }
    if (provider === "tenki") {
      if (!tenkiAuth) {
        process.exitCode = 1;
        return;
      }
      console.log(
        "Luxor sandboxes: credential present; prove it end to end with: " +
          "relay sandbox run -- echo ok",
      );
      return;
    }
    const client = await buildClient(opts.apiKey, opts.project);
    try {
      const who = await client.whoami();
      const granted = Object.entries(who.permissions)
        .filter(([, ok]) => ok)
        .map(([name]) => name);
      const denied = Object.entries(who.permissions)
        .filter(([, ok]) => !ok)
        .map(([name]) => name);
      if (granted.length === 0) {
        console.log(
          "Sandboxes access: key and project accepted, but the key holds NO Sandboxes " +
            `permissions (all of ${denied.join(", ")} are denied). Grant the API key ` +
            "Sandboxes permissions for this project in the Token Factory console.",
        );
        process.exitCode = 1;
        return;
      }
      console.log(`Sandboxes access: OK. Permissions granted: ${granted.join(", ")}.`);
      if (denied.length > 0) {
        console.log(`Not granted: ${denied.join(", ")}.`);
      }
      const timeout = who.limits.instance_max_timeout;
      const concurrency = who.limits.instance_max_concurrency;
      if (timeout || concurrency) {
        console.log(
          `Limits: max timeout ${timeout ?? "?"}s, max concurrent instances ${concurrency ?? "?"}.`,
        );
      }
      return;
    } catch (err) {
      // A missing-project 400 is a configuration state, and reporting it is
      // exactly this verb's job - render it instead of crashing.
      if (isMissingProjectError(err)) {
        console.log(
          "Sandboxes access: your account requires a Nebius project on every " +
            `Sandboxes call, and none is configured. ${SANDBOX_PROJECT_HINT}`,
        );
        process.exitCode = 1;
        return;
      }
      // Older deployments may not serve /whoami - fall back to the probe.
      if (!(err instanceof SandboxApiError && err.status === 404)) {
        throw err;
      }
    }
    await client.checkAccess();
    console.log("Sandboxes access: OK - your Nebius key can use Token Factory Sandboxes.");
    return;
  }

  if (verb === "run") {
    const opts = parseSandboxArgs(rest);
    const command = opts.rest.join(" ").trim();
    if (!command) {
      throw new Error(`sandbox run needs a command.\n\n${USAGE}`);
    }
    const runProvider = resolveSandboxProvider(opts.provider);
    if (isSdkSandboxProvider(runProvider)) {
      const result = await runSdkCommand({
        provider: runProvider,
        command,
        timeoutSeconds: opts.timeoutSeconds,
        fetches: opts.fetches,
      });
      await renderTenkiResult(result, opts.out, { streamed: true });
      return;
    }
    if (runProvider === "tenki") {
      const result = await runTenkiCommand(
        {
          command,
          timeoutSeconds: opts.timeoutSeconds,
          fetches: opts.fetches,
          onOutput: writeLiveOutput,
        },
        undefined,
        await requireLuxorToken(),
      );
      await renderTenkiResult(result, opts.out, { streamed: true });
      return;
    }
    const keep = Boolean(opts.keep) || opts.fetches.length > 0;
    const client = await buildClient(opts.apiKey, opts.project);
    const status = await runSandboxCommand(
      client,
      { command, image: opts.image, timeoutSeconds: opts.timeoutSeconds, keep },
      createOutputRenderer(),
    );
    if (status.exitCode !== undefined && status.exitCode !== 0) {
      process.exitCode = status.exitCode;
    } else if (status.state && status.state.toLowerCase() === "failed") {
      process.exitCode = 1;
    }
    await handleRunArtifacts(client, status, opts);
    return;
  }

  if (verb === "ls" || verb === "list") {
    const sessions = await listLuxorSessions(await requireLuxorToken());
    if (sessions.length === 0) {
      console.log("No kept Luxor sandboxes. Start one with: reclaude --sandbox luxor");
      return;
    }
    for (const session of sessions) {
      console.log(`${session.name}  ${session.state.toLowerCase()}  ${session.id}`);
    }
    console.log(
      "A running sandbox costs money until it is paused or removed: " +
        "relay sandbox pause <name> | relay sandbox rm <name>",
    );
    return;
  }

  if (verb === "pause" || verb === "rm") {
    const [nameOrId] = parseSandboxArgs(rest).rest;
    if (!nameOrId) {
      throw new Error(`sandbox ${verb} needs a sandbox name (see: relay sandbox ls).`);
    }
    const target = await changeLuxorSession(verb, nameOrId, await requireLuxorToken());
    console.log(
      verb === "pause"
        ? `Paused ${target.name}. The next attach resumes it.`
        : `Terminated ${target.name}. Anything not pushed from it is gone.`,
    );
    return;
  }

  if (verb === "fetch") {
    const opts = parseSandboxArgs(rest);
    const fetchProvider = resolveSandboxProvider(opts.provider);
    if (isSdkSandboxProvider(fetchProvider)) {
      throw new Error(
        `Post-hoc fetch is not available on ${fetchProvider}: its sandboxes are deleted when the run ends. ` +
          "Pass --fetch <path> on the run itself.",
      );
    }
    if (fetchProvider === "tenki") {
      throw new Error(
        "Post-hoc fetch on tenki lands with snapshots (PRD milestone 2). For now pass " +
          "--fetch <path> on the run itself - tenki reads files from the live session.",
      );
    }
    const [imageUuid, remotePath] = opts.rest;
    if (!imageUuid || !remotePath) {
      throw new Error(`sandbox fetch needs an image uuid and a file path.\n\n${USAGE}`);
    }
    const client = await buildClient(opts.apiKey, opts.project);
    const bytes = await client.downloadFile(imageUuid, remotePath);
    const dest = opts.out ?? path.basename(remotePath);
    await writeFile(dest, bytes);
    console.log(`${remotePath} → ${dest} (${bytes.byteLength} bytes)`);
    return;
  }

  if (verb === "prebake") {
    const opts = parseSandboxArgs(rest);
    const prebakeProvider = resolveSandboxProvider(opts.provider);
    if (isSdkSandboxProvider(prebakeProvider)) {
      throw new Error(
        `Prebake is not available on ${prebakeProvider} yet (docs/SANDBOX-AGENTS-PLAN.md, phase 5); ` +
          "the bootstrap already skips tooling that is installed.",
      );
    }
    if (prebakeProvider === "tenki") {
      throw new Error(
        "Prebake on tenki lands with templates/snapshots (PRD milestone 2); tenki's " +
          "bootstrap already skips installed tooling via the command -v guards.",
      );
    }
    const tag = opts.tag ?? "tokenrelay:prebaked";
    const client = await buildClient(opts.apiKey, opts.project);
    console.log("Prebaking: installing tokenrelay + agent CLIs into a reusable image…");
    const status = await runSandboxCommand(
      client,
      {
        command: buildPrebakeBootstrap(),
        image: opts.image,
        timeoutSeconds: opts.timeoutSeconds ?? 900,
        keep: true,
      },
      createOutputRenderer(),
    );
    if (
      (status.exitCode !== undefined && status.exitCode !== 0) ||
      (status.state && status.state.toLowerCase() === "failed")
    ) {
      throw new Error("Prebake run failed - see the output above.");
    }
    if (!status.resultImageUuid) {
      throw new Error(
        "Prebake finished but the operation reported no result image; cannot tag. " +
          "Check that the run was non-disposable and succeeded.",
      );
    }
    await client.tagImage(status.resultImageUuid, tag);
    console.log(`Prebaked image ready: ${status.resultImageUuid} tagged as ${tag}.`);
    console.log(`Use it with: reclaude --sandbox --image tag:${tag} -p "<task>"`);
    return;
  }

  if (verb === "advisory") {
    const opts = parseSandboxArgs(rest);
    if (!opts.write) {
      console.log(SANDBOX_ADVISORY_BLOCK);
      console.log("Append it to your agent instructions with: relay sandbox advisory --write");
      return;
    }
    const home = os.homedir();
    const targets = [
      path.join(home, ".claude", "CLAUDE.md"),
      path.join(home, ".codex", "AGENTS.md"),
    ];
    for (const target of targets) {
      const result = await writeAdvisoryBlock(target);
      console.log(`${target}: ${result === "written" ? "advisory added" : "already present"}`);
    }
    return;
  }

  throw new Error(`Unknown "sandbox ${verb}" command.\n\n${USAGE}`);
}

/** The Luxor credential (environment, then `luxor login`), or a clear error. */
async function requireLuxorToken(): Promise<string> {
  const credential = await resolveLuxorCredential();
  if (!credential) {
    throw new Error(NO_LUXOR_CREDENTIAL);
  }
  return credential.token;
}

/** Writes sandbox output to this process's own streams as it arrives. */
function writeLiveOutput(stream: "stdout" | "stderr", bytes: Uint8Array): void {
  (stream === "stderr" ? process.stderr : process.stdout).write(bytes);
}

/**
 * Renders a tenki or Sandbox SDK run: output (unless it was already streamed
 * live), artifact writes, exit code.
 */
async function renderTenkiResult(
  result: TenkiRunResult,
  outDir?: string,
  options: { streamed?: boolean } = {},
): Promise<void> {
  if (!options.streamed && result.status.stdout) {
    process.stdout.write(result.status.stdout);
  }
  if (!options.streamed && result.status.stderr) {
    process.stderr.write(result.status.stderr);
  }
  if (result.status.exitCode !== undefined && result.status.exitCode !== 0) {
    process.exitCode = result.status.exitCode;
  }
  for (const [remotePath, bytes] of result.artifacts) {
    const dest = path.join(outDir ?? ".", path.basename(remotePath));
    await writeFile(dest, bytes);
    console.log(`${remotePath} → ${dest} (${bytes.byteLength} bytes)`);
  }
  for (const [remotePath, message] of result.fetchErrors) {
    console.error(`Fetch failed for ${remotePath}: ${message}`);
    process.exitCode = process.exitCode || 1;
  }
}

/**
 * Post-run artifact handling for `sandbox run`: report the result image of a
 * kept run, and download any --fetch paths from it.
 */
async function handleRunArtifacts(
  client: ContreeClient,
  status: OperationStatus,
  opts: { keep?: boolean | undefined; fetches: string[]; out?: string | undefined },
): Promise<void> {
  const kept = Boolean(opts.keep) || opts.fetches.length > 0;
  if (!kept) {
    return;
  }
  if (!status.resultImageUuid) {
    if (opts.fetches.length > 0) {
      console.error(
        "No result image was produced (the run must SUCCEED to snapshot), so --fetch " +
          "paths cannot be downloaded.",
      );
      process.exitCode = process.exitCode || 1;
    }
    return;
  }
  console.log(
    `Result image: ${status.resultImageUuid} (fetch more later with ` +
      `\`relay sandbox fetch ${status.resultImageUuid} <path>\`)`,
  );
  for (const remotePath of opts.fetches) {
    const dest = path.join(opts.out ?? ".", path.basename(remotePath));
    try {
      const bytes = await client.downloadFile(status.resultImageUuid, remotePath);
      await writeFile(dest, bytes);
      console.log(`${remotePath} → ${dest} (${bytes.byteLength} bytes)`);
    } catch (err) {
      console.error(`Fetch failed for ${remotePath}: ${err instanceof Error ? err.message : err}`);
      process.exitCode = process.exitCode || 1;
    }
  }
}

/**
 * Entry point for `reclaude --sandbox ...` / `recodex --sandbox ...`: runs the
 * harness headlessly inside a disposable Token Factory Sandbox against the
 * project's pushed git state. Interactive TUI sessions are not supported over
 * the beta API's polling surface - pass a headless prompt (e.g. `-p` for
 * Claude Code).
 */
export async function runHarnessSandbox(
  harness: "claude" | "codex",
  passthrough: string[],
  flags: {
    apiKey?: string | undefined;
    image?: string | undefined;
    project?: string | undefined;
    keep?: boolean | undefined;
    provider?: string | undefined;
  },
): Promise<void> {
  const interactive = passthrough.length === 0;
  if (interactive && resolveSandboxProvider(flags.provider) !== "tenki") {
    throw new Error(
      `Interactive sandbox sessions run on Luxor only (--sandbox luxor). On ${resolveSandboxProvider(flags.provider)}, ` +
        `pass the harness a task, e.g. ` +
        (harness === "claude"
          ? `reclaude --sandbox -p "fix the failing test"`
          : `recodex --sandbox exec "fix the failing test"`),
    );
  }
  if (interactive && !process.stdin.isTTY) {
    throw new Error(
      "An interactive sandbox session needs a terminal. Pass the harness a task to run headless.",
    );
  }
  const origin = detectGitOrigin(process.cwd());
  if (!origin) {
    throw new Error(
      "--sandbox needs a git repo with an `origin` remote (the sandbox clones your pushed state). " +
        "Run it from inside a pushed repository.",
    );
  }
  if (origin.branch && !remoteHasBranch(process.cwd(), origin.branch)) {
    console.log(
      `Branch ${origin.branch} is not on origin, so the sandbox will clone the repository's default branch instead. ` +
        `Push the branch first to work on it there.`,
    );
    origin.branch = "";
  }
  // The agent inside the sandbox runs on Nebius, so this is always the Nebius key.
  const apiKey = await resolveNebiusApiKey({
    apiKey: flags.apiKey,
    home: os.homedir(),
    provider: "nebius",
  });
  if (!apiKey) {
    throw new Error(SANDBOX_NEEDS_NEBIUS_KEY);
  }
  const harnessProvider = resolveSandboxProvider(flags.provider);
  if (interactive) {
    const opened = await openInteractiveLuxorSession(
      {
        harness,
        passthrough,
        repoUrl: origin.repoUrl,
        branch: origin.branch || undefined,
        apiKey,
        tavilyApiKey: await resolveTavilyKey(),
        authToken: await requireLuxorToken(),
      },
      { onOutput: writeLiveOutput },
    );
    console.log(
      `\nLeft ${opened.name}; it is still running on Luxor and pauses by itself after two hours.\n` +
        `  Re-attach:  re${harness} --sandbox luxor\n` +
        `  Pause now:  relay sandbox pause ${opened.name}\n` +
        `  Remove:     relay sandbox rm ${opened.name}`,
    );
    if (opened.exitCode !== 0) {
      process.exitCode = opened.exitCode;
    }
    return;
  }
  if (isSdkSandboxProvider(harnessProvider)) {
    console.log(
      `${SDK_PROVIDER_INFO[harnessProvider].label} sandbox session: cloning ${origin.repoUrl}${origin.branch ? ` (${origin.branch})` : ""} - ` +
        `local uncommitted changes are NOT included.`,
    );
    const result = await runSdkHarness({
      provider: harnessProvider,
      harness,
      passthrough,
      repoUrl: origin.repoUrl,
      branch: origin.branch || undefined,
      apiKey,
      tavilyApiKey: await resolveTavilyKey(),
    });
    await renderTenkiResult(result, undefined, { streamed: true });
    return;
  }
  if (harnessProvider === "tenki") {
    console.log(
      `Luxor sandbox session: cloning ${origin.repoUrl}${origin.branch ? ` (${origin.branch})` : ""} - ` +
        `local uncommitted changes are NOT included.`,
    );
    const result = await runTenkiHarness(
      {
        harness,
        passthrough,
        repoUrl: origin.repoUrl,
        branch: origin.branch || undefined,
        apiKey,
        tavilyApiKey: await resolveTavilyKey(),
        onOutput: writeLiveOutput,
      },
      undefined,
      await requireLuxorToken(),
    );
    await renderTenkiResult(result, undefined, { streamed: true });
    return;
  }
  const project = await resolveSandboxProject(flags.project);
  const client = new ContreeClient({ apiKey, ...(project ? { project } : {}) });
  try {
    await client.checkAccess();
  } catch (err) {
    // A list-permission 403 does not block spawning (live-observed); anything
    // else propagates with its already-actionable message (beta access,
    // missing Project header, or missing spawn permission).
    if (
      !(err instanceof SandboxAccessError && /insufficient permissions: list/i.test(err.detail))
    ) {
      throw err;
    }
  }

  console.log(
    `Sandbox session: cloning ${origin.repoUrl}${origin.branch ? ` (${origin.branch})` : ""} - ` +
      `local uncommitted changes are NOT included.`,
  );
  const status = await runHarnessInSandbox(
    client,
    {
      harness,
      passthrough,
      repoUrl: origin.repoUrl,
      branch: origin.branch || undefined,
      apiKey,
      tavilyApiKey: await resolveTavilyKey(),
      image: flags.image,
      keep: flags.keep,
    },
    createOutputRenderer(),
  );
  if (status.exitCode !== undefined && status.exitCode !== 0) {
    process.exitCode = status.exitCode;
  } else if (status.state && status.state.toLowerCase() === "failed") {
    process.exitCode = 1;
  }
  if (flags.keep && status.resultImageUuid) {
    console.log(
      `Result image: ${status.resultImageUuid} - download files with ` +
        `\`relay sandbox fetch ${status.resultImageUuid} <path>\` (the repo lives at /work).`,
    );
  }
}
