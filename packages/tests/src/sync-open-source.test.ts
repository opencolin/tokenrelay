import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

// scripts/sync-open-source.mjs is plain JS outside the workspace packages.
const script = await import(
  pathToFileURL(path.resolve(import.meta.dirname, "../../../scripts/sync-open-source.mjs")).href
);

const sample = {
  repo: "acme/tool",
  description: "  A   tool ",
  stars: 1200,
  language: "Go",
  license: "MIT",
  categories: ["Dev tools", "CLI", "MCP"],
};

describe("sync-open-source", () => {
  it("keeps the fields the site shows, under the narrowest category", () => {
    expect(script.normalizeProject(sample)).toEqual({
      repo: "acme/tool",
      description: "A tool",
      stars: 1200,
      language: "Go",
      category: "MCP",
    });
  });

  it("keeps Colin's projects together whatever else they are", () => {
    const entry = { ...sample, categories: ["MCP", "Colin's projects"] };
    expect(script.normalizeProject(entry).category).toBe("Colin's projects");
  });

  it("drops entries whose repo is not a plain owner/name", () => {
    for (const repo of [
      "acme",
      "acme/tool/../x",
      "javascript:alert(1)",
      'a/b"onclick',
      undefined,
    ]) {
      expect(script.normalizeProject({ ...sample, repo })).toBeNull();
    }
  });

  it("drops Replit's placeholder description", () => {
    const description = "Repository for https://replit.com/@acme/tool";
    expect(script.normalizeProject({ ...sample, description })).not.toHaveProperty("description");
  });

  it("lists each repo once, most stars first, and rejects a response without a list", () => {
    const feed = {
      projects: [
        { ...sample, repo: "a/small", stars: 1 },
        sample,
        { ...sample, repo: "ACME/Tool" },
      ],
    };
    expect(script.normalizeFeed(feed).map((p: { repo: string }) => p.repo)).toEqual([
      "acme/tool",
      "a/small",
    ]);
    expect(() => script.normalizeFeed({})).toThrow();
  });
});

describe("colin-projects.json", () => {
  it("has full links and lists each project once", () => {
    const file = path.resolve(import.meta.dirname, "../../../site/src/data/colin-projects.json");
    const projects: { name: string; url: string; repo?: string }[] = JSON.parse(
      readFileSync(file, "utf8"),
    );
    for (const project of projects) {
      expect(project.url).toMatch(/^https:\/\//);
      if (project.repo) expect(project.repo).toMatch(/^https:\/\/github\.com\/[^/]+\/[^/]+$/);
    }
    const links = projects.map((project) => (project.repo ?? project.url).toLowerCase());
    expect(new Set(links).size).toBe(links.length);
  });
});
