import { createFileRoute } from "@tanstack/react-router";
import { NebiusHub } from "../components/NebiusHub";
import { NEBIUS_HOST } from "../lib/edition";

// The homepage of nebius.tokenrelay.sh, served there at "/" (see
// scripts/add-edition-routes.mjs).
export const Route = createFileRoute("/nebius")({
  head: () => ({
    meta: [
      { title: "Tools, events and projects for builders on Nebius" },
      {
        name: "description",
        content:
          "A community-run home for people building on Nebius: Token Relay for coding agents, events, hackathon projects, workshops and free credits.",
      },
      { property: "og:title", content: "Tools, events and projects for builders on Nebius" },
    ],
    links: [{ rel: "canonical", href: `https://${NEBIUS_HOST}/` }],
  }),
  component: NebiusHub,
});
