/**
 * `relay tools`: what tools a session gets, and a look at AIsa's catalog from
 * the terminal.
 *
 *   relay tools                  which tool servers are on, and for which agents
 *   relay tools list             the tools AIsa's server exposes
 *   relay tools search <task>    find an API in AIsa's catalog
 *   relay tools account          the AIsa balance tool calls are paid from
 *
 * Every call made here is one AIsa does not charge for. Running a paid API is
 * left to an agent session, where AIsa's own quote-then-run flow applies.
 */

import {
  McpClient,
  McpError,
  toolResultText,
  type McpTool,
  type McpToolResult,
} from "../aisa-mcp-client.js";
import { isFromProjectEnv } from "../load-env.js";
import { AISA_MCP_URL, resolveAisaMcpKey } from "../tool-servers.js";
import { resolveTavilyMcpKey } from "../tavily-mcp-key.js";

export type ToolsCliOptions = {
  args: string[];
  json?: boolean;
  env?: NodeJS.ProcessEnv;
  fetch?: typeof fetch;
  write?: (text: string) => void;
};

/** Agents that get the tool servers, and the two that do not. */
const SUPPORTED = "Claude Code, Codex, OpenCode, Qwen Code, Crush, Kimi Code, Copilot CLI";
const UNSUPPORTED = "Goose, Pi";

const NO_KEY_HELP =
  "Set AISA_API_KEY in your shell, or run `relay configure --provider aisa`. Keys: https://aisa.one";

export type ToolsStatus = {
  aisa: { on: boolean; reason: string };
  tavily: { on: boolean; reason: string };
};

export function toolsStatus(
  env: NodeJS.ProcessEnv = process.env,
  aisaKeyFromProjectEnv = isFromProjectEnv("AISA_API_KEY"),
): ToolsStatus {
  let aisa: ToolsStatus["aisa"];
  if (env.TOKENRELAY_DISABLE_AISA_MCP === "1") {
    aisa = { on: false, reason: "turned off by TOKENRELAY_DISABLE_AISA_MCP=1" };
  } else if (resolveAisaMcpKey(env)) {
    aisa = { on: true, reason: "using your AIsa key" };
  } else if (aisaKeyFromProjectEnv) {
    aisa = {
      on: false,
      reason:
        "the only AIsa key here comes from a project .env, which is never used for tools. " +
        NO_KEY_HELP,
    };
  } else {
    aisa = { on: false, reason: `no AIsa key. ${NO_KEY_HELP}` };
  }

  let tavily: ToolsStatus["tavily"];
  if (env.TOKENRELAY_DISABLE_TAVILY_MCP === "1") {
    tavily = { on: false, reason: "turned off by TOKENRELAY_DISABLE_TAVILY_MCP=1" };
  } else if (resolveTavilyMcpKey(env)) {
    tavily = { on: true, reason: "using your Tavily key" };
  } else {
    tavily = { on: false, reason: "no Tavily key. Run `relay configure` to add one" };
  }
  return { aisa, tavily };
}

export function formatStatus(status: ToolsStatus): string {
  const line = (name: string, what: string, state: { on: boolean; reason: string }) =>
    `  ${state.on ? "on " : "off"}  ${name.padEnd(7)} ${what}\n       ${state.reason}\n`;
  return [
    "Tool servers added to each session:\n",
    line("AIsa", "search, price and run AIsa's catalog of data APIs", status.aisa),
    line("Tavily", "live web search and page extract", status.tavily),
    `\nAdded for: ${SUPPORTED}.\nNot added for: ${UNSUPPORTED}.\n`,
    "\nrelay tools search <task>   find an API in AIsa's catalog\n",
    "relay tools list            the tools AIsa's server exposes\n",
    "relay tools account         the AIsa balance tool calls are paid from\n",
  ].join("");
}

function firstSentence(text: string | undefined): string {
  const line = (text ?? "").trim().split(/\r?\n/)[0] ?? "";
  const end = line.search(/\.(\s|$)/);
  const sentence = end === -1 ? line : line.slice(0, end + 1);
  return sentence.length > 110 ? `${sentence.slice(0, 107)}...` : sentence;
}

export function formatToolList(tools: readonly McpTool[]): string {
  if (tools.length === 0) {
    return "The server lists no tools.\n";
  }
  const width = Math.max(...tools.map((tool) => tool.name.length));
  return tools
    .map((tool) => `${tool.name.padEnd(width)}  ${firstSentence(tool.description)}`.trimEnd())
    .join("\n")
    .concat("\n");
}

/**
 * A tool's reply for the terminal. The server answers in JSON text, which is
 * re-indented so it can be read; anything else is printed as it came.
 */
export function formatToolResult(result: McpToolResult): string {
  const text = toolResultText(result);
  if (!text && result.structuredContent !== undefined) {
    return `${JSON.stringify(result.structuredContent, null, 2)}\n`;
  }
  try {
    return `${JSON.stringify(JSON.parse(text), null, 2)}\n`;
  } catch {
    return text.endsWith("\n") ? text : `${text}\n`;
  }
}

function parseJson(text: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function usd(value: unknown): string | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return undefined;
  }
  // Catalog prices run to fractions of a cent; keep what is significant.
  return `$${value >= 1 ? value.toFixed(2) : Number(value.toPrecision(3))}`;
}

/**
 * Search results as a short list: tool name, AIsa's listed price, and what it
 * does. The reply's argument schemas are left out here (--json has them); an
 * agent reads those, a person choosing a tool does not need them.
 */
export function formatSearchResult(result: McpToolResult): string {
  const tools = parseJson(toolResultText(result))?.tools;
  if (!Array.isArray(tools)) {
    return formatToolResult(result);
  }
  if (tools.length === 0) {
    return "No matching tools. Try broader words.\n";
  }
  const blocks = tools.map((entry) => {
    const tool = (entry ?? {}) as Record<string, unknown>;
    const price = (tool.price ?? {}) as Record<string, unknown>;
    const amount = usd(price.normal);
    const kind = typeof price.type === "string" ? price.type.replace(/_/g, " ") : "";
    const cost = amount ? `${amount} ${kind}`.trim() : "price on quote";
    const about = [tool.summary, firstSentence(tool.description as string | undefined)]
      .filter((part) => typeof part === "string" && part)
      .join(". ");
    return `${String(tool.tool ?? "(unnamed)")}  (${cost})\n  ${about || "No description."}\n`;
  });
  return `${blocks.join("")}\nListed prices are AIsa's reference prices; an agent session gets an exact quote before it runs one.\n`;
}

/**
 * The account reply as a few lines. The key's prefix in the reply is not
 * shown. Throws when AIsa reports the key itself is not valid.
 */
export function formatAccountResult(result: McpToolResult): string {
  const account = parseJson(toolResultText(result));
  const balance = account?.balance as Record<string, unknown> | undefined;
  if (!account || !balance) {
    return formatToolResult(result);
  }
  if (account.ok === false) {
    const errors = Array.isArray(account.errors) ? account.errors : [];
    const first = errors[0] as { message?: unknown; status?: unknown } | undefined;
    if (first?.status === 401) {
      throw new McpError("AIsa rejected the key.", 401);
    }
    throw new Error(
      typeof first?.message === "string" ? first.message : "AIsa could not read the account.",
    );
  }
  const lines = [`Available: ${usd(balance.available_usd) ?? "unknown"}`];
  const usage = (account.usage ?? {}) as Record<string, unknown>;
  const spent = [
    ["today", usage.today],
    ["7 days", usage.last_7d],
    ["30 days", usage.last_30d],
  ]
    // AIsa reports each period as { requests, charged_usd }.
    .map(([label, value]) => [
      label,
      usd((value as { charged_usd?: unknown } | null)?.charged_usd ?? value),
    ])
    .filter(([, value]) => value)
    .map(([label, value]) => `${label} ${value}`);
  if (spent.length > 0) {
    lines.push(`Spent: ${spent.join(", ")}`);
  }
  return `${lines.join("\n")}\n`;
}

const USAGE = `Usage:
  relay tools                  which tool servers are on, and for which agents
  relay tools list             the tools AIsa's server exposes
  relay tools search <task>    find an API in AIsa's catalog (free)
  relay tools account          the AIsa balance tool calls are paid from
Add --json for machine-readable output.
`;

export async function runToolsCli(options: ToolsCliOptions): Promise<void> {
  const env = options.env ?? process.env;
  const write = options.write ?? ((text: string) => void process.stdout.write(text));
  const [verb = "status", ...rest] = options.args;

  if (verb === "help" || verb === "--help" || verb === "-h") {
    write(USAGE);
    return;
  }
  if (verb === "status") {
    const status = toolsStatus(env);
    write(options.json ? `${JSON.stringify(status, null, 2)}\n` : formatStatus(status));
    return;
  }
  if (verb !== "list" && verb !== "search" && verb !== "account") {
    throw new Error(`Unknown "tools ${verb}" command.\n${USAGE}`);
  }

  const query = rest.join(" ").trim();
  if (verb === "search" && !query) {
    throw new Error('Say what you need, for example: relay tools search "company funding rounds"');
  }
  const key = resolveAisaMcpKey(env);
  if (!key) {
    throw new Error(`AIsa tools are off: ${toolsStatus(env).aisa.reason}`);
  }
  const client = new McpClient({
    url: AISA_MCP_URL,
    key,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });

  try {
    if (verb === "list") {
      const tools = await client.listTools();
      write(options.json ? `${JSON.stringify(tools, null, 2)}\n` : formatToolList(tools));
      return;
    }
    const result =
      verb === "search"
        ? await client.callTool("search", { query })
        : await client.callTool("account");
    if (result.isError) {
      throw new Error(toolResultText(result) || `AIsa's ${verb} tool reported an error.`);
    }
    if (options.json) {
      write(formatToolResult(result));
    } else {
      write(verb === "search" ? formatSearchResult(result) : formatAccountResult(result));
    }
  } catch (error) {
    if (error instanceof McpError && (error.status === 401 || error.status === 403)) {
      throw new Error(
        "AIsa did not accept the key. Check it at https://aisa.one, then set AISA_API_KEY in your shell or run `relay configure --provider aisa`.",
      );
    }
    throw error;
  }
}
