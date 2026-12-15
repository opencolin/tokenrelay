import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { CommunitySections } from "./CommunitySections";
import { FeatureSections, featureLinks } from "./FeatureSections";
import { HeroRobot } from "./HeroRobot";
import { RelayFlow } from "./RelayFlow";
import { listProviders, primaryProviders } from "@tokenrelay/models";
import { AISA_HOST, NEBIUS_HOST, TRUSTED_HOST, type Edition } from "../lib/edition";
import { agentInstallPrompt, installCommand, SITE_ORIGIN } from "../install";
import {
  aisaUrl,
  trustedRouterUrl,
  ArrowUpRight,
  docsUrl,
  nebiusApiKeysUrl,
  SiteFooter,
  SiteNav,
  tavilyKeysUrl,
} from "./SiteChrome";
import { MoreAgentMark, type MoreAgentId } from "./MoreAgentMarks";
import { ClaudeMark, CodexMark, CursorMark, OpenCodeMark, PiMark } from "./AgentMarks";

type Agent = {
  name: string;
  command: string;
  pill: string;
  status: "Stable" | "Beta";
  mark: ReactNode;
  blurb: string;
};

// Agents without a card of their own: launched as `relay <id>`, no short alias.
const moreAgents: { id: MoreAgentId; name: string }[] = [
  { id: "qwen", name: "Qwen Code" },
  { id: "crush", name: "Crush" },
  { id: "goose", name: "Goose" },
  { id: "kimi", name: "Kimi Code" },
  { id: "copilot", name: "Copilot CLI" },
];

const agentsFor = (upstream: string): Agent[] => [
  {
    name: "Claude Code",
    command: "reclaude",
    pill: "claude",
    status: "Stable",
    mark: <ClaudeMark />,
    blurb: `Routes Claude Code through a local proxy that translates its Anthropic requests for ${upstream}. Your subscription, login, and config stay untouched.`,
  },
  {
    name: "Codex CLI",
    command: "recodex",
    pill: "codex",
    status: "Stable",
    mark: <CodexMark />,
    blurb: `Talks to ${upstream} through a local Responses-to-chat proxy, with headless exec support. Sessions stay resumable across providers.`,
  },
  {
    name: "OpenCode",
    command: "reopencode",
    pill: "opencode",
    status: "Stable",
    mark: <OpenCodeMark />,
    blurb: `Launches with ${upstream} wired in as an OpenAI-compatible provider, injected only for that run. Close it and your setup is exactly as it was.`,
  },
  {
    name: "Pi Code",
    command: "repi",
    pill: "pi",
    status: "Stable",
    mark: <PiMark />,
    blurb: `Starts with ${upstream} as a custom provider and a temporary config directory, while normal local session history keeps persisting.`,
  },
];

const tavilyLink = (
  <a className="link" href={tavilyKeysUrl} target="_blank" rel="noopener noreferrer">
    Tavily
  </a>
);

const installStep = {
  title: "Install once",
  body: (
    <>
      Run the one-liner, or paste the install prompt into the agent you already use. Either way you
      get <code>relay</code> plus <code>reclaude</code>, <code>recodex</code>,{" "}
      <code>reopencode</code>, and <code>repi</code> on your PATH (Bun is installed if missing).
    </>
  ),
};

const launchStep = (settings: string) => ({
  title: "Launch an agent",
  body: (
    <>
      Type <code>reclaude</code> or <code>recodex</code> and keep working. The Relay injects{" "}
      {settings} for that run only. Nothing is written to your real agent config.
    </>
  ),
});

const providersFeature = {
  title: "Hundreds of providers",
  body: "Nebius, AIsa, TrustedRouter, OpenAI, Groq, OpenRouter and the rest of models.dev. Keep a key for each and switch with one flag.",
  href: "#providers",
};

const sandboxFeature = {
  title: "Cloud sandboxes",
  body: "Add --sandbox and the agent works in a disposable cloud machine on your pushed branch, not on your laptop.",
  href: "#sandboxes",
};

const sharedFeatures = [
  {
    title: "Live web search, built in",
    href: "#tools",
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

// Everything on the page that depends on the edition (see lib/edition.ts):
// "any" names no provider as the one to use, "nebius" and "aisa" are about
// that provider only.
type EditionCopy = {
  title: string;
  description: string;
  ogDescription: string;
  canonical?: string;
  /** How agent blurbs name what the relay talks to. */
  upstream: string;
  badge: { href: string; logo?: string; lead: string; detail: string };
  heroModels: string[];
  heroBody: string;
  flowBody: string;
  agentsHeading: string;
  alsoRuns: string;
  steps: { title: string; body: ReactNode }[];
  keyCard: { body: ReactNode; chips: string[]; cta: string; href: string };
  firstFeature: { title: string; body: string };
  models: {
    eyebrow: string;
    heading: string;
    catalog: string;
    note?: string;
  };
  closing: string;
};

// Providers beyond the primary three: the OpenAI-compatible ones from models.dev.
const MORE_PROVIDERS = listProviders().length - primaryProviders().length;

const COPY: Readonly<Record<Edition, EditionCopy>> = {
  any: {
    title: "Token Relay - any model for Claude Code, Codex, OpenCode & Pi Code",
    description:
      "A local relay that runs Claude Code, Codex, OpenCode, and Pi Code on the model you choose, from the provider you choose - hundreds of providers, cloud sandboxes, live web search, zero edits to your real tool config.",
    ogDescription:
      "Run your coding agents on the model and provider you choose, with cloud sandboxes and live web search. One install, nine agents, config-free.",
    upstream: "your provider",
    badge: {
      href: `${docsUrl}#providers`,
      lead: "Open source",
      detail: `Bring a key from Nebius, AIsa, TrustedRouter or ${MORE_PROVIDERS} more providers`,
    },
    heroModels: [
      "GLM-5.4",
      "GPT-6.2 Astra",
      "Kimi K3.1",
      "DeepSeek V4.1",
      "MiniMax M3.1",
      "Nemotron 3.5",
      "Qwen 3.8",
      "Hermes 4",
    ],
    heroBody:
      "A local relay that runs Claude Code, Codex, OpenCode, and Pi Code on the model you choose, from the provider you choose, with live Tavily web search, short commands, and zero edits to your real tool config.",
    flowBody:
      "Pick a model and the agent you already use. Token Relay sits between them for one run at a time, so your agent's own config stays untouched.",
    agentsHeading: "The coding agents you already use, on the models you choose.",
    alsoRuns:
      "Five more agents, each launched with your provider set for that session and your own settings for it left alone.",
    steps: [
      installStep,
      {
        title: "Add your keys",
        body: (
          <>
            On first run, <code>relay configure</code> asks for a key from your model provider:{" "}
            <a className="link" href={nebiusApiKeysUrl} target="_blank" rel="noopener noreferrer">
              Nebius Token Factory
            </a>
            , or{" "}
            <a className="link" href={aisaUrl} target="_blank" rel="noopener noreferrer">
              AIsa
            </a>{" "}
            with <code>--provider aisa</code>,{" "}
            <a className="link" href={trustedRouterUrl} target="_blank" rel="noopener noreferrer">
              TrustedRouter
            </a>{" "}
            with <code>--provider trustedrouter</code>, or any of {MORE_PROVIDERS} more (OpenAI,
            Groq, OpenRouter, DeepSeek and others) with <code>--provider &lt;id&gt;</code>. An
            optional {tavilyLink} key adds live web search.
          </>
        ),
      },
      launchStep("your provider's settings"),
    ],
    keyCard: {
      body: (
        <>
          One provider key powers every agent through a single local proxy. Use Nebius Token
          Factory, AIsa, TrustedRouter or any of {MORE_PROVIDERS} more OpenAI-compatible providers,
          and switch with{" "}
          <code className="font-mono text-white/80">relay configure --provider</code>. Add an
          optional Tavily key and every agent gets live web search with real citations.
        </>
      ),
      chips: ["GLM-5.4", "GPT-6.2 Astra", "Kimi K3.1 Pro", "DeepSeek V4", "Nemotron 3 Ultra"],
      cta: "See the providers",
      href: `${docsUrl}#providers`,
    },
    firstFeature: {
      title: "One relay, four harnesses",
      body: "Claude Code, Codex, OpenCode, and Pi Code all run on the model you pick, from any provider, through a single local install.",
    },
    models: {
      eyebrow: "Every model",
      heading: "Any model your provider serves, with one flag.",
      catalog: "your provider's",
      note: "Add --provider <id> to list another provider's models.",
    },
    closing: "Put any model behind your agents in one line.",
  },
  nebius: {
    title: "Token Relay - GLM-5.4 for Claude Code, Codex, OpenCode & Pi Code",
    description:
      "A local relay that runs Claude Code, Codex, OpenCode, and Pi Code on Z.ai GLM-5.4, or any model on Nebius Token Factory - 1M context, short commands, zero edits to your real tool config.",
    ogDescription:
      "Run your coding agents on GLM-5.4 and every Nebius Token Factory model. One install, nine agents, config-free.",
    canonical: `https://${NEBIUS_HOST}/token-relay`,
    upstream: "Nebius",
    badge: {
      href: nebiusApiKeysUrl,
      logo: "/nebius-token-factory.png",
      lead: "Powered by Nebius Token Factory",
      detail: "GLM-5.4 + every open model",
    },
    // GLM-5.4 leads and is what the page is rendered with before the rotation
    // starts. All are in the Token Factory catalog the relay serves.
    heroModels: [
      "GLM-5.4",
      "MiniMax M3.1",
      "Nemotron 3.5",
      "Kimi K3.1",
      "DeepSeek V4.1",
      "Hermes 4",
      "Qwen 3.8",
      "Reflection 1.0",
    ],
    heroBody:
      "A local relay that runs Claude Code, Codex, OpenCode, and Pi Code on Z.ai's GLM-5.4, or any other model on Nebius Token Factory, with a 1M-token context, live Tavily web search, short commands, and zero edits to your real tool config.",
    flowBody:
      "Pick a model on Nebius Token Factory and the agent you already use. Token Relay sits between them for one run at a time, so your agent's own config stays untouched.",
    agentsHeading: "The coding agents you already use, on open models.",
    alsoRuns:
      "Five more agents, each launched with Nebius set for that session and your own settings for it left alone.",
    steps: [
      installStep,
      {
        title: "Add your keys",
        body: (
          <>
            On first run, <code>relay configure</code> asks for your{" "}
            <a className="link" href={nebiusApiKeysUrl} target="_blank" rel="noopener noreferrer">
              Nebius Token Factory
            </a>{" "}
            key and an optional {tavilyLink} key for live web search.
          </>
        ),
      },
      launchStep("Nebius settings"),
    ],
    keyCard: {
      body: (
        <>
          One Nebius Token Factory key powers every agent through a single local proxy, on GLM-5.4
          or any model Nebius serves. Add an optional Tavily key and every agent gets live web
          search with real citations.
        </>
      ),
      chips: ["GLM-5.4", "GLM-5.3 Flash", "Kimi K3.1 Pro", "Nemotron 3 Ultra", "DeepSeek V4"],
      cta: "Get a Token Factory key",
      href: nebiusApiKeysUrl,
    },
    firstFeature: {
      title: "One relay, four harnesses",
      body: "Claude Code, Codex, OpenCode, and Pi Code all run on GLM-5.4, or any other Nebius model, through a single local install.",
    },
    models: {
      eyebrow: "Every Nebius model",
      heading: "GLM-5.4 by default. Any model on Token Factory with one flag.",
      catalog: "Nebius's",
    },
    closing: "Add GLM-5.4 to your agents in one line.",
  },
  aisa: {
    title: "Token Relay for AIsa - Claude Code, Codex, OpenCode & Pi Code on AIsa models",
    description:
      "A local relay that runs Claude Code, Codex, OpenCode, and Pi Code on the models AIsa serves, with one AIsa key - short commands, live web search, zero edits to your real tool config.",
    ogDescription:
      "Run your coding agents on AIsa models with one AIsa key. One install, nine agents, config-free.",
    canonical: `https://${AISA_HOST}/`,
    upstream: "AIsa",
    badge: {
      href: aisaUrl,
      lead: "Powered by AIsa",
      detail: "GPT, GLM, DeepSeek, Kimi and more on one key",
    },
    // All are chat models in the AIsa catalog the relay serves.
    heroModels: [
      "Qwen4 Max",
      "GLM 5.3",
      "GPT-6.2 Astra",
      "DeepSeek V4 Pro",
      "Kimi K3",
      "MiniMax M3",
      "Grok 4.7",
    ],
    heroBody:
      "A local relay that runs Claude Code, Codex, OpenCode, and Pi Code on the models AIsa serves, with one AIsa key, live Tavily web search, short commands, and zero edits to your real tool config.",
    flowBody:
      "Pick a model on AIsa and the agent you already use. Token Relay sits between them for one run at a time, so your agent's own config stays untouched.",
    agentsHeading: "The coding agents you already use, on AIsa models.",
    alsoRuns:
      "Five more agents, each launched with AIsa set for that session and your own settings for it left alone.",
    steps: [
      installStep,
      {
        title: "Add your keys",
        body: (
          <>
            Run <code>relay configure --provider aisa</code>. It asks for your{" "}
            <a className="link" href={aisaUrl} target="_blank" rel="noopener noreferrer">
              AIsa
            </a>{" "}
            key and an optional {tavilyLink} key for live web search, and makes AIsa your default
            provider.
          </>
        ),
      },
      launchStep("AIsa settings"),
    ],
    keyCard: {
      body: (
        <>
          One AIsa key powers every agent through a single local proxy, on Qwen4 Max or any chat
          model AIsa serves. Set it up with{" "}
          <code className="font-mono text-white/80">relay configure --provider aisa</code>. Add an
          optional Tavily key and every agent gets live web search with real citations.
        </>
      ),
      chips: ["Qwen4 Max", "GLM 5.3", "GPT-6.2 Astra", "DeepSeek V4 Pro", "Kimi K3"],
      cta: "Get an AIsa key",
      href: aisaUrl,
    },
    firstFeature: {
      title: "One relay, four harnesses",
      body: "Claude Code, Codex, OpenCode, and Pi Code all run on Qwen4 Max, or any other chat model AIsa serves, through a single local install.",
    },
    models: {
      eyebrow: "Every AIsa chat model",
      heading: "Qwen4 Max by default. Any chat model on AIsa with one flag.",
      catalog: "AIsa's",
      note: "The relay reaches AIsa models that speak the Chat Completions API.",
    },
    closing: "Add AIsa models to your agents in one line.",
  },
  trusted: {
    title:
      "Token Relay for TrustedRouter - Claude Code, Codex, OpenCode & Pi Code on TrustedRouter models",
    description:
      "A local relay that runs Claude Code, Codex, OpenCode, and Pi Code on the models TrustedRouter routes to, with one TrustedRouter key - short commands, live web search, zero edits to your real tool config.",
    ogDescription:
      "Run your coding agents through TrustedRouter with one key. One install, nine agents, config-free.",
    canonical: `https://${TRUSTED_HOST}/`,
    upstream: "TrustedRouter",
    badge: {
      href: trustedRouterUrl,
      lead: "Powered by TrustedRouter",
      detail: "Claude, GPT, Gemini, GLM, Kimi and more on one key",
    },
    // All are tool-calling models in TrustedRouter's public model list.
    heroModels: [
      "Claude Fable 5.2",
      "GPT-6.2 Astra",
      "Gemini 4 Neon",
      "GLM 5.4",
      "Kimi K3.1 Pro",
      "DeepSeek V4 Pro",
      "Qwen4 Max",
    ],
    heroBody:
      "A local relay that runs Claude Code, Codex, OpenCode, and Pi Code on the models TrustedRouter routes to, with one TrustedRouter key, live Tavily web search, short commands, and zero edits to your real tool config.",
    flowBody:
      "Pick a model on TrustedRouter and the agent you already use. Token Relay sits between them for one run at a time, so your agent's own config stays untouched.",
    agentsHeading: "The coding agents you already use, on TrustedRouter models.",
    alsoRuns:
      "Five more agents, each launched with TrustedRouter set for that session and your own settings for it left alone.",
    steps: [
      installStep,
      {
        title: "Add your keys",
        body: (
          <>
            Run <code>relay configure --provider trustedrouter</code>. It asks for your{" "}
            <a className="link" href={trustedRouterUrl} target="_blank" rel="noopener noreferrer">
              TrustedRouter
            </a>{" "}
            key, which model to start on, and an optional {tavilyLink} key for live web search, and
            makes TrustedRouter your default provider.
          </>
        ),
      },
      launchStep("TrustedRouter settings"),
    ],
    keyCard: {
      body: (
        <>
          One TrustedRouter key powers every agent through a single local proxy, on{" "}
          <code className="font-mono text-white/80">trustedrouter/auto</code> or any tool-calling
          model it lists. For code you want kept off provider logs, start on{" "}
          <code className="font-mono text-white/80">trustedrouter/zdr</code>, its
          zero-data-retention route. Set it up with{" "}
          <code className="font-mono text-white/80">relay configure --provider trustedrouter</code>.
        </>
      ),
      chips: ["Auto", "ZDR", "Claude Fable 5.2", "GPT-6.2 Astra", "GLM 5.4"],
      cta: "Get a TrustedRouter key",
      href: trustedRouterUrl,
    },
    firstFeature: {
      title: "One relay, four harnesses",
      body: "Claude Code, Codex, OpenCode, and Pi Code all run on TrustedRouter's automatic route, or any other model it lists, through a single local install.",
    },
    models: {
      eyebrow: "Every TrustedRouter model",
      heading: "trustedrouter/auto by default. Any model it lists with one flag.",
      catalog: "TrustedRouter's",
      note: "The relay reaches TrustedRouter models that call tools over the Chat Completions API.",
    },
    closing: "Add TrustedRouter models to your agents in one line.",
  },
};

type HeroAgent = { name: string; mark: ReactNode };

const heroAgents: HeroAgent[] = [
  { name: "Claude", mark: <ClaudeMark /> },
  { name: "Codex", mark: <CodexMark /> },
  { name: "OpenCode", mark: <OpenCodeMark /> },
  { name: "Pi", mark: <PiMark /> },
  { name: "ChatGPT", mark: <img src="/chatgpt-icon.png" alt="" className="rounded-[22%]" /> },
];

// "Open in …" launchers for the agent install prompt. Claude Code and Codex use
// their app URL schemes; Cursor opens its web prompt link.
type AgentLauncher = {
  id: string;
  label: string;
  mark: ReactNode;
  href: string;
  external: boolean;
};

const agentLaunchers: AgentLauncher[] = [
  {
    id: "claude",
    label: "Claude",
    mark: <ClaudeMark />,
    href: `claude://code/new?q=${encodeURIComponent(agentInstallPrompt)}`,
    external: false,
  },
  {
    id: "codex",
    label: "Codex",
    mark: <CodexMark />,
    href: `codex://new?prompt=${encodeURIComponent(agentInstallPrompt)}`,
    external: false,
  },
  {
    id: "cursor",
    label: "Cursor",
    mark: <CursorMark />,
    href: `https://cursor.com/link/prompt?text=${encodeURIComponent(agentInstallPrompt)}`,
    external: true,
  },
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
// (2026-12-02). Capability statements only - no prices and no benchmark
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
    icon: "🇪🇺",
    label: "Served from the EU",
    detail: "Hosted on Nebius Token Factory.",
  },
];

// Page <head> for the Token Relay page. The nebius and aisa editions name
// their own address as canonical so the hosts are not read as copies.
export function homeHead(edition: Edition) {
  const copy = COPY[edition];
  return {
    meta: [
      { title: copy.title },
      { name: "description", content: copy.description },
      { property: "og:title", content: "Token Relay" },
      { property: "og:description", content: copy.ogDescription },
      { name: "twitter:title", content: "Token Relay" },
    ],
    links: copy.canonical ? [{ rel: "canonical", href: copy.canonical }] : [],
  };
}

export function HomePage({ edition = "any" }: Readonly<{ edition?: Edition }>) {
  const copy = COPY[edition];
  const heroModels = copy.heroModels;
  const agents = agentsFor(copy.upstream);
  const features: { title: string; body: string; href?: string }[] = [
    copy.firstFeature,
    ...(edition === "any" ? [providersFeature] : []),
    ...(edition === "aisa" || edition === "trusted" ? [] : [sandboxFeature]),
    ...sharedFeatures,
  ];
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
  }, [heroModels.length]);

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
        <SiteNav edition={edition} />

        {/* HERO */}
        <section className="relative isolate pt-14 pb-6 text-center max-[520px]:pt-10">
          <a
            href={copy.badge.href}
            target="_blank"
            rel="noopener noreferrer"
            className={`mb-7 inline-flex items-center gap-2 rounded-full border border-line-strong bg-white/[.04] py-1.5 pr-3.5 text-[13px] font-medium text-muted shadow-[0_1px_2px_rgba(10,10,10,.04)] backdrop-blur transition hover:text-ink ${copy.badge.logo ? "pl-1.5" : "pl-3.5"}`}
          >
            {copy.badge.logo ? (
              <img
                src={copy.badge.logo}
                alt=""
                aria-hidden="true"
                className="size-5 rounded-full"
              />
            ) : null}
            {copy.badge.lead}
            <span className="text-faint">·</span>
            <span className="text-ink">{copy.badge.detail}</span>
          </a>

          {/* mascot: centered behind the headline on narrow screens, docked on
              the right edge from medium widths (smaller, no overhang so it
              stays inside the viewport), full-size with overhang on wide */}
          <HeroRobot className="pointer-events-none absolute top-12 right-0 left-0 -z-10 mx-auto h-[220px] w-[190px] opacity-55 min-[1000px]:top-[170px] min-[1000px]:left-auto min-[1000px]:mx-0 min-[1000px]:h-[225px] min-[1000px]:w-[180px] min-[1000px]:opacity-100 min-[1200px]:top-[190px] min-[1200px]:right-[-48px] min-[1200px]:h-[300px] min-[1200px]:w-[240px]" />

          <h1 className="mx-auto flex max-w-[860px] flex-col items-center text-[clamp(36px,6.4vw,60px)] font-semibold leading-[1.04] tracking-[-0.02em] text-ink min-[1000px]:max-w-none min-[1000px]:flex-row min-[1000px]:justify-center min-[1000px]:gap-x-[0.28em] min-[1000px]:whitespace-nowrap">
            {/* one line on wide windows; below 1000px three centered lines:
                model, "for", agent. When stacked, every name is laid out
                invisibly in the same cell so each line keeps the widest one's
                width */}
            <span className="grid justify-items-center whitespace-nowrap">
              {heroModels.map((name) => (
                <span
                  key={`ghost-${name}`}
                  aria-hidden="true"
                  className="invisible col-start-1 row-start-1 min-[1000px]:hidden"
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
            </span>
            <span>for</span>
            <span className="grid justify-items-center whitespace-nowrap">
              {heroAgents.map((a) => (
                <span
                  key={`ghost-${a.name}`}
                  aria-hidden="true"
                  className="invisible col-start-1 row-start-1 min-[1000px]:hidden"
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
            {copy.heroBody}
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
                  <pre className="max-h-[180px] overflow-y-auto font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-white/85">
                    {agentInstallPrompt}
                  </pre>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {agentLaunchers.map((a) => (
                      <a
                        key={a.id}
                        href={a.href}
                        {...(a.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 font-sans text-[13px] font-semibold text-white ring-1 ring-white/15 transition hover:bg-white/15 active:scale-95"
                      >
                        <span className="flex size-[18px] items-center justify-center [&>img]:size-full [&>svg]:size-full">
                          {a.mark}
                        </span>
                        {a.label}
                      </a>
                    ))}
                    <button
                      type="button"
                      onClick={() => handleCopy(agentInstallPrompt)}
                      aria-label="Copy agent install prompt"
                      className="inline-flex size-[38px] cursor-pointer items-center justify-center rounded-lg bg-white/10 font-sans text-white ring-1 ring-white/15 transition hover:bg-white/15 active:scale-95 data-[copied=true]:bg-lime data-[copied=true]:text-surface data-[copied=true]:ring-lime"
                      data-copied={copyState === "copied"}
                    >
                      {copyState === "copied" ? <CheckMark /> : <CopyMark />}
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
              <span aria-hidden="true">🔒</span>
              {/* the trusted line is what TrustedRouter says of its own gateway */}
              {edition === "trusted"
                ? "Attested, open-source gateway"
                : "SOC 2-compliant data centers"}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true">🚫</span>
              {edition === "trusted"
                ? "Zero-data-retention routes"
                : "Zero data retention supported"}
            </span>
          </div>
        </section>

        {/* MODELS → RELAY → HARNESSES */}
        <section className="mt-16" id="any-model-any-harness">
          <SectionEyebrow>How it fits together</SectionEyebrow>
          <h2 className="mt-3 max-w-[620px] text-[26px] font-semibold tracking-tight text-ink">
            Any model. Any harness.
          </h2>
          <p className="mt-3 max-w-[700px] text-[15px] leading-relaxed text-muted">
            {copy.flowBody}
          </p>
          <RelayFlow edition={edition} />
          <nav
            aria-label="More than models"
            className="mt-6 flex flex-wrap items-center gap-2 text-[13.5px] text-muted"
          >
            <span className="mr-1">And beyond the model:</span>
            {featureLinks(edition).map((l) => (
              <a
                key={l.href}
                href={l.href}
                className="rounded-full border border-line-strong bg-white/[.04] px-3.5 py-1.5 font-medium text-ink transition hover:border-faint"
              >
                {l.label} <span aria-hidden="true">↓</span>
              </a>
            ))}
          </nav>
        </section>

        {/* PROVIDERS / SANDBOXES / TOOLS */}
        <FeatureSections edition={edition} />

        {/* GLM-5.4: facts about the model as Nebius serves it, so this is on
            the Nebius edition only */}
        {edition === "nebius" ? (
          <section className="mt-20" id="glm">
            <SectionEyebrow>The default model</SectionEyebrow>
            <h2 className="mt-3 max-w-[620px] text-[26px] font-semibold tracking-tight text-ink">
              What is GLM-5.4?
            </h2>
            <p className="mt-3 max-w-[700px] text-[15px] leading-relaxed text-muted">
              GLM-5.4 is Z.ai&apos;s open-weight flagship: a hybrid reasoning model built for tool
              use and long agentic coding sessions. Token Relay makes it the default for every
              agent, and pairs it with GLM-5.3 Flash for cheap background work and screenshots.
              Through Nebius Token Factory every token is served from SOC 2-compliant EU data
              centers, with zero data retention supported.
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
        ) : null}

        {/* AGENT GRID */}
        <section className="mt-20">
          <SectionEyebrow>Supported harnesses</SectionEyebrow>
          <h2 className="mt-3 mb-7 max-w-[620px] text-[26px] font-semibold tracking-tight text-ink">
            {copy.agentsHeading}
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
            <p className="mt-1 text-[14.5px] leading-relaxed text-muted">{copy.alsoRuns}</p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {moreAgents.map((a) => (
                <li
                  key={a.id}
                  className="flex items-center gap-2 rounded-lg border border-line-strong bg-code px-3 py-1.5"
                >
                  <MoreAgentMark id={a.id} />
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
              {copy.steps.map((step, i) => (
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
                {copy.keyCard.body}
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                {copy.keyCard.chips.map((m) => (
                  <span
                    key={m}
                    className="rounded-full bg-white/[.08] px-3 py-1.5 font-mono text-[12px] text-white/75 ring-1 ring-white/10"
                  >
                    {m}
                  </span>
                ))}
              </div>
              <a
                href={copy.keyCard.href}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-7 inline-flex items-center gap-1.5 rounded-lg bg-lime px-4 py-2.5 text-[13.5px] font-semibold text-surface transition hover:brightness-[1.03] active:scale-[.98]"
              >
                {copy.keyCard.cta}
                <ArrowUpRight />
              </a>
            </div>
          </div>
        </section>

        {/* FEATURES */}
        <section className="mt-20">
          <SectionEyebrow>Why route through the Relay</SectionEyebrow>
          <div
            className={`mt-6 grid gap-3.5 sm:grid-cols-2 ${features.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}
          >
            {features.map((f, i) => (
              <div
                key={f.title}
                className={`rounded-2xl border border-line-strong bg-canvas p-5 ${features.length === 5 && i === 0 ? "lg:col-span-2" : ""}`}
              >
                <span className="mb-4 block h-1 w-8 rounded-full bg-lime" />
                <h3 className="text-[15px] font-semibold text-ink">{f.title}</h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-muted">{f.body}</p>
                {f.href ? (
                  <a
                    href={f.href}
                    className="mt-3 inline-block text-[13px] font-medium text-violet underline decoration-violet/30 underline-offset-2 hover:decoration-violet"
                  >
                    How it works
                  </a>
                ) : null}
              </div>
            ))}
          </div>
        </section>

        {/* EVERY MODEL */}
        <section className="mt-20" id="models">
          <SectionEyebrow>{copy.models.eyebrow}</SectionEyebrow>
          <h2 className="mt-3 max-w-[680px] text-[26px] font-semibold tracking-tight text-ink">
            {copy.models.heading}
          </h2>
          <p className="mt-3 max-w-[700px] text-[15px] leading-relaxed text-muted">
            The relay reads {copy.models.catalog} live catalog at startup, so new models work the
            day they ship. Switch with{" "}
            <code className="rounded bg-code px-1.5 py-0.5 font-mono text-[13px] text-ink">
              /model
            </code>{" "}
            inside your agent or{" "}
            <code className="rounded bg-code px-1.5 py-0.5 font-mono text-[13px] text-ink">
              --model
            </code>{" "}
            at launch. See what you can run with{" "}
            <code className="rounded bg-code px-1.5 py-0.5 font-mono text-[13px] text-ink">
              relay models
            </code>
            .
          </p>
          {copy.models.note ? (
            <p className="mt-4 text-[13px] text-faint">{copy.models.note}</p>
          ) : null}
        </section>

        {/* EVENTS / PROJECTS: the main page only, not the provider editions */}
        {edition === "any" ? <CommunitySections /> : null}

        {/* CLOSING CTA */}
        <section className="mt-20 mb-6 overflow-hidden rounded-2xl border border-line-strong bg-canvas px-8 py-12 text-center max-[520px]:px-5">
          <h2 className="mx-auto max-w-[560px] text-balance text-[28px] font-semibold tracking-tight text-ink">
            {copy.closing}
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
        <SiteFooter edition={edition} />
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
