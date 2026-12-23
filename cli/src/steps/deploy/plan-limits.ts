/** Warnings to show before the first deploy. Routines are part of the base template, not a module, so the Hobby line applies to every selection. */
export function planLimitWarnings(
  plan: "hobby" | "pro" | "enterprise",
): string[] {
  return plan === "hobby"
    ? ["Hobby routines run every 15 minutes at most, with 5,000 runs a month."]
    : [];
}
