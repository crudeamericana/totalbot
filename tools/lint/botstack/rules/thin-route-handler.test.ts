import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const lint = (code: string, filePath = "src/app/api/chat/route.ts") =>
  lintFixture(code, filePath, "thin-route-handler");

describe("thin-route-handler", () => {
  it.each([
    'import { db } from "~/server/db";',
    'import { Composio } from "@composio/core";',
    'import { PrismaClient } from "@prisma/client";',
    'export { db } from "~/server/db";',
  ])("flags `%s` in a route handler", async (code) => {
    expect(await lint(code)).toHaveLength(1);
  });
  it("allows importing a server domain", async () => {
    const code = 'import { runBotTurn } from "~/server/agent/run-bot-turn";';
    expect(await lint(code)).toHaveLength(0);
  });
  it("ignores files that are not route.ts", async () => {
    const code = 'import { db } from "~/server/db";';
    expect(await lint(code, "src/server/agent/run-bot-turn.ts")).toHaveLength(
      0,
    );
  });
});
