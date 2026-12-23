import { telegramLinkOutput } from "./telegram-link.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { ChannelNotSetUpError } from "~/server/channels/errors";
import { requireChannelModule } from "~/server/channels/require-channel-module";

/** A `t.me` link that connects the caller's Telegram when they open it, and its code; the code lasts 10 minutes. */
export const telegramLink = protectedProcedure
  .output(telegramLinkOutput)
  .mutation(async ({ ctx }) => {
    const { connect } = requireChannelModule("telegram");
    if (connect.kind !== "link") throw new ChannelNotSetUpError("telegram");
    const url = await connect.createLink({
      db: ctx.db,
      ownerId: ctx.session.user.id,
      now: new Date(),
    });
    return { url, code: new URL(url).searchParams.get("start") ?? "" };
  });
