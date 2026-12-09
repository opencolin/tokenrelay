import {
  DEFAULT_ANTHROPIC_CAPABILITIES,
  GLM_5_3_FLASH,
  getDefaultModel,
  getSelectableModels,
  findModelById,
  getActiveProviderId,
  getCatalog,
  isNativeProvider,
  otherProviderHint,
  resolveModelByKeys,
  type ModelDefinition,
} from "@tokenrelay/models";

export const CLAUDE_LOCAL_PROXY_HOST = "127.0.0.1";
export const CLAUDE_MODEL_CAPABILITIES = DEFAULT_ANTHROPIC_CAPABILITIES;

export type ClaudeModelSelection = {
  alias: string;
  definition: ModelDefinition;
};

// Claude Code's Haiku tier (exploration subagents, titles, summaries): GLM-5.3
// Flash is cheap ($0.15/$0.50 per 1M), 1M context, and accepts images.
export const CLAUDE_HAIKU_MODEL = GLM_5_3_FLASH;
export const CLAUDE_HAIKU_MODEL_SELECTION: ClaudeModelSelection = {
  alias: CLAUDE_HAIKU_MODEL.anthropicAlias ?? CLAUDE_HAIKU_MODEL.id,
  definition: CLAUDE_HAIKU_MODEL,
};

/**
 * The Haiku-tier backend for the active provider. The constants above are the
 * Nebius model; on AIsa the same job goes to its GLM-5.3 Flash (or, if AIsa
 * ever drops it, the default model) so the tier never names a model the
 * provider does not serve.
 */
export function getClaudeHaikuSelection(): ClaudeModelSelection {
  if (getActiveProviderId() === "nebius") {
    return CLAUDE_HAIKU_MODEL_SELECTION;
  }
  // Any other provider: its cheaper sibling of the default model when the
  // catalog found a clear one, else the default model itself.
  const definition = isNativeProvider(getActiveProviderId())
    ? (findModelById("glm-5.3-flash") ?? getDefaultModel())
    : (getCatalog().smallModel ?? getDefaultModel());
  return { alias: definition.anthropicAlias ?? definition.id, definition };
}

/**
 * Claude-routable models = every model in the live Nebius catalog plus the
 * lightweight Haiku-tier backend Claude Code uses for built-in exploration
 * subagents. Read from the dynamic catalog so it tracks what Nebius serves.
 * Models without a friendly Anthropic alias use their Nebius id directly.
 */
export function getClaudeSupportedModels(): readonly ClaudeModelSelection[] {
  const selectable = getSelectableModels().map((definition) => ({
    alias: definition.anthropicAlias ?? definition.id,
    definition,
  }));
  const haiku = getClaudeHaikuSelection();
  const hasHaiku = selectable.some((model) => model.definition.id === haiku.definition.id);
  return hasHaiku ? selectable : [...selectable, haiku];
}

export function resolveClaudeModel(value: string | undefined): ClaudeModelSelection {
  const supported = getClaudeSupportedModels();
  if (supported.length === 0) {
    throw new Error("No Claude models are configured.");
  }
  const found = resolveModelByKeys(
    supported.map((model) => model.definition),
    value,
    [(model) => model.anthropicAlias, (model) => model.id],
    getDefaultModel().id,
  );
  if (!found) {
    const expected = supported
      .map(
        (model) =>
          `${model.definition.anthropicAlias ?? model.definition.id} (${model.definition.id})`,
      )
      .join(", ");
    throw new Error(
      `Unsupported Claude model "${value}".${otherProviderHint(value ?? "")} Expected one of: ${expected}.`,
    );
  }
  return { alias: found.anthropicAlias ?? found.id, definition: found };
}
