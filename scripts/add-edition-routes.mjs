#!/usr/bin/env node
// Serves the pages that differ by host at their public address:
//
// - "/" is the builder hub on nebius.tokenrelay.sh, the AIsa page on
//   aisa.tokenrelay.sh and the TrustedRouter page on trusted.tokenrelay.sh.
// - "/events" is the Bay Area builder calendar on every host except
//   nebius.tokenrelay.sh, which keeps the Nebius and Tavily list.
// - "/projects" on nebius.tokenrelay.sh leaves out the general open source list.
//
// A rewrite in vercel.json cannot do this: Vercel serves a matching static
// file (index.html, events.html) before it looks at rewrites. A route placed
// ahead of the filesystem step in the Build Output API config runs first.
//
// Keep in step with site/src/lib/edition.ts.
//
// Usage: node scripts/add-edition-routes.mjs [output-dir]

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const NEBIUS_HOST = "nebius.tokenrelay.sh";
const host = (value) => [{ type: "host", value }];

export const EDITION_ROUTES = [
  { src: "^/$", has: host(NEBIUS_HOST), dest: "/nebius" },
  { src: "^/$", has: host("aisa.tokenrelay.sh"), dest: "/aisa" },
  { src: "^/$", has: host("trusted.tokenrelay.sh"), dest: "/trusted" },
  { src: "^/events/?$", missing: host(NEBIUS_HOST), dest: "/builder-events" },
  { src: "^/projects/?$", has: host(NEBIUS_HOST), dest: "/nebius-projects" },
];

export function withEditionRoutes(config) {
  const dests = new Set(EDITION_ROUTES.map((route) => route.dest));
  const sources = new Set(EDITION_ROUTES.map((route) => route.src));
  const routes = (config.routes ?? []).filter(
    (route) => !(sources.has(route.src) && dests.has(route.dest)),
  );
  return { ...config, routes: [...EDITION_ROUTES, ...routes] };
}

function main() {
  const outputDir = resolve(process.argv[2] ?? join(ROOT, ".vercel/output"));
  const configPath = join(outputDir, "config.json");
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  writeFileSync(configPath, `${JSON.stringify(withEditionRoutes(config), null, 2)}\n`);
  console.log(`edition routes: ${EDITION_ROUTES.length} host routes added to ${outputDir}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
