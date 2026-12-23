import { z } from "zod";

export const vercelProjectSchema = z.object({
  id: z.string(),
  name: z.string(),
  link: z
    .object({ org: z.string().nullish(), repo: z.string().nullish() })
    .nullish(),
});
