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
  settingUpStreamId,
  stopRequestKey,
} from "~/server/channels/_utils/web-chat-keys";
import {
  loadWebChat,
  resumeWebTurn,
  startWebTurn,
  stopWebTurn,
} from "~/server/channels/web-chat";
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

describe("web chat turns", () => {
  it("a Stop followed at once by a busy second message still stops the first turn", async () => {
    const hold = deferred();
    const chat = webChat([{ text: "Working", hold: hold.promise }]);
    // Slow polling, so the second POST lands before the first turn looks at the flag.
    const deps = { ...chat.deps, stopPollMilliseconds: 300 };
    const first = await startWebTurn(
      { ownerId, botId, threadId, message: userMessage("u1", "Long task") },
      deps,
    );
    await vi.waitFor(() =>
      expect(chat.redis.entries.has(activeStreamKey(threadId))).toBe(true),
    );

    await stopWebTurn({ ownerId, threadId }, deps);
    const second = await startWebTurn(
      { ownerId, botId, threadId, message: userMessage("u2", "Next") },
      deps,
    );
    expect(await replyText(second)).toBe(
      "Nova is still working on your last message.",
    );
    expect(chat.redis.entries.has(stopRequestKey(threadId))).toBe(true);

    await vi.waitFor(() =>
      expect(chat.redis.entries.has(stopRequestKey(threadId))).toBe(false),
    );
    hold.resolve();
    await first.text();
    await chat.settled();
    expect(await runs()).toMatchObject([
      { status: "failed", error: "This reply was stopped before it finished." },
    ]);
  });

  it("a Stop that lands after the turn's last check is cleared when the turn ends", async () => {
    const hold = deferred();
    const chat = webChat([{ text: "Done", hold: hold.promise }]);
    const deps = { ...chat.deps, stopPollMilliseconds: 60_000 };
    const response = await startWebTurn(
      { ownerId, botId, threadId, message: userMessage("u1", "Hi") },
      deps,
    );
    await stopWebTurn({ ownerId, threadId }, deps);
    hold.resolve();
    expect(await replyText(response)).toBe("Done");
    await chat.settled();
    expect(await runs()).toMatchObject([{ status: "succeeded" }]);
    expect(chat.redis.entries.has(stopRequestKey(threadId))).toBe(false);
  });

  it("a stale stop flag from an earlier turn never stops the next one", async () => {
    const { deps, redis, settled } = webChat([{ text: "Hello" }]);
    await redis.store.setWithExpiry(stopRequestKey(threadId), "stop", 30_000);
    const response = await startWebTurn(
      { ownerId, botId, threadId, message: userMessage("u1", "Hi") },
      deps,
    );
    expect(await replyText(response)).toBe("Hello");
    await settled();
    expect(await runs()).toMatchObject([{ status: "succeeded" }]);
  });

  it("the failure reply of a turn that cannot start is marked as a note", async () => {
    const { agent, deps } = webChat([{ text: "never" }]);
    const lock = await agent.acquireBotLock({ id: botId, name: "Nova" });
    const response = await startWebTurn(
      { ownerId, botId, threadId, message: userMessage("u1", "Hi") },
      deps,
    );
    await response.text();
    await lock.release();
    const reply = await db.message.findFirst({
      where: { threadId, role: "assistant" },
    });
    expect(reply?.metadata).toEqual({ failureNote: true });
  });

  it("a busy reply to a resent message id is a new note, not the earlier reply", async () => {
    const first = webChat([{ text: "Hello" }]);
    await (
      await startWebTurn(
        { ownerId, botId, threadId, message: userMessage("u1", "Hi") },
        first.deps,
      )
    ).text();
    await first.settled();
    const [earlier] = await runs();

    const { agent, deps } = webChat([{ text: "never" }]);
    const lock = await agent.acquireBotLock({ id: botId, name: "Nova" });
    const response = await startWebTurn(
      { ownerId, botId, threadId, message: userMessage("u1", "Hi") },
      deps,
    );
    const chunks = chunksOf(await response.text());
    await lock.release();
    const replyId = chunks.find((chunk) => chunk.type === "start")?.messageId;
    expect(replyId).not.toBe(earlier?.id);
    expect(
      await db.message.findUnique({ where: { id: replyId ?? "" } }),
    ).toMatchObject({ metadata: { failureNote: true } });
  });

  it("a busy reply never takes the id of a reply the running turn just saved", async () => {
    const { agent, deps } = webChat([{ text: "never" }]);
    const lock = await agent.acquireBotLock({ id: botId, name: "Nova" });
    // The running turn's reply, saved while this message was being handled.
    await db.message.create({
      data: {
        id: "running-reply",
        threadId,
        botId,
        role: "assistant",
        parts: [{ type: "text", text: "Done with the first one" }],
        createdAt: new Date(Date.now() + 60_000),
      },
    });
    const response = await startWebTurn(
      { ownerId, botId, threadId, message: userMessage("u2", "Next") },
      deps,
    );
    const chunks = chunksOf(await response.text());
    await lock.release();
    const replyId = chunks.find((chunk) => chunk.type === "start")?.messageId;
    expect(replyId).not.toBe("running-reply");
    expect(
      await db.message.findUnique({ where: { id: replyId ?? "" } }),
    ).toMatchObject({ metadata: { failureNote: true } });
  });

  it("a turn that fails after it started reuses the note it saved under its run", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { deps } = webChat([{ text: "never" }], {
      composioTools: () => Promise.reject(new Error("composio down")),
    });
    const response = await startWebTurn(
      { ownerId, botId, threadId, message: userMessage("u1", "Hi") },
      deps,
    );
    const chunks = chunksOf(await response.text());
    const [run] = await runs();
    expect(chunks.find((chunk) => chunk.type === "start")?.messageId).toBe(
      run?.id,
    );
    expect(
      await db.message.count({ where: { threadId, role: "assistant" } }),
    ).toBe(1);
  });

  it("a reload while the turn sets up answers at once, then resumes the turn's stream", async () => {
    const hold = deferred();
    const midReply = deferred();
    const settingUp = vi.fn();
    const { deps, redis, settled } = webChat(
      [{ text: "Done.", hold: midReply.promise }],
      {
        composioTools: async () => {
          settingUp();
          await hold.promise;
          return {};
        },
      },
    );
    const created = vi.spyOn(deps.streams, "createNewResumableStream");
    const resumed = vi.spyOn(deps.streams, "resumeExistingStream");
    const starting = startWebTurn(
      { ownerId, botId, threadId, message: userMessage("u1", "Long task") },
      deps,
    );
    await vi.waitFor(() => expect(settingUp).toHaveBeenCalled());
    expect(redis.entries.get(activeStreamKey(threadId))?.value).toBe(
      settingUpStreamId,
    );
    const reload = await resumeWebTurn({ ownerId, threadId }, deps);
    expect(reload.status).toBe(200);
    expect(resumed).not.toHaveBeenCalled();
    const reader = reload.body?.getReader();
    if (reader === undefined) throw new Error("resume has no body");
    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toBe(": setting up\n\n");

    hold.resolve();
    await vi.waitFor(() =>
      expect(resumed).toHaveBeenCalledWith(created.mock.calls[0]?.[0]),
    );
    midReply.resolve();
    expect(await replyText(await starting)).toBe("Done.");
    await settled();
    while (!(await reader.read()).done);
    expect(redis.entries.has(activeStreamKey(threadId))).toBe(false);
  });

  it("a turn that fails during setup leaves no reload waiting for it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { deps, redis } = webChat([{ text: "never" }], {
      composioTools: () => Promise.reject(new Error("composio down")),
    });
    await (
      await startWebTurn(
        { ownerId, botId, threadId, message: userMessage("u1", "Hi") },
        deps,
      )
    ).text();
    expect(redis.entries.has(activeStreamKey(threadId))).toBe(false);
    expect((await resumeWebTurn({ ownerId, threadId }, deps)).status).toBe(204);
  });

  it("the chat page loads only the last 50 messages, oldest first", async () => {
    await db.message.createMany({
      data: Array.from({ length: 60 }, (_, index) => ({
        id: `m${index}`,
        threadId,
        role: index % 2 === 0 ? "user" : "assistant",
        parts: [{ type: "text", text: `message ${index}` }],
        createdAt: new Date(Date.UTC(2026, 11, 13, 9, 0, index)),
      })),
    });
    const chat = await loadWebChat({ ownerId, botId }, { db });
    expect(chat?.bot).toEqual({
      id: botId,
      name: "Nova",
      palette: "teal",
      shape: "ghost",
      isMain: false,
    });
    expect(chat?.messages).toHaveLength(50);
    expect(chat?.messages[0]?.id).toBe("m10");
    expect(chat?.messages.at(-1)?.id).toBe("m59");
  });

  it("web chat's Redis keys start with botstack:", () => {
    expect(activeStreamKey("t")).toBe("botstack:web-chat:active-stream:t");
    expect(stopRequestKey("t")).toBe("botstack:web-chat:stop:t");
  });
});
