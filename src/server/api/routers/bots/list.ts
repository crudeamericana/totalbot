import { listBotsOutput } from "./list.schema";
import { effectiveRunStatus } from "~/server/agent/effective-run-status";
import { protectedProcedure } from "~/server/api/trpc";
import { botViewSelect } from "~/server/bots/bot-view-select";

/** The caller's bots, the main bot first, then oldest first. */
export const list = protectedProcedure
  .output(listBotsOutput)
  .query(async ({ ctx }) => {
    const ownerId = ctx.session.user.id;
    const [bots, runningRuns, lastBotMessages] = await Promise.all([
      ctx.db.bot.findMany({
        where: { ownerId },
        orderBy: [{ isMain: "desc" }, { createdAt: "asc" }, { id: "asc" }],
        select: {
          ...botViewSelect,
          thread: { select: { id: true, readAt: true } },
        },
      }),
      ctx.db.run.findMany({
        where: { status: "running", bot: { ownerId } },
        select: { botId: true, status: true, startedAt: true },
      }),
      ctx.db.message.groupBy({
        by: ["threadId"],
        where: { role: "assistant", thread: { bot: { ownerId } } },
        _max: { createdAt: true },
      }),
    ]);
    const lastBotMessageAt = new Map(
      lastBotMessages.map((group) => [group.threadId, group._max.createdAt]),
    );
    const now = new Date();
    const workingBotIds = new Set(
      runningRuns
        .filter((run) => effectiveRunStatus(run, now) === "running")
        .map((run) => run.botId),
    );
    return bots.map(({ thread, ...bot }) => ({
      ...bot,
      working: workingBotIds.has(bot.id),
      unread:
        thread !== null &&
        (lastBotMessageAt.get(thread.id) ?? thread.readAt) > thread.readAt,
    }));
  });
