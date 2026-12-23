import type { UIMessage } from "ai";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { modelInputMessageLimit } from "~/server/agent/model-input";
import { runBotTurn } from "~/server/agent/run-bot-turn";
import { createAgentTest } from "~/server/testing/agent-test";

const agentTest = await createAgentTest();
const { db, botId, threadId, chat, setup, userMessage } = agentTest;

beforeEach(agentTest.seed);

afterEach(() => vi.restoreAllMocks());

afterAll(async () => {
  await agentTest.close();
});

const textMessage = (
  id: string,
  role: "user" | "assistant",
  texts: string[],
  metadata?: { failureNote: true },
): UIMessage => ({
  id,
  role,
  parts: texts.map((text) => ({ type: "text", text })),
  metadata,
});

// The conversation the model saw on its first call, without the system prompt.
const promptOf = (
  model: ReturnType<typeof setup>["model"],
): { role: string; text: string }[] =>
  (model.doStreamCalls[0]?.prompt ?? [])
    .filter((message) => message.role !== "system")
    .map((message) => ({
      role: message.role,
      text: JSON.stringify(message.content),
    }));

describe("runBotTurn history", () => {
  it(`sends the model only the last ${modelInputMessageLimit} messages, starting at a user message`, async () => {
    expect(modelInputMessageLimit).toBe(50);
    const history = Array.from({ length: 61 }, (_, index) =>
      textMessage(`m${index}`, index % 2 === 0 ? "user" : "assistant", [
        `message number ${index}`,
      ]),
    );
    const { model, deps } = setup([{ text: "Hi" }]);
    const turn = await runBotTurn(
      { botId, messages: history, source: chat },
      deps,
    );
    await turn.finished;
    const prompt = promptOf(model);
    expect(prompt).toHaveLength(49);
    expect(prompt[0]).toMatchObject({ role: "user" });
    expect(prompt[0]?.text).toContain("message number 12");
    expect(JSON.stringify(prompt)).not.toContain("message number 11");
    expect(prompt.at(-1)?.text).toContain("message number 60");
  });

  it("persists only the new user message, not the history it was sent with", async () => {
    const { deps } = setup([{ text: "Hello" }]);
    const turn = await runBotTurn(
      {
        botId,
        messages: [
          textMessage("h1", "user", ["older"]),
          textMessage("h2", "assistant", ["older reply"]),
          userMessage("u2", "New"),
        ],
        source: chat,
      },
      deps,
    );
    await turn.finished;
    const saved = await db.message.findMany({
      where: { threadId },
      orderBy: { createdAt: "asc" },
    });
    expect(saved.map(({ id }) => id)).toEqual(["u2", turn.runId]);
  });

  it("never sends failure or stop notes to the model, but keeps the reply they follow", async () => {
    const { model, deps } = setup([{ text: "Sure" }]);
    const turn = await runBotTurn(
      {
        botId,
        messages: [
          userMessage("u1", "Write a poem"),
          textMessage(
            "a1",
            "assistant",
            ["Roses are red", "This reply was stopped before it finished."],
            { failureNote: true },
          ),
          userMessage("u2", "Hurry"),
          textMessage(
            "a2",
            "assistant",
            ["Nova is still working on your last message."],
            { failureNote: true },
          ),
          userMessage("u3", "Go on"),
        ],
        source: chat,
      },
      deps,
    );
    await turn.finished;
    const prompt = JSON.stringify(promptOf(model));
    expect(prompt).toContain("Roses are red");
    expect(prompt).not.toContain("stopped before it finished");
    expect(prompt).not.toContain("still working");
    expect(promptOf(model).map(({ role }) => role)).toEqual([
      "user",
      "assistant",
      "user",
    ]);
  });

  it("merges user messages left back to back by a busy bot into one model turn", async () => {
    const { model, deps } = setup([{ text: "Both done" }]);
    const turn = await runBotTurn(
      {
        botId,
        messages: [
          userMessage("u1", "Book a table"),
          userMessage("u2", "For two, please"),
        ],
        source: chat,
      },
      deps,
    );
    await turn.finished;
    const prompt = promptOf(model);
    expect(prompt).toHaveLength(1);
    expect(prompt[0]?.role).toBe("user");
    expect(prompt[0]?.text).toContain("Book a table");
    expect(prompt[0]?.text).toContain("For two, please");
  });

  it("marks the note it saves after a failed turn, so later turns can leave it out", async () => {
    const hold: { resolve: () => void } = { resolve: () => undefined };
    const held = new Promise<void>((resolve) => {
      hold.resolve = () => resolve();
    });
    const { deps } = setup([{ text: "Working", hold: held }]);
    const controller = new AbortController();
    const turn = await runBotTurn(
      {
        botId,
        messages: [userMessage("u1", "Long task")],
        source: chat,
        abortSignal: controller.signal,
      },
      deps,
    );
    controller.abort();
    hold.resolve();
    await turn.finished;
    const reply = await db.message.findUnique({ where: { id: turn.runId } });
    expect(reply?.metadata).toEqual({ failureNote: true });
    expect(JSON.stringify(reply?.parts)).toContain(
      "This reply was stopped before it finished.",
    );
  });
});
