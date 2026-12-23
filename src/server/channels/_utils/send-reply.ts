import "server-only";
import { z } from "zod";
import type { InboundMessage } from "~/modules/channels/types";
import { errorCode } from "~/server/clients/_utils/error-code";
import { log } from "~/server/clients/log";

const tagged = z.object({ _tag: z.string() });

/** Sends one reply; a failure is logged with the channel and the error's tag only, since its message can quote the service. */
export const sendReply = async (message: InboundMessage, text: string) => {
  await message.reply
    .send(text)
    .then(() =>
      log.info("Channel reply sent", {
        channel: message.channel,
        characters: text.length,
      }),
    )
    .catch((error: unknown) => {
      const tag = tagged.safeParse(error);
      log.error("A channel reply could not be sent", {
        channel: message.channel,
        errorTag: tag.success
          ? tag.data._tag
          : errorCode(error instanceof Error ? error : undefined),
      });
    });
};
