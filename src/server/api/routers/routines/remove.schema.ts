import { z } from "zod";

export const removeRoutineInput = z.object({ id: z.string() });
export const removeRoutineOutput = z.object({ id: z.string() });
