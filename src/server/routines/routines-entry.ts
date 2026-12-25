import "server-only";
import { env } from "~/env";
import { redis } from "~/server/clients/redis";
import { db } from "~/server/db";
import { sendRoutineFired } from "~/server/routines/send-routine-fired";
import type { RoutineFiredMessage } from "~/server/routines/routine-fired.schema";
import { runRoutine } from "~/server/routines/run-routine";
import { tickRoutines } from "~/server/routines/tick-routines";

export const tickDueRoutines = () =>
  env.ZIPBOT_LOCAL_WEB_ONLY === "1"
    ? Promise.resolve({ queued: 0 })
    : tickRoutines({ db, sendRoutineFired, now: new Date() });

export const runFiredRoutine = (message: RoutineFiredMessage) =>
  env.ZIPBOT_LOCAL_WEB_ONLY === "1"
    ? Promise.resolve("skipped" as const)
    : runRoutine(message, { db, store: redis, now: new Date() });
