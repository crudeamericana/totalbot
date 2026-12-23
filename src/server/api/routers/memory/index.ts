import { list } from "~/server/api/routers/memory/list";
import { read } from "~/server/api/routers/memory/read";
import { createTRPCRouter } from "~/server/api/trpc";

export const memoryRouter = createTRPCRouter({ list, read });
