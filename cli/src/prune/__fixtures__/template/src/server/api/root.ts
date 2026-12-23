import { botsRouter } from "~/server/api/routers/bots";
import { createTRPCRouter } from "~/server/api/trpc";

export const appRouter = createTRPCRouter({
  bots: botsRouter,
});
