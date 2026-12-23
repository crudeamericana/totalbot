import { z } from "zod";

export const removeTriggerInput = z.object({ id: z.string() });
export const removeTriggerOutput = z.object({ id: z.string() });
