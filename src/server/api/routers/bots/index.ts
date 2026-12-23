import { create } from "~/server/api/routers/bots/create";
import { list } from "~/server/api/routers/bots/list";
import { markRead } from "~/server/api/routers/bots/mark-read";
import { remove } from "~/server/api/routers/bots/remove";
import { update } from "~/server/api/routers/bots/update";
import { createTRPCRouter } from "~/server/api/trpc";

export const botsRouter = createTRPCRouter({
  list,
  create,
  update,
  remove,
  markRead,
});
