import { z } from "zod";
import { SetupError } from "../../../../errors.ts";
import { loadSetupState } from "../../../../state/setup-state.ts";
import type { ChannelContext } from "../../channel-setup.ts";
import { callPhoton } from "./call-photon.ts";
import { listPhotonWebhooks } from "./list-photon-webhooks.ts";
import { photonToken } from "./photon-token.ts";
import { photonWebhookRecord } from "./photon-webhook-record.ts";
import { photonWebhookUrl } from "./photon-webhook-url.ts";

/** After deploy: points the recorded webhook at the confirmed production address. Its signing secret stays the same, so no redeploy is needed. */
export async function movePhotonWebhook(ctx: ChannelContext): Promise<void> {
  const projectId = ctx.existingEnv.PHOTON_PROJECT_ID;
  if (projectId === undefined)
    throw new SetupError({
      step: "webhooks",
      userMessage: "Setup lost track of your Photon project",
      why: "The Photon step ran without leaving the project id the webhook check needs, which is a bug in create-botstack.",
      fix: "Report it at https://github.com/crudeamericana/totalbot/issues.",
    });
  const url = photonWebhookUrl(ctx);
  const token = photonToken(ctx);
  const listed = await listPhotonWebhooks(token, projectId, "webhooks");
  const recordedId = (
    await loadSetupState(ctx.dir, "webhooks")
  )?.resources.find(
    (r) =>
      r.kind === "photonWebhook" &&
      r.name === photonWebhookRecord(ctx) &&
      r.status === "created",
  )?.id;
  const ours = listed.find((webhook) => webhook.id === recordedId);
  if (ours === undefined)
    throw new SetupError({
      step: "webhooks",
      userMessage: "Photon no longer has the bot's webhook",
      why: "It was removed after setup made it, so iMessage and Telegram messages can't reach the bot.",
      fix: "Run setup again to make it and redeploy.",
      nextCommand: "resume",
    });
  if (ours.url === url) {
    ctx.log.info("✓ Photon webhook: already done");
    return;
  }
  await callPhoton({
    token,
    method: "PATCH",
    path: `/v1/projects/${encodeURIComponent(projectId)}/webhooks/destinations/${encodeURIComponent(ours.id)}`,
    body: { url },
    schema: z.looseObject({}),
    step: "webhooks",
  });
  ctx.log.info(`Photon now sends messages to ${url}.`);
}
