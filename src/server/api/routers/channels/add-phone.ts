import { addPhoneInput, addPhoneOutput } from "./add-phone.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { connectPhone } from "~/server/channels/connect-phone";
import { requireChannelModule } from "~/server/channels/require-channel-module";

/** Gives the caller's phone a shared iMessage line; returns the number they text. */
export const addPhone = protectedProcedure
  .input(addPhoneInput)
  .output(addPhoneOutput)
  .mutation(async ({ ctx, input }) => {
    requireChannelModule("imessage");
    return connectPhone(ctx.db, {
      ownerId: ctx.session.user.id,
      phone: input.phone,
    });
  });
