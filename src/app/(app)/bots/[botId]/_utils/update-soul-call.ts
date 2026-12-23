import { z } from "zod";

/** An `update_soul` tool part whose call changed the bot: its soul, name or look. */
export const changingCall = z.object({
  output: z.object({ ok: z.literal(true) }),
});
