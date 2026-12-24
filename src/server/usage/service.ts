import "server-only";
import { z } from "zod";
import { BotstackError } from "~/server/errors";
import type { PrismaClient, Prisma } from "~/generated/prisma/client";
export const DEFAULT_DAILY_LIMIT = 100;
export const limit = z.number().int().min(1).max(1000);
export const input = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("status") }),
  z.strictObject({ action: z.literal("setLimit"), dailyLimit: limit }),
]);
export class DailyUsageLimitError extends BotstackError {
  readonly _tag = "DailyUsageLimitError";
  readonly trpcCode = "TOO_MANY_REQUESTS";
  readonly userMessage =
    "Daily model-call limit reached. Review Usage limits or wait until midnight UTC.";
  constructor() {
    super("daily model-call limit");
  }
}
const calendar = (now: Date) => {
  const day = now.toISOString().slice(0, 10);
  const reset = new Date(day + "T00:00:00.000Z");
  reset.setUTCDate(reset.getUTCDate() + 1);
  return { day, resetAt: reset };
};
async function lock(tx: Prisma.TransactionClient, ownerId: string) {
  const rows = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id FROM "user" WHERE id = ${ownerId} FOR UPDATE`;
  if (!rows.length) throw Error("Owner unavailable");
}
export async function reserveModelCall(
  db: PrismaClient,
  ownerId: string,
  now = new Date(),
) {
  const { day } = calendar(now);
  return db.$transaction(async (tx) => {
    await lock(tx, ownerId);
    const configured = await tx.zipbotUsageSettings.findUnique({
      where: { ownerId },
    });
    const current = await tx.zipbotUsageDay.findUnique({
      where: { ownerId_day: { ownerId, day } },
    });
    if (
      (current?.admitted ?? 0) >=
      (configured?.dailyLimit ?? DEFAULT_DAILY_LIMIT)
    )
      throw new DailyUsageLimitError();
    await tx.zipbotUsageDay.upsert({
      where: { ownerId_day: { ownerId, day } },
      create: { ownerId, day, admitted: 1 },
      update: { admitted: { increment: 1 } },
    });
  });
}
export async function usageStatus(
  db: PrismaClient,
  ownerId: string,
  now = new Date(),
) {
  const { day, resetAt } = calendar(now);
  const [setting, counter] = await Promise.all([
    db.zipbotUsageSettings.findUnique({ where: { ownerId } }),
    db.zipbotUsageDay.findUnique({ where: { ownerId_day: { ownerId, day } } }),
  ]);
  return {
    dailyLimit: setting?.dailyLimit ?? DEFAULT_DAILY_LIMIT,
    admitted: counter?.admitted ?? 0,
    resetAt,
  };
}
export async function setDailyLimit(
  db: PrismaClient,
  ownerId: string,
  value: number,
) {
  const dailyLimit = limit.parse(value);
  await db.$transaction(async (tx) => {
    await lock(tx, ownerId);
    await tx.zipbotUsageSettings.upsert({
      where: { ownerId },
      create: { ownerId, dailyLimit },
      update: { dailyLimit },
    });
  });
  return usageStatus(db, ownerId);
}
