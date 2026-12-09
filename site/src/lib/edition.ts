// The site has two editions. tokenrelay.sh has Token Relay as its homepage and
// shows every provider. nebius.tokenrelay.sh has the builder hub as its
// homepage and a Nebius-only Token Relay page at /token-relay.
//
// The hub is prerendered at /nebius. On the Nebius host the build
// (scripts/add-edition-routes.mjs) serves it at "/", and the router
// (router.tsx) maps "/" to /nebius in the browser, so hydration matches what
// was served. /token-relay is a real page; vercel.json redirects it to "/" on
// every other host.
export const NEBIUS_HOST = "nebius.tokenrelay.sh";

export function isNebiusHost(): boolean {
  return typeof window !== "undefined" && window.location.hostname.startsWith("nebius.");
}
