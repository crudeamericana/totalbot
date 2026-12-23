import { z } from "zod";
import { RunStatus } from "~/generated/prisma/enums";

export const listRunsInput = z.object({ botId: z.string() });
const runRow = z.object({
  id: z.string(),
  sourceName: z.string(),
  status: z.enum(RunStatus),
  startedAt: z.date(),
  finishedAt: z.date().nullable(),
  error: z.string().nullable(),
});
export const listRunsOutput = z.array(runRow);
