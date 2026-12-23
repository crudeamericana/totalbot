import { readMemoryInput, readMemoryOutput } from "./read.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { NotFoundError } from "~/server/errors";
import { MemoryFileNotFoundError } from "~/server/memory/errors";
import { listBotMemoryFiles } from "~/server/memory/_utils/list-bot-memory-files";
import { memoryFilePath } from "~/server/memory/memory-file-path";
import { createMemoryFiles } from "~/server/memory/memory-files";

/** One memory file's text. Only a path `memory.list` returns is read, which keeps the client inside the bot's two folders. */
export const read = protectedProcedure
  .input(readMemoryInput)
  .output(readMemoryOutput)
  .query(async ({ ctx, input }) => {
    const bot = await ctx.db.bot.findFirst({
      where: { id: input.botId, ownerId: ctx.session.user.id },
      select: { id: true, ownerId: true },
    });
    if (!bot) throw new NotFoundError("bot");
    const listed = await listBotMemoryFiles(ctx.db, bot);
    const isListed = [...listed.thisBot, ...listed.aboutYou].some(
      (file) => file.path === input.path,
    );
    const scope = input.path.startsWith("bot/") ? "bot" : "owner";
    if (!isListed) throw new MemoryFileNotFoundError();
    const files = await createMemoryFiles(ctx.db);
    const result = await files.read(
      memoryFilePath({
        scope,
        botId: bot.id,
        ownerId: bot.ownerId,
        path: input.path.slice(scope === "bot" ? 4 : 6),
      }),
    );
    if (!result.ok) throw result.error;
    if (!result.value) throw new MemoryFileNotFoundError();
    return { text: result.value.text };
  });
