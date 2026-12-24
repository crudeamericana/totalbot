import "server-only";
import { reserveWorkInLockedTransaction } from "~/server/usage/service";
import { createHash, randomUUID } from "node:crypto";
import type { PrismaClient, Prisma } from "~/generated/prisma/client";
import {
  endpoint,
  fields,
  labelsResponse,
  request,
  calendarEndpoint,
  calendarParams,
  calendarResponse,
  calendarWindow,
  weekMs,
  kind,
  type ActionKind,
} from "./contract";
import type { Provider } from "./provider";
export class Denied extends Error {}
type Binding = {
  ownerId: string;
  botId: string;
  accountId: string;
  accountLabel: string;
  accountCreatedAt: string;
  kind: string;
  windowStart: string | null;
  windowEnd: string | null;
};
const sha = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
const digest = (x: Binding) => {
  if (
    x.kind === "gmail_list_labels" &&
    x.windowStart === null &&
    x.windowEnd === null
  )
    return sha([
      1,
      "gmail_list_labels",
      "GET",
      endpoint,
      fields,
      x.ownerId,
      x.botId,
      x.accountId,
      x.accountCreatedAt,
      x.accountLabel,
    ]);
  if (x.kind !== "calendar_list_events") throw new Denied();
  const window = calendarWindow.parse({
    windowStart: x.windowStart,
    windowEnd: x.windowEnd,
  });
  return sha([
    2,
    x.kind,
    "GET",
    calendarEndpoint,
    calendarParams(window),
    x.ownerId,
    x.botId,
    x.accountId,
    x.accountCreatedAt,
    x.accountLabel,
  ]);
};
const accountsFor = (
  provider: Provider,
  ownerId: string,
  action: ActionKind,
) =>
  action === "gmail_list_labels"
    ? provider.list(ownerId)
    : provider.list(ownerId, action);
const lock = async (tx: Prisma.TransactionClient, ownerId: string) => {
  const rows = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id FROM "user" WHERE id = ${ownerId} FOR UPDATE`;
  if (!rows.length) throw new Denied();
};
const expire = async (
  tx: Prisma.TransactionClient,
  ownerId: string,
  now: Date,
) => {
  await tx.zipbotAppAction.updateMany({
    where: { ownerId, state: "waiting_approval", expiresAt: { lte: now } },
    data: { state: "cancelled" },
  });
  await tx.zipbotAppAction.updateMany({
    where: { ownerId, state: "running", runningDeadline: { lte: now } },
    data: { state: "failed" },
  });
};
const publicSelect = {
  id: true,
  accountId: true,
  accountLabel: true,
  payloadHash: true,
  state: true,
  createdAt: true,
  expiresAt: true,
  approvedAt: true,
  result: true,
  kind: true,
  windowStart: true,
  windowEnd: true,
} as const;
export const propose = async (
  db: PrismaClient,
  provider: Provider,
  bot: { ownerId: string; id: string },
  runId: string,
  original: unknown,
  action: ActionKind = "gmail_list_labels",
) => {
  kind.parse(action);
  if (action === "calendar_list_events" && !provider.readCalendar)
    throw new Denied();
  const { accountId } = request.parse(original);
  const accounts = await accountsFor(provider, bot.ownerId, action);
  const chosen = accountId
    ? accounts.find((a) => a.id === accountId)
    : accounts.length === 1
      ? accounts[0]
      : undefined;
  if (!chosen)
    return {
      state: "choose_account",
      accounts: accounts.map((a) => ({ id: a.id, label: a.label })),
      message: accounts.length
        ? "Choose which connected account to use."
        : "Connect the requested app in Apps first.",
    };
  const start = new Date();
  const binding = {
    kind: action,
    windowStart: action === "calendar_list_events" ? start.toISOString() : null,
    windowEnd:
      action === "calendar_list_events"
        ? new Date(start.getTime() + weekMs).toISOString()
        : null,
    ownerId: bot.ownerId,
    botId: bot.id,
    accountId: chosen.id,
    accountLabel: chosen.label,
    accountCreatedAt: chosen.createdAt,
  };
  const hash = digest(binding);
  const idem =
    runId +
    ":" +
    (action === "gmail_list_labels"
      ? hash
      : sha([
          action,
          binding.ownerId,
          binding.botId,
          binding.accountId,
          binding.accountCreatedAt,
          binding.accountLabel,
        ]));
  return db.$transaction(async (tx) => {
    await lock(tx, bot.ownerId);
    if (
      !(await tx.bot.findFirst({
        where: { id: bot.id, ownerId: bot.ownerId },
        select: { id: true },
      }))
    )
      throw new Denied();
    const now = new Date();
    await expire(tx, bot.ownerId, now);
    const existing = await tx.zipbotAppAction.findUnique({
      where: { ownerId_idem: { ownerId: bot.ownerId, idem } },
      select: publicSelect,
    });
    if (existing) return existing;
    if (
      (await tx.zipbotAppAction.count({
        where: {
          ownerId: bot.ownerId,
          state: { in: ["waiting_approval", "running"] },
        },
      })) >= 20
    )
      throw new Denied();
    if (
      (await tx.zipbotAppAction.count({
        where: {
          ownerId: bot.ownerId,
          createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
        },
      })) >= 100
    )
      throw new Denied();
    return tx.zipbotAppAction.create({
      data: {
        ...binding,
        id: randomUUID(),
        idem,
        payloadHash: hash,
        state: "waiting_approval",
        expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
      },
      select: publicSelect,
    });
  });
};
export const list = async (db: PrismaClient, ownerId: string) =>
  db.$transaction(async (tx) => {
    await lock(tx, ownerId);
    await expire(tx, ownerId, new Date());
    const active = await tx.zipbotAppAction.findMany({
      where: { ownerId, state: { in: ["waiting_approval", "running"] } },
      select: publicSelect,
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    const history = await tx.zipbotAppAction.findMany({
      where: { ownerId, state: { notIn: ["waiting_approval", "running"] } },
      select: publicSelect,
      orderBy: { createdAt: "desc" },
      take: 30,
    });
    return [...active, ...history];
  });
export const get = (
  db: PrismaClient,
  bot: { ownerId: string; id: string },
  id: string,
) =>
  db.$transaction(async (tx) => {
    await lock(tx, bot.ownerId);
    await expire(tx, bot.ownerId, new Date());
    return tx.zipbotAppAction.findFirst({
      where: { id, ownerId: bot.ownerId, botId: bot.id },
      select: publicSelect,
    });
  });
export const approve = async (
  db: PrismaClient,
  provider: Provider,
  ownerId: string,
  id: string,
  expectedHash: string,
  approved: boolean,
) => {
  const claimed = await db.$transaction(async (tx) => {
    await lock(tx, ownerId);
    const now = new Date();
    const row = await tx.zipbotAppAction.findFirst({ where: { id, ownerId } });
    if (
      !row ||
      row.state !== "waiting_approval" ||
      row.expiresAt <= now ||
      row.payloadHash !== expectedHash ||
      digest(row) !== expectedHash
    )
      throw new Denied();
    if (!approved) {
      await tx.zipbotAppAction.update({
        where: { id },
        data: { state: "cancelled" },
      });
      return null;
    }
    await reserveWorkInLockedTransaction(tx, ownerId, now);
    await tx.zipbotAppAction.update({
      where: { id },
      data: {
        state: "running",
        approvedAt: now,
        runningDeadline: new Date(now.getTime() + 60000),
      },
    });
    return row;
  });
  if (!claimed) return { state: "cancelled" };
  try {
    const action = kind.parse(claimed.kind);
    const current = (await accountsFor(provider, ownerId, action)).find(
      (a) => a.id === claimed.accountId,
    );
    if (
      !current ||
      current.createdAt !== claimed.accountCreatedAt ||
      current.label !== claimed.accountLabel
    )
      throw Error("Account changed");
    const valid = await db.zipbotAppAction.findFirst({
      where: {
        id,
        ownerId,
        state: "running",
        runningDeadline: { gt: new Date() },
      },
      select: { id: true },
    });
    if (!valid) throw Error("Action no longer active");
    let result: Prisma.InputJsonValue;
    if (action === "gmail_list_labels") {
      const data = labelsResponse.parse(
        await provider.readLabels(ownerId, claimed.accountId),
      );
      result = {
        labels: data.labels.slice(0, 100),
        truncated: data.labels.length > 100,
      };
    } else {
      if (!provider.readCalendar) throw Error("Unsupported action");
      const window = calendarWindow.parse({
        windowStart: claimed.windowStart,
        windowEnd: claimed.windowEnd,
      });
      const data = calendarResponse.parse(
        await provider.readCalendar(ownerId, claimed.accountId, window),
      );
      result = { events: data.items, truncated: Boolean(data.nextPageToken) };
    }
    const changed = await db.zipbotAppAction.updateMany({
      where: {
        id,
        ownerId,
        state: "running",
        runningDeadline: { gt: new Date() },
      },
      data: { state: "succeeded", result },
    });
    if (changed.count === 1) return { state: "succeeded" };
  } catch {
    /* Do not persist provider error bodies or retry an approved dispatch. */
  }
  await db.zipbotAppAction.updateMany({
    where: { id, ownerId, state: "running" },
    data: { state: "failed" },
  });
  return { state: "failed" };
};
