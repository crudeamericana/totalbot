import { z } from "zod";
import { routineRow } from "./list.schema";

export const setRoutineEnabledInput = z.object({
  id: z.string(),
  enabled: z.boolean(),
});
export const setRoutineEnabledOutput = routineRow;
