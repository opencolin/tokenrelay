import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

// scripts/sync-events.mjs is plain JS outside the workspace packages; load it
// by URL so the scraper's parsing is covered without a build step.
const scriptUrl = pathToFileURL(
  path.resolve(import.meta.dirname, "../../../scripts/sync-events.mjs"),
).href;
const sync = (await import(/* @vite-ignore */ scriptUrl)) as Record<string, any>;

describe("sync-events", () => {
  it("reads the listing JSON embedded in a page", () => {
    const html = `<html><script id="__NEXT_DATA__" type="application/json">{"props":{"a":1}}</script></html>`;
    expect(sync.extractNextData(html)).toEqual({ props: { a: 1 } });
    expect(() => sync.extractNextData("<html></html>")).toThrow(/__NEXT_DATA__/);
  });

  it("normalizes a Luma event in the event's own time zone", () => {
    const event = sync.normalizeLumaEntry(
      {
        event: {
          api_id: "evt-1",
          name: "Tokyo Hackathon",
          url: "abc123",
          start_at: "2026-12-12T00:30:00.000Z",
          end_at: "2026-12-12T08:30:00.000Z",
          timezone: "Asia/Tokyo",
          location_type: "offline",
          visibility: "public",
          cover_url: "https://images.lumacdn.com/x.png",
          geo_address_info: { city_state: "Shinjuku City, Japan" },
        },
        calendar: { name: "+81Builders" },
      },
      "nebius-community",
    );
    expect(event).toMatchObject({
      id: "luma:evt-1",
      url: "https://luma.com/abc123",
      day: "2026-12-12",
      endDay: "2026-12-12",
      location: "Shinjuku City, Japan",
      host: "+81Builders",
      sources: ["nebius-community"],
    });
    expect(event.time).toMatch(/^9:30 AM/);
  });

  it("handles externally hosted Luma listings and skips private ones", () => {
    const external = sync.normalizeLumaEntry(
      {
        api_id: "calev-9",
        event: {
          name: "Elsewhere Hack",
          url: "https://example.com/hack",
          start_at: "2026-12-13T13:00:00.000Z",
          duration_interval: "P0Y0M1DT12H0M0S",
          timezone: "America/New_York",
        },
      },
      "tavily",
    );
    expect(external).toMatchObject({
      id: "luma:calev-9",
      url: "https://example.com/hack",
      end: "2026-12-15T01:00:00.000Z",
    });
    expect(
      sync.normalizeLumaEntry(
        {
          event: {
            api_id: "e",
            name: "n",
            url: "u",
            start_at: "2026-01-01T00:00:00Z",
            visibility: "private",
          },
        },
        "tavily",
      ),
    ).toBeNull();
    expect(
      sync.normalizeLumaEntry(
        {
          event: {
            api_id: "e",
            name: "n",
            url: "http://insecure.example",
            start_at: "2026-01-01T00:00:00Z",
          },
        },
        "tavily",
      ),
    ).toBeNull();
  });

  it("normalizes nebius.com items from their wall-clock dates", () => {
    const allDay = sync.normalizeNebiusItem(
      {
        slug: "neurips-2026",
        url: "/events/neurips-2026",
        title: "NeurIPS 2026",
        dateStart: "2026-12-06T00:00:00Z",
        date: "2026-12-12T23:59:59Z",
        online: false,
        type: "Conference",
        city: "Sydney",
        country: "Australia",
      },
      "nebius",
    );
    expect(allDay).toMatchObject({
      id: "nebius:neurips-2026",
      url: "https://nebius.com/events/neurips-2026",
      day: "2026-12-06",
      endDay: "2026-12-12",
      location: "Sydney, Australia",
      type: "Conference",
    });
    expect(allDay.time).toBeUndefined();

    const evening = sync.normalizeNebiusItem(
      {
        slug: "x",
        title: "Meetup",
        dateStart: "2026-12-10T21:00:00+01:00",
        date: "2026-12-10T21:00:00+01:00",
      },
      "nebius",
    );
    expect(evening.time).toBe("9:00 PM UTC+1");
    expect(evening.day).toBe("2026-12-10");
  });

  it("drops finished events, merges duplicates and sorts by start", () => {
    const base = { online: false, day: "2026-12-12", endDay: "2026-12-12" };
    const merged = sync.mergeEvents(
      [
        {
          ...base,
          id: "luma:b",
          title: "Later",
          start: "2026-12-12T10:00:00.000Z",
          end: "2026-12-12T12:00:00.000Z",
          sources: ["tavily"],
        },
        {
          ...base,
          id: "luma:a",
          title: "Shared Event",
          start: "2026-12-12T09:00:00.000Z",
          end: "2026-12-12T11:00:00.000Z",
          sources: ["tavily"],
        },
        {
          ...base,
          id: "luma:a",
          title: "Shared Event",
          start: "2026-12-12T09:00:00.000Z",
          end: "2026-12-12T11:00:00.000Z",
          sources: ["nebius-community"],
        },
        {
          ...base,
          id: "nebius:shared",
          title: "Shared  event!",
          start: "2026-12-12T00:00:00.000Z",
          end: "2026-12-12T23:59:59.000Z",
          sources: ["nebius"],
        },
        {
          ...base,
          id: "luma:old",
          title: "Over",
          start: "2026-12-01T09:00:00.000Z",
          end: "2026-12-01T11:00:00.000Z",
          sources: ["tavily"],
        },
      ],
      new Date("2026-12-10T00:00:00Z"),
    );
    expect(merged.map((e: any) => e.id)).toEqual(["luma:a", "luma:b"]);
    expect(merged[0].sources).toEqual(["nebius", "nebius-community", "tavily"]);
  });

  it("keeps only an approximate coordinate", () => {
    expect(sync.approximateCoordinate({ latitude: 35.68611855, longitude: 139.72141814 })).toEqual({
      lat: 35.7,
      lon: 139.7,
    });
    expect(sync.approximateCoordinate(null)).toEqual({});
    expect(sync.approximateCoordinate({ latitude: 200, longitude: 0 })).toEqual({});
  });

  it("parses ISO durations", () => {
    expect(sync.durationMs("P0Y0M0DT12H0M0S")).toBe(12 * 3600_000);
    expect(sync.durationMs("P0Y0M6DT1H30M0S")).toBe((6 * 24 + 1.5) * 3600_000);
    expect(sync.durationMs(undefined)).toBe(0);
  });
});
