import type { ChannelContext } from "../../channel-setup.ts";
import { ensureApiKey } from "./ensure-api-key.ts";
import { ensureProject } from "./ensure-project.ts";
import { ensureWebhook } from "./ensure-webhook.ts";
import { photonToken } from "./photon-token.ts";

/** What iMessage and Telegram share: sign-in, the project, the app's API key and the webhook. `changed` is false when all of it was already done. */
export async function provisionPhotonProject(ctx: ChannelContext): Promise<{
  projectId: string;
  env: Record<string, string>;
  changed: boolean;
}> {
  await photonToken(ctx)();
  const project = await ensureProject(ctx);
  const key = await ensureApiKey(ctx, project.id);
  const webhook = await ensureWebhook(ctx, project.id);
  // A secret Vercel holds as sensitive is left out: Vercel keeps it, and the env step never overwrites it.
  const env = Object.fromEntries(
    Object.entries({
      PHOTON_PROJECT_ID: project.id,
      PHOTON_API_KEY: key.value,
      PHOTON_WEBHOOK_SECRET: webhook.secret,
    }).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
  const changed =
    project.created ||
    key.created ||
    webhook.created ||
    Object.entries(env).some(
      ([name, value]) => ctx.existingEnv[name] !== value,
    );
  return { projectId: project.id, env, changed };
}
