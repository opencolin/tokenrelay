import { createFileRoute } from "@tanstack/react-router";
import { HomePage, homeHead } from "../components/HomePage";

export const Route = createFileRoute("/")({
  head: () => homeHead("any"),
  component: Home,
});

function Home() {
  return <HomePage edition="any" />;
}
