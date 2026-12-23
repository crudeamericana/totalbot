import * as clack from "@clack/prompts";
import { SetupError } from "../errors.ts";
import type { PromptFn } from "./prompt-fn.ts";

function cancelled(): SetupError {
  return new SetupError({
    step: "answers",
    userMessage: "Setup was cancelled",
    why: "You closed a prompt before answering it.",
    fix: "Answer every prompt, or pass the answers with --answers or BOTSTACK_* env vars.",
  });
}

export const clackPrompt: PromptFn = {
  async text(question) {
    const answer = await clack.text({
      message: question.message,
      placeholder: question.placeholder,
      validate: (value) => question.validate?.(value ?? ""),
    });
    if (clack.isCancel(answer)) throw cancelled();
    return answer;
  },
  async password(question) {
    const answer = await clack.password({
      message: question.message,
      validate: (value) => question.validate?.(value ?? ""),
    });
    if (clack.isCancel(answer)) throw cancelled();
    return answer;
  },
  async select(question) {
    const answer = await clack.select<string>({
      message: question.message,
      options: question.options,
    });
    if (clack.isCancel(answer)) throw cancelled();
    const option = question.options.find((o) => o.value === answer);
    if (option === undefined) throw cancelled();
    return option.value;
  },
  async multiselect(question) {
    const answer = await clack.multiselect<string>({
      message: question.message,
      options: question.options,
      initialValues: question.initialValues,
      required: false,
    });
    if (clack.isCancel(answer)) throw cancelled();
    return question.options
      .filter((o) => answer.includes(o.value) || o.disabled === true)
      .map((o) => o.value);
  },
};
