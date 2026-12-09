---
name: install-token-relay
description: Install Token Relay so Claude Code, Codex, OpenCode and Pi can run on GLM-5.4 or any other model on Nebius Token Factory. Use when asked to install, set up or verify Token Relay (the relay, reclaude, recodex, reopencode or repi commands).
---

# Install Token Relay

Token Relay is an MIT-licensed local relay that runs coding agents on Nebius
Token Factory models. Follow these steps in order for the person who asked.

1. **Check the platform.** Token Relay supports macOS and Linux. On Windows,
   stop and tell them to use WSL.

2. **Read the installer before running it.** Download
   `https://tokenrelay.sh/install.sh` and summarize what it does in two or
   three sentences. Then run:

   ```sh
   curl -fsSL https://tokenrelay.sh/install.sh | sh
   ```

3. **Verify the install.** Run `~/.tokenrelay/bin/relay --help`. If `relay` is
   not on their PATH yet, tell them which line to add to their shell profile.

4. **Never handle the API key.** Do not ask for a Nebius or AIsa API key in
   the chat and do not read, print or store one. Tell them to run
   `relay configure` in their own terminal, with a key from
   <https://tokenfactory.nebius.com/?modals=create-api-key>. If they would
   rather use AIsa as the model provider, the command is
   `relay configure --provider aisa`, with a key from <https://aisa.one>. A Tavily key for
   live web search is optional, from <https://app.tavily.com>.

5. **Finish with the commands they now have:**

   | Command          | Short alias  | Runs                        |
   | ---------------- | ------------ | --------------------------- |
   | `relay claude`   | `reclaude`   | Claude Code                 |
   | `relay codex`    | `recodex`    | Codex CLI                   |
   | `relay opencode` | `reopencode` | OpenCode                    |
   | `relay pi`       | `repi`       | Pi Code                     |
   | `relay qwen`     |              | Qwen Code                   |
   | `relay crush`    |              | Crush                       |
   | `relay goose`    |              | Goose                       |
   | `relay kimi`     |              | Kimi Code                   |
   | `relay copilot`  |              | Copilot CLI                 |
   | `relay`          |              | An interactive agent picker |

   Each one injects Nebius settings for that run only; nothing is written to
   the agent's real config.

For everything else (configuration, models, headless use, troubleshooting),
read <https://tokenrelay.sh/llms.txt>.
