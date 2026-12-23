import { appendFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { SetupError } from "../../errors.ts";
import { runGit } from "./_utils/run-git.ts";

const commitMessage = "Initial commit from create-botstack";
const identity = [
  "-c",
  "user.name=create-botstack",
  "-c",
  "user.email=create-botstack@users.noreply.github.com",
];
/** Commits the template once and pushes `main` with the GitHub CLI as git's credential helper for that one push, so no token is in the URL, argv or any git config. Safe to repeat: an existing commit is kept and an up-to-date push does nothing. */
export async function pushTemplate(input: {
  dir: string;
  cloneUrl: string;
  /** The command that runs the GitHub CLI. */
  gh: string;
}): Promise<void> {
  const { dir, cloneUrl, gh } = input;
  const fail = (what: string, output: string) =>
    new SetupError({
      step: "github",
      userMessage: `Couldn't ${what}`,
      why: "git reported an error while preparing the repository.",
      fix: "Check that git works in a terminal and that `gh auth status` shows the `repo` scope. Run it with --verbose to see git's output.",
      cause: new Error(output.slice(-2000)),
    });
  async function git(
    what: string,
    args: string[],
    env?: Record<string, string>,
  ): Promise<string> {
    const result = await runGit(args, { cwd: dir, env });
    if (result.code !== 0) throw fail(what, result.output);
    return result.output;
  }

  await git("start a git repository", ["init"]);
  await git("name the main branch", [
    "symbolic-ref",
    "HEAD",
    "refs/heads/main",
  ]);
  const excludePath = join(dir, ".git", "info", "exclude");
  const excluded = await readFile(excludePath, "utf8").catch(() => "");
  if (!excluded.includes(".botstack/"))
    await appendFile(excludePath, "\n.botstack/\n");

  const hasCommit =
    (await runGit(["rev-parse", "--verify", "HEAD"], { cwd: dir })).code === 0;
  if (!hasCommit) {
    const configured = await Promise.all(
      ["user.name", "user.email"].map((key) =>
        runGit(["config", "--get", key], { cwd: dir }),
      ),
    );
    const asUser = configured.every(
      (result) => result.code === 0 && result.output.trim() !== "",
    );
    await git("stage the files", ["add", "-A"]);
    await git("make the first commit", [
      ...(asUser ? [] : identity),
      "commit",
      "-m",
      commitMessage,
    ]);
  }

  const hasOrigin =
    (await runGit(["remote", "get-url", "origin"], { cwd: dir })).code === 0;
  await git("point the repository at GitHub", [
    "remote",
    hasOrigin ? "set-url" : "add",
    "origin",
    cloneUrl,
  ]);

  // git runs a helper starting with "!" through its shell, so the path is quoted and uses forward slashes on Windows too.
  const helper = `!"${gh.replaceAll("\\", "/")}" auth git-credential`;
  await git(
    "push to GitHub",
    [
      "-c",
      "credential.helper=",
      "-c",
      `credential.helper=${helper}`,
      "push",
      "-u",
      "origin",
      "main",
    ],
    { GIT_TERMINAL_PROMPT: "0" },
  );
}
