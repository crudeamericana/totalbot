import "server-only";
import { z } from "zod";

const configSchema = z.object({
  properties: z
    .record(
      z.string(),
      z.object({
        type: z.string().optional().catch(undefined),
        description: z.string().optional().catch(undefined),
      }),
    )
    .optional()
    .catch(undefined),
  required: z.array(z.string()).optional().catch(undefined),
});

/** A trigger type's config JSON schema as the fields the bot must fill in; a shape we don't recognise has none. */
export const summarizeConfig = (config: object) => {
  const parsed = configSchema.safeParse(config);
  if (!parsed.success) return [];
  const required = new Set(parsed.data.required);
  return Object.entries(parsed.data.properties ?? {}).map(
    ([name, property]) => ({
      name,
      type: property.type ?? "string",
      description: property.description ?? "",
      required: required.has(name),
    }),
  );
};
