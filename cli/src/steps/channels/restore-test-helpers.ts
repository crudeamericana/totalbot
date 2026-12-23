import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { vi } from "vitest";
import { result, scriptedMachine } from "../../clis/cli-test-helpers.ts";
import { prune } from "../../prune/prune.ts";
import { minimal } from "../../prune/_utils/prune-fixture.ts";
import { tempDir } from "../github/github-test-helpers.ts";

export const fixture = join(
  import.meta.dirname,
  "..",
  "..",
  "prune",
  "__fixtures__",
  "template",
);

export const log = {
  path: "/tmp/run.log",
  write: () => undefined,
  registerSecret: () => undefined,
  secrets: [],
  info: vi.fn(),
};

export const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Fixture",
      GIT_AUTHOR_EMAIL: "fixture@example.com",
      GIT_COMMITTER_NAME: "Fixture",
      GIT_COMMITTER_EMAIL: "fixture@example.com",
    },
  });

export const otherIdentity = ["-c", "user.name=o", "-c", "user.email=o@o"];

export function installMachine(code = 0) {
  return scriptedMachine({
    platform: "darwin",
    answer: (call) =>
      call.command === "pnpm" ? result(code, "", "") : undefined,
  });
}

// Each test runs a dozen git commands, which crawl when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30_000 });

/** A git identity-free home, so setup's own commit identity is what the tests see. */
export function isolateGit() {
  const home = tempDir("botstack-home-");
  vi.stubEnv("HOME", home);
  vi.stubEnv("GIT_CONFIG_GLOBAL", join(home, "none"));
  vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1");
  log.info.mockClear();
}

/** A pruned bot (no channels) committed and pushed to a bare remote. */
export async function botWithRemote(
  copyFixture: (prefix?: string) => string,
): Promise<{ dir: string; remote: string }> {
  const dir = copyFixture("botstack-bot-");
  await prune(dir, minimal);
  const remote = tempDir("botstack-remote-");
  git(remote, "init", "--bare", "--initial-branch=main");
  git(dir, "init", "--initial-branch=main");
  git(dir, "add", "-A");
  git(dir, "commit", "-m", "Initial commit from create-botstack");
  git(dir, "remote", "add", "origin", `file://${remote}`);
  git(dir, "push", "-u", "origin", "main");
  return { dir, remote };
}
