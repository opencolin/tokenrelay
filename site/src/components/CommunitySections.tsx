import { type ReactNode, useEffect, useState } from "react";
import builderEvents from "../data/builder-events.json";
import hackathonData from "../data/hackathon-projects.json";
import useCaseData from "../data/project-use-cases.json";
import { EventCard, type EventItem } from "./EventsPage";
import { projectsUrl } from "./SiteChrome";

/**
 * The next few events and a handful of hackathon projects, on the main
 * tokenrelay.sh page. The full lists are at /events and /projects. The data is
 * read straight from the JSON files rather than through lib/catalog.ts, which
 * would add the whole directory to this page's bundle.
 */

const EVENTS_SHOWN = 6;
// The calendars publish no end times, so an event stays listed until its day is
// over. The few shown here skip those that started longer ago than this.
const STARTED_MS = 3 * 60 * 60 * 1000;

const events = builderEvents.events as EventItem[];

// Chosen by hand, one per use case, from projects whose link opens the project
// itself. An id the project sync no longer carries is skipped.
const PROJECT_IDS = [
  "buildership:loopy",
  "physical-ai-sprint:back-online",
  "ai-agents-hackathon:402cards",
  "buildership:enzo",
  "ai-agents-hackathon:scout-autonomous-competitive-intelligence-agent",
  "ai-agents-hackathon:themis",
];

type Project = {
  id: string;
  title: string;
  tagline?: string | undefined;
  url: string;
  hackathon: string;
  useCase?: { label: string; emoji: string } | undefined;
};

const useCaseOf = useCaseData.projects as Record<string, string>;

const allProjects = new Map<string, Project>();
for (const hackathon of hackathonData.hackathons) {
  for (const project of hackathon.projects as {
    slug: string;
    title: string;
    tagline?: string;
    url?: string;
  }[]) {
    const id = `${hackathon.id}:${project.slug}`;
    if (!project.url) continue;
    allProjects.set(id, {
      id,
      title: project.title,
      tagline: project.tagline,
      url: project.url,
      hackathon: hackathon.name,
      useCase: useCaseData.useCases.find((u) => u.id === useCaseOf[id]),
    });
  }
}
const projects = PROJECT_IDS.map((id) => allProjects.get(id)).filter(
  (project): project is Project => project !== undefined,
);
const projectCount = hackathonData.hackathons.reduce((sum, h) => sum + h.projects.length, 0);

export function CommunitySections() {
  return (
    <>
      <EventsSection />
      <ProjectsSection />
    </>
  );
}

function EventsSection() {
  // The page is prerendered when the data syncs, so events that have finished
  // since then are dropped once it runs in the browser.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), []);
  const upcoming =
    now === null ? events : events.filter((event) => new Date(event.end).getTime() >= now);
  const next =
    now === null
      ? upcoming
      : upcoming.filter((event) => new Date(event.start).getTime() + STARTED_MS >= now);

  return (
    <section className="mt-20 scroll-mt-6" id="events">
      <SectionHead
        eyebrow="Events"
        title="Where builders meet up."
        href="/events"
        action={upcoming.length > 0 ? `See all ${upcoming.length} events` : "See the calendar"}
      >
        Hackathons, demo days, talks and socials in San Francisco and the Bay Area, collected daily
        from Build Week and colinslist.
      </SectionHead>
      {next.length > 0 ? (
        <div className="mt-7 grid gap-3.5 lg:grid-cols-2">
          {next.slice(0, EVENTS_SHOWN).map((event) => (
            <EventCard key={event.id} event={event} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

function ProjectsSection() {
  return (
    <section className="mt-20 scroll-mt-6" id="projects">
      <SectionHead
        eyebrow="Projects"
        title="What builders are making."
        href={projectsUrl}
        action="Browse all projects"
      >
        A few of the {projectCount} projects from recent hackathons. The full list adds community
        projects, open source tools, integrations and guides.
      </SectionHead>
      <div className="mt-7 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {projects.map((project) => (
          <a
            key={project.id}
            href={project.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex gap-3.5 rounded-2xl border border-line-strong bg-canvas p-5 transition hover:border-faint"
          >
            <span
              aria-hidden="true"
              className="flex size-11 shrink-0 items-center justify-center rounded-[10px] bg-code text-[24px] leading-none"
            >
              {project.useCase?.emoji ?? "🚀"}
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-[15px] font-semibold leading-snug text-pretty text-ink">
                {project.title}
              </h3>
              {project.tagline ? (
                <p className="mt-1 line-clamp-3 text-[13.5px] leading-[1.5] text-muted">
                  {project.tagline}
                </p>
              ) : null}
              <p className="mt-2 text-[12px] text-faint">
                {[project.useCase?.label, project.hackathon].filter(Boolean).join(" · ")}
              </p>
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}

function SectionHead(
  props: Readonly<{
    eyebrow: string;
    title: string;
    href: string;
    action: string;
    children: ReactNode;
  }>,
) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div>
        <span className="inline-flex items-center gap-2 text-[12px] font-semibold tracking-[0.08em] text-violet uppercase">
          <span className="size-1.5 rounded-full bg-lime" />
          {props.eyebrow}
        </span>
        <h2 className="mt-3 text-[26px] font-semibold tracking-tight text-ink">{props.title}</h2>
        <p className="mt-3 max-w-[640px] text-[15px] leading-relaxed text-muted">
          {props.children}
        </p>
      </div>
      <a
        href={props.href}
        className="rounded-lg border border-line-strong bg-white/[.04] px-3.5 py-2 text-[13.5px] font-semibold text-ink transition hover:border-faint"
      >
        {props.action} <span aria-hidden="true">→</span>
      </a>
    </div>
  );
}
