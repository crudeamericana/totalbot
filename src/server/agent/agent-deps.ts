import "server-only";
import type { BetterMemory } from "@bettermemory/core";
import { createGateway, type LanguageModel, type ToolSet } from "ai";
import { env } from "~/env";
import type { PrismaClient } from "~/generated/prisma/client";
import { db } from "~/server/db";
import {
  acquireBotLock,
  enforceRateLimit,
  type RateLimitPolicy,
} from "~/server/clients/rate-limit";
import { createMemory } from "~/server/memory/memory";

/** Everything a turn talks to, so tests can swap in fakes. */
export type AgentDeps = {
  db: PrismaClient;
  model: LanguageModel;
  composioTools: (ownerId: string) => Promise<ToolSet>;
  memory: BetterMemory;
  enforceRateLimit: (policy: RateLimitPolicy, ownerId: string) => Promise<void>;
  acquireBotLock: (bot: {
    id: string;
    name: string;
  }) => Promise<{ release: () => Promise<void> }>;
};

const cache: { deps?: Promise<AgentDeps> } = {};

const buildDefaultAgentDeps = async (): Promise<AgentDeps> => {
  const gateway = createGateway(
    env.AI_GATEWAY_API_KEY ? { apiKey: env.AI_GATEWAY_API_KEY } : {},
  );
  return {
    db,
    model: gateway(env.BOTSTACK_DEFAULT_MODEL),
    // Fail closed while generic provider calls lack exact action approval.
    // Dynamic tool names and descriptions are not a safe permission boundary.
    composioTools: async () => ({}),
    memory: await createMemory(db),
    enforceRateLimit,
    acquireBotLock,
  };
};

/** The real model through AI Gateway, Composio, Better Memory on Postgres and Redis limits; built once. */
export const defaultAgentDeps = () => {
  cache.deps ??= buildDefaultAgentDeps().catch((error: unknown) => {
    cache.deps = undefined;
    throw error;
  });
  return cache.deps;
};
