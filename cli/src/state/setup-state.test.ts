import { recordAccounts } from "./record-accounts.ts";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { publicAnswersFixture } from "../answers/_utils/public-answers.fixture.ts";
import {
  completeStep,
  loadSetupState,
  recordCreated,
  recordIntent,
  recordTemplateRef,
  saveAnswers,
} from "./setup-state.ts";

const tempDir = () => mkdtempSync(join(tmpdir(), "botstack-state-"));
const answers = publicAnswersFixture;

describe("recordAccounts", () => {
  const accounts = { githubLogin: "octo", vercelTeamId: "team_1" };

  it("does nothing before a setup is saved", async () => {
    const dir = tempDir();
    await recordAccounts(dir, accounts);
    expect(await loadSetupState(dir, "signIn")).toBeUndefined();
  });

  it("saves the accounts once and accepts them again, ignoring the login's case", async () => {
    const dir = tempDir();
    await saveAnswers(dir, answers);
    await recordAccounts(dir, accounts);
    await recordAccounts(dir, { ...accounts, githubLogin: "Octo" });
    expect((await loadSetupState(dir, "signIn"))?.accounts).toEqual(accounts);
  });

  it("refuses a different GitHub login or Vercel team, naming both", async () => {
    const dir = tempDir();
    await saveAnswers(dir, answers);
    await recordAccounts(dir, accounts);
    const github = await recordAccounts(dir, {
      ...accounts,
      githubLogin: "someone-else",
    }).catch((caught: Error) => caught);
    expect(github).toMatchObject({
      _tag: "SetupError",
      step: "signIn",
      why: expect.stringMatching(/octo.*someone-else/),
    });
    const vercel = await recordAccounts(dir, {
      ...accounts,
      vercelTeamId: "team_2",
    }).catch((caught: Error) => caught);
    expect(vercel).toMatchObject({
      _tag: "SetupError",
      why: expect.stringMatching(/team_1.*team_2/),
    });
  });
});

describe("setup state", () => {
  it("returns undefined when there is no state file", async () => {
    expect(await loadSetupState(tempDir(), "preflight")).toBeUndefined();
  });

  it("recordIntent then recordCreated leaves one created record with the id", async () => {
    const dir = tempDir();
    await saveAnswers(dir, answers);
    await recordIntent(dir, "github", "githubRepo", "my-bot");
    await recordIntent(dir, "github", "githubRepo", "my-bot");
    expect((await loadSetupState(dir, "preflight"))?.resources).toMatchObject([
      { kind: "githubRepo", name: "my-bot", status: "intended" },
    ]);
    await recordCreated(dir, "github", "githubRepo", "my-bot", "123");
    const resources = (await loadSetupState(dir, "preflight"))?.resources;
    expect(resources).toHaveLength(1);
    expect(resources?.[0]).toMatchObject({ status: "created", id: "123" });
  });

  it("intent is saved before recordIntent returns", async () => {
    const dir = tempDir();
    await saveAnswers(dir, answers);
    const seenWhenCreating: (string | undefined)[] = [];
    await recordIntent(dir, "github", "vercelProject", "my-bot");
    const create = async () => {
      seenWhenCreating.push(
        (await loadSetupState(dir, "preflight"))?.resources[0]?.status,
      );
      return "prj_1";
    };
    await recordCreated(
      dir,
      "github",
      "vercelProject",
      "my-bot",
      await create(),
    );
    expect(seenWhenCreating).toEqual(["intended"]);
  });

  it("records completed steps once", async () => {
    const dir = tempDir();
    await saveAnswers(dir, answers);
    await completeStep(dir, "github");
    await completeStep(dir, "github");
    expect((await loadSetupState(dir, "preflight"))?.completedSteps).toEqual([
      "github",
    ]);
  });

  it("refuses answers with a secret-looking field, at any depth", async () => {
    for (const bad of [
      { ...answers, githubClientSecret: "s" },
      { ...answers, nested: { apiKey: "k" } },
      { ...answers, accessToken: "t" },
    ]) {
      const dir = tempDir();
      const error = await saveAnswers(dir, bad).catch(
        (caught: Error) => caught,
      );
      expect(error).toMatchObject({ _tag: "SetupError", step: "answers" });
      expect(error).toMatchObject({
        fix: expect.stringContaining("bug in create-botstack"),
      });
      expect(await loadSetupState(dir, "preflight")).toBeUndefined();
    }
  });

  it("throws a SetupError for a truncated file and leaves no temp file after writes", async () => {
    const dir = tempDir();
    await saveAnswers(dir, answers);
    expect(readdirSync(join(dir, ".botstack"))).toEqual(["setup.json"]);
    writeFileSync(
      join(dir, ".botstack", "setup.json"),
      readFileSync(join(dir, ".botstack", "setup.json"), "utf8").slice(0, 20),
    );
    const error = await loadSetupState(dir, "preflight").catch(
      (caught: Error) => caught,
    );
    expect(error).toMatchObject({ _tag: "SetupError" });
    expect(error).toMatchObject({
      fix: expect.stringContaining("delete it and start a new setup"),
      nextCommand: "create",
    });
    expect(error).toMatchObject({
      fix: expect.stringContaining(".botstack/setup.json"),
    });
  });

  it("throws a SetupError for valid JSON of the wrong shape", async () => {
    const dir = tempDir();
    mkdirSync(join(dir, ".botstack"));
    writeFileSync(join(dir, ".botstack", "setup.json"), '{"version":2}');
    expect(
      await loadSetupState(dir, "preflight").catch((c: Error) => c),
    ).toMatchObject({
      _tag: "SetupError",
    });
  });

  it("names the running step when there is no saved state", async () => {
    for (const run of [
      () => completeStep(tempDir(), "stores"),
      () => recordIntent(tempDir(), "stores", "neonStore", "x"),
      () => recordCreated(tempDir(), "stores", "neonStore", "x", "1"),
    ]) {
      expect(await run().catch((c: Error) => c)).toMatchObject({
        _tag: "SetupError",
        step: "stores",
      });
    }
  });

  it("turns an unreadable state file into a SetupError with the error code", async () => {
    const dir = tempDir();
    mkdirSync(join(dir, ".botstack", "setup.json"), { recursive: true });
    const error = await loadSetupState(dir, "github").catch((c: Error) => c);
    expect(error).toMatchObject({
      _tag: "SetupError",
      step: "github",
      userMessage: expect.stringContaining("setup.json"),
      why: expect.stringContaining("EISDIR"),
      fix: expect.stringContaining("permissions"),
    });
  });

  it("removes the temporary file when writing it fails", async () => {
    const dir = tempDir();
    mkdirSync(join(dir, ".botstack", "setup.json.tmp"), { recursive: true });
    await saveAnswers(dir, answers).catch((c: Error) => c);
    expect(readdirSync(join(dir, ".botstack"))).toEqual([]);
  });
});

describe("recordTemplateRef", () => {
  it("keeps a recorded template ref across saves", async () => {
    const dir = tempDir();
    await saveAnswers(dir, answers);
    await recordTemplateRef(dir, "v0.3.0");
    await saveAnswers(dir, answers);
    expect((await loadSetupState(dir, "answers"))?.templateRef).toBe("v0.3.0");
  });

  it("loads a state file written before templateRef existed", async () => {
    const dir = tempDir();
    await saveAnswers(dir, answers);
    expect((await loadSetupState(dir, "answers"))?.templateRef).toBeUndefined();
  });
});
