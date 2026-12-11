# Plan: sandboxed agents in Token Relay

Status: 2026-12-09. Phase 1 is built on the `sandbox-sdk` branch in a narrower
form than first written: Sandbox SDK was added **beside** the Luxor backend,
not in place of it. `--provider e2b | daytona | docker` go through Sandbox SDK
(`packages/cli/src/lib/sandbox/sdk.ts`); Luxor (`tenki`) and ConTree are
unchanged. Verified live on local Docker only.

A first cut of phases 2 and 3 is built for Luxor only
(`packages/cli/src/lib/sandbox/luxor-session.ts`): `reclaude --sandbox luxor`
with no task keeps a named sandbox, runs the harness in tmux and attaches over
`luxor sandbox ssh`; `relay sandbox ls | pause | rm` manage it. Run live on
2026-12-10: create, attach, detach, pause, resume-on-attach and remove all
worked. Not built: `relay agent` naming, agent records, other providers,
working-tree upload, `pull`. Phases 4 to 7 are not started.

Luxor stays on its direct backend by choice. That backend is now on
`@tenkicloud/sandbox` 1.10.0 (was 0.5): `LuxorSandbox` client, `LUXOR_*`
credentials read before `TENKI_*`, `--provider luxor` as an alias, and live
output. The upgrade also satisfies Sandbox SDK's Luxor adapter (it needs 1.4
or later), so routing Luxor through Sandbox SDK is now possible if wanted. The
upgraded Luxor path was run live on 2026-12-10: streamed output, file fetch and cleanup all worked.

## Goal

`relay` should be able to put a coding agent in a cloud sandbox of its own and
keep it there: one command creates the box (or wakes it), starts the agent on
the user's relay model, and lets the user follow it, leave, and come back.
This is what luxcode (`lux`, repo `opencolin/colincode`) does for Luxor
sandboxes. We want the same experience, built on
[Sandbox SDK](https://sandbox-sdk.app) (`@opencoredev/sandbox-sdk`) so it is
not tied to one sandbox provider.

## Where we are

|                  | Token Relay today                                                                            | luxcode                                                                    |
| ---------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Built as         | TypeScript, `@tenkicloud/sandbox` called directly, plus a hand-written Nebius ConTree client | one bash script driving the Luxor CLI                                      |
| Sandbox lifetime | disposable: create, run one script, close                                                    | persistent, named after the agent; paused boxes are resumed by any command |
| Agent session    | headless only (`reclaude --sandbox -p`, `recodex --sandbox exec`)                            | tmux session you attach to over ssh; survives disconnects and pauses       |
| Output           | Luxor: printed when the run ends. ConTree: polled                                            | live terminal                                                              |
| Code in the box  | `git clone` of the pushed branch; uncommitted work is left behind                            | whatever you do in the box; optional volume at `~/work`                    |
| Harnesses        | Claude Code, Codex                                                                           | 26                                                                         |
| Inference wiring | installs `tokenrelay` in the box and runs `reclaude` / `recodex` there                       | env vars, an injector script, and an embedded Python proxy for Claude Code |
| Providers        | Luxor (default), Nebius ConTree (gated beta)                                                 | Luxor                                                                      |

Two things already line up in our favour:

- We install the relay inside the box. That replaces luxcode's injector and its
  Python translation proxy: every harness the relay supports works in the box
  the same way it works on a laptop.
- `docs/TENKI-SANDBOXES-PRD.md` already lists interactive sessions, snapshots
  and pause/resume as milestone 2. This plan replaces that milestone.

## What Sandbox SDK gives us

Read from the local clone (`~/Code/sandbox-sdk`, v1.1.0):

- One API over 16 providers: `createSandbox(provider, opts)`, `box.run()` with
  streamed output, `box.files.*` (including `upload` of a local folder and
  `changes()` since a mark), `box.start()` for named background processes that
  any later client can find again, `box.preview(port)`, `box.git.*` without
  leaking tokens.
- `createSandbox(provider, { key })` returns the same sandbox for the same key.
  That is luxcode's "create or resume" in one call.
- `secrets` are redacted from all output and errors.
- Capabilities are typed and checkable at runtime (`hasCapability(box, "pause")`).
  The Luxor adapter has `pause`, `snapshot`, `size` and `network-policy`, and
  takes `image` and `volumes`.
- `listSandboxes` / `reapSandboxes` for cleaning up orphans.

What it does not give us:

- **No interactive terminal outside E2B.** `box.terminal()` exists only there.
  Attaching to a live agent needs another route (see phase 3).
- It needs Node 22 or Bun 1.3. The installed CLI runs on Bun and the repo now
  declares Node 26, so this is only a check that the installer's Bun is 1.3 or
  later.
- Luxor volumes are mounted by id; creating one is not in the SDK.
- Luxor has no idle timeout; a box pauses on a fixed timer (2 h cap), as luxcode
  found.
- The adapter is still exported as `/tenki` and reads `TENKI_*`. The rename to
  `/luxor` is our open PR opencoredev/sandbox-sdk#63.
- Nebius ConTree is not one of its providers.

## Design

### The agent

An **agent** is a name plus a harness, an inference provider and model, a
sandbox provider and a size. It is stored in `~/.tokenrelay/agents/<name>.json`
(no secrets in the file). Its sandbox is found with
`createSandbox(provider, { key: "tokenrelay:<name>" })`.

### Commands

```
relay agent                     pick an agent or create one, then follow it
relay agent new [harness]       harness, model, sandbox provider, size, name
relay agent <name> [up]         create or wake the box, start the agent, follow
relay agent <name> run -- "<task>"   send one task, stream the result
relay agent <name> attach       interactive terminal (phase 3)
relay agent <name> pull         bring the box's changes back as a branch or patch
relay agent <name> status | pause | rm
relay agent ls
```

`reclaude --sandbox -p "<task>"` keeps working and becomes shorthand for a
throwaway agent, so nothing existing breaks.

### Inside the box

Same bootstrap as today (`buildHarnessBootstrap`: install Node, `tokenrelay`,
the harness CLI, all guarded by `command -v`), with two changes: the agent
runs in **tmux**, started through `box.start(..., { name })`, and the box is
not closed when the command returns. Keys go in through `secrets`, never argv.

### Getting code in and out

- In: `box.git.clone` when the branch is pushed and the tree is clean;
  otherwise `box.files.upload` of the working tree, honouring `.gitignore`.
  This removes today's "uncommitted changes are not included" limit.
- Out: the agent commits on a branch `relay/<agent>`; `pull` fetches it. Where
  there is no remote, `files.changes()` since the upload mark becomes a patch
  applied locally.

## Phases

1. **Move the sandbox layer onto Sandbox SDK.** Replace
   `packages/cli/src/lib/sandbox/tenki.ts` with one backend over the SDK's
   `Sandbox`. `relay sandbox run` and headless `--sandbox` behave as before but
   stream output live. `--provider` accepts `luxor` (with `tenki` kept as an
   alias), `e2b`, `daytona` and `docker`; ConTree stays on its existing client.
   Done when the current sandbox tests pass against the new backend and a live
   Luxor run streams.
2. **Named, persistent agents.** The agent record, `relay agent new | up | run |
status | pause | rm | ls`, create-or-wake through `key`, tmux inside the
   box, upload of the working tree. Following an agent means tailing its
   process log and sending input with `tmux send-keys`, which works on every
   provider. Done when a task survives closing the laptop and `relay agent
<name>` picks it back up.
3. **Interactive attach.** In order of preference: the Luxor CLI's ssh when it
   is installed (what `lux` does); a browser terminal (`ttyd` in the box behind
   `box.preview(port)` with a per-agent token) on any provider;
   `box.terminal()` on E2B.
4. **Bring work back.** `relay agent <name> pull`, and a warning before `rm`
   when the box holds changes that were never pulled.
5. **Fast starts.** Snapshot a warmed box once and create from it
   (`createSandbox({ from })`), replacing `sandbox prebake`. Publish a default
   image the way luxcode publishes its golden image.
6. **Breadth.** OpenCode and Pi in the box, AIsa as the inference provider in
   the box, volumes on Luxor, site and README copy.
7. **Later.** Let agents open their own sandboxes by injecting the
   `sandbox-mcp` server (our PR opencoredev/sandbox-sdk#64), as the PRD's
   milestone 3 planned with `@tenkicloud/mcp`.

## Security

- Inference and Tavily keys travel as `secrets` in the create request and live
  in the box's environment. The agent record on disk holds none.
- Approvals are off only inside the box. Where the provider has
  `network-policy`, default to an allow-list: the inference host, the package
  registries, the git remote.
- A browser-terminal link is a password. It is off by default, carries a
  random token, and `attach --off` removes it.
- Every box gets a maximum lifetime. `relay agent ls` shows boxes that are
  running and costing money, and `reapSandboxes` clears strays.
- Sandbox credentials stay in the environment and are never printed.

## Decisions needed

| Question            | Recommendation                                                                                                              |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Command name        | `relay agent`, with `--sandbox` kept as the one-shot form                                                                   |
| Runtime floor       | Decided 2026-12-09: Node 26 for the repo and CI. The installed CLI runs on Bun; confirm the installer's Bun is 1.3 or later |
| Providers at launch | Luxor (default), E2B, Daytona, local Docker. E2B and Daytona need no extra package; the rest wait for demand                |
| ConTree             | Leave on the current client. Write a Sandbox SDK provider for it only if Nebius opens the beta                              |
| Luxor naming        | Ship on the `/tenki` export and `TENKI_*` now, read `LUXOR_*` first, switch imports when #63 merges                         |

## Risks

- **Bundle size and optional peers.** The CLI ships as one file built with
  `bun build`. Each provider's SDK is an optional peer; only the ones we name
  can be inlined. Measure the bundle before and after phase 1.
- **Sandbox SDK is young** (1.x, and 0.2 to 1.0 broke the API). Pin the
  version and keep our own thin interface in front of it, as `TenkiSession` is
  today, so tests keep using an injected fake (`/memory` or `/testing`).
- **Following an agent by log tail is not a terminal.** Full-screen harness UIs
  will look wrong until phase 3; phase 2 should drive harnesses in their
  headless or print modes.
- **Not yet verified:** the SDK's Luxor adapter against our key, `key` lookup
  after a pause (the adapter marks it best-effort), and whether a paused Luxor
  box keeps its tmux session when resumed through the SDK rather than the CLI.
  Phase 1 starts with a one-hour spike on these three.
