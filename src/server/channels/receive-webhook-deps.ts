import "server-only";
import { after } from "next/server";
import { env } from "~/env";
import { handleInbound } from "~/server/channels/handle-inbound";
import type { ReceiveWebhookDeps } from "~/server/channels/receive-webhook";
import { redis } from "~/server/clients/redis";
import { db } from "~/server/db";

export const defaultReceiveWebhookDeps = (): ReceiveWebhookDeps => ({
  db,
  store: redis,
  handle: (message) =>
    handleInbound(message, {
      db,
      store: redis,
      now: () => new Date(),
      appUrl: env.BETTER_AUTH_URL,
    }),
  after: (task) => after(task),
});
