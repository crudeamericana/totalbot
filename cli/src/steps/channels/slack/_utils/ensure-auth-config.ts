import { z } from "zod";
import { SetupError } from "../../../../errors.ts";
import { HttpStatusError } from "../../../../http/errors.ts";
import {
  loadSetupState,
  recordCreated,
  recordIntent,
} from "../../../../state/setup-state.ts";
import type { ChannelContext } from "../../channel-setup.ts";
import { callComposio } from "./composio-api.ts";

/** The scopes that worked live. Slack refuses `app_mentions:read`; triggers need the user's `team:read`. */
const botScopes =
  "channels:history channels:read groups:history im:history im:read im:write chat:write users:read team:read reactions:write";
const userScopes =
  "identify channels:history groups:history im:history mpim:history channels:read groups:read im:read mpim:read search:read.public team:read";

const listSchema = z.looseObject({
  items: z.array(z.looseObject({ id: z.string(), name: z.string() })),
});
const createdSchema = z.looseObject({
  auth_config: z.looseObject({ id: z.string() }),
});

/**
 * The Composio Slack auth config people connect through: the one on Vercel (or recorded) while Composio still finds it, else the one a crash left between create and record (found by name), else a new managed `slackbot` config.
 * Intent is recorded before the create and the id right after it. Recovery by name needs every listed config to carry a name (the reply is refused otherwise) and stops on two of ours rather than guess.
 */
export async function ensureAuthConfig(
  ctx: ChannelContext,
  apiKey: string,
): Promise<{ id: string; created: boolean }> {
  const name = `botstack-${ctx.projectName}`;
  const base = { apiKey, step: "channels" } as const;
  const record = (await loadSetupState(ctx.dir, "channels"))?.resources.find(
    (r) => r.kind === "composioAuthConfig" && r.name === name,
  );
  const known = ctx.existingEnv.COMPOSIO_SLACK_AUTH_CONFIG_ID ?? record?.id;

  if (known !== undefined) {
    const found = await callComposio({
      ...base,
      method: "GET",
      path: `/auth_configs/${encodeURIComponent(known)}`,
      schema: z.looseObject({ id: z.string() }),
      action: "find the Slack auth config",
    }).catch((error: Error) => {
      if (error instanceof HttpStatusError && error.status === 404)
        return undefined;
      throw error;
    });
    if (found !== undefined) return { id: known, created: false };
    ctx.log.info(
      "Your Composio Slack auth config was gone, so setup made a new one.",
    );
  } else if (record?.status === "intended") {
    const listed = await callComposio({
      ...base,
      method: "GET",
      path: "/auth_configs?toolkit_slug=slackbot&is_composio_managed=true",
      schema: listSchema,
      action: "list the Slack auth configs",
    });
    const left = listed.items.filter((config) => config.name === name);
    if (left.length > 1)
      throw new SetupError({
        step: "channels",
        userMessage: `Composio has ${left.length} Slack auth configs named ${name}`,
        why: "Setup stopped between making one and recording it, and can't tell which is this bot's.",
        fix: `Delete all but one of the auth configs named ${name} in the Composio dashboard.`,
        nextCommand: "resume",
      });
    const [leftover] = left;
    if (leftover !== undefined) {
      await recordCreated(
        ctx.dir,
        "channels",
        "composioAuthConfig",
        name,
        leftover.id,
      );
      return { id: leftover.id, created: true };
    }
  }

  await recordIntent(ctx.dir, "channels", "composioAuthConfig", name);
  const made = await callComposio({
    ...base,
    method: "POST",
    path: "/auth_configs",
    body: {
      toolkit: { slug: "slackbot" },
      auth_config: {
        type: "use_composio_managed_auth",
        name,
        credentials: {
          scopes: botScopes.split(" "),
          user_scopes: userScopes.split(" "),
        },
      },
    },
    schema: createdSchema,
    action: "create the Slack auth config",
  });
  await recordCreated(
    ctx.dir,
    "channels",
    "composioAuthConfig",
    name,
    made.auth_config.id,
  );
  return { id: made.auth_config.id, created: true };
}
