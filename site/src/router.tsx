import { createRouter } from "@tanstack/react-router";
import { EDITION_PAGES, hostEdition } from "./lib/edition";
import { routeTree } from "./routeTree.gen";

// Some addresses show a page that is prerendered under another path, depending
// on the host (see lib/edition.ts). The address bar keeps the public address
// while the router shows that page, matching what the server sent
// (scripts/add-edition-routes.mjs).
function pageRewrite(pages: readonly (readonly [string, string])[]) {
  const shown = new Map(pages.map(([address, page]) => [address, page]));
  const address = new Map(pages.map(([addr, page]) => [page, addr]));
  const trim = (pathname: string) => (pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname);
  return {
    input: ({ url }: { url: URL }) => {
      const page = shown.get(trim(url.pathname));
      if (page) url.pathname = page;
      return url;
    },
    output: ({ url }: { url: URL }) => {
      const addr = address.get(trim(url.pathname));
      if (addr) url.pathname = addr;
      return url;
    },
  };
}

export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    rewrite: typeof window === "undefined" ? undefined : pageRewrite(EDITION_PAGES[hostEdition()]),
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
