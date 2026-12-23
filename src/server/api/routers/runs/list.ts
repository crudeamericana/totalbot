import { listRunsInput, listRunsOutput } from "./list.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { effectiveRunStatus } from "~/server/agent/effective-run-status";
import { NotFoundError } from "~/server/errors";

const runsShown = 20;
// A turn killed mid-run (or stale) never wrote its own sentence.
const stoppedRunError = "Stopped before it finished.";

/** The bot's last routine and trigger runs, newest first. */
export const list = protectedProcedure
  .input(listRunsInput)
  .output(listRunsOutput)
  .query(async ({ ctx, input }) => {
    const bot = await ctx.db.bot.findFirst({
      where: { id: input.botId, ownerId: ctx.session.user.id },
      select: { id: true },
    });
    if (!bot) throw new NotFoundError("bot");
    const runs = await ctx.db.run.findMany({
      where: { botId: bot.id, source: { in: ["routine", "trigger"] } },
      orderBy: [{ startedAt: "desc" }, { id: "desc" }],
      take: runsShown,
    });
    const sourceIds = (source: "routine" | "trigger") =>
      runs.flatMap((run) =>
        run.source === source && run.sourceId ? [run.sourceId] : [],
      );
    const [routines, triggers] = await Promise.all([
      ctx.db.routine.findMany({
        where: { botId: bot.id, id: { in: sourceIds("routine") } },
        select: { id: true, name: true },
      }),
      ctx.db.triggerSubscription.findMany({
        where: { botId: bot.id, id: { in: sourceIds("trigger") } },
        select: { id: true, name: true },
      }),
    ]);
    const routineNames = new Map(
      routines.map((routine) => [routine.id, routine.name]),
    );
    const triggerNames = new Map(
      triggers.map((trigger) => [trigger.id, trigger.name]),
    );
    const sourceName = (run: (typeof runs)[number]) =>
      run.source === "trigger"
        ? (run.sourceId && triggerNames.get(run.sourceId)) || "Trigger"
        : (run.sourceId && routineNames.get(run.sourceId)) || "Routine";
    const now = new Date();
    return runs.map((run) => {
      const status = effectiveRunStatus(run, now);
      return {
        id: run.id,
        sourceName: sourceName(run),
        status,
        startedAt: run.startedAt,
        finishedAt: run.finishedAt,
        error: status === "failed" ? (run.error ?? stoppedRunError) : run.error,
      };
    });
  });
