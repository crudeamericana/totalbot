import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { loadSetupState, saveAnswers } from "../state/setup-state.ts";
import { publicAnswersFixture } from "./_utils/public-answers.fixture.ts";
import type { Answers } from "./answers-schema.ts";
import { toPublicAnswers } from "./to-public-answers.ts";

const password = "hunter2-do-not-save";
const answers: Answers = {
  ...publicAnswersFixture,
  githubRepo: "bot-repo",
  database: { kind: "existing", url: `postgres://u:${password}@h/db` },
  redis: { kind: "existing", url: `rediss://default:${password}@h:6379` },
};

it("saves existing stores as kind only, with no URL or password in setup.json", async () => {
  const dir = mkdtempSync(join(tmpdir(), "botstack-public-"));
  await saveAnswers(dir, toPublicAnswers(answers));
  const state = await loadSetupState(dir, "preflight");
  expect(state?.answers.database).toEqual({ kind: "existing" });
  expect(state?.answers.githubRepo).toBe("bot-repo");
  expect(JSON.stringify(state)).not.toContain(password);
});
