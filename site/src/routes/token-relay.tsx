import { createFileRoute } from "@tanstack/react-router";
import { HomePage, homeHead } from "../components/HomePage";

// The Nebius-only Token Relay page, reached on nebius.tokenrelay.sh. On every
// other host vercel.json redirects /token-relay to the homepage.
export const Route = createFileRoute("/token-relay")({
  head: () => homeHead("nebius"),
  component: NebiusTokenRelay,
});

function NebiusTokenRelay() {
  return <HomePage edition="nebius" />;
}
