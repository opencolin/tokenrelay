import { createFileRoute } from "@tanstack/react-router";
import { HomePage, homeHead } from "../components/HomePage";

// The homepage of trusted.tokenrelay.sh, served there at "/" (see
// scripts/add-edition-routes.mjs): Token Relay for TrustedRouter only.
export const Route = createFileRoute("/trusted")({
  head: () => homeHead("trusted"),
  component: TrustedHome,
});

function TrustedHome() {
  return <HomePage edition="trusted" />;
}
