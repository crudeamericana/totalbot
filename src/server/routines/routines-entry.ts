import "server-only";
import { redis } from "~/server/clients/redis";
import { db } from "~/server/db";
import { sendRoutineFired } from "~/server/routines/send-routine-fired";
import type { RoutineFiredMessage } from "~/server/routines/routine-fired.schema";
import { runRoutine } from "~/server/routines/run-routine";
import { tickRoutines } from "~/server/routines/tick-routines";

export const tickDueRoutines = () =>
  tickRoutines({ db, sendRoutineFired, now: new Date() });

export const runFiredRoutine = (message: RoutineFiredMessage) =>
  runRoutine(message, { db, store: redis, now: new Date() });
