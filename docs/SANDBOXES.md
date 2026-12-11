# Token Factory Sandboxes (beta)

tokenrelay can run commands — and whole harness sessions — inside
[Nebius Token Factory Sandboxes](https://tokenfactory.nebius.com/sandboxes/about):
disposable microVMs with network access, driven by the same `NEBIUS_API_KEY`
you already use for inference. The product is in beta behind an access
request; every relay sandbox command maps a 401/403 to a message pointing
at the request form.

## Providers

Two sandbox backends share this surface (see `docs/TENKI-SANDBOXES-PRD.md`):

- **contree** - Nebius Token Factory Sandboxes: same `NEBIUS_API_KEY` as
  inference, but a gated beta (access request + per-key permission grants).
- **tenki** (alias **luxor**) - [Luxor](https://luxor.ai), formerly
  tenki.cloud: open signup; set `LUXOR_API_KEY` (an `lx_…` key;
  `TENKI_API_KEY` and `tk_…` keys still work). Built on
  `@tenkicloud/sandbox` 1.x. Output streams live. `--fetch` reads files
  from the live session; post-hoc fetch/prebake land with snapshots (PRD milestone 2).

- **e2b**, **daytona**, **docker** - through
  [Sandbox SDK](https://sandbox-sdk.app) (`@opencoredev/sandbox-sdk`), one
  backend for all three. Set `E2B_API_KEY` or `DAYTONA_API_KEY`; `docker`
  uses the local Docker daemon (the active `docker context`) and needs no
  account. Output streams live, `--fetch` reads from the live sandbox, and
  the sandbox is deleted when the run ends. No post-hoc `fetch` or `prebake`
  yet. Tenki keeps its own direct backend; it does not go through Sandbox SDK.

Select with `--provider <tenki|contree|e2b|daytona|docker>` or `TOKENRELAY_SANDBOX_PROVIDER`.
The default is tenki (open signup, CI-verified live); select Nebius with
`--provider contree`. Credentials in the env never switch providers on
their own. Harness keys reach tenki sessions via the create request body
over TLS - never argv, never disk.

## Interactive sessions (Luxor)

`reclaude --sandbox luxor` (or `recodex --sandbox luxor`) with no task opens
an interactive session instead of a headless run:

1. A Luxor sandbox named after the harness and repository
   (`relay-claude-<repo>`) is created, or found again if it already exists,
   and resumed if Luxor paused it.
2. Tooling is installed once, the repository is cloned once into
   `/home/tenki/work`, and the harness is started in a tmux session.
3. Your terminal is attached to that tmux session over `luxor sandbox ssh`.

Detach with Ctrl-b d: the agent keeps running. Run the same command again to
re-attach. This needs the [Luxor CLI](https://luxor.ai/docs/sandbox/cli) on
your PATH, because a real terminal is the point; headless runs do not.

```sh
relay sandbox ls              # the sandboxes kept by interactive sessions
relay sandbox pause <name>    # pause one now (the next attach resumes it)
relay sandbox rm <name>       # terminate it; anything not pushed is gone
```

A kept sandbox costs money while it runs. Luxor pauses it two hours after it
was created or last resumed; a paused sandbox keeps its memory and disk, so
the agent is exactly where it was. `ls`, `pause` and `rm` only ever touch
sandboxes carrying the `tokenrelay` tag.

Limits: Luxor only; the agent inside runs on Nebius whatever provider you use
locally; the code arrives by `git clone`, so uncommitted local changes are not
in the sandbox, and a branch that is not on `origin` falls back to the
repository's default branch.

Credentials: `LUXOR_API_KEY` / `LUXOR_AUTH_TOKEN` if set, otherwise the login
saved by `luxor login`. This applies to every Luxor command, not only the
interactive one.

## Project header

Some Nebius accounts require a project on every Sandboxes call (the API
answers `400 Missing "Project" header` otherwise). Pass it per command with
`--project <id>`, per shell via `NEBIUS_PROJECT=<id>`, or store it once with
`relay sandbox project <id>` (kept in `~/.tokenrelay/config.json`). The id
is shown in the Token Factory console - there is no discovery API: `/v1/projects`
404s on both the Token Factory and Sandboxes APIs (probed 2026-08-02), and
`whoami` rejects a missing Project header before even checking auth. Live-observed permission model: a key can hold the
`spawn` permission without `list`, so `relay sandbox status` reports a
list-permission 403 as qualified success and the definitive check is
`relay sandbox run -- echo ok`. A `403 Insufficient permissions: spawn`
means the key needs Sandboxes permissions granted for that project in the
console - it is not a beta-access problem.

## Commands

```sh
relay sandbox status          # your key's exact Sandboxes permissions (via /whoami)
relay sandbox run echo hello  # one shell command in a disposable sandbox
relay sandbox run --image tag:ubuntu:latest --timeout 300 -- apt-get moo
relay sandbox run --keep -- make build       # snapshot the filesystem on success
relay sandbox run --fetch /work/report.md -- "make report"  # download artifacts after
relay sandbox fetch <image-uuid> /work/out.txt --out out.txt
relay sandbox prebake         # bake tooling into tag:tokenrelay:prebaked
relay sandbox advisory        # print the agent-instructions advisory block
relay sandbox advisory --write  # append it to ~/.claude/CLAUDE.md + ~/.codex/AGENTS.md
```

## Artifacts (result images)

Every **non-disposable** run snapshots its full filesystem into an immutable
result image on success. `--keep` turns that on; `--fetch <path>` (implying
`--keep`) downloads files from the snapshot right after the run, and
`relay sandbox fetch <image-uuid> <path>` pulls files from any past
result image. `reclaude --sandbox --keep …` prints the result image UUID so a
remote session's outputs (the repo lives at `/work`) can be retrieved without
asking the agent to push. Untagged images are retained for 180 days.

## Prebaked images

`relay sandbox prebake` runs the tooling install (tokenrelay + Claude Code

- Codex CLIs) once in a non-disposable sandbox and tags the result image
  (default `tokenrelay:prebaked`). Because every bootstrap install is
  `command -v`-guarded, later runs with `--image tag:tokenrelay:prebaked` skip
  the ~1-minute cold bootstrap entirely:

```sh
relay sandbox prebake
reclaude --sandbox --image tag:tokenrelay:prebaked -p "fix the failing test"
```

Re-run `prebake` whenever you want the baked tooling refreshed (the tag moves
to the new image).

## Remote harness sessions

```sh
reclaude --sandbox -p "fix the failing test and commit"
recodex --sandbox exec "add input validation to the signup form"
```

What happens: the wrapper spawns a disposable, networked instance, bootstraps
it (installs tokenrelay via the public one-liner plus the agent CLI), clones
your repository's **pushed** state (`origin` + current branch), and runs the
harness headlessly with your passthrough args. Output streams back as the
operation progresses; the sandbox is disposable and vanishes afterwards.

Honest limitations of this first pass:

- **Headless only.** The beta API surface we build on (instance spawn +
  operation polling) does not carry an interactive TTY, so pass a task
  (`-p` / `exec ...`), not an interactive session.
- **Pushed state only.** The sandbox clones `origin`; local uncommitted
  changes do not travel. The CLI says so at launch. Private repositories work
  only if the clone URL embeds credentials the sandbox can use.
- **Results live in the transcript by default.** Run with `--keep` to
  snapshot the sandbox filesystem into a result image and pull files out via
  `relay sandbox fetch` (see Artifacts above); or ask the agent to push.
- **Cold bootstrap on the stock image.** Each `tag:ubuntu:latest` run
  installs tooling from scratch (~a minute); `relay sandbox prebake`
  eliminates this (see Prebaked images above).
- **No true TTY, by API design.** The API has no PTY/attach/resize surface -
  all I/O is HTTP (stdin POSTs + an SSE event stream); even Nebius's own
  `contree shell` is a client-side line-mode REPL. Full-screen TUIs will not
  run remotely; headless tasks are the supported shape.

## Advisory block

`relay sandbox advisory --write` appends a marked, idempotent block to
`~/.claude/CLAUDE.md` and `~/.codex/AGENTS.md` steering agents to prefer
sandboxes for risky commands. Steering only — the `--sandbox` wrapper is the
enforcement boundary.

## API notes

Client: `packages/cli/src/lib/sandbox/contree.ts` against
`https://api.tokenfactory.nebius.com/sandboxes` (`POST /v1/instances`,
`GET /v1/operations/{id}`; Bearer auth). Beta limits per the docs: 50
simultaneous operations, checkpoint images retained 180 days. The operation
payload shape is normalized defensively (`normalizeOperation`) because the
beta surface is still settling.
