import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const code = "export class FooError extends Error {}";
const lint = (filePath: string, source = code) =>
  lintFixture(source, filePath, "errors-in-errors-file");

describe("errors-in-errors-file", () => {
  it("flags an error class in a service file", async () => {
    expect(await lint("src/server/x.ts")).toHaveLength(1);
  });
  it.each([
    "src/server/errors.ts",
    "src/server/x.errors.ts",
    "src/server/x.test.ts",
  ])("allows it in %s", async (filePath) => {
    expect(await lint(filePath)).toHaveLength(0);
  });
  it.each([
    'import * as errors from "./errors.ts";\nexport class BotGone extends errors.BotstackError {}',
    "export const FooError = class extends Error {};",
    "export const Foo = class FooError {};",
    "export const make = () => class extends TypeError {};",
  ])("flags `%s`", async (source) => {
    expect(await lint("src/server/x.ts", source)).toHaveLength(1);
  });
  it.each([
    "export class Store extends Map {}",
    'import * as shapes from "./shapes.ts";\nexport class Box extends shapes.Shape {}',
    "export const Store = class extends Map {};",
  ])("allows `%s`", async (source) => {
    expect(await lint("src/server/x.ts", source)).toHaveLength(0);
  });
});
