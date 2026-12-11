/**
 * Session guidance for AIsa's tool server.
 *
 * AIsa puts its whole catalog behind a few tools that must be called in a set
 * order (search, schema, quote, run). The tool descriptions say so, but smaller
 * open-weight models tend to skip the quote, invent a tool name, or drop the
 * session id. This block restates the order as numbered steps in the system
 * prompt, where those models follow it more reliably. It is added only to
 * sessions that actually have the server, and kept short because it is sent
 * with every request.
 *
 * Kept free of imports so the proxy's request translators can use it.
 */

export const AISA_TOOLS_GUIDANCE = `## AIsa tools: live data and outside actions

This session has the \`aisa\` tool server. It is one gateway to thousands of paid APIs: web and news search, social media, finance, crypto, SEO, weather, people and company data, and more. Use it when the task needs live or outside data your other tools cannot get. Do not use it for work on local files, or to rewrite, translate, summarize or calculate with content you already have.

Its tools are \`search\`, \`batch_get_schema\`, \`batch_quote\`, \`batch_use\` and \`account\`. Call them in this order:

1. \`search\` with the goal in plain English, for example {"query": "current weather for a city"}. Put known identifiers (a ticker, a URL, a username) in \`known_fields\`.
2. Pick a tool from the results by reading each summary and description. Use its name exactly as returned. Never invent a tool name. If nothing fits, search again with broader words, then tell the user.
3. Keep the \`session_id\` that search returned and pass it on every later AIsa call.
4. If the result says \`has_full_schema\` is false, call \`batch_get_schema\` with {"tools": ["<exact name>"]} before building arguments.
5. \`batch_quote\` with {"calls": [{"call_id": "c1", "tool": "<exact name>", "arguments": {...}}]}.
6. \`batch_use\` with the same calls, only when the quote reports \`auto_execute_eligible\` true. Otherwise show the user the planned calls and the quoted total and wait for their yes.

\`search\`, \`batch_get_schema\`, \`batch_quote\` and \`account\` are free. \`batch_use\` spends the user's money: run only what you quoted, quote again if the tool or arguments change, and never retry a failed paid call without saying so. If a required value is missing, ask the user instead of guessing. A stricter limit from the user always wins.`;

type NamedTool = { name?: string | undefined; tools?: readonly NamedTool[] | undefined };

/**
 * Whether a request's tool list includes AIsa's server. Claude Code and Codex
 * both name MCP tools `mcp__<server>__<tool>`; Codex may also send one
 * namespace entry per server. Matching the list, rather than a launch flag,
 * also covers a server the user set up themselves under the same name.
 */
export function hasAisaTools(tools: readonly NamedTool[] | undefined | null): boolean {
  if (!Array.isArray(tools)) {
    return false;
  }
  return tools.some(
    (tool) =>
      typeof tool?.name === "string" &&
      (tool.name === "mcp__aisa" || tool.name.startsWith("mcp__aisa__")),
  );
}

type TextPart = { text?: unknown; name?: unknown };
type AnyMessage = { content?: unknown };

/**
 * Whether the conversation itself names AIsa's tools. Claude Code loads MCP
 * tools lazily when tool search is on: a new session's tool list holds only
 * the built-in tools, and the MCP tool names are listed in a message for the
 * model to load on demand. The guidance has to be there before that first
 * load, so the names in the conversation count as well as the tool list.
 */
export function mentionsAisaTools(messages: readonly AnyMessage[] | undefined | null): boolean {
  if (!Array.isArray(messages)) {
    return false;
  }
  const marker = "mcp__aisa__";
  return messages.some((message) => {
    const content = message?.content;
    if (typeof content === "string") {
      return content.includes(marker);
    }
    if (!Array.isArray(content)) {
      return false;
    }
    return (content as TextPart[]).some(
      (part) =>
        (typeof part?.text === "string" && part.text.includes(marker)) ||
        (typeof part?.name === "string" && part.name.startsWith(marker)),
    );
  });
}
