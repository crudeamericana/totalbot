import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "~/generated/prisma/client";
import { lockOwner } from "~/server/mail-approvals/service";
import type { z } from "zod";
import type { MailProvider } from "./provider";
import { identity, input, messageList } from "./contract";
import { seal, unseal } from "./vault";
const select = { email: true, connectedAt: true, lastReadAt: true } as const;
const settingsSelect = {
  ...select,
  sendVersion: true,
  allowedRecipients: true,
} as const;
const visible = (
  row: {
    email: string;
    connectedAt: Date;
    lastReadAt: Date | null;
    sendVersion: string | null;
    allowedRecipients: string[];
  } | null,
) =>
  row
    ? {
        email: row.email,
        connectedAt: row.connectedAt,
        lastReadAt: row.lastReadAt,
        sendingEnabled: !!row.sendVersion,
        allowedRecipients: row.allowedRecipients,
      }
    : null;
export async function mailAction(
  db: PrismaClient,
  provider: MailProvider,
  secret: string,
  ownerId: string,
  action: z.infer<typeof input>,
) {
  if (action.action === "status")
    return {
      connection: visible(
        await db.zipbotAgentMail.findUnique({
          where: { ownerId },
          select: settingsSelect,
        }),
      ),
    };
  if (action.action === "disconnect") {
    await db.$transaction(async (tx) => {
      await lockOwner(tx, ownerId);
      await tx.zipbotAgentMail.deleteMany({ where: { ownerId } });
      await tx.zipbotMailAction.updateMany({
        where: { ownerId, state: "waiting_approval" },
        data: { state: "cancelled", finishedAt: new Date() },
      });
      await tx.zipbotMailAction.updateMany({
        where: { ownerId, sendVersion: null },
        data: { result: Prisma.DbNull },
      });
      await tx.zipbotMailAction.updateMany({
        where: { ownerId, state: "running", sendVersion: null },
        data: { state: "cancelled", finishedAt: new Date() },
      });
    });
    return { connection: null };
  }
  if (action.action === "enableSend") {
    const before = await db.zipbotAgentMail.findUnique({
      where: { ownerId },
      select: { version: true, inboxId: true },
    });
    if (!before) throw Error("Connect first");
    const checked = identity.parse(
      await provider.verify(before.inboxId, action.key),
    );
    if (checked.inbox_id !== before.inboxId) throw Error("Inbox mismatch");
    return db.$transaction(async (tx) => {
      await lockOwner(tx, ownerId);
      const current = await tx.zipbotAgentMail.findUnique({
        where: { ownerId },
      });
      if (!current || current.version !== before.version)
        throw Error("Inbox changed");
      const updated = await tx.zipbotAgentMail.update({
        where: { ownerId },
        data: {
          sendVersion: randomUUID(),
          sendSealedKey: seal(
            secret,
            ownerId,
            current.inboxId + "#send",
            action.key,
          ),
          allowedRecipients: action.recipients,
        },
        select: settingsSelect,
      });
      await tx.zipbotMailAction.updateMany({
        where: {
          ownerId,
          state: "waiting_approval",
          sendVersion: { not: null },
        },
        data: { state: "cancelled", finishedAt: new Date() },
      });
      return { connection: visible(updated) };
    });
  }
  if (action.action === "disableSend") {
    return db.$transaction(async (tx) => {
      await lockOwner(tx, ownerId);
      const updated = await tx.zipbotAgentMail.update({
        where: { ownerId },
        data: { sendVersion: null, sendSealedKey: null, allowedRecipients: [] },
        select: settingsSelect,
      });
      await tx.zipbotMailAction.updateMany({
        where: {
          ownerId,
          state: "waiting_approval",
          sendVersion: { not: null },
        },
        data: { state: "cancelled", finishedAt: new Date() },
      });
      return { connection: visible(updated) };
    });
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
      select: settingsSelect,
    });
    return { connection: visible(saved) };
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
