import { z } from "zod";

export const deploymentSchema = z.object({
  id: z.string(),
  readyState: z.string(),
  url: z.string().nullish(),
  createdAt: z.number().nullish(),
});
