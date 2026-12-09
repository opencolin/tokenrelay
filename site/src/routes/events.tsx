import { createFileRoute } from "@tanstack/react-router";
import { EventsPage, type EventItem } from "../components/EventsPage";
import data from "../data/events.json";

// The Nebius and Tavily events list, shown at /events on nebius.tokenrelay.sh.
// Every other host serves /builder-events at this address (see
// scripts/add-edition-routes.mjs).
export const Route = createFileRoute("/events")({
  head: () => ({
    meta: [
      { title: "Events - Token Relay" },
      {
        name: "description",
        content:
          "Upcoming hackathons, meetups, webinars and conferences from Nebius, the Nebius developer and startup communities, and Tavily - refreshed automatically.",
      },
    ],
  }),
  component: Events,
});

function Events() {
  return (
    <EventsPage
      events={data.events as EventItem[]}
      sources={data.sources}
      filterBy="source"
      intro="Hackathons, meetups, webinars and conferences from Nebius, its developer and startup communities, and Tavily."
      sourcesBlurb="This list is collected automatically from the calendars below, a few times a day. Subscribe to one to hear about new events first."
    />
  );
}
