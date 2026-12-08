#!/usr/bin/env node
// Refreshes site/src/data/events.json from the public event listings the
// /events page aggregates: nebius.com/events and three Luma calendars.
//
//   node scripts/sync-events.mjs            # write the file
//   node scripts/sync-events.mjs --check    # print what would be written
//
// Run on a schedule by .github/workflows/sync-events.yml, which commits the
// file when it changes (and the push redeploys the site). No dependencies and
// no credentials: every source is a public page that embeds its listing as
// JSON in a __NEXT_DATA__ script tag.
//
// A source that fails keeps the events it contributed last time, so one flaky
// fetch never empties the page. The script still exits 1 in that case so the
// workflow run is flagged.

import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "site/src/data/events.json");
const USER_AGENT = "Mozilla/5.0 (compatible; nebius-builders-events-sync/1.0)";
const LUMA_API = "https://api2.luma.com/calendar/get-items";

export const SOURCES = [
  { id: "nebius", label: "Nebius", kind: "nebius", url: "https://nebius.com/events" },
  {
    id: "nebius-community",
    label: "Nebius Developer Community",
    kind: "luma",
    url: "https://luma.com/nebiusglobal",
  },
  {
    id: "nebius-startups",
    label: "Nebius for Startups",
    kind: "luma",
    url: "https://luma.com/nebius.startups",
  },
  { id: "tavily", label: "Tavily", kind: "luma", url: "https://luma.com/eventstavily" },
];

async function fetchText(url, attempts = 3) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { "user-agent": USER_AGENT, accept: "text/html,application/json" },
        redirect: "follow",
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.text();
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
  throw new Error(`${url}: ${lastError?.message ?? lastError}`);
}

export function extractNextData(html) {
  const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) throw new Error("no __NEXT_DATA__ script in page");
  return JSON.parse(match[1]);
}

function clip(text, max) {
  if (typeof text !== "string") return undefined;
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return undefined;
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

function httpsUrl(value) {
  return typeof value === "string" && value.startsWith("https://") ? value : undefined;
}

/** YYYY-MM-DD of an instant, as a wall-clock date in `timeZone`. */
function dayInZone(date, timeZone) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function timeInZone(date, timeZone) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date);
}

/** Milliseconds in an ISO-8601 duration such as "P0Y0M0DT12H0M0S" (days and smaller). */
export function durationMs(text) {
  const match =
    typeof text === "string" &&
    text.match(/^P(?:\d+Y)?(?:\d+M)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/);
  if (!match) return 0;
  const [, d = 0, h = 0, m = 0, sec = 0] = match;
  return ((Number(d) * 24 + Number(h)) * 60 + Number(m)) * 60_000 + Number(sec) * 1000;
}

/**
 * A coordinate rounded to one decimal (about 10 km): enough to answer "is this
 * near me", without pinning down venues whose address is for guests only.
 */
export function approximateCoordinate(coordinate) {
  const lat = Number(coordinate?.latitude);
  const lon = Number(coordinate?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return {};
  }
  return { lat: Math.round(lat * 10) / 10, lon: Math.round(lon * 10) / 10 };
}

/** One entry of a Luma calendar listing → a normalized event, or null. */
export function normalizeLumaEntry(entry, sourceId) {
  const event = entry?.event;
  // Events hosted elsewhere and listed on the calendar ("external") have no
  // event id of their own, an absolute link, and a duration instead of an end.
  const id = event?.api_id ?? entry?.api_id;
  if (!id || !event.name || !event.url || !event.start_at) return null;
  if (event.visibility && event.visibility !== "public") return null;
  const url = /^https?:\/\//.test(event.url)
    ? httpsUrl(event.url)
    : `https://luma.com/${event.url}`;
  if (!url) return null;
  const start = new Date(event.start_at);
  if (Number.isNaN(start.getTime())) return null;
  const endCandidate = event.end_at
    ? new Date(event.end_at)
    : new Date(start.getTime() + durationMs(event.duration_interval));
  const end = Number.isNaN(endCandidate.getTime()) ? start : endCandidate;

  let timeZone = typeof event.timezone === "string" ? event.timezone : "UTC";
  try {
    dayInZone(start, timeZone);
  } catch {
    timeZone = "UTC";
  }

  const geo = event.geo_address_info ?? {};
  const online = event.location_type === "online" || event.location_type === "zoom";
  const location = online
    ? "Online"
    : (geo.city_state ?? [geo.city, geo.country].filter(Boolean).join(", ")) || undefined;

  return {
    id: `luma:${id}`,
    title: clip(event.name, 160),
    url,
    start: start.toISOString(),
    end: end.toISOString(),
    day: dayInZone(start, timeZone),
    endDay: dayInZone(end, timeZone),
    time: timeInZone(start, timeZone),
    location,
    online,
    image: httpsUrl(event.cover_url),
    host: clip(entry.calendar?.name, 80),
    ...approximateCoordinate(event.coordinate),
    sources: [sourceId],
  };
}

/** One item of the nebius.com/events listing → a normalized event, or null. */
export function normalizeNebiusItem(item, sourceId) {
  if (!item?.slug || !item.title || !item.dateStart) return null;
  const start = new Date(item.dateStart);
  if (Number.isNaN(start.getTime())) return null;
  const endCandidate = item.date ? new Date(item.date) : start;
  const end = Number.isNaN(endCandidate.getTime()) || endCandidate < start ? start : endCandidate;

  // The listing carries wall-clock times with an offset and no zone name, so
  // the local day and time are read straight off the string.
  const startText = String(item.dateStart);
  const endText = String(item.date ?? item.dateStart);
  const clock = startText.match(/T(\d{2}):(\d{2})/);
  const offset = startText.match(/([+-])(\d{2}):(\d{2})$/);
  let time;
  if (clock && !(clock[1] === "00" && clock[2] === "00")) {
    const hour = Number(clock[1]);
    const zone = offset
      ? `UTC${offset[1]}${Number(offset[2])}${offset[3] === "00" ? "" : `:${offset[3]}`}`
      : "UTC";
    time = `${hour % 12 === 0 ? 12 : hour % 12}:${clock[2]} ${hour < 12 ? "AM" : "PM"} ${zone}`;
  }

  const online = item.online === true;
  const location = online
    ? "Online"
    : [item.city, item.country].filter(Boolean).join(", ") || undefined;
  const pathname = typeof item.url === "string" ? item.url : `/events/${item.slug}`;

  return {
    id: `nebius:${item.slug}`,
    title: clip(item.title, 160),
    url: new URL(pathname, "https://nebius.com").toString(),
    start: start.toISOString(),
    end: end.toISOString(),
    day: startText.slice(0, 10),
    endDay:
      endText.slice(0, 10) >= startText.slice(0, 10)
        ? endText.slice(0, 10)
        : startText.slice(0, 10),
    time,
    location,
    online,
    image: httpsUrl(item.image),
    type: clip(item.type, 40),
    description: clip(item.description, 220),
    sources: [sourceId],
  };
}

async function fetchLuma(source) {
  const page = extractNextData(await fetchText(source.url));
  const data = page?.props?.pageProps?.initialData?.data;
  const calendarId = data?.calendar?.api_id;
  if (!calendarId) throw new Error(`${source.url}: no calendar in page data`);
  let entries = data.upcoming?.entries ?? [];

  // The page embeds only the first batch; the listing endpoint pages through
  // the rest. Fall back to the embedded batch if that endpoint is unavailable.
  try {
    const all = [];
    let cursor;
    for (let page = 0; page < 20; page++) {
      const url = new URL(LUMA_API);
      url.searchParams.set("calendar_api_id", calendarId);
      url.searchParams.set("period", "future");
      url.searchParams.set("pagination_limit", "50");
      if (cursor) url.searchParams.set("pagination_cursor", cursor);
      const batch = JSON.parse(await fetchText(url.toString()));
      if (!Array.isArray(batch.entries)) throw new Error("unexpected listing shape");
      all.push(...batch.entries);
      if (!batch.has_more || !batch.next_cursor) break;
      cursor = batch.next_cursor;
    }
    if (all.length >= entries.length) entries = all;
  } catch (error) {
    console.warn(
      `::warning::${source.id}: listing endpoint failed (${error.message}); using page data`,
    );
  }

  return entries.map((entry) => normalizeLumaEntry(entry, source.id)).filter(Boolean);
}

async function fetchNebius(source) {
  const page = extractNextData(await fetchText(source.url));
  const listing = page?.props?.pageProps?.initialListing;
  if (!listing || !Array.isArray(listing.upcoming)) {
    throw new Error(`${source.url}: no event listing in page data`);
  }
  // `upcoming` holds events that have not started; `items` is newest-first and
  // still includes ones that are under way.
  return [...listing.upcoming, ...(listing.items ?? [])]
    .map((item) => normalizeNebiusItem(item, source.id))
    .filter(Boolean);
}

function titleKey(event) {
  return `${event.day}|${event.title.toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
}

/** Drop finished events, merge duplicates across sources, sort by start. */
export function mergeEvents(events, now = new Date()) {
  const byId = new Map();
  const byTitle = new Map();
  for (const event of events) {
    if (new Date(event.end) < now) continue;
    const existing = byId.get(event.id) ?? byTitle.get(titleKey(event));
    if (existing) {
      for (const source of event.sources) {
        if (!existing.sources.includes(source)) existing.sources.push(source);
      }
      continue;
    }
    const copy = { ...event, sources: [...event.sources] };
    byId.set(copy.id, copy);
    byTitle.set(titleKey(copy), copy);
  }
  const order = SOURCES.map((s) => s.id);
  return [...byId.values()]
    .map((event) => ({
      ...event,
      sources: event.sources.sort((a, b) => order.indexOf(a) - order.indexOf(b)),
    }))
    .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
}

async function readPrevious() {
  try {
    return JSON.parse(await readFile(OUT, "utf8"));
  } catch {
    return { events: [] };
  }
}

async function main() {
  const check = process.argv.includes("--check");
  const previous = await readPrevious();
  const collected = [];
  const failed = [];

  for (const source of SOURCES) {
    try {
      const events = source.kind === "luma" ? await fetchLuma(source) : await fetchNebius(source);
      console.log(`${source.id}: ${events.length} events`);
      collected.push(...events);
    } catch (error) {
      failed.push(source.id);
      console.error(`::error::${source.id}: ${error.message}`);
      // Keep what this source contributed last time.
      for (const event of previous.events ?? []) {
        if (event.sources?.includes(source.id)) collected.push({ ...event, sources: [source.id] });
      }
    }
  }

  const events = mergeEvents(collected);
  const unchanged = JSON.stringify(events) === JSON.stringify(previous.events ?? []);
  const output = {
    updatedAt: unchanged && previous.updatedAt ? previous.updatedAt : new Date().toISOString(),
    sources: SOURCES.map(({ id, label, url }) => ({ id, label, url })),
    events,
  };
  const text = `${JSON.stringify(output, null, 2)}\n`;

  if (check) {
    console.log(text);
  } else if (failed.length === SOURCES.length) {
    console.error("every source failed; leaving the existing file untouched");
  } else {
    await mkdir(path.dirname(OUT), { recursive: true });
    await writeFile(OUT, text);
    console.log(
      `${events.length} upcoming events → ${path.relative(ROOT, OUT)}${unchanged ? " (unchanged)" : ""}`,
    );
  }

  if (failed.length > 0) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
