#!/usr/bin/env node
// Refreshes site/src/data/hackathon-projects.json: the projects built at past
// hackathons, shown on /projects. Run on a schedule next to sync-events.mjs by
// .github/workflows/sync-events.yml.
//
// A hackathon's projects don't change once the event is over, so this sync is
// incremental: a hackathon already captured in the data file is kept as-is and
// never re-fetched. Only a hackathon new to the file is pulled from its site's
// read-only JSON API (/api/event.json and /api/projects.json). Pass --force to
// re-fetch every non-frozen site. (Upcoming *events* are synced daily by
// sync-events.mjs; that's the feed that actually changes day to day.)
//
// To add a hackathon that publishes the API, add its site to HACKATHONS; it is
// fetched once, then frozen. A hackathon with no public API (frozen: true) is
// served straight from the committed data file — add its record there.
//
// Only what the source already publishes about a project is kept, and of the
// team only its size: names stay on the hackathon's own site.

import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "site/src/data/hackathon-projects.json");
const USER_AGENT = "Mozilla/5.0 (compatible; nebius-builders-projects-sync/1.0)";

export const HACKATHONS = [
  { id: "physical-ai-sprint", site: "https://physical-ai-sprint.vercel.app" },
  // Nebius-hosted hackathons whose showcases don't publish the JSON API; their
  // (now final) project lists live in hackathon-projects.json.
  { id: "ai-agents-hackathon", site: "https://agentic-summit.com", frozen: true },
  { id: "buildership", site: "https://ship.builders", frozen: true },
];

async function fetchJson(url, attempts = 3) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { "user-agent": USER_AGENT, accept: "application/json" },
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
  throw new Error(`${url}: ${lastError?.message ?? lastError}`);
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

export function normalizeProject(project, tracks = []) {
  if (!project?.slug || !project.title) return null;
  const track = tracks.find((t) => t.id === project.track);
  return {
    slug: String(project.slug),
    title: clip(project.title, 120),
    tagline: clip(project.tagline ?? project.description, 240),
    url: httpsUrl(project.url),
    video: httpsUrl(project.video),
    repo: httpsUrl(project.repo),
    track: clip(track?.label, 40),
    teamSize: Array.isArray(project.team) ? project.team.length : undefined,
  };
}

export function normalizeHackathon(config, event, projects) {
  const tracks = Array.isArray(event?.tracks) ? event.tracks : [];
  return {
    id: config.id,
    name: clip(event?.name, 120) ?? config.id,
    tagline: clip(event?.tagline, 240),
    date: /^\d{4}-\d{2}-\d{2}$/.test(event?.date ?? "") ? event.date : undefined,
    hosts: Array.isArray(event?.hosts) ? event.hosts.map((h) => clip(h, 40)).filter(Boolean) : [],
    url: config.site,
    projects: (Array.isArray(projects?.data) ? projects.data : [])
      .map((p) => normalizeProject(p, tracks))
      .filter(Boolean)
      .sort((a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base" })),
  };
}

async function main() {
  const check = process.argv.includes("--check");
  let previous = { hackathons: [] };
  try {
    previous = JSON.parse(await readFile(OUT, "utf8"));
  } catch {}

  const force = process.argv.includes("--force");
  const hackathons = [];
  const failed = [];
  for (const config of HACKATHONS) {
    const kept = (previous.hackathons ?? []).find((h) => h.id === config.id);

    // Frozen hackathons have no public API; their final data lives in the file.
    if (config.frozen) {
      if (kept) {
        hackathons.push(kept);
      } else {
        failed.push(config.id);
        console.error(`::error::${config.id}: frozen but missing from the data file`);
      }
      continue;
    }

    // Projects are immutable once captured, so a hackathon we've already synced
    // stays frozen too — only ones new to the file are fetched (unless --force).
    if (kept && !force) {
      hackathons.push(kept);
      continue;
    }

    try {
      const [event, projects] = await Promise.all([
        fetchJson(`${config.site}/api/event.json`),
        fetchJson(`${config.site}/api/projects.json`),
      ]);
      const hackathon = normalizeHackathon(config, event, projects);
      console.log(`${config.id}: ${hackathon.projects.length} projects`);
      hackathons.push(hackathon);
    } catch (error) {
      failed.push(config.id);
      console.error(`::error::${config.id}: ${error.message}`);
      if (kept) hackathons.push(kept);
    }
  }

  // Newest hackathon first.
  hackathons.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const unchanged = JSON.stringify(hackathons) === JSON.stringify(previous.hackathons ?? []);
  const output = {
    updatedAt: unchanged && previous.updatedAt ? previous.updatedAt : new Date().toISOString(),
    hackathons,
  };
  const text = `${JSON.stringify(output, null, 2)}\n`;

  if (check) {
    console.log(text);
  } else if (failed.length === HACKATHONS.length) {
    console.error("every source failed; leaving the existing file untouched");
  } else {
    await mkdir(path.dirname(OUT), { recursive: true });
    await writeFile(OUT, text);
    console.log(`→ ${path.relative(ROOT, OUT)}${unchanged ? " (unchanged)" : ""}`);
  }

  if (failed.length > 0) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
