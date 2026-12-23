import "server-only";
import type { UIMessage } from "ai";
import { vi } from "vitest";
import type { AgentDeps } from "~/server/agent/agent-deps";
import type { RunSource } from "~/server/agent/run-source";
import { createRateLimiter } from "~/server/clients/rate-limit";
import { createMemory } from "~/server/memory/memory";
import { createMemoryFiles } from "~/server/memory/memory-files";
import { createFakeRedis } from "~/server/testing/fake-redis";
import { createMockModel, type MockTurn } from "~/server/testing/mock-model";
import { createTestDb } from "~/server/testing/test-db";

/** A PGlite database seeded with one owner, bot and thread, plus fake deps for `runBotTurn`. */
export const createAgentTest = async () => {
  const testDatabase = await createTestDb();
  const { db } = testDatabase;
  // prismaStorage reports once that PGlite has no BM25; keep the test output clean.
  const stdout = vi
    .spyOn(process.stdout, "write")
    .mockImplementation(() => true);
  const memory = await createMemory(db);
  await createMemoryFiles(db);
  stdout.mockRestore();

  const ownerId = "owner-1";
  const botId = "bot-1";
  const threadId = "thread-1";
  const chat: RunSource = { kind: "chat", threadId, channel: "web" };

  const setup = (
    turns: MockTurn[],
    overrides: Partial<Omit<AgentDeps, "model">> = {},
  ) => {
    const model = createMockModel(turns);
    const limiter = createRateLimiter(createFakeRedis().store);
    const deps: AgentDeps = {
      db,
      model,
      composioTools: async () => ({}),
      memory,
      enforceRateLimit: limiter.enforceRateLimit,
      acquireBotLock: limiter.acquireBotLock,
      ...overrides,
    };
    return { model, deps, limiter };
  };

  return {
    db,
    memory,
    ownerId,
    botId,
    threadId,
    chat,
    setup,
    userMessage: (id: string, text: string): UIMessage => ({
      id,
      role: "user",
      parts: [{ type: "text", text }],
    }),
    runs: () => db.run.findMany({ orderBy: { startedAt: "asc" } }),
    seed: async () => {
      await testDatabase.reset();
      await db.user.create({
        data: { id: ownerId, name: "Riley", email: "riley@example.com" },
      });
      await db.bot.create({
        data: {
          id: botId,
          ownerId,
          name: "Nova",
          nameKey: "nova",
          palette: "teal",
          shape: "ghost",
        },
      });
      await db.thread.create({ data: { id: threadId, botId } });
    },
    close: testDatabase.close,
  };
};
