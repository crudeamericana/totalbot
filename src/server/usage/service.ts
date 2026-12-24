import "server-only";
import { z } from "zod";
import { env } from "~/env";
import { BotstackError } from "~/server/errors";
import type { PrismaClient, Prisma } from "~/generated/prisma/client";
export const DEFAULT_DAILY_LIMIT = 100;
// The built-in hosted plan never silently increases its daily safety cap.
export function usageMode(): "default" | "byok" | "local" {
  if (env.ZIPBOT_LOCAL_WEB_ONLY === "1") return "local";
  if (env.AI_GATEWAY_API_KEY) return "byok";
  return "default";
}
const freeSelected = async (db: Prisma.TransactionClient, ownerId: string) =>
  env.ZIPBOT_MODEL_MODE === "openrouter_free" ||
  !!(
    await db.zipbotModelAccess.findUnique({
      where: { ownerId },
      select: { freeSelected: true },
    })
  )?.freeSelected;
const effectiveLimit = (
  value: number | undefined,
  free: boolean,
  mode = usageMode(),
) =>
  free
    ? Math.min(value ?? 50, 50)
    : mode === "default"
      ? Math.min(value ?? DEFAULT_DAILY_LIMIT, DEFAULT_DAILY_LIMIT)
      : (value ?? DEFAULT_DAILY_LIMIT);
export const limit = z.number().int().min(1).max(1000);
export const input = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("status") }),
  z.strictObject({ action: z.literal("setLimit"), dailyLimit: limit }),
]);
export class DailyUsageLimitError extends BotstackError {
  readonly _tag = "DailyUsageLimitError";
  readonly trpcCode = "TOO_MANY_REQUESTS";
  readonly userMessage =
    "Zip Usage is full for today. New work pauses until the daily reset.";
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
export async function lockUsageOwner(
  tx: Prisma.TransactionClient,
  ownerId: string,
) {
  const rows = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id FROM "user" WHERE id = ${ownerId} FOR UPDATE`;
  if (!rows.length) throw Error("Owner unavailable");
}
// Caller must hold the shared owner row lock. Reservation and the protected operation's
// durable admission commit together; retries and denied/cancelled approvals don't charge twice.
export async function reserveWorkInLockedTransaction(
  tx: Prisma.TransactionClient,
  ownerId: string,
  now = new Date(),
) {
  const { day } = calendar(now);
  const configured = await tx.zipbotUsageSettings.findUnique({
    where: { ownerId },
  });
  const current = await tx.zipbotUsageDay.findUnique({
    where: { ownerId_day: { ownerId, day } },
  });
  if (
    (current?.admitted ?? 0) >=
    effectiveLimit(configured?.dailyLimit, await freeSelected(tx, ownerId))
  )
    throw new DailyUsageLimitError();
  await tx.zipbotUsageDay.upsert({
    where: { ownerId_day: { ownerId, day } },
    create: { ownerId, day, admitted: 1 },
    update: { admitted: { increment: 1 } },
  });
}

export async function reserveModelCall(
  db: PrismaClient,
  ownerId: string,
  now = new Date(),
) {
  return db.$transaction(async (tx) => {
    await lockUsageOwner(tx, ownerId);
    await reserveWorkInLockedTransaction(tx, ownerId, now);
  });
}
export async function usageStatus(
  db: PrismaClient,
  ownerId: string,
  now = new Date(),
) {
  const { day, resetAt } = calendar(now);
  const [setting, counter, free] = await Promise.all([
    db.zipbotUsageSettings.findUnique({ where: { ownerId } }),
    db.zipbotUsageDay.findUnique({ where: { ownerId_day: { ownerId, day } } }),
    freeSelected(db, ownerId),
  ]);
  return {
    dailyLimit: effectiveLimit(setting?.dailyLimit, free),
    mode: free && usageMode() !== "local" ? "default" : usageMode(),
    admitted: counter?.admitted ?? 0,
    resetAt,
  };
}
export async function setDailyLimit(
  db: PrismaClient,
  ownerId: string,
  value: number,
) {
  const requested = limit.parse(value);
  await db.$transaction(async (tx) => {
    await lockUsageOwner(tx, ownerId);
    const dailyLimit = effectiveLimit(
      requested,
      await freeSelected(tx, ownerId),
    );
    await tx.zipbotUsageSettings.upsert({
      where: { ownerId },
      create: { ownerId, dailyLimit },
      update: { dailyLimit },
    });
  });
  return usageStatus(db, ownerId);
}
