import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { agentInstallPrompt, installCommand, SITE_ORIGIN } from "../../../site/src/install.js";

const repoRoot = path.resolve(import.meta.dirname, "../../..");

describe("agent install prompt", () => {
  test("the README carries the website's prompt verbatim", () => {
    const readme = readFileSync(path.join(repoRoot, "README.md"), "utf8");
    expect(readme).toContain(agentInstallPrompt);
  });

  test("the prompt is one line that points at the published skill", () => {
    expect(agentInstallPrompt).not.toContain("\n");
    expect(agentInstallPrompt).toContain(`${SITE_ORIGIN}/skill.md`);
  });

  test("the skill uses the real installer command and never asks for the key in chat", () => {
    const skill = readFileSync(path.join(repoRoot, "site/public/skill.md"), "utf8");
    expect(skill).toContain(installCommand);
    // The rule covers both providers' keys; ignore line wrapping.
    expect(skill.replace(/\s+/g, " ")).toContain(
      "Do not ask for a Nebius or AIsa API key in the chat and do not read, print or store one",
    );
    expect(skill).toContain("~/.tokenrelay/bin/relay --help");
    for (const command of ["reclaude", "recodex", "reopencode", "repi"]) {
      expect(skill).toContain(command);
    }
    const installer = readFileSync(path.join(repoRoot, "scripts/install.sh"), "utf8");
    expect(installer).toContain('BIN_DIR="$INSTALL_DIR/bin"');
    expect(installer).toContain('INSTALL_DIR="${TOKENRELAY_HOME:-$HOME/.tokenrelay}"');
  });
});
