import { z } from "zod";

export const vercelTeamSchema = z.object({
  id: z.string(),
  slug: z.string(),
  billing: z.object({ plan: z.string().nullish() }).nullish(),
});

export type VercelTeam = z.infer<typeof vercelTeamSchema>;
