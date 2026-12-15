import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs build script without types
import { EDITION_ROUTES, withEditionRoutes } from "../../../scripts/add-edition-routes.mjs";

describe("edition routes", () => {
  it("puts the host routes ahead of the existing ones", () => {
    const config = withEditionRoutes({ version: 3, routes: [{ handle: "filesystem" }] });
    expect(config.routes).toEqual([
      { src: "^/$", has: [{ type: "host", value: "nebius.tokenrelay.sh" }], dest: "/nebius" },
      { src: "^/$", has: [{ type: "host", value: "aisa.tokenrelay.sh" }], dest: "/aisa" },
      {
        src: "^/$",
        has: [{ type: "host", value: "trusted.tokenrelay.sh" }],
        dest: "/trusted",
      },
      {
        src: "^/events/?$",
        missing: [{ type: "host", value: "nebius.tokenrelay.sh" }],
        dest: "/builder-events",
      },
      {
        src: "^/projects/?$",
        has: [{ type: "host", value: "nebius.tokenrelay.sh" }],
        dest: "/nebius-projects",
      },
      { handle: "filesystem" },
    ]);
  });

  it("does not add the routes twice", () => {
    const once = withEditionRoutes({ routes: [] });
    expect(withEditionRoutes(once).routes).toHaveLength(EDITION_ROUTES.length);
  });
});
