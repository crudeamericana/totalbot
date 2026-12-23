import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const lint = (code: string) =>
  lintFixture(code, "src/server/x.ts", "no-type-assertion");

describe("no-type-assertion", () => {
  it("flags `as Foo`", async () => {
    expect(await lint("const a = {} as Foo;")).toHaveLength(1);
  });
  it("allows `as const` and `satisfies`", async () => {
    expect(await lint("export const a = [1] as const;")).toHaveLength(0);
    expect(await lint("export const b = { n: 1 } satisfies Foo;")).toHaveLength(
      0,
    );
  });
});
