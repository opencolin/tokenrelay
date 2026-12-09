import { createFileRoute } from "@tanstack/react-router";
import { EventsPage, type EventItem } from "../components/EventsPage";
import data from "../data/builder-events.json";

// Bay Area builder events from Build Week, shown at /events on tokenrelay.sh
// and aisa.tokenrelay.sh (see scripts/add-edition-routes.mjs and router.tsx).
// The file is written by scripts/sync-builder-events.mjs.
export const Route = createFileRoute("/builder-events")({
  head: () => ({
    meta: [
      { title: "Events - Token Relay" },
      {
        name: "description",
        content:
          "Upcoming hackathons, demo days, talks and socials for builders in San Francisco and the Bay Area, from Build Week - refreshed automatically.",
      },
    ],
  }),
  component: BuilderEvents,
});

function BuilderEvents() {
  return (
    <EventsPage
      events={data.events as EventItem[]}
      sources={data.sources}
      filterBy="type"
      edition="any"
      intro="Hackathons, demo days, talks and socials for builders in San Francisco and the Bay Area, from Build Week."
      sourcesBlurb="This list is collected automatically, once a day, from the Build Week calendar, which colinslist also carries. Each event links to its organizer's page."
    />
  );
}
