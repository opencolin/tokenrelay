/**
 * Install copy shared by the landing page. Change SITE_ORIGIN once the real
 * domain is chosen (and the matching ORIGIN in scripts/install.sh and
 * UPDATE_ORIGIN in packages/cli/src/lib/autoupdate.ts).
 */
export const SITE_ORIGIN = "https://tokenrelay.invalid";

export const installCommand = `curl -fsSL ${SITE_ORIGIN}/install.sh | sh`;

/**
 * A prompt users paste into Claude Code, Codex, OpenCode or Pi to have the
 * agent install Token Relay for them. The agent never handles the Nebius key:
 * it tells the user to run `relay configure` in their own terminal.
 */
export const agentInstallPrompt = `Install Token Relay for me so I can run my coding agents on GLM-5.4 (and any other model) on Nebius Token Factory.

1. Check that this machine runs macOS or Linux. On Windows, stop and tell me to use WSL.
2. Download ${SITE_ORIGIN}/install.sh and summarize what it does in two or three sentences before running anything. Then run: ${installCommand}
3. Verify the install with ~/.tokenrelay/bin/relay --help. If relay is not on my PATH yet, tell me which line to add to my shell profile.
4. Do not ask me for my Nebius API key in this chat. Tell me to run relay configure in my own terminal, with a key from https://tokenfactory.nebius.com/?modals=create-api-key
5. Finish by listing the commands I now have: claudeglm, codexglm, opencodeglm, piglm, and relay (an interactive picker).`;
