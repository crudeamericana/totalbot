import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const lint = (code: string, filePath: string) =>
  lintFixture(code, filePath, "require-procedure-schema");
const procedure = "src/server/api/routers/bots/create.ts";

describe("require-procedure-schema", () => {
  it("flags a procedure without an import of its schema", async () => {
    expect(await lint("export const create = 1;", procedure)).toHaveLength(1);
  });
  it("flags a procedure that imports another procedure's schema", async () => {
    const code =
      'import { x } from "./update.schema";\nexport const create = x;';
    expect(await lint(code, procedure)).toHaveLength(1);
  });
  it("allows a procedure that imports ./create.schema", async () => {
    const code =
      'import { createBotInput } from "./create.schema";\nexport const create = createBotInput;';
    expect(await lint(code, procedure)).toHaveLength(0);
  });
  it("allows a type-only import of the schema", async () => {
    const code =
      'import type { X } from "./create.schema";\nexport type Y = X;';
    expect(await lint(code, procedure)).toHaveLength(0);
  });
  it.each([
    "src/server/api/routers/bots/index.ts",
    "src/server/api/routers/bots/create.schema.ts",
    "src/server/api/routers/bots/create.test.ts",
    "src/server/api/routers/bots/errors.ts",
    "src/server/api/routers/bots/_utils/slug.ts",
    "src/server/agent/run-bot-turn.ts",
  ])("ignores %s", async (filePath) => {
    expect(await lint("export const x = 1;", filePath)).toHaveLength(0);
  });
});
