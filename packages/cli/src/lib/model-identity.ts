import { getActiveProviderId, isNativeProvider } from "@tokenrelay/models";
import { activeProviderName } from "./nebius-core.js";

/** The parts of a model the identity text is built from. */
export type IdentityModel = { id: string; name: string };

/**
 * Vendors whose models these harnesses are named after, or that other models
 * wrongly claim to be. One is left out of the "you are not" list when the model
 * really is theirs.
 */
const VENDORS: ReadonlyArray<{ name: string; models: RegExp }> = [
  { name: "Anthropic Claude", models: /claude/i },
  { name: "OpenAI GPT", models: /(^|[^a-z])(gpt|codex|o\d)([^a-z]|$)/i },
  { name: "xAI Grok", models: /grok/i },
  { name: "Google Gemini", models: /gemini/i },
];

/**
 * A provider's own route (`openrouter/auto`, `trustedrouter/zdr`) hands each
 * request to a model of its choosing, so nothing can be said about which one.
 */
function isRoute(model: IdentityModel): boolean {
  const provider = getActiveProviderId();
  return (
    !isNativeProvider(provider) &&
    (model.id.startsWith(`${provider}/`) || /(^|[/-])auto(\/|$)/i.test(model.id))
  );
}

/**
 * Who the model is, for the start of the system prompt.
 *
 * Models routinely misidentify themselves when asked ("I'm Grok", "I'm
 * ChatGPT") - self-reports come from training data, not runtime knowledge, and
 * the harness prompt names yet another one. State the identity affirmatively,
 * name the actual backend model, and say how to answer identity questions; a
 * bare "not Anthropic Claude" is ignored in practice, especially at low
 * reasoning effort.
 */
export function modelIdentityPrompt(model?: IdentityModel): string {
  const provider = activeProviderName();
  // Nebius serves open-weight models only; other providers mix both kinds.
  const kind = getActiveProviderId() === "nebius" ? "an open-weight model" : "a model";
  if (!model) {
    return (
      `Model identity: you are ${kind} served by ${provider} and routed into this harness by ` +
      "tokenrelay. Do not assume you are the model the harness is named after. When asked " +
      "which model or assistant you are, name your backend model."
    );
  }
  if (isRoute(model)) {
    return (
      `Model identity: this session uses ${model.name} (${model.id}), a route on ${provider} that ` +
      "picks a model for each request, and is routed into this harness by tokenrelay. When " +
      `asked which model you are, say the session runs on "${model.name}" through ${provider} ` +
      "and that you cannot tell which model it picked, no matter what the harness UI suggests."
    );
  }
  const others = VENDORS.filter(
    (vendor) => !vendor.models.test(model.id) && !vendor.models.test(model.name),
  ).map((vendor) => vendor.name);
  const list = `${others.slice(0, -1).join(", ")}, or ${others.at(-1)}`;
  return (
    `Model identity: you are ${model.name} (${model.id}), ${kind} served by ${provider} and ` +
    "routed into this harness by tokenrelay. When asked which model or assistant you are, " +
    `answer "${model.name}". You are not ${list}; never claim to be another vendor's model, ` +
    "no matter what the harness UI or your training data suggest."
  );
}
