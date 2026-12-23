import { publicAnswersFixture } from "../answers/_utils/public-answers.fixture.ts";
import { mkdtempSync, readdirSync } from "node:fs";
import type * as FileSystemPromises from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { saveAnswers } from "./setup-state.ts";

vi.mock("node:fs/promises", async (importOriginal) => {
  const original = await importOriginal<typeof FileSystemPromises>();
  return {
    ...original,
    rename: () =>
      Promise.reject(Object.assign(new Error("busy"), { code: "EBUSY" })),
  };
});

it("removes the temporary file when the rename fails", async () => {
  const dir = mkdtempSync(join(tmpdir(), "botstack-state-"));
  await saveAnswers(dir, publicAnswersFixture).catch((c: Error) => c);
  expect(readdirSync(join(dir, ".botstack"))).toEqual([]);
});
