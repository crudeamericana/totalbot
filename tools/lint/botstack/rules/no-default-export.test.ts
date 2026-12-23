import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const code = "export default function X() {}";
const lint = (filePath: string) =>
  lintFixture(code, filePath, "no-default-export");

describe("no-default-export", () => {
  it("flags a default export in server code", async () => {
    expect(await lint("src/server/x.ts")).toHaveLength(1);
  });
  it.each([
    "src/app/a/page.tsx",
    "src/app/a/layout.tsx",
    "src/app/a/route.ts",
    "src/app/a/loading.tsx",
    "src/app/a/error.tsx",
    "src/app/a/not-found.tsx",
    "src/app/a/default.tsx",
    "next.config.ts",
  ])("allows a default export in %s", async (filePath) => {
    expect(await lint(filePath)).toHaveLength(0);
  });
  it("flags page.tsx outside src/app", async () => {
    expect(await lint("src/server/page.tsx")).toHaveLength(1);
  });
  it.each([
    "const x = 1; export { x as default };",
    'export { default } from "./x";',
    'export { y as default } from "./x";',
  ])("flags `%s` in server code", async (code) => {
    expect(
      await lintFixture(code, "src/server/x.ts", "no-default-export"),
    ).toHaveLength(1);
  });
  it("allows `export { x as default }` in a page", async () => {
    expect(
      await lintFixture(
        "const x = 1; export { x as default };",
        "src/app/a/page.tsx",
        "no-default-export",
      ),
    ).toHaveLength(0);
  });
  it("allows a re-export of another file's default under a name", async () => {
    expect(
      await lintFixture(
        'export { default as x } from "./x";',
        "src/server/x.ts",
        "no-default-export",
      ),
    ).toHaveLength(0);
  });
});
