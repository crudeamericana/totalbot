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
const allowance = async (db: Prisma.TransactionClient, ownerId: string) => {
  if (env.ZIPBOT_MODEL_MODE === "ollama_local")
    return {
      cap: null,
      mode: "local" as const,
      free: false,
      openrouter: false,
      groq: false,
    };
  const row = await db.zipbotModelAccess.findUnique({
    where: { ownerId },
    select: {
      byokSelected: true,
      freeSelected: true,
      sealedKey: true,
      groqSealedKey: true,
      groqConfirmedAt: true,
    },
  });
  const free =
    !row?.byokSelected &&
    (env.ZIPBOT_MODEL_MODE === "openrouter_free" || !!row?.freeSelected);
  const groq =
    free &&
    !!row?.groqSealedKey &&
    !!row.groqConfirmedAt &&
    Date.now() - row.groqConfirmedAt.getTime() < 30 * 86400000;
  const cap = free
    ? (row?.sealedKey ? 50 : groq ? 0 : 50) + (groq ? 100 : 0)
    : null;
  const mode =
    usageMode() === "local"
      ? "local"
      : free
        ? "default"
        : row?.byokSelected
          ? "byok"
          : usageMode();
  return { cap, mode, free, openrouter: free && !!row?.sealedKey, groq };
};
const effectiveLimit = (
  value: number | undefined,
  plan: Awaited<ReturnType<typeof allowance>>,
) =>
  plan.cap !== null
    ? Math.min(value ?? plan.cap, plan.cap)
    : plan.mode === "default"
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
    effectiveLimit(configured?.dailyLimit, await allowance(tx, ownerId))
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
  const [setting, counter, plan] = await Promise.all([
    db.zipbotUsageSettings.findUnique({ where: { ownerId } }),
    db.zipbotUsageDay.findUnique({ where: { ownerId_day: { ownerId, day } } }),
    allowance(db, ownerId),
  ]);
  const providerRows = plan.free
    ? await db.zipbotProviderDay.findMany({ where: { ownerId, day } })
    : [];
  const providerLimits = plan.free
    ? (
        [
          { id: "openrouter", active: plan.openrouter, limit: 50 },
          { id: "groq", active: plan.groq, limit: 100 },
        ] as const
      )
        .filter((p) => p.active)
        .map((p) => {
          const row = providerRows.find((r) => r.provider === p.id);
          return {
            provider: p.id,
            admitted: row?.admitted ?? 0,
            limit: p.limit,
            blocked: !!row?.blockedUntil && row.blockedUntil > now,
          };
        })
    : [];
  return {
    ...(plan.free
      ? {
          providerLimits,
          aiPaused:
            providerLimits.length > 0 &&
            providerLimits.every((p) => p.blocked || p.admitted >= p.limit),
        }
      : {}),
    dailyLimit: effectiveLimit(setting?.dailyLimit, plan),
    mode: plan.mode,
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
    const dailyLimit = effectiveLimit(requested, await allowance(tx, ownerId));
    await tx.zipbotUsageSettings.upsert({
      where: { ownerId },
      create: { ownerId, dailyLimit },
      update: { dailyLimit },
    });
  });
  return usageStatus(db, ownerId);
}
