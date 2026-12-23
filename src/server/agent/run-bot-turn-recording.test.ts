import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { runBotTurn } from "~/server/agent/run-bot-turn";
import { rateLimitPolicies } from "~/server/clients/rate-limit";
import { NotFoundError, RateLimitedError } from "~/server/errors";
import { createAgentTest } from "~/server/testing/agent-test";

const agentTest = await createAgentTest();
const { db, botId, ownerId, threadId, chat, setup, userMessage, runs } =
  agentTest;

const generic = "Something on our side failed. Try again in a minute.";

beforeEach(agentTest.seed);

afterEach(() => vi.restoreAllMocks());

afterAll(async () => {
  await agentTest.close();
});

describe("runBotTurn recording", () => {
  it("a reply that cannot be saved still closes its run as failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { deps } = setup([{ text: "Hello" }]);
    vi.spyOn(db.run, "update").mockRejectedValueOnce(new Error("db down"));
    const result = await runBotTurn(
      { botId, messages: [userMessage("u1", "Hi")], source: chat },
      deps,
    );
    await result.finished;
    const [run] = await runs();
    expect(run).toMatchObject({ status: "failed", error: generic });
    expect(run?.finishedAt).toBeInstanceOf(Date);
    const lock = await deps.acquireBotLock({ id: botId, name: "Nova" });
    await lock.release();
  });

  it("a reply that cannot be saved reports a failure message to the caller", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { deps } = setup([{ text: "Hello" }]);
    vi.spyOn(db.run, "update").mockRejectedValueOnce(new Error("db down"));
    const result = await runBotTurn(
      { botId, messages: [userMessage("u1", "Hi")], source: chat },
      deps,
    );
    await result.finished;
    expect(await result.failureMessage).toBe(generic);
  });

  it("a failed turn whose save also fails keeps the turn's own failure message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { deps } = setup([{ text: "Working" }]);
    vi.spyOn(db.run, "update").mockRejectedValueOnce(new Error("db down"));
    const controller = new AbortController();
    controller.abort();
    const result = await runBotTurn(
      {
        botId,
        messages: [userMessage("u1", "Long task")],
        source: chat,
        abortSignal: controller.signal,
      },
      deps,
    );
    await result.finished;
    const stopped = "This reply was stopped before it finished.";
    expect(await result.failureMessage).toBe(stopped);
    const [run] = await runs();
    expect(run).toMatchObject({ status: "failed", error: stopped });
  });

  it("another owner's thread is not found and nothing is written to it", async () => {
    await db.user.create({
      data: { id: "owner-2", name: "Eve", email: "eve@example.com" },
    });
    await db.bot.create({
      data: {
        id: "bot-2",
        ownerId: "owner-2",
        name: "Mallory",
        nameKey: "mallory",
        shape: "ghost",
        palette: "brown",
      },
    });
    await db.thread.create({ data: { id: "thread-2", botId: "bot-2" } });
    const { model, deps } = setup([{ text: "never" }]);
    const error = await runBotTurn(
      {
        botId,
        messages: [userMessage("u1", "Hi")],
        source: { kind: "chat", threadId: "thread-2", channel: "web" },
      },
      deps,
    ).catch((caught: Error) => caught);
    expect(error).toBeInstanceOf(NotFoundError);
    expect(await db.message.count()).toBe(0);
    expect(model.doStreamCalls).toHaveLength(0);
    expect(await runs()).toMatchObject([
      { botId, status: "failed", error: "We couldn't find that conversation." },
    ]);
  });

  it("keeps the original error when recording the failed run fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { deps, limiter } = setup([{ text: "never" }]);
    await Array.from({
      length: rateLimitPolicies["model-step"].limit,
    }).reduce<Promise<void>>(
      (previous) =>
        previous.then(() => limiter.enforceRateLimit("model-step", ownerId)),
      Promise.resolve(),
    );
    vi.spyOn(db.run, "create").mockRejectedValueOnce(new Error("db down"));
    await expect(
      runBotTurn(
        { botId, messages: [userMessage("u1", "Hi")], source: chat },
        deps,
      ),
    ).rejects.toThrow(RateLimitedError);
  });

  it("a failure after the run starts leaves a note in the bot's thread", async () => {
    const { deps } = setup([{ text: "never" }], {
      composioTools: async () => {
        throw new NotFoundError("Gmail connection");
      },
    });
    await expect(
      runBotTurn(
        {
          botId,
          messages: [userMessage("u1", "Check mail")],
          source: { kind: "routine", routineId: "routine-1" },
        },
        deps,
      ),
    ).rejects.toThrow(NotFoundError);
    const [run] = await runs();
    expect(run).toMatchObject({
      status: "failed",
      error: "We couldn't find that Gmail connection.",
    });
    const note = await db.message.findUnique({ where: { id: run?.id } });
    expect(note).toMatchObject({ threadId, botId, role: "assistant" });
    expect(JSON.stringify(note?.parts)).toContain(
      "We couldn't find that Gmail connection.",
    );
  });
});
