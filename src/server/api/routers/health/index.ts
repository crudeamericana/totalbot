import { check } from "~/server/api/routers/health/check";
import { createTRPCRouter } from "~/server/api/trpc";

export const healthRouter = createTRPCRouter({ check });
