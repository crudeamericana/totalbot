import { z } from "zod";
import { SetupError } from "../../../../errors.ts";
import {
  loadSetupState,
  recordCreated,
  recordIntent,
} from "../../../../state/setup-state.ts";
import type { ChannelContext } from "../../channel-setup.ts";
import { callPhoton } from "./call-photon.ts";
import { photonToken } from "./photon-token.ts";

/** Sent with no `expiresAt`, so the key never expires. What the app does with the key: send messages and typing (`project:write`), and add, list and release iMessage numbers and read the Telegram bot (`platforms:*`). */
const permissions = ["project:write", "platforms:read", "platforms:write"];

const listSchema = z.looseObject({
  apiKeys: z.array(
    z.looseObject({
      apiKeyId: z.string(),
      name: z.string().optional(),
      revokedAt: z.string().nullish(),
    }),
  ),
});
const createdSchema = z.looseObject({
  apiKeyId: z.string(),
  secret: z.string(),
});

/**
 * The app's Photon API key: the recorded one while Photon still lists it live and Vercel has it, else a new one. `value` is undefined when Vercel holds the live key as sensitive.
 * Photon shows a key only once, so it goes straight to Vercel; if that write fails the key is revoked. Only once it is saved does the record get its id and the old keys (the recorded one, any a crash left) get revoked.
 */
export async function ensureApiKey(
  ctx: ChannelContext,
  projectId: string,
): Promise<{ value: string | undefined; created: boolean }> {
  const { dir } = ctx;
  const token = photonToken(ctx);
  const keysPath = `/v1/projects/${encodeURIComponent(projectId)}/api-keys`;
  const name = `botstack-${ctx.projectName}`;
  const record = (await loadSetupState(dir, "channels"))?.resources.find(
    (r) => r.kind === "photonApiKey" && r.name === name,
  );
  const stored = ctx.existingEnv.PHOTON_API_KEY;
  const sensitive =
    stored === undefined && ctx.existingEnvNames.has("PHOTON_API_KEY");
  const revoke = (apiKeyId: string) =>
    callPhoton({
      token,
      method: "DELETE",
      path: `${keysPath}/${encodeURIComponent(apiKeyId)}`,
      schema: z.looseObject({}).optional(),
      step: "channels",
    });
  const listed = await callPhoton({
    token,
    method: "GET",
    path: keysPath,
    schema: listSchema,
    step: "channels",
  });
  const live = listed.apiKeys.filter((key) => (key.revokedAt ?? null) === null);
  const recordLive =
    record?.status === "created" &&
    live.some((key) => key.apiKeyId === record.id);
  if (recordLive && (stored !== undefined || sensitive))
    return { value: stored, created: false };
  if (sensitive)
    throw new SetupError({
      step: "channels",
      userMessage: "Setup can't replace the Photon API key Vercel holds",
      why: "PHOTON_API_KEY is a sensitive variable, which Vercel never lets anyone read or overwrite, and setup can't tell it is the live key. Setup changed nothing, so the bot keeps working with it.",
      fix: "Delete PHOTON_API_KEY in the Vercel project's settings.",
      nextCommand: "resume",
    });

  await recordIntent(dir, "channels", "photonApiKey", name);
  const made = await callPhoton({
    token,
    method: "POST",
    path: keysPath,
    body: { name, permissions },
    schema: createdSchema,
    step: "channels",
  });
  ctx.log.registerSecret(made.secret);
  await ctx
    .saveEnv({ PHOTON_API_KEY: made.secret })
    .catch(async (cause: Error) => {
      await revoke(made.apiKeyId).catch(() => undefined);
      throw new SetupError({
        step: "channels",
        userMessage: "Couldn't save the Photon API key to Vercel",
        why: `${cause instanceof SetupError ? `${cause.why} ` : ""}Photon shows a key only once, so setup revoked the new key rather than lose it.`,
        fix:
          cause instanceof SetupError
            ? cause.fix
            : "Check that your Vercel account can edit this project's environment variables.",
        nextCommand: "resume",
        cause,
      });
    });
  await recordCreated(dir, "channels", "photonApiKey", name, made.apiKeyId);
  for (const key of live)
    if (key.name === name || key.apiKeyId === record?.id)
      await revoke(key.apiKeyId);
  return { value: made.secret, created: true };
}
