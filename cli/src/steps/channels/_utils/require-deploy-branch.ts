import { SetupError } from "../../../errors.ts";
import { runGit } from "../../github/_utils/run-git.ts";
import { channelLabel } from "./channel-label.ts";

const deployBranch = "main";
const channelsFolder = "src/modules/channels";
const sharedPaths = [
  `${channelsFolder}/index.ts`,
  "package.json",
  "pnpm-lock.yaml",
];

export async function requireDeployBranch(dir: string): Promise<void> {
  const branch = (
    await runGit(["rev-parse", "--abbrev-ref", "HEAD"], { cwd: dir })
  ).output.trim();
  if (branch !== deployBranch)
    throw new SetupError({
      step: "channels",
      userMessage: `The bot's folder is on ${branch === "HEAD" ? "no branch" : `the branch ${branch}`}, not ${deployBranch}`,
      why: `Vercel builds the bot from ${deployBranch}, so setup adds channel code there.`,
      fix: `Switch to ${deployBranch} (git switch ${deployBranch}), then run setup again.`,
      nextCommand: "resume",
    });

  const ahead = await runGit(["log", "--format=%H %s", "@{u}..HEAD"], {
    cwd: dir,
  });
  if (ahead.code !== 0) return;
  const commits = ahead.output
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const space = line.indexOf(" ");
      return { sha: line.slice(0, space), subject: line.slice(space + 1) };
    });
  const owned = await Promise.all(
    commits.map(async ({ sha, subject }) => {
      const channel = Object.entries(channelLabel).find(
        ([, label]) => subject === `Add the ${label} channel`,
      )?.[0];
      if (channel === undefined) return false;
      const files = await runGit(
        ["diff-tree", "--no-commit-id", "--name-only", "-r", sha],
        { cwd: dir },
      );
      return (
        files.code === 0 &&
        files.output
          .split("\n")
          .filter((path) => path.trim() !== "")
          .every(
            (path) =>
              sharedPaths.includes(path) ||
              path.startsWith(`${channelsFolder}/${channel}/`),
          )
      );
    }),
  );
  const foreign = commits.filter((_, at) => owned[at] !== true);
  if (foreign.length > 0)
    throw new SetupError({
      step: "channels",
      userMessage: "Your bot's folder has commits that aren't on GitHub yet",
      why: `Setup pushes ${deployBranch} to add a channel, which would publish them too: ${foreign
        .map(({ sha, subject }) => `${sha.slice(0, 7)} ${subject}`)
        .join("; ")}.`,
      fix: "Push or drop these commits first, then run setup again.",
      nextCommand: "resume",
    });
}
