import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

// scripts/sync-builder-events.mjs is plain JS outside the workspace packages.
const script = await import(
  pathToFileURL(path.resolve(import.meta.dirname, "../../../scripts/sync-builder-events.mjs")).href
);

const sample = {
  name: "  Agents   Hack Night ",
  date: "2026-12-09",
  time: "6:30 PM",
  kind: "hackathon",
  city: "San Francisco",
  lat: 37.77493,
  lng: -122.41942,
  topics: ["AI", "Engineering"],
  hosts: ["Ada", "Grace"],
  link: "https://example.com/event",
  listed_by: "example.com",
  address: "1 Secret St",
};

describe("sync-builder-events", () => {
  it("normalizes a Build Week event to the events.json shape", () => {
    const event = script.normalizeBuildWeekEvent(sample);
    expect(event).toMatchObject({
      title: "Agents Hack Night",
      url: "https://example.com/event",
      // 6:30 PM Pacific standard time
      start: "2026-12-10T02:30:00.000Z",
      day: "2026-12-09",
      endDay: "2026-12-09",
      time: "6:30 PM PT",
      location: "San Francisco",
      online: false,
      host: "Ada, Grace",
      type: "Hackathon",
      topics: ["AI", "Engineering"],
      lat: 37.8,
      lon: -122.4,
      sources: ["buildweek"],
    });
    expect(event.id).toMatch(/^buildweek:[0-9a-f]{16}$/);
    // Street addresses are not kept.
    expect(JSON.stringify(event)).not.toContain("Secret");
  });

  it("follows daylight saving time", () => {
    expect(script.pacificDate("2026-07-01", "9:00 AM").toISOString()).toBe(
      "2026-07-01T16:00:00.000Z",
    );
  });

  it("drops events without a usable title, date or http link", () => {
    expect(script.normalizeBuildWeekEvent({ ...sample, link: "javascript:alert(1)" })).toBeNull();
    expect(script.normalizeBuildWeekEvent({ ...sample, name: " " })).toBeNull();
    expect(script.normalizeBuildWeekEvent({ ...sample, date: "soon" })).toBeNull();
  });

  it("keeps upcoming events only, once each, soonest first", () => {
    const later = script.normalizeBuildWeekEvent({ ...sample, date: "2026-12-20" });
    const sooner = script.normalizeBuildWeekEvent(sample);
    const past = script.normalizeBuildWeekEvent({ ...sample, date: "2026-12-01" });
    const now = new Date("2026-12-09T12:00:00Z");
    expect(script.upcomingEvents([later, past, sooner, sooner], now).map((e) => e.day)).toEqual([
      "2026-12-09",
      "2026-12-20",
    ]);
  });

  it("reads a tool result sent as JSON or as an event stream", () => {
    const message = { result: { content: [{ type: "text", text: '{"events":[],"more":false}' }] } };
    expect(script.toolPayload(JSON.stringify(message))).toEqual({ events: [], more: false });
    expect(script.toolPayload(`event: message\ndata: ${JSON.stringify(message)}\n\n`)).toEqual({
      events: [],
      more: false,
    });
  });
});
