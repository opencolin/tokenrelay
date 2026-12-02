// GitHub-hosted Linux runners cannot initialize Codex's bwrap sandbox loopback
// device, so controlled live tool probes rely on the runner sandbox instead.
const CODEX_LOCAL_TOOL_ARGS = ["--dangerously-bypass-approvals-and-sandbox"] as const;

export function codexExecArgs(
  prompt: string,
  options: { allowLocalTools?: boolean; extraArgs?: string[] } = {},
): string[] {
  return [
    "exec",
    "--json",
    "--ephemeral",
    "--skip-git-repo-check",
    ...(options.allowLocalTools ? CODEX_LOCAL_TOOL_ARGS : []),
    "--ignore-user-config",
    "--ignore-rules",
    // Probe the model through the relay, not the developer's ChatGPT
    // connectors and plugins: those survive --ignore-user-config and can add
    // hundreds of tool definitions, overflowing 128K-window models.
    "--disable",
    "apps",
    "--disable",
    "plugins",
    ...(options.extraArgs ?? []),
    prompt,
  ];
}
