#!/usr/bin/env node
// Adds the Lightsage agent-tracking middleware to a finished site build.
//
// Nitro writes the site as Build Output API files (.vercel/output), where a
// middleware is a function folder plus a route that points at it. This script
// bundles site/middleware/agent-tracking.ts into that folder and puts the
// route first, so it runs before static files are served.
//
// Usage: node scripts/add-agent-tracking.mjs [output-dir]

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const MIDDLEWARE_NAME = "_middleware";

// Pages, skill.md, llms.txt and install.sh are tracked. Left out: the
// dashboard and API, build assets, and the two files every installed CLI
// polls for updates (latest.json, tokenrelay.js).
export const MIDDLEWARE_SRC =
  "^/(?!api/|dashboard|assets/|_build/|latest\\.json$|tokenrelay\\.js$|.*\\.(?:js|mjs|css|map|json|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf)$).*$";

export function withMiddlewareRoute(config) {
  const routes = (config.routes ?? []).filter((route) => route.middlewarePath !== MIDDLEWARE_NAME);
  return {
    ...config,
    routes: [{ src: MIDDLEWARE_SRC, middlewarePath: MIDDLEWARE_NAME, continue: true }, ...routes],
  };
}

function main() {
  const outputDir = resolve(process.argv[2] ?? join(ROOT, ".vercel/output"));
  const funcDir = join(outputDir, "functions", `${MIDDLEWARE_NAME}.func`);
  mkdirSync(funcDir, { recursive: true });

  execFileSync(
    "bun",
    [
      "build",
      join(ROOT, "site/middleware/agent-tracking.ts"),
      "--target=browser",
      "--format=esm",
      "--minify",
      `--outfile=${join(funcDir, "index.js")}`,
    ],
    { stdio: "inherit", cwd: join(ROOT, "site") },
  );
  writeFileSync(
    join(funcDir, ".vc-config.json"),
    `${JSON.stringify({ runtime: "edge", entrypoint: "index.js" }, null, 2)}\n`,
  );

  const configPath = join(outputDir, "config.json");
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  writeFileSync(configPath, `${JSON.stringify(withMiddlewareRoute(config), null, 2)}\n`);
  console.log(`agent tracking: middleware added to ${outputDir}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
