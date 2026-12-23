import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import { createCaller } from "~/server/api/root";
import { createTestContext } from "~/server/testing/test-context";

/** A server-side caller for the app router, signed in as `userId` when given. */
export const createTestCaller = (options: {
  db: PrismaClient;
  userId?: string;
}) => createCaller(createTestContext(options));
