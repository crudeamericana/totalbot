import { SetupError } from "../errors.ts";
import type { SetupState } from "../state/setup-state.ts";
import { storeKinds } from "../steps/stores/_utils/store-kinds.ts";
import { readEnvAnswers } from "./_utils/read-env-answers.ts";
import { answerEnvNames, type Env } from "./_utils/raw-answers.ts";
import type { Answers } from "./answers-schema.ts";

/**
 * The saved answers of a setup in progress, with each existing store's URL taken from its env var again (URLs are never saved).
 * A Marketplace store that was never created switches to the URL in its env var, the way out of a store limit.
 */
export function restoreAnswers(input: {
  state: SetupState;
  env: Env;
}): Answers {
  const saved = input.state.answers;
  const fromEnv = readEnvAnswers(input.env);
  const store = <Kind extends "database" | "redis">(kind: Kind) => {
    const url = fromEnv[kind];
    const given = url !== undefined && url !== "marketplace";
    if (saved[kind].kind === "marketplace") {
      if (!given) return { kind: "marketplace" } as const;
      const name = `${saved.projectName}-${storeKinds[kind].nameSuffix}`;
      const created = input.state.resources.some(
        (r) =>
          r.kind === storeKinds[kind].resourceKind &&
          r.name === name &&
          r.status === "created",
      );
      if (created)
        throw new SetupError({
          step: "answers",
          userMessage: `Setup already created the store ${name}`,
          why: `${answerEnvNames[kind]} asks for another ${kind}, and switching would leave ${name} connected to nothing.`,
          fix: `Unset ${answerEnvNames[kind]} to keep using ${name}.`,
        });
      return { kind: "existing", url } as const;
    }
    if (!given)
      throw new SetupError({
        step: "answers",
        userMessage: `The ${kind} URL is needed to resume`,
        why: "Store URLs carry passwords, so they are never saved in .botstack/setup.json.",
        fix: `Set ${answerEnvNames[kind]} to the same URL as before.`,
      });
    return { kind: "existing", url } as const;
  };
  return {
    ...saved,
    database: store("database"),
    redis: store("redis"),
  };
}
