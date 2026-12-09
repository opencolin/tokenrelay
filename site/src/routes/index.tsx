import { createFileRoute } from "@tanstack/react-router";
import { HomePage, homeHead } from "../components/HomePage";

export const Route = createFileRoute("/")({
  head: () => homeHead(false),
  component: Home,
});

function Home() {
  return <HomePage />;
}
