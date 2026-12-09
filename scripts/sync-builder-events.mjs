#!/usr/bin/env node
// Refreshes site/src/data/builder-events.json from Build Week (buildweek.ai),
// a calendar of hackathons, demo days, talks and socials in the Bay Area. The
// /events page shows it on tokenrelay.sh and aisa.tokenrelay.sh; the Nebius
// host keeps its own list (scripts/sync-events.mjs).
//
//   node scripts/sync-builder-events.mjs            # write the file
//   node scripts/sync-builder-events.mjs --check    # print what would be written
//
// Build Week publishes its calendar through a public, read-only MCP server
// (colinslist.org/mcp serves the same events). No dependencies and no
// credentials: the script calls the server's list_events tool over plain HTTP.
//
// Everything in the results is written by third parties. It is stored as
// text and links only: links must be http(s), and nothing in it is treated as
// an instruction.
//
// If the fetch fails the existing file is left untouched and the script exits
// 1 so the workflow run is flagged.

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { approximateCoordinate } from "./sync-events.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "site/src/data/builder-events.json");
const MCP_URL = "https://buildweek.ai/mcp";
const TIME_ZONE = "America/Los_Angeles";
const PAGE_SIZE = 200;
const MAX_PAGES = 10;

export const SOURCES = [
  { id: "buildweek", label: "Build Week", url: "https://buildweek.ai" },
  { id: "colinslist", label: "colinslist", url: "https://colinslist.org" },
];

const KIND_LABELS = { hackathon: "Hackathon", demo: "Demo day", talk: "Talk", social: "Social" };

function clip(text, max) {
  if (typeof text !== "string") return undefined;
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return undefined;
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function httpUrl(value) {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** Minutes that `timeZone` is ahead of UTC at `date`. */
function offsetMinutes(date, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    })
      .formatToParts(date)
      .map((part) => [part.type, Number(part.value)]),
  );
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return Math.round((asUtc - date.getTime()) / 60_000);
}

/** "2026-12-09" + "9:00 AM" in Pacific time → a Date, or null. */
export function pacificDate(day, time) {
  const dayMatch = typeof day === "string" && day.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dayMatch) return null;
  const timeMatch = typeof time === "string" && time.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  let hour = 0;
  let minute = 0;
  if (timeMatch) {
    hour = (Number(timeMatch[1]) % 12) + (timeMatch[3].toUpperCase() === "PM" ? 12 : 0);
    minute = Number(timeMatch[2]);
  }
  const wall = Date.UTC(
    Number(dayMatch[1]),
    Number(dayMatch[2]) - 1,
    Number(dayMatch[3]),
    hour,
    minute,
  );
  if (Number.isNaN(wall)) return null;
  const guess = new Date(wall - offsetMinutes(new Date(wall), TIME_ZONE) * 60_000);
  return new Date(wall - offsetMinutes(guess, TIME_ZONE) * 60_000);
}

/** One Build Week event → a normalized event (the events.json shape), or null. */
export function normalizeBuildWeekEvent(event) {
  const title = clip(event?.name, 160);
  const url = httpUrl(event?.link);
  const start = pacificDate(event?.date, event?.time);
  if (!title || !url || !start) return null;
  // No end time is published: keep the event listed until its day is over.
  const end = pacificDate(event.date, "11:59 PM");
  const city = clip(event.city, 60);
  const hosts = Array.isArray(event.hosts)
    ? event.hosts.map((host) => clip(host, 60)).filter(Boolean)
    : [];
  const topics = Array.isArray(event.topics)
    ? event.topics
        .map((topic) => clip(topic, 40))
        .filter(Boolean)
        .slice(0, 4)
    : [];
  const hasTime = typeof event.time === "string" && /^\d{1,2}:\d{2}\s*(AM|PM)$/i.test(event.time);
  return {
    id: `buildweek:${createHash("sha256").update(`${event.date}|${url}`).digest("hex").slice(0, 16)}`,
    title,
    url,
    start: start.toISOString(),
    end: end.toISOString(),
    day: event.date,
    endDay: event.date,
    ...(hasTime ? { time: `${event.time.toUpperCase()} PT` } : {}),
    ...(city ? { location: city } : {}),
    online: false,
    ...(hosts.length > 0
      ? { host: clip(hosts.slice(0, 3).join(", "), 120) }
      : clip(event.listed_by, 80)
        ? { host: clip(event.listed_by, 80) }
        : {}),
    ...(KIND_LABELS[event.kind] ? { type: KIND_LABELS[event.kind] } : {}),
    ...(topics.length > 0 ? { topics } : {}),
    ...approximateCoordinate({ latitude: event.lat, longitude: event.lng }),
    sources: ["buildweek"],
  };
}

/** Drop finished events and duplicates, sort by start. */
export function upcomingEvents(events, now = new Date()) {
  const byId = new Map();
  for (const event of events) {
    if (new Date(event.end) < now || byId.has(event.id)) continue;
    byId.set(event.id, event);
  }
  return [...byId.values()].sort(
    (a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id),
  );
}

/** The JSON payload of an MCP tools/call response (plain JSON or SSE framed). */
export function toolPayload(text) {
  const body = text.trimStart().startsWith("{")
    ? text
    : (text
        .split("\n")
        .find((line) => line.startsWith("data:"))
        ?.slice(5) ?? "");
  const message = JSON.parse(body);
  if (message.error) throw new Error(message.error.message ?? "MCP error");
  const result = message.result ?? {};
  if (result.isError) throw new Error("the tool reported an error");
  if (result.structuredContent) return result.structuredContent;
  return JSON.parse(result.content?.find((part) => part.type === "text")?.text ?? "{}");
}

async function listEventsPage(page) {
  const response = await fetch(MCP_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "user-agent": "tokenrelay-events-sync/1.0",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: page,
      method: "tools/call",
      params: { name: "list_events", arguments: { limit: PAGE_SIZE, page } },
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return toolPayload(await response.text());
}

async function fetchBuildWeek() {
  const events = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const payload = await listEventsPage(page);
    if (!Array.isArray(payload.events)) throw new Error("no events list in the response");
    events.push(...payload.events.map(normalizeBuildWeekEvent).filter(Boolean));
    if (!payload.more) break;
  }
  return events;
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
  let fetched;
  try {
    fetched = await fetchBuildWeek();
  } catch (error) {
    console.error(`::error::buildweek: ${error.message}; leaving the existing file untouched`);
    process.exit(1);
  }
  const previous = await readPrevious();
  const events = upcomingEvents(fetched);
  const unchanged = JSON.stringify(events) === JSON.stringify(previous.events ?? []);
  const output = {
    updatedAt: unchanged && previous.updatedAt ? previous.updatedAt : new Date().toISOString(),
    sources: SOURCES,
    events,
  };
  const text = `${JSON.stringify(output, null, 2)}\n`;
  if (check) {
    console.log(text);
    return;
  }
  await mkdir(path.dirname(OUT), { recursive: true });
  await writeFile(OUT, text);
  console.log(
    `${events.length} upcoming events → ${path.relative(ROOT, OUT)}${unchanged ? " (unchanged)" : ""}`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
