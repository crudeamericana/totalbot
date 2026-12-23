import { z } from "zod";
import {
  loadSetupState,
  recordCreated,
  recordIntent,
} from "../../../../state/setup-state.ts";
import type { ChannelContext } from "../../channel-setup.ts";
import { callComposio } from "./composio-api.ts";
import { composioWebhookRecord } from "./composio-webhook-record.ts";
import { composioWebhookTakenError } from "./composio-webhook-taken-error.ts";
import { composioWebhookUrl } from "./composio-webhook-url.ts";
import { listWebhookSubscriptions } from "./list-webhook-subscriptions.ts";
import { takeComposioWebhook } from "./take-composio-webhook.ts";

const triggerEvents = ["composio.trigger.message"];
const withSecret = z.looseObject({ id: z.string(), secret: z.string() });
const updatedSchema = z.looseObject({
  id: z.string(),
  secret: z.string().nullish(),
});

/**
 * The Composio project's one webhook subscription, which sends trigger events to the bot. It is this bot's only while it points at the bot's address, or at the address recorded with it (an address change, which `connect` moves): bots sharing a Composio project record the same id.
 * Else a new one, else an error when another address holds it, unless BOTSTACK_COMPOSIO_TAKE_WEBHOOK=1 repoints it. Composio returns the secret on every read, so one Vercel lacks is read back; it is rotated only when the read leaves it out.
 */
export async function ensureWebhookSubscription(
  ctx: ChannelContext,
  apiKey: string,
): Promise<{ secret: string; changed: boolean }> {
  const { dir, log } = ctx;
  const base = { apiKey, step: "channels" } as const;
  const name = composioWebhookRecord(ctx);
  const url = composioWebhookUrl(ctx);
  const rotate = async (id: string) => {
    const rotated = await callComposio({
      ...base,
      method: "POST",
      path: `/webhook_subscriptions/${encodeURIComponent(id)}/rotate_secret`,
      schema: withSecret,
      action: "make a new webhook secret",
    });
    log.registerSecret(rotated.secret);
    return rotated.secret;
  };

  const listed = await listWebhookSubscriptions({ ...base, log });
  const record = (await loadSetupState(dir, "channels"))?.resources.find(
    (r) => r.kind === "composioWebhook" && r.name === name,
  );
  const recorded = record?.status === "created" ? record : undefined;
  const ours = listed.find(
    (s) =>
      s.webhook_url === url ||
      (s.id === recorded?.id && s.webhook_url === recorded.url),
  );
  const remember = (id: string, at: string) =>
    recordCreated(dir, "channels", "composioWebhook", name, id, at);

  if (ours !== undefined) {
    if (ours.id !== recorded?.id || ours.webhook_url !== recorded.url)
      await remember(ours.id, ours.webhook_url);
    const stored = ctx.existingEnv.COMPOSIO_WEBHOOK_SECRET;
    if (typeof ours.secret === "string" && ours.secret !== "")
      return { secret: ours.secret, changed: stored !== ours.secret };
    if (stored !== undefined) return { secret: stored, changed: false };
    return { secret: await rotate(ours.id), changed: true };
  }

  const other = listed[0];
  if (other !== undefined) {
    if (!takeComposioWebhook(ctx))
      throw composioWebhookTakenError(other.webhook_url, "channels");
    const taken = await callComposio({
      ...base,
      method: "PATCH",
      path: `/webhook_subscriptions/${encodeURIComponent(other.id)}`,
      body: { webhook_url: url, enabled_events: triggerEvents },
      schema: updatedSchema,
      action: "point its webhook subscription at this bot",
    });
    await remember(other.id, url);
    log.info(`This Composio project's webhooks now go to ${url}.`);
    const secret = taken.secret ?? other.secret;
    if (typeof secret === "string" && secret !== "") {
      log.registerSecret(secret);
      return { secret, changed: true };
    }
    return { secret: await rotate(other.id), changed: true };
  }

  await recordIntent(dir, "channels", "composioWebhook", name);
  const made = await callComposio({
    ...base,
    method: "POST",
    path: "/webhook_subscriptions",
    body: { webhook_url: url, enabled_events: triggerEvents, version: "V3" },
    schema: withSecret,
    action: "make the bot's webhook subscription",
  });
  log.registerSecret(made.secret);
  await remember(made.id, url);
  return { secret: made.secret, changed: true };
}
