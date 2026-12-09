import { createRouter } from "@tanstack/react-router";
import { isNebiusHost } from "./lib/edition";
import { routeTree } from "./routeTree.gen";

// On nebius.tokenrelay.sh the address bar says "/" while the router shows the
// /nebius page, matching the prerendered page served there (scripts/add-edition-routes.mjs).
const nebiusHomeRewrite = {
  input: ({ url }: { url: URL }) => {
    if (url.pathname === "/") url.pathname = "/nebius";
    return url;
  },
  output: ({ url }: { url: URL }) => {
    if (url.pathname === "/nebius") url.pathname = "/";
    return url;
  },
};

export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    rewrite: isNebiusHost() ? nebiusHomeRewrite : undefined,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
