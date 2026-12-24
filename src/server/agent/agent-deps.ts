import "server-only";
import type { BetterMemory } from "@bettermemory/core";
import { createGateway, type LanguageModel, type ToolSet } from "ai";
import { env } from "~/env";
import {
  localConfigured,
  localLanguageModel,
} from "~/server/model-access/local-model";
import { status, readByokKey } from "~/server/model-access/service";
import {
  chooseFreeModel,
  FreeModelConnectionError,
} from "~/server/model-access/model";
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
  /** Only the lightweight Qwen3 starter elides unavailable tool schemas. */
  compactLocal?: { appsConfigured: boolean };
  composioTools: (ownerId: string) => Promise<ToolSet>;
  memory: BetterMemory;
  enforceRateLimit: (policy: RateLimitPolicy, ownerId: string) => Promise<void>;
  acquireBotLock: (bot: {
    id: string;
    name: string;
  }) => Promise<{ release: () => Promise<void> }>;
};

const cache: { deps?: Promise<Omit<AgentDeps, "model">> } = {};

const buildDefaultAgentDeps = async (): Promise<Omit<AgentDeps, "model">> => {
  return {
    db,
    // Fail closed while generic provider calls lack exact action approval.
    // Dynamic tool names and descriptions are not a safe permission boundary.
    composioTools: async () => ({}),
    memory: await createMemory(db),
    enforceRateLimit,
    acquireBotLock,
  };
};

/** Cache shared resources, never the owner-selected model or key. */
export const defaultAgentDeps = async (
  ownerId?: string,
): Promise<AgentDeps> => {
  cache.deps ??= buildDefaultAgentDeps().catch((error: unknown) => {
    cache.deps = undefined;
    throw error;
  });
  const base = await cache.deps;
  // A local-model installation never hands a turn to another provider, even
  // if the account still has encrypted cloud credentials from an earlier run.
  if (localConfigured())
    return {
      ...base,
      model: localLanguageModel(),
      ...(env.ZIPBOT_LOCAL_MODEL === "qwen3:4b-q4_K_M"
        ? { compactLocal: { appsConfigured: Boolean(env.COMPOSIO_API_KEY) } }
        : {}),
    };
  const mode = ownerId
    ? (await status(db, ownerId)).mode
    : env.ZIPBOT_MODEL_MODE === "openrouter_free"
      ? "free"
      : "gateway";
  if (mode === "free") {
    if (!ownerId) throw new FreeModelConnectionError();
    return {
      ...base,
      model: await chooseFreeModel(db, ownerId, env.BETTER_AUTH_SECRET),
    };
  }
  if (mode === "byok") {
    const key =
      ownerId && (await readByokKey(db, ownerId, env.BETTER_AUTH_SECRET));
    if (!key) throw new FreeModelConnectionError();
    return {
      ...base,
      model: createGateway({
        apiKey: async () => {
          const current = await readByokKey(
            db,
            ownerId!,
            env.BETTER_AUTH_SECRET,
          );
          if (!current) throw new FreeModelConnectionError();
          return current;
        },
      })("openai/gpt-5-mini"),
    };
  }
  const gateway = createGateway(
    env.AI_GATEWAY_API_KEY ? { apiKey: env.AI_GATEWAY_API_KEY } : {},
  );
  return { ...base, model: gateway(env.BOTSTACK_DEFAULT_MODEL) };
};
