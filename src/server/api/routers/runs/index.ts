import { list } from "~/server/api/routers/runs/list";
import { createTRPCRouter } from "~/server/api/trpc";

export const runsRouter = createTRPCRouter({ list });
