#!/usr/bin/env node
// Imports the builder directory into site/src/data/directory.json: community
// projects, partner integrations and library resources, the three lists shown
// together on /projects.
//
//   node scripts/import-directory.mjs
//
// The source is the static devsite snapshot published from
// opencolin/nebius-ecosystem-cookbook. It is a snapshot, so this is run by
// hand when that snapshot is rebuilt, not on a schedule. Each page embeds its
// data as JSON in a __NEXT_DATA__ script tag; project links (repo, demo) live
// on the per-project pages, so those are fetched too.

import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "site/src/data/directory.json");
const BASE = "https://opencolin.github.io/nebius-ecosystem-cookbook/devsite";
const CONCURRENCY = 8;
// Left out on purpose: Bright Data competes with Tavily, a partner of this site.
const EXCLUDED = /bright\s*data/i;

const HACKATHONS = { robotics: "Robotics hackathon", jetbrains: "JetBrains hackathon" };
const PRODUCTS = {
  tokenfactory: "Token Factory",
  "token-factory": "Token Factory",
  aicloud: "AI Cloud",
  "ai-cloud": "AI Cloud",
  tavily: "Tavily",
  openclaw: "OpenClaw",
  soperator: "Soperator",
  kubernetes: "Kubernetes",
  serverless: "Serverless",
};
const LIBRARY_TYPES = {
  REPO: "Repo",
  BLOG: "Blog",
  VIDEO: "Video",
  DOCS: "Docs",
  WORKSHOP: "Workshop",
  PLAYLIST: "Playlist",
};

async function pageProps(url, attempts = 3) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const html = await response.text();
      const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
      if (!match) throw new Error("no __NEXT_DATA__");
      return JSON.parse(match[1]).props.pageProps;
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
  throw new Error(`${url}: ${lastError?.message ?? lastError}`);
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await fn(items[index], index);
      }
    }),
  );
  return results;
}

function clip(text, max) {
  if (typeof text !== "string") return undefined;
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return undefined;
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

function link(value) {
  return typeof value === "string" && /^https?:\/\//.test(value) ? value : undefined;
}

function products(list) {
  const seen = new Set();
  for (const id of Array.isArray(list) ? list : []) seen.add(PRODUCTS[id] ?? id);
  return [...seen];
}

function titleCase(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1).toLowerCase() : undefined;
}

async function main() {
  const [ecosystem, library] = await Promise.all([
    pageProps(`${BASE}/ecosystem.html`),
    pageProps(`${BASE}/library.html`),
  ]);

  const details = await mapLimit(ecosystem.projects, CONCURRENCY, async (project) => {
    try {
      return (await pageProps(`${BASE}/apps/${project.slug}.html`)).project ?? project;
    } catch (error) {
      console.warn(`project ${project.slug}: ${error.message}; keeping the listing fields`);
      return project;
    }
  });

  const items = [];

  for (const project of details) {
    const url = link(project.repo_url) ?? link(project.demo_url);
    if (!project.title || !url) continue;
    items.push({
      id: `project:${project.slug}`,
      kind: "project",
      title: clip(project.title, 120),
      summary: clip(project.tagline ?? project.description, 240),
      url,
      demo: link(project.repo_url) ? link(project.demo_url) : undefined,
      author: clip(project.builder_handle, 60),
      hackathon: HACKATHONS[project.hackathon],
      award: project.award ?? undefined,
      stars: typeof project.stars === "number" && project.stars > 0 ? project.stars : undefined,
      featured: project.featured === true ? true : undefined,
      products: products(project.product_focus),
      tags: (project.tags ?? []).filter((t) => typeof t === "string" && t !== "hackathon"),
    });
  }

  for (const partner of ecosystem.partners) {
    if (!partner.name || !link(partner.docsUrl)) continue;
    items.push({
      id: `integration:${partner.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      kind: "integration",
      title: clip(partner.name, 120),
      summary: clip(partner.blurb, 240),
      url: partner.docsUrl,
      category: clip(partner.category, 40),
      products: products(partner.products),
      tags: [],
    });
  }

  for (const entry of library.entries) {
    if (!entry.title || !link(entry.external_url)) continue;
    items.push({
      id: `library:${entry.slug}`,
      kind: "library",
      title: clip(entry.title, 160),
      summary: clip(entry.blurb, 240),
      url: entry.external_url,
      type: LIBRARY_TYPES[entry.type] ?? titleCase(entry.type),
      level: titleCase(entry.level),
      official: entry.is_official === true ? true : undefined,
      products: products(entry.product_focus),
      tags: [],
    });
  }

  const counts = {};
  for (let i = items.length - 1; i >= 0; i--) {
    if (EXCLUDED.test(JSON.stringify(items[i]))) items.splice(i, 1);
  }
  // The same partner can appear once per product (Token Factory and Tavily),
  // so make ids unique: the page uses them as list keys.
  const seen = new Map();
  for (const item of items) {
    const n = (seen.get(item.id) ?? 0) + 1;
    seen.set(item.id, n);
    if (n > 1) item.id = `${item.id}-${n}`;
  }
  for (const item of items) counts[item.kind] = (counts[item.kind] ?? 0) + 1;
  console.log(counts);

  await mkdir(path.dirname(OUT), { recursive: true });
  await writeFile(OUT, `${JSON.stringify({ importedAt: new Date().toISOString(), items })}\n`);
  console.log(`${items.length} items → ${path.relative(ROOT, OUT)}`);
}

await main();
