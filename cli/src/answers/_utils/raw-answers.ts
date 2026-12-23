import { z } from "zod";
import { selectionSchema } from "../../prune/selection.ts";
import {
  databaseUrlSchema,
  githubOwnerSchema,
  githubRepoSchema,
  modelIdSchema,
  projectNameSchema,
  redisUrlSchema,
} from "../answers-schema.ts";

/** One answer per field, from one source (env or file); a store is "marketplace" or its URL. */
export const rawAnswersSchema = z
  .object({
    projectName: projectNameSchema,
    defaultModel: modelIdSchema,
    channels: selectionSchema.shape.channels,
    memory: selectionSchema.shape.memoryPreset,
    githubOwner: githubOwnerSchema,
    githubRepo: githubRepoSchema,
    database: z.union([z.literal("marketplace"), databaseUrlSchema]),
    redis: z.union([z.literal("marketplace"), redisUrlSchema]),
  })
  .partial()
  .strict();

export type RawAnswers = z.infer<typeof rawAnswersSchema>;

export const answerEnvNames = {
  projectName: "BOTSTACK_PROJECT_NAME",
  defaultModel: "BOTSTACK_DEFAULT_MODEL",
  channels: "BOTSTACK_CHANNELS",
  memory: "BOTSTACK_MEMORY",
  githubOwner: "BOTSTACK_GITHUB_OWNER",
  githubRepo: "BOTSTACK_GITHUB_REPO",
  database: "BOTSTACK_DATABASE_URL",
  redis: "BOTSTACK_REDIS_URL",
} as const satisfies Record<keyof RawAnswers, string>;

/** `process.env`, or any map of the same shape. */
export type Env = Readonly<Record<string, string | undefined>>;
