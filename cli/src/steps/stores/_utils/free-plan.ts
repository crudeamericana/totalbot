import type { z } from "zod";
import type { billingPlansSchema } from "./vercel-store-schemas.ts";

type Plan = z.infer<typeof billingPlansSchema>["plans"][number];
const zero = (value: string | number | null | undefined): boolean =>
  value === undefined ||
  value === null ||
  /^(?:\$|USD\s*)?0(?:\.0+)?(?:\s*(?:USD|\/\s*(?:mo(?:nth)?|month)))?$/i.test(
    String(value).trim(),
  );

/** Accept a specifically free, available, no-card offering. If the provider
 * uses unfamiliar pricing text or has mixed offers, stop rather than guess.
 * This gate does not promise that a later owner-initiated upgrade is free.
 */
export function chooseFreePlan(
  plans: readonly Plan[],
  currentId?: string,
): Plan | undefined {
  const matches = plans.filter(
    (plan) =>
      /^free(?: plan)?$/i.test(plan.name.trim()) &&
      (/^free$/i.test(plan.cost.trim()) || zero(plan.cost)) &&
      plan.paymentMethodRequired === false &&
      plan.disabled !== true &&
      (plan.type === undefined ||
        plan.type === "subscription" ||
        plan.type === "free") &&
      zero(plan.initialCharge) &&
      zero(plan.preauthorizationAmount) &&
      zero(plan.minimumAmount) &&
      zero(plan.maximumAmountAutoPurchasePerPeriod) &&
      (plan.quote ?? []).every((item) => zero(item.amount)) &&
      (currentId === undefined || currentId === plan.id),
  );
  return matches.length === 1 ? matches[0] : undefined;
}
