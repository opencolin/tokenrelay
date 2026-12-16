import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { getDefaultModel, GLM_5_2, setActiveProvider } from "@tokenrelay/models";
import { resolveClaudeModel } from "../../cli/src/lib/claude/defaults.js";
import { resolveCodexModel } from "../../cli/src/lib/codex/defaults.js";
import { toCodexModelCatalogEntry } from "../../cli/src/lib/codex/catalog.js";
import { resolveOpencodeModelId } from "../../cli/src/lib/harnesses/opencode.js";
import { chooseAgentModel, withModelFlagFromArgs } from "../../cli/src/lib/model-flag.js";
import { activeProviderName } from "../../cli/src/lib/nebius-core.js";
import { buildOpencodeConfigJson } from "../../cli/src/lib/opencode/core.js";
import { parseArgs } from "../../cli/src/lib/parse-args.js";

function launch(...argv: string[]) {
  const { positional, flags } = parseArgs(argv);
  return withModelFlagFromArgs(positional[0] ?? "", flags);
}

describe("a model flag after the agent name", () => {
  test.each([
    ["claude", "--model"],
    ["claude", "-m"],
    ["codex", "--model"],
    ["codex", "-m"],
    ["opencode", "--model"],
    ["opencode", "-m"],
    ["pi", "--model"],
  ])("%s %s picks the model and keeps the other arguments", (agent, flag) => {
    const flags = launch(agent, "-p", "hi", flag, "some/model", "--verbose");
    expect(flags.main).toBe("some/model");
    expect(flags.passthrough).toEqual(["-p", "hi", "--verbose"]);
  });

  test("accepts --model=<id>, and wins over one before the agent name", () => {
    const flags = launch("--model", "first/model", "claude", "--model=second/model");
    expect(flags.main).toBe("second/model");
    expect(flags.passthrough).toEqual([]);
  });

  test("a flag before the agent name still works", () => {
    expect(launch("--model", "first/model", "claude", "-p", "hi").main).toBe("first/model");
  });

  test("leaves text after -- alone", () => {
    const flags = launch("codex", "exec", "--", "--model", "is a flag");
    expect(flags.main).toBeUndefined();
    expect(flags.passthrough).toEqual(["exec", "--", "--model", "is a flag"]);
  });

  test("leaves agents that receive their own flag alone", () => {
    expect(launch("goose", "run", "--model", "x").passthrough).toEqual(["run", "--model", "x"]);
  });

  test("reports a missing value", () => {
    expect(() => launch("claude", "--model")).toThrow("Flag --model expects a value");
    expect(() => launch("claude", "--model=")).toThrow("Flag --model expects a value");
  });
});

describe("choosing the starting model", () => {
  let home: string;
  let stderr: string;
  const preferences = () => JSON.parse(readFileSync(join(home, "preferences.json"), "utf8")).models;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "tokenrelay-model-flag-"));
    writeFileSync(
      join(home, "preferences.json"),
      JSON.stringify({ models: { claude: GLM_5_2.id, codex: GLM_5_2.id } }),
    );
    vi.stubEnv("TOKENRELAY_HOME", home);
    stderr = "";
    vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
      stderr += String(chunk);
      return true;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    rmSync(home, { recursive: true, force: true });
  });

  test("a served model is used and remembered", async () => {
    const id = getDefaultModel().id;
    const selected = await chooseAgentModel("claude", id, resolveClaudeModel);
    expect(selected.definition.id).toBe(id);
    expect(preferences().claude).toBe(id);
    expect(stderr).toBe("");
  });

  test.each([
    ["claude", resolveClaudeModel],
    ["codex", resolveCodexModel],
  ] as const)("%s: an unknown model is reported and not saved", async (agent, resolve) => {
    const selected = await chooseAgentModel(agent, "no/such-model", resolve);
    expect(selected.definition.id).toBe(GLM_5_2.id);
    expect(preferences()[agent]).toBe(GLM_5_2.id);
    expect(stderr).toContain('Nebius Token Factory has no model "no/such-model"');
    expect(stderr).toContain(GLM_5_2.name);
  });

  test("opencode: takes the id with or without its provider prefix", () => {
    expect(resolveOpencodeModelId(GLM_5_2.id)).toBe(GLM_5_2.id);
    expect(resolveOpencodeModelId(`nebius/${GLM_5_2.id}`)).toBe(GLM_5_2.id);
    expect(stderr).toBe("");
    expect(resolveOpencodeModelId("no/such-model")).toBe(getDefaultModel().id);
    expect(stderr).toContain('has no model "no/such-model"');
  });
});

describe("the provider name shown to the user", () => {
  afterEach(() => setActiveProvider("nebius"));

  test("follows the active provider", () => {
    const entry = { id: GLM_5_2.id, definition: GLM_5_2 };
    expect(activeProviderName()).toBe("Nebius Token Factory");
    expect(toCodexModelCatalogEntry(entry).description).toContain("Nebius Token Factory");

    setActiveProvider("aisa");
    expect(activeProviderName()).toBe("AIsa");
    expect(toCodexModelCatalogEntry(entry).description).toContain("AIsa model via tokenrelay");
    expect(buildOpencodeConfigJson().provider?.nebius?.name).toBe("AIsa");

    setActiveProvider("openrouter");
    expect(activeProviderName()).toBe("OpenRouter");
  });
});
