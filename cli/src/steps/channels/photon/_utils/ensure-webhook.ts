import { z } from "zod";
import { SetupError } from "../../../../errors.ts";
import {
  loadSetupState,
  recordCreated,
  recordIntent,
} from "../../../../state/setup-state.ts";
import type { ChannelContext } from "../../channel-setup.ts";
import { callPhoton } from "./call-photon.ts";
import { listPhotonWebhooks } from "./list-photon-webhooks.ts";
import { photonErrorCode } from "./photon-error-code.ts";
import { photonToken } from "./photon-token.ts";
import { photonWebhookRecord } from "./photon-webhook-record.ts";
import { photonWebhookUrl } from "./photon-webhook-url.ts";

const createdSchema = z.looseObject({
  id: z.string(),
  signingSecret: z.string(),
});

/**
 * The webhook that sends `message.received` to the app. Kept when the recorded destination is still listed and Vercel has its secret (`secret` undefined if sensitive); an address change is left to `connect`.
 * Otherwise a new one is made. Its signing secret exists only in the create reply: if saving it fails, the new one is deleted. Only once it is saved are the recorded one and any at the bot's address (a crash's leftover) deleted.
 */
export async function ensureWebhook(
  ctx: ChannelContext,
  projectId: string,
): Promise<{ secret: string | undefined; created: boolean }> {
  const { dir } = ctx;
  const token = photonToken(ctx);
  const destinationsPath = `/v1/projects/${encodeURIComponent(projectId)}/webhooks/destinations`;
  const name = photonWebhookRecord(ctx);
  const url = photonWebhookUrl(ctx);
  const remove = (id: string) =>
    callPhoton({
      token,
      method: "DELETE",
      path: `${destinationsPath}/${encodeURIComponent(id)}`,
      schema: z.looseObject({}).optional(),
      step: "channels",
    }).catch((error: Error) => {
      if (photonErrorCode(error)?.endsWith("NOT_FOUND") !== true) throw error;
    });

  const listed = await listPhotonWebhooks(token, projectId, "channels");
  const record = (await loadSetupState(dir, "channels"))?.resources.find(
    (r) => r.kind === "photonWebhook" && r.name === name,
  );
  const recordedId = record?.status === "created" ? record.id : undefined;
  const stored = ctx.existingEnv.PHOTON_WEBHOOK_SECRET;
  const sensitive =
    stored === undefined && ctx.existingEnvNames.has("PHOTON_WEBHOOK_SECRET");
  if (
    (stored !== undefined || sensitive) &&
    listed.some((w) => w.id === recordedId)
  )
    return { secret: stored, created: false };
  if (sensitive)
    throw new SetupError({
      step: "channels",
      userMessage: "Setup can't replace the Photon webhook secret Vercel holds",
      why: "PHOTON_WEBHOOK_SECRET is a sensitive variable, which Vercel never lets anyone read or overwrite, and Photon no longer lists the webhook it belongs to. Setup changed nothing.",
      fix: "Delete PHOTON_WEBHOOK_SECRET in the Vercel project's settings.",
      nextCommand: "resume",
    });

  await recordIntent(dir, "channels", "photonWebhook", name);
  const made = await callPhoton({
    token,
    method: "POST",
    path: destinationsPath,
    body: {
      apiVersion: "2026-07-01",
      enabledEvents: ["message.received"],
      name: "botstack",
      status: "enabled",
      url,
    },
    schema: createdSchema,
    step: "channels",
  });
  ctx.log.registerSecret(made.signingSecret);
  await ctx
    .saveEnv({ PHOTON_WEBHOOK_SECRET: made.signingSecret })
    .catch(async (cause: Error) => {
      const deleted = await remove(made.id).then(
        () => true,
        () => false,
      );
      throw new SetupError({
        step: "channels",
        userMessage: "Couldn't save the Photon webhook secret to Vercel",
        why: `${cause instanceof SetupError ? `${cause.why} ` : ""}Photon shows a webhook's secret only once, so ${
          deleted
            ? "setup deleted the new webhook rather than lose it."
            : "setup had to delete the new webhook, and couldn't."
        }`,
        fix:
          cause instanceof SetupError
            ? cause.fix
            : deleted
              ? "Check your internet connection and that your Vercel account can edit this project's environment variables."
              : `Delete the webhook that points at ${url} in the Photon dashboard, and check that your Vercel account can edit this project's environment variables.`,
        nextCommand: "resume",
        cause,
      });
    });
  await recordCreated(dir, "channels", "photonWebhook", name, made.id);
  for (const webhook of listed)
    if (webhook.url === url || webhook.id === recordedId)
      await remove(webhook.id);
  return { secret: made.signingSecret, created: true };
}
