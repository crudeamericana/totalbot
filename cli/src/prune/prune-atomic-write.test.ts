import { readdirSync } from "node:fs";
import type * as FileSystemPromises from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { minimal, usePruneFixture } from "./_utils/prune-fixture.ts";
import { prune } from "./prune.ts";

const renameFailure = vi.hoisted(() => ({ enabled: false }));

vi.mock("node:fs/promises", async (importOriginal) => {
  const original = await importOriginal<typeof FileSystemPromises>();
  return {
    ...original,
    rename: (from: string, to: string) =>
      renameFailure.enabled
        ? Promise.reject(
            Object.assign(new Error("busy"), { code: "EBUSY", path: from }),
          )
        : original.rename(from, to),
  };
});

describe("prune writes", () => {
  const copyFixture = usePruneFixture();

  it("removes its temporary file when the rename into place fails", async () => {
    const root = copyFixture();
    renameFailure.enabled = true;
    try {
      const error = await prune(root, minimal).catch((caught: Error) => caught);
      expect(error).toMatchObject({
        step: "prune",
        userMessage: "Couldn't remove the options you didn't pick.",
        why: expect.stringContaining("is open in another program."),
      });
    } finally {
      renameFailure.enabled = false;
    }

    const leftovers = readdirSync(root, {
      recursive: true,
      encoding: "utf8",
    }).filter((path) => path.endsWith(".tmp"));
    expect(leftovers).toEqual([]);
  });
});
