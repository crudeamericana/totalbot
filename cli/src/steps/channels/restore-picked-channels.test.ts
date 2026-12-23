import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { result, scriptedMachine } from "../../clis/cli-test-helpers.ts";
import { SetupError } from "../../errors.ts";
import type { ChannelId } from "../../prune/selection.ts";
import { publicAnswersFixture } from "../../answers/_utils/public-answers.fixture.ts";
import { usePruneFixture } from "../../prune/_utils/prune-fixture.ts";
import { saveAnswers } from "../../state/setup-state.ts";
import { cleanTempDirs } from "../github/github-test-helpers.ts";
import type { fetchTemplate as realFetchTemplate } from "../download/_utils/fetch-template.ts";
import { restorePickedChannels } from "./restore-picked-channels.ts";
import {
  botWithRemote,
  fixture,
  git,
  installMachine,
  isolateGit,
  log,
} from "./restore-test-helpers.ts";

const fetchTemplate = vi.hoisted(() => vi.fn());
vi.mock("../download/_utils/fetch-template.ts", async () => {
  const original = await vi.importActual<{
    fetchTemplate: typeof realFetchTemplate;
  }>("../download/_utils/fetch-template.ts");
  fetchTemplate.mockImplementation(original.fetchTemplate);
  return { fetchTemplate };
});

const copyFixture = usePruneFixture();
beforeEach(isolateGit);
afterEach(cleanTempDirs);

const added = (dir: string, channels: ChannelId[], markStale = () => {}) =>
  restorePickedChannels({
    dir,
    channels,
    template: fixture,
    machine: installMachine(),
    gh: "gh",
    log,
    markStale,
  });

describe("restorePickedChannels", () => {
  it("restores in channel order, never records a local template, and flags a change only once", async () => {
    const { dir, remote } = await botWithRemote(copyFixture);
    await saveAnswers(dir, publicAnswersFixture);
    const stale = vi.fn();

    await added(dir, ["slack", "telegram"], stale);
    expect(stale).toHaveBeenCalledTimes(2);
    stale.mockClear();
    await added(dir, ["slack", "telegram"], stale);
    expect(stale).not.toHaveBeenCalled();

    expect(
      git(remote, "log", "--format=%s", "main").trim().split("\n"),
    ).toEqual([
      "Add the Slack channel",
      "Add the Telegram channel",
      "Initial commit from create-botstack",
    ]);
    expect(
      readFileSync(join(dir, ".botstack", "setup.json"), "utf8"),
    ).not.toContain("templateRef");
  });

  it("flags a change when it only pushes a commit an earlier push left behind", async () => {
    const { dir, remote } = await botWithRemote(copyFixture);
    await saveAnswers(dir, publicAnswersFixture);
    await added(dir, ["telegram"]);
    git(remote, "update-ref", "refs/heads/main", "HEAD~1");
    git(dir, "fetch", "origin");
    const stale = vi.fn();

    await added(dir, ["telegram"], stale);

    expect(stale).toHaveBeenCalledTimes(1);
    expect(git(remote, "log", "-1", "--format=%s", "main").trim()).toBe(
      "Add the Telegram channel",
    );
  });

  it("keeps the first channel's push flagged when the second one fails", async () => {
    const { dir, remote } = await botWithRemote(copyFixture);
    await saveAnswers(dir, publicAnswersFixture);
    const stale = vi.fn();
    const installs = { count: 0 };
    const machine = scriptedMachine({
      platform: "darwin",
      answer: () => {
        installs.count += 1;
        return result(installs.count === 1 ? 0 : 1);
      },
    });

    const error = await restorePickedChannels({
      dir,
      channels: ["slack", "telegram"],
      template: fixture,
      machine,
      gh: "gh",
      log,
      markStale: stale,
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(SetupError);
    expect(stale).toHaveBeenCalledTimes(1);
    expect(git(remote, "log", "-1", "--format=%s", "main").trim()).toBe(
      "Add the Telegram channel",
    );
    expect(
      git(
        dir,
        "status",
        "--porcelain",
        "--",
        "src",
        "package.json",
        "pnpm-lock.yaml",
      ).trim(),
    ).toBe("");
  });

  it("does no download and no git write for picked channels already in place", async () => {
    const { dir } = await botWithRemote(copyFixture);
    await saveAnswers(dir, publicAnswersFixture);
    await added(dir, ["telegram"]);
    const head = git(dir, "rev-parse", "HEAD");
    const reflog = git(dir, "reflog");
    fetchTemplate.mockClear();
    const machine = installMachine();
    const stale = vi.fn();

    await restorePickedChannels({
      dir,
      channels: ["telegram"],
      template: "v9.9.9",
      machine,
      gh: "gh",
      log,
      markStale: stale,
    });

    expect(fetchTemplate).not.toHaveBeenCalled();
    expect(machine.calls).toEqual([]);
    expect(stale).not.toHaveBeenCalled();
    expect(git(dir, "rev-parse", "HEAD")).toBe(head);
    expect(git(dir, "reflog")).toBe(reflog);
  });
});
