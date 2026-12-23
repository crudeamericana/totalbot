import "server-only";
import { tool } from "ai";
import type { PrismaClient } from "~/generated/prisma/client";
import type { ChannelId } from "~/generated/prisma/enums";
import type { AgentDeps } from "~/server/agent/agent-deps";
import type { BotTools } from "~/server/agent/build-tools";
import { NotFoundError } from "~/server/errors";
import { routineSummary } from "~/server/routines/_utils/routine-summary";
import { ChannelNotLinkedError } from "~/server/routines/errors";
import { removeRoutine } from "~/server/routines/remove-routine";
import {
  createRoutineInput,
  deleteRoutineInput,
  listRoutinesInput,
  updateRoutineInput,
} from "~/server/routines/routine-tools.schema";
import {
  checkRoutineSchedule,
  nextOccurrence,
} from "~/server/routines/schedule";

const startNote = "Runs start up to 15 minutes after the set time.";
const zoneAdvice =
  "If memory does not have the person's time zone, ask for it before calling.";

type ToolInput = {
  db: PrismaClient;
  bot: { id: string; ownerId: string };
  enforceRateLimit: AgentDeps["enforceRateLimit"];
  now: () => Date;
};

/** The bot's routine editor: people manage routines only by talking to the bot. */
export const routineTools = ({
  db,
  bot,
  enforceRateLimit,
  now,
}: ToolInput): Pick<
  BotTools,
  "create_routine" | "update_routine" | "delete_routine" | "list_routines"
> => {
  const ownRoutine = async (id: string) => {
    const routine = await db.routine.findFirst({
      where: { id, bot: { id: bot.id, ownerId: bot.ownerId } },
    });
    if (!routine) throw new NotFoundError("routine");
    return routine;
  };

  const requireLinked = async (channels: ChannelId[]) => {
    const links = await db.channelLink.findMany({
      where: { ownerId: bot.ownerId },
      select: { channel: true },
    });
    const linked = new Set(links.map((link) => link.channel));
    const missing = channels.find((channel) => !linked.has(channel));
    if (missing) throw new ChannelNotLinkedError(missing);
  };

  return {
    create_routine: tool({
      description: `Create a routine: a prompt the bot runs on a schedule. ${zoneAdvice} Output is the final message to deliver, or null for none.`,
      inputSchema: createRoutineInput,
      execute: async (input) => {
        checkRoutineSchedule(input);
        await requireLinked(input.output?.channels ?? []);
        await enforceRateLimit("routine-create", bot.ownerId);
        const routine = await db.routine.create({
          data: {
            botId: bot.id,
            name: input.name,
            cron: input.cron,
            timezone: input.timezone,
            prompt: input.prompt,
            nextRunAt: nextOccurrence({ ...input, after: now() }),
            outputFormat: input.output?.format ?? null,
            outputChannels: input.output?.channels ?? [],
          },
        });
        return { ok: true, routine: routineSummary(routine), note: startNote };
      },
    }),
    update_routine: tool({
      description: `Change any part of a routine. ${zoneAdvice} Pass output null to stop delivering a final message.`,
      inputSchema: updateRoutineInput,
      execute: async ({ id, ...changes }) => {
        const routine = await ownRoutine(id);
        const schedule = {
          cron: changes.cron ?? routine.cron,
          timezone: changes.timezone ?? routine.timezone,
        };
        const scheduleChanged =
          schedule.cron !== routine.cron ||
          schedule.timezone !== routine.timezone;
        if (scheduleChanged) checkRoutineSchedule(schedule);
        if (changes.output) await requireLinked(changes.output.channels);
        const updated = await db.routine.update({
          where: { id },
          data: {
            name: changes.name,
            prompt: changes.prompt,
            ...schedule,
            ...(scheduleChanged &&
              routine.enabled && {
                nextRunAt: nextOccurrence({ ...schedule, after: now() }),
              }),
            ...(changes.output !== undefined && {
              outputFormat: changes.output?.format ?? null,
              outputChannels: changes.output?.channels ?? [],
            }),
          },
        });
        return { ok: true, routine: routineSummary(updated), note: startNote };
      },
    }),
    delete_routine: tool({
      description: "Delete a routine and its run history.",
      inputSchema: deleteRoutineInput,
      execute: async ({ id }) => {
        await removeRoutine(db, {
          routineId: id,
          botId: bot.id,
          ownerId: bot.ownerId,
          now: now(),
        });
        return { ok: true, id };
      },
    }),
    list_routines: tool({
      description: "List this bot's routines.",
      inputSchema: listRoutinesInput,
      execute: async () => {
        const routines = await db.routine.findMany({
          where: { botId: bot.id },
          orderBy: { createdAt: "asc" },
        });
        return { ok: true, routines: routines.map(routineSummary) };
      },
    }),
  };
};
