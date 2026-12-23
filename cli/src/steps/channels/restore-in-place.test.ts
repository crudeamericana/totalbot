import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { publicAnswersFixture } from "../../answers/_utils/public-answers.fixture.ts";
import type { ChannelId } from "../../prune/selection.ts";
import { usePruneFixture } from "../../prune/_utils/prune-fixture.ts";
import { saveAnswers } from "../../state/setup-state.ts";
import { cleanTempDirs } from "../github/github-test-helpers.ts";
import { restorePickedChannels } from "./restore-picked-channels.ts";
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

const restore = (dir: string, channels: ChannelId[], markStale = vi.fn()) =>
  restorePickedChannels({
    dir,
    channels,
    template: fixture,
    machine: installMachine(),
    gh: "gh",
    log,
    markStale,
  });
const remoteHead = (remote: string) =>
  git(remote, "log", "-1", "--format=%s", "main").trim();

async function botWithTelegram() {
  const bot = await botWithRemote(copyFixture);
  await saveAnswers(bot.dir, publicAnswersFixture);
  await restore(bot.dir, ["telegram"]);
  return bot;
}

function commitNotes(dir: string) {
  writeFileSync(join(dir, "notes.md"), "mine\n");
  git(dir, "add", "notes.md");
  git(dir, "commit", "-m", "My notes");
}

describe("a re-run with nothing to restore", () => {
  it("goes through on main with an unrelated unpushed commit, and pushes nothing", async () => {
    const { dir, remote } = await botWithTelegram();
    commitNotes(dir);
    const stale = vi.fn();

    await restore(dir, ["telegram"], stale);

    expect(remoteHead(remote)).toBe("Add the Telegram channel");
    expect(git(dir, "log", "-1", "--format=%s").trim()).toBe("My notes");
    expect(stale).not.toHaveBeenCalled();
  });

  it("goes through on another branch, and pushes nothing", async () => {
    const { dir, remote } = await botWithTelegram();
    git(dir, "switch", "-c", "my-work");
    commitNotes(dir);

    await restore(dir, ["telegram"]);

    expect(remoteHead(remote)).toBe("Add the Telegram channel");
    expect(git(remote, "branch", "--list", "my-work").trim()).toBe("");
  });

  it("still pushes a setup commit an earlier push left behind", async () => {
    const { dir, remote } = await botWithTelegram();
    git(remote, "update-ref", "refs/heads/main", "HEAD~1");
    git(dir, "fetch", "origin");
    const stale = vi.fn();

    await restore(dir, ["telegram"], stale);

    expect(remoteHead(remote)).toBe("Add the Telegram channel");
    expect(stale).toHaveBeenCalledTimes(1);
  });
});
