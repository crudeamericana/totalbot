import type { PromptFn } from "../answers/prompt-fn.ts";

/** Asks whether to run a fix now; true when the person picked it. Callers never ask under `--yes`. */
export async function offerToRun(input: {
  prompt: PromptFn;
  question: string;
  runLabel: string;
  declineLabel: string;
}): Promise<boolean> {
  const choice = await input.prompt.select({
    message: input.question,
    options: [
      { value: "run", label: input.runLabel },
      { value: "decline", label: input.declineLabel },
    ],
  });
  return choice === "run";
}
