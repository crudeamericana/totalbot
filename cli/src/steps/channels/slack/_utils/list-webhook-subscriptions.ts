import { z } from "zod";
import type { SetupStep } from "../../../../errors.ts";
import type { RunLog } from "../../../../output/run-log.ts";
import { callComposio } from "./composio-api.ts";

const subscriptionSchema = z.looseObject({
  id: z.string(),
  webhook_url: z.string(),
  enabled_events: z.array(z.string()).optional(),
  secret: z.string().nullish(),
});
const listSchema = z.looseObject({ items: z.array(subscriptionSchema) });

export type WebhookSubscription = z.infer<typeof subscriptionSchema>;

/** The Composio project's webhook subscriptions (Composio allows one). Every read carries the signing secret, registered here before anything can log it. */
export async function listWebhookSubscriptions(input: {
  apiKey: string;
  step: SetupStep;
  log: Pick<RunLog, "registerSecret">;
}): Promise<WebhookSubscription[]> {
  const { items } = await callComposio({
    apiKey: input.apiKey,
    step: input.step,
    method: "GET",
    path: "/webhook_subscriptions",
    schema: listSchema,
    action: "list its webhook subscriptions",
  });
  for (const { secret } of items)
    if (typeof secret === "string" && secret !== "")
      input.log.registerSecret(secret);
  return items;
}
