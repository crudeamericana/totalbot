import type { Answers, PublicAnswers } from "./answers-schema.ts";

/** Drops the store URLs, which carry passwords, so the result is safe for setup.json. */
export function toPublicAnswers(answers: Answers): PublicAnswers {
  return {
    ...answers,
    database: { kind: answers.database.kind },
    redis: { kind: answers.redis.kind },
  };
}
