import { z } from "zod";
import { publicAnswersSchema } from "../answers/answers-schema.ts";
import { setupSteps } from "../errors.ts";

const resourceKinds = [
  "githubRepo",
  "vercelProject",
  "neonStore",
  "upstashStore",
  "photonProject",
  "photonWebhook",
  "photonApiKey",
  "telegramBot",
  "composioAuthConfig",
  "composioWebhook",
  "deployment",
] as const;

const resourceRecordSchema = z
  .object({
    kind: z.enum(resourceKinds),
    name: z.string(),
    id: z.string().optional(),
    /** Where a webhook points, so a re-run can tell this bot's from another's that shares the service project; for a deployment, the address it was built for. */
    url: z.string().optional(),
    status: z.enum(["intended", "created"]),
    createdAt: z.string(),
  })
  .strict();

export const setupStateSchema = z
  .object({
    version: z.literal(1),
    answers: publicAnswersSchema,
    accounts: z
      .object({ githubLogin: z.string(), vercelTeamId: z.string() })
      .strict()
      .optional(),
    templateRef: z.string().optional(),
    /** Channels whose webhook must be set again because setup made a new signing secret the service hasn't been given. Names only. */
    pendingWebhookSetup: z.array(z.enum(["telegram"])).optional(),
    redeployNeeded: z.boolean().optional(),
    completedSteps: z.array(z.enum(setupSteps)),
    resources: z.array(resourceRecordSchema),
  })
  .strict();

export type ResourceKind = (typeof resourceKinds)[number];
export type SetupState = z.infer<typeof setupStateSchema>;
