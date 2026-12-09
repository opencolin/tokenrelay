// The site has two editions of the homepage. tokenrelay.sh shows every provider;
// nebius.tokenrelay.sh shows Nebius Token Factory only. the build (scripts/add-edition-routes.mjs)
// serves the prerendered /nebius page at "/" on that host, and the router (router.tsx)
// maps "/" to /nebius in the browser there, so hydration matches what was served.
export const NEBIUS_HOST = "nebius.tokenrelay.sh";

export function isNebiusHost(): boolean {
  return typeof window !== "undefined" && window.location.hostname.startsWith("nebius.");
}
