import { createFileRoute } from "@tanstack/react-router";
import { ProjectsPage } from "../components/ProjectsPage";

// The page lives in its own component so that the project catalog, which is
// large, is only downloaded on /projects: anything this file uses outside
// `component` ends up in the script every page loads.
export const Route = createFileRoute("/projects")({
  head: () => ({
    meta: [
      { title: "Projects - Token Relay" },
      {
        name: "description",
        content:
          "One searchable list of community projects, hackathon builds, open source tools, Token Factory Cookbook recipes, partner integrations and learning resources.",
      },
    ],
  }),
  component: ProjectsPage,
});
