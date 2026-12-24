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

// The provider's live plan catalog, not a guessed plan id. Unknown fields
// cannot establish a free plan. Some partners omit optional amount fields.
export const billingPlansSchema = z.object({
  plans: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string(),
      cost: z.string(),
      paymentMethodRequired: z.boolean().optional(),
      disabled: z.boolean().optional(),
      initialCharge: z.union([z.string(), z.number()]).nullish(),
      preauthorizationAmount: z.union([z.string(), z.number()]).nullish(),
      minimumAmount: z.union([z.string(), z.number()]).nullish(),
      maximumAmountAutoPurchasePerPeriod: z
        .union([z.string(), z.number()])
        .nullish(),
      quote: z
        .array(z.object({ amount: z.union([z.string(), z.number()]) }))
        .optional(),
      type: z.string().optional(),
      scope: z.string().optional(),
    }),
  ),
});
