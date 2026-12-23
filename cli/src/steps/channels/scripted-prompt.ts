import { expect } from "vitest";
import type { PromptFn } from "../../answers/prompt-fn.ts";

/** A test prompt that answers `password` and `select` from the lists in order and records every message asked. A password the question's `validate` refuses is recorded in `rejected` and the next one used. */
export function scriptedPrompt(input: {
  passwords?: string[];
  selects?: string[];
}) {
  const passwords = [...(input.passwords ?? [])];
  const selects = [...(input.selects ?? [])];
  const asked: string[] = [];
  const rejected: string[] = [];
  const refuse = () => Promise.reject(new Error("unexpected prompt"));
  const prompt: PromptFn = {
    text: refuse,
    multiselect: refuse,
    async password(question) {
      asked.push(question.message);
      for (;;) {
        const answer = passwords.shift();
        if (answer === undefined) return expect.unreachable("no passwords");
        const problem = question.validate?.(answer);
        if (problem === undefined) return answer;
        rejected.push(problem);
      }
    },
    async select(question) {
      asked.push(question.message);
      const wanted = selects.shift();
      const option = question.options.find((o) => o.value === wanted);
      if (option === undefined) return expect.unreachable("no select answer");
      return option.value;
    },
  };
  return { prompt, asked, rejected };
}
