#!/usr/bin/env node
// Serves each host edition's own homepage at "/": the builder hub on
// nebius.tokenrelay.sh and the AIsa page on aisa.tokenrelay.sh.
//
// A rewrite in vercel.json cannot do this: Vercel serves a matching static
// file (index.html) before it looks at rewrites. A route placed ahead of the
// filesystem step in the Build Output API config runs first.
//
// Keep in step with site/src/lib/edition.ts.
//
// Usage: node scripts/add-edition-routes.mjs [output-dir]

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const EDITION_HOMES = [
  { host: "nebius.tokenrelay.sh", dest: "/nebius" },
  { host: "aisa.tokenrelay.sh", dest: "/aisa" },
];

export function withEditionRoutes(config) {
  const dests = new Set(EDITION_HOMES.map((home) => home.dest));
  const routes = (config.routes ?? []).filter(
    (route) => !(route.src === "^/$" && dests.has(route.dest)),
  );
  return {
    ...config,
    routes: [
      ...EDITION_HOMES.map(({ host, dest }) => ({
        src: "^/$",
        has: [{ type: "host", value: host }],
        dest,
      })),
      ...routes,
    ],
  };
}

function main() {
  const outputDir = resolve(process.argv[2] ?? join(ROOT, ".vercel/output"));
  const configPath = join(outputDir, "config.json");
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  writeFileSync(configPath, `${JSON.stringify(withEditionRoutes(config), null, 2)}\n`);
  console.log(`edition routes: ${EDITION_HOMES.length} host homepages added to ${outputDir}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
