import "server-only";
import type { InboundMessage } from "~/modules/channels/types";
import type { AgentDeps } from "~/server/agent/agent-deps";
import type { HandleInboundDeps } from "~/server/channels/handle-inbound";
import { createAgentTest } from "~/server/testing/agent-test";
import { createFakeRedis } from "~/server/testing/fake-redis";
import type { MockTurn } from "~/server/testing/mock-model";

/**
 * The agent test's owner with Nova as main bot and Chef beside it, Telegram sender "1001" linked to them,
 * and a recording `ReplyTarget` for `handleInbound`.
 */
export const createChannelTest = async () => {
  const agentTest = await createAgentTest();
  const { db, ownerId, botId, setup } = agentTest;
  const appUrl = "https://bot.example.com";
  const now = new Date("2026-12-17T12:00:00Z");

  const seed = async () => {
    await agentTest.seed();
    await db.bot.update({ where: { id: botId }, data: { isMain: true } });
    await db.bot.create({
      data: {
        id: "bot-chef",
        ownerId,
        name: "Chef",
        nameKey: "chef",
        shape: "ghost",
        palette: "brown",
      },
    });
    await db.channelLink.create({
      data: { ownerId, channel: "telegram", externalId: "1001" },
    });
  };

  const inbound = (
    text: string,
    options: {
      externalId?: string;
      ownerId?: string;
      failSend?: Error;
      address?: InboundMessage["address"];
    } = {},
  ) => {
    const sends: string[] = [];
    const typing = { count: 0 };
    const message: InboundMessage = {
      channel: "telegram",
      externalId: options.externalId ?? "1001",
      ownerId: options.ownerId ?? null,
      text,
      ...(options.address !== undefined && { address: options.address }),
      reply: {
        send: async (reply) => {
          if (options.failSend !== undefined) throw options.failSend;
          sends.push(reply);
        },
        typing: async () => {
          typing.count += 1;
        },
      },
    };
    return { message, sends, typing };
  };

  const depsFor = (
    turns: MockTurn[] = [],
    overrides: Partial<Omit<AgentDeps, "model">> = {},
  ) => {
    const redis = createFakeRedis();
    const { model, deps: agentDeps } = setup(turns, overrides);
    const deps: HandleInboundDeps = {
      db,
      store: redis.store,
      agentDeps,
      now: () => now,
      appUrl,
    };
    return { model, redis, deps };
  };

  return { ...agentTest, seed, now, inbound, depsFor };
};
