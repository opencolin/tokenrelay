import { createFileRoute } from "@tanstack/react-router";
import { ArrowUpRight, SiteFooter, SiteNav } from "../components/SiteChrome";
import data from "../data/hackathon-projects.json";

// site/src/data/hackathon-projects.json is written by scripts/sync-projects.mjs
// from each hackathon site's public API; add a hackathon there, not here.

type Project = {
  slug: string;
  title: string;
  tagline?: string;
  url?: string;
  video?: string;
  repo?: string;
  track?: string;
  teamSize?: number;
};

type Hackathon = {
  id: string;
  name: string;
  tagline?: string;
  date?: string;
  hosts: string[];
  url: string;
  projects: Project[];
};

const hackathons = data.hackathons as Hackathon[];
const total = hackathons.reduce((sum, h) => sum + h.projects.length, 0);

function formatDate(day: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${day}T00:00:00Z`));
}

export const Route = createFileRoute("/projects")({
  head: () => ({
    meta: [
      { title: "Hackathon projects - Nebius builders" },
      {
        name: "description",
        content:
          "Projects teams built at Nebius hackathons: robotics, agents and physical AI, with demos and source where the teams shared them.",
      },
    ],
  }),
  component: Projects,
});

function Projects() {
  return (
    <div className="theme-dark min-h-screen">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(60%_100%_at_50%_-10%,rgba(198,241,53,.08)_0%,rgba(7,12,25,0)_70%)]"
      />

      <div className="mx-auto max-w-[1120px] px-6 max-[520px]:px-4">
        <SiteNav />

        <section className="pt-14 pb-4 text-center max-[520px]:pt-10">
          <span className="inline-flex items-center gap-2 text-[12px] font-semibold tracking-[0.08em] text-violet uppercase">
            <span className="size-1.5 rounded-full bg-lime" />
            Hackathon projects
          </span>
          <h1 className="mx-auto mt-4 max-w-[760px] text-balance text-[clamp(32px,5.6vw,52px)] font-semibold leading-[1.06] tracking-[-0.02em] text-ink">
            What teams{" "}
            <span className="relative whitespace-nowrap">
              <span
                aria-hidden="true"
                className="absolute inset-x-0 -bottom-1 h-[9px] rounded-full bg-lime/40"
              />
              <span className="relative">built</span>
            </span>
          </h1>
          <p className="mx-auto mt-5 max-w-[580px] text-pretty text-[17px] leading-relaxed text-muted">
            {total} projects from {hackathons.length === 1 ? "our hackathon" : "our hackathons"},
            with demos and source where the teams shared them.
          </p>
        </section>

        {hackathons.map((hackathon) => (
          <section key={hackathon.id} className="mt-12 mb-10">
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3 border-b border-line pb-5">
              <div className="min-w-0 flex-1">
                <h2 className="text-[24px] font-semibold tracking-tight text-ink">
                  {hackathon.name}
                </h2>
                <p className="mt-1.5 text-[13.5px] text-muted">
                  {[
                    hackathon.date ? formatDate(hackathon.date) : null,
                    hackathon.hosts.length > 0 ? `Hosted by ${hackathon.hosts.join(", ")}` : null,
                    `${hackathon.projects.length} projects`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {hackathon.tagline ? (
                  <p className="mt-2 max-w-[640px] text-[14px] leading-relaxed text-faint">
                    {hackathon.tagline}
                  </p>
                ) : null}
              </div>
              <a
                href={hackathon.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-white/[.04] px-3.5 py-2 text-[13px] font-medium text-muted transition hover:border-faint hover:text-ink"
              >
                Hackathon site
                <ArrowUpRight />
              </a>
            </div>

            <div className="mt-5 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {hackathon.projects.map((project) => (
                <ProjectCard key={project.slug} project={project} />
              ))}
            </div>
          </section>
        ))}

        <SiteFooter />
      </div>
    </div>
  );
}

function ProjectCard({ project }: { project: Project }) {
  const links = [
    project.url ? { label: "Project page", href: project.url } : null,
    project.video ? { label: "Demo", href: project.video } : null,
    project.repo ? { label: "Source", href: project.repo } : null,
  ].filter((link): link is { label: string; href: string } => link !== null);

  return (
    <article className="flex flex-col rounded-2xl border border-line-strong bg-canvas p-6">
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-faint">
        {project.track ? (
          <span className="rounded-full border border-lime/30 bg-lime/10 px-2 py-0.5 font-semibold text-lime">
            {project.track}
          </span>
        ) : null}
        {project.teamSize ? (
          <span className="rounded-full border border-line-strong px-2 py-0.5">
            {project.teamSize === 1 ? "Solo" : `Team of ${project.teamSize}`}
          </span>
        ) : null}
      </div>
      <h3 className="mt-3 text-pretty text-[17px] font-semibold leading-snug text-ink">
        {project.title}
      </h3>
      {project.tagline ? (
        <p className="mt-2 line-clamp-4 text-[14px] leading-relaxed text-muted">
          {project.tagline}
        </p>
      ) : null}
      {links.length > 0 ? (
        <div className="mt-auto flex flex-wrap gap-x-4 gap-y-2 pt-5">
          {links.map((link) => (
            <a
              key={link.label}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[13px] font-medium text-lime transition hover:brightness-110"
            >
              {link.label}
              <ArrowUpRight />
            </a>
          ))}
        </div>
      ) : null}
    </article>
  );
}
