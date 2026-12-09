import { createFileRoute } from "@tanstack/react-router";
import { HomePage, homeHead } from "../components/HomePage";

// The homepage of aisa.tokenrelay.sh, served there at "/" (see
// scripts/add-edition-routes.mjs): Token Relay for AIsa only.
export const Route = createFileRoute("/aisa")({
  head: () => homeHead("aisa"),
  component: AisaHome,
});

function AisaHome() {
  return <HomePage edition="aisa" />;
}
