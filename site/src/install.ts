/**
 * Install copy shared by the landing page. SITE_ORIGIN must match ORIGIN in
 * scripts/install.sh and UPDATE_ORIGIN in packages/cli/src/lib/autoupdate.ts.
 */
export const SITE_ORIGIN = "https://nebius.builders";

export const installCommand = `curl -fsSL ${SITE_ORIGIN}/install.sh | sh`;

/**
 * A prompt users paste into Claude Code, Codex, OpenCode or Pi to have the
 * agent install Token Relay for them. The steps live in site/public/skill.md
 * (served at /skill.md) so the prompt stays one line and the instructions can
 * change without anyone re-copying it. The agent never handles the Nebius
 * key: the skill tells the user to run `relay configure` in their own terminal.
 */
export const agentInstallPrompt = `Read ${SITE_ORIGIN}/skill.md and follow it to install Token Relay for me.`;
