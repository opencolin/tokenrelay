import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  server: {
    port: 3000,
  },
  plugins: [
    nitro({
      preset: "vercel",
      output: {
        dir: "../.vercel/output",
      },
    }),
    tsConfigPaths(),
    tanstackStart({
      prerender: {
        enabled: true,
        // /dashboard reads an auth cookie via a server loader; prerendering it
        // bakes a single static "not authed" snapshot that ignores every
        // visitor's cookie, so login never sticks. Same for its API route.
        //
        // /ecosystem, /library and /cookbook are not app routes: vercel.json
        // redirects them into the static site proxied under
        // /nebius-ecosystem-cookbook, so the crawler must not follow the nav
        // links to them.
        filter: ({ path }) =>
          !path.startsWith("/dashboard") &&
          !path.startsWith("/api/") &&
          !/^\/(ecosystem|library|cookbook|nebius-ecosystem-cookbook)(\/|$)/.test(path),
      },
    }),
    viteReact(),
    tailwindcss(),
  ],
});
