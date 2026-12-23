import { betterMemory } from "@bettermemory/core";
import { withMemory } from "@bettermemory/core/ai-sdk";
import { openclaw } from "@bettermemory/core/openclaw";
import { prismaStorage } from "@bettermemory/core/prisma";
import { tool, type ToolSet } from "ai";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { z } from "zod";
import { runBotTurn } from "~/server/agent/run-bot-turn";
import { NotFoundError } from "~/server/errors";
import { createAgentTest } from "~/server/testing/agent-test";

const agentTest = await createAgentTest();
const { db, memory, botId, ownerId, threadId, chat, setup, userMessage, runs } =
  agentTest;

beforeEach(agentTest.seed);

afterEach(() => vi.restoreAllMocks());

afterAll(async () => {
  await agentTest.close();
});

describe("runBotTurn", () => {
  it("streams the reply and records a succeeded run", async () => {
    const { deps } = setup([{ text: "Hello Riley" }]);
    const result = await runBotTurn(
      { botId, messages: [userMessage("u1", "Hi")], source: chat },
      deps,
    );
    expect(await result.text).toBe("Hello Riley");
    await result.finished;
    expect(await result.failureMessage).toBeNull();
    const [run] = await runs();
    expect(run).toMatchObject({
      id: result.runId,
      botId,
      source: "chat",
      sourceId: null,
      status: "succeeded",
      toolCalls: 0,
      error: null,
    });
    expect(run?.finishedAt).toBeInstanceOf(Date);
  });

  it("persists user and assistant messages to the bot's thread", async () => {
    const first = setup([{ text: "Hello Riley" }]);
    const turn = await runBotTurn(
      { botId, messages: [userMessage("u1", "Hi")], source: chat },
      first.deps,
    );
    await turn.finished;
    const afterFirst = await db.message.findMany({
      where: { threadId },
      orderBy: { createdAt: "asc" },
    });
    expect(afterFirst).toMatchObject([
      { id: "u1", role: "user", botId: null, channel: null },
      { id: turn.runId, role: "assistant", botId, channel: null },
    ]);
    expect(JSON.stringify(afterFirst[1]?.parts)).toContain("Hello Riley");

    // The next turn sends the whole history; only the new user message is added.
    const second = setup([{ text: "Again" }]);
    const history = await db.message.findMany({
      orderBy: { createdAt: "asc" },
    });
    const again = await runBotTurn(
      {
        botId,
        messages: [
          ...history.map((message) => ({
            id: message.id,
            role: z.enum(["user", "assistant"]).parse(message.role),
            parts: [{ type: "text" as const, text: "earlier" }],
          })),
          userMessage("u2", "Hi again"),
        ],
        source: { kind: "chat", threadId, channel: "telegram" },
      },
      second.deps,
    );
    await again.finished;
    const messages = await db.message.findMany({
      orderBy: { createdAt: "asc" },
    });
    expect(messages.map(({ id, channel }) => ({ id, channel }))).toEqual([
      { id: "u1", channel: null },
      { id: turn.runId, channel: null },
      { id: "u2", channel: "telegram" },
      { id: again.runId, channel: "telegram" },
    ]);
    expect(JSON.stringify(messages[0]?.parts)).toContain("Hi");
  });

  it("a throwing tool becomes a readable tool result, and the bot's reply includes it", async () => {
    const composioTools = async (): Promise<ToolSet> => ({
      weather_lookup: tool({
        description: "Look up the weather",
        inputSchema: z.object({ city: z.string() }),
        execute: async (): Promise<string> => {
          throw new NotFoundError("weather report");
        },
      }),
    });
    const { model, deps } = setup(
      [
        { toolCall: { toolName: "weather_lookup", input: '{"city":"Paris"}' } },
        { text: "I couldn't get the weather." },
      ],
      { composioTools },
    );
    const result = await runBotTurn(
      { botId, messages: [userMessage("u1", "Weather?")], source: chat },
      deps,
    );
    await result.finished;
    expect(JSON.stringify(model.doStreamCalls[1]?.prompt)).toContain(
      "We couldn't find that weather report.",
    );
    const assistant = await db.message.findUnique({
      where: { id: result.runId },
    });
    expect(JSON.stringify(assistant?.parts)).toContain(
      "We couldn't find that weather report.",
    );
    const [run] = await runs();
    expect(run).toMatchObject({ status: "succeeded", toolCalls: 1 });
  });

  it("uses memory ids bot→user, owner→group", async () => {
    const session = vi.spyOn(memory, "session");
    const { deps } = setup([{ text: "Hi" }]);
    const result = await runBotTurn(
      { botId, messages: [userMessage("u1", "Hi")], source: chat },
      deps,
    );
    await result.finished;
    expect(session).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: botId,
        groupId: ownerId,
        sessionId: threadId,
      }),
    );
  });

  it("orders tools: Composio, then memory, then bot tools", async () => {
    const noop = (description: string) =>
      tool({
        description,
        inputSchema: z.object({}),
        execute: async () => "ok",
      });
    const { model, deps } = setup([{ text: "Hi" }], {
      composioTools: async () => ({ gmail_send: noop("Send an email") }),
    });
    const result = await runBotTurn(
      {
        botId,
        messages: [userMessage("u1", "Hi")],
        source: { kind: "routine", routineId: "routine-1" },
      },
      deps,
    );
    await result.finished;
    const names = (model.doStreamCalls[0]?.tools ?? []).map(
      (definition) => definition.name,
    );
    expect(names[0]).toBe("gmail_send");
    expect(names.slice(-9)).toEqual([
      "update_soul",
      "create_routine",
      "update_routine",
      "delete_routine",
      "list_routines",
      "find_triggers",
      "subscribe_trigger",
      "list_triggers",
      "delete_trigger",
    ]);
    // Read from the installed preset, so the test holds in a pruned app with either preset.
    const memoryToolNames = Object.keys(
      (
        await withMemory(memory, {
          sessionId: "probe",
          userId: botId,
          groupId: ownerId,
        })
      ).tools,
    ).filter((name) => name !== "update_soul");
    expect(memoryToolNames.length).toBeGreaterThan(0);
    expect(names.slice(1, -9)).toEqual(memoryToolNames);
    const [run] = await runs();
    expect(run).toMatchObject({ source: "routine", sourceId: "routine-1" });
  });

  it.each([
    {
      outputFormat: "One line",
      outputChannels: ["telegram" as const],
      has: true,
    },
    { outputFormat: null, outputChannels: ["telegram" as const], has: false },
    { outputFormat: "One line", outputChannels: [], has: false },
  ])(
    "offers deliver_output on a trigger turn only with a format and channels ($outputFormat, $outputChannels)",
    async ({ outputFormat, outputChannels, has }) => {
      const subscription = await db.triggerSubscription.create({
        data: {
          botId,
          composioTriggerId: "ti_1",
          triggerSlug: "GMAIL_NEW_GMAIL_MESSAGE",
          toolkitSlug: "gmail",
          name: "New Gmail message",
          outputFormat,
          outputChannels,
        },
      });
      const { model, deps } = setup([{ text: "Hi" }]);
      const result = await runBotTurn(
        {
          botId,
          messages: [userMessage("u1", "Hi")],
          source: { kind: "trigger", subscriptionId: subscription.id },
        },
        deps,
      );
      await result.finished;
      const names = (model.doStreamCalls[0]?.tools ?? []).map(
        (definition) => definition.name,
      );
      expect(names.includes("deliver_output")).toBe(has);
    },
  );

  it("offers one update_soul, the app's", async () => {
    // OpenClaw brings its own update_soul, so a turn with it would fail on the duplicate if it were kept.
    const stdout = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    const openclawMemory = betterMemory({
      storage: await prismaStorage(db, { dialect: "postgresql" }),
      plugins: [openclaw()],
    });
    stdout.mockRestore();
    const { model, deps } = setup([{ text: "Hi" }], { memory: openclawMemory });
    const result = await runBotTurn(
      { botId, messages: [userMessage("u1", "Hi")], source: chat },
      deps,
    );
    await result.finished;
    expect(await result.failureMessage).toBeNull();
    const soulTools = (model.doStreamCalls[0]?.tools ?? []).filter(
      (definition) => definition.name === "update_soul",
    );
    expect(soulTools).toHaveLength(1);
    expect(JSON.stringify(soulTools[0])).toContain('"color"');
  });
});
