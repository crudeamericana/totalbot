import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SetupError } from "../../errors.ts";
import { usePruneFixture } from "../../prune/_utils/prune-fixture.ts";
import { cleanTempDirs } from "../github/github-test-helpers.ts";
import { restoreChannelModule } from "./restore-channel-module.ts";
import {
  botWithRemote,
  fixture,
  git,
  installMachine,
  isolateGit,
  log,
} from "./restore-test-helpers.ts";

const copyFixture = usePruneFixture();
beforeEach(isolateGit);
afterEach(cleanTempDirs);

const restore = (dir: string) =>
  restoreChannelModule({
    dir,
    channel: "telegram",
    templateRef: fixture,
    machine: installMachine(),
    gh: "gh",
    log,
  }).then(
    () => undefined,
    (caught: unknown) => caught,
  );
const telegramFolder = (dir: string) =>
  join(dir, "src/modules/channels/telegram");

describe("restoring a channel only on the branch Vercel builds", () => {
  it("refuses another branch before writing anything", async () => {
    const { dir, remote } = await botWithRemote(copyFixture);
    git(dir, "switch", "-c", "my-work");
    const head = git(dir, "rev-parse", "HEAD");

    const error = await restore(dir);

    expect(error).toBeInstanceOf(SetupError);
    expect(error).toMatchObject({
      userMessage: expect.stringContaining("my-work"),
      fix: expect.stringContaining("git switch main"),
      nextCommand: "resume",
    });
    expect(existsSync(telegramFolder(dir))).toBe(false);
    expect(git(dir, "rev-parse", "HEAD")).toBe(head);
    expect(git(remote, "log", "-1", "--format=%s", "main").trim()).toBe(
      "Initial commit from create-botstack",
    );
  });

  it("refuses to push the person's own unpushed commits, listing them", async () => {
    const { dir, remote } = await botWithRemote(copyFixture);
    writeFileSync(join(dir, "notes.md"), "mine\n");
    git(dir, "add", "notes.md");
    git(dir, "commit", "-m", "My notes");

    const error = await restore(dir);

    expect(error).toBeInstanceOf(SetupError);
    expect(error).toMatchObject({
      why: expect.stringContaining("My notes"),
      fix: expect.stringContaining("Push or drop these commits"),
      nextCommand: "resume",
    });
    expect(existsSync(telegramFolder(dir))).toBe(false);
    expect(git(remote, "log", "-1", "--format=%s", "main").trim()).toBe(
      "Initial commit from create-botstack",
    );
  });

  it("refuses a commit that borrows setup's subject but touches other files", async () => {
    const { dir } = await botWithRemote(copyFixture);
    writeFileSync(join(dir, "notes.md"), "mine\n");
    git(dir, "add", "notes.md");
    git(dir, "commit", "-m", "Add the Telegram channel");

    const error = await restore(dir);

    expect(error).toMatchObject({
      why: expect.stringContaining("Add the Telegram channel"),
    });
    expect(existsSync(telegramFolder(dir))).toBe(false);
  });
});
