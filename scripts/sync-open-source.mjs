#!/usr/bin/env node
// Refreshes site/src/data/open-source-projects.json from the "Open source"
// section of colinslist (colinslist.org/open-source): GitHub projects with
// their star counts. /projects shows them under "Open source", and those in the
// "Colin's projects" category together with site/src/data/colin-projects.json.
//
//   node scripts/sync-open-source.mjs && pnpm exec oxfmt site/src/data/open-source-projects.json
//
// No dependencies and no credentials. Repository descriptions are written by
// third parties: they are stored as text only, and links are built from a
// checked "owner/name". If the fetch fails the file is left as it was and the
// script exits 1.

import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "site/src/data/open-source-projects.json");
const FEED_URL = "https://colinslist.org/api/data/opensource";

export const COLIN = "Colin's projects";

// A project can be in several categories and is shown once, under the first of
// these that it has: narrow categories come before broad ones.
export const CATEGORIES = [
  "MCP",
  "AI coding",
  "AI agents",
  "AI",
  "Databases",
  "Data",
  "Security",
  "Automation",
  "DevOps",
  "Self-hosted",
  "CLI",
  "Web frameworks",
  "Dev tools",
];

/** One feed entry → the shape the site uses, or null if it has no valid repo. */
export function normalizeProject(entry) {
  const repo = typeof entry?.repo === "string" ? entry.repo : "";
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repo)) return null;
  const categories = Array.isArray(entry.categories) ? entry.categories : [];
  const text =
    typeof entry.description === "string" ? entry.description.replace(/\s+/g, " ").trim() : "";
  // Replit writes this line into every repository it exports; it says nothing.
  const description = /^Repository for https?:\S+$/.test(text) ? "" : text;
  return {
    repo,
    ...(description
      ? { description: description.length > 200 ? `${description.slice(0, 199)}…` : description }
      : {}),
    stars: Number.isFinite(entry.stars) ? entry.stars : 0,
    ...(typeof entry.language === "string" ? { language: entry.language } : {}),
    category: categories.includes(COLIN)
      ? COLIN
      : (CATEGORIES.find((category) => categories.includes(category)) ?? "Dev tools"),
  };
}

/** Every valid project once, most stars first. */
export function normalizeFeed(feed) {
  if (!Array.isArray(feed?.projects)) throw new Error("no projects list in the response");
  const byRepo = new Map();
  for (const entry of feed.projects) {
    const project = normalizeProject(entry);
    const key = project?.repo.toLowerCase();
    if (project && !byRepo.has(key)) byRepo.set(key, project);
  }
  return [...byRepo.values()].sort(
    (a, b) => b.stars - a.stars || a.repo.localeCompare(b.repo, "en"),
  );
}

async function main() {
  let projects;
  let updated;
  try {
    const response = await fetch(FEED_URL, {
      headers: { accept: "application/json", "user-agent": "tokenrelay-open-source-sync/1.0" },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const feed = await response.json();
    projects = normalizeFeed(feed);
    updated = /^\d{4}-\d{2}-\d{2}$/.test(feed.updated) ? feed.updated : undefined;
    if (projects.length === 0) throw new Error("the list is empty");
  } catch (error) {
    console.error(`::error::colinslist: ${error.message}; leaving the existing file untouched`);
    process.exit(1);
  }
  const output = { source: "https://colinslist.org/open-source", updated, projects };
  await writeFile(OUT, `${JSON.stringify(output, null, 2)}\n`);
  console.log(`${projects.length} projects → ${path.relative(ROOT, OUT)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
