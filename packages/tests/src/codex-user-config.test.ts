import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  applyCodexGenericUserDefaults,
  codexArgsIgnoreUserConfig,
  codexUserMcpServerNames,
  ensureCodexGenericUserDefaults,
} from "../../cli/src/lib/codex/user-config.js";
import { codexNoMcpArgs } from "../../cli/src/lib/codex/core.js";

describe("Codex generic user config", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await mkdtemp(path.join(os.tmpdir(), "tokenrelay-codex-user-config-"));
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  test("adds the auto approve-for-me defaults for empty config", () => {
    expect(applyCodexGenericUserDefaults("")).toBe(
      [
        'approval_policy = "on-request"',
        'sandbox_mode = "workspace-write"',
        'approvals_reviewer = "auto_review"',
        "",
      ].join("\n"),
    );
  });

  test("leaves existing config without approval policy untouched", () => {
    const raw = ['model = "gpt-5.5"', "", '[projects."/repo"]', 'trust_level = "trusted"', ""].join(
      "\n",
    );

    expect(applyCodexGenericUserDefaults(raw)).toBe(raw);
  });

  test("preserves an explicit approval preference", () => {
    const raw = ['approval_policy = "never"', "", '[projects."/repo"]', ""].join("\n");

    expect(applyCodexGenericUserDefaults(raw)).toBe(raw);
  });

  test("seeds only generic Codex preferences on disk", async () => {
    await ensureCodexGenericUserDefaults(tmpDir);

    const config = await readFile(path.join(tmpDir, ".codex", "config.toml"), "utf8");
    expect(config).toBe(
      [
        'approval_policy = "on-request"',
        'sandbox_mode = "workspace-write"',
        'approvals_reviewer = "auto_review"',
        "",
      ].join("\n"),
    );
    expect(config).not.toContain("model_provider");
    expect(config).not.toContain("model_catalog_json");
  });

  test("does not rewrite existing approval preferences on disk", async () => {
    const configPath = path.join(tmpDir, ".codex", "config.toml");
    await mkdir(path.dirname(configPath), { recursive: true });
    await writeFile(configPath, 'approval_policy = "on-request"\n', "utf8");

    await ensureCodexGenericUserDefaults(tmpDir);

    await expect(readFile(configPath, "utf8")).resolves.toBe('approval_policy = "on-request"\n');
  });

  test("does not add defaults to existing config without approval preferences", async () => {
    const configPath = path.join(tmpDir, ".codex", "config.toml");
    const raw = ['model = "gpt-5.5"', "", '[projects."/repo"]', 'trust_level = "trusted"', ""].join(
      "\n",
    );
    await mkdir(path.dirname(configPath), { recursive: true });
    await writeFile(configPath, raw, "utf8");

    await ensureCodexGenericUserDefaults(tmpDir);

    await expect(readFile(configPath, "utf8")).resolves.toBe(raw);
  });

  test("recognizes explicit user-config bypass", () => {
    expect(codexArgsIgnoreUserConfig(["exec", "--ignore-user-config", "hi"])).toBe(true);
    expect(codexArgsIgnoreUserConfig(["exec", "hi"])).toBe(false);
  });

  const configWithServers = [
    'model = "x"',
    "[mcp_servers.tavily]",
    'command = "npx"',
    "[mcp_servers.node_repl]",
    "[mcp_servers.node_repl.env]",
    'A = "b"',
    '[mcp_servers."my server"]',
    "[model_providers.nebius]",
    '[plugins."slack@openai-curated"]',
  ].join("\n");

  test("lists the MCP servers a user config defines, once each", () => {
    expect(codexUserMcpServerNames(configWithServers)).toEqual([
      "tavily",
      "node_repl",
      "my server",
    ]);
    expect(codexUserMcpServerNames("")).toEqual([]);
  });

  test("--no-mcp turns off connectors, plugins and each configured server", () => {
    // Top-level Codex rejects --ignore-user-config (only `exec` has it), so
    // --no-mcp must not depend on it or interactive sessions fail to start.
    const args = codexNoMcpArgs(["--no-mcp", "exec", "hi"], configWithServers);
    expect(args).not.toContain("--no-mcp");
    expect(args).not.toContain("--ignore-user-config");
    expect(args.slice(0, 2)).toEqual(["exec", "hi"]);
    expect(args.join(" ")).toContain("--disable apps --disable plugins");
    expect(args).toContain("mcp_servers.tavily.enabled=false");
    expect(args).toContain("mcp_servers.node_repl.enabled=false");
    expect(args).toContain('mcp_servers."my server".enabled=false');
  });

  test("without --no-mcp the arguments pass through untouched", () => {
    const args = ["exec", "hi"];
    expect(codexNoMcpArgs(args, configWithServers)).toBe(args);
  });
});
