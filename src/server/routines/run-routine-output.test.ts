import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAgentTest } from "~/server/testing/agent-test";
import { createFakeRedis } from "~/server/testing/fake-redis";
import {
  fakeChannelSends,
  keepFakeChannels,
} from "~/server/testing/fake-channel-modules";

vi.mock("~/modules/channels", async () => {
  const { fakeChannelModules: channelModules } =
    await import("~/server/testing/fake-channel-modules");
  return { channelModules };
});

const { runRoutine } = await import("~/server/routines/run-routine");

const agentTest = await createAgentTest();
const { db, botId, ownerId, setup, runs } = agentTest;
const now = new Date("2027-01-01T08:05:00.000Z");
const message = {
  routineId: "routine-1",
  dueAt: "2027-01-01T08:00:00.000Z",
  claimedAt: "2027-01-01T08:00:00.000Z",
};
const deliverCall = {
  toolCall: { toolName: "deliver_output", input: '{"text":"Your day"}' },
};

const createRoutine = (outputChannels: ("slack" | "telegram")[]) =>
  db.routine.create({
    data: {
      id: "routine-1",
      botId,
      name: "Morning",
      cron: "0 8 * * *",
      timezone: "UTC",
      prompt: "Summarize my day",
      outputFormat: "One short paragraph",
      outputChannels,
    },
  });

beforeEach(async () => {
  await agentTest.seed();
  fakeChannelSends.length = 0;
  keepFakeChannels(["slack", "telegram"]);
});

afterAll(async () => {
  await agentTest.close();
});

describe("runRoutine output", () => {
  it("delivers the output and keeps the Run succeeded", async () => {
    await createRoutine(["telegram"]);
    await db.channelLink.create({
      data: { ownerId, channel: "telegram", externalId: "t-1" },
    });
    const { deps } = setup([deliverCall, { text: "Sent" }]);
    await runRoutine(message, {
      db,
      store: createFakeRedis().store,
      agentDeps: deps,
      now,
    });
    expect(fakeChannelSends).toHaveLength(1);
    const [run] = await runs();
    expect(run).toMatchObject({ status: "succeeded", error: null });
  });

  it("fails the Run with the channel's sentence while the reply stays", async () => {
    await createRoutine(["telegram", "slack"]);
    await db.channelLink.create({
      data: { ownerId, channel: "telegram", externalId: "t-1" },
    });
    const { deps } = setup([deliverCall, { text: "Sent what I could" }]);
    await runRoutine(message, {
      db,
      store: createFakeRedis().store,
      agentDeps: deps,
      now,
    });
    const [run] = await runs();
    expect(run).toMatchObject({
      status: "failed",
      error: "Couldn't send to Slack. Reconnect it in Settings.",
    });
    const replies = await db.message.findMany({ where: { role: "assistant" } });
    expect(JSON.stringify(replies.map((reply) => reply.parts))).toContain(
      "Sent what I could",
    );
    expect(
      replies.some((reply) =>
        JSON.stringify(reply.metadata).includes("failureNote"),
      ),
    ).toBe(false);
  });

  it("keeps one sentence when the bot retries deliver_output", async () => {
    await createRoutine(["slack"]);
    const { deps } = setup([deliverCall, deliverCall, { text: "Tried twice" }]);
    await runRoutine(message, {
      db,
      store: createFakeRedis().store,
      agentDeps: deps,
      now,
    });
    const [run] = await runs();
    expect(run?.error).toBe(
      "Couldn't send to Slack. Reconnect it in Settings.",
    );
  });

  it("gives the bot no deliver_output without an output format", async () => {
    await createRoutine([]);
    await db.routine.update({
      where: { id: "routine-1" },
      data: { outputFormat: null },
    });
    const { model, deps } = setup([{ text: "Done" }]);
    await runRoutine(message, {
      db,
      store: createFakeRedis().store,
      agentDeps: deps,
      now,
    });
    const names = (model.doStreamCalls[0]?.tools ?? []).map(
      (tool) => tool.name,
    );
    expect(names).not.toContain("deliver_output");
  });

  it("gives the bot no deliver_output when a formatted routine has no channels", async () => {
    await createRoutine([]);
    const { model, deps } = setup([{ text: "Your day" }]);
    await runRoutine(message, {
      db,
      store: createFakeRedis().store,
      agentDeps: deps,
      now,
    });
    const names = (model.doStreamCalls[0]?.tools ?? []).map(
      (tool) => tool.name,
    );
    expect(names).not.toContain("deliver_output");
    const [run] = await runs();
    expect(run).toMatchObject({ status: "succeeded", error: null });
  });
});
