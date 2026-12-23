import { z } from "zod";
import { triggerRow } from "./list.schema";

export const setTriggerEnabledInput = z.object({
  id: z.string(),
  enabled: z.boolean(),
});
export const setTriggerEnabledOutput = triggerRow;
