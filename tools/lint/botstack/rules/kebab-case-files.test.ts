import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const lint = (filePath: string) =>
  lintFixture("export const a = 1;", filePath, "kebab-case-files");

describe("kebab-case-files", () => {
  it.each([
    "src/server/runBotTurn.ts",
    "src/serverCode/x.ts",
    "src/server/run_bot.ts",
    "cli/pruneScripts/x.ts",
    "cli/scripts/checkPruned.ts",
    "tests/E2E/x.test.ts",
    ".Storybook/main.ts",
    "src/.myHidden/x.ts",
    "src/__tests__/x.test.ts",
  ])("flags %s", async (filePath) => {
    expect(await lint(filePath)).toHaveLength(1);
  });
  it.each([
    "src/server/run-bot-turn.ts",
    "src/app/[botId]/page.tsx",
    "src/app/(app)/chats/page.tsx",
    "src/app/api/auth/[...all]/route.ts",
    "src/server/_utils/make-id.test.ts",
    "src/server/bots/create.schema.ts",
    "cli/src/index.ts",
    "cli/scripts/check-pruned.ts",
    ".storybook/main.ts",
    ".prettierrc.js",
    "next-env.d.ts",
    "src/app/.well-known/route.ts",
  ])("allows %s", async (filePath) => {
    expect(await lint(filePath)).toHaveLength(0);
  });
});
