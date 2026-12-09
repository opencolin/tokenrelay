#!/usr/bin/env node
// Serves the Nebius-only homepage at "/" on nebius.tokenrelay.sh.
//
// A rewrite in vercel.json cannot do this: Vercel serves a matching static
// file (index.html) before it looks at rewrites. A route placed ahead of the
// filesystem step in the Build Output API config runs first.
//
// Usage: node scripts/add-edition-routes.mjs [output-dir]

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const NEBIUS_HOST = "nebius.tokenrelay.sh";
const NEBIUS_HOME_DEST = "/nebius";

export function withEditionRoutes(config) {
  const routes = (config.routes ?? []).filter(
    (route) => !(route.dest === NEBIUS_HOME_DEST && route.src === "^/$"),
  );
  return {
    ...config,
    routes: [
      { src: "^/$", has: [{ type: "host", value: NEBIUS_HOST }], dest: NEBIUS_HOME_DEST },
      ...routes,
    ],
  };
}

function main() {
  const outputDir = resolve(process.argv[2] ?? join(ROOT, ".vercel/output"));
  const configPath = join(outputDir, "config.json");
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  writeFileSync(configPath, `${JSON.stringify(withEditionRoutes(config), null, 2)}\n`);
  console.log(`edition routes: ${NEBIUS_HOST} home added to ${outputDir}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
