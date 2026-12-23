import "server-only";
import type { AgentDeps } from "~/server/agent/agent-deps";
import type { WebChatDeps } from "~/server/channels/web-chat-deps";
import { createAgentTest } from "~/server/testing/agent-test";
import { createFakeRedis } from "~/server/testing/fake-redis";
import { createFakeResumableStreams } from "~/server/testing/fake-resumable-streams";
import type { MockTurn } from "~/server/testing/mock-model";

/** The agent test's owner, bot and thread, plus a second owner ("owner-2", "bot-2", "thread-2") and web chat deps. */
export const createWebChatTest = async () => {
  const agentTest = await createAgentTest();
  const { db, setup } = agentTest;

  const seed = async () => {
    await agentTest.seed();
    await db.user.create({
      data: { id: "owner-2", name: "Sam", email: "sam@example.com" },
    });
    await db.bot.create({
      data: {
        id: "bot-2",
        ownerId: "owner-2",
        name: "Pip",
        nameKey: "pip",
        shape: "ghost",
        palette: "gray",
      },
    });
    await db.thread.create({ data: { id: "thread-2", botId: "bot-2" } });
  };

  // `settled` waits for what the route would hand to `after()`.
  const webChat = (
    turns: MockTurn[],
    overrides: Partial<Omit<AgentDeps, "model">> = {},
  ) => {
    const { model, deps: agent } = setup(turns, overrides);
    const redis = createFakeRedis();
    const pending: Promise<void>[] = [];
    const deps: WebChatDeps = {
      db,
      store: redis.store,
      streams: createFakeResumableStreams().streams,
      waitUntil: (promise) => pending.push(promise),
      stopPollMilliseconds: 5,
      resumePollMilliseconds: 5,
      agent,
    };
    return { model, agent, redis, deps, settled: () => Promise.all(pending) };
  };

  const deferred = () => {
    const handlers = { resolve: () => {} };
    const promise = new Promise<void>((resolve) => {
      handlers.resolve = resolve;
    });
    return { promise, resolve: () => handlers.resolve() };
  };

  return { ...agentTest, seed, webChat, deferred };
};
