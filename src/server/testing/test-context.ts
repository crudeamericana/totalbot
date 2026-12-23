import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import type { TRPCContext } from "~/server/api/trpc";

const signedInAt = new Date("2026-12-13T09:00:00Z");

/** A context with a fake Better Auth session: signed in as `userId`, or anonymous without it. */
export const createTestContext = (options: {
  db: PrismaClient;
  userId?: string;
}): TRPCContext => ({
  db: options.db,
  headers: new Headers(),
  session:
    options.userId === undefined
      ? null
      : {
          user: {
            id: options.userId,
            name: options.userId,
            email: `${options.userId}@example.com`,
            emailVerified: true,
            image: null,
            createdAt: signedInAt,
            updatedAt: signedInAt,
          },
          session: {
            id: `session-${options.userId}`,
            token: `token-${options.userId}`,
            userId: options.userId,
            expiresAt: new Date("2027-01-13T09:00:00Z"),
            createdAt: signedInAt,
            updatedAt: signedInAt,
            ipAddress: null,
            userAgent: null,
          },
        },
});
