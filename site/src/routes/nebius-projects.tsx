import { createFileRoute } from "@tanstack/react-router";
import { ProjectsPage } from "../components/ProjectsPage";
import { NEBIUS_HOST } from "../lib/edition";

// The projects list of nebius.tokenrelay.sh, served there at "/projects" (see
// scripts/add-edition-routes.mjs). It leaves out the general open source list
// and the site author's own projects.
export const Route = createFileRoute("/nebius-projects")({
  head: () => ({
    meta: [
      { title: "Projects - Token Relay" },
      {
        name: "description",
        content:
          "One searchable list of Token Factory Cookbook recipes, community projects, hackathon builds, partner integrations and learning resources for building on Nebius.",
      },
    ],
    links: [{ rel: "canonical", href: `https://${NEBIUS_HOST}/projects` }],
  }),
  component: NebiusProjects,
});

function NebiusProjects() {
  return <ProjectsPage edition="nebius" />;
}
