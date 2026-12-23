import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const lint = (filePath: string, siblingFiles: Record<string, string> = {}) =>
  lintFixture(
    "export const x = 1;",
    filePath,
    "require-procedure-test",
    siblingFiles,
  );
const procedure = "src/server/api/routers/bots/create.ts";

describe("require-procedure-test", () => {
  it("flags a procedure with no sibling test", async () => {
    expect(await lint(procedure)).toHaveLength(1);
  });
  it("flags a procedure whose only sibling test belongs to another procedure", async () => {
    const siblings = { "src/server/api/routers/bots/update.test.ts": "" };
    expect(await lint(procedure, siblings)).toHaveLength(1);
  });
  it("allows a procedure with a sibling create.test.ts", async () => {
    const siblings = { "src/server/api/routers/bots/create.test.ts": "" };
    expect(await lint(procedure, siblings)).toHaveLength(0);
  });
  it.each([
    "src/server/api/routers/bots/index.ts",
    "src/server/api/routers/bots/create.schema.ts",
    "src/server/api/routers/bots/errors.ts",
    "src/server/agent/run-bot-turn.ts",
  ])("ignores %s", async (filePath) => {
    expect(await lint(filePath)).toHaveLength(0);
  });
});
