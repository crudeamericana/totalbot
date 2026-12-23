import "server-only";
import type { RunSource } from "~/server/agent/run-source";

/** `Run.source` and `Run.sourceId` for a turn. */
export const runFieldsOf = (botId: string, source: RunSource) => {
  const sourceIds: Record<RunSource["kind"], string | null> = {
    chat: null,
    routine: source.kind === "routine" ? source.routineId : null,
    trigger: source.kind === "trigger" ? source.subscriptionId : null,
  };
  return { botId, source: source.kind, sourceId: sourceIds[source.kind] };
};
