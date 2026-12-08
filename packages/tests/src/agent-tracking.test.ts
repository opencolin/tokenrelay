import { describe, expect, it } from "vitest";
import {
  MIDDLEWARE_NAME,
  MIDDLEWARE_SRC,
  withMiddlewareRoute,
  // @ts-expect-error plain .mjs build script, no types
} from "../../../scripts/add-agent-tracking.mjs";

describe("agent tracking middleware route", () => {
  const src = new RegExp(MIDDLEWARE_SRC);

  it("covers pages and the files agents fetch", () => {
    for (const path of ["/", "/events", "/projects", "/skill.md", "/llms.txt", "/install.sh"]) {
      expect(src.test(path), path).toBe(true);
    }
  });

  it("skips assets, the API, the dashboard and the CLI update files", () => {
    for (const path of [
      "/assets/index-abc.js",
      "/api/telemetry",
      "/dashboard",
      "/latest.json",
      "/tokenrelay.js",
      "/favicon.ico",
    ]) {
      expect(src.test(path), path).toBe(false);
    }
  });

  it("puts the route first and does not add it twice", () => {
    const once = withMiddlewareRoute({ version: 3, routes: [{ handle: "filesystem" }] });
    const twice = withMiddlewareRoute(once);
    expect(twice.routes).toHaveLength(2);
    expect(twice.routes[0]).toMatchObject({ middlewarePath: MIDDLEWARE_NAME, continue: true });
    expect(twice.version).toBe(3);
  });
});
