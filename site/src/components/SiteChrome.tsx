import { Link } from "@tanstack/react-router";

export const githubUrl = "https://github.com/opencolin/tokenrelay";
export const docsUrl = "https://github.com/opencolin/tokenrelay/blob/main/README.md";
export const nebiusApiKeysUrl = "https://tokenfactory.nebius.com/?modals=create-api-key";
export const llmsUrl = "/llms.txt";
export const tavilyKeysUrl = "https://app.tavily.com";
export const freeCreditsUrl = "https://dev.nebius.com/builders";
// The projects page reads its filters from the query string on load, so these
// are plain links (full page loads), not router links.
export const projectsUrl = "/projects";
export const workshopsUrl = "/projects?format=workshop";

export function SiteNav() {
  return (
    <>
      <p className="mx-[calc(50%-50vw)] border-b border-line bg-lime/10 px-6 py-2 text-center text-[13px] font-medium text-lime">
        A community-run site, made by Nebius Fellow Colin Lowenberg
      </p>
      <header className="flex items-center gap-3 py-5">
        <a href="/" className="flex items-center gap-2.5">
          <BrandMark />
          <span className="flex items-baseline gap-1.5">
            <span className="text-[15.5px] font-semibold tracking-tight text-ink">
              Compute Cafe
            </span>
          </span>
        </a>
        <nav className="ml-auto flex items-center gap-1 text-[14px] font-medium text-muted">
          <Link
            className="hidden rounded-lg px-3 py-2 transition hover:bg-code hover:text-ink sm:block"
            to="/token-relay"
          >
            Token Relay
          </Link>
          <Link
            className="hidden rounded-lg px-3 py-2 transition hover:bg-code hover:text-ink sm:block"
            to="/events"
          >
            Events
          </Link>
          <a
            className="hidden rounded-lg px-3 py-2 transition hover:bg-code hover:text-ink sm:block"
            href={projectsUrl}
          >
            Projects
          </a>
          <a
            className="hidden rounded-lg px-3 py-2 transition hover:bg-code hover:text-ink sm:block"
            href={workshopsUrl}
          >
            Workshops
          </a>
          <a
            className="hidden rounded-lg px-3 py-2 transition hover:bg-code hover:text-ink md:block"
            href={freeCreditsUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Get Credits
          </a>
          <a
            className="ml-1 inline-flex items-center gap-1.5 rounded-lg bg-violet px-3.5 py-2 text-[13.5px] font-semibold text-white shadow-[0_1px_2px_rgba(10,10,10,.14),0_8px_20px_-8px_rgba(106,92,243,.7)] transition hover:brightness-[1.06] active:scale-[.98]"
            href={nebiusApiKeysUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Get API key
            <ArrowUpRight />
          </a>
        </nav>
      </header>
    </>
  );
}

// The two platforms the site is built around. The light Tavily file is the
// official logo recoloured white for the dark theme.
export function PartnerLogos({ label = "Built on" }: Readonly<{ label?: string }>) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
      <span className="text-[12px] font-semibold tracking-[0.08em] text-faint uppercase">
        {label}
      </span>
      <a
        href="https://nebius.com"
        target="_blank"
        rel="noopener noreferrer"
        className="opacity-90 transition hover:opacity-100"
      >
        <img
          src="/logos/nebius.svg"
          alt="Nebius"
          width="94"
          height="26"
          className="h-[26px] w-auto"
        />
      </a>
      <a
        href="https://www.tavily.com"
        target="_blank"
        rel="noopener noreferrer"
        className="opacity-90 transition hover:opacity-100"
      >
        <img
          src="/logos/tavily-light.svg"
          alt="Tavily"
          width="93"
          height="28"
          className="h-[28px] w-auto"
        />
      </a>
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-4 flex flex-col gap-4 border-t border-line py-8 text-[13px] text-muted sm:flex-row sm:items-center">
      <div className="flex items-center gap-2.5">
        <BrandMark />
        <span className="font-semibold text-ink">Compute Cafe</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 sm:ml-auto">
        <Link className="transition hover:text-ink" to="/token-relay">
          Token Relay
        </Link>
        <Link className="transition hover:text-ink" to="/events">
          Events
        </Link>
        <a className="transition hover:text-ink" href={projectsUrl}>
          Projects
        </a>
        <a className="transition hover:text-ink" href={workshopsUrl}>
          Workshops
        </a>
        <a
          className="transition hover:text-ink"
          href={freeCreditsUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Get Credits
        </a>
        <a
          className="transition hover:text-ink"
          href={`${githubUrl}/new/main/site/src/showcase/projects`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Submit a project
        </a>
        <a
          className="transition hover:text-ink"
          href={docsUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Docs
        </a>
        <a
          className="transition hover:text-ink"
          href={githubUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          GitHub
        </a>
        <a
          className="transition hover:text-ink"
          href={llmsUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          llms.txt
        </a>
        <a
          className="transition hover:text-ink"
          href={nebiusApiKeysUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Nebius keys
        </a>
        <a
          className="transition hover:text-ink"
          href={tavilyKeysUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Tavily keys
        </a>
        <span className="text-faint">
          Community-run, made by Nebius Fellow Colin Lowenberg · MIT licensed · a friendly fork of{" "}
          <a
            className="underline decoration-faint/40 underline-offset-2 transition hover:text-ink"
            href="https://github.com/shivaylamba/nebius-tf-relay"
            target="_blank"
            rel="noopener noreferrer"
          >
            nebius-tf-relay
          </a>
        </span>
      </div>
    </footer>
  );
}

export function BrandMark() {
  return (
    <span className="relative flex size-8 items-center justify-center rounded-[9px] bg-surface ring-1 ring-white/10">
      <span className="absolute inset-0 rounded-[9px] bg-[radial-gradient(120%_120%_at_20%_0%,rgba(198,241,53,.4)_0%,rgba(198,241,53,0)_55%)]" />
      <CoffeeCupMark />
    </span>
  );
}

function CoffeeCupMark() {
  return (
    <svg className="relative size-[19px]" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        stroke="#ffffff"
        strokeWidth="1.6"
        strokeLinecap="round"
        d="M8 3.2c-.9 1 .9 2 0 3.4M12 3.2c-.9 1 .9 2 0 3.4"
      />
      <path
        fill="#c6f135"
        d="M4.5 9.5h12v4.25a5.25 5.25 0 0 1-5.25 5.25h-1.5A5.25 5.25 0 0 1 4.5 13.75Z"
      />
      <path
        stroke="#c6f135"
        strokeWidth="1.8"
        strokeLinecap="round"
        d="M16.5 11h1.1a2.4 2.4 0 0 1 0 4.8h-1.5M4 21.6h13"
      />
    </svg>
  );
}

export function ArrowUpRight() {
  return (
    <svg className="size-3.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M7 17L17 7M17 7H8M17 7v9"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
