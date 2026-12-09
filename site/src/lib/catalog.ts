// The catalog behind /projects, shared by the page and the MCP endpoint
// (site/src/lib/mcp.ts). It merges:
//  - site/src/data/directory.json: community projects, partner integrations
//    and library resources (scripts/import-directory.mjs)
//  - site/src/data/hackathon-projects.json: projects from hackathon sites,
//    refreshed on a schedule (scripts/sync-projects.mjs)
//  - site/src/showcase/projects/*.json: community submissions, one JSON file
//    per project, added by pull request (see site/src/showcase/README.md)

import directory from "../data/directory.json";
import hackathonJson from "../data/hackathon-projects.json";
import useCaseData from "../data/project-use-cases.json";

export type Kind = "project" | "integration" | "library" | "cookbook";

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

export function buildItems(): Item[] {
  const items = [...(directory.items as Item[])];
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

  // Featured first, then by GitHub stars, then alphabetically.
  return items.sort(
    (a, b) =>
      Number(b.featured ?? false) - Number(a.featured ?? false) ||
      (b.stars ?? 0) - (a.stars ?? 0) ||
      a.title.localeCompare(b.title, "en", { sensitivity: "base" }),
  );
}

export const allItems = buildItems();

export const hackathonData = hackathonJson;
