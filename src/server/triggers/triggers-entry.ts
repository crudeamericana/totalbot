import "server-only";
import { redis } from "~/server/clients/redis";
import { db } from "~/server/db";
import { runTrigger } from "~/server/triggers/run-trigger";
import type { TriggerFiredMessage } from "~/server/triggers/trigger-fired.schema";

export const runFiredTrigger = (message: TriggerFiredMessage) =>
  runTrigger(message, { db, store: redis, now: new Date() });
