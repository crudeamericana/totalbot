import "server-only";
import { send } from "@vercel/queue";
import type { RoutineFiredMessage } from "~/server/routines/routine-fired.schema";

const routineRunsTopic = "routine-runs";

export const sendRoutineFired = async (
  message: RoutineFiredMessage,
): Promise<void> => {
  await send(routineRunsTopic, message, {
    idempotencyKey: `${message.routineId}:${message.dueAt}`,
  });
};
