import { create } from "~/server/api/routers/bots/create";
import { start } from "~/server/api/routers/bots/start";
import { list } from "~/server/api/routers/bots/list";
import { markRead } from "~/server/api/routers/bots/mark-read";
import { remove } from "~/server/api/routers/bots/remove";
import { update } from "~/server/api/routers/bots/update";
import { createTRPCRouter } from "~/server/api/trpc";

export const botsRouter = createTRPCRouter({
  list,
  start,
  create,
  update,
  remove,
  markRead,
});
