import "server-only";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { createHash, timingSafeEqual } from "node:crypto";
import { prismaAdapter } from "better-auth/adapters/prisma";

import { env } from "~/env";
import { db } from "~/server/db";

// Registration is closed unless the installer configures a high-entropy private code.
// This check is server-side and applies even to direct API callers.
const validSetupCode = (value: string | null | undefined) => {
  const expected = env.ZIPBOT_SIGNUP_CODE;
  if (!expected || !value || !/^[A-Za-z0-9_-]{32,128}$/.test(value)) return false;
  const digest = (input: string) => createHash("sha256").update(input).digest();
  return timingSafeEqual(digest(value), digest(expected));
};
export const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: prismaAdapter(db, { provider: "postgresql" }),
  emailAndPassword: { enabled: true, autoSignIn: true },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-up/email") return;
      if (!validSetupCode(ctx.headers?.get("x-zipbot-signup-code"))) {
        throw new APIError("FORBIDDEN", {
          code: "SIGNUP_CODE_REQUIRED",
          message: "A valid private ZipBot setup code is required.",
        });
      }
    }),
  },
});
