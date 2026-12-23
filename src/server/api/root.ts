import { botsRouter } from "~/server/api/routers/bots";
import { channelsRouter } from "~/server/api/routers/channels";
import { chatRouter } from "~/server/api/routers/chat";
import { connectionsRouter } from "~/server/api/routers/connections";
import { healthRouter } from "~/server/api/routers/health";
import { memoryRouter } from "~/server/api/routers/memory";
import { routinesRouter } from "~/server/api/routers/routines";
import { runsRouter } from "~/server/api/routers/runs";
import { triggersRouter } from "~/server/api/routers/triggers";
import { createCallerFactory, createTRPCRouter } from "~/server/api/trpc";

/** The app's router; every router in `routers/` is composed here. */
export const appRouter = createTRPCRouter({
  bots: botsRouter,
  channels: channelsRouter,
  chat: chatRouter,
  connections: connectionsRouter,
  health: healthRouter,
  memory: memoryRouter,
  routines: routinesRouter,
  runs: runsRouter,
  triggers: triggersRouter,
});

export type AppRouter = typeof appRouter;

/** Calls procedures from the server (https://trpc.io/docs/server/server-side-calls). */
export const createCaller = createCallerFactory(appRouter);
