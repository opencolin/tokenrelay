// The site has four editions, one per host.
//
// - tokenrelay.sh ("any"): Token Relay as the homepage, not tied to a provider.
// - nebius.tokenrelay.sh ("nebius"): the builder hub as the homepage and a
//   Nebius-only Token Relay page at /token-relay.
// - aisa.tokenrelay.sh ("aisa"): an AIsa-only Token Relay page as the homepage.
// - trusted.tokenrelay.sh ("trusted"): the same for TrustedRouter.
//
// The nebius, aisa and trusted homepages are prerendered at /nebius, /aisa and
// /trusted. On their
// hosts the build (scripts/add-edition-routes.mjs) serves them at "/", and the
// router (router.tsx) maps "/" to that path in the browser, so hydration
// matches what was served. /token-relay is a real page; vercel.json redirects
// it to "/" on every host but the Nebius one.
//
// /events works the same way: the Nebius host shows the Nebius and Tavily
// calendars, and every other host shows the Bay Area builder calendar, which
// is prerendered at /builder-events. So does /projects: the Nebius host shows
// /nebius-projects, without the general open source list.
export type Edition = "any" | "nebius" | "aisa" | "trusted";

/** The editions that are the Token Relay page for one provider other than Nebius. */
export type ProviderEdition = "aisa" | "trusted";

export const NEBIUS_HOST = "nebius.tokenrelay.sh";
export const AISA_HOST = "aisa.tokenrelay.sh";
export const TRUSTED_HOST = "trusted.tokenrelay.sh";

/**
 * Per edition, the addresses that show a page prerendered somewhere else:
 * [address in the browser, path of the prerendered page].
 */
export const EDITION_PAGES: Readonly<Record<Edition, readonly (readonly [string, string])[]>> = {
  any: [["/events", "/builder-events"]],
  nebius: [
    ["/", "/nebius"],
    ["/projects", "/nebius-projects"],
  ],
  aisa: [
    ["/", "/aisa"],
    ["/events", "/builder-events"],
  ],
  trusted: [
    ["/", "/trusted"],
    ["/events", "/builder-events"],
  ],
};

/** The edition this browser is on, from the hostname. "any" on the server. */
export function hostEdition(): Edition {
  if (typeof window === "undefined") return "any";
  const host = window.location.hostname;
  if (host.startsWith("nebius.")) return "nebius";
  if (host.startsWith("aisa.")) return "aisa";
  if (host.startsWith("trusted.")) return "trusted";
  return "any";
}
