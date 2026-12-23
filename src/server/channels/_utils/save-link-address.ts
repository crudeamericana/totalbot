import "server-only";
import type { Prisma, PrismaClient } from "~/generated/prisma/client";
import type { InboundMessage } from "~/modules/channels/types";
import { channelLinkDetails } from "~/server/channels/channel-link-details.schema";

/** Keeps the link's Photon address current for `ChannelModule.send`; writes only when it changed. */
export const saveLinkAddress = async (
  db: PrismaClient,
  message: InboundMessage,
  link: { linkId: string; details: Prisma.JsonValue },
) => {
  const { address } = message;
  if (
    address === undefined ||
    (message.channel !== "telegram" && message.channel !== "imessage")
  ) {
    return;
  }
  // Only a link saved without details (an older Telegram link) starts fresh; details that don't parse are left alone.
  const parsed = channelLinkDetails.safeParse(link.details);
  const base =
    link.details === null && message.channel === "telegram"
      ? { channel: "telegram" as const, displayName: null }
      : parsed.success && parsed.data.channel === message.channel
        ? parsed.data
        : null;
  if (base === null) return;
  if (
    "address" in base &&
    base.address?.spaceId === address.spaceId &&
    base.address.senderId === address.senderId
  ) {
    return;
  }
  await db.channelLink.update({
    where: { id: link.linkId },
    data: { details: { ...base, address } },
  });
};
