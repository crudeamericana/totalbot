import { z } from "zod";

const accountStatus = z.enum(["active", "broken", "connecting"]);

const connectedAccount = z.object({
  id: z.string(),
  label: z.string(),
  alias: z.string().optional(),
  status: accountStatus,
});

const connectedApp = z.object({
  slug: z.string(),
  name: z.string(),
  logoUrl: z.string().url().optional(),
  custom: z.boolean(),
  noAuth: z.boolean(),
  accounts: z.array(connectedAccount),
});

export const listAccountsOutput = z.object({
  apps: z.array(connectedApp),
});

export type AccountStatus = z.infer<typeof accountStatus>;
export type ConnectedAccount = z.infer<typeof connectedAccount>;
export type ListAccountsOutput = z.infer<typeof listAccountsOutput>;
