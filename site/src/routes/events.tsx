import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowUpRight, SiteFooter, SiteNav } from "../components/SiteChrome";
import data from "../data/events.json";

// site/src/data/events.json is written by scripts/sync-events.mjs, which a
// scheduled workflow runs every few hours. Dates are stored as wall-clock days
// in the event's own time zone, so the page renders the same on the server and
// in every visitor's browser.

type EventItem = {
  id: string;
  title: string;
  url: string;
  start: string;
  end: string;
  day: string;
  endDay: string;
  time?: string;
  location?: string;
  online: boolean;
  image?: string;
  host?: string;
  type?: string;
  description?: string;
  sources: string[];
};

type EventSource = { id: string; label: string; url: string };

const events = data.events as EventItem[];
const sources = data.sources as EventSource[];
const sourceById = new Map(sources.map((s) => [s.id, s]));

const sourceTone: Record<string, string> = {
  nebius: "border-lime/30 bg-lime/10 text-lime",
  "nebius-community": "border-lime/30 bg-lime/10 text-lime",
  "nebius-startups": "border-lime/30 bg-lime/10 text-lime",
  tavily: "border-violet/40 bg-violet/15 text-[#b9b1ff]",
};

function utcDate(day: string) {
  return new Date(`${day}T00:00:00Z`);
}

function format(day: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options }).format(utcDate(day));
}

function monthKey(day: string) {
  return day.slice(0, 7);
}

function dateRange(event: EventItem) {
  if (event.endDay === event.day) {
    return format(event.day, { weekday: "short", month: "short", day: "numeric" });
  }
  const sameMonth = monthKey(event.day) === monthKey(event.endDay);
  const from = format(event.day, { month: "short", day: "numeric" });
  const to = format(
    event.endDay,
    sameMonth ? { day: "numeric" } : { month: "short", day: "numeric" },
  );
  return `${from} – ${to}`;
}

export const Route = createFileRoute("/events")({
  head: () => ({
    meta: [
      { title: "Events - Nebius builders" },
      {
        name: "description",
        content:
          "Upcoming hackathons, meetups, webinars and conferences from Nebius, the Nebius developer and startup communities, and Tavily - refreshed automatically.",
      },
    ],
  }),
  component: Events,
});

function Events() {
  const [active, setActive] = useState<string | null>(null);

  const visible = useMemo(
    () => (active ? events.filter((e) => e.sources.includes(active)) : events),
    [active],
  );

  const months = useMemo(() => {
    const groups = new Map<string, EventItem[]>();
    for (const event of visible) {
      const key = monthKey(event.day);
      groups.set(key, [...(groups.get(key) ?? []), event]);
    }
    return [...groups.entries()];
  }, [visible]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const event of events) {
      for (const source of event.sources) map.set(source, (map.get(source) ?? 0) + 1);
    }
    return map;
  }, []);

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
            Events
          </span>
          <h1 className="mx-auto mt-4 max-w-[760px] text-balance text-[clamp(32px,5.6vw,52px)] font-semibold leading-[1.06] tracking-[-0.02em] text-ink">
            Where builders{" "}
            <span className="relative whitespace-nowrap">
              <span
                aria-hidden="true"
                className="absolute inset-x-0 -bottom-1 h-[9px] rounded-full bg-lime/40"
              />
              <span className="relative">meet up</span>
            </span>
          </h1>
          <p className="mx-auto mt-5 max-w-[600px] text-pretty text-[17px] leading-relaxed text-muted">
            Hackathons, meetups, webinars and conferences from Nebius, its developer and startup
            communities, and Tavily. {events.length} coming up.
          </p>
        </section>

        {/* FILTERS */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <FilterChip
            label="All"
            count={events.length}
            selected={active === null}
            onClick={() => setActive(null)}
          />
          {sources.map((source) => (
            <FilterChip
              key={source.id}
              label={source.label}
              count={counts.get(source.id) ?? 0}
              selected={active === source.id}
              onClick={() => setActive(active === source.id ? null : source.id)}
            />
          ))}
        </div>

        {/* LIST */}
        <section className="mt-10 mb-10">
          {months.length === 0 ? (
            <p className="rounded-2xl border border-line-strong bg-canvas p-10 text-center text-[15px] text-muted">
              Nothing scheduled here right now. Check the calendars below for what's next.
            </p>
          ) : (
            months.map(([key, items]) => (
              <div key={key} className="mb-10">
                <h2 className="mb-4 flex items-baseline gap-3 text-[13px] font-semibold tracking-[0.08em] text-faint uppercase">
                  {format(`${key}-01`, { month: "long", year: "numeric" })}
                  <span className="h-px flex-1 bg-line" />
                </h2>
                <div className="grid gap-3.5">
                  {items.map((event) => (
                    <EventCard key={event.id} event={event} />
                  ))}
                </div>
              </div>
            ))
          )}
        </section>

        {/* SOURCES */}
        <section className="mb-10 rounded-2xl border border-line-strong bg-canvas p-6">
          <h2 className="text-[15px] font-semibold text-ink">Where these come from</h2>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">
            This list is collected automatically from the calendars below, a few times a day.
            Subscribe to one to hear about new events first.
          </p>
          <div className="mt-4 flex flex-wrap gap-2.5">
            {sources.map((source) => (
              <a
                key={source.id}
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-white/[.04] px-3.5 py-2 text-[13px] font-medium text-muted transition hover:border-faint hover:text-ink"
              >
                {source.label}
                <ArrowUpRight />
              </a>
            ))}
          </div>
        </section>

        <SiteFooter />
      </div>
    </div>
  );
}

function FilterChip(props: {
  label: string;
  count: number;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={props.selected}
      onClick={props.onClick}
      className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition ${
        props.selected
          ? "border-lime/50 bg-lime/15 text-lime"
          : "border-line-strong bg-white/[.04] text-muted hover:border-faint hover:text-ink"
      }`}
    >
      {props.label}
      <span className="font-mono text-[11.5px] opacity-70">{props.count}</span>
    </button>
  );
}

function EventCard({ event }: { event: EventItem }) {
  const meta = [event.time, event.location].filter(Boolean);
  return (
    <a
      href={event.url}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex gap-5 rounded-2xl border border-line-strong bg-canvas p-4 transition hover:border-faint hover:shadow-[0_1px_2px_rgba(10,10,10,.04),0_16px_40px_-24px_rgba(10,15,30,.28)] max-[640px]:flex-col max-[640px]:gap-4"
    >
      {/* date block */}
      <div className="flex w-[74px] shrink-0 flex-col items-center justify-center rounded-xl border border-line-strong bg-code py-3 max-[640px]:w-full max-[640px]:flex-row max-[640px]:gap-2 max-[640px]:py-2">
        <span className="text-[11px] font-semibold tracking-[0.1em] text-lime uppercase">
          {format(event.day, { month: "short" })}
        </span>
        <span className="text-[26px] font-semibold leading-none tracking-tight text-ink max-[640px]:text-[18px]">
          {format(event.day, { day: "numeric" })}
        </span>
        <span className="mt-1 text-[11px] text-faint max-[640px]:mt-0">
          {format(event.day, { weekday: "short" })}
        </span>
      </div>

      <div className="min-w-0 flex-1 py-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {event.sources.map((id) => (
            <span
              key={id}
              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${sourceTone[id] ?? "border-line-strong text-muted"}`}
            >
              {sourceById.get(id)?.label ?? id}
            </span>
          ))}
          {event.type ? (
            <span className="rounded-full border border-line-strong px-2 py-0.5 text-[11px] font-medium text-faint">
              {event.type}
            </span>
          ) : null}
        </div>
        <h3 className="mt-2 flex items-start gap-2 text-[17px] font-semibold leading-snug text-ink">
          <span className="min-w-0 text-pretty">{event.title}</span>
          <span className="mt-1 shrink-0 text-faint opacity-0 transition group-hover:opacity-100">
            <ArrowUpRight />
          </span>
        </h3>
        <p className="mt-1.5 text-[13.5px] text-muted">
          <span className="font-medium text-ink/80">{dateRange(event)}</span>
          {meta.map((part) => (
            <span key={part}>
              <span className="mx-2 text-faint">·</span>
              {part}
            </span>
          ))}
        </p>
        {event.description ? (
          <p className="mt-2 line-clamp-2 text-[13.5px] leading-relaxed text-faint">
            {event.description}
          </p>
        ) : event.host ? (
          <p className="mt-2 text-[13px] text-faint">Hosted by {event.host}</p>
        ) : null}
      </div>

      {event.image ? (
        <img
          src={event.image}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="h-[104px] w-[104px] shrink-0 self-center rounded-xl border border-line-strong object-cover max-[640px]:hidden"
        />
      ) : null}
    </a>
  );
}
