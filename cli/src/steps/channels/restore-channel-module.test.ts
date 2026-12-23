import { cpSync } from "node:fs";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SetupError } from "../../errors.ts";
import { read, usePruneFixture } from "../../prune/_utils/prune-fixture.ts";
import { cleanTempDirs, tempDir } from "../github/github-test-helpers.ts";
import { restoreChannelModule } from "./restore-channel-module.ts";
import {
  botWithRemote,
  fixture,
  git,
  installMachine,
  isolateGit,
  log,
  otherIdentity,
} from "./restore-test-helpers.ts";

const copyFixture = usePruneFixture();

beforeEach(isolateGit);
afterEach(cleanTempDirs);

const restore = (
  dir: string,
  machine = installMachine(),
  channel: "telegram" | "slack" = "telegram",
) =>
  restoreChannelModule({
    dir,
    channel,
    templateRef: fixture,
    machine,
    gh: "gh",
    log,
  });

const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );

async function remoteMoves(remote: string, file: string, contents: string) {
  const other = tempDir("botstack-other-");
  git(other, "clone", `file://${remote}`, ".");
  writeFileSync(join(other, file), contents);
  git(other, "add", "-A");
  git(other, ...otherIdentity, "commit", "-m", "Other");
  git(other, "push", "origin", "main");
}

describe("restoreChannelModule", () => {
  it("restores a pruned channel as one commit", async () => {
    const { dir, remote } = await botWithRemote(copyFixture);
    const machine = installMachine();

    expect(await restore(dir, machine)).toBe("restored");

    expect(
      existsSync(join(dir, "src/modules/channels/telegram/channel.ts")),
    ).toBe(true);
    expect(read(dir, "src/modules/channels/index.ts")).toContain(
      "telegramChannel",
    );
    expect(read(dir, "package.json")).toContain(
      '"@chat-adapter/telegram": "4.48.0"',
    );
    expect(git(dir, "log", "-1", "--format=%s").trim()).toBe(
      "Add the Telegram channel",
    );
    expect(git(dir, "rev-list", "--count", "HEAD").trim()).toBe("2");
    expect(git(remote, "log", "-1", "--format=%s", "main").trim()).toBe(
      "Add the Telegram channel",
    );
    expect(
      machine.calls.map((call) => [call.command, ...call.args].join(" ")),
    ).toContain("pnpm install --no-frozen-lockfile");
  });

  it("does nothing when the folder matches", async () => {
    const { dir } = await botWithRemote(copyFixture);
    await restore(dir);
    const head = git(dir, "rev-parse", "HEAD");
    const machine = installMachine();

    expect(await restore(dir, machine)).toBe("already");

    expect(git(dir, "rev-parse", "HEAD")).toBe(head);
    expect(machine.calls).toEqual([]);
  });

  it("leaves an edited folder alone", async () => {
    const { dir } = await botWithRemote(copyFixture);
    await restore(dir);
    const file = join(dir, "src/modules/channels/telegram/channel.ts");
    writeFileSync(file, "// mine\n");
    const head = git(dir, "rev-parse", "HEAD");

    expect(await restore(dir)).toBe("edited");

    expect(readFileSync(file, "utf8")).toBe("// mine\n");
    expect(git(dir, "rev-parse", "HEAD")).toBe(head);
    expect(log.info).toHaveBeenCalledWith(
      "The telegram channel folder has your changes, so setup left it as it is.",
    );
  });

  it("rebases once when the remote moved", async () => {
    const { dir, remote } = await botWithRemote(copyFixture);
    await remoteMoves(remote, "README.md", "hello\n");

    expect(await restore(dir)).toBe("restored");

    expect(
      git(remote, "log", "--format=%s", "main").trim().split("\n"),
    ).toEqual([
      "Add the Telegram channel",
      "Other",
      "Initial commit from create-botstack",
    ]);
    expect(git(dir, "log", "--merges", "--format=%s").trim()).toBe("");
  });

  it("on a conflict, keeps the local commit, leaves no rebase running and shows git's message", async () => {
    const { dir, remote } = await botWithRemote(copyFixture);
    await remoteMoves(remote, "package.json", "{}\n");

    const error = await failure(restore(dir));

    expect(error).toBeInstanceOf(SetupError);
    expect(error instanceof SetupError && error.why).toContain("CONFLICT");
    expect(existsSync(join(dir, ".git", "rebase-merge"))).toBe(false);
    expect(existsSync(join(dir, ".git", "rebase-apply"))).toBe(false);
    expect(git(dir, "log", "-1", "--format=%s").trim()).toBe(
      "Add the Telegram channel",
    );
  });

  it("when pnpm install fails, says so, commits nothing and leaves the tree clean", async () => {
    const { dir } = await botWithRemote(copyFixture);
    const head = git(dir, "rev-parse", "HEAD");

    const error = await failure(restore(dir, installMachine(1)));

    expect(error).toBeInstanceOf(SetupError);
    expect(error instanceof SetupError && error.userMessage).toBe(
      "Couldn't install the Telegram channel's packages",
    );
    expect(error instanceof SetupError && error.why).toBe(
      "pnpm install failed.",
    );
    expect(error instanceof SetupError && error.fix).toContain("pnpm install");
    expect(git(dir, "rev-parse", "HEAD")).toBe(head);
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
    expect(existsSync(join(dir, "src/modules/channels/telegram"))).toBe(false);
  });

  it("removes its temp folder even when it fails", async () => {
    const { dir } = await botWithRemote(copyFixture);
    // A temp root of its own, so other tests' restore folders can't race the count.
    const root = tempDir("restore-root-");
    for (const name of ["TMPDIR", "TMP", "TEMP"]) vi.stubEnv(name, root);

    await failure(restore(dir, installMachine(1)));

    vi.unstubAllEnvs();
    expect(readdirSync(root)).toEqual([]);
  });

  it("finishes the list and packages of a folder an earlier run left behind", async () => {
    const { dir, remote } = await botWithRemote(copyFixture);
    cpSync(
      join(fixture, "src/modules/channels/slack"),
      join(dir, "src/modules/channels/slack"),
      { recursive: true },
    );

    expect(await restore(dir, installMachine(), "slack")).toBe("already");

    expect(read(dir, "src/modules/channels/index.ts")).toContain(
      "slackChannel",
    );
    expect(git(remote, "ls-tree", "-r", "--name-only", "main")).toContain(
      "src/modules/channels/slack/channel.ts",
    );
    expect(git(remote, "log", "-1", "--format=%s", "main").trim()).toBe(
      "Add the Slack channel",
    );
  });

  it("stops before writing when the files it changes have unsaved edits", async () => {
    const { dir } = await botWithRemote(copyFixture);
    writeFileSync(join(dir, "package.json"), `${read(dir, "package.json")}\n`);

    const error = await failure(restore(dir));

    expect(error).toBeInstanceOf(SetupError);
    expect(error instanceof SetupError && error.userMessage).toBe(
      "You have unsaved changes in package.json.",
    );
    expect(error instanceof SetupError && error.nextCommand).toBe("resume");
    expect(existsSync(join(dir, "src/modules/channels/telegram"))).toBe(false);
  });

  it("pushes a commit an earlier push left behind", async () => {
    const { dir, remote } = await botWithRemote(copyFixture);
    await restore(dir);
    git(remote, "update-ref", "refs/heads/main", "HEAD~1");
    git(dir, "fetch", "origin");

    expect(await restore(dir)).toBe("already");

    expect(git(remote, "log", "-1", "--format=%s", "main").trim()).toBe(
      "Add the Telegram channel",
    );
  });

  it("leaves a hand-edited channel list alone and says what to add", async () => {
    const { dir, remote } = await botWithRemote(copyFixture);
    const registry = join(dir, "src/modules/channels/index.ts");
    writeFileSync(
      registry,
      `${read(dir, "src/modules/channels/index.ts")}// mine\n`,
    );
    git(dir, "commit", "-am", "My list");
    git(dir, "push");

    const error = await failure(restore(dir));

    expect(error).toBeInstanceOf(SetupError);
    expect(error instanceof SetupError && error.fix).toContain(
      'import { telegramChannel } from "~/modules/channels/telegram/channel";',
    );
    expect(readFileSync(registry, "utf8")).toContain("// mine");
    expect(readFileSync(registry, "utf8")).not.toContain("telegramChannel");
    expect(git(remote, "log", "-1", "--format=%s", "main").trim()).toBe(
      "Add the Telegram channel",
    );
  });

  it("finishes a run that died after writing some files", async () => {
    const { dir, remote } = await botWithRemote(copyFixture);
    await restore(dir);
    const listed = read(dir, "src/modules/channels/index.ts");
    git(dir, "reset", "--hard", "HEAD~1");
    git(dir, "push", "--force", "origin", "main");
    cpSync(
      join(fixture, "src/modules/channels/telegram"),
      join(dir, "src/modules/channels/telegram"),
      { recursive: true },
    );
    writeFileSync(join(dir, "src/modules/channels/index.ts"), listed);
    writeFileSync(join(dir, "pnpm-lock.yaml"), "lock\n");

    expect(await restore(dir)).toBe("already");

    const files = git(remote, "show", "--name-only", "--format=%s", "main");
    expect(files).toContain("Add the Telegram channel");
    for (const path of [
      "src/modules/channels/telegram/channel.ts",
      "src/modules/channels/index.ts",
      "package.json",
      "pnpm-lock.yaml",
    ])
      expect(files).toContain(path);
    expect(
      git(dir, "status", "--porcelain", "--", "src", "package.json").trim(),
    ).toBe("");
  });

  it("when pnpm fails on a leftover run, keeps what was already changed before it started", async () => {
    const { dir } = await botWithRemote(copyFixture);
    await restore(dir);
    git(dir, "reset", "--hard", "HEAD~1");
    git(dir, "push", "--force", "origin", "main");
    cpSync(
      join(fixture, "src/modules/channels/telegram"),
      join(dir, "src/modules/channels/telegram"),
      { recursive: true },
    );
    const mine = read(dir, "package.json").replace(
      '"private": true,',
      '"private": true,\n  "mine": 1,',
    );
    writeFileSync(join(dir, "package.json"), mine);

    const error = await failure(restore(dir, installMachine(1)));

    expect(error).toBeInstanceOf(SetupError);
    expect(read(dir, "package.json")).toContain('"mine": 1');
    expect(existsSync(join(dir, "src/modules/channels/telegram"))).toBe(true);
  });

  it("accepts a hand-edited list that already has the channel", async () => {
    const { dir } = await botWithRemote(copyFixture);
    const registry = join(dir, "src/modules/channels/index.ts");
    const edited = `${read(fixture, "src/modules/channels/index.template.ts")
      .replace(
        "/*@modules:imports*/",
        'import { telegramChannel } from "~/modules/channels/telegram/channel";',
      )
      .replace("/*@modules:list*/", "telegramChannel")}// mine\n`;
    writeFileSync(registry, edited);
    git(dir, "commit", "-am", "My list");
    git(dir, "push");

    expect(await restore(dir)).toBe("restored");

    expect(readFileSync(registry, "utf8")).toBe(edited);
  });

  it("keeps package.json's indentation and key order", async () => {
    const { dir } = await botWithRemote(copyFixture);
    const before = read(dir, "package.json");
    writeFileSync(join(dir, "package.json"), before.replaceAll("  ", "\t"));
    git(dir, "commit", "-am", "tabs");
    git(dir, "push");

    await restore(dir);

    const after = read(dir, "package.json");
    expect(after).toContain('\t\t"@chat-adapter/telegram": "4.48.0"');
    expect(after.indexOf('"chat"')).toBeGreaterThan(
      after.indexOf('"@chat-adapter/telegram"'),
    );
    expect(after.indexOf('"chat"')).toBeLessThan(after.indexOf('"next"'));
  });
});
