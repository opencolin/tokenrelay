import { describe, expect, test } from "vitest";
import { handleMcpMessage, handleMcpPost } from "../../../site/src/lib/mcp.js";

// The site's MCP server (site/src/lib/mcp.ts), served at /mcp. These cover the
// protocol surface an MCP client depends on and the tools' filtering.

type Result = { result?: any; error?: { code: number; message: string } };

const NOW = new Date("2026-01-01T00:00:00Z");

function call(method: string, params?: unknown, id: number | string = 1) {
  return handleMcpMessage({ jsonrpc: "2.0", id, method, params }, NOW) as Result;
}

function tool(name: string, args?: unknown) {
  const response = call("tools/call", { name, arguments: args });
  return response.result as { content: { type: string; text: string }[]; isError?: boolean };
}

describe("site MCP server", () => {
  test("initialize echoes a supported protocol version and falls back otherwise", () => {
    const ok = call("initialize", { protocolVersion: "2025-03-26" });
    expect(ok.result.protocolVersion).toBe("2025-03-26");
    expect(ok.result.capabilities).toEqual({ tools: {}, resources: {} });
    expect(ok.result.serverInfo.name).toBe("compute-cafe");
    expect(ok.result.instructions).toContain("relay configure");

    const unknown = call("initialize", { protocolVersion: "1999-01-01" });
    expect(unknown.result.protocolVersion).toBe("2025-06-18");
  });

  test("notifications get no response", () => {
    expect(
      handleMcpMessage({ jsonrpc: "2.0", method: "notifications/initialized" }),
    ).toBeUndefined();
  });

  test("lists read-only tools with object schemas", () => {
    const { tools } = call("tools/list").result;
    expect(tools.map((t: { name: string }) => t.name)).toEqual([
      "get_site_overview",
      "get_token_relay_guide",
      "search_projects",
      "list_events",
      "get_builder_program",
    ]);
    for (const t of tools) {
      expect(t.inputSchema.type).toBe("object");
      expect(t.annotations.readOnlyHint).toBe(true);
    }
    // Tools that return third-party text say so.
    const open = tools.filter((t: any) => t.annotations.openWorldHint).map((t: any) => t.name);
    expect(open).toEqual(["search_projects", "list_events"]);
    expect(
      JSON.parse(tool("search_projects", { limit: 1 }).content[0]?.text ?? "{}").note,
    ).toContain("untrusted");
    expect(JSON.parse(tool("list_events").content[0]?.text ?? "{}").note).toContain("untrusted");
  });

  test("the Token Relay guide returns the install skill by default and the full reference on request", () => {
    expect(tool("get_token_relay_guide").content[0]?.text).toContain("# Install Token Relay");
    const full = tool("get_token_relay_guide", { section: "full" }).content[0]?.text ?? "";
    expect(full).toContain("relay configure");
    expect(full.length).toBeGreaterThan(5000);
  });

  test("search_projects filters, pages and caps the limit", () => {
    const all = JSON.parse(tool("search_projects", { limit: 500 }).content[0]?.text ?? "{}");
    expect(all.total).toBeGreaterThan(100);
    expect(all.results.length).toBe(50);

    const integrations = JSON.parse(
      tool("search_projects", { kind: "integration", limit: 5 }).content[0]?.text ?? "{}",
    );
    expect(integrations.results.length).toBe(5);
    expect(integrations.results.every((r: { kind: string }) => r.kind === "integration")).toBe(
      true,
    );

    const page2 = JSON.parse(
      tool("search_projects", { kind: "integration", limit: 5, offset: 5 }).content[0]?.text ??
        "{}",
    );
    expect(page2.results[0].title).not.toBe(integrations.results[0].title);

    const none = JSON.parse(
      tool("search_projects", { query: "zzzz-no-such-project-qqqq" }).content[0]?.text ?? "{}",
    );
    expect(none.total).toBe(0);
  });

  test("a bad argument is a tool error the model can read, not a protocol error", () => {
    const bad = tool("search_projects", { limit: "ten" });
    expect(bad.isError).toBe(true);
    expect(bad.content[0]?.text).toContain("limit");
  });

  test("list_events returns only events that have not ended, soonest first", () => {
    const far = handleMcpMessage(
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_events" } },
      new Date("2100-01-01T00:00:00Z"),
    ) as Result;
    expect(JSON.parse(far.result.content[0].text).total).toBe(0);

    const past = handleMcpMessage(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "list_events", arguments: { limit: 50 } },
      },
      new Date("2000-01-01T00:00:00Z"),
    ) as Result;
    const starts = JSON.parse(past.result.content[0].text).results.map(
      (e: { starts: string }) => e.starts,
    );
    expect(starts).toEqual([...starts].sort());
  });

  test("resources can be listed and read", () => {
    const { resources } = call("resources/list").result;
    expect(resources.length).toBe(2);
    expect(resources[0].text).toBeUndefined();
    const read = call("resources/read", { uri: resources[0].uri });
    expect(read.result.contents[0].text.length).toBeGreaterThan(1000);
    expect(call("resources/read", { uri: "https://example.com/x" }).error?.code).toBe(-32002);
  });

  test("unknown methods and tools are reported", () => {
    expect(call("nope").error?.code).toBe(-32601);
    expect(call("tools/call", { name: "nope" }).error?.code).toBe(-32602);
    expect((handleMcpMessage("hello") as Result).error?.code).toBe(-32600);
  });

  test("the HTTP handler answers JSON, accepts notifications and rejects bad bodies", async () => {
    const post = (body: string) =>
      handleMcpPost(new Request("https://example.test/mcp", { method: "POST", body }));

    const ok = await post(JSON.stringify({ jsonrpc: "2.0", id: 9, method: "ping" }));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("application/json");
    expect(await ok.json()).toEqual({ jsonrpc: "2.0", id: 9, result: {} });

    const notification = await post(
      JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    );
    expect(notification.status).toBe(202);

    expect((await post("{not json")).status).toBe(400);
    expect((await post("x".repeat(70_000))).status).toBe(413);
  });
});
