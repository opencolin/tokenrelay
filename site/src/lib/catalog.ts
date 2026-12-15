// The catalog behind /projects, shared by the page and the MCP endpoint
// (site/src/lib/mcp.ts). It merges:
//  - site/src/data/directory.json: community projects, partner integrations
//    and library resources (scripts/import-directory.mjs)
//  - site/src/data/hackathon-projects.json: projects from hackathon sites,
//    refreshed on a schedule (scripts/sync-projects.mjs)
//  - site/src/showcase/projects/*.json: community submissions, one JSON file
//    per project, added by pull request (see site/src/showcase/README.md)
//  - site/src/data/colin-projects.json: the site author's own projects, in
//    display order, edited by hand
//  - site/src/data/open-source-projects.json: the open source list on
//    colinslist, with star counts (scripts/sync-open-source.mjs)

import colinProjects from "../data/colin-projects.json";
import directory from "../data/directory.json";
import hackathonJson from "../data/hackathon-projects.json";
import openSource from "../data/open-source-projects.json";
import useCaseData from "../data/project-use-cases.json";

export type Kind = "project" | "integration" | "library" | "cookbook" | "opensource";

export type Item = {
  id: string;
  kind: Kind;
  title: string;
  summary?: string;
  url: string;
  demo?: string;
  repo?: string;
  author?: string;
  hackathon?: string;
  useCase?: string;
  award?: string;
  stars?: number;
  featured?: boolean;
  category?: string;
  stack?: string;
  type?: string;
  level?: string;
  official?: boolean;
  teamSize?: number;
  emoji?: string;
  /** Position among the site author's own projects; unset for everyone else's. */
  colin?: number;
  products: string[];
  tags: string[];
};

type HackathonProject = {
  slug: string;
  title: string;
  tagline?: string;
  url?: string;
  video?: string;
  repo?: string;
  track?: string;
  teamSize?: number;
};

type Submission = {
  name: string;
  description: string;
  url: string;
  author: string;
  emoji?: string;
  tags: string[];
};

const submissions = Object.values(
  import.meta.glob("../showcase/projects/*.json", { eager: true }) as Record<
    string,
    { default: Submission }
  >,
).map((m) => m.default);

// Hackathon projects are grouped by what they are for, not where they were
// built. site/src/data/project-use-cases.json maps "<hackathon id>:<slug>" to a
// use case; a project that is not in the map yet lands in "More projects".
export const useCases = useCaseData.useCases;
const useCaseOf = useCaseData.projects as Record<string, string>;
export const OTHER_USE_CASE = "other";

type ColinProject = {
  name: string;
  description: string;
  url: string;
  repo?: string;
  emoji?: string;
};

type OpenSourceProject = {
  repo: string;
  description?: string;
  stars: number;
  language?: string;
  category: string;
};

const COLIN = "Colin's projects";

/** "owner/name" in lower case for a GitHub repository URL, else undefined. */
function repoKey(url: string | undefined) {
  return url?.match(/^https:\/\/github\.com\/([^/]+\/[^/#?]+?)(?:\.git)?\/?$/)?.[1]?.toLowerCase();
}

/**
 * Adds the author's own projects and the open source list. A repository that
 * already has an entry keeps it: for one of the author's own it is also marked
 * as theirs, so nothing is listed twice.
 */
function addOpenSource(items: Item[]) {
  const byRepo = new Map<string, Item>();
  for (const item of items) {
    for (const key of [repoKey(item.url), repoKey(item.repo)]) {
      if (key && !byRepo.has(key)) byRepo.set(key, item);
    }
  }
  const starred = openSource.projects as OpenSourceProject[];
  const starsOf = new Map(starred.map((p) => [p.repo.toLowerCase(), p.stars]));
  let order = 0;

  const addColin = (project: ColinProject) => {
    const key = repoKey(project.repo) ?? repoKey(project.url);
    const existing = key ? byRepo.get(key) : undefined;
    if (existing) {
      existing.colin ??= order++;
      return;
    }
    const owner = key?.split("/")[0] ?? "opencolin";
    const item: Item = {
      id: `colin:${key ?? project.url}`,
      kind: "project",
      title: project.name,
      summary: project.description || undefined,
      url: project.url,
      repo: project.repo,
      author: owner === "dablclub" ? "Dablclub" : owner === "luxorlabs" ? "LuxorLabs" : owner,
      stars: key ? starsOf.get(key) : undefined,
      emoji: project.emoji ?? "📦",
      colin: order++,
      products: [],
      tags: [],
    };
    items.push(item);
    if (key) byRepo.set(key, item);
  };

  for (const project of colinProjects as ColinProject[]) addColin(project);

  for (const project of starred) {
    const url = `https://github.com/${project.repo}`;
    const [owner = "", name = project.repo] = project.repo.split("/");
    if (project.category === COLIN) {
      addColin({ name, description: project.description ?? "", url });
      continue;
    }
    if (byRepo.has(project.repo.toLowerCase())) continue;
    items.push({
      id: `opensource:${project.repo}`,
      kind: "opensource",
      title: name,
      summary: project.description,
      url,
      author: owner,
      category: project.category,
      stack: project.language,
      stars: project.stars,
      products: [],
      tags: [],
    });
  }
}

export function buildItems(): Item[] {
  const items = (directory.items as Item[]).map((item) => ({ ...item }));
  const titles = new Set(items.map((item) => item.title.toLowerCase()));

  for (const hackathon of hackathonJson.hackathons) {
    for (const project of hackathon.projects as HackathonProject[]) {
      const url = project.url ?? project.repo ?? project.video;
      // A project already in the directory keeps its directory entry.
      if (!url || titles.has(project.title.toLowerCase())) continue;
      items.push({
        id: `${hackathon.id}:${project.slug}`,
        kind: "project",
        title: project.title,
        summary: project.tagline,
        url,
        demo: project.video && project.video !== url ? project.video : undefined,
        repo: project.repo && project.repo !== url ? project.repo : undefined,
        hackathon: hackathon.name,
        useCase: useCaseOf[`${hackathon.id}:${project.slug}`] ?? OTHER_USE_CASE,
        teamSize: project.teamSize,
        products: [],
        tags: project.track ? [project.track.toLowerCase()] : [],
      });
    }
  }

  for (const project of submissions) {
    if (titles.has(project.name.toLowerCase())) continue;
    titles.add(project.name.toLowerCase());
    items.push({
      id: `submission:${project.url}`,
      kind: "project",
      title: project.name,
      summary: project.description,
      url: project.url,
      author: project.author,
      emoji: project.emoji,
      products: [],
      tags: project.tags ?? [],
    });
  }

  addOpenSource(items);

  // Featured first, then by GitHub stars, then alphabetically. The general open
  // source list goes last: its star counts would bury everything else.
  return items.sort(
    (a, b) =>
      Number(a.kind === "opensource") - Number(b.kind === "opensource") ||
      Number(b.featured ?? false) - Number(a.featured ?? false) ||
      (b.stars ?? 0) - (a.stars ?? 0) ||
      a.title.localeCompare(b.title, "en", { sensitivity: "base" }),
  );
}

export const allItems = buildItems();

export const hackathonData = hackathonJson;
