import "server-only";
import { reserveWorkInLockedTransaction } from "~/server/usage/service";
import { createHash, randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "~/generated/prisma/client";
import type { MailDispatchProvider } from "~/server/agent-mail/provider";
import {
  messageDetail,
  messageList,
  sendReceipt,
} from "~/server/agent-mail/contract";
import { unseal } from "~/server/agent-mail/vault";
import { payload, proposal } from "./contract";
import type { z } from "zod";
export class MailDenied extends Error {
  constructor(message = "This mail request is not authorized.") {
    super(message);
  }
}
type Bot = { id: string; ownerId: string };
type Bound = {
  ownerId: string;
  botId: string;
  inboxVersion: string;
  sendVersion: string | null;
  email: string;
  payload: unknown;
};
const hash = (r: Bound) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        1,
        r.ownerId,
        r.botId,
        r.inboxVersion,
        r.sendVersion,
        r.email,
        payload.parse(r.payload),
      ]),
    )
    .digest("hex");
export async function lockOwner(tx: Prisma.TransactionClient, ownerId: string) {
  if (
    !(
      await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM "user" WHERE id=${ownerId} FOR UPDATE`
    ).length
  )
    throw new MailDenied();
}
const publicFields = {
  id: true,
  botId: true,
  email: true,
  payload: true,
  digest: true,
  state: true,
  createdAt: true,
  expiresAt: true,
  finishedAt: true,
  result: true,
} as const;
async function expire(
  tx: Prisma.TransactionClient,
  ownerId: string,
  now: Date,
) {
  await tx.zipbotMailAction.updateMany({
    where: { ownerId, state: "waiting_approval", expiresAt: { lte: now } },
    data: { state: "cancelled", finishedAt: now },
  });
  // A lost response cannot establish whether an external POST took effect.
  await tx.zipbotMailAction.updateMany({
    where: { ownerId, state: "running", deadline: { lte: now } },
    data: { state: "unconfirmed", finishedAt: now },
  });
  await tx.zipbotMailAction.updateMany({
    where: {
      ownerId,
      finishedAt: { lte: new Date(now.getTime() - 86400000) },
      state: "succeeded",
      sendVersion: null,
      result: { not: Prisma.DbNull },
    },
    data: { result: Prisma.DbNull },
  });
}
export async function proposeMail(
  db: PrismaClient,
  bot: Bot,
  runId: string,
  raw: unknown,
) {
  const input = proposal.parse(raw);
  return db.$transaction(async (tx) => {
    await lockOwner(tx, bot.ownerId);
    const now = new Date();
    await expire(tx, bot.ownerId, now);
    if (
      !(await tx.bot.findFirst({
        where: { id: bot.id, ownerId: bot.ownerId, isMain: true },
        select: { id: true },
      })) ||
      !(await tx.run.findFirst({
        where: { id: runId, botId: bot.id, status: "running", source: "chat" },
        select: { id: true },
      }))
    )
      throw new MailDenied();
    const inbox = await tx.zipbotAgentMail.findUnique({
      where: { ownerId: bot.ownerId },
    });
    if (!inbox)
      throw new MailDenied(
        "Connect your dedicated inbox in Account → Agent email first.",
      );
    let p: z.infer<typeof payload> =
      input.op === "detail"
        ? { op: "detail", messageId: input.messageId, from: "", subject: "" }
        : input;
    if (input.op === "detail") {
      const previous = await tx.zipbotMailAction.findMany({
        where: {
          ownerId: bot.ownerId,
          botId: bot.id,
          inboxVersion: inbox.version,
          state: "succeeded",
          finishedAt: { gt: new Date(now.getTime() - 86400000) },
        },
        select: { payload: true, result: true },
        orderBy: { finishedAt: "desc" },
        take: 30,
      });
      const listed = previous
        .flatMap((r) =>
          payload.safeParse(r.payload).data?.op === "list"
            ? (messageList.safeParse(r.result).data?.messages ?? [])
            : [],
        )
        .find((m) => m.message_id === input.messageId);
      if (!listed)
        throw new MailDenied(
          "First approve a recent-mail list, then choose one message.",
        );
      p = {
        op: "detail",
        messageId: input.messageId,
        from: listed.from,
        subject: listed.subject ?? "(No subject)",
      };
    }
    if (
      p.op === "send" &&
      (!inbox.sendVersion ||
        !inbox.sendSealedKey ||
        !inbox.allowedRecipients.includes(p.draft.to))
    )
      throw new MailDenied(
        "Enable sending in Agent email and add this exact recipient to your approved list first.",
      );
    const binding = {
      ownerId: bot.ownerId,
      botId: bot.id,
      inboxVersion: inbox.version,
      sendVersion: p.op === "send" ? inbox.sendVersion : null,
      email: inbox.email,
      payload: p,
    };
    const digest = hash(binding);
    const existing = await tx.zipbotMailAction.findUnique({
      where: { ownerId_runId_digest: { ownerId: bot.ownerId, runId, digest } },
      select: publicFields,
    });
    if (existing) return existing;
    if (p.op === "send") {
      const recent = await tx.zipbotMailAction.findMany({
        where: {
          ownerId: bot.ownerId,
          sendVersion: { not: null },
          state: {
            in: ["waiting_approval", "running", "succeeded", "unconfirmed"],
          },
          createdAt: { gte: new Date(now.getTime() - 86400000) },
        },
        select: publicFields,
        take: 30,
      });
      const duplicate = recent.find(
        (r) => JSON.stringify(payload.parse(r.payload)) === JSON.stringify(p),
      );
      if (duplicate) {
        if (duplicate.botId !== bot.id) throw new MailDenied();
        return duplicate;
      }
    }
    if (
      (await tx.zipbotMailAction.count({
        where: {
          ownerId: bot.ownerId,
          state: { in: ["waiting_approval", "running"] },
        },
      })) >= 10
    )
      throw new MailDenied();
    if (
      (await tx.zipbotMailAction.count({
        where: {
          ownerId: bot.ownerId,
          createdAt: { gte: new Date(now.getTime() - 86400000) },
        },
      })) >= 30
    )
      throw new MailDenied();
    return tx.zipbotMailAction.create({
      data: {
        ...binding,
        runId,
        id: randomUUID(),
        digest,
        state: "waiting_approval",
        expiresAt: new Date(now.getTime() + 15 * 60000),
      },
      select: publicFields,
    });
  });
}
export async function listMail(db: PrismaClient, ownerId: string) {
  return db.$transaction(async (tx) => {
    await lockOwner(tx, ownerId);
    await expire(tx, ownerId, new Date());
    const pending = await tx.zipbotMailAction.findMany({
      where: { ownerId, state: { in: ["waiting_approval", "running"] } },
      select: publicFields,
      orderBy: { createdAt: "desc" },
      take: 10,
    });
    const history = await tx.zipbotMailAction.findMany({
      where: { ownerId, state: { notIn: ["waiting_approval", "running"] } },
      select: publicFields,
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return [...pending, ...history];
  });
}
export async function getMail(db: PrismaClient, bot: Bot, id: string) {
  return db.$transaction(async (tx) => {
    await lockOwner(tx, bot.ownerId);
    await expire(tx, bot.ownerId, new Date());
    const inbox = await tx.zipbotAgentMail.findUnique({
      where: { ownerId: bot.ownerId },
      select: { version: true },
    });
    if (!inbox) return null;
    return tx.zipbotMailAction.findFirst({
      where: {
        id,
        ownerId: bot.ownerId,
        botId: bot.id,
        inboxVersion: inbox.version,
      },
      select: publicFields,
    });
  });
}
export async function decideMail(
  db: PrismaClient,
  provider: MailDispatchProvider,
  secret: string,
  ownerId: string,
  id: string,
  digest: string,
  approve: boolean,
) {
  const claimed = await db.$transaction(async (tx) => {
    await lockOwner(tx, ownerId);
    const now = new Date();
    await expire(tx, ownerId, now);
    const row = await tx.zipbotMailAction.findFirst({ where: { id, ownerId } });
    if (
      !row ||
      row.state !== "waiting_approval" ||
      row.expiresAt <= now ||
      row.digest !== digest ||
      hash(row) !== digest
    )
      throw new MailDenied();
    const p = payload.parse(row.payload);
    if (!approve) {
      await tx.zipbotMailAction.update({
        where: { id },
        data: { state: "cancelled", finishedAt: now },
      });
      return null;
    }
    const inbox = await tx.zipbotAgentMail.findUnique({ where: { ownerId } });
    if (
      !inbox ||
      inbox.version !== row.inboxVersion ||
      inbox.email !== row.email ||
      (p.op === "send" &&
        (!inbox.sendSealedKey ||
          inbox.sendVersion !== row.sendVersion ||
          !inbox.allowedRecipients.includes(p.draft.to)))
    )
      throw new MailDenied();
    if (
      p.op === "send" &&
      (await tx.zipbotMailAction.count({
        where: {
          ownerId,
          sendVersion: { not: null },
          approvedAt: { gte: new Date(now.getTime() - 86400000) },
        },
      })) >= 10
    )
      throw new MailDenied();
    await reserveWorkInLockedTransaction(tx,ownerId,now);
    await tx.zipbotMailAction.update({
      where: { id },
      data: {
        state: "running",
        approvedAt: now,
        deadline: new Date(now.getTime() + 60000),
      },
    });
    return { row, p, inbox };
  });
  if (!claimed) return { state: "cancelled" };
  const { row, p, inbox } = claimed;
  let dispatchStarted = false;
  try {
    const current = await db.zipbotAgentMail.findUnique({ where: { ownerId } });
    if (
      !current ||
      current.version !== row.inboxVersion ||
      (p.op === "send" &&
        (current.sendVersion !== row.sendVersion ||
          !current.allowedRecipients.includes(p.draft.to)))
    )
      throw new MailDenied();
    let result: Prisma.InputJsonValue;
    if (p.op === "send") {
      const key = unseal(
        secret,
        ownerId,
        inbox.inboxId + "#send",
        inbox.sendSealedKey!,
      );
      dispatchStarted = true;
      result = sendReceipt.parse(
        await provider.send(inbox.inboxId, key, p.draft, id),
      );
    } else {
      const key = unseal(secret, ownerId, inbox.inboxId, inbox.sealedKey);
      if (p.op === "list") {
        const data = messageList.parse(await provider.read(inbox.inboxId, key));
        if (data.messages.some((m) => m.inbox_id !== inbox.inboxId))
          throw new MailDenied();
        result = data;
      } else {
        const data = messageDetail.parse(
          await provider.detail(inbox.inboxId, key, p.messageId),
        );
        if (
          data.inbox_id !== inbox.inboxId ||
          data.message_id !== p.messageId ||
          data.from !== p.from ||
          (data.subject ?? "(No subject)") !== p.subject
        )
          throw new MailDenied();
        const text = data.extracted_text ?? data.text ?? "";
        result = {
          message_id: data.message_id,
          from: data.from,
          subject: data.subject ?? "(No subject)",
          timestamp: data.timestamp,
          text: text.slice(0, 12000),
          truncated: text.length > 12000,
        };
      }
    }
    const updated = await db.$transaction(async (tx) => {
      await lockOwner(tx, ownerId);
      const fresh = await tx.zipbotAgentMail.findUnique({
        where: { ownerId },
        select: { version: true },
      });
      if (p.op !== "send" && fresh?.version !== row.inboxVersion)
        return { count: 0 };
      return tx.zipbotMailAction.updateMany({
        where: { id, ownerId, state: "running", deadline: { gt: new Date() } },
        data: { state: "succeeded", finishedAt: new Date(), result },
      });
    });
    if (updated.count) return { state: "succeeded" };
  } catch {
    /* no provider error body and no retry */
  }
  const state = dispatchStarted ? "unconfirmed" : "failed";
  await db.zipbotMailAction.updateMany({
    where: { id, ownerId, state: "running" },
    data: { state, finishedAt: new Date() },
  });
  return { state };
}
