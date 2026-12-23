import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const lint = (code: string, filePath = "cli/src/steps/deploy.ts") =>
  lintFixture(code, filePath, "no-raw-cli-error");

describe("no-raw-cli-error", () => {
  it.each([
    'throw new Error("deploy failed");',
    "try {} catch (e) { console.error(e); }",
    "process.exit(1);",
  ])("flags `%s` in a CLI step", async (code) => {
    expect(await lint(code)).toHaveLength(1);
  });
  it("allows throwing a SetupError", async () => {
    const code = 'throw new SetupError({ step: "deploy", fix: "Retry." });';
    expect(await lint(code)).toHaveLength(0);
  });
  it("allows printing a formatted message", async () => {
    expect(await lint("console.error(formatted);")).toHaveLength(0);
  });
  it("allows process.exit in cli/src/index.ts", async () => {
    expect(await lint("process.exit(1);", "cli/src/index.ts")).toHaveLength(0);
  });
  it("ignores code outside cli/src", async () => {
    const code = 'throw new Error("boom");\nprocess.exit(1);';
    expect(await lint(code, "src/server/x.ts")).toHaveLength(0);
  });
});
