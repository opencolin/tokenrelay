import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { agentInstallPrompt, installCommand } from "../../../site/src/install.js";

const repoRoot = path.resolve(import.meta.dirname, "../../..");

describe("agent install prompt", () => {
  test("the README carries the website's prompt verbatim", () => {
    const readme = readFileSync(path.join(repoRoot, "README.md"), "utf8");
    expect(readme).toContain(agentInstallPrompt);
  });

  test("uses the real installer command and never asks for the key in chat", () => {
    expect(agentInstallPrompt).toContain(installCommand);
    expect(agentInstallPrompt).toContain("Do not ask me for my Nebius API key");
    const installer = readFileSync(path.join(repoRoot, "scripts/install.sh"), "utf8");
    expect(installer).toContain('BIN_DIR="$INSTALL_DIR/bin"');
    expect(installer).toContain('INSTALL_DIR="${TOKENRELAY_HOME:-$HOME/.tokenrelay}"');
  });
});
