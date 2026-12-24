import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import { lockUsageOwner } from "~/server/usage/service";
import { BotstackError } from "~/server/errors";
export const providerCaps = { openrouter: 50, groq: 100 } as const;
export type FreeProvider = keyof typeof providerCaps;
const dayOf = (now: Date) => now.toISOString().slice(0, 10);
export class FreeProviderLimit extends BotstackError {
  readonly _tag = "FreeProviderLimit";
  readonly trpcCode = "TOO_MANY_REQUESTS";
  readonly userMessage =
    "This free AI provider is at its limit. Start a new request to use another connected provider, or wait for reset.";
  constructor() {
    super("free provider quota reached");
  }
}
export async function providerUsage(
  db: PrismaClient,
  ownerId: string,
  now = new Date(),
) {
  const rows = await db.zipbotProviderDay.findMany({
    where: { ownerId, day: dayOf(now) },
  });
  return Object.fromEntries(
    (Object.keys(providerCaps) as FreeProvider[]).map((provider) => {
      const row = rows.find((r) => r.provider === provider);
      return [
        provider,
        {
          admitted: row?.admitted ?? 0,
          limit: providerCaps[provider],
          blocked: !!row?.blockedUntil && row.blockedUntil > now,
        },
      ];
    }),
  ) as Record<
    FreeProvider,
    { admitted: number; limit: number; blocked: boolean }
  >;
}
export async function reserveProviderInLockedTransaction(
  tx: import("~/generated/prisma/client").Prisma.TransactionClient,
  ownerId: string,
  provider: FreeProvider,
  now = new Date(),
) {
  const day = dayOf(now);
  const current = await tx.zipbotProviderDay.findUnique({
    where: { ownerId_provider_day: { ownerId, provider, day } },
  });
  if (
    (current?.blockedUntil && current.blockedUntil > now) ||
    (current?.admitted ?? 0) >= providerCaps[provider]
  )
    throw new FreeProviderLimit();
  await tx.zipbotProviderDay.upsert({
    where: { ownerId_provider_day: { ownerId, provider, day } },
    create: { ownerId, provider, day, admitted: 1 },
    update: { admitted: { increment: 1 } },
  });
}
export async function reserveProvider(
  db: PrismaClient,
  ownerId: string,
  provider: FreeProvider,
  now = new Date(),
) {
  return db.$transaction(async (tx) => {
    await lockUsageOwner(tx, ownerId);
    await reserveProviderInLockedTransaction(tx, ownerId, provider, now);
  });
}
export async function blockProvider(
  db: PrismaClient,
  ownerId: string,
  provider: FreeProvider,
  seconds: number,
  now = new Date(),
) {
  const day = dayOf(now);
  const until = new Date(
    now.getTime() + Math.min(86400, Math.max(60, seconds)) * 1000,
  );
  await db.$transaction(async (tx) => {
    await lockUsageOwner(tx, ownerId);
    const current = await tx.zipbotProviderDay.findUnique({
      where: { ownerId_provider_day: { ownerId, provider, day } },
    });
    const blockedUntil =
      current?.blockedUntil && current.blockedUntil > until
        ? current.blockedUntil
        : until;
    await tx.zipbotProviderDay.upsert({
      where: { ownerId_provider_day: { ownerId, provider, day } },
      create: { ownerId, provider, day, blockedUntil },
      update: { blockedUntil },
    });
  });
}
