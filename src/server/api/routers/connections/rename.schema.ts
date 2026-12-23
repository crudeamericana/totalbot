import { z } from "zod";

// An empty alias clears the name.
export const renameInput = z.object({
  accountId: z.string().min(1),
  alias: z.string().trim().max(40),
});

export const renameOutput = z.object({ ok: z.literal(true) });

export type RenameInput = z.infer<typeof renameInput>;
