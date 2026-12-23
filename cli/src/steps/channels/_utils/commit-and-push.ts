import { SetupError } from "../../../errors.ts";
import { runGit } from "../../github/_utils/run-git.ts";
import { requireDeployBranch } from "./require-deploy-branch.ts";

const identity = [
  "-c",
  "user.name=create-botstack",
  "-c",
  "user.email=create-botstack@users.noreply.github.com",
];
const behind = /non-fast-forward|fetch first/i;

/**
 * On main with no unpushed commits but setup's own, commits only `paths` (nothing else already staged), then pushes main when it is ahead of its upstream, with the GitHub CLI as git's credential helper.
 * No `paths`, or no change in them, skips the commit. A push the remote refuses because it moved is rebased onto it once and pushed again.
 */
export async function commitAndPush(input: {
  dir: string;
  message: string;
  paths: string[];
  /** The command that runs the GitHub CLI. */
  gh: string;
}): Promise<void> {
  const { dir, message, paths, gh } = input;
  await requireDeployBranch(dir);
  const fail = (what: string, output: string) =>
    new SetupError({
      step: "channels",
      userMessage: `Couldn't ${what}`,
      why: output.trim().slice(-1000) || "git reported an error.",
      fix: "Check that git works in a terminal and that `gh auth status` shows the `repo` scope, then fix what git reported above.",
      cause: new Error(output.slice(-2000)),
    });
  async function git(
    what: string,
    args: string[],
    env?: Record<string, string>,
  ) {
    const outcome = await runGit(args, { cwd: dir, env });
    if (outcome.code !== 0) throw fail(what, outcome.output);
    return outcome.output;
  }

  const configured = await Promise.all(
    ["user.name", "user.email"].map((key) =>
      runGit(["config", "--get", key], { cwd: dir }),
    ),
  );
  const asUser = configured.every(
    (outcome) => outcome.code === 0 && outcome.output.trim() !== "",
  );
  const who = asUser ? [] : identity;
  // git runs a helper starting with "!" through its shell, so the path is quoted and uses forward slashes on Windows too.
  const helper = `!"${gh.replaceAll("\\", "/")}" auth git-credential`;
  const remote = [
    "-c",
    "credential.helper=",
    "-c",
    `credential.helper=${helper}`,
  ];
  const noPrompt = { GIT_TERMINAL_PROMPT: "0" };

  if (paths.length > 0) {
    await git("stage the new files", ["add", "--", ...paths]);
    const staged = await runGit(
      ["diff", "--cached", "--quiet", "--", ...paths],
      {
        cwd: dir,
      },
    );
    if (staged.code !== 0)
      await git("save the change", [
        ...who,
        "commit",
        "--only",
        "-m",
        message,
        "--",
        ...paths,
      ]);
  }
  const ahead = await runGit(["rev-list", "--count", "@{u}..HEAD"], {
    cwd: dir,
  });
  if (ahead.code === 0 && ahead.output.trim() === "0") return;

  const push = () =>
    runGit([...remote, "push", "origin", "HEAD"], { cwd: dir, env: noPrompt });
  const first = await push();
  if (first.code === 0) return;
  if (!behind.test(first.output)) throw fail("push the change", first.output);

  const branch = (
    await git("find the current branch", ["rev-parse", "--abbrev-ref", "HEAD"])
  ).trim();
  const pulled = await runGit(
    [...who, ...remote, "pull", "--rebase", "origin", branch],
    { cwd: dir, env: noPrompt },
  );
  if (pulled.code !== 0) {
    await runGit(["rebase", "--abort"], { cwd: dir });
    throw fail(
      "combine the change with what is already on GitHub",
      pulled.output,
    );
  }
  const second = await push();
  if (second.code !== 0) throw fail("push the change", second.output);
}
