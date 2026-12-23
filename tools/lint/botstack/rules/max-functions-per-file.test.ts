import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const sevenFunctions = Array.from(
  { length: 7 },
  (_, i) => `export function f${i}() {}`,
).join("\n");
const sixFunctions = Array.from(
  { length: 6 },
  (_, i) => `export const f${i} = () => 1;`,
).join("\n");
const lint = (code: string, filePath: string) =>
  lintFixture(code, filePath, "max-functions-per-file");

describe("max-functions-per-file", () => {
  it("flags 7 top-level functions", async () => {
    expect(await lint(sevenFunctions, "src/server/x.ts")).toHaveLength(1);
  });
  it("allows 6 top-level functions", async () => {
    expect(await lint(sixFunctions, "src/server/x.ts")).toHaveLength(0);
  });
  it.each([
    "src/server/_utils/x.ts",
    "src/server/x.schema.ts",
    "src/server/index.ts",
    "src/app/a/_components/x.tsx",
  ])("exempts %s", async (filePath) => {
    expect(await lint(sevenFunctions, filePath)).toHaveLength(0);
  });
});
