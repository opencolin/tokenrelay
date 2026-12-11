import { describe, expect, test } from "vitest";
import { McpClient, McpError, parseRpcReply } from "../../cli/src/lib/aisa-mcp-client.js";
import {
  formatAccountResult,
  formatSearchResult,
  formatStatus,
  formatToolList,
  formatToolResult,
  runToolsCli,
  toolsStatus,
} from "../../cli/src/lib/commands/tools.js";
import { AISA_MCP_URL } from "../../cli/src/lib/tool-servers.js";

const KEY = "sk-aisa-secret";
const env = (values: Record<string, string>) => values as NodeJS.ProcessEnv;
const withKey = env({ TOKENRELAY_AISA_TOOLS_KEY: KEY });

type Call = { method: string; params: any; headers: Record<string, string> };

/** A stand-in for AIsa's server: records calls and answers the basics. */
function fakeServer(
  options: {
    sse?: boolean;
    rejectFirst?: number;
    status?: number;
    callTool?: (name: string, args: any) => unknown;
  } = {},
) {
  const calls: Call[] = [];
  let rejected = 0;
  const fetchImpl = (async (url: any, init: any) => {
    expect(String(url)).toBe(AISA_MCP_URL);
    const body = JSON.parse(init.body);
    calls.push({ method: body.method, params: body.params, headers: init.headers });
    if (options.status) {
      return new Response("nope", { status: options.status });
    }
    if (rejected < (options.rejectFirst ?? 0)) {
      rejected += 1;
      return new Response("{}", { status: 401 });
    }
    if (body.id === undefined) {
      return new Response(null, { status: 202 });
    }
    let result: unknown = {};
    if (body.method === "tools/list") {
      result = {
        tools: [
          { name: "search", description: "Find a tool for a task. More detail here." },
          { name: "account", description: "Balance and plan" },
        ],
      };
    } else if (body.method === "tools/call") {
      result = options.callTool?.(body.params.name, body.params.arguments) ?? {
        content: [{ type: "text", text: JSON.stringify({ ok: true }) }],
      };
    }
    const reply = JSON.stringify({ jsonrpc: "2.0", id: body.id, result });
    return options.sse
      ? new Response(`event: message\ndata: ${reply}\n\n`, {
          headers: { "content-type": "text/event-stream", "mcp-session-id": "s1" },
        })
      : new Response(reply, {
          headers: { "content-type": "application/json", "mcp-session-id": "s1" },
        });
  }) as typeof fetch;
  return { calls, fetch: fetchImpl };
}

async function run(args: string[], options: Parameters<typeof fakeServer>[0] = {}, json = false) {
  const server = fakeServer(options);
  let out = "";
  await runToolsCli({
    args,
    json,
    env: withKey,
    fetch: server.fetch,
    write: (text) => (out += text),
  });
  return { out, calls: server.calls };
}

describe("parseRpcReply", () => {
  test("reads a JSON body and an event stream, matching the request id", () => {
    expect(parseRpcReply('{"id":2,"result":{"a":1}}', "application/json", 2)).toEqual({ a: 1 });
    const stream = 'data: {"method":"notifications/progress"}\n\ndata: {"id":3,"result":7}\n\n';
    expect(parseRpcReply(stream, "text/event-stream; charset=utf-8", 3)).toBe(7);
  });

  test("surfaces a server error and a missing reply", () => {
    expect(() =>
      parseRpcReply('{"id":1,"error":{"message":"bad tool"}}', "application/json", 1),
    ).toThrow("bad tool");
    expect(() => parseRpcReply("not json", "application/json", 1)).toThrow(McpError);
  });
});

describe("McpClient", () => {
  test("initializes once, carries the session id, and sends the key as a bearer header", async () => {
    const server = fakeServer({ sse: true });
    const client = new McpClient({ url: AISA_MCP_URL, key: KEY, fetch: server.fetch });
    expect((await client.listTools()).map((tool) => tool.name)).toEqual(["search", "account"]);
    await client.callTool("account");
    expect(server.calls.map((call) => call.method)).toEqual([
      "initialize",
      "notifications/initialized",
      "tools/list",
      "tools/call",
    ]);
    expect(server.calls[0]!.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(server.calls[0]!.headers["mcp-session-id"]).toBeUndefined();
    expect(server.calls[2]!.headers["mcp-session-id"]).toBe("s1");
  });

  test("retries a refused first connection once, then gives up", async () => {
    const once = fakeServer({ rejectFirst: 1 });
    await new McpClient({ url: AISA_MCP_URL, key: KEY, fetch: once.fetch }).listTools();
    expect(once.calls.filter((call) => call.method === "initialize")).toHaveLength(2);

    const always = fakeServer({ rejectFirst: 5 });
    await expect(
      new McpClient({ url: AISA_MCP_URL, key: KEY, fetch: always.fetch }).listTools(),
    ).rejects.toMatchObject({ status: 401 });
    expect(always.calls).toHaveLength(2);
  });
});

describe("relay tools status", () => {
  test("reports each server and why one is off", () => {
    expect(toolsStatus(withKey, false).aisa).toEqual({ on: true, reason: "using your AIsa key" });
    expect(toolsStatus(env({}), false).aisa.reason).toContain("no AIsa key");
    expect(toolsStatus(env({ AISA_API_KEY: "from-dotenv" }), true).aisa.reason).toContain(
      "project .env",
    );
    expect(
      toolsStatus(env({ TOKENRELAY_AISA_TOOLS_KEY: KEY, TOKENRELAY_DISABLE_AISA_MCP: "1" }), false)
        .aisa,
    ).toEqual({ on: false, reason: "turned off by TOKENRELAY_DISABLE_AISA_MCP=1" });
    expect(toolsStatus(env({ TAVILY_API_KEY: "tvly" }), false).tavily.on).toBe(true);
    expect(toolsStatus(env({}), false).tavily.on).toBe(false);
  });

  test("prints without touching the network or showing a key", async () => {
    const { out, calls } = await run([]);
    expect(calls).toEqual([]);
    expect(out).toContain("on   AIsa");
    expect(out).toContain("off  Tavily");
    expect(out).toContain("Not added for: Goose, Pi.");
    expect(out).not.toContain(KEY);
    expect(formatStatus(toolsStatus(withKey, false))).toBe(out);
    expect(JSON.parse((await run(["status"], {}, true)).out).aisa.on).toBe(true);
  });
});

describe("relay tools list / search / account", () => {
  test("list prints one line per tool, first sentence only", async () => {
    const { out } = await run(["list"]);
    expect(out).toBe("search   Find a tool for a task.\naccount  Balance and plan\n");
    expect(JSON.parse((await run(["list"], {}, true)).out)).toHaveLength(2);
    expect(formatToolList([])).toBe("The server lists no tools.\n");
  });

  test("search sends the whole phrase as the query and re-indents the JSON reply", async () => {
    const seen: any[] = [];
    const { out } = await run(["search", "company", "funding rounds"], {
      callTool: (name, args) => {
        seen.push({ name, args });
        return { content: [{ type: "text", text: '{"results":[{"tool":"x"}]}' }] };
      },
    });
    expect(seen).toEqual([{ name: "search", args: { query: "company funding rounds" } }]);
    expect(out).toBe('{\n  "results": [\n    {\n      "tool": "x"\n    }\n  ]\n}\n');
  });

  const text = (value: unknown) => ({ content: [{ type: "text", text: JSON.stringify(value) }] });

  test("search results list name, listed price and what the tool does", () => {
    const reply = text({
      session_id: "ses_1",
      tools: [
        {
          tool: "api-ninjas.get-weather",
          summary: "Get Current Weather",
          description: "",
          price: { normal: 0.00089, type: "metered" },
          arguments_schema: { properties: { city: {} } },
        },
        {
          tool: "get_openmeteo_forecast",
          summary: "Open-Meteo Forecast",
          description: "Hourly and daily forecast for a coordinate. Up to 16 days.",
          price: { normal: 0.0001, type: "per_request" },
        },
        { tool: "no-price" },
      ],
    });
    const out = formatSearchResult(reply);
    expect(out).toContain("api-ninjas.get-weather  ($0.00089 metered)\n  Get Current Weather\n");
    expect(out).toContain(
      "get_openmeteo_forecast  ($0.0001 per request)\n  Open-Meteo Forecast. Hourly and daily forecast for a coordinate.\n",
    );
    expect(out).toContain("no-price  (price on quote)\n  No description.\n");
    expect(out).not.toContain("arguments_schema");
    expect(formatSearchResult(text({ tools: [] }))).toBe("No matching tools. Try broader words.\n");
  });

  test("--json keeps the whole search reply, schemas included", async () => {
    const reply = text({ tools: [{ tool: "t", arguments_schema: { a: 1 } }] });
    const { out } = await run(["search", "x"], { callTool: () => reply }, true);
    expect(JSON.parse(out).tools[0].arguments_schema).toEqual({ a: 1 });
  });

  test("account shows the balance and spend, never the key prefix", () => {
    const out = formatAccountResult(
      text({
        ok: true,
        key: { prefix: "sk-aisa-...-ret" },
        balance: { available_usd: 12.5 },
        usage: {
          today: { requests: 4, charged_usd: 0.02 },
          last_7d: { requests: 203, charged_usd: 1.25 },
          last_30d: null,
          scope: "key",
        },
      }),
    );
    expect(out).toBe("Available: $12.50\nSpent: today $0.02, 7 days $1.25\n");
    expect(formatAccountResult(text({ ok: true, balance: { available_usd: 0.36933 } }))).toBe(
      "Available: $0.369\n",
    );
  });

  test("account turns AIsa's in-band key error into the key message", async () => {
    const reply = text({
      ok: false,
      balance: { available_usd: null },
      errors: [{ type: "authentication", status: 401, message: "AISA API key is invalid." }],
    });
    await expect(run(["account"], { callTool: () => reply })).rejects.toThrow(
      "AIsa did not accept the key",
    );
    const other = text({ ok: false, balance: {}, errors: [{ status: 500, message: "try later" }] });
    expect(() => formatAccountResult(other)).toThrow("try later");
  });

  test("account calls the account tool with no arguments", async () => {
    const seen: any[] = [];
    await run(["account"], {
      callTool: (name, args) => void seen.push({ name, args }),
    });
    expect(seen).toEqual([{ name: "account", args: {} }]);
  });

  test("plain-text and structured replies are printed as they are", () => {
    expect(formatToolResult({ content: [{ type: "text", text: "hello" }] })).toBe("hello\n");
    expect(formatToolResult({ structuredContent: { a: 1 } })).toBe('{\n  "a": 1\n}\n');
  });

  test("errors: no key, empty search, unknown verb, tool error, rejected key", async () => {
    const offline = { args: ["list"], env: env({}), fetch: fakeServer().fetch, write: () => {} };
    await expect(runToolsCli(offline)).rejects.toThrow("AIsa tools are off: no AIsa key");
    await expect(run(["search"])).rejects.toThrow("Say what you need");
    await expect(run(["nope"])).rejects.toThrow('Unknown "tools nope" command');
    await expect(
      run(["account"], {
        callTool: () => ({ isError: true, content: [{ type: "text", text: "no balance" }] }),
      }),
    ).rejects.toThrow("no balance");
    const rejected = run(["account"], { status: 401 });
    await expect(rejected).rejects.toThrow("AIsa did not accept the key");
    await expect(rejected).rejects.not.toThrow(KEY);
  });
});
