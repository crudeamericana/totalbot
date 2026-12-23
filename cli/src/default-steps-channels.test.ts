import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { publicAnswersFixture } from "./answers/_utils/public-answers.fixture.ts";
import type { Answers } from "./answers/answers-schema.ts";
import { parseArgs } from "./answers/parse-args.ts";
import { yesPrompt } from "./answers/yes-prompt.ts";
import { defaultSteps } from "./default-steps.ts";
import { usePruneFixture, read } from "./prune/_utils/prune-fixture.ts";
import type { SetupContext } from "./setup-context.ts";
import { saveAnswers } from "./state/setup-state.ts";
import { cleanTempDirs, tempDir } from "./steps/github/github-test-helpers.ts";
import {
  botWithRemote,
  fixture,
  git,
  isolateGit,
  log,
  otherIdentity,
} from "./steps/channels/restore-test-helpers.ts";

vi.mock("./clis/machine.ts", async () => {
  const { result, scriptedMachine } =
    await import("./clis/cli-test-helpers.ts");
  return {
    realMachine: scriptedMachine({
      platform: "darwin",
      answer: (call) => (call.command === "pnpm" ? result(0) : undefined),
    }),
  };
});

vi.mock("./steps/channels/channels.ts", () => {
  const quiet = {
    envNames: [],
    provision: async () => ({ env: {}, changed: false }),
    connect: async () => undefined,
  };
  return {
    channelSetups: {
      telegram: { id: "telegram", ...quiet },
      imessage: { id: "imessage", ...quiet },
      slack: { id: "slack", ...quiet },
    },
  };
});

const copyFixture = usePruneFixture();
beforeEach(isolateGit);
afterEach(cleanTempDirs);

const answers: Answers = {
  ...publicAnswersFixture,
  selection: { ...publicAnswersFixture.selection, channels: ["telegram"] },
  database: { kind: "marketplace" },
  redis: { kind: "marketplace" },
};

async function rerunContext(dir: string): Promise<SetupContext> {
  await saveAnswers(dir, {
    ...publicAnswersFixture,
    selection: answers.selection,
  });
  return {
    args: parseArgs(["resume", "--yes"]),
    env: {},
    prompt: yesPrompt,
    cwd: dir,
    template: fixture,
    dir,
    answers,
    channelEnv: {},
    channelExistingEnv: {},
    channelExistingEnvNames: new Set(),
    stale: false,
    log,
    signIn: {
      github: { gh: "gh", login: "octo" },
      vercel: {
        teamId: "team_1",
        teamSlug: "octo",
        plan: "pro",
      },
    },
    vercel: {
      teamId: "team_1",
      teamSlug: "octo",
      plan: "pro",
      projectId: "prj_1",
      productionUrl: "https://my-bot.vercel.app",
      productionUrlConfirmed: true,
    },
    info: () => undefined,
    openLog: () => undefined,
  };
}

const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );
const remoteHead = (remote: string) =>
  git(remote, "log", "-1", "--format=%s", "main").trim();
const registry = "src/modules/channels/index.ts";

describe("the channels step on a re-run", () => {
  it("completes a restore that stopped on unsaved changes", async () => {
    const { dir, remote } = await botWithRemote(copyFixture);
    writeFileSync(join(dir, "package.json"), `${read(dir, "package.json")}\n`);
    const first = await failure(defaultSteps.channels(await rerunContext(dir)));
    expect(first).toMatchObject({
      userMessage: "You have unsaved changes in package.json.",
    });
    git(dir, "commit", "-am", "My change");
    git(dir, "push");

    const ctx = await rerunContext(dir);
    await defaultSteps.channels(ctx);

    expect(remoteHead(remote)).toBe("Add the Telegram channel");
    expect(ctx.stale).toBe(true);
  });

  it("pushes the commit a push conflict left behind", async () => {
    const { dir, remote } = await botWithRemote(copyFixture);
    const base = git(remote, "rev-parse", "main").trim();
    const other = tempDir("botstack-other-");
    git(other, "clone", `file://${remote}`, ".");
    writeFileSync(join(other, "package.json"), "{}\n");
    git(other, "add", "-A");
    git(other, ...otherIdentity, "commit", "-m", "Other");
    git(other, "push", "origin", "main");
    const first = await failure(defaultSteps.channels(await rerunContext(dir)));
    expect(first).toMatchObject({ _tag: "SetupError" });
    expect(git(dir, "log", "-1", "--format=%s").trim()).toBe(
      "Add the Telegram channel",
    );
    git(remote, "update-ref", "refs/heads/main", base);

    await defaultSteps.channels(await rerunContext(dir));

    expect(remoteHead(remote)).toBe("Add the Telegram channel");
  });

  it("keeps stopping on a hand-edited channel list until the fix is committed and pushed", async () => {
    const { dir, remote } = await botWithRemote(copyFixture);
    writeFileSync(join(dir, registry), `${read(dir, registry)}// mine\n`);
    git(dir, "commit", "-am", "My list");
    git(dir, "push");
    const edited = (caught: unknown) =>
      expect(caught).toMatchObject({
        userMessage: expect.stringContaining("has your changes"),
        fix: expect.stringContaining("commit and push"),
      });
    edited(await failure(defaultSteps.channels(await rerunContext(dir))));
    edited(await failure(defaultSteps.channels(await rerunContext(dir))));

    const typesImport =
      'import type { ChannelModule } from "~/modules/channels/types";';
    const fixed = read(dir, registry)
      .replace(
        typesImport,
        `${typesImport}\nimport { telegramChannel } from "~/modules/channels/telegram/channel";`,
      )
      .replace("= [];", "= [telegramChannel];");
    expect(fixed).toContain("[telegramChannel]");
    writeFileSync(join(dir, registry), fixed);
    expect(
      await failure(defaultSteps.channels(await rerunContext(dir))),
    ).toMatchObject({
      userMessage: expect.stringContaining("isn't committed"),
    });

    git(dir, "commit", "-am", "List the Telegram channel");
    git(dir, "push");
    await defaultSteps.channels(await rerunContext(dir));
    expect(remoteHead(remote)).toBe("List the Telegram channel");
  });
});
