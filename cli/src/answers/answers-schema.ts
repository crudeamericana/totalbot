import { z } from "zod";
import { selectionSchema } from "../prune/selection.ts";

export const projectNameSchema = z
  .string()
  .regex(
    /^[a-z0-9]([a-z0-9-]{0,48}[a-z0-9])?$/,
    "use 1 to 50 lowercase letters, digits and hyphens, not starting or ending with a hyphen",
  );

export const modelIdSchema = z
  .string()
  .regex(
    /^[a-z0-9-]+\/[a-z0-9.-]+$/,
    "use an AI Gateway model id such as anthropic/claude-opus-5.5",
  );

export const githubOwnerSchema = z
  .string()
  .regex(
    /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/,
    "use a GitHub user or org name",
  );

export const githubRepoSchema = z
  .string()
  .regex(/^[A-Za-z0-9._-]{1,100}$/, "use a GitHub repository name")
  .refine(
    (name) => name !== "." && name !== "..",
    "use a name other than . or ..",
  );

export const databaseUrlSchema = z
  .string()
  .regex(/^postgres(ql)?:\/\/\S+$/, "use a postgres:// or postgresql:// URL");

export const redisUrlSchema = z
  .string()
  .regex(/^rediss?:\/\/\S+$/, "use a redis:// or rediss:// URL");

const storeSchema = <Url extends z.ZodType<string>>(url: Url) =>
  z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("marketplace") }).strict(),
    z.object({ kind: z.literal("existing"), url }).strict(),
  ]);

const answersSchema = z
  .object({
    projectName: projectNameSchema,
    defaultModel: modelIdSchema,
    selection: selectionSchema,
    githubOwner: githubOwnerSchema.optional(),
    githubRepo: githubRepoSchema.optional(),
    database: storeSchema(databaseUrlSchema),
    redis: storeSchema(redisUrlSchema),
  })
  .strict();

const publicStoreSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("marketplace") }).strict(),
  z.object({ kind: z.literal("existing") }).strict(),
]);

/** Answers with store URLs removed: URLs carry passwords, so only this shape is saved to setup.json. */
export const publicAnswersSchema = z
  .object({
    projectName: projectNameSchema,
    defaultModel: modelIdSchema,
    selection: selectionSchema,
    githubOwner: githubOwnerSchema.optional(),
    githubRepo: githubRepoSchema.optional(),
    database: publicStoreSchema,
    redis: publicStoreSchema,
  })
  .strict();

export type Answers = z.infer<typeof answersSchema>;
export type PublicAnswers = z.infer<typeof publicAnswersSchema>;
