import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowUpRight, githubUrl, SiteFooter, SiteNav } from "../components/SiteChrome";
import directory from "../data/directory.json";
import hackathonData from "../data/hackathon-projects.json";

// One searchable list of everything builders have made or can build with:
//  - site/src/data/directory.json: community projects, partner integrations
//    and library resources (scripts/import-directory.mjs)
//  - site/src/data/hackathon-projects.json: projects from hackathon sites,
//    refreshed on a schedule (scripts/sync-projects.mjs)
//  - site/src/showcase/projects/*.json: community submissions, one JSON file
//    per project, added by pull request (see site/src/showcase/README.md)

type Kind = "project" | "integration" | "library";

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
  award?: string;
  stars?: number;
  featured?: boolean;
  category?: string;
  type?: string;
  level?: string;
  official?: boolean;
  teamSize?: number;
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

const kinds: { id: Kind; label: string; plural: string }[] = [
  { id: "project", label: "Project", plural: "Projects" },
  { id: "integration", label: "Integration", plural: "Integrations" },
  { id: "library", label: "Library", plural: "Library" },
];

const kindTone: Record<Kind, string> = {
  project: "border-lime/30 bg-lime/10 text-lime",
  integration: "border-violet/40 bg-violet/15 text-[#b9b1ff]",
  library: "border-[#3b82f6]/40 bg-[#3b82f6]/15 text-[#9cc2ff]",
};

const PAGE_SIZE = 48;

type Submission = {
  name: string;
  description: string;
  url: string;
  author: string;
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

const searchIndex = new Map(
  allItems.map((item) => [
    item.id,
    [
      item.title,
      item.summary,
      item.author,
      item.hackathon,
      item.category,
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

function countBy(values: (string | undefined)[]) {
  const counts = new Map<string, number>();
  for (const value of values) if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

const productOptions = countBy(allItems.flatMap((item) => item.products));
const hackathonOptions = countBy(allItems.map((item) => item.hackathon));
const formatOptions = countBy(allItems.map((item) => item.type));
const kindCounts = new Map(countBy(allItems.map((item) => item.kind)));

function optionValue(options: [string, number][], wanted: string | null) {
  if (!wanted) return "";
  return options.find(([name]) => name.toLowerCase() === wanted.toLowerCase())?.[0] ?? "";
}

function formatStars(stars: number) {
  return stars >= 1000 ? `${(stars / 1000).toFixed(stars >= 10_000 ? 0 : 1)}k` : String(stars);
}

export const Route = createFileRoute("/projects")({
  head: () => ({
    meta: [
      { title: "Projects - Nebius builders" },
      {
        name: "description",
        content:
          "One searchable list of community projects, hackathon builds, partner integrations, workshops and learning resources for building on Nebius.",
      },
    ],
  }),
  component: Projects,
});

function Projects() {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<Kind | null>(null);
  const [product, setProduct] = useState("");
  const [hackathon, setHackathon] = useState("");
  const [format, setFormat] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);

  // Links such as /projects?format=workshop or /projects?kind=library&q=rag
  // open with the filter applied. Read after mount so the prerendered page and
  // the first client render match.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const wanted = params.get("kind");
    if (kinds.some((k) => k.id === wanted)) setKind(wanted as Kind);
    setFormat(optionValue(formatOptions, params.get("format")));
    setProduct(optionValue(productOptions, params.get("product")));
    setHackathon(optionValue(hackathonOptions, params.get("hackathon")));
    const q = params.get("q");
    if (q) setQuery(q);
  }, []);

  const matches = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return allItems.filter((item) => {
      if (kind && item.kind !== kind) return false;
      if (product && !item.products.includes(product)) return false;
      if (hackathon && item.hackathon !== hackathon) return false;
      if (format && item.type !== format) return false;
      const text = searchIndex.get(item.id) ?? "";
      return words.every((word) => text.includes(word));
    });
  }, [query, kind, product, hackathon, format]);

  useEffect(() => setLimit(PAGE_SIZE), [query, kind, product, hackathon, format]);

  const filtered = Boolean(query || kind || product || hackathon || format);
  const reset = () => {
    setQuery("");
    setKind(null);
    setProduct("");
    setHackathon("");
    setFormat("");
  };

  const selectClass =
    "rounded-lg border border-line-strong bg-code px-3 py-2 text-[13px] font-medium text-muted outline-none transition hover:border-faint focus:border-lime/60";

  return (
    <div className="theme-dark min-h-screen">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(60%_100%_at_50%_-10%,rgba(198,241,53,.08)_0%,rgba(7,12,25,0)_70%)]"
      />

      <div className="mx-auto max-w-[1120px] px-6 max-[520px]:px-4">
        <SiteNav />

        <section className="pt-14 pb-2 text-center max-[520px]:pt-10">
          <span className="inline-flex items-center gap-2 text-[12px] font-semibold tracking-[0.08em] text-violet uppercase">
            <span className="size-1.5 rounded-full bg-lime" />
            Projects
          </span>
          <h1 className="mx-auto mt-4 max-w-[760px] text-balance text-[clamp(32px,5.6vw,52px)] font-semibold leading-[1.06] tracking-[-0.02em] text-ink">
            Everything builders{" "}
            <span className="relative whitespace-nowrap">
              <span
                aria-hidden="true"
                className="absolute inset-x-0 -bottom-1 h-[9px] rounded-full bg-lime/40"
              />
              <span className="relative">made</span>
            </span>
          </h1>
          <p className="mx-auto mt-5 max-w-[600px] text-pretty text-[17px] leading-relaxed text-muted">
            {allItems.length} community projects, hackathon builds, integrations, workshops and
            learning resources for building on Nebius, in one place.
          </p>
          <p className="mt-4 text-[13.5px] text-faint">
            Built something?{" "}
            <a
              className="font-medium text-lime transition hover:brightness-110"
              href={submitUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Submit your project
            </a>{" "}
            with one JSON file and a pull request (
            <a
              className="underline decoration-faint/40 underline-offset-2 transition hover:text-ink"
              href={submitHowToUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              how it works
            </a>
            ).
          </p>
        </section>

        {/* SEARCH + FILTERS */}
        <section className="sticky top-2 z-10 -mx-2 mt-8 rounded-2xl border border-line-strong bg-[#0a1020]/95 p-3 backdrop-blur">
          <label className="relative block">
            <span className="sr-only">Search projects</span>
            <svg
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-faint"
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
              placeholder="Search by name, tag, author, product…"
              className="w-full rounded-xl border border-line-strong bg-code py-3 pr-4 pl-10 text-[15px] text-ink outline-none transition placeholder:text-faint focus:border-lime/60"
            />
          </label>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <KindChip
              label="All"
              count={allItems.length}
              selected={kind === null}
              onClick={() => setKind(null)}
            />
            {kinds.map((k) => (
              <KindChip
                key={k.id}
                label={k.plural}
                count={kindCounts.get(k.id) ?? 0}
                selected={kind === k.id}
                onClick={() => setKind(kind === k.id ? null : k.id)}
              />
            ))}

            <div className="ml-auto flex flex-wrap items-center gap-2 max-[900px]:ml-0">
              <FilterSelect
                label="Filter by format"
                any="Any format"
                value={format}
                options={formatOptions}
                onChange={setFormat}
                className={selectClass}
              />
              <FilterSelect
                label="Filter by product"
                any="Any product"
                value={product}
                options={productOptions}
                onChange={setProduct}
                className={selectClass}
              />
              <FilterSelect
                label="Filter by hackathon"
                any="Any hackathon"
                value={hackathon}
                options={hackathonOptions}
                onChange={setHackathon}
                className={selectClass}
              />
            </div>
          </div>
        </section>

        {/* RESULTS */}
        <section className="mt-6 mb-10">
          <p className="mb-4 flex items-center gap-3 text-[13px] text-faint" aria-live="polite">
            <span>
              {matches.length === allItems.length
                ? `Showing all ${allItems.length}`
                : `${matches.length} of ${allItems.length} match`}
            </span>
            {filtered ? (
              <button
                type="button"
                onClick={reset}
                className="font-medium text-lime transition hover:brightness-110"
              >
                Clear filters
              </button>
            ) : null}
          </p>

          {matches.length === 0 ? (
            <p className="rounded-2xl border border-line-strong bg-canvas p-10 text-center text-[15px] text-muted">
              Nothing matches. Try a different search term or clear the filters.
            </p>
          ) : (
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {matches.slice(0, limit).map((item) => (
                <ItemCard key={item.id} item={item} />
              ))}
            </div>
          )}

          {matches.length > limit ? (
            <div className="mt-8 text-center">
              <button
                type="button"
                onClick={() => setLimit(limit + PAGE_SIZE * 2)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-white/[.04] px-4 py-2.5 text-[13.5px] font-medium text-muted transition hover:border-faint hover:text-ink"
              >
                Show more ({matches.length - limit} left)
              </button>
            </div>
          ) : null}
        </section>

        <SiteFooter />
      </div>
    </div>
  );
}

function FilterSelect(props: {
  label: string;
  any: string;
  value: string;
  options: [string, number][];
  onChange: (value: string) => void;
  className: string;
}) {
  return (
    <select
      aria-label={props.label}
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
      className={props.className}
    >
      <option value="">{props.any}</option>
      {props.options.map(([name, count]) => (
        <option key={name} value={name}>
          {name} ({count})
        </option>
      ))}
    </select>
  );
}

function KindChip(props: { label: string; count: number; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={props.selected}
      onClick={props.onClick}
      className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition ${
        props.selected
          ? "border-lime/50 bg-lime/15 text-lime"
          : "border-line-strong bg-white/[.04] text-muted hover:border-faint hover:text-ink"
      }`}
    >
      {props.label}
      <span className="font-mono text-[11.5px] opacity-70">{props.count}</span>
    </button>
  );
}

function ItemCard({ item }: { item: Item }) {
  const kindLabel = kinds.find((k) => k.id === item.kind)?.label ?? item.kind;
  const detail = [
    item.type,
    item.level,
    item.category,
    item.official ? "Official" : null,
    item.teamSize ? (item.teamSize === 1 ? "Solo" : `Team of ${item.teamSize}`) : null,
  ].filter(Boolean);
  const extra = [
    item.demo ? { label: "Demo", href: item.demo } : null,
    item.repo ? { label: "Source", href: item.repo } : null,
  ].filter((l): l is { label: string; href: string } => l !== null);
  const chips = [...item.products, ...item.tags.slice(0, 3)].slice(0, 5);

  return (
    <article className="group relative flex flex-col rounded-2xl border border-line-strong bg-canvas p-5 transition hover:border-faint">
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-faint">
        <span className={`rounded-full border px-2 py-0.5 font-semibold ${kindTone[item.kind]}`}>
          {kindLabel}
        </span>
        {item.hackathon ? (
          <span className="rounded-full border border-line-strong px-2 py-0.5">
            {item.hackathon}
          </span>
        ) : null}
        {item.award ? (
          <span className="rounded-full border border-[#f6c21b]/40 bg-[#f6c21b]/10 px-2 py-0.5 font-semibold text-[#f6d35b] capitalize">
            {item.award}
          </span>
        ) : null}
        {item.stars ? (
          <span className="ml-auto font-mono text-[11.5px]">★ {formatStars(item.stars)}</span>
        ) : null}
      </div>

      <h2 className="mt-3 text-pretty text-[16.5px] font-semibold leading-snug text-ink">
        {/* the stretched link makes the whole card open the item */}
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-lime/60"
        >
          {item.title}
        </a>
      </h2>
      {item.author || detail.length > 0 ? (
        <p className="mt-1 text-[12.5px] text-faint">
          {[item.author ? `by ${item.author}` : null, ...detail].filter(Boolean).join(" · ")}
        </p>
      ) : null}
      {item.summary ? (
        <p className="mt-2.5 line-clamp-3 text-[13.5px] leading-relaxed text-muted">
          {item.summary}
        </p>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-4">
        {chips.map((chip) => (
          <span
            key={chip}
            className="rounded-md bg-code px-1.5 py-0.5 font-mono text-[11px] text-faint"
          >
            {chip}
          </span>
        ))}
        {extra.length > 0 ? (
          <span className="relative z-[1] ml-auto flex gap-3">
            {extra.map((l) => (
              <a
                key={l.label}
                href={l.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[12.5px] font-medium text-lime transition hover:brightness-110"
              >
                {l.label}
                <ArrowUpRight />
              </a>
            ))}
          </span>
        ) : null}
      </div>
    </article>
  );
}
