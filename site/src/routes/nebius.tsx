import { createFileRoute } from "@tanstack/react-router";
import { HomePage, homeHead } from "../components/HomePage";

// The Nebius-only edition of the homepage. nebius.tokenrelay.sh serves this
// page at "/" (see scripts/add-edition-routes.mjs).
export const Route = createFileRoute("/nebius")({
  head: () => homeHead(true),
  component: NebiusHome,
});

function NebiusHome() {
  return <HomePage nebiusOnly />;
}
