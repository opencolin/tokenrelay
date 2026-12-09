import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowUpRight, githubUrl, SiteFooter, SiteNav } from "../components/SiteChrome";
import directory from "../data/directory.json";
import hackathonData from "../data/hackathon-projects.json";
import useCaseData from "../data/project-use-cases.json";

// One searchable list of everything builders have made or can build with:
//  - site/src/data/directory.json: community projects, partner integrations
//    and library resources (scripts/import-directory.mjs)
//  - site/src/data/hackathon-projects.json: projects from hackathon sites,
//    refreshed on a schedule (scripts/sync-projects.mjs)
//  - site/src/showcase/projects/*.json: community submissions, one JSON file
//    per project, added by pull request (see site/src/showcase/README.md)
//
// The layout follows an example picker: small section labels over a dense grid
// of icon-led cards. The icon is the only colour on a card; everything else is
// a name, a short description and one quiet line of details.

type Kind = "project" | "integration" | "library" | "cookbook";

type Item = {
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

const submitUrl = `${githubUrl}/new/main/site/src/showcase/projects`;
const submitHowToUrl = `${githubUrl}/blob/main/site/src/showcase/README.md`;

// Hackathon projects are grouped by what they are for, not where they were
// built. site/src/data/project-use-cases.json maps "<hackathon id>:<slug>" to a
// use case; a project that is not in the map yet lands in "More projects".
const useCases = useCaseData.useCases;
const useCaseOf = useCaseData.projects as Record<string, string>;
const OTHER_USE_CASE = "other";

function buildItems(): Item[] {
  const items = [...(directory.items as Item[])];
  const titles = new Set(items.map((item) => item.title.toLowerCase()));

  for (const hackathon of hackathonData.hackathons) {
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

const allItems = buildItems();

/* ---------------------------------------------------------------- icons -- */

const formatEmoji: Record<string, string> = {
  Blog: "📝",
  Video: "🎬",
  Playlist: "🎬",
  Docs: "📚",
  Workshop: "🛠️",
  Repo: "📦",
};

const categoryEmoji: Record<string, string> = {
  agents: "🤖",
  nocode: "🧩",
  coding: "💻",
  tooling: "🔧",
  orchestration: "🎛️",
  router: "🔀",
  inference: "⚡",
  search: "🔎",
  iac: "🏗️",
  observability: "📈",
  training: "🏋️",
  mlops: "🚀",
};

// Cookbook recipes are grouped by category; the icon follows the category so a
// screenful of official recipes stays scannable instead of one repeated mark.
const cookbookEmoji: Record<string, string> = {
  agents: "🤖",
  apps: "📦",
  rag: "🔎",
  "tool-calling": "🛠️",
  api: "🔌",
  models: "🧠",
  integrations: "🧩",
  coding: "💻",
  evaluations: "📊",
  "post-training": "🏋️",
  distillation: "⚗️",
  lora: "🧬",
  fun: "🎨",
  data: "🗄️",
  workshops: "🎓",
  "office-hours": "🎧",
  community: "👥",
  notebooks: "📓",
};

const useCaseEmoji = new Map(useCases.map((u) => [u.id, u.emoji]));

/** The emoji shown when an item has no image, or its image fails to load. */
function emojiFor(item: Item) {
  if (item.emoji) return item.emoji;
  if (item.kind === "cookbook") return cookbookEmoji[item.category ?? ""] ?? "🍳";
  if (item.kind === "library") return formatEmoji[item.type ?? ""] ?? "📄";
  if (item.kind === "integration") return categoryEmoji[item.category ?? ""] ?? "🔌";
  if (item.hackathon) return useCaseEmoji.get(item.useCase ?? "") ?? "🏁";
  return "🚀";
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return undefined;
  }
}

// A favicon only identifies an integration when that integration is the only
// one linking to the host. Shared hosts (Nebius or Tavily docs pages about
// many different partners) would put one partner's mark on another's card.
const integrationHostCounts = new Map<string, number>();
for (const item of allItems) {
  const host = item.kind === "integration" ? hostOf(item.url) : undefined;
  if (host) integrationHostCounts.set(host, (integrationHostCounts.get(host) ?? 0) + 1);
}

/**
 * A real image for the item where one exists: the repo owner's GitHub avatar
 * for a project on GitHub, or the partner site's favicon for an integration.
 * Library entries keep their format emoji, since the repo owner or host is
 * rarely who the resource is about.
 */
function imageFor(item: Item): string | undefined {
  if (item.kind === "project") {
    for (const link of [item.url, item.repo]) {
      const owner = link?.match(/^https:\/\/github\.com\/([A-Za-z0-9-]+)(\/|$)/)?.[1];
      if (owner) return `https://github.com/${owner}.png?size=96`;
    }
    return undefined;
  }
  if (item.kind !== "integration") return undefined;
  const host = hostOf(item.url);
  if (!host || integrationHostCounts.get(host) !== 1) return undefined;
  if (host === "github.com") return undefined;
  return `https://www.google.com/s2/favicons?domain=${host}&sz=64`;
}

/* ------------------------------------------------------------- sections -- */

type GroupId =
  | "featured"
  | "hackathons"
  | "cookbook"
  | "community"
  | "integrations"
  | "academy"
  | "blogs"
  | "videos"
  | "docs"
  | "tavily";

type Section = { id: string; group: GroupId; label: string; items: Item[] };

const groups: { id: GroupId; label: string }[] = [
  { id: "featured", label: "Featured" },
  { id: "hackathons", label: "Hackathons" },
  { id: "cookbook", label: "Cookbook" },
  { id: "community", label: "Community" },
  { id: "integrations", label: "Integrations" },
  { id: "academy", label: "Academy" },
  { id: "blogs", label: "Blogs" },
  { id: "videos", label: "Videos" },
  { id: "docs", label: "Docs" },
  { id: "tavily", label: "Tavily" },
];

// Official Token Factory Cookbook recipes, grouped like the cookbook's own
// "Browse recipes" index. Only categories that have recipes render.
const cookbookCategories: [key: string, label: string][] = [
  ["agents", "Agents"],
  ["apps", "Applications"],
  ["rag", "Retrieval & RAG"],
  ["tool-calling", "Tool calling"],
  ["api", "APIs & SDKs"],
  ["models", "Model guides"],
  ["integrations", "Integrations"],
  ["coding", "Coding agents"],
  ["evaluations", "Evaluation"],
  ["post-training", "Post-training"],
  ["distillation", "Distillation"],
  ["lora", "LoRA"],
  ["fun", "Vision & creative"],
  ["data", "Data"],
  ["workshops", "Workshops"],
  ["office-hours", "Office hours"],
  ["community", "Community"],
  ["notebooks", "Notebooks"],
];

// Tavily is a cross-cutting partner tag, not a content type: an item belongs to
// it when Tavily appears anywhere in its text (title, summary, tech stack, …).
function isTavily(item: Item) {
  return [
    item.title,
    item.summary,
    item.author,
    item.category,
    item.stack,
    item.url,
    ...item.products,
    ...item.tags,
  ]
    .join(" ")
    .toLowerCase()
    .includes("tavily");
}

function buildSections(items: Item[]): Section[] {
  const sections: Section[] = [];
  const add = (id: string, group: GroupId, label: string, list: Item[]) => {
    if (list.length > 0) sections.push({ id, group, label, items: list });
  };

  add(
    "featured",
    "featured",
    "Featured",
    items.filter((i) => i.featured),
  );

  // Hackathon projects, by use case. Winners lead their section.
  const built = items.filter((i) => i.kind === "project" && i.hackathon);
  for (const useCase of [...useCases, { id: OTHER_USE_CASE, label: "More projects" }]) {
    const list = built
      .filter((i) => i.useCase === useCase.id)
      .sort((a, b) => Number(Boolean(b.award)) - Number(Boolean(a.award)));
    add(`use-case:${useCase.id}`, "hackathons", useCase.label, list);
  }

  // Cookbook: official recipes by category, then reference repos and cookbooks.
  for (const [key, label] of cookbookCategories) {
    add(
      `cookbook:${key}`,
      "cookbook",
      label,
      items.filter((i) => i.kind === "cookbook" && (i.category ?? "") === key),
    );
  }
  add(
    "cookbook:repos",
    "cookbook",
    "Reference repos & cookbooks",
    items.filter((i) => i.kind === "library" && i.type === "Repo"),
  );

  add(
    "community",
    "community",
    "Community projects",
    items.filter((i) => i.kind === "project" && !i.hackathon),
  );
  add(
    "integrations",
    "integrations",
    "Integrations",
    items.filter((i) => i.kind === "integration"),
  );
  add(
    "academy",
    "academy",
    "Academy",
    items.filter((i) => i.kind === "library" && i.type === "Workshop"),
  );
  add(
    "blogs",
    "blogs",
    "Blog posts",
    items.filter((i) => i.kind === "library" && i.type === "Blog"),
  );
  add(
    "videos",
    "videos",
    "Videos",
    items.filter((i) => i.kind === "library" && (i.type === "Video" || i.type === "Playlist")),
  );
  add(
    "docs",
    "docs",
    "Docs",
    items.filter((i) => i.kind === "library" && i.type === "Docs"),
  );

  return sections;
}

const allSections = buildSections(allItems);

// Tavily spans every kind, so it is filtered live rather than built into the
// section list (which would duplicate its items throughout the overview).
const tavilyItems = allItems.filter(isTavily);
const tavilySections: Section[] = (
  [
    ["tavily:projects", "Projects", (i: Item) => i.kind === "project"],
    ["tavily:cookbook", "Cookbook recipes", (i: Item) => i.kind === "cookbook"],
    ["tavily:integrations", "Integrations", (i: Item) => i.kind === "integration"],
    ["tavily:library", "Guides & resources", (i: Item) => i.kind === "library"],
  ] as const
)
  .map(([id, label, pred]) => ({
    id,
    group: "tavily" as GroupId,
    label,
    items: tavilyItems.filter(pred),
  }))
  .filter((s) => s.items.length > 0);

function inGroup(item: Item, group: GroupId) {
  if (group === "tavily") return isTavily(item);
  return allSections.some((s) => s.group === group && s.items.includes(item));
}

const groupCounts = new Map(
  groups.map((g) => [g.id, allItems.filter((item) => inGroup(item, g.id)).length]),
);

// The overview collapses the cookbook's many category sections into one; the
// per-category breakdown appears when the Cookbook chip is selected.
function sectionsForView(group: GroupId | null): Section[] {
  if (group === "tavily") return tavilySections;
  if (group) return allSections.filter((s) => s.group === group);
  const out: Section[] = [];
  let cookbookDone = false;
  for (const s of allSections) {
    if (s.group === "cookbook") {
      if (!cookbookDone) {
        out.push({
          id: "cookbook:all",
          group: "cookbook",
          label: "Cookbook",
          items: allItems.filter((i) => inGroup(i, "cookbook")),
        });
        cookbookDone = true;
      }
      continue;
    }
    out.push(s);
  }
  return out;
}

const searchIndex = new Map(
  allItems.map((item) => [
    item.id,
    [
      item.title,
      item.summary,
      item.author,
      item.hackathon,
      item.category,
      item.stack,
      item.type,
      item.level,
      item.award,
      ...item.products,
      ...item.tags,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase(),
  ]),
);

// Two rows of the widest grid; a section longer than this starts collapsed.
const PREVIEW = 8;
const SEARCH_PAGE = 96;

function formatStars(stars: number) {
  return stars >= 1000 ? `${(stars / 1000).toFixed(stars >= 10_000 ? 0 : 1)}k` : String(stars);
}

/** Query strings from older links and the redirects in vercel.json. */
function groupFromParams(params: URLSearchParams): GroupId | null {
  const wanted = params.get("group");
  if (groups.some((g) => g.id === wanted)) return wanted as GroupId;
  if (params.get("format")?.toLowerCase() === "workshop") return "academy";
  const kind = params.get("kind");
  if (kind === "integration") return "integrations";
  if (kind === "project") return "community";
  return null;
}

export const Route = createFileRoute("/projects")({
  head: () => ({
    meta: [
      { title: "Projects - Compute Cafe" },
      {
        name: "description",
        content:
          "One searchable list of Token Factory Cookbook recipes, community projects, hackathon builds, partner integrations and learning resources for building on Nebius.",
      },
    ],
  }),
  component: Projects,
});

function Projects() {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<GroupId | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [limit, setLimit] = useState(SEARCH_PAGE);

  // Links such as /projects?group=workshops or /projects?q=rag open with the
  // filter applied. Read after mount so the prerendered page and the first
  // client render match.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setGroup(groupFromParams(params));
    const q = params.get("q");
    if (q) setQuery(q);
  }, []);

  const words = useMemo(() => query.toLowerCase().split(/\s+/).filter(Boolean), [query]);
  const searching = words.length > 0;

  const matches = useMemo(() => {
    if (!searching) return [];
    return allItems.filter((item) => {
      if (group && !inGroup(item, group)) return false;
      const text = searchIndex.get(item.id) ?? "";
      return words.every((word) => text.includes(word));
    });
  }, [words, searching, group]);

  useEffect(() => setLimit(SEARCH_PAGE), [query, group]);

  const sections = sectionsForView(group);

  return (
    <div className="theme-dark min-h-screen">
      <div className="mx-auto max-w-[1240px] px-6 max-[520px]:px-4">
        <SiteNav />

        <section className="pt-12 max-[520px]:pt-8">
          <h1 className="text-[clamp(28px,4.4vw,38px)] font-semibold leading-[1.1] tracking-[-0.02em] text-ink">
            Projects
          </h1>
          <p className="mt-3 max-w-[640px] text-pretty text-[15.5px] leading-relaxed text-muted">
            {allItems.length} cookbook recipes, community projects, hackathon builds, integrations
            and learning resources for building on Nebius.{" "}
            <a
              className="font-medium text-ink underline decoration-faint/50 underline-offset-2 transition hover:decoration-lime"
              href={submitUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Submit yours
            </a>{" "}
            with one JSON file (
            <a
              className="underline decoration-faint/40 underline-offset-2 transition hover:text-ink"
              href={submitHowToUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              how
            </a>
            ).
          </p>
        </section>

        {/* SEARCH + SECTION CHIPS */}
        <section className="sticky top-0 z-10 -mx-2 mt-7 bg-[#070c19]/92 px-2 py-3 backdrop-blur">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative block min-w-[240px] flex-1 sm:max-w-[340px]">
              <span className="sr-only">Search projects</span>
              <svg
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
                <path
                  d="m20 20-3.5-3.5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search…"
                className="w-full rounded-lg border border-line-strong bg-canvas py-2 pr-3 pl-9 text-[14px] text-ink outline-none transition placeholder:text-faint focus:border-faint"
              />
            </label>
            <GroupChip label="All" selected={group === null} onClick={() => setGroup(null)} />
            {groups.map((g) => (
              <GroupChip
                key={g.id}
                label={g.label}
                count={groupCounts.get(g.id)}
                selected={group === g.id}
                onClick={() => setGroup(group === g.id ? null : g.id)}
              />
            ))}
          </div>
        </section>

        {searching ? (
          <section className="mt-5 mb-12">
            <SectionLabel
              label={
                matches.length === 0
                  ? "No matches"
                  : `${matches.length} ${matches.length === 1 ? "match" : "matches"}`
              }
              aria-live="polite"
            />
            {matches.length === 0 ? (
              <p className="text-[14.5px] text-muted">
                Nothing matches “{query}”{group ? " in this section" : ""}. Try a different term
                {group ? (
                  <>
                    {" "}
                    or{" "}
                    <button
                      type="button"
                      onClick={() => setGroup(null)}
                      className="font-medium text-ink underline decoration-faint/50 underline-offset-2"
                    >
                      search everything
                    </button>
                  </>
                ) : null}
                .
              </p>
            ) : (
              <CardGrid items={matches.slice(0, limit)} />
            )}
            {matches.length > limit ? (
              <MoreButton onClick={() => setLimit(limit + SEARCH_PAGE)}>
                Show more ({matches.length - limit} left)
              </MoreButton>
            ) : null}
          </section>
        ) : (
          <div className="mt-5 mb-12">
            {sections.map((section) => {
              // A chosen section is shown whole; the overview shows two rows of each.
              const open = group !== null || expanded.has(section.id);
              const shown = open ? section.items : section.items.slice(0, PREVIEW);
              return (
                <section key={section.id} className="mb-9">
                  <SectionLabel label={section.label} count={section.items.length} />
                  <CardGrid items={shown} />
                  {section.items.length > shown.length ? (
                    <MoreButton onClick={() => setExpanded(new Set([...expanded, section.id]))}>
                      Show all {section.items.length}
                    </MoreButton>
                  ) : null}
                </section>
              );
            })}
          </div>
        )}

        <SiteFooter />
      </div>
    </div>
  );
}

function SectionLabel(props: { label: string; count?: number; "aria-live"?: "polite" }) {
  return (
    <h2
      aria-live={props["aria-live"]}
      className="mb-3 flex items-baseline gap-2 text-[12px] font-semibold tracking-[0.09em] text-faint uppercase"
    >
      {props.label}
      {props.count ? <span className="font-mono font-normal opacity-70">{props.count}</span> : null}
    </h2>
  );
}

function CardGrid({ items }: { items: Item[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {items.map((item) => (
        <ItemCard key={item.id} item={item} />
      ))}
    </div>
  );
}

function MoreButton(props: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-[13px] font-medium text-muted transition hover:text-ink"
    >
      {props.children} →
    </button>
  );
}

function GroupChip(props: {
  label: string;
  count?: number;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={props.selected}
      onClick={props.onClick}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-[13px] font-medium transition ${
        props.selected
          ? "border-faint bg-code text-ink"
          : "border-transparent text-muted hover:bg-code hover:text-ink"
      }`}
    >
      {props.label}
      {props.count ? <span className="font-mono text-[11px] opacity-60">{props.count}</span> : null}
    </button>
  );
}

function ItemIcon({ item }: { item: Item }) {
  const src = imageFor(item);
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLImageElement>(null);

  // An image that failed before hydration never fires onError here, so check
  // the element once mounted.
  useEffect(() => {
    const img = ref.current;
    if (img?.complete && img.naturalWidth === 0) setFailed(true);
  }, []);

  return (
    <span
      aria-hidden="true"
      className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-code text-[24px] leading-none"
    >
      {src && !failed ? (
        <img
          ref={ref}
          src={src}
          alt=""
          width={44}
          height={44}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        emojiFor(item)
      )}
    </span>
  );
}

function ItemCard({ item }: { item: Item }) {
  const details = [
    item.author ? `by ${item.author}` : null,
    item.kind === "library" ? item.level : null,
    item.kind === "library" && item.official ? "Official" : null,
    item.kind === "integration" ? item.category : null,
    item.kind === "cookbook" ? item.stack : null,
    item.hackathon ?? null,
    item.teamSize ? (item.teamSize === 1 ? "Solo" : `Team of ${item.teamSize}`) : null,
    ...item.products,
    item.stars ? `★ ${formatStars(item.stars)}` : null,
  ].filter(Boolean);

  const extra = [
    item.demo ? { label: "Demo", href: item.demo } : null,
    item.repo ? { label: "Source", href: item.repo } : null,
  ].filter((l): l is { label: string; href: string } => l !== null);

  return (
    <article className="group relative flex gap-3.5 rounded-xl border border-line-strong bg-canvas p-4 transition hover:border-faint">
      <ItemIcon item={item} />
      <div className="min-w-0 flex-1">
        <h3 className="flex items-start gap-1.5 text-[15px] font-semibold leading-snug text-ink">
          {/* the stretched link makes the whole card open the item */}
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="min-w-0 text-pretty outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-lime/60"
          >
            {item.title}
          </a>
          {item.award ? (
            <span
              title={`Hackathon ${item.award}`}
              className="shrink-0 text-[12px] font-medium whitespace-nowrap text-[#f6d35b] capitalize"
            >
              🏆 {item.award}
            </span>
          ) : null}
        </h3>
        {item.summary ? (
          <p className="mt-1 line-clamp-2 text-[13.5px] leading-[1.5] text-muted">{item.summary}</p>
        ) : null}
        {details.length > 0 || extra.length > 0 ? (
          <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] text-faint">
            <span className="min-w-0 truncate">{details.join(" · ")}</span>
            {extra.map((l) => (
              <a
                key={l.label}
                href={l.href}
                target="_blank"
                rel="noopener noreferrer"
                className="relative z-[1] inline-flex items-center gap-0.5 font-medium text-muted transition hover:text-ink"
              >
                {l.label}
                <ArrowUpRight />
              </a>
            ))}
          </p>
        ) : null}
      </div>
    </article>
  );
}
