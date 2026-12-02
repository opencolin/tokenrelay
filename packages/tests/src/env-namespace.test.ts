import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { relayEnv, relayEnvFlag, relayEnvInt, relayEnvKey } from "../../cli/src/lib/env.js";
import { tokenrelayHome } from "../../cli/src/lib/paths.js";

/**
 * Token Relay is a fork of nemocode. It reads only TOKENRELAY_* and only
 * ~/.tokenrelay, so it never adopts a nemocode/kimirelay install's daemon,
 * session database or keys when both tools are installed on one machine.
 */
describe("env namespace", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test("reads the current TOKENRELAY_ spelling", () => {
    vi.stubEnv("TOKENRELAY_DEBUG", "1");
    expect(relayEnv("DEBUG")).toBe("1");
    expect(relayEnvFlag("DEBUG")).toBe(true);
  });

  test("ignores nemocode's namespaces", () => {
    vi.stubEnv("NEMOCODE_PORT", "1111");
    vi.stubEnv("NEMORELAY_PORT", "2222");
    vi.stubEnv("KIMIRELAY_PORT", "3333");
    expect(relayEnvInt("PORT")).toBeUndefined();
    vi.stubEnv("TOKENRELAY_PORT", "4444");
    expect(relayEnvInt("PORT")).toBe(4444);
  });

  test("is undefined when nothing is set", () => {
    expect(relayEnv("DEFINITELY_NOT_SET_ANYWHERE")).toBeUndefined();
    expect(relayEnvFlag("DEFINITELY_NOT_SET_ANYWHERE")).toBe(false);
    expect(relayEnvInt("DEFINITELY_NOT_SET_ANYWHERE")).toBeUndefined();
  });

  test("relayEnvKey names the current spelling, for setting a child's env", () => {
    expect(relayEnvKey("PORT")).toBe("TOKENRELAY_PORT");
  });
});

describe("home directory migration", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test("only TOKENRELAY_HOME overrides the home", () => {
    vi.stubEnv("NEMOCODE_HOME", "/tmp/nemocode-home");
    vi.stubEnv("KIMIRELAY_HOME", "/tmp/legacy-home");
    expect(tokenrelayHome()).not.toBe("/tmp/nemocode-home");
    expect(tokenrelayHome()).not.toBe("/tmp/legacy-home");
    vi.stubEnv("TOKENRELAY_HOME", "/tmp/current-home");
    expect(tokenrelayHome()).toBe("/tmp/current-home");
  });

  test("a fresh machine gets .tokenrelay", () => {
    const base = mkdtempSync(join(tmpdir(), "home-fresh-"));
    expect(tokenrelayHome(base)).toBe(join(base, ".tokenrelay"));
  });

  test("an existing nemocode/kimirelay install is never adopted", () => {
    const base = mkdtempSync(join(tmpdir(), "home-other-"));
    mkdirSync(join(base, ".kimirelay"));
    mkdirSync(join(base, ".nemocode"));
    expect(tokenrelayHome(base)).toBe(join(base, ".tokenrelay"));
  });
});
