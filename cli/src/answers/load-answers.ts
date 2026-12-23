import { SetupError } from "../errors.ts";
import type { Answers } from "./answers-schema.ts";
import type { ChannelId } from "../prune/selection.ts";
import type { CliArgs } from "./parse-args.ts";
import { readAnswersFile } from "./_utils/read-answers-file.ts";
import { readEnvAnswers } from "./_utils/read-env-answers.ts";
import type { Env } from "./_utils/raw-answers.ts";
import type { PromptFn } from "./prompt-fn.ts";
import { promptMissing, type PromptedAnswers } from "./prompt-missing.ts";

const defaultsUnderYes: Omit<PromptedAnswers, "projectName"> = {
  defaultModel: "anthropic/claude-opus-5.5",
  channels: [],
  memory: "openclaw",
};

/** On a continued bot: everything but the channels comes from `recorded`, and the recorded channels stay on. */
async function continueChannels(input: {
  args: CliArgs;
  known: { channels?: ChannelId[] };
  prompt: PromptFn;
  recorded: Answers;
}): Promise<Answers> {
  const { args, known, prompt, recorded } = input;
  const locked = recorded.selection.channels;
  const dropped = locked.find(
    (channel) =>
      known.channels !== undefined && !known.channels.includes(channel),
  );
  if (dropped !== undefined)
    throw new SetupError({
      step: "answers",
      userMessage: `${dropped} is already on and setup can't remove it`,
      why: "Setup only adds channels; removing one would leave its service and keys connected to nothing.",
      fix: `Add ${dropped} back to the channel list (BOTSTACK_CHANNELS or channels in the answers file).`,
    });
  const channels = args.yes
    ? (known.channels ?? locked)
    : (
        await promptMissing(
          {
            projectName: recorded.projectName,
            defaultModel: recorded.defaultModel,
            memory: recorded.selection.memoryPreset,
            channels: known.channels,
          },
          prompt,
          { lockedChannels: locked },
        )
      ).channels;
  return { ...recorded, selection: { ...recorded.selection, channels } };
}

/** Merges --answers, then env vars (which win), then prompts for the rest, or applies defaults under --yes. */
export async function loadAnswers(input: {
  args: CliArgs;
  env: Env;
  prompt: PromptFn;
  /** The answers of a bot being continued; only its channel list can change. */
  recorded?: Answers;
}): Promise<Answers> {
  const { args, env, prompt, recorded } = input;
  const fromFile =
    args.answersFile === undefined
      ? {}
      : await readAnswersFile(args.answersFile);
  const known = { ...fromFile, ...readEnvAnswers(env) };
  if (recorded !== undefined)
    return continueChannels({ args, known, prompt, recorded });

  if (args.yes && known.projectName === undefined) {
    throw new SetupError({
      step: "answers",
      userMessage: "No project name was given",
      why: "--yes skips the prompts, so every answer must come from the answers file or the environment.",
      fix: "Set BOTSTACK_PROJECT_NAME (or projectName in the --answers file).",
    });
  }
  const filled = args.yes
    ? { ...defaultsUnderYes, ...known, projectName: known.projectName ?? "" }
    : await promptMissing(known, prompt);

  const store = <Kind extends "database" | "redis">(kind: Kind) => {
    const value = known[kind];
    return value === undefined || value === "marketplace"
      ? ({ kind: "marketplace" } as const)
      : ({ kind: "existing", url: value } as const);
  };
  return {
    projectName: filled.projectName,
    defaultModel: filled.defaultModel,
    selection: {
      channels: filled.channels,
      memoryPreset: filled.memory,
    },
    ...(known.githubOwner === undefined
      ? {}
      : { githubOwner: known.githubOwner }),
    ...(known.githubRepo === undefined ? {} : { githubRepo: known.githubRepo }),
    database: store("database"),
    redis: store("redis"),
  };
}
