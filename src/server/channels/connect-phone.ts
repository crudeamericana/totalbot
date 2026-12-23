import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import { uniqueViolation } from "~/server/bots/_utils/unique-violation";
import { channelLinkDetails } from "~/server/channels/channel-link-details.schema";
import { ChannelTakenError } from "~/server/channels/errors";
import { createSharedLine } from "~/server/clients/photon/create-shared-line";
import { PhotonRequestError } from "~/server/clients/photon/errors";
import { findSharedLine } from "~/server/clients/photon/find-shared-line";
import { log } from "~/server/clients/log";
import { releaseSharedLine } from "~/server/clients/photon/release-shared-line";

/**
 * Gives the owner's phone a shared iMessage line and links it; returns the number the person texts.
 * The same owner adding the same number again gets the line they have, and so does a number whose line
 * Photon still holds after an earlier add failed to save.
 */
export const connectPhone = async (
  db: PrismaClient,
  input: { ownerId: string; phone: string },
): Promise<{ botNumber: string }> => {
  const where = {
    channel_externalId: {
      channel: "imessage" as const,
      externalId: input.phone,
    },
  };
  const existing = await db.channelLink.findUnique({ where });
  if (existing !== null && existing.ownerId !== input.ownerId) {
    throw new ChannelTakenError("imessage");
  }
  const existingDetails = channelLinkDetails.safeParse(existing?.details);
  if (existingDetails.success && existingDetails.data.channel === "imessage") {
    return { botNumber: existingDetails.data.botNumber };
  }

  // Photon emails an invite when given an email, so it gets the phone alone.
  const assigned = await createSharedLine({ phone: input.phone })
    .then((line) => ({ line, adopted: false }))
    .catch(async (error: Error) => {
      if (
        !(error instanceof PhotonRequestError) ||
        error.code !== "ASSIGNMENT_EXISTS"
      ) {
        throw error;
      }
      // No account here holds the number, so its line is an orphan (a failed save, or made by hand): adopt it.
      const orphan = await findSharedLine({ phone: input.phone });
      if (orphan === null) throw error;
      return { line: orphan, adopted: true };
    });
  const { line } = assigned;
  const details = { channel: "imessage" as const, ...line };
  try {
    await (existing === null
      ? db.channelLink.create({
          data: {
            ownerId: input.ownerId,
            channel: "imessage",
            externalId: input.phone,
            details,
          },
        })
      : db.channelLink.update({ where, data: { details } }));
  } catch (error) {
    // Frees the seat this call took. An adopted line may be the account's that just linked it, so it stays.
    if (!assigned.adopted) {
      await releaseSharedLine(line.assignmentId).catch(() =>
        log.warn("Shared line left assigned", {
          assignmentId: line.assignmentId,
        }),
      );
    }
    if (error instanceof Error && uniqueViolation(error) !== null) {
      throw new ChannelTakenError("imessage");
    }
    throw error;
  }
  return { botNumber: line.botNumber };
};
