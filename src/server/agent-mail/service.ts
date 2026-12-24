import "server-only";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "~/generated/prisma/client";
import type { z } from "zod";
import type { MailProvider } from "./provider";
import { identity, input, messageList } from "./contract";
import { seal, unseal } from "./vault";
const select = { email: true, connectedAt: true, lastReadAt: true } as const;
export async function mailAction(
  db: PrismaClient,
  provider: MailProvider,
  secret: string,
  ownerId: string,
  action: z.infer<typeof input>,
) {
  if (action.action === "status")
    return {
      connection: await db.zipbotAgentMail.findUnique({
        where: { ownerId },
        select,
      }),
    };
  if (action.action === "disconnect") {
    await db.zipbotAgentMail.deleteMany({ where: { ownerId } });
    return { connection: null };
  }
  if (action.action === "connect") {
    if (
      await db.zipbotAgentMail.findUnique({
        where: { ownerId },
        select: { ownerId: true },
      })
    )
      throw Error("Already connected");
    const verified = identity.parse(
      await provider.verify(action.inbox, action.key),
    );
    if (
      verified.inbox_id.toLowerCase() !== action.inbox.toLowerCase() &&
      verified.email.toLowerCase() !== action.inbox.toLowerCase()
    )
      throw Error("Inbox mismatch");
    const saved = await db.zipbotAgentMail.create({
      data: {
        ownerId,
        version: randomUUID(),
        inboxId: verified.inbox_id,
        email: verified.email,
        sealedKey: seal(secret, ownerId, verified.inbox_id, action.key),
      },
      select,
    });
    return { connection: saved };
  }
  const row = await db.zipbotAgentMail.findUnique({ where: { ownerId } });
  if (!row) throw Error("Connect inbox first");
  const now = new Date();
  const claimed = await db.zipbotAgentMail.updateMany({
    where: {
      ownerId,
      version: row.version,
      OR: [
        { lastReadAt: null },
        { lastReadAt: { lte: new Date(now.getTime() - 5000) } },
      ],
    },
    data: { lastReadAt: now },
  });
  if (!claimed.count) throw Error("Wait before refresh");
  const raw = messageList.parse(
    await provider.read(
      row.inboxId,
      unseal(secret, ownerId, row.inboxId, row.sealedKey),
    ),
  );
  if (
    raw.messages.some(
      (m) => m.inbox_id.toLowerCase() !== row.inboxId.toLowerCase(),
    )
  )
    throw Error("Inbox mismatch");
  if (
    !(await db.zipbotAgentMail.findFirst({
      where: { ownerId, version: row.version },
      select: { ownerId: true },
    }))
  )
    throw Error("Inbox disconnected");
  // Strip body, headers, previews, recipient lists, attachments, and provider data; no persistence.
  return {
    messages: raw.messages.map((m) => ({
      id: m.message_id,
      from: m.from,
      subject: m.subject ?? "(No subject)",
      timestamp: m.timestamp,
    })),
  };
}
