import { useMemo, useState } from "react";
import type { Edition } from "../lib/edition";
import { ArrowUpRight, SiteFooter, SiteNav } from "./SiteChrome";

// The /events page, for either of its two lists (see lib/edition.ts): the
// Nebius and Tavily calendars on nebius.tokenrelay.sh, and the Build Week
// calendar of Bay Area builder events on the other hosts. Both files are
// written by scheduled scripts (scripts/sync-events.mjs and
// scripts/sync-builder-events.mjs). Dates are stored as wall-clock days in the
// event's own time zone, so the page renders the same on the server and in
// every visitor's browser.

export type EventItem = {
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
  topics?: string[];
  /** approximate (about 10 km), when the source publishes one */
  lat?: number;
  lon?: number;
  sources: string[];
};

export type EventSource = { id: string; label: string; url: string };

export type EventsPageProps = Readonly<{
  events: EventItem[];
  sources: EventSource[];
  /**
   * What the filter chips sort by: the calendar an event came from, or its
   * type (hackathon, talk, …) when the whole list is from one place.
   */
  filterBy: "source" | "type";
  intro: string;
  sourcesBlurb: string;
  /** The nav and footer to show; the hub's when left out. */
  edition?: Edition;
}>;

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

export function EventsPage({
  events,
  sources,
  filterBy,
  intro,
  sourcesBlurb,
  edition,
}: EventsPageProps) {
  const [active, setActive] = useState<string | null>(null);
  const sourceLabels = useMemo(() => new Map(sources.map((s) => [s.id, s.label])), [sources]);
  // One chip per calendar, or per event type, in first-seen order.
  const groups = useMemo(() => {
    if (filterBy === "source") return sources.map((s) => ({ id: s.id, label: s.label }));
    const types = [...new Set(events.map((e) => e.type).filter((t): t is string => !!t))];
    return types.map((type) => ({ id: type, label: type }));
  }, [events, sources, filterBy]);
  const inGroup = (event: EventItem, id: string) =>
    filterBy === "source" ? event.sources.includes(id) : event.type === id;
  // Location filter: a typed city, or the visitor's own position. The position
  // never leaves the browser; it is only compared with each event's
  // approximate coordinate here.
  const [locationOpen, setLocationOpen] = useState(false);
  const [city, setCity] = useState("");
  const [position, setPosition] = useState<{ lat: number; lon: number } | null>(null);
  const [radiusKm, setRadiusKm] = useState(150);
  const [geoState, setGeoState] = useState<"idle" | "asking" | "denied" | "unavailable">("idle");

  const requestPosition = () => {
    if (!("geolocation" in navigator)) {
      setGeoState("unavailable");
      return;
    }
    setGeoState("asking");
    navigator.geolocation.getCurrentPosition(
      (result) => {
        setPosition({ lat: result.coords.latitude, lon: result.coords.longitude });
        setCity("");
        setGeoState("idle");
      },
      (error) => setGeoState(error.code === error.PERMISSION_DENIED ? "denied" : "unavailable"),
      { maximumAge: 600_000, timeout: 15_000 },
    );
  };

  const clearLocation = () => {
    setCity("");
    setPosition(null);
    setGeoState("idle");
  };

  const visible = useMemo(() => {
    const wanted = city.trim().toLowerCase();
    const placed = (e: EventItem) => e.lat !== undefined && e.lon !== undefined;
    const near = (e: EventItem) =>
      position !== null &&
      placed(e) &&
      distanceKm(position, { lat: e.lat as number, lon: e.lon as number }) <= radiusKm;
    // Some listings give a city but no coordinates. Near-me mode keeps those
    // whose city is one that a placed nearby event is in.
    const nearbyCities = new Set(
      position
        ? events
            .filter(near)
            .map(cityOf)
            .filter((name): name is string => !!name)
        : [],
    );
    return events.filter((event) => {
      if (active && !inGroup(event, active)) return false;
      if (position) {
        if (event.online) return false;
        if (placed(event)) return near(event);
        const name = cityOf(event);
        return name !== undefined && nearbyCities.has(name);
      }
      if (wanted) {
        return `${event.location ?? ""} ${event.title}`.toLowerCase().includes(wanted);
      }
      return true;
    });
  }, [events, active, city, position, radiusKm, filterBy]);

  const locationActive = Boolean(position || city.trim());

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
      for (const group of groups) {
        if (inGroup(event, group.id)) map.set(group.id, (map.get(group.id) ?? 0) + 1);
      }
    }
    return map;
  }, [events, groups, filterBy]);

  return (
    <div className="theme-dark min-h-screen">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(60%_100%_at_50%_-10%,rgba(198,241,53,.08)_0%,rgba(7,12,25,0)_70%)]"
      />

      <div className="mx-auto max-w-[1120px] px-6 max-[520px]:px-4">
        <SiteNav edition={edition} />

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
            {intro} {events.length} coming up.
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
          {groups.map((group) => (
            <FilterChip
              key={group.id}
              label={group.label}
              count={counts.get(group.id) ?? 0}
              selected={active === group.id}
              onClick={() => setActive(active === group.id ? null : group.id)}
            />
          ))}
          <button
            type="button"
            aria-expanded={locationOpen}
            aria-controls="location-filter"
            onClick={() => setLocationOpen(!locationOpen)}
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition ${
              locationActive
                ? "border-lime/50 bg-lime/15 text-lime"
                : "border-line-strong bg-white/[.04] text-muted hover:border-faint hover:text-ink"
            }`}
          >
            <PinMark />
            {position
              ? `Within ${radiusKm} km of you`
              : city.trim()
                ? city.trim()
                : "Filter by location"}
          </button>
        </div>

        {locationOpen ? (
          <div
            id="location-filter"
            className="mx-auto mt-3 max-w-[640px] rounded-2xl border border-line-strong bg-canvas p-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={requestPosition}
                disabled={geoState === "asking"}
                className="inline-flex items-center gap-1.5 rounded-lg bg-lime px-3.5 py-2 text-[13px] font-semibold text-surface transition hover:brightness-[1.03] disabled:opacity-60"
              >
                <PinMark />
                {geoState === "asking" ? "Finding you…" : "Use my location"}
              </button>
              <span className="text-[12.5px] text-faint">or</span>
              <input
                type="text"
                value={city}
                onChange={(e) => {
                  setCity(e.target.value);
                  setPosition(null);
                }}
                placeholder="Enter a city or country"
                aria-label="City or country"
                className="min-w-0 flex-1 rounded-lg border border-line-strong bg-code px-3 py-2 text-[13.5px] text-ink outline-none transition placeholder:text-faint focus:border-lime/60"
              />
              {position ? (
                <select
                  aria-label="Distance"
                  value={radiusKm}
                  onChange={(e) => setRadiusKm(Number(e.target.value))}
                  className="rounded-lg border border-line-strong bg-code px-2.5 py-2 text-[13px] text-muted outline-none"
                >
                  {[50, 150, 500, 1500].map((km) => (
                    <option key={km} value={km}>
                      {km} km
                    </option>
                  ))}
                </select>
              ) : null}
              {locationActive ? (
                <button
                  type="button"
                  onClick={clearLocation}
                  className="text-[13px] font-medium text-lime transition hover:brightness-110"
                >
                  Clear
                </button>
              ) : null}
            </div>
            <p className="mt-2.5 text-[12.5px] leading-relaxed text-faint" aria-live="polite">
              {geoState === "denied"
                ? "Location access was declined. Type a city instead."
                : geoState === "unavailable"
                  ? "Your location isn't available right now. Type a city instead."
                  : position
                    ? "Showing in-person events near you. A few listings have no map location and are matched by city name, so try typing a city if something is missing."
                    : "Your location stays in your browser; it is only used to sort out which events are close."}
            </p>
          </div>
        ) : null}

        {/* LIST */}
        <section className="mt-10 mb-10">
          {months.length === 0 ? (
            <p className="rounded-2xl border border-line-strong bg-canvas p-10 text-center text-[15px] text-muted">
              {locationActive
                ? "Nothing coming up there yet. Try a wider distance or another city, or clear the location filter."
                : "Nothing scheduled here right now. Check the calendars below for what's next."}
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
                    <EventCard
                      key={event.id}
                      event={event}
                      sourceLabels={filterBy === "source" ? sourceLabels : undefined}
                    />
                  ))}
                </div>
              </div>
            ))
          )}
        </section>

        {/* SOURCES */}
        <section className="mb-10 rounded-2xl border border-line-strong bg-canvas p-6">
          <h2 className="text-[15px] font-semibold text-ink">Where these come from</h2>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{sourcesBlurb}</p>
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

        <SiteFooter edition={edition} />
      </div>
    </div>
  );
}

/** The city part of "San Francisco, CA" or "Munich, Germany", lowercased. */
function cityOf(event: EventItem) {
  const name = event.location?.split(",")[0]?.trim().toLowerCase();
  return name && name !== "online" ? name : undefined;
}

/** Great-circle distance between two points, in kilometres. */
function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function PinMark() {
  return (
    <svg className="size-3.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 21s7-6.1 7-11.5A7 7 0 0 0 5 9.5C5 14.9 12 21 12 21Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="9.5" r="2.5" stroke="currentColor" strokeWidth="2" />
    </svg>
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

export function EventCard({
  event,
  sourceLabels,
}: Readonly<{ event: EventItem; sourceLabels?: Map<string, string> | undefined }>) {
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
          {sourceLabels
            ? event.sources.map((id) => (
                <span
                  key={id}
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${sourceTone[id] ?? "border-line-strong text-muted"}`}
                >
                  {sourceLabels.get(id) ?? id}
                </span>
              ))
            : null}
          {event.type ? (
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] ${sourceLabels ? "border-line-strong font-medium text-faint" : "border-lime/30 bg-lime/10 font-semibold text-lime"}`}
            >
              {event.type}
            </span>
          ) : null}
          {event.topics?.map((topic) => (
            <span
              key={topic}
              className="rounded-full border border-line-strong px-2 py-0.5 text-[11px] font-medium text-faint"
            >
              {topic}
            </span>
          ))}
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
