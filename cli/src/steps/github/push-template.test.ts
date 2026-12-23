import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SetupError } from "../../errors.ts";
import { cleanTempDirs, tempDir } from "./github-test-helpers.ts";
import { pushTemplate } from "./push-template.ts";

vi.mock("../../clis/machine.ts", async () => ({
  realMachine: (
    await import("../../clis/cli-test-helpers.ts")
  ).fetchBridgeMachine(),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  cleanTempDirs();
});

function git(cwd: string, ...args: string[]) {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}

describe("pushTemplate", () => {
  it("pushes main to the remote without the token touching .git/config or the remote URL", async () => {
    const home = tempDir("botstack-home-");
    vi.stubEnv("HOME", home);
    vi.stubEnv("GIT_CONFIG_GLOBAL", join(home, "none"));
    vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1");
    const remote = tempDir("botstack-remote-");
    git(remote, "init", "--bare", "--initial-branch=main");
    const dir = tempDir("botstack-app-");
    writeFileSync(join(dir, "package.json"), "{}");
    mkdirSync(join(dir, ".botstack"));
    writeFileSync(join(dir, ".botstack", "setup.json"), "{}");
    const cloneUrl = `file://${remote}`;

    await pushTemplate({ dir, cloneUrl, gh: "/opt/homebrew/bin/gh" });
    await pushTemplate({ dir, cloneUrl, gh: "/opt/homebrew/bin/gh" });

    expect(readFileSync(join(dir, ".git", "config"), "utf8")).not.toContain(
      "credential",
    );
    expect(git(dir, "remote", "get-url", "origin").trim()).toBe(cloneUrl);
    expect(git(remote, "log", "main", "--format=%s%n%an").trim()).toBe(
      "Initial commit from create-botstack\ncreate-botstack",
    );
    expect(git(remote, "ls-tree", "-r", "--name-only", "main").trim()).toBe(
      "package.json",
    );
    expect(git(remote, "rev-list", "--count", "main").trim()).toBe("1");
  });

  it("fails with a SetupError naming github when the push is refused", async () => {
    const dir = tempDir("botstack-app-");
    writeFileSync(join(dir, "package.json"), "{}");
    const error = await pushTemplate({
      dir,
      cloneUrl: `file://${join(dir, "missing-remote")}`,
      gh: "gh",
    }).catch((e: Error) => e);
    if (!(error instanceof SetupError)) throw error;
    expect(error.step).toBe("github");
  });
});

describe("pushTemplate identity", () => {
  it("uses the create-botstack identity when only user.name is configured", async () => {
    const home = tempDir("botstack-home-");
    const globalConfig = join(home, "gitconfig");
    writeFileSync(globalConfig, "[user]\n\tname = Someone\n");
    vi.stubEnv("HOME", home);
    vi.stubEnv("GIT_CONFIG_GLOBAL", globalConfig);
    vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1");
    const remote = tempDir("botstack-remote-");
    git(remote, "init", "--bare", "--initial-branch=main");
    const dir = tempDir("botstack-app-");
    writeFileSync(join(dir, "package.json"), "{}");
    await pushTemplate({ dir, cloneUrl: `file://${remote}`, gh: "gh" });
    expect(git(remote, "log", "main", "--format=%an <%ae>").trim()).toBe(
      "create-botstack <create-botstack@users.noreply.github.com>",
    );
  });
});
