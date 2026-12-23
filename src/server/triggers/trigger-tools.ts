import "server-only";
import { tool } from "ai";
import { z } from "zod";
import type { PrismaClient } from "~/generated/prisma/client";
import type { ChannelId } from "~/generated/prisma/enums";
import type { AgentDeps } from "~/server/agent/agent-deps";
import type { BotTools } from "~/server/agent/build-tools";
import { composioClient } from "~/server/clients/composio";
import { log } from "~/server/clients/log";
import { composioCall } from "~/server/composio/composio-call";
import { ownedAccounts } from "~/server/composio/owned-accounts";
import { composioUserId } from "~/server/identity";
import { ChannelNotLinkedError } from "~/server/routines/errors";
import { summarizeConfig } from "~/server/triggers/_utils/summarize-config";
import { toolkitAppName } from "~/server/triggers/_utils/toolkit-app-name";
import { triggerHolder } from "~/server/triggers/_utils/trigger-holder";
import { triggerSummary } from "~/server/triggers/_utils/trigger-summary";
import {
  SlackTriggerReservedError,
  ToolkitNotConnectedError,
  TriggerConfigMissingError,
  TriggerConfigRejectedError,
  TriggerTakenError,
  TriggerTypeNotFoundError,
} from "~/server/triggers/errors";
import { removeTrigger } from "~/server/triggers/remove-trigger";
import {
  deleteTriggerInput,
  findTriggersInput,
  listTriggersInput,
  subscribeTriggerInput,
} from "~/server/triggers/trigger-tools.schema";

// The Slack channel's own trigger type: a bot subscribing would share its Composio trigger.
const slackChannelTriggerSlug = "SLACKBOT_CHANNEL_MESSAGE_RECEIVED";
const askAdvice =
  "Ask which of the person's linked channels the final message should go to before setting an output.";

const statusSchema = z.object({ status: z.number() });
const statusOf = (error: object) => {
  const parsed = statusSchema.safeParse(error);
  return parsed.success ? parsed.data.status : null;
};

type ToolInput = {
  db: PrismaClient;
  bot: { id: string; ownerId: string };
  enforceRateLimit: AgentDeps["enforceRateLimit"];
  now: () => Date;
};

/** The bot's trigger editor: people make triggers only by talking to the bot. */
export const triggerTools = ({
  db,
  bot,
  enforceRateLimit,
  now,
}: ToolInput): Pick<
  BotTools,
  "find_triggers" | "subscribe_trigger" | "list_triggers" | "delete_trigger"
> => {
  const requireLinked = async (channels: ChannelId[]) => {
    const links = await db.channelLink.findMany({
      where: { ownerId: bot.ownerId },
      select: { channel: true },
    });
    const linked = new Set(links.map((link) => link.channel));
    const missing = channels.find((channel) => !linked.has(channel));
    if (missing) throw new ChannelNotLinkedError(missing);
  };

  const requireConnected = async (toolkit: { slug: string; name?: string }) => {
    const accounts = await ownedAccounts(bot.ownerId);
    const connected = accounts.some(
      (account) =>
        account.toolkit.slug.toLowerCase() === toolkit.slug.toLowerCase() &&
        account.status === "ACTIVE",
    );
    if (!connected)
      throw new ToolkitNotConnectedError(toolkitAppName(toolkit), toolkit.slug);
  };

  const triggerType = (slug: string) =>
    composioCall("triggers.getType", async () => {
      try {
        return await composioClient().triggers.getType(slug);
      } catch (error) {
        if (error instanceof Error && statusOf(error) === 404)
          throw new TriggerTypeNotFoundError();
        throw error;
      }
    });

  const createInComposio = (
    name: string,
    slug: string,
    config: z.infer<typeof subscribeTriggerInput>["config"],
  ) =>
    composioCall("triggers.create", async () => {
      try {
        return await composioClient().triggers.create(
          composioUserId(bot.ownerId),
          slug,
          { triggerConfig: config },
        );
      } catch (error) {
        if (error instanceof Error && statusOf(error) === 400) {
          log.warn("Composio rejected a trigger config", {
            operation: "create",
          });
          throw new TriggerConfigRejectedError(name);
        }
        throw error;
      }
    });

  return {
    find_triggers: tool({
      description:
        "List the events an app can wake the bot on, with the config each needs. Call this before subscribe_trigger.",
      inputSchema: findTriggersInput,
      execute: async ({ toolkit }) => {
        const slug = toolkit.toLowerCase();
        await requireConnected({ slug });
        const types = await composioCall("triggers.listTypes", () =>
          composioClient().triggers.listTypes({ toolkits: [slug] }),
        );
        return {
          ok: true,
          triggers: types.items.map((type) => ({
            slug: type.slug,
            name: type.name,
            description: type.description,
            config: summarizeConfig(type.config),
          })),
        };
      },
    }),
    subscribe_trigger: tool({
      description: `Wake this bot each time an app event happens, then run the instructions like a routine. Call find_triggers first for the slug and config fields. ${askAdvice} Output is the final message to deliver, or null for none.`,
      inputSchema: subscribeTriggerInput,
      execute: async (input) => {
        if (input.slug === slackChannelTriggerSlug)
          throw new SlackTriggerReservedError();
        await requireLinked(input.output?.channels ?? []);
        const type = await triggerType(input.slug);
        if (
          type.toolkit.slug.toLowerCase() === "slackbot" ||
          input.slug.toUpperCase() === slackChannelTriggerSlug
        )
          throw new SlackTriggerReservedError();
        await requireConnected(type.toolkit);
        const missing = summarizeConfig(type.config)
          .filter((field) => field.required && !(field.name in input.config))
          .map((field) => field.name);
        if (missing.length > 0)
          throw new TriggerConfigMissingError(type.name, missing);
        await enforceRateLimit("trigger-create", bot.ownerId);
        const created = await createInComposio(
          type.name,
          input.slug,
          input.config,
        );
        const holder = await triggerHolder(db, created.triggerId);
        if (holder !== null) throw new TriggerTakenError(holder);
        const subscription = await db.triggerSubscription.create({
          data: {
            botId: bot.id,
            name: type.name,
            toolkitSlug: type.toolkit.slug,
            triggerSlug: input.slug,
            composioTriggerId: created.triggerId,
            instructions: input.instructions,
            outputFormat: input.output?.format ?? null,
            outputChannels: input.output?.channels ?? [],
          },
        });
        return { ok: true, trigger: triggerSummary(subscription) };
      },
    }),
    list_triggers: tool({
      description: "List this bot's triggers.",
      inputSchema: listTriggersInput,
      execute: async () => {
        const subscriptions = await db.triggerSubscription.findMany({
          where: { botId: bot.id },
          orderBy: { createdAt: "asc" },
        });
        return { ok: true, triggers: subscriptions.map(triggerSummary) };
      },
    }),
    delete_trigger: tool({
      description: "Delete a trigger and its run history.",
      inputSchema: deleteTriggerInput,
      execute: async ({ id }) => {
        await removeTrigger(db, {
          subscriptionId: id,
          botId: bot.id,
          ownerId: bot.ownerId,
          now: now(),
        });
        return { ok: true, id };
      },
    }),
  };
};
