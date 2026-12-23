import { z } from "zod";

export const moduleKinds = ["channels", "memory-presets"] as const;

export const moduleManifestSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  kind: z.enum(moduleKinds),
  packages: z.array(z.string()),
  env: z.array(
    z.object({
      name: z.string(),
      example: z.string(),
      description: z.string(),
    }),
  ),
});

/** @public Read by the CLI prune engine. */
export type ModuleManifest = z.infer<typeof moduleManifestSchema>;
