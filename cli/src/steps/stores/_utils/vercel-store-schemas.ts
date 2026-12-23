import { z } from "zod";

export const installsSchema = z.array(
  z.object({
    id: z.string(),
    billingPlan: z
      .object({ id: z.string(), scope: z.string().optional() })
      .nullish(),
  }),
);

const productSchema = z.object({ id: z.string(), slug: z.string().optional() });

export const productsSchema = z
  .union([
    z.array(productSchema),
    z.object({ products: z.array(productSchema) }),
  ])
  .transform((value) => (Array.isArray(value) ? value : value.products));

export const storesSchema = z
  .object({
    stores: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        status: z.string().nullable(),
        usageQuotaExceeded: z.boolean().optional(),
        projectsMetadata: z
          .array(z.object({ projectId: z.string() }))
          .nullish(),
      }),
    ),
  })
  .transform((value) => value.stores);

export const createdStoreSchema = z.object({
  store: z.object({ id: z.string(), status: z.string().optional() }),
});

export const projectEnvSchema = z.object({
  envs: z.array(
    z.object({
      key: z.string(),
    }),
  ),
});
