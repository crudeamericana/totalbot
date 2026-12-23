import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { memoryLogger } from "~/server/memory/_utils/memory-logger";

const logLine = z.object({ message: z.string() });

afterEach(() => vi.restoreAllMocks());

describe("memoryLogger", () => {
  it("redacts Better Memory's warnings and errors before they are logged", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    memoryLogger.warn("retrying", "postgres://user:hunter2@db.example.com/app");
    memoryLogger.error(new Error("Bearer abc.def-ghi rejected"), { id: 3 });
    const messages = [...warn.mock.calls, ...error.mock.calls].map(
      ([line]) => logLine.parse(JSON.parse(String(line))).message,
    );
    expect(messages).toEqual([
      "retrying postgres://[redacted]@db.example.com/app",
      'Error: Bearer [redacted] rejected {"id":3}',
    ]);
  });

  it("writes info and debug lines to stdout, redacted", () => {
    const stdout = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    memoryLogger.info("key sk-live-123 loaded");
    memoryLogger.debug("token uak_1234abcd");
    const logged = JSON.stringify(stdout.mock.calls);
    expect(logged).not.toMatch(/sk-live-123|uak_1234abcd/);
    expect(stdout).toHaveBeenCalledTimes(2);
  });
});
