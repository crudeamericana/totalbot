import "server-only";
import type { Prisma } from "~/generated/prisma/client";

/** The Bot columns `botView` holds, so every bots procedure returns the same shape. */
export const botViewSelect = {
  id: true,
  name: true,
  palette: true,
  shape: true,
  isMain: true,
  createdAt: true,
} as const satisfies Prisma.BotSelect;
