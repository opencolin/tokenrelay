export const HARNESS = {
  CLAUDE: "claude",
  CODEX: "codex",
  OPENCODE: "opencode",
  PI: "pi",
  QWEN: "qwen",
  CRUSH: "crush",
  GOOSE: "goose",
  KIMI: "kimi",
  COPILOT: "copilot",
} as const;

export type HarnessId = (typeof HARNESS)[keyof typeof HARNESS];

export const ALL_HARNESSES = [
  HARNESS.CLAUDE,
  HARNESS.CODEX,
  HARNESS.OPENCODE,
  HARNESS.PI,
  HARNESS.QWEN,
  HARNESS.CRUSH,
  HARNESS.GOOSE,
  HARNESS.KIMI,
  HARNESS.COPILOT,
] as const;

// The CLI binary each harness ships, used for `which`-based detection.
export const HARNESS_BIN: Record<HarnessId, string> = {
  [HARNESS.CLAUDE]: "claude",
  [HARNESS.CODEX]: "codex",
  [HARNESS.OPENCODE]: "opencode",
  [HARNESS.PI]: "pi",
  [HARNESS.QWEN]: "qwen",
  [HARNESS.CRUSH]: "crush",
  [HARNESS.GOOSE]: "goose",
  [HARNESS.KIMI]: "kimi",
  [HARNESS.COPILOT]: "copilot",
};

export const HARNESS_LABEL: Record<HarnessId, string> = {
  [HARNESS.CLAUDE]: "Claude Code",
  [HARNESS.CODEX]: "Codex",
  [HARNESS.OPENCODE]: "OpenCode",
  [HARNESS.PI]: "Pi Code",
  [HARNESS.QWEN]: "Qwen Code",
  [HARNESS.CRUSH]: "Crush",
  [HARNESS.GOOSE]: "Goose",
  [HARNESS.KIMI]: "Kimi Code",
  [HARNESS.COPILOT]: "Copilot CLI",
};

export const HARNESS_INSTALL: Record<HarnessId, { command: string; url: string }> = {
  [HARNESS.CLAUDE]: {
    command: "npm install -g @anthropic-ai/claude-code",
    url: "https://docs.anthropic.com/en/docs/claude-code/setup",
  },
  [HARNESS.CODEX]: {
    command: "npm install -g @openai/codex",
    url: "https://github.com/openai/codex",
  },
  [HARNESS.OPENCODE]: {
    command: "npm install -g opencode-ai@latest",
    url: "https://github.com/anomalyco/opencode",
  },
  [HARNESS.PI]: {
    command: "npm install -g --ignore-scripts @earendil-works/pi-coding-agent",
    url: "https://pi.dev/docs/latest/quickstart",
  },
  [HARNESS.QWEN]: {
    command: "npm install -g @qwen-code/qwen-code",
    url: "https://github.com/QwenLM/qwen-code",
  },
  [HARNESS.CRUSH]: {
    command: "npm install -g @charmland/crush",
    url: "https://github.com/charmbracelet/crush",
  },
  [HARNESS.GOOSE]: {
    command:
      "curl -fsSL https://github.com/block/goose/releases/download/stable/download_cli.sh | bash",
    url: "https://block.github.io/goose/",
  },
  [HARNESS.KIMI]: {
    command: "npm install -g @moonshot-ai/kimi-code",
    url: "https://code.kimi.com",
  },
  [HARNESS.COPILOT]: {
    command: "npm install -g @github/copilot",
    url: "https://github.com/github/copilot-cli",
  },
};
