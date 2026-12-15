import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { hostEdition, type Edition, type ProviderEdition } from "../lib/edition";

export const githubUrl = "https://github.com/opencolin/tokenrelay";
export const docsUrl = "https://github.com/opencolin/tokenrelay/blob/main/README.md";
export const nebiusApiKeysUrl = "https://tokenfactory.nebius.com/?modals=create-api-key";
export const aisaUrl = "https://aisa.one";
export const trustedRouterUrl = "https://trustedrouter.com";

// What the nav and footer of a provider's own edition name and link to.
const PROVIDER_EDITION: Readonly<Record<ProviderEdition, { name: string; href: string }>> = {
  aisa: { name: "AIsa", href: aisaUrl },
  trusted: { name: "TrustedRouter", href: trustedRouterUrl },
};
export const llmsUrl = "/llms.txt";
export const tavilyKeysUrl = "https://app.tavily.com";
export const freeCreditsUrl = "https://dev.nebius.com/builders";
// The projects page reads its filters from the query string on load, so these
// are plain links (full page loads), not router links.
export const projectsUrl = "/projects";
export const workshopsUrl = "/projects?format=workshop";

// True on nebius.tokenrelay.sh, where Token Relay is a page of its own and
// gets a nav link. Pages built only for that host say so; shared pages
// (events, projects) are prerendered once for every host, so they find out
// after hydration.
function useNebiusEdition(known: boolean) {
  const [nebius, setNebius] = useState(known);
  useEffect(() => {
    if (hostEdition() === "nebius") setNebius(true);
  }, []);
  return nebius;
}

// Pages shared by tokenrelay.sh and the provider hosts (events) are prerendered
// once as "any"; on a provider's host they switch to its nav after hydration.
function useProviderEdition(known: "any" | ProviderEdition) {
  const [edition, setEdition] = useState(known);
  useEffect(() => {
    const host = hostEdition();
    if (host === "aisa" || host === "trusted") setEdition(host);
  }, []);
  return edition;
}

const navLink = "hidden rounded-lg px-3 py-2 transition hover:bg-code hover:text-ink sm:block";
const navCta =
  "ml-1 inline-flex items-center gap-1.5 rounded-lg bg-violet px-3.5 py-2 text-[13.5px] font-semibold text-white shadow-[0_1px_2px_rgba(10,10,10,.14),0_8px_20px_-8px_rgba(106,92,243,.7)] transition hover:brightness-[1.06] active:scale-[.98]";

// The nav of the Token Relay page on tokenrelay.sh and the provider hosts:
// the relay only, without the Nebius community pages.
function RelayNav({ edition: known }: Readonly<{ edition: "any" | ProviderEdition }>) {
  const edition = useProviderEdition(known);
  const provider = edition === "any" ? undefined : PROVIDER_EDITION[edition];
  return (
    <>
      <p className="mx-[calc(50%-50vw)] border-b border-line bg-lime/10 px-6 py-2 text-center text-[13px] font-medium text-lime">
        A community-run, open-source project by Colin Lowenberg
      </p>
      <header className="flex items-center gap-3 py-5">
        <a href="/" className="flex items-center gap-2.5">
          <BrandMark />
          <span className="flex items-baseline gap-1.5">
            <span className="text-[15.5px] font-semibold tracking-tight text-ink">Token Relay</span>
            {provider ? (
              <span className="text-[13px] font-medium text-faint">for {provider.name}</span>
            ) : null}
          </span>
        </a>
        <nav className="ml-auto flex items-center gap-1 text-[14px] font-medium text-muted">
          <a className={navLink} href="/#models">
            Models
          </a>
          <a className={navLink} href="/events">
            Events
          </a>
          {provider ? null : (
            <a className={navLink} href={projectsUrl}>
              Projects
            </a>
          )}
          <a className={navLink} href={githubUrl} target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
          {provider ? (
            <>
              <a className={navLink} href={docsUrl} target="_blank" rel="noopener noreferrer">
                Docs
              </a>
              <a className={navCta} href={provider.href} target="_blank" rel="noopener noreferrer">
                Get {provider.name} key
                <ArrowUpRight />
              </a>
            </>
          ) : (
            <a className={navCta} href={docsUrl} target="_blank" rel="noopener noreferrer">
              Docs
              <ArrowUpRight />
            </a>
          )}
        </nav>
      </header>
    </>
  );
}

export function SiteNav({ edition }: Readonly<{ edition?: Edition }>) {
  const nebius = useNebiusEdition(edition === "nebius");
  if (edition === "any" || edition === "aisa" || edition === "trusted") {
    return <RelayNav edition={edition} />;
  }
  return (
    <>
      <p className="mx-[calc(50%-50vw)] border-b border-line bg-lime/10 px-6 py-2 text-center text-[13px] font-medium text-lime">
        A community-run site, made by Nebius Fellow Colin Lowenberg
      </p>
      <header className="flex items-center gap-3 py-5">
        <a href="/" className="flex items-center gap-2.5">
          <BrandMark />
          <span className="flex items-baseline gap-1.5">
            <span className="text-[15.5px] font-semibold tracking-tight text-ink">Token Relay</span>
          </span>
        </a>
        <nav className="ml-auto flex items-center gap-1 text-[14px] font-medium text-muted">
          {nebius ? (
            <a
              className="hidden rounded-lg px-3 py-2 transition hover:bg-code hover:text-ink sm:block"
              href="/token-relay"
            >
              Token Relay
            </a>
          ) : null}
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

const footerLink = "transition hover:text-ink";

// The footer that goes with RelayNav.
function RelayFooter({ edition: known }: Readonly<{ edition: "any" | ProviderEdition }>) {
  const edition = useProviderEdition(known);
  const links: { label: string; href: string }[] = [
    { label: "Docs", href: docsUrl },
    { label: "GitHub", href: githubUrl },
    { label: "llms.txt", href: llmsUrl },
    ...(edition === "any" ? [{ label: "Nebius keys", href: nebiusApiKeysUrl }] : []),
    ...(edition === "trusted" ? [] : [{ label: "AIsa keys", href: aisaUrl }]),
    ...(edition === "aisa" ? [] : [{ label: "TrustedRouter keys", href: trustedRouterUrl }]),
    { label: "Tavily keys", href: tavilyKeysUrl },
  ];
  return (
    <footer className="mt-4 flex flex-col gap-4 border-t border-line py-8 text-[13px] text-muted sm:flex-row sm:items-center">
      <div className="flex items-center gap-2.5">
        <BrandMark />
        <span className="font-semibold text-ink">Token Relay</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 sm:ml-auto">
        {links.map((link) => (
          <a
            key={link.label}
            className={footerLink}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {link.label}
          </a>
        ))}
        <span className="text-faint">
          Community-run, made by Colin Lowenberg · MIT licensed · a friendly fork of{" "}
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

export function SiteFooter({ edition }: Readonly<{ edition?: Edition }>) {
  const nebius = useNebiusEdition(edition === "nebius");
  if (edition === "any" || edition === "aisa" || edition === "trusted") {
    return <RelayFooter edition={edition} />;
  }
  return (
    <footer className="mt-4 flex flex-col gap-4 border-t border-line py-8 text-[13px] text-muted sm:flex-row sm:items-center">
      <div className="flex items-center gap-2.5">
        <BrandMark />
        <span className="font-semibold text-ink">Token Relay</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 sm:ml-auto">
        {nebius ? (
          <a className="transition hover:text-ink" href="/token-relay">
            Token Relay
          </a>
        ) : null}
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
      <RelayMark />
    </span>
  );
}

// Two opposing arrows: traffic relayed out to a model and back to the agent.
function RelayMark() {
  return (
    <svg
      className="relative size-[19px]"
      viewBox="0 0 24 24"
      fill="none"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path stroke="#c6f135" d="M3 7h13M13 3l4 4-4 4" />
      <path stroke="#ffffff" d="M21 17H8M11 13l-4 4 4 4" />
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
