import type { ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  freeCreditsUrl,
  githubUrl,
  PartnerLogos,
  projectsUrl,
  SiteFooter,
  SiteNav,
  workshopsUrl,
} from "../components/SiteChrome";
import { ClaudeMark, CodexMark, OpenCodeMark, PiMark } from "../components/AgentMarks";
import { MoreAgentMark, type MoreAgentId } from "../components/MoreAgentMarks";
import { BuilderProgram } from "../components/BuilderProgram";
import data from "../data/events.json";

export const Route = createFileRoute("/")({
  component: Home,
});

const eventCount = data.events.length;

// Everything else on the site, in the order it appears in the nav.
const pages: {
  emoji: string;
  title: string;
  body: string;
  action: string;
  href: string;
  external?: boolean;
}[] = [
  {
    emoji: "📅",
    title: "Events",
    body: `${eventCount} upcoming hackathons, meetups, webinars and conferences from Nebius, its developer and startup communities, and Tavily. Filter by location.`,
    action: "See events",
    href: "/events",
  },
  {
    emoji: "🚀",
    title: "Projects",
    body: "One searchable list of hackathon projects, integrations and library entries built on Nebius.",
    action: "Browse projects",
    href: projectsUrl,
  },
  {
    emoji: "🎓",
    title: "Workshops",
    body: "Hands-on workshops from the library, ready to run or teach.",
    action: "Find a workshop",
    href: workshopsUrl,
  },
  {
    emoji: "🎟️",
    title: "Get Credits",
    body: "The Nebius AI Builder Program: free credits for Token Factory, AI Cloud, Tavily and Toloka.",
    action: "Join the program",
    href: freeCreditsUrl,
    external: true,
  },
  {
    emoji: "🤖",
    title: "MCP server",
    body: "Give your agent this site: search projects, list events and get the Token Relay guide from computecafe.com/mcp.",
    action: "How to connect",
    href: `${githubUrl}#mcp-server`,
    external: true,
  },
  {
    emoji: "📬",
    title: "Submit a project",
    body: "Built something on Nebius? Add it to the projects list with a short file on GitHub.",
    action: "Add yours",
    href: `${githubUrl}/new/main/site/src/showcase/projects`,
    external: true,
  },
];

const relayAgents: { name: string; command: string; mark: ReactNode }[] = [
  { name: "Claude Code", command: "relay claude", mark: <ClaudeMark /> },
  { name: "Codex", command: "relay codex", mark: <CodexMark /> },
  { name: "OpenCode", command: "relay opencode", mark: <OpenCodeMark /> },
  { name: "Pi", command: "relay pi", mark: <PiMark /> },
];

const moreAgents: { id: MoreAgentId; name: string }[] = [
  { id: "qwen", name: "Qwen Code" },
  { id: "crush", name: "Crush" },
  { id: "goose", name: "Goose" },
  { id: "kimi", name: "Kimi Code" },
  { id: "copilot", name: "Copilot CLI" },
];

function Home() {
  return (
    <div className="theme-dark min-h-screen">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(60%_100%_at_50%_-10%,rgba(106,92,243,.18)_0%,rgba(7,12,25,0)_70%)]"
      />

      <div className="mx-auto max-w-[1120px] px-6 max-[520px]:px-4">
        <SiteNav />

        <section className="pt-14 pb-10 text-center max-[520px]:pt-10">
          <h1 className="mx-auto max-w-[760px] text-balance text-[clamp(34px,6vw,56px)] font-semibold leading-[1.05] tracking-[-0.02em] text-ink">
            Tools, events and projects for{" "}
            <span className="relative whitespace-nowrap">
              <span
                aria-hidden="true"
                className="absolute inset-x-0 -bottom-1 h-[9px] rounded-full bg-lime/40"
              />
              <span className="relative">builders on Nebius</span>
            </span>
          </h1>
          <p className="mx-auto mt-5 max-w-[560px] text-pretty text-[17.5px] leading-relaxed text-muted">
            A community-run home for people building on Nebius. Start with Token Relay, or jump to
            what you came for.
          </p>
          <div className="mt-8">
            <PartnerLogos />
          </div>
        </section>

        {/* TOKEN RELAY: the first and largest option */}
        <Link
          to="/token-relay"
          className="group block rounded-2xl border border-line-strong bg-canvas p-7 transition hover:border-violet/60 hover:shadow-[0_1px_2px_rgba(10,10,10,.04),0_16px_40px_-24px_rgba(106,92,243,.5)] max-[520px]:p-6"
        >
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center">
            <div className="lg:flex-1">
              <span className="inline-flex items-center gap-2 text-[12px] font-semibold tracking-[0.08em] text-violet uppercase">
                <span className="size-1.5 rounded-full bg-lime" />
                Start here
              </span>
              <h2 className="mt-3 text-[26px] font-semibold tracking-tight text-ink">
                Token Relay
              </h2>
              <p className="mt-2 max-w-[520px] text-[15.5px] leading-relaxed text-muted">
                Run Claude Code, Codex, OpenCode, Pi and five more coding agents on GLM-5.4 or any
                Nebius Token Factory model. One install, and your agents&apos; own settings stay
                untouched.
              </p>
              <span className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-violet px-3.5 py-2 text-[13.5px] font-semibold text-white transition group-hover:brightness-[1.06]">
                Install Token Relay
                <ArrowRight />
              </span>
            </div>
            <div className="lg:w-[360px]">
              <ul className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
                {relayAgents.map((agent) => (
                  <li
                    key={agent.command}
                    className="flex items-center gap-2.5 rounded-lg border border-line-strong bg-code px-3 py-2.5"
                  >
                    <span
                      aria-hidden="true"
                      className="flex size-6 shrink-0 items-center justify-center text-ink [&>svg]:size-full"
                    >
                      {agent.mark}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[13.5px] font-semibold text-ink">
                        {agent.name}
                      </span>
                      <span className="block truncate font-mono text-[12px] text-violet">
                        {agent.command}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
              <ul className="mt-2 flex flex-wrap gap-2">
                {moreAgents.map((agent) => (
                  <li
                    key={agent.id}
                    className="flex items-center gap-1.5 rounded-lg border border-line-strong bg-code px-2.5 py-1.5 text-[12.5px] font-medium text-ink"
                  >
                    <MoreAgentMark id={agent.id} />
                    {agent.name}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Link>

        {/* EVERYTHING ELSE */}
        <section className="mt-3.5 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {pages.map((page) => (
            <PageCard key={page.title} href={page.href} external={page.external}>
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-code text-[21px] leading-none"
                >
                  {page.emoji}
                </span>
                <h2 className="text-[17px] font-semibold text-ink">{page.title}</h2>
              </div>
              <p className="mt-3 flex-1 text-[14.5px] leading-relaxed text-muted">{page.body}</p>
              <span className="mt-4 inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-violet">
                {page.action}
                {page.external ? <ArrowUpRight /> : <ArrowRight />}
              </span>
            </PageCard>
          ))}
        </section>

        {/* BUILDER PROGRAM */}
        <div className="mb-20">
          <BuilderProgram />
        </div>

        <SiteFooter />
      </div>
    </div>
  );
}

// Projects and Workshops read their filters from the query string on load, so
// every card is a plain link (a full page load), like the nav.
function PageCard({
  href,
  external,
  children,
}: Readonly<{ href: string; external?: boolean | undefined; children: ReactNode }>) {
  return (
    <a
      href={href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className="flex flex-col rounded-2xl border border-line-strong bg-canvas p-6 transition hover:border-faint hover:shadow-[0_1px_2px_rgba(10,10,10,.04),0_16px_40px_-24px_rgba(10,15,30,.28)]"
    >
      {children}
    </a>
  );
}

function ArrowRight() {
  return (
    <svg className="size-3.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 12h14M13 6l6 6-6 6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
