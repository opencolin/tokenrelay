import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, githubUrl, SiteFooter, SiteNav } from "./SiteChrome";
import { allItems, hackathonData, type Item, OTHER_USE_CASE, useCases } from "../lib/catalog";

// One searchable list of everything builders have made or can build with:
//  - site/src/data/directory.json: community projects, partner integrations
//    and library resources (scripts/import-directory.mjs)
//  - site/src/data/hackathon-projects.json: projects from hackathon sites,
//    refreshed on a schedule (scripts/sync-projects.mjs)
//  - site/src/showcase/projects/*.json: community submissions, one JSON file
//    per project, added by pull request (see site/src/showcase/README.md)
//  - site/src/data/colin-projects.json and open-source-projects.json: the site
//    author's own projects, and the open source list on colinslist
//
// The layout follows an example picker: small section labels over a dense grid
// of icon-led cards. The icon is the only colour on a card; everything else is
// a name, a short description and one quiet line of details.

const submitUrl = `${githubUrl}/new/main/site/src/showcase/projects`;
const submitHowToUrl = `${githubUrl}/blob/main/site/src/showcase/README.md`;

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

// The open source list, in the order its sections appear.
const openSourceCategories: [category: string, emoji: string][] = [
  ["AI agents", "🤖"],
  ["AI coding", "💻"],
  ["MCP", "🔌"],
  ["AI", "🧠"],
  ["Dev tools", "🛠️"],
  ["CLI", "⌨️"],
  ["Web frameworks", "🌐"],
  ["Databases", "🗄️"],
  ["Data", "📊"],
  ["DevOps", "🚀"],
  ["Automation", "⚙️"],
  ["Security", "🛡️"],
  ["Self-hosted", "🏠"],
];
const openSourceEmoji = new Map(openSourceCategories);

const useCaseEmoji = new Map(useCases.map((u) => [u.id, u.emoji]));

/** The emoji shown when an item has no image, or its image fails to load. */
function emojiFor(item: Item) {
  if (item.emoji) return item.emoji;
  if (item.kind === "cookbook") return cookbookEmoji[item.category ?? ""] ?? "🍳";
  if (item.kind === "opensource") return openSourceEmoji.get(item.category ?? "") ?? "📦";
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
  // The author's own projects would all get the same avatar.
  if (item.kind === "project" && item.colin !== undefined && item.emoji) return undefined;
  if (item.kind === "project" || item.kind === "opensource") {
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
  | "colin"
  | "opensource"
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
  { id: "colin", label: "Colin's projects" },
  { id: "cookbook", label: "Cookbook" },
  { id: "community", label: "Community" },
  { id: "opensource", label: "Open source" },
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
  if (item.kind === "opensource") return false;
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

  add(
    "colin",
    "colin",
    "Colin's projects",
    items.filter((i) => i.colin !== undefined).sort((a, b) => (a.colin ?? 0) - (b.colin ?? 0)),
  );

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
    // The author's own projects have their own section, unless they came in
    // through the directory or as a submission.
    items.filter((i) => i.kind === "project" && !i.hackathon && !i.id.startsWith("colin:")),
  );
  for (const [category] of openSourceCategories) {
    add(
      `opensource:${category}`,
      "opensource",
      category,
      items.filter((i) => i.kind === "opensource" && i.category === category),
    );
  }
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

// The overview collapses the many category sections of these groups into one;
// the per-category breakdown appears when the group's chip is selected.
const collapsed = new Map<GroupId, string>([
  ["cookbook", "Cookbook"],
  ["opensource", "Open source"],
]);

/** The items one version of the page lists, and how they are grouped. */
function buildView(items: Item[]) {
  const allSections = buildSections(items);

  // Tavily spans every kind, so it is filtered live rather than built into the
  // section list (which would duplicate its items throughout the overview).
  const tavilyItems = items.filter(isTavily);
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

  const inGroup = (item: Item, group: GroupId) =>
    group === "tavily"
      ? isTavily(item)
      : allSections.some((s) => s.group === group && s.items.includes(item));

  const sectionsFor = (group: GroupId | null): Section[] => {
    if (group === "tavily") return tavilySections;
    if (group) return allSections.filter((s) => s.group === group);
    const out: Section[] = [];
    for (const s of allSections) {
      const label = collapsed.get(s.group);
      if (!label) {
        out.push(s);
      } else if (!out.some((section) => section.group === s.group)) {
        out.push({
          id: `${s.group}:all`,
          group: s.group,
          label,
          items: items.filter((i) => inGroup(i, s.group)),
        });
      }
    }
    return out;
  };

  return {
    items,
    inGroup,
    sectionsFor,
    // Groups without items get no chip.
    groups: groups
      .map((g) => ({ ...g, count: items.filter((item) => inGroup(item, g.id)).length }))
      .filter((g) => g.count > 0),
  };
}

type View = ReturnType<typeof buildView>;
const views = new Map<"any" | "nebius", View>();

/**
 * nebius.tokenrelay.sh leaves out the author's own projects and the general
 * open source list, which are not about Nebius. One of the author's projects
 * that is also in the directory or was submitted stays in its usual section.
 */
function viewFor(edition: "any" | "nebius"): View {
  let view = views.get(edition);
  if (!view) {
    view = buildView(
      edition === "nebius"
        ? allItems
            .filter((item) => item.kind !== "opensource" && !item.id.startsWith("colin:"))
            .map((item) => ({ ...item, colin: undefined }))
        : allItems,
    );
    views.set(edition, view);
  }
  return view;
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
function groupFromParams(params: URLSearchParams, view: View): GroupId | null {
  const wanted = params.get("group");
  if (view.groups.some((g) => g.id === wanted)) return wanted as GroupId;
  if (params.get("format")?.toLowerCase() === "workshop") return "academy";
  const kind = params.get("kind");
  if (kind === "integration") return "integrations";
  if (kind === "project") return "community";
  return null;
}

export function ProjectsPage({ edition = "any" }: { edition?: "any" | "nebius" }) {
  const view = viewFor(edition);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<GroupId | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [limit, setLimit] = useState(SEARCH_PAGE);

  // Links such as /projects?group=workshops or /projects?q=rag open with the
  // filter applied. Read after mount so the prerendered page and the first
  // client render match.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setGroup(groupFromParams(params, view));
    const q = params.get("q");
    if (q) setQuery(q);
  }, [view]);

  const words = useMemo(() => query.toLowerCase().split(/\s+/).filter(Boolean), [query]);
  const searching = words.length > 0;

  const matches = useMemo(() => {
    if (!searching) return [];
    return view.items.filter((item) => {
      if (group && !view.inGroup(item, group)) return false;
      const text = searchIndex.get(item.id) ?? "";
      return words.every((word) => text.includes(word));
    });
  }, [words, searching, group, view]);

  useEffect(() => setLimit(SEARCH_PAGE), [query, group]);

  const sections = view.sectionsFor(group);

  return (
    <div className="theme-dark min-h-screen">
      <div className="mx-auto max-w-[1240px] px-6 max-[520px]:px-4">
        <SiteNav />

        <section className="pt-12 max-[520px]:pt-8">
          <h1 className="text-[clamp(28px,4.4vw,38px)] font-semibold leading-[1.1] tracking-[-0.02em] text-ink">
            Projects
          </h1>
          <p className="mt-3 max-w-[640px] text-pretty text-[15.5px] leading-relaxed text-muted">
            {view.items.length.toLocaleString("en-US")}{" "}
            {edition === "nebius"
              ? "cookbook recipes, community projects, hackathon builds, integrations and learning resources for building on Nebius."
              : "hackathon builds, community projects, open source tools, integrations, cookbook recipes and learning resources."}{" "}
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
            {view.groups.map((g) => (
              <GroupChip
                key={g.id}
                label={g.label}
                count={g.count}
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
              // Open source has over a thousand cards, so its categories open one by one.
              const open = (group !== null && group !== "opensource") || expanded.has(section.id);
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
    item.kind === "cookbook" || item.kind === "opensource" ? item.stack : null,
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
