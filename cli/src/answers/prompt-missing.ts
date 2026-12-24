import type { z } from "zod";
import type { ChannelId } from "../prune/selection.ts";
import { channelLabel } from "../steps/channels/_utils/channel-label.ts";
import { modelIdSchema, projectNameSchema } from "./answers-schema.ts";
import type { RawAnswers } from "./_utils/raw-answers.ts";
import type { PromptFn } from "./prompt-fn.ts";

const otherModel = "other";

const needsCredit = "needs AI Gateway credit";
// Free Credit as shown on vercel.com/ai-gateway/models on 2026-12-16; Vercel can change it. A team without credit can call only the free ones.
const modelChoices = [
  { value: "openai/gpt-5-mini", label: "GPT-5 mini", hint: "free" },
  { value: "alibaba/qwen4-35b-a3b", label: "Qwen 4 35B A3B", hint: "free" },
  {
    value: "thinkingmachines/inkling-2-small",
    label: "Inkling 2 Small",
    hint: "free",
  },
  { value: "meta/muse-ember", label: "Muse Ember", hint: "free" },
  {
    value: "minimax/minimax-m3.1-flash",
    label: "MiniMax M3.1 Flash",
    hint: "free",
  },
  {
    value: "anthropic/claude-opus-5.5",
    label: "Claude Opus 5.5",
    hint: needsCredit,
  },
  {
    value: "anthropic/claude-sonnet-5.5",
    label: "Claude Sonnet 5.5",
    hint: needsCredit,
  },
  {
    value: "anthropic/claude-haiku-5.5",
    label: "Claude Haiku 5.5",
    hint: needsCredit,
  },
  { value: "openai/gpt-6.3-astra", label: "GPT Astra", hint: needsCredit },
  { value: "openai/gpt-6.2-sol", label: "GPT Sol", hint: needsCredit },
  { value: "openai/gpt-6-luna", label: "GPT Luna", hint: needsCredit },
  { value: "spacexai/grok-4.7", label: "Grok 4.7", hint: needsCredit },
  {
    value: otherModel,
    label: "Another AI Gateway model id",
    hint: "use this for a free-credit model",
  },
];

export type PromptedAnswers = Required<
  Pick<RawAnswers, "projectName" | "defaultModel" | "channels" | "memory">
>;

const checkWith = (schema: z.ZodType<string>) => (value: string) => {
  const result = schema.safeParse(value);
  return result.success ? undefined : result.error.issues[0]?.message;
};

/** Asks only for what `known` lacks, in order: name, model, channels, memory. `lockedChannels` stay on: they are named in the question and not offered, so they can't be unticked. */
export async function promptMissing(
  known: RawAnswers,
  prompt: PromptFn,
  options: { lockedChannels?: ChannelId[] } = {},
): Promise<PromptedAnswers> {
  const locked = options.lockedChannels ?? [];
  const projectName =
    known.projectName ??
    (await prompt.text({
      message: "Project name",
      placeholder: "my-bot",
      validate: checkWith(projectNameSchema),
    }));

  const modelChoice =
    known.defaultModel ??
    (await prompt.select({
      message:
        "Default model (Vercel's free AI Gateway credit covers only models marked Free Credit at https://vercel.com/ai-gateway/models)",
      options: modelChoices,
    }));
  const defaultModel =
    modelChoice === otherModel
      ? await prompt.text({
          message: "AI Gateway model id",
          placeholder: "provider/model",
          validate: checkWith(modelIdSchema),
        })
      : modelChoice;

  const channelChoices = [
    { value: "imessage", label: "iMessage (Photon)" },
    { value: "telegram", label: "Telegram (Photon)" },
    { value: "slack", label: "Slack (Composio)" },
  ] as const;
  const addable = channelChoices.filter(
    (choice) => !locked.includes(choice.value),
  );
  const alreadyOn = channelChoices
    .filter((choice) => locked.includes(choice.value))
    .map((choice) => channelLabel[choice.value]);
  const channels: PromptedAnswers["channels"] =
    known.channels ??
    (addable.length === 0
      ? []
      : await prompt.multiselect({
          message:
            alreadyOn.length === 0
              ? "Extra channels (web chat is always on)"
              : `Add channels (already on: ${alreadyOn.join(", ")})`,
          options: [...addable],
          initialValues: [],
        }));
  const withLocked = [
    ...locked,
    ...channels.filter((channel) => !locked.includes(channel)),
  ];

  const memory: PromptedAnswers["memory"] =
    known.memory ??
    (await prompt.select({
      message: "Memory preset",
      options: [
        { value: "openclaw", label: "OpenClaw" },
        { value: "hermes", label: "Hermes" },
      ],
    }));

  return {
    projectName,
    defaultModel,
    channels: known.channels ?? withLocked,
    memory,
  };
}
