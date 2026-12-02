import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { tokenrelayHome, isProcessAlive } from "@tokenrelay/cli/dist/lib/paths.js";

describe("paths.ts - single source of truth for home + liveness (#7)", () => {
  test("tokenrelayHome honors TOKENRELAY_HOME env", () => {
    const original = process.env.TOKENRELAY_HOME;
    process.env.TOKENRELAY_HOME = "/tmp/tokenrelay-test-home-xyz";
    try {
      expect(tokenrelayHome()).toBe("/tmp/tokenrelay-test-home-xyz");
    } finally {
      if (original === undefined) delete process.env.TOKENRELAY_HOME;
      else process.env.TOKENRELAY_HOME = original;
    }
  });

  test("tokenrelayHome falls back to .tokenrelay when env unset", () => {
    const original = process.env.TOKENRELAY_HOME;
    delete process.env.TOKENRELAY_HOME;
    try {
      // Explicit base: the real home may carry a legacy .kimirelay directory,
      // which tokenrelayHome deliberately prefers so an existing install keeps
      // its stored keys (see the migration note in paths.ts). Asserting
      // against a clean base keeps this about the no-legacy default.
      const base = mkdtempSync(join(tmpdir(), "paths-home-"));
      expect(tokenrelayHome(base)).toBe(join(base, ".tokenrelay"));
    } finally {
      if (original !== undefined) process.env.TOKENRELAY_HOME = original;
    }
  });

  test("isProcessAlive returns false for a dead pid (ESRCH)", () => {
    // pid 0 is never a valid kill target on unix; use a very large unused pid.
    expect(isProcessAlive(999_999_999)).toBe(false);
  });

  test("isProcessAlive returns true for the current process", () => {
    expect(isProcessAlive(process.pid)).toBe(true);
  });
});
