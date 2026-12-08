/// <reference types="vite/client" />
import type { ReactNode } from "react";
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import appCss from "../styles/app.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      {
        title: "Token Relay - GLM-5.4 for Claude Code, Codex, OpenCode & Pi Code | Compute.Coffee",
      },
      {
        name: "description",
        content:
          "A local relay that runs Claude Code, Codex, OpenCode, and Pi Code on Z.ai GLM-5.4, or any model on Nebius Token Factory - 1M context, short commands, zero edits to your real tool config.",
      },
      { property: "og:title", content: "Token Relay" },
      {
        property: "og:description",
        content:
          "Run your coding agents on GLM-5.4 and every Nebius Token Factory model. One install, four harnesses, config-free.",
      },
      { property: "og:image", content: "/nebius-token-factory.png" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Compute.Coffee" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "Token Relay" },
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
