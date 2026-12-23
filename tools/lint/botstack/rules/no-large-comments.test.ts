import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const lint = (code: string) =>
  lintFixture(code, "src/server/x.ts", "no-large-comments");

describe("no-large-comments", () => {
  it("flags a 4-line `//` run", async () => {
    expect(
      await lint("// a\n// b\n// c\n// d\nexport const x = 1;"),
    ).toHaveLength(1);
  });
  it("allows a 3-line `//` run", async () => {
    expect(await lint("// a\n// b\n// c\nexport const x = 1;")).toHaveLength(0);
  });
  it("flags a TSDoc with 4 prose lines", async () => {
    const code = "/**\n * a\n * b\n * c\n * d\n */\nexport const x = 1;";
    expect(await lint(code)).toHaveLength(1);
  });
  it("allows a TSDoc with 2 prose lines plus @param lines", async () => {
    const code =
      "/**\n * a\n * b\n * @param p one\n * @param q two\n * @param r three\n */\nexport const x = 1;";
    expect(await lint(code)).toHaveLength(0);
  });
  it("does not count lint directives", async () => {
    const code =
      "// a\n// b\n// c\n// oxlint-disable-next-line no-console\nexport const x = 1;";
    expect(await lint(code)).toHaveLength(0);
  });
  it("flags a plain block comment over 4 lines", async () => {
    expect(await lint("/* a\nb\nc\nd */\nexport const x = 1;")).toHaveLength(1);
  });
  it("allows a plain block comment over 3 lines", async () => {
    expect(await lint("/* a\nb\nc */\nexport const x = 1;")).toHaveLength(0);
  });
  it("does not merge trailing comments on consecutive code lines", async () => {
    const code =
      "export const a = 1; // a\nexport const b = 2; // b\nexport const c = 3; // c\nexport const d = 4; // d";
    expect(await lint(code)).toHaveLength(0);
  });
  it("does not count a trailing comment into the run below it", async () => {
    const code =
      "export const a = 1; // a\n// b\n// c\n// d\nexport const x = 1;";
    expect(await lint(code)).toHaveLength(0);
  });
});
