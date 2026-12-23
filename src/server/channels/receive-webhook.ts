import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import { channelModules } from "~/modules/channels";
import type { InboundMessage } from "~/modules/channels/types";
import type { ComposioTriggerEvent } from "~/server/agent/run-source";
import { webhookDedupeKey } from "~/server/channels/_utils/webhook-dedupe-key";
import { log } from "~/server/clients/log";
import type { PhotonEvent } from "~/server/clients/photon/photon-event.schema";
import type { RedisStore } from "~/server/clients/redis";

const dedupeMilliseconds = 86_400_000;

export type ReceiveWebhookDeps = {
  db: PrismaClient;
  store: RedisStore;
  handle: (message: InboundMessage) => Promise<void>;
  after: (task: () => Promise<void>) => void;
};

/** A verified delivery: the first channel module of its source that parses it gets handled after the response, once per `webhookId`. */
export const receiveWebhook = async (
  input:
    | { source: "photon"; event: PhotonEvent; webhookId: string }
    | { source: "composio"; event: ComposioTriggerEvent; webhookId: string },
  deps: ReceiveWebhookDeps,
) => {
  const fields = {
    source: input.source,
    webhookId: input.webhookId,
    event:
      input.source === "photon" ? input.event.type : input.event.triggerSlug,
  };
  const modules = channelModules.filter(
    (module) => module.source === input.source,
  );
  // Parse before dedupe, so a parse that throws leaves the retry free to run.
  const parsed = await Promise.all(
    modules.map((module) => module.parse(input.event, { db: deps.db })),
  );
  const message = parsed.find((candidate) => candidate !== null);
  if (message === undefined) {
    log.info("Webhook event ignored: no channel handles it", fields);
    return;
  }
  const first = await deps.store.setIfAbsent(
    webhookDedupeKey(input.source, input.webhookId),
    "1",
    dedupeMilliseconds,
  );
  if (!first) {
    log.info("Webhook delivery ignored: already received", fields);
    return;
  }
  log.info("Webhook event accepted", { ...fields, channel: message.channel });
  deps.after(() => deps.handle(message));
};
