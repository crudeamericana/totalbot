import { list } from "~/server/api/routers/triggers/list";
import { remove } from "~/server/api/routers/triggers/remove";
import { setEnabled } from "~/server/api/routers/triggers/set-enabled";
import { createTRPCRouter } from "~/server/api/trpc";

export const triggersRouter = createTRPCRouter({ list, setEnabled, remove });
