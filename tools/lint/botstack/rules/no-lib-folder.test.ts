import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

describe("no-lib-folder", () => {
  it("flags any file under src/lib", async () => {
    expect(
      await lintFixture("export const a = 1;", "src/lib/x.ts", "no-lib-folder"),
    ).toHaveLength(1);
  });
  it("allows files elsewhere", async () => {
    expect(
      await lintFixture(
        "export const a = 1;",
        "src/server/x.ts",
        "no-lib-folder",
      ),
    ).toHaveLength(0);
  });
});
