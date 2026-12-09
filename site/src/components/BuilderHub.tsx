import type { ReactNode } from "react";
import data from "../data/events.json";
import { BuilderProgram } from "./BuilderProgram";
import {
  ArrowUpRight,
  freeCreditsUrl,
  githubUrl,
  PartnerLogos,
  projectsUrl,
  workshopsUrl,
} from "./SiteChrome";

// The rest of the site, shown on the homepage under Token Relay: events,
// projects, workshops, credits, the MCP server and the builder program. This
// was the old homepage's hub before Token Relay became the homepage.

const eventCount = data.events.length;

// In the order the pages appear in the nav.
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
    body: "Give your agent this site: search projects, list events and get the Token Relay guide from tokenrelay.sh/mcp.",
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

export function BuilderHub({ eyebrow }: Readonly<{ eyebrow: ReactNode }>) {
  return (
    <section className="mt-20" id="community">
      {eyebrow}
      <h2 className="mt-3 max-w-[680px] text-[26px] font-semibold tracking-tight text-ink">
        Tools, events and projects for builders on Nebius.
      </h2>
      <p className="mt-3 max-w-[700px] text-[15px] leading-relaxed text-muted">
        A community-run home for people building on Nebius. Jump to what you came for.
      </p>
      <div className="mt-6 flex justify-start">
        <PartnerLogos />
      </div>

      <HubCards className="mt-7" headingLevel="h3" />

      <BuilderProgram />
    </section>
  );
}

// The page cards on their own, for pages that bring their own heading.
export function HubCards({
  className = "",
  headingLevel: Heading = "h2",
}: Readonly<{ className?: string; headingLevel?: "h2" | "h3" }>) {
  return (
    <div className={`grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3 ${className}`}>
      {pages.map((page) => (
        <PageCard key={page.title} href={page.href} external={page.external}>
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-code text-[21px] leading-none"
            >
              {page.emoji}
            </span>
            <Heading className="text-[17px] font-semibold text-ink">{page.title}</Heading>
          </div>
          <p className="mt-3 flex-1 text-[14.5px] leading-relaxed text-muted">{page.body}</p>
          <span className="mt-4 inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-violet">
            {page.action}
            {page.external ? <ArrowUpRight /> : <ArrowRight />}
          </span>
        </PageCard>
      ))}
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
