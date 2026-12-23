import { z } from "zod";
import { SetupError } from "../../../../errors.ts";
import {
  loadSetupState,
  recordCreated,
} from "../../../../state/setup-state.ts";
import type { ChannelContext } from "../../channel-setup.ts";
import { callComposio } from "./composio-api.ts";
import { composioApiKey } from "./composio-api-key.ts";
import { composioWebhookRecord } from "./composio-webhook-record.ts";
import { composioWebhookTakenError } from "./composio-webhook-taken-error.ts";
import { composioWebhookUrl } from "./composio-webhook-url.ts";
import { listWebhookSubscriptions } from "./list-webhook-subscriptions.ts";
import { takeComposioWebhook } from "./take-composio-webhook.ts";

/**
 * After deploy: points the recorded subscription at the confirmed production address when it still points at the address recorded with it. Its secret stays the same, so no redeploy is needed.
 * One pointing anywhere else now serves another bot sharing the Composio project, so it is left alone unless BOTSTACK_COMPOSIO_TAKE_WEBHOOK=1.
 */
export async function moveComposioWebhook(ctx: ChannelContext): Promise<void> {
  const base = {
    apiKey: composioApiKey(ctx, "webhooks"),
    step: "webhooks",
  } as const;
  const name = composioWebhookRecord(ctx);
  const url = composioWebhookUrl(ctx);
  const listed = await listWebhookSubscriptions({ ...base, log: ctx.log });
  const recorded = (await loadSetupState(ctx.dir, "webhooks"))?.resources.find(
    (r) =>
      r.kind === "composioWebhook" && r.name === name && r.status === "created",
  );
  const ours = listed.find((subscription) => subscription.id === recorded?.id);
  if (ours === undefined)
    throw new SetupError({
      step: "webhooks",
      userMessage: "Composio no longer has the bot's webhook",
      why: "Its webhook subscription was removed after setup made it, so Slack messages can't reach the bot.",
      fix: "Run setup again to make it and redeploy.",
      nextCommand: "resume",
    });
  const remember = () =>
    recordCreated(ctx.dir, "webhooks", "composioWebhook", name, ours.id, url);
  if (ours.webhook_url === url) {
    if (recorded?.url !== url) await remember();
    ctx.log.info("✓ Composio webhook: already done");
    return;
  }
  const moving = ours.webhook_url === recorded?.url;
  if (!moving && !takeComposioWebhook(ctx))
    throw composioWebhookTakenError(ours.webhook_url, "webhooks");
  await callComposio({
    ...base,
    method: "PATCH",
    path: `/webhook_subscriptions/${encodeURIComponent(ours.id)}`,
    body: { webhook_url: url },
    schema: z.looseObject({ id: z.string() }),
    action: "move the bot's webhook subscription",
  });
  await remember();
  ctx.log.info(
    moving
      ? `Composio now sends Slack messages to ${url}.`
      : `This Composio project's webhooks now go to ${url}.`,
  );
}
