import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createRunLog } from "./run-log.ts";

describe("createRunLog", () => {
  const root = mkdtempSync(join(tmpdir(), "run-log-"));
  const dir = join(root, "app");

  beforeEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("writes to .botstack/logs/<timestamp>.log with a Windows-safe name and mode 0600", () => {
    const log = createRunLog(dir);
    log.write("hello");
    expect(dirname(log.path)).toBe(join(dir, ".botstack", "logs"));
    expect(relative(dirname(log.path), log.path)).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z\.log$/,
    );
    // Windows has no Unix modes: Node reports 0o666 or 0o444 there.
    if (process.platform !== "win32")
      expect(statSync(log.path).mode & 0o777).toBe(0o600);
    expect(readFileSync(log.path, "utf8")).toBe("hello\n");
  });

  it("appends lines in order", () => {
    const log = createRunLog(dir);
    log.write("one");
    log.write("two");
    expect(readFileSync(log.path, "utf8")).toBe("one\ntwo\n");
  });

  it("never writes a registered secret", () => {
    const log = createRunLog(dir);
    log.registerSecret("abc123");
    log.write("key is abc123 here");
    expect(readFileSync(log.path, "utf8")).toBe("key is [redacted] here\n");
  });

  it("redacts known token patterns without registration", () => {
    const log = createRunLog(dir);
    log.write("token ghp_FAKE0000000000000000");
    expect(readFileSync(log.path, "utf8")).not.toContain("ghp_FAKE");
  });
});
