import { stop } from "~/server/api/routers/chat/stop";
import { createTRPCRouter } from "~/server/api/trpc";

export const chatRouter = createTRPCRouter({ stop });
