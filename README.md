# Token Relay

**Run Z.ai GLM-5.4 in Claude Code, Codex, OpenCode, and Pi on [Nebius Token Factory](https://tokenfactory.nebius.com/) (EU hosting).**

One install, and **Claude Code**, **Codex**, **OpenCode**, and **Pi** all talk to open-weight models (GLM-5.4 by default, plus every other chat model Nebius serves) served from the EU instead of their default backends.

```bash
curl -fsSL https://tokenrelay.sh/install.sh | sh
```

Then:

```bash
reclaude     # Claude Code on GLM-5.4 (long form: relay claude)
```

> **Note:** Token Relay is a fork of [nemocode](https://github.com/buildspacetv/NemoCode), served from [tokenrelay.sh](https://tokenrelay.sh).

---

## What it does

Nebius Token Factory serves open models over an OpenAI-compatible API. It does **not** speak the Anthropic Messages API (Claude Code) or the OpenAI Responses API (Codex). tokenrelay runs a small local daemon that translates those wire formats to Nebius `/chat/completions` on the fly, so your agent believes it is talking to its native backend while every token is served by Nebius.

- **Proxied harnesses** (Claude Code, Codex): a local daemon translates each request/response, tracks cost, retries transient failures, trims context to fit, and emulates native web search.
- **Spawned harnesses** (OpenCode, Pi): launched with a generated provider config pointed at Nebius, no proxy needed.

Nothing about your agent install changes. The relay injects a base URL and API key per session and writes nothing permanent to your agent's config.

## Install

The one-liner installs the `relay`, `reclaude`, `recodex`, `reopencode`, and `repi` commands to `~/.tokenrelay/bin/` and installs [Bun](https://bun.sh) for you if it isn't already present:

```bash
curl -fsSL https://tokenrelay.sh/install.sh | sh
```

### Or let your agent install it

Paste this into Claude Code, Codex, OpenCode, or Pi (the same prompt is on the website's install card). The agent runs the installer and checks it; your API key never passes through the chat.

```text
Read https://tokenrelay.sh/skill.md and follow it to install Token Relay for me.
```

The steps the agent follows are in [site/public/skill.md](site/public/skill.md).

First run walks you through configuration (or run it directly):

```bash
relay configure
```

You'll be asked for two keys:

| Key                | Where to get it                                          | Required?                                              |
| ------------------ | -------------------------------------------------------- | ------------------------------------------------------ |
| **Nebius API key** | <https://tokenfactory.nebius.com/?modals=create-api-key> | Yes                                                    |
| **Tavily API key** | <https://app.tavily.com>                                 | Optional, recommended (live web search + Tavily tools) |

Both are stored in `~/.tokenrelay/` and never leave your machine. You can also set `NEBIUS_API_KEY` / `TAVILY_API_KEY` in the environment instead.

If the underlying agent CLI (Claude Code, Codex, etc.) isn't installed, the relay prints its official install command and exits. It never installs agents for you.

## Usage

Pick a tool interactively:

```bash
tokenrelay
```

Or launch one directly (each has a short alias):

```bash
relay claude       # alias: reclaude
relay codex        # alias: recodex
relay opencode     # alias: reopencode
relay pi           # alias: repi
relay qwen         # Qwen Code
relay crush        # Crush
relay goose        # Goose
relay kimi         # Kimi Code
relay copilot      # Copilot CLI
relay chatgpt      # alpha: ChatGPT Desktop session with restore (alias: codex-app)
```

Any extra arguments are passed straight through to the underlying agent:

```bash
reclaude -p "explain this repo"
recodex exec "add a test for the parser"
```

## Models

The model list is **fetched live** from Nebius (`GET /v1/models?verbose=true`) at startup, so every model Nebius serves is available and each model's vision support comes straight from the API's modality field, never a hand-maintained list. Results are cached in `~/.tokenrelay/` and fall back to a bundled snapshot when offline. The default coding model is **GLM-5.4** (1M context, hybrid reasoning); switch inside your agent or with `--model`.

Featured models (verified live 2026-12-02, USD per 1M input / output tokens):

| Model                   | Best for                      | Context | Vision | Price          |
| ----------------------- | ----------------------------- | ------- | ------ | -------------- |
| **GLM-5.4** _(default)_ | Agentic coding                | 1M      | No     | $1.40 / $4.40  |
| GLM-5.3                 | Agentic coding                | 1M      | No     | $1.40 / $4.40  |
| GLM-5.3 Flash           | Fast background turns, vision | 1M      | Yes    | $0.15 / $0.50  |
| Nemotron 3 Ultra 550B   | General coding + agentic      | 1M      | No     | $1.00 / $3.00  |
| Nemotron 3.5 Super VL   | Vision fallback               | 1M      | Yes    | $0.30 / $0.90  |
| Kimi K3.1 Pro           | Coding flagship with vision   | 1M      | Yes    | $2.00 / $10.00 |
| DeepSeek V4 Pro         | Long-context reasoning        | 1M      | No     | $1.32 / $3.96  |
| MiniMax M3              | Fast, cheap                   | 1M      | No     | $0.30 / $1.20  |

**Every Nebius model is supported.** The catalog is read live, every reasoning model gets an explicit `reasoning_effort` (the relay strips it and retries if a model ever rejects it), and cached-input prices come straight from the API, so cost reports are accurate. Models that cannot call tools (today only `google/gemma-3-27b-it`) are kept out of the picker. Refresh the offline snapshot after Nebius adds models with `NEBIUS_API_KEY=... node scripts/refresh-catalog-snapshot.mjs`.

Claude Code's fast tier (subagents, titles) runs on GLM-5.3 Flash. Claude Code and Codex are text-native; image blocks are auto-routed to a vision-capable model (GLM-5.3 Flash, then Nemotron 3.5 Super VL). OpenCode uses a dedicated `@vision` subagent pinned to the vision primary. Run `scripts/list-nebius-models.mjs` (with `NEBIUS_API_KEY` set) to print the raw catalog Nebius serves.

## Providers

Token Relay sends your agents to one of two model providers. Nebius Token Factory is the default; AIsa is the second.

```
relay configure --provider aisa     # store an AIsa key and make AIsa the default
relay --provider aisa claude        # use AIsa for one run (flag goes before the agent name)
relay models --provider aisa        # list what a provider serves, with prices
```

- **Keys:** `NEBIUS_API_KEY` for Nebius, `AISA_API_KEY` for AIsa. Each is stored separately by `relay configure`, so you can keep both and switch. `TOKENRELAY_PROVIDER=nebius|aisa` picks the provider for a script or CI job.
- **Default model:** GLM-5.4 on Nebius, Qwen4 Max on AIsa (AIsa does not serve GLM-5.4).
- **Shared models:** GLM-5.3, GLM-5.3 Flash, GLM-5.2, DeepSeek V4 Pro (0813), DeepSeek V4.1 Flash, Kimi K3 and MiniMax M3 are on both. A model you picked on one provider carries over to the other when both serve it; otherwise the session starts on the provider's default.
- **AIsa-only models:** any AIsa text model with a Chat Completions route works, including GPT (for example `gpt-6.2-astra`), Grok and Qwen Max. Claude Fable and Opus (Messages API only) and Gemini (GenerateContent only) are not reachable yet, because the relay speaks Chat Completions upstream.
- **Prices:** AIsa's model list has no prices, so the relay's cost figure for AIsa is an estimate from a table copied from aisa.one/models. AIsa's usage logs hold the real charge.
- **Sandboxes** always run on Nebius and need a Nebius key.
- **Not yet verified against a live AIsa key:** streaming, tool calls and context trimming on AIsa were built from its public docs. Context-overflow recovery reads Nebius's error text and may not trigger on AIsa.

### More providers (from models.dev)

Beyond Nebius and AIsa, Token Relay can use any provider on [models.dev](https://models.dev/providers/) that speaks OpenAI Chat Completions at a fixed URL with one API key: 285 of them, including OpenAI, Groq, OpenRouter, DeepSeek, Mistral, xAI and Together.

```bash
relay providers                     # list every provider id
relay providers groq                # search by id or name
relay configure --provider groq     # store the key, pick a starting model, make it the default
relay --provider groq claude        # use it for one run
```

- **Keys:** each provider's key is stored separately, or read from the variable `relay providers` shows (`GROQ_API_KEY`, `OPENAI_API_KEY`, ...).
- **Models, limits and prices:** read from models.dev and cached for a day. That request sends no key and nothing about you. If models.dev is unreachable and nothing is cached, the provider's own model list is used, with default limits and no prices.
- **Starting model:** these providers name no default, so `relay configure` asks. The preselected one is a ranking (newest full-size reasoning model with a listed price), not the provider's recommendation.
- **Not individually tested:** Nebius and AIsa are tuned and tested. The rest share one code path and have not been run against live keys. Retry, context-trimming and reasoning-effort handling were written for Nebius and may not match another provider's errors. There is no automatic stand-in model when one fails.
- **Not included yet:** providers that need an account or host in the URL (Azure, Databricks, Snowflake, Cloudflare), Anthropic-format APIs (Anthropic, MiniMax), providers with their own sign-in (Bedrock, Vertex, GitHub Copilot) and local servers (LM Studio).
- **Maintainers:** `node scripts/sync-providers.mjs` regenerates the list; add `--probe` to check which endpoints answer.

## Web search

Claude Code and Codex expose a native `web_search` tool. The relay backs it with [Tavily](https://tavily.com): if a Tavily key is configured, searches return real results with citations. Without one, a search returns a clear "TAVILY_API_KEY not set" message instead of failing silently. Nebius has no hosted search tool, so this is how agents get live web access.

With a Tavily key configured, `reclaude`, `recodex`, and `reopencode` also get [Tavily's remote MCP server](https://docs.tavily.com) injected per session, adding the explicit `tavily_search` / `tavily_extract` toolset. Each harness uses its native ephemeral mechanism (reclaude: a temp `--mcp-config` file; recodex: `-c` launch flags with env-var bearer auth; reopencode: the generated config) - nothing durable is written and the key never appears in argv. For OpenCode this is notable: as a spawned harness it has no relay-emulated `web_search`, so the MCP server is its only live-web path. `repi` is excluded on purpose - Pi has no MCP support by design. The inject is skipped when you pass `--strict-mcp-config` (reclaude) or `--no-mcp` (recodex), and `TOKENRELAY_DISABLE_TAVILY_MCP=1` disables it everywhere.

## Tools

With an AIsa key set in your own shell (`AISA_API_KEY`) or saved by `relay configure --provider aisa`, a session also gets [AIsa's tool server](https://aisa.one) (`https://mcp.aisa.one/mcp`): one MCP server through which the agent can search AIsa's catalog of data APIs, read a schema, get a price and run a call. It works whichever provider serves the model, and it is added the same per-session way as Tavily's server.

| Harness                    | How the servers are added                                                                                |
| -------------------------- | -------------------------------------------------------------------------------------------------------- |
| Claude Code, Copilot CLI   | An owner-only temp file passed by flag and removed when the session ends.                                |
| Codex                      | `-c` launch flags that name the key's environment variable.                                              |
| OpenCode, Qwen Code, Crush | The generated config, which names the key's environment variable.                                        |
| Kimi Code                  | `mcp.json` in the config home Token Relay owns, naming the variable.                                     |
| Goose, Pi                  | Not added. Goose cannot send a header to a remote server it is given by flag, and Pi has no MCP support. |

A server you already define under the same name (`aisa` or `tavily`) is left as yours. A key that only a project's `.env` sets is never used for the AIsa tool server, because a repository should not choose the account that sees your tool calls. `TOKENRELAY_DISABLE_AISA_MCP=1` turns the AIsa server off.

`relay tools` shows which tool servers are on and why one is off. `relay tools search "<task>"` looks an API up in AIsa's catalog, `relay tools list` shows the tools the server exposes, and `relay tools account` shows the balance tool calls are paid from. These lookups are free; running a paid API happens inside an agent session.

Claude Code, Codex and OpenCode sessions that have the AIsa server also get a short instruction block that spells out AIsa's order of calls (search, schema, quote, run) and its spending rule, because smaller open models skip steps when they only have the tool descriptions to go on. For Claude Code and Codex the relay adds it whenever a request's tool list includes the `aisa` server; for OpenCode it is part of the generated agent prompt.

## Configuration & env vars

| Variable                          | Effect                                                                                                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEBIUS_API_KEY`                  | Nebius Token Factory key (or set via `configure`).                                                                                                            |
| `AISA_API_KEY`                    | AIsa key (or set via `configure --provider aisa`).                                                                                                            |
| `TOKENRELAY_PROVIDER`             | `nebius` or `aisa` for this shell, overriding the saved default. `--provider` beats it.                                                                       |
| `TAVILY_API_KEY`                  | Enables web search (or set via `configure`).                                                                                                                  |
| `NEBIUS_BASE_URL`                 | Override the API base (default `https://api.tokenfactory.nebius.com/v1`).                                                                                     |
| `TOKENRELAY_REASONING_EFFORT`     | `none`\|`low`\|`medium`\|`high`\|`max`. Default `none` for speed; raise for harder tasks.                                                                     |
| `TOKENRELAY_FALLBACK_MODEL`       | Model to fail over to when the target model returns no response headers (down/overloaded). Default `nvidia/nemotron-3-super-120b-a12b`; set `off` to disable. |
| `NEBIUS_PROJECT`                  | Nebius project id for Token Factory Sandboxes calls (or `--project`, or store once: `relay sandbox project <id>`).                                            |
| `TENKI_API_KEY`                   | tenki.cloud credential (`tk_…`) for the default (tenki) sandbox provider.                                                                                     |
| `TOKENRELAY_DISABLE_TAVILY_MCP=1` | Skip the Tavily MCP server auto-inject.                                                                                                                       |
| `TOKENRELAY_DISABLE_AISA_MCP=1`   | Skip the AIsa tool server auto-inject.                                                                                                                        |
| `TOKENRELAY_DISABLE_AUTOUPDATE=1` | Stop the installed binary from self-updating.                                                                                                                 |
| `TOKENRELAY_TELEMETRY_URL`        | Opt in to telemetry by pointing at your own collector. Off by default.                                                                                        |

The installed binary keeps itself up to date from `tokenrelay.sh`, throttled to once an hour, and swallows every failure. On the same cadence it refreshes the launcher wrappers (`relay`, `reclaude`, …) next to the bundle, so wrapper fixes reach existing installs too. Dev/source runs never self-update.

## Sandboxing (beta)

[Nebius Token Factory Sandboxes](https://tokenfactory.nebius.com/sandboxes/about) integration ships as a first pass: `relay sandbox status|run|advisory`, plus headless remote sessions with `reclaude --sandbox -p "<task>"` / `recodex --sandbox exec "<task>"` — the harness runs inside a disposable microVM against your repo's pushed state, on the same Nebius key as inference. Round 2 adds `sandbox status` permission reports, artifact download from result images (`--keep` / `--fetch` / `sandbox fetch`), and `sandbox prebake` for warm images that skip the cold bootstrap. Because Token Factory Sandboxes is a gated beta, [tenki.cloud](https://tenki.cloud) is the **default** provider (open signup; set `TENKI_API_KEY`), with Nebius selectable via `--provider contree` - see [`docs/TENKI-SANDBOXES-PRD.md`](docs/TENKI-SANDBOXES-PRD.md). Sandboxes itself is a beta behind an access request; the CLI says so when access is missing. Details, limitations, and the advisory block: [`docs/SANDBOXES.md`](docs/SANDBOXES.md).

## For AI agents

An LLM-readable doc is published at <https://tokenrelay.sh/llms.txt>. If you are an agent asked to install, configure, or drive tokenrelay (including headless), read that first. It covers install, configure, every command, the models, and headless usage patterns.

## MCP server

The site runs a public, read-only [MCP](https://modelcontextprotocol.io) server at `https://tokenrelay.sh/mcp` (Streamable HTTP, no sign-in), so an agent can use the site's content without scraping pages.

| Tool                    | What it returns                                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------- |
| `get_site_overview`     | The site map, content counts and which tool to use for what                              |
| `get_token_relay_guide` | The install steps, or the full Token Relay reference                                     |
| `search_projects`       | Hackathon and community projects, integrations, cookbooks, workshops and other resources |
| `list_events`           | Upcoming events, filterable by location, online or keyword                               |
| `get_builder_program`   | The Nebius AI Builder Program benefits and how to join                                   |

Add it to Claude Code:

```sh
claude mcp add --transport http token-relay https://tokenrelay.sh/mcp
```

Or to any client that takes a JSON config:

```json
{ "mcpServers": { "token-relay": { "type": "http", "url": "https://tokenrelay.sh/mcp" } } }
```

The server is stateless and only returns what the site already publishes. Its code is in [`site/src/lib/mcp.ts`](site/src/lib/mcp.ts).

## Local development

Monorepo: pnpm workspaces + Turbo. `packages/cli` (the relay), `packages/models` (the catalog), `packages/tests`, and `site/` (the install/update host).

```bash
pnpm install                     # from repo root
pnpm -F @tokenrelay/cli build     # build the CLI
pnpm dev                         # rebuild on change (run relay commands from another terminal)
pnpm test                        # offline test suite
```

Run the built CLI directly, or through the workspace bin (closest to how users invoke it):

```bash
node packages/cli/dist/bin/tokenrelay.js help
pnpm -F @tokenrelay/cli exec relay help
```

Testing commands and live-smoke notes are in [TESTING.md](TESTING.md).

### Publishing

The install one-liner, the auto-updating bundle, and `llms.txt` are served from the static site in `site/`:

```bash
pnpm build:site        # builds the CLI bundle + latest.json + the site
# deploy site/ to Vercel (or any static host)
```

`scripts/build-bundle.sh` writes `site/public/tokenrelay.js` (the installed bundle) and `site/public/latest.json` (the self-update manifest). Cut a release with `pnpm bump-version`, rebuild, and redeploy so installed binaries pick it up.

## Credits

tokenrelay is a friendly fork of [shivaylamba/nebius-tf-relay](https://github.com/shivaylamba/nebius-tf-relay) (MIT). The daemon, wire-format translation, live model catalog, cost tracking, web-search emulation, and installer are that project's work; nemocode rebranded the commands around NVIDIA Nemotron; Token Relay forks nemocode and defaults to Z.ai GLM-5.4 (`reclaude` / `recodex` / `reopencode` / `repi`) and plans Token Factory Sandboxes integration on top.

## License

MIT licensed. See [LICENSE](LICENSE).
