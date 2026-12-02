#!/usr/bin/env node
/**
 * Regenerate packages/models/src/catalog-snapshot.ts from the live Nebius
 * Token Factory catalog (`GET /v1/models?verbose=true`).
 *
 * The snapshot is only the OFFLINE fallback: at runtime Token Relay fetches the
 * live catalog, so every model Nebius serves is available without a release.
 * Refresh the snapshot whenever Nebius adds or retires models so offline
 * installs and the test fixtures match what is actually served.
 *
 * Usage:
 *   NEBIUS_API_KEY=... node scripts/refresh-catalog-snapshot.mjs
 */

import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE_URL = process.env.NEBIUS_BASE_URL ?? "https://api.tokenfactory.nebius.com/v1";
const apiKey = process.env.NEBIUS_API_KEY;
if (!apiKey) {
  console.error("NEBIUS_API_KEY is not set. Export it and re-run.");
  process.exit(1);
}

const res = await fetch(`${BASE_URL}/models?verbose=true`, {
  headers: { Authorization: `Bearer ${apiKey}` },
});
if (!res.ok) {
  console.error(`GET /models?verbose=true failed: ${res.status} ${await res.text()}`);
  process.exit(1);
}
const body = await res.json();
const rows = (Array.isArray(body?.data) ? body.data : [])
  .filter((m) => typeof m?.id === "string")
  .sort((a, b) => a.id.localeCompare(b.id))
  .map((m) => ({
    id: m.id,
    name: m.name ?? m.id,
    description: m.description ?? null,
    context_length: m.context_length ?? null,
    architecture: { modality: m.architecture?.modality ?? "text->text" },
    pricing: {
      prompt: String(m.pricing?.prompt ?? "0"),
      completion: String(m.pricing?.completion ?? "0"),
      input_cache_read: String(m.pricing?.input_cache_read ?? "0"),
      image: String(m.pricing?.image ?? "0"),
    },
  }));
if (rows.length === 0) {
  console.error("Live catalog returned no models; snapshot left unchanged.");
  process.exit(1);
}

const today = new Date().toISOString().slice(0, 10);
const out = `/**
 * Offline fallback copy of the live Nebius Token Factory catalog
 * (\`GET /v1/models?verbose=true\`), captured ${today} by
 * scripts/refresh-catalog-snapshot.mjs. Do not hand-edit: re-run the script.
 */

import type { NebiusApiModel } from "./index.js";

export const CATALOG_SNAPSHOT: readonly NebiusApiModel[] = ${JSON.stringify(rows, null, 2)};
`;

const target = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../packages/models/src/catalog-snapshot.ts",
);
await writeFile(target, out);
console.log(`Wrote ${rows.length} models to ${path.relative(process.cwd(), target)}`);
