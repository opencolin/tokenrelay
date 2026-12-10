/**
 * A minimal MCP client for AIsa's tool server, used by `relay tools` to look
 * at the catalog from the terminal. It speaks just enough Streamable HTTP for
 * request/response calls: initialize, then tools/list or tools/call. Harness
 * sessions never go through this; they connect to the server themselves.
 */

import { VERSION } from "./version.js";

export type McpTool = { name: string; description?: string; inputSchema?: unknown };

export type McpToolResult = {
  content?: { type: string; text?: string }[];
  structuredContent?: unknown;
  isError?: boolean;
};

export type McpClientOptions = {
  url: string;
  key: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
};

export class McpError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "McpError";
  }
}

const PROTOCOL_VERSION = "2025-06-18";

/** The JSON-RPC reply to request `id`, from a JSON or an event-stream body. */
export function parseRpcReply(body: string, contentType: string, id: number): unknown {
  const candidates: string[] = [];
  if (contentType.includes("text/event-stream")) {
    for (const event of body.split(/\r?\n\r?\n/)) {
      const data = event
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      if (data) {
        candidates.push(data);
      }
    }
  } else {
    candidates.push(body);
  }
  for (const candidate of candidates) {
    let message: { id?: unknown; result?: unknown; error?: { message?: string } };
    try {
      message = JSON.parse(candidate);
    } catch {
      continue;
    }
    if (message?.id !== id) {
      continue;
    }
    if (message.error) {
      throw new McpError(message.error.message || "The tool server returned an error.");
    }
    return message.result;
  }
  throw new McpError("The tool server sent no reply to the request.");
}

export class McpClient {
  private sessionId: string | undefined;
  private nextId = 1;
  private ready = false;

  constructor(private readonly options: McpClientOptions) {}

  private async post(payload: Record<string, unknown>): Promise<Response> {
    const doFetch = this.options.fetch ?? fetch;
    const headers: Record<string, string> = {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${this.options.key}`,
      "mcp-protocol-version": PROTOCOL_VERSION,
    };
    if (this.sessionId) {
      headers["mcp-session-id"] = this.sessionId;
    }
    try {
      return await doFetch(this.options.url, {
        method: "POST",
        headers,
        body: JSON.stringify({ jsonrpc: "2.0", ...payload }),
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 30_000),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new McpError(`Could not reach the tool server: ${reason}`);
    }
  }

  private async request(method: string, params: Record<string, unknown>): Promise<unknown> {
    const id = this.nextId++;
    const response = await this.post({ id, method, params });
    if (response.status === 401 || response.status === 403) {
      throw new McpError("The tool server rejected the AIsa key.", response.status);
    }
    if (!response.ok) {
      throw new McpError(`The tool server answered HTTP ${response.status}.`, response.status);
    }
    const session = response.headers.get("mcp-session-id");
    if (session) {
      this.sessionId = session;
    }
    return parseRpcReply(await response.text(), response.headers.get("content-type") ?? "", id);
  }

  private async initialize(): Promise<void> {
    if (this.ready) {
      return;
    }
    const params = {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "tokenrelay", version: VERSION },
    };
    try {
      await this.request("initialize", params);
    } catch (error) {
      // The server has been seen to refuse a valid key on a first connection
      // and accept it on the next, so one refusal gets one more try.
      if (!(error instanceof McpError) || error.status !== 401) {
        throw error;
      }
      await this.request("initialize", params);
    }
    const ack = await this.post({ method: "notifications/initialized" });
    await ack.body?.cancel();
    this.ready = true;
  }

  async listTools(): Promise<McpTool[]> {
    await this.initialize();
    const result = (await this.request("tools/list", {})) as { tools?: McpTool[] } | undefined;
    return result?.tools ?? [];
  }

  async callTool(name: string, args: Record<string, unknown> = {}): Promise<McpToolResult> {
    await this.initialize();
    return ((await this.request("tools/call", { name, arguments: args })) ?? {}) as McpToolResult;
  }
}

/** The text a tool returned, joined. */
export function toolResultText(result: McpToolResult): string {
  return (result.content ?? [])
    .filter((part) => part.type === "text" && typeof part.text === "string")
    .map((part) => part.text as string)
    .join("\n");
}
