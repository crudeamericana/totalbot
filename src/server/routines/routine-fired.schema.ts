import { z } from "zod";

export const routineFiredMessage = z.object({
  routineId: z.string(),
  dueAt: z.iso.datetime(),
  claimedAt: z.iso.datetime(),
});

export type RoutineFiredMessage = z.infer<typeof routineFiredMessage>;
