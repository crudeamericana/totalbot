import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  activeStreamKey,
  stopRequestKey,
} from "~/server/channels/_utils/web-chat-keys";
import {
  resumeWebTurn,
  startWebTurn,
  stopWebTurn,
} from "~/server/channels/web-chat";
import { NotFoundError } from "~/server/errors";
import { chunksOf, replyText } from "~/server/testing/sse-chunks";
import { createWebChatTest } from "~/server/testing/web-chat-test";

const webChatTest = await createWebChatTest();
const { db, botId, ownerId, threadId, userMessage, runs, webChat, deferred } =
  webChatTest;

beforeEach(webChatTest.seed);

afterEach(() => vi.restoreAllMocks());

afterAll(async () => {
  await webChatTest.close();
});

describe("web chat", () => {
  it("rejects a bot the caller doesn't own with 404 and userMessage", async () => {
    const { model, deps } = webChat([{ text: "never" }]);
    const response = await startWebTurn(
      {
        ownerId: "owner-2",
        botId,
        threadId,
        message: userMessage("u1", "Hi"),
      },
      deps,
    );
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("We couldn't find that bot.");
    expect(model.doStreamCalls).toHaveLength(0);
    expect(await db.message.count()).toBe(0);
  });

  it("resume returns 204 when no stream is active", async () => {
    const { deps } = webChat([]);
    const response = await resumeWebTurn({ ownerId, threadId }, deps);
    expect(response.status).toBe(204);
  });

  it("the first message creates an owner-scoped thread with the chat's id and streams the reply", async () => {
    await db.thread.deleteMany({ where: { botId } });
    const { deps, redis, settled } = webChat([{ text: "Hello Riley" }]);
    const response = await startWebTurn(
      {
        ownerId,
        botId,
        threadId: "chat-new",
        message: userMessage("u1", "Hi"),
      },
      deps,
    );
    expect(response.status).toBe(200);
    expect(await replyText(response)).toBe("Hello Riley");
    await settled();
    expect(
      await db.thread.findUnique({ where: { id: "chat-new" } }),
    ).toMatchObject({
      id: "chat-new",
      botId,
    });
    const [run] = await runs();
    const messages = await db.message.findMany({
      where: { threadId: "chat-new" },
      orderBy: { createdAt: "asc" },
    });
    expect(messages.map(({ id, role }) => ({ id, role }))).toEqual([
      { id: "u1", role: "user" },
      { id: run?.id, role: "assistant" },
    ]);
    expect(redis.entries.has(activeStreamKey("chat-new"))).toBe(false);
  });

  it("another owner's thread id is a 404 for start, resume and stop", async () => {
    const { model, deps } = webChat([{ text: "never" }]);
    const started = await startWebTurn(
      {
        ownerId,
        botId,
        threadId: "thread-2",
        message: userMessage("u1", "Hi"),
      },
      deps,
    );
    expect(started.status).toBe(404);
    expect(await started.text()).toBe("We couldn't find that conversation.");
    const resumed = await resumeWebTurn(
      { ownerId, threadId: "thread-2" },
      deps,
    );
    expect(resumed.status).toBe(404);
    await expect(
      stopWebTurn({ ownerId, threadId: "thread-2" }, deps),
    ).rejects.toThrow(NotFoundError);
    expect(model.doStreamCalls).toHaveLength(0);
    expect(await db.message.count()).toBe(0);
  });

  it("a turn that cannot start answers with its userMessage as an assistant reply", async () => {
    const { model, agent, deps } = webChat([{ text: "never" }]);
    const lock = await agent.acquireBotLock({ id: botId, name: "Nova" });
    const response = await startWebTurn(
      { ownerId, botId, threadId, message: userMessage("u1", "Hi") },
      deps,
    );
    await lock.release();
    expect(response.status).toBe(200);
    const chunks = chunksOf(await response.text());
    const text = chunks.map((chunk) => chunk.delta ?? "").join("");
    expect(text).toBe("Nova is still working on your last message.");
    expect(model.doStreamCalls).toHaveLength(0);
    // Both the user's message and the failure reply are kept, so a reload still shows them.
    const messages = await db.message.findMany({
      where: { threadId },
      orderBy: { createdAt: "asc" },
    });
    expect(messages.map(({ id, role }) => ({ id, role }))).toEqual([
      { id: "u1", role: "user" },
      {
        id: chunks.find((chunk) => chunk.type === "start")?.messageId,
        role: "assistant",
      },
    ]);
    expect(JSON.stringify(messages[1]?.parts)).toContain(text);
  });

  it("Stop sets the thread's flag and the running turn aborts on its next poll", async () => {
    const hold = deferred();
    const { deps, redis, settled } = webChat([
      { text: "Working", hold: hold.promise },
    ]);
    const response = await startWebTurn(
      { ownerId, botId, threadId, message: userMessage("u1", "Long task") },
      deps,
    );
    await vi.waitFor(() =>
      expect(redis.entries.has(activeStreamKey(threadId))).toBe(true),
    );
    const resumed = await resumeWebTurn({ ownerId, threadId }, deps);
    expect(resumed.status).toBe(200);
    await resumed.body?.cancel();

    await stopWebTurn({ ownerId, threadId }, deps);
    expect(redis.entries.has(stopRequestKey(threadId))).toBe(true);
    // The poll removes the flag as it aborts.
    await vi.waitFor(() =>
      expect(redis.entries.has(stopRequestKey(threadId))).toBe(false),
    );
    hold.resolve();
    await response.text();
    await settled();
    const [run] = await runs();
    expect(run).toMatchObject({
      status: "failed",
      error: "This reply was stopped before it finished.",
    });
    expect(redis.entries.has(activeStreamKey(threadId))).toBe(false);
  });

  it("a Stop pressed while the turn is still setting up aborts it and frees the bot", async () => {
    const hold = deferred();
    const settingUp = vi.fn();
    const { agent, deps, redis, settled } = webChat([{ text: "never" }], {
      composioTools: async () => {
        settingUp();
        await hold.promise;
        return {};
      },
    });
    const starting = startWebTurn(
      { ownerId, botId, threadId, message: userMessage("u1", "Long task") },
      deps,
    );
    await vi.waitFor(() => expect(settingUp).toHaveBeenCalled());
    await stopWebTurn({ ownerId, threadId }, deps);
    await vi.waitFor(() =>
      expect(redis.entries.has(stopRequestKey(threadId))).toBe(false),
    );
    hold.resolve();
    await (await starting).text();
    await settled();
    const [run] = await runs();
    expect(run).toMatchObject({
      status: "failed",
      error: "This reply was stopped before it finished.",
    });
    expect(
      JSON.stringify(
        (await db.message.findUnique({ where: { id: run?.id } }))?.parts,
      ),
    ).toContain("This reply was stopped before it finished.");
    const lock = await agent.acquireBotLock({ id: botId, name: "Nova" });
    await lock.release();
  });

  it("a mid-stream model error reaches the browser only as the generic userMessage", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { deps, settled } = webChat([
      { text: "partial", error: new Error("provider secret sk-test-123") },
    ]);
    const response = await startWebTurn(
      { ownerId, botId, threadId, message: userMessage("u1", "Hi") },
      deps,
    );
    const body = await response.text();
    await settled();
    const errors = chunksOf(body).filter((chunk) => chunk.type === "error");
    expect(errors.map((chunk) => chunk.errorText)).toEqual([
      "Something on our side failed. Try again in a minute.",
    ]);
    expect(body).not.toContain("sk-test-123");
  });

  it("a failure that is not an Error still answers with the generic userMessage", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { deps } = webChat([{ text: "never" }]);
    vi.spyOn(db.bot, "findFirst").mockRejectedValueOnce("socket closed");
    const response = await startWebTurn(
      { ownerId, botId, threadId, message: userMessage("u1", "Hi") },
      deps,
    );
    expect(response.status).toBe(500);
    expect(await response.text()).toBe(
      "Something on our side failed. Try again in a minute.",
    );
  });

  it("a message id already used in another thread is saved under a fresh id", async () => {
    await db.message.create({
      data: { id: "dup", threadId: "thread-2", role: "user", parts: [] },
    });
    const { deps, settled } = webChat([{ text: "Hello" }]);
    const response = await startWebTurn(
      { ownerId, botId, threadId, message: userMessage("dup", "Mine") },
      deps,
    );
    await response.text();
    await settled();
    const mine = await db.message.findFirst({
      where: { threadId, role: "user" },
    });
    expect(mine?.id).not.toBe("dup");
    expect(JSON.stringify(mine?.parts)).toContain("Mine");
    expect(await db.message.findUnique({ where: { id: "dup" } })).toMatchObject(
      { threadId: "thread-2", parts: [] },
    );
  });
});
