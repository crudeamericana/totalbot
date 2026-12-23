import "server-only";
import type { Prisma, PrismaClient } from "~/generated/prisma/client";
import type { ChannelId } from "~/modules/channels/types";

/** Who a channel sender is, from `ChannelLink`; `unlinked` when they have not connected that channel. */
export const resolveOwner = async (
  db: PrismaClient,
  input: { channel: ChannelId; externalId: string },
): Promise<
  | { ownerId: string; linkId: string; details: Prisma.JsonValue }
  | { unlinked: true }
> => {
  const link = await db.channelLink.findUnique({
    where: {
      channel_externalId: {
        channel: input.channel,
        externalId: input.externalId,
      },
    },
    select: { id: true, ownerId: true, details: true },
  });
  return link === null
    ? { unlinked: true }
    : { ownerId: link.ownerId, linkId: link.id, details: link.details };
};
