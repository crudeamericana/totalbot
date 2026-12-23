import "server-only";
import { tool } from "ai";
import { z } from "zod";
import type { PrismaClient } from "~/generated/prisma/client";
import type { ChannelId } from "~/generated/prisma/enums";
import {
  ChannelAddressMissingError,
  ChannelSendFailedError,
} from "~/server/channels/errors";
import { requireChannelModule } from "~/server/channels/require-channel-module";
import { log } from "~/server/clients/log";

const deliverOutputInput = z.object({
  text: z.string().min(1).describe("The message to send to the person."),
});

type DeliverInput = {
  db: PrismaClient;
  bot: { id: string; ownerId: string; name: string; isMain: boolean };
  source: { outputChannels: ChannelId[] };
  onDeliveryFailure: (message: string) => void;
};

/**
 * Sends the run's result to each of its channels, one failing never stopping the rest. Every failure goes
 * to `onDeliveryFailure` (the Run is marked failed); the bot is told `ok: false` only when nothing was delivered.
 */
export const deliverOutputTool = ({
  db,
  bot,
  source,
  onDeliveryFailure,
}: DeliverInput) =>
  tool({
    description:
      "Send this run's result to the person on its output channels. Call it once with the final message.",
    inputSchema: deliverOutputInput,
    execute: async ({ text }) => {
      const prefixed = bot.isMain ? text : `${bot.name}: ${text}`;
      const sentTo: ChannelId[] = [];
      const failures: string[] = [];
      for (const channel of source.outputChannels) {
        try {
          const link = await db.channelLink.findFirst({
            where: { ownerId: bot.ownerId, channel },
          });
          if (link === null) throw new ChannelSendFailedError(channel);
          await requireChannelModule(channel).send({
            link,
            text: prefixed,
            botName: bot.name,
          });
          sentTo.push(channel);
        } catch (error) {
          // Only the missing-address sentence tells the person something different to do.
          const known =
            error instanceof ChannelAddressMissingError ||
            error instanceof ChannelSendFailedError
              ? error
              : new ChannelSendFailedError(channel);
          log.warn("A run could not deliver its output", {
            botId: bot.id,
            channel,
            errorName: error instanceof Error ? error.name : "NonErrorFailure",
          });
          failures.push(known.userMessage);
        }
      }
      failures.forEach(onDeliveryFailure);
      const allFailed = source.outputChannels.length > 0 && sentTo.length === 0;
      return allFailed
        ? { ok: false as const, message: failures.join(" ") }
        : { ok: true as const, sentTo };
    },
  });
