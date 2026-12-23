import { list } from "~/server/api/routers/routines/list";
import { remove } from "~/server/api/routers/routines/remove";
import { setEnabled } from "~/server/api/routers/routines/set-enabled";
import { createTRPCRouter } from "~/server/api/trpc";

export const routinesRouter = createTRPCRouter({ list, setEnabled, remove });
