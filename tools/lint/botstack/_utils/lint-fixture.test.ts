import { describe, expect, it } from "vitest";
import { lintFixture } from "./lint-fixture.ts";

describe("lintFixture", () => {
  it("explains why when oxlint cannot run the rule instead of a parse error", async () => {
    await expect(
      lintFixture("export const x = 1;", "src/x.ts", "no-such-rule"),
    ).rejects.toThrow(/not found in plugin/);
  });
});
