import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { HeroRobot } from "../components/HeroRobot";
import { BuilderProgram } from "../components/BuilderProgram";
import { ModelsSection } from "../components/ModelsSection";
import { agentInstallPrompt, installCommand, SITE_ORIGIN } from "../install";
import {
  ArrowUpRight,
  nebiusApiKeysUrl,
  SiteFooter,
  SiteNav,
  tavilyKeysUrl,
} from "../components/SiteChrome";

type Agent = {
  name: string;
  command: string;
  pill: string;
  status: "Stable" | "Beta";
  mark: ReactNode;
  blurb: string;
};

// Agents without a card of their own: launched as `relay <id>`, no short alias.
const moreAgents = [
  { id: "qwen", name: "Qwen Code" },
  { id: "crush", name: "Crush" },
  { id: "goose", name: "Goose" },
  { id: "kimi", name: "Kimi Code" },
  { id: "copilot", name: "Copilot CLI" },
];

const agents: Agent[] = [
  {
    name: "Claude Code",
    command: "reclaude",
    pill: "claude",
    status: "Stable",
    mark: <ClaudeMark />,
    blurb:
      "Routes Claude Code through a local Anthropic-to-Nebius translation proxy. Your subscription, login, and config stay untouched.",
  },
  {
    name: "Codex CLI",
    command: "recodex",
    pill: "codex",
    status: "Stable",
    mark: <CodexMark />,
    blurb:
      "Talks to Nebius through a local Responses-to-chat proxy, with headless exec support. Sessions stay resumable across providers.",
  },
  {
    name: "OpenCode",
    command: "reopencode",
    pill: "opencode",
    status: "Stable",
    mark: <OpenCodeMark />,
    blurb:
      "Launches with Nebius wired in as an OpenAI-compatible provider, injected only for that run. Close it and your setup is exactly as it was.",
  },
  {
    name: "Pi Code",
    command: "repi",
    pill: "pi",
    status: "Stable",
    mark: <PiMark />,
    blurb:
      "Starts with a custom Nebius provider and a temporary config directory, while normal local session history keeps persisting.",
  },
];

const steps = [
  {
    title: "Install once",
    body: (
      <>
        Run the one-liner, or paste the install prompt into the agent you already use. Either way
        you get <code>relay</code> plus <code>reclaude</code>, <code>recodex</code>,{" "}
        <code>reopencode</code>, and <code>repi</code> on your PATH (Bun is installed if missing).
      </>
    ),
  },
  {
    title: "Add your keys",
    body: (
      <>
        On first run, <code>relay configure</code> asks for your{" "}
        <a className="link" href={nebiusApiKeysUrl} target="_blank" rel="noopener noreferrer">
          Nebius Token Factory
        </a>{" "}
        key and an optional{" "}
        <a className="link" href={tavilyKeysUrl} target="_blank" rel="noopener noreferrer">
          Tavily
        </a>{" "}
        key for live web search.
      </>
    ),
  },
  {
    title: "Launch an agent",
    body: (
      <>
        Type <code>reclaude</code> or <code>recodex</code> and keep working. The Relay injects
        Nebius settings for that run only. Nothing is written to your real agent config.
      </>
    ),
  },
];

const features = [
  {
    title: "One relay, four harnesses",
    body: "Claude Code, Codex, OpenCode, and Pi Code all run on GLM-5.4, or any other Nebius model, through a single local install.",
  },
  {
    title: "Live web search, built in",
    body: "The proxy emulates native web_search with Tavily and streams real Anthropic citation blocks straight into your agent.",
  },
  {
    title: "Cost tracking per session",
    body: "Every turn is metered against the model's real per-token rates and printed as a running total when you exit.",
  },
  {
    title: "Config-free & self-updating",
    body: "Nothing rewrites your agent config files. The installed binary keeps itself current from the release site.",
  },
];

type HeroAgent = { name: string; mark: ReactNode };

const heroAgents: HeroAgent[] = [
  { name: "Claude", mark: <ClaudeMark /> },
  { name: "Codex", mark: <CodexMark /> },
  { name: "OpenCode", mark: <OpenCodeMark /> },
  { name: "Pi", mark: <PiMark /> },
  { name: "ChatGPT", mark: <img src="/chatgpt-icon.png" alt="" className="rounded-[22%]" /> },
];

function HeroAgentLabel({ agent }: Readonly<{ agent: HeroAgent }>) {
  return (
    <span className="inline-flex items-baseline gap-[0.2em]">
      <span className="flex size-[0.72em] items-center justify-center self-center [&>img]:size-full [&>svg]:size-full">
        {agent.mark}
      </span>
      {agent.name}
    </span>
  );
}

const glmCookbookUrl = "https://dev.nebius.com/cookbook/glm-5-4-token-factory";
const artificialAnalysisUrl = "https://artificialanalysis.ai/models";

// Facts from the Nebius GLM-5.4 cookbook and the live Token Factory catalog
// (2026-12-02). Capability statements and list prices only - no benchmark
// scores until there are sourced ones.
const glmHighlights = [
  {
    icon: "📚",
    label: "1M-token context",
    detail: "A million tokens of hosted context, so whole repos and long agent sessions fit.",
  },
  {
    icon: "🧠",
    label: "Adjustable reasoning",
    detail:
      "Reasoning effort from none to max. The relay keeps it on low, so quick turns stay quick and loops stay cheap.",
  },
  {
    icon: "🛠️",
    label: "Built for agents",
    detail:
      "Function calling, JSON mode, and strict structured outputs, verified on Token Factory.",
  },
  {
    icon: "💶",
    label: "$1.40 / $4.40 per 1M",
    detail: "Input / output list price, with cached input at $0.26. Served from the EU.",
  },
];

export const Route = createFileRoute("/token-relay")({
  head: () => ({
    meta: [
      { title: "Token Relay - GLM-5.4 for Claude Code, Codex, OpenCode & Pi Code" },
      {
        name: "description",
        content:
          "A local relay that runs Claude Code, Codex, OpenCode, and Pi Code on Z.ai GLM-5.4, or any model on Nebius Token Factory - 1M context, short commands, zero edits to your real tool config.",
      },
      { property: "og:title", content: "Token Relay" },
      {
        property: "og:description",
        content:
          "Run your coding agents on GLM-5.4 and every Nebius Token Factory model. One install, nine agents, config-free.",
      },
      { name: "twitter:title", content: "Token Relay" },
    ],
  }),
  component: Home,
});

// The hero headline cycles through these; GLM-5.4 leads and is what the page
// is rendered with before the rotation starts. All are in the Token Factory
// catalog the relay serves.
const heroModels = [
  "GLM-5.4",
  "MiniMax M3.1",
  "Nemotron 3.5",
  "Kimi K3.1",
  "DeepSeek V4.1",
  "Hermes 4",
  "Qwen 3.8",
  "Reflection 1.0",
];

function Home() {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "select">("idle");
  const [installMode, setInstallMode] = useState<"terminal" | "agent">("terminal");
  const [release, setRelease] = useState<{ version?: string; age?: string }>({});
  const [heroAgentIndex, setHeroAgentIndex] = useState(0);
  const [heroModelIndex, setHeroModelIndex] = useState(0);
  const commandRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      setHeroAgentIndex((i) => (i + 1) % heroAgents.length);
    }, 2000);
    return () => window.clearInterval(id);
  }, []);

  // Slower than the agent rotation so the two words rarely change together.
  useEffect(() => {
    const id = window.setInterval(() => {
      setHeroModelIndex((i) => (i + 1) % heroModels.length);
    }, 3200);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    fetch("/latest.json", { cache: "no-store" })
      .then((r) => r.json())
      .then((m: { version?: string; publishedAt?: string }) => {
        setRelease({
          version: m.version ? `v${m.version}` : undefined,
          age: formatReleaseAge(m.publishedAt) ?? undefined,
        });
      })
      .catch(() => {});
  }, []);

  const handleCopy = async (text: string = installCommand) => {
    try {
      await copyText(text);
      setCopyState("copied");
      window.setTimeout(() => setCopyState("idle"), 1500);
    } catch {
      const node = commandRef.current;
      if (node) {
        const range = document.createRange();
        range.selectNode(node);
        window.getSelection()?.removeAllRanges();
        window.getSelection()?.addRange(range);
      }
      setCopyState("select");
      window.setTimeout(() => setCopyState("idle"), 1800);
    }
  };

  const releaseLabel =
    [release.version, release.age].filter(Boolean).join(" · ") || "auto-updating";

  return (
    <div className="theme-dark min-h-screen">
      {/* subtle top glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(60%_100%_at_50%_-10%,rgba(106,92,243,.18)_0%,rgba(7,12,25,0)_70%)]"
      />

      <div className="mx-auto max-w-[1120px] px-6 max-[520px]:px-4">
        {/* NAV */}
        <SiteNav />

        {/* HERO */}
        <section className="relative isolate pt-14 pb-6 text-center max-[520px]:pt-10">
          <a
            href={nebiusApiKeysUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mb-7 inline-flex items-center gap-2 rounded-full border border-line-strong bg-white/[.04] py-1.5 pr-3.5 pl-1.5 text-[13px] font-medium text-muted shadow-[0_1px_2px_rgba(10,10,10,.04)] backdrop-blur transition hover:text-ink"
          >
            <img
              src="/nebius-token-factory.png"
              alt=""
              aria-hidden="true"
              className="size-5 rounded-full"
            />
            Powered by Nebius Token Factory
            <span className="text-faint">·</span>
            <span className="text-ink">GLM-5.4 + every open model</span>
          </a>

          {/* mascot: centered behind the headline on narrow screens, docked on
              the right edge from medium widths (smaller, no overhang so it
              stays inside the viewport), full-size with overhang on wide */}
          <HeroRobot className="pointer-events-none absolute top-12 right-0 left-0 -z-10 mx-auto h-[220px] w-[190px] opacity-55 min-[1000px]:top-[170px] min-[1000px]:left-auto min-[1000px]:mx-0 min-[1000px]:h-[225px] min-[1000px]:w-[180px] min-[1000px]:opacity-100 min-[1200px]:top-[190px] min-[1200px]:right-[-48px] min-[1200px]:h-[300px] min-[1200px]:w-[240px]" />

          <h1 className="mx-auto max-w-[860px] text-balance text-[clamp(36px,6.4vw,60px)] font-semibold leading-[1.04] tracking-[-0.02em] text-ink">
            {/* every name is laid out invisibly in the same cell so the slot
                keeps the widest one's width and the line never reflows */}
            <span className="inline-grid justify-items-end whitespace-nowrap">
              {heroModels.map((name) => (
                <span
                  key={`ghost-${name}`}
                  aria-hidden="true"
                  className="invisible col-start-1 row-start-1"
                >
                  {name}
                </span>
              ))}
              <span
                key={heroModels[heroModelIndex]}
                className="hero-agent-swap relative col-start-1 row-start-1"
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-1 h-[10px] rounded-full bg-lime/40"
                />
                <span className="relative">{heroModels[heroModelIndex]}</span>
              </span>
            </span>{" "}
            for{" "}
            <span className="inline-grid justify-items-start text-left">
              {heroAgents.map((a) => (
                <span
                  key={`ghost-${a.name}`}
                  aria-hidden="true"
                  className="invisible col-start-1 row-start-1"
                >
                  <HeroAgentLabel agent={a} />
                </span>
              ))}
              <span
                key={heroAgents[heroAgentIndex].name}
                className="hero-agent-swap col-start-1 row-start-1"
              >
                <HeroAgentLabel agent={heroAgents[heroAgentIndex]} />
              </span>
            </span>
          </h1>
          <p className="mx-auto mt-6 mb-9 max-w-[600px] text-pretty text-[18.5px] leading-relaxed text-muted">
            A local relay that runs Claude Code, Codex, OpenCode, and Pi Code on Z.ai&apos;s
            GLM-5.4, or any other model on Nebius Token Factory, with a 1M-token context, live
            Tavily web search, short commands, and zero edits to your real tool config.
          </p>

          {/* dark install card: the focal surface */}
          <div className="mx-auto max-w-[680px]">
            <div className="relative overflow-hidden rounded-2xl bg-[linear-gradient(150deg,var(--color-surface)_0%,var(--color-surface-2)_100%)] p-2 shadow-[0_1px_2px_rgba(10,10,10,.1),0_30px_60px_-30px_rgba(10,15,30,.6)] ring-1 ring-white/10">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-16 right-6 size-40 rounded-full bg-lime/18 blur-3xl"
              />
              <div className="flex items-center gap-1.5 px-3 pt-1.5 pb-2">
                <span className="size-2.5 rounded-full bg-white/15" />
                <span className="size-2.5 rounded-full bg-white/15" />
                <span className="size-2.5 rounded-full bg-white/15" />
                <div
                  role="tablist"
                  aria-label="Install method"
                  className="ml-auto flex gap-1 rounded-lg bg-black/25 p-0.5 ring-1 ring-white/[.06]"
                >
                  {(
                    [
                      ["terminal", "Install via Terminal"],
                      ["agent", "Ask your agent"],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      role="tab"
                      aria-selected={installMode === mode}
                      onClick={() => setInstallMode(mode)}
                      className="cursor-pointer rounded-md px-2.5 py-1 font-sans text-[12px] font-medium text-white/50 transition hover:text-white/80 aria-selected:bg-white/10 aria-selected:text-white"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {installMode === "agent" ? (
                <div className="rounded-xl bg-black/25 px-4 py-3.5 text-left ring-1 ring-white/[.06]">
                  <p className="mb-2.5 font-sans text-[12.5px] text-white/55">
                    Paste this into Claude Code, Codex, OpenCode, or Pi. The agent follows{" "}
                    <a
                      className="underline decoration-white/30 underline-offset-2 transition hover:text-white/80"
                      href="/skill.md"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      a short skill
                    </a>{" "}
                    to run the installer and check it; your API key never goes through the chat.
                  </p>
                  <pre className="max-h-[180px] overflow-y-auto font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-white/85">
                    {agentInstallPrompt}
                  </pre>
                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleCopy(agentInstallPrompt)}
                      aria-label="Copy agent install prompt"
                      className="inline-flex min-w-[92px] cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 font-sans text-[13px] font-semibold text-white ring-1 ring-white/15 transition hover:bg-white/15 active:scale-95 data-[copied=true]:bg-lime data-[copied=true]:text-surface data-[copied=true]:ring-lime"
                      data-copied={copyState === "copied"}
                    >
                      {copyState === "copied" ? (
                        <>
                          <CheckMark /> Copied
                        </>
                      ) : (
                        <>
                          <CopyMark /> Copy prompt
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3 rounded-xl bg-black/25 px-4 py-3.5 text-left ring-1 ring-white/[.06] max-[560px]:flex-col max-[560px]:items-stretch">
                  <span className="select-none font-mono text-[15px] text-lime">$</span>
                  <code
                    ref={commandRef}
                    className="min-w-0 flex-1 overflow-x-auto font-mono text-[13.5px] leading-snug whitespace-nowrap text-white/90 max-[560px]:text-[12.5px]"
                  >
                    {installCommand}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy()}
                    aria-label="Copy install command"
                    className="inline-flex min-w-[92px] cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 font-sans text-[13px] font-semibold text-white ring-1 ring-white/15 transition hover:bg-white/15 active:scale-95 data-[copied=true]:bg-lime data-[copied=true]:text-surface data-[copied=true]:ring-lime"
                    data-copied={copyState === "copied"}
                  >
                    {copyState === "copied" ? (
                      <>
                        <CheckMark /> Copied
                      </>
                    ) : copyState === "select" ? (
                      "Press ⌘C"
                    ) : (
                      <>
                        <CopyMark /> Copy
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
            <p className="mt-3 text-[13px] text-faint">
              macOS &amp; Linux · installs Bun if needed · stays up to date ({releaseLabel})
            </p>
          </div>

          {/* agent command pills */}
          <div className="mx-auto mt-9 flex max-w-[640px] flex-wrap items-center justify-center gap-2.5">
            {agents.map((a) => (
              <div
                key={a.command}
                className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-white/[.04] py-1.5 pr-3.5 pl-2 text-[13.5px] shadow-[0_1px_2px_rgba(10,10,10,.03)]"
              >
                <span className="flex size-6 items-center justify-center text-ink">{a.mark}</span>
                <span
                  key={heroAgentIndex % 2 === 0 ? a.pill : a.command}
                  className="hero-agent-swap inline-block font-mono font-medium text-ink"
                >
                  {/* the two spellings of the same launcher: `relay claude` and its alias */}
                  {heroAgentIndex % 2 === 0 ? `relay ${a.pill}` : a.command}
                </span>
              </div>
            ))}
          </div>

          {/* trust row */}
          <div className="mx-auto mt-6 flex max-w-[640px] flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-[12.5px] text-faint">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true">🔒</span>SOC 2-compliant data centers
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true">🚫</span>Zero data retention supported
            </span>
          </div>
        </section>

        {/* GLM-5.4 */}
        <section className="mt-20" id="glm">
          <SectionEyebrow>The default model</SectionEyebrow>
          <h2 className="mt-3 max-w-[620px] text-[26px] font-semibold tracking-tight text-ink">
            What is GLM-5.4?
          </h2>
          <p className="mt-3 max-w-[700px] text-[15px] leading-relaxed text-muted">
            GLM-5.4 is Z.ai&apos;s open-weight flagship: a hybrid reasoning model built for tool use
            and long agentic coding sessions. Token Relay makes it the default for every agent, and
            pairs it with GLM-5.3 Flash for cheap background work and screenshots. Through Nebius
            Token Factory every token is served from SOC 2-compliant EU data centers, with zero data
            retention supported.
          </p>
          <div className="mt-6 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {glmHighlights.map((b) => (
              <div key={b.label} className="rounded-2xl border border-line-strong bg-canvas p-5">
                <div className="flex items-center gap-2 text-[26px] font-semibold leading-none text-lime">
                  <span aria-hidden="true">{b.icon}</span>
                </div>
                <h3 className="mt-2.5 text-[15px] font-semibold text-ink">{b.label}</h3>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{b.detail}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[13px] text-faint">
            More detail in the{" "}
            <a
              className="font-medium underline decoration-faint/40 underline-offset-2 transition hover:text-ink"
              href={glmCookbookUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Nebius GLM-5.4 cookbook
            </a>{" "}
            and on{" "}
            <a
              className="font-medium underline decoration-faint/40 underline-offset-2 transition hover:text-ink"
              href={artificialAnalysisUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Artificial Analysis
            </a>
            .
          </p>
        </section>

        {/* AGENT GRID */}
        <section className="mt-20">
          <SectionEyebrow>Supported harnesses</SectionEyebrow>
          <h2 className="mt-3 mb-7 max-w-[620px] text-[26px] font-semibold tracking-tight text-ink">
            The coding agents you already use, on open models.
          </h2>
          <div className="grid gap-3.5 sm:grid-cols-2">
            {agents.map((a) => (
              <article
                key={a.name}
                className="group flex flex-col rounded-2xl border border-line-strong bg-canvas p-6 transition hover:border-faint hover:shadow-[0_1px_2px_rgba(10,10,10,.04),0_16px_40px_-24px_rgba(10,15,30,.28)]"
              >
                <div className="flex items-center justify-between">
                  <span className="flex size-11 items-center justify-center rounded-xl border border-line-strong bg-code text-ink">
                    {a.mark}
                  </span>
                  <StatusBadge status={a.status} />
                </div>
                <div className="mt-4 flex items-baseline gap-2.5">
                  <h3 className="text-[17px] font-semibold text-ink">{a.name}</h3>
                  <code className="font-mono text-[13px] text-violet">relay {a.pill}</code>
                  <span className="text-[12.5px] text-faint">
                    or <code className="font-mono">{a.command}</code>
                  </span>
                </div>
                <p className="mt-2 text-[14.5px] leading-relaxed text-muted">{a.blurb}</p>
              </article>
            ))}
          </div>
          <div className="mt-3.5 rounded-2xl border border-line-strong bg-canvas p-6">
            <h3 className="text-[15px] font-semibold text-ink">Also runs</h3>
            <p className="mt-1 text-[14.5px] leading-relaxed text-muted">
              Five more agents, each launched with Nebius set for that session and your own settings
              for it left alone.
            </p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {moreAgents.map((a) => (
                <li
                  key={a.id}
                  className="flex items-baseline gap-2 rounded-lg border border-line-strong bg-code px-3 py-1.5"
                >
                  <span className="text-[13.5px] font-medium text-ink">{a.name}</span>
                  <code className="font-mono text-[12.5px] text-violet">relay {a.id}</code>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* START / HOW IT WORKS */}
        <section className="mt-20 grid gap-4 lg:grid-cols-[1.35fr_1fr]">
          <div className="rounded-2xl border border-line-strong bg-canvas p-7 max-[520px]:p-6">
            <SectionEyebrow>Start relaying</SectionEyebrow>
            <h2 className="mt-3 mb-6 text-[24px] font-semibold tracking-tight text-ink">
              Three commands from zero to running.
            </h2>
            <ol className="flex flex-col gap-5">
              {steps.map((step, i) => (
                <li key={step.title} className="flex gap-4">
                  <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-ink text-[13px] font-semibold text-surface tabular-nums">
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="text-[15.5px] font-semibold text-ink">{step.title}</h3>
                    <p className="mt-1 text-[14.5px] leading-relaxed text-muted [&_a.link]:font-medium [&_a.link]:text-violet [&_a.link]:underline [&_a.link]:decoration-violet/30 [&_a.link]:underline-offset-2 hover:[&_a.link]:decoration-violet [&_code]:rounded [&_code]:bg-code [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[13px] [&_code]:text-ink">
                      {step.body}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          {/* dark accent card: echoes the dashboard's dedicated-endpoints panel */}
          <div className="relative overflow-hidden rounded-2xl bg-[linear-gradient(155deg,var(--color-surface)_0%,var(--color-surface-2)_100%)] p-7 ring-1 ring-white/10 max-[520px]:p-6">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-20 -right-10 size-56 rounded-full bg-violet/25 blur-3xl"
            />
            <div className="relative">
              <h3 className="text-[26px] font-semibold leading-tight tracking-tight text-lime">
                One key.
                <br />
                Every agent.
              </h3>
              <p className="mt-4 max-w-[280px] text-[14.5px] leading-relaxed text-white/65">
                One Nebius Token Factory key powers all four agents through a single local proxy, on
                GLM-5.4 or any model Nebius serves. Add an optional Tavily key and every agent gets
                live web search with real citations.
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                {[
                  "GLM-5.4",
                  "GLM-5.3 Flash",
                  "Kimi K3.1 Pro",
                  "Nemotron 3 Ultra",
                  "DeepSeek V4",
                ].map((m) => (
                  <span
                    key={m}
                    className="rounded-full bg-white/[.08] px-3 py-1.5 font-mono text-[12px] text-white/75 ring-1 ring-white/10"
                  >
                    {m}
                  </span>
                ))}
              </div>
              <a
                href={nebiusApiKeysUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-7 inline-flex items-center gap-1.5 rounded-lg bg-lime px-4 py-2.5 text-[13.5px] font-semibold text-surface transition hover:brightness-[1.03] active:scale-[.98]"
              >
                Get a Token Factory key
                <ArrowUpRight />
              </a>
            </div>
          </div>
        </section>

        {/* FEATURES */}
        <section className="mt-20">
          <SectionEyebrow>Why route through the Relay</SectionEyebrow>
          <div className="mt-6 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((f) => (
              <div key={f.title} className="rounded-2xl border border-line-strong bg-canvas p-5">
                <span className="mb-4 block h-1 w-8 rounded-full bg-lime" />
                <h3 className="text-[15px] font-semibold text-ink">{f.title}</h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-muted">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* BUILDER PROGRAM */}
        <BuilderProgram />

        {/* EVERY MODEL */}
        <section className="mt-20" id="models">
          <SectionEyebrow>Every Nebius model</SectionEyebrow>
          <h2 className="mt-3 max-w-[680px] text-[26px] font-semibold tracking-tight text-ink">
            GLM-5.4 by default. Any model on Token Factory with one flag.
          </h2>
          <p className="mt-3 max-w-[700px] text-[15px] leading-relaxed text-muted">
            The relay reads Nebius&apos;s live catalog at startup, so new models work the day they
            ship. Switch with{" "}
            <code className="rounded bg-code px-1.5 py-0.5 font-mono text-[13px] text-ink">
              /model
            </code>{" "}
            inside your agent or{" "}
            <code className="rounded bg-code px-1.5 py-0.5 font-mono text-[13px] text-ink">
              --model
            </code>{" "}
            at launch. These are the models that can drive a coding agent today, at list prices.
          </p>
          <ModelsSection />
        </section>

        {/* CLOSING CTA */}
        <section className="mt-20 mb-6 overflow-hidden rounded-2xl border border-line-strong bg-canvas px-8 py-12 text-center max-[520px]:px-5">
          <h2 className="mx-auto max-w-[560px] text-balance text-[28px] font-semibold tracking-tight text-ink">
            Add GLM-5.4 to your agents in one line.
          </h2>
          <p className="mx-auto mt-3 mb-7 max-w-[480px] text-[15px] leading-relaxed text-muted">
            Free to install, config-free, and reversible. Your subscriptions and logins stay exactly
            where they are.
          </p>
          <button
            type="button"
            onClick={() => handleCopy()}
            className="inline-flex items-center gap-2.5 rounded-xl bg-ink px-5 py-3 font-mono text-[13.5px] text-surface shadow-[0_1px_2px_rgba(10,10,10,.14),0_16px_40px_-20px_rgba(10,15,30,.6)] transition hover:brightness-110 active:scale-[.98]"
          >
            <span className="text-lime-ink">$</span>
            <span className="max-[520px]:hidden">
              curl -fsSL {SITE_ORIGIN.replace("https://", "")}/install.sh | sh
            </span>
            <span className="hidden max-[520px]:inline">curl … | sh</span>
            <span className="ml-1 text-surface/60">{copyState === "copied" ? "✓" : "⧉"}</span>
          </button>
        </section>

        {/* FOOTER */}
        <SiteFooter />
      </div>
    </div>
  );
}

/* ---------- small pieces ---------- */

function SectionEyebrow({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <span className="inline-flex items-center gap-2 text-[12px] font-semibold tracking-[0.08em] text-violet uppercase">
      <span className="size-1.5 rounded-full bg-lime" />
      {children}
    </span>
  );
}

function StatusBadge({ status }: Readonly<{ status: "Stable" | "Beta" }>) {
  const stable = status === "Stable";
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide uppercase"
      style={{
        background: stable ? "rgba(198,241,53,.14)" : "rgba(106,92,243,.16)",
        color: stable ? "var(--color-lime)" : "#a49aff",
      }}
    >
      <span
        className="size-1.5 rounded-full"
        style={{ background: stable ? "#a4c92e" : "#a49aff" }}
      />
      {status === "Stable" ? "100% supported" : "Beta"}
    </span>
  );
}

function OpenCodeMark() {
  return (
    <svg className="h-6 w-[19px]" viewBox="0 0 240 300" fill="none" aria-hidden="true">
      <path d="M180 240H60V120H180V240Z" fill="#0f1626" />
      <path d="M180 60H60V240H180V60ZM240 300H0V0H240V300Z" fill="currentColor" />
    </svg>
  );
}

function ClaudeMark() {
  return (
    <svg className="size-[22px]" viewBox="0 0 1200 1200" aria-hidden="true">
      <path
        fill="#d97757"
        d="M233.96 800.215 468.644 668.537l3.947-11.436-3.947-6.363h-11.436l-39.221-2.416-134.094-3.624-116.296-4.832-112.671-6.04-28.349-6.041L0 592.752l2.738-17.477 23.839-16.027 34.148 2.98 75.463 5.155 113.235 7.812 82.148 4.832 121.691 12.644h19.329l2.738-7.812-6.604-4.832-5.154-4.832-117.182-79.41-126.846-83.919-66.442-48.322-35.92-24.483-18.12-22.953-7.813-50.094 32.617-35.92 43.812 2.98 11.195 2.98 44.376 34.148 94.792 73.369 123.785 91.168 18.121 15.06 7.248-5.154.886-3.624-8.134-13.611-67.329-121.691-71.839-123.785-31.973-51.302-8.456-30.765c-2.98-12.644-5.154-23.275-5.154-36.241L312.322 13.208l20.537-6.604 49.53 6.604 20.859 18.121 30.765 70.389 49.852 110.819 77.316 150.684 22.631 44.698 12.08 41.396 4.511 12.645h7.812v-7.248l6.362-84.886 11.759-104.215 11.436-134.094 3.946-37.772 18.685-45.262L697.53 24l28.993 13.852L750.363 72l-3.302 22.067-14.175 92.134-27.785 144.322-18.121 96.645h10.55l12.081-12.081 48.886-64.912 82.148-102.685 36.241-40.752 42.282-45.02 27.141-21.423h51.302l37.772 56.134-16.913 57.987-52.832 67.007-43.812 56.778-62.819 84.564-39.221 67.651 3.624 5.396 9.342-.886 141.906-30.201 76.671-13.852 91.49-15.705 41.396 19.329 4.51 19.651-16.268 40.188-97.852 24.161-114.765 22.953-170.899 40.429-2.094 1.53 2.416 2.98 76.993 7.248 32.94 1.772h80.617l150.121 11.195 39.221 25.933 23.517 31.732-3.946 24.161-60.403 30.765-81.503-19.329-190.228-45.262-65.235-16.268h-9.02v5.396l54.362 53.154 99.624 89.96 124.752 115.973 6.362 28.671-16.027 22.631-16.912-2.416-109.611-82.47-42.282-37.127-95.758-80.618h-6.363v8.456l22.067 32.295 116.537 175.168 6.04 53.718-8.456 17.476-30.201 10.55-33.181-6.04-68.215-95.758-70.389-107.839-56.779-96.644-6.926 3.946-33.503 360.886-15.705 18.443L565.53 1200l-30.201-22.953-16.027-37.127 16.027-73.369 19.329-95.758 15.705-76.107 14.174-94.55 8.456-31.41-.563-2.095-6.927.886-71.275 97.852-108.402 146.497-85.772 91.812-20.537 8.134-35.597-18.443 3.302-32.939 19.893-29.316 118.711-151.007 71.597-93.583 46.228-54.04-.323-7.812h-2.738L205.289 929.396l-56.135 7.248-24.161-22.63 2.98-37.128 11.436-12.081 94.792-65.234-.322.322Z"
      />
    </svg>
  );
}

function CodexMark() {
  return (
    <svg
      className="size-[24px]"
      viewBox="2 2.7 20 18.7"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <title>Codex</title>
      <path
        d="M9.064 3.344a4.578 4.578 0 012.285-.312c1 .115 1.891.54 2.673 1.275.01.01.024.017.037.021a.09.09 0 00.043 0 4.55 4.55 0 013.046.275l.047.022.116.057a4.581 4.581 0 012.188 2.399c.209.51.313 1.041.315 1.595a4.24 4.24 0 01-.134 1.223.123.123 0 00.03.115c.594.607.988 1.33 1.183 2.17.289 1.425-.007 2.71-.887 3.854l-.136.166a4.548 4.548 0 01-2.201 1.388.123.123 0 00-.081.076c-.191.551-.383 1.023-.74 1.494-.9 1.187-2.222 1.846-3.711 1.838-1.187-.006-2.239-.44-3.157-1.302a.107.107 0 00-.105-.024c-.388.125-.78.143-1.204.138a4.441 4.441 0 01-1.945-.466 4.544 4.544 0 01-1.61-1.335c-.152-.202-.303-.392-.414-.617a5.81 5.81 0 01-.37-.961 4.582 4.582 0 01-.014-2.298.124.124 0 00.006-.056.085.085 0 00-.027-.048 4.467 4.467 0 01-1.034-1.651 3.896 3.896 0 01-.251-1.192 5.189 5.189 0 01.141-1.6c.337-1.112.982-1.985 1.933-2.618.212-.141.413-.251.601-.33.215-.089.43-.164.646-.227a.098.098 0 00.065-.066 4.51 4.51 0 01.829-1.615 4.535 4.535 0 011.837-1.388zm3.482 10.565a.637.637 0 000 1.272h3.636a.637.637 0 100-1.272h-3.636zM8.462 9.23a.637.637 0 00-1.106.631l1.272 2.224-1.266 2.136a.636.636 0 101.095.649l1.454-2.455a.636.636 0 00.005-.64L8.462 9.23z"
        fill="url(#codex-mark-gradient)"
      />
      <defs>
        <linearGradient
          gradientUnits="userSpaceOnUse"
          id="codex-mark-gradient"
          x1="12"
          x2="12"
          y1="3"
          y2="21"
        >
          <stop stopColor="#B1A7FF" />
          <stop offset=".5" stopColor="#7A9DFF" />
          <stop offset="1" stopColor="#3941FF" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function PiMark() {
  return (
    <svg className="size-[22px]" viewBox="0 0 800 800" aria-hidden="true">
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M165.29 165.29H517.36V400H400V517.36H282.65V634.72H165.29ZM282.65 282.65V400H400V282.65Z"
      />
      <path fill="currentColor" d="M517.36 400H634.72V634.72H517.36Z" />
    </svg>
  );
}

function CopyMark() {
  return (
    <svg className="size-[14px]" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="8" y="8" width="11" height="11" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M5 15.5V6.8C5 5.8 5.8 5 6.8 5h8.7"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CheckMark() {
  return (
    <svg className="size-[14px]" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 12.5l4.2 4L19 7.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

async function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {}
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    if (!document.execCommand("copy")) throw new Error("Copy command failed");
  } finally {
    document.body.removeChild(textarea);
  }
}

function formatReleaseAge(publishedAt: string | undefined) {
  if (!publishedAt) return null;
  const timestamp = new Date(publishedAt).getTime();
  if (!Number.isFinite(timestamp)) return null;
  const diffMs = Math.max(0, Date.now() - timestamp);
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  const week = 7 * day;
  if (diffMs < minute) return "just now";
  if (diffMs < hour) return `${Math.floor(diffMs / minute)}m ago`;
  if (diffMs < day) return `${Math.floor(diffMs / hour)}h ago`;
  if (diffMs < week) return `${Math.floor(diffMs / day)}d ago`;
  return `${Math.floor(diffMs / week)}w ago`;
}
