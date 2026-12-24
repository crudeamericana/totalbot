import { afterEach, describe, expect, it } from "vitest";
import { publicAnswersFixture } from "../answers/_utils/public-answers.fixture.ts";
import { cleanTempDirs, tempDir } from "../steps/github/github-test-helpers.ts";
import { recordTemplateRef } from "./record-template-ref.ts";
import { loadSetupState, saveAnswers } from "./setup-state.ts";

afterEach(cleanTempDirs);

describe("recordTemplateRef", () => {
  it("records a ref of the Totalbot repository", async () => {
    const dir = tempDir("botstack-ref-");
    await saveAnswers(dir, publicAnswersFixture);
    await recordTemplateRef(dir, "v1.2.3");
    expect((await loadSetupState(dir, "download"))?.templateRef).toBe("v1.2.3");
  });

  it("never records a local template folder", async () => {
    const dir = tempDir("botstack-ref-");
    await saveAnswers(dir, publicAnswersFixture);
    await recordTemplateRef(dir, tempDir("botstack-template-"));
    expect(
      (await loadSetupState(dir, "download"))?.templateRef,
    ).toBeUndefined();
  });
});
