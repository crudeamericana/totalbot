import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { tool } from "ai";
import { z } from "zod";
import { runBotTurn } from "~/server/agent/run-bot-turn";
import { rateLimitPolicies } from "~/server/clients/rate-limit";
import { BotBusyError, NotFoundError, RateLimitedError } from "~/server/errors";
import { createAgentTest } from "~/server/testing/agent-test";

const agentTest = await createAgentTest();
const { db, botId, ownerId, chat, setup, userMessage, runs } = agentTest;

beforeEach(agentTest.seed);

afterEach(() => vi.restoreAllMocks());

afterAll(async () => {
  await agentTest.close();
});

const deferred = () => {
  const handlers = { resolve: () => {} };
  const promise = new Promise<void>((resolve) => {
    handlers.resolve = resolve;
  });
  return { promise, resolve: () => handlers.resolve() };
};

describe("runBotTurn failures", () => {
  it("rejects a concurrent turn with BotBusyError, records no Run for it and charges nothing", async () => {
    const hold = deferred();
    const { deps } = setup([
      { text: "Working", hold: hold.promise },
      { text: "Done now" },
    ]);
    const charges = vi.spyOn(deps, "enforceRateLimit");
    const first = await runBotTurn(
      { botId, messages: [userMessage("u1", "Long task")], source: chat },
      deps,
    );
    const onClaimed = vi.fn();
    const error = await runBotTurn(
      {
        botId,
        messages: [userMessage("u2", "Hurry")],
        source: chat,
        onClaimed,
      },
      deps,
    ).catch((caught: Error) => caught);
    expect(error).toBeInstanceOf(BotBusyError);
    expect(error).toMatchObject({
      userMessage: "Nova is still working on your last message.",
    });
    expect(onClaimed).not.toHaveBeenCalled();
    expect(charges).toHaveBeenCalledTimes(1);
    expect(await runs()).toMatchObject([{ status: "running" }]);

    hold.resolve();
    await first.finished;
    const third = await runBotTurn(
      { botId, messages: [userMessage("u3", "Now?")], source: chat, onClaimed },
      deps,
    );
    expect(onClaimed).toHaveBeenCalledOnce();
    expect(await third.text).toBe("Done now");
    await third.finished;
  });

  it("charges one model-step per model step", async () => {
    const { deps } = setup(
      [{ toolCall: { toolName: "noop", input: "{}" } }, { text: "Done" }],
      {
        composioTools: async () => ({
          noop: tool({
            description: "Does nothing",
            inputSchema: z.object({}),
            execute: async () => "ok",
          }),
        }),
      },
    );
    const charges = vi.spyOn(deps, "enforceRateLimit");
    const turn = await runBotTurn(
      { botId, messages: [userMessage("u1", "Hi")], source: chat },
      deps,
    );
    await turn.finished;
    expect(charges.mock.calls).toEqual([
      ["model-step", ownerId],
      ["model-step", ownerId],
    ]);
  });

  it("a limit hit mid-turn ends the turn with the rate-limit copy and frees the bot", async () => {
    const { model, deps, limiter } = setup(
      [{ toolCall: { toolName: "noop", input: "{}" } }, { text: "never" }],
      {
        composioTools: async () => ({
          noop: tool({
            description: "Does nothing",
            inputSchema: z.object({}),
            execute: async () => "ok",
          }),
        }),
      },
    );
    await Array.from({
      length: rateLimitPolicies["model-step"].limit - 1,
    }).reduce<Promise<void>>(
      (previous) =>
        previous.then(() => limiter.enforceRateLimit("model-step", ownerId)),
      Promise.resolve(),
    );
    const turn = await runBotTurn(
      { botId, messages: [userMessage("u1", "Hi")], source: chat },
      deps,
    );
    await turn.consumeStream();
    await turn.finished;
    const copy =
      /^You've hit the limit for now\. Try again in about \d+ minutes\.$/;
    expect(await turn.failureMessage).toMatch(copy);
    expect(model.doStreamCalls).toHaveLength(1);
    const [run] = await runs();
    expect(run).toMatchObject({
      status: "failed",
      error: expect.stringMatching(copy),
    });
    const lock = await deps.acquireBotLock({ id: botId, name: "Nova" });
    await lock.release();
  });

  it("rate limited turn throws RateLimitedError and records a failed run", async () => {
    const { model, deps, limiter } = setup([{ text: "never" }]);
    await Array.from({
      length: rateLimitPolicies["model-step"].limit,
    }).reduce<Promise<void>>(
      (previous) =>
        previous.then(() => limiter.enforceRateLimit("model-step", ownerId)),
      Promise.resolve(),
    );
    const error = await runBotTurn(
      { botId, messages: [userMessage("u1", "Hi")], source: chat },
      deps,
    ).catch((caught: Error) => caught);
    expect(error).toBeInstanceOf(RateLimitedError);
    const [run] = await runs();
    expect(run).toMatchObject({
      status: "failed",
      error: expect.stringMatching(
        /^You've hit the limit for now\. Try again in about \d+ minutes\.$/,
      ),
    });
    expect(model.doStreamCalls).toHaveLength(0);
    expect(await db.message.count()).toBe(0);
  });

  it("a model error mid-stream fails the run with a human message and frees the bot", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const { deps } = setup([
      { text: "Let me", error: new Error("provider exploded: key sk-secret") },
    ]);
    const result = await runBotTurn(
      { botId, messages: [userMessage("u1", "Hi")], source: chat },
      deps,
    );
    await result.consumeStream();
    await result.finished;
    const [run] = await runs();
    expect(run).toMatchObject({
      status: "failed",
      error: "Something on our side failed. Try again in a minute.",
    });
    const stored = JSON.stringify(await db.message.findMany());
    expect(stored).not.toContain("sk-secret");
    expect(stored).toContain(
      "Something on our side failed. Try again in a minute.",
    );
    expect(await result.failureMessage).toBe(
      "Something on our side failed. Try again in a minute.",
    );
    expect(consoleError).toHaveBeenCalled();
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain("sk-secret");
    const lock = await deps.acquireBotLock({ id: botId, name: "Nova" });
    await lock.release();
  });

  it("a stopped turn records why and frees the bot", async () => {
    const hold = deferred();
    const { deps } = setup([{ text: "Working", hold: hold.promise }]);
    const controller = new AbortController();
    const result = await runBotTurn(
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
    await result.finished;
    const [run] = await runs();
    expect(run).toMatchObject({
      status: "failed",
      error: "This reply was stopped before it finished.",
    });
    const lock = await deps.acquireBotLock({ id: botId, name: "Nova" });
    await lock.release();
  });

  it("throws NotFoundError for a missing bot and records no run", async () => {
    const { deps } = setup([{ text: "never" }]);
    await expect(
      runBotTurn(
        { botId: "missing", messages: [userMessage("u1", "Hi")], source: chat },
        deps,
      ),
    ).rejects.toThrow(NotFoundError);
    expect(await runs()).toEqual([]);
  });
});
