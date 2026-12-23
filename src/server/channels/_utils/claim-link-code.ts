import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import { uniqueViolation } from "~/server/bots/_utils/unique-violation";
import { log } from "~/server/clients/log";

const connected = "Connected. Message me any time.";
const expired =
  "That link has expired. Open Settings and tap Open in Telegram again.";
const linkedElsewhere =
  "This Telegram account is already connected to another account.";

/**
 * Telegram's `/start <code>`: links the sender to the code's owner and spends the code; returns the reply.
 * Spending the code and creating the link are one transaction, so two claims of one code link once.
 */
export const claimLinkCode = async (
  db: PrismaClient,
  input: { code: string; externalId: string; now: Date },
): Promise<string> => {
  const existing = await db.channelLink.findUnique({
    where: {
      channel_externalId: { channel: "telegram", externalId: input.externalId },
    },
    select: { ownerId: true },
  });
  const outcome = await db
    .$transaction(async (tx) => {
      const code = await tx.linkCode.findUnique({
        where: { code: input.code },
        select: { ownerId: true, channel: true, expiresAt: true },
      });
      if (
        code === null ||
        code.channel !== "telegram" ||
        code.expiresAt <= input.now
      )
        return expired;
      if (existing !== null && existing.ownerId !== code.ownerId)
        return linkedElsewhere;
      const spent = await tx.linkCode.deleteMany({
        where: { code: input.code },
      });
      // Another claim spent it between the read and the delete.
      if (spent.count === 0) return expired;
      if (existing === null)
        await tx.channelLink.create({
          data: {
            ownerId: code.ownerId,
            channel: "telegram",
            externalId: input.externalId,
            details: { channel: "telegram", displayName: null },
          },
        });
      return connected;
    })
    .catch((error: unknown) => {
      // The same account linked between the check above and the create.
      if (error instanceof Error && uniqueViolation(error) !== null)
        return linkedElsewhere;
      throw error;
    });
  log.info("Telegram link code", {
    outcome:
      outcome === connected
        ? "connected"
        : outcome === expired
          ? "expired or unknown"
          : "linked elsewhere",
  });
  return outcome;
};
