/// <reference types="vite/client" />
import type { ReactNode } from "react";
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import appCss from "../styles/app.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Compute.Coffee - tools, events and projects for builders on Nebius" },
      {
        name: "description",
        content:
          "A community-run home for people building on Nebius: Token Relay for coding agents, upcoming events, a searchable list of projects and workshops, and free credits.",
      },
      { property: "og:title", content: "Compute.Coffee" },
      {
        property: "og:description",
        content:
          "Token Relay, events, projects, workshops and credits for builders on Nebius. Community-run.",
      },
      { property: "og:image", content: "/nebius-token-factory.png" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Compute.Coffee" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "Compute.Coffee" },
      { name: "twitter:image", content: "/nebius-token-factory.png" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/nebius-token-factory.png", type: "image/png" },
      { rel: "apple-touch-icon", href: "/nebius-token-factory.png" },
      { rel: "llms-txt", href: "/llms.txt" },
    ],
  }),
  component: RootComponent,
});

function RootComponent() {
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  );
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
