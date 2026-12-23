import "server-only";
import { after } from "next/server";
import type { PrismaClient } from "~/generated/prisma/client";
import type { AgentDeps } from "~/server/agent/agent-deps";
import { db } from "~/server/db";
import { redis, type RedisStore } from "~/server/clients/redis";
import {
  resumableStreams,
  type ResumableStreams,
} from "~/server/clients/resumable-streams";

/** Everything web chat talks to, so tests can swap in fakes. `agent` undefined means the real agent deps. */
export type WebChatDeps = {
  db: PrismaClient;
  store: RedisStore;
  streams: ResumableStreams;
  waitUntil: (promise: Promise<void>) => void;
  stopPollMilliseconds: number;
  resumePollMilliseconds: number;
  agent?: AgentDeps;
};

export const defaultWebChatDeps = (): WebChatDeps => ({
  db,
  store: redis,
  streams: resumableStreams,
  waitUntil: (promise) => after(() => promise),
  stopPollMilliseconds: 1000,
  resumePollMilliseconds: 250,
});
