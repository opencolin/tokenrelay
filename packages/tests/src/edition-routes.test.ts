import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs build script without types
import { EDITION_HOMES, withEditionRoutes } from "../../../scripts/add-edition-routes.mjs";

describe("edition routes", () => {
  it("serves each host edition's homepage at / ahead of the existing routes", () => {
    const config = withEditionRoutes({ version: 3, routes: [{ handle: "filesystem" }] });
    expect(config.routes).toEqual([
      { src: "^/$", has: [{ type: "host", value: "nebius.tokenrelay.sh" }], dest: "/nebius" },
      { src: "^/$", has: [{ type: "host", value: "aisa.tokenrelay.sh" }], dest: "/aisa" },
      { handle: "filesystem" },
    ]);
  });

  it("does not add the routes twice", () => {
    const once = withEditionRoutes({ routes: [] });
    expect(withEditionRoutes(once).routes).toHaveLength(EDITION_HOMES.length);
  });
});
