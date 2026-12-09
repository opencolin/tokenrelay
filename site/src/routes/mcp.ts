import { createFileRoute } from "@tanstack/react-router";
import { handleMcpPost, mcpMethodNotAllowed, mcpPreflight } from "../lib/mcp";

// The site's MCP server (Streamable HTTP, stateless). See site/src/lib/mcp.ts.
export const Route = createFileRoute("/mcp")({
  server: {
    handlers: {
      POST: ({ request }) => handleMcpPost(request),
      GET: () => mcpMethodNotAllowed(),
      DELETE: () => mcpMethodNotAllowed(),
      OPTIONS: () => mcpPreflight(),
    },
  },
});
