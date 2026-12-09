import { createRouter } from "@tanstack/react-router";
import { EDITION_HOME, hostEdition } from "./lib/edition";
import { routeTree } from "./routeTree.gen";

// On nebius.tokenrelay.sh and aisa.tokenrelay.sh the address bar says "/"
// while the router shows that host's own homepage, matching the prerendered
// page served there (scripts/add-edition-routes.mjs).
function homeRewrite(home: string) {
  return {
    input: ({ url }: { url: URL }) => {
      if (url.pathname === "/") url.pathname = home;
      return url;
    },
    output: ({ url }: { url: URL }) => {
      if (url.pathname === home) url.pathname = "/";
      return url;
    },
  };
}

export function getRouter() {
  const edition = hostEdition();
  return createRouter({
    routeTree,
    scrollRestoration: true,
    rewrite: edition === "any" ? undefined : homeRewrite(EDITION_HOME[edition]),
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
