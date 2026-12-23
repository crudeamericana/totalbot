import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const lint = (code: string) => lintFixture(code, "src/server/x.ts", "no-let");

describe("no-let", () => {
  it("flags `let a = 1`", async () => {
    expect(await lint("let a = 1;")).toHaveLength(1);
  });
  it("allows `const a = 1`", async () => {
    expect(await lint("const a = 1;")).toHaveLength(0);
  });
});
