import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { usePruneFixture } from "../../../prune/_utils/prune-fixture.ts";
import { cleanTempDirs } from "../../github/github-test-helpers.ts";
import { botWithRemote, git, isolateGit } from "../restore-test-helpers.ts";
import { commitAndPush } from "./commit-and-push.ts";

const copyFixture = usePruneFixture();
beforeEach(isolateGit);
afterEach(cleanTempDirs);

describe("commitAndPush", () => {
  it("commits and pushes only the paths it was given, not what was already staged", async () => {
    const { dir, remote } = await botWithRemote(copyFixture);
    writeFileSync(join(dir, "mine.txt"), "mine\n");
    git(dir, "add", "mine.txt");
    writeFileSync(join(dir, "ours.txt"), "ours\n");

    await commitAndPush({
      dir,
      message: "Ours",
      paths: ["ours.txt"],
      gh: "gh",
    });

    expect(
      git(remote, "show", "--name-only", "--format=%s", "main").trim(),
    ).toBe("Ours\n\nours.txt");
    expect(git(dir, "diff", "--cached", "--name-only").trim()).toBe("mine.txt");
  });

  it("makes no commit when the paths have no change", async () => {
    const { dir } = await botWithRemote(copyFixture);
    const head = git(dir, "rev-parse", "HEAD");

    await commitAndPush({
      dir,
      message: "Nothing",
      paths: ["package.json"],
      gh: "gh",
    });

    expect(git(dir, "rev-parse", "HEAD")).toBe(head);
  });
});
