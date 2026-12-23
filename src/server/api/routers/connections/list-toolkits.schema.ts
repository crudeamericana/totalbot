import { z } from "zod";

export const listToolkitsInput = z.object({
  search: z.string().trim().max(100).optional(),
  cursor: z.string().optional(),
});

const toolkitSummary = z.object({
  slug: z.string(),
  name: z.string(),
  logoUrl: z.string().url().optional(),
  category: z.string().optional(),
  noAuth: z.boolean(),
});

export const listToolkitsOutput = z.object({
  items: z.array(toolkitSummary),
  nextCursor: z.string().optional(),
});

export type ListToolkitsInput = z.infer<typeof listToolkitsInput>;
export type ListToolkitsOutput = z.infer<typeof listToolkitsOutput>;
