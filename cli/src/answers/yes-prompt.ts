import { SetupError } from "../errors.ts";
import type { PromptFn } from "./prompt-fn.ts";

function refuse(message: string): Promise<never> {
  return Promise.reject(
    new SetupError({
      step: "answers",
      userMessage: "--yes can't ask questions",
      why: `The setup needed to ask: "${message}".`,
      fix: "Set the environment variable that holds this answer (COMPOSIO_API_KEY or a BOTSTACK_* answer).",
    }),
  );
}

/** The prompt used under `--yes`: every question is refused with a SetupError, so a secret is never asked for. */
export const yesPrompt: PromptFn = {
  text: (question) => refuse(question.message),
  password: (question) => refuse(question.message),
  select: (question) => refuse(question.message),
  multiselect: (question) => refuse(question.message),
};
