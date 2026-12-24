import {
  beforeAll,
  afterAll,
  beforeEach,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { createTestDb } from "~/server/testing/test-db";
import { mailAction } from "~/server/agent-mail/service";
import type { MailDispatchProvider } from "~/server/agent-mail/provider";
import {
  proposeMail,
  decideMail,
  getMail,
  listMail,
  MailDenied,
} from "./service";
import { proposal, ownerInput } from "./contract";
const secret = "synthetic-key-test-never-real-at-least-32";
const readKey = "am_synthetic_read_123456789";
const sendKey = "am_synthetic_send_123456789";
const inbox = "test@agentmail.to",
  allowed = "recipient@example.test";
const bot = { id: "bot-a", ownerId: "alpha" },
  other = { id: "bot-b", ownerId: "beta" };
const message = {
  inbox_id: inbox,
  message_id: "<m@example.test>",
  from: "sender@example.test",
  subject: "Hello",
  timestamp: "2026-12-24T00:00:00Z",
};
const draft = { to: allowed, subject: "Test", text: "Exact text." };
describe("scoped mail approval dispatch", () => {
  let t: Awaited<ReturnType<typeof createTestDb>>, p: MailDispatchProvider;
  const connect = () =>
    mailAction(t.db, p, secret, "alpha", {
      action: "connect",
      inbox,
      key: readKey,
    });
  const enable = () =>
    mailAction(t.db, p, secret, "alpha", {
      action: "enableSend",
      key: sendKey,
      recipients: [allowed],
    });
  const decide = (r: { id: string; digest: string }, approve = true) =>
    decideMail(t.db, p, secret, "alpha", r.id, r.digest, approve);
  beforeAll(async () => {
    t = await createTestDb();
  }, 60000);
  beforeEach(async () => {
    await t.reset();
    for (const b of [bot, other]) {
      await t.db.user.create({
        data: {
          id: b.ownerId,
          name: b.ownerId,
          email: b.ownerId + "@example.test",
        },
      });
      await t.db.bot.create({
        data: {
          ...b,
          name: b.id,
          nameKey: b.id,
          palette: "blue",
          shape: "star",
          isMain: true,
        },
      });
      for (const n of [1, 2, 3, 4, 5])
        await t.db.run.create({
          data: {
            id: b.id + "-" + n,
            botId: b.id,
            source: "chat",
            status: "running",
          },
        });
    }
    p = {
      verify: vi.fn(async () => ({ inbox_id: inbox, email: inbox })),
      read: vi.fn(async () => ({
        messages: [{ ...message, preview: "PRIVATE PREVIEW" }],
      })),
      detail: vi.fn(async () => ({
        ...message,
        extracted_text: "New message text.",
        html: "PRIVATE HTML",
      })),
      send: vi.fn(async () => ({
        message_id: "<sent@example.test>",
        thread_id: "thread",
      })),
    };
    await connect();
  });
  afterAll(async () => {
    await t?.close();
  });
  it("lists only after explicit approval, then binds exact known message read and strips other data", async () => {
    await expect(
      proposeMail(t.db, bot, "bot-a-1", {
        op: "detail",
        messageId: message.message_id,
      }),
    ).rejects.toThrow(MailDenied);
    const list = await proposeMail(t.db, bot, "bot-a-1", { op: "list" });
    expect(p.read).not.toHaveBeenCalled();
    await expect(
      decideMail(t.db, p, secret, "beta", list.id, list.digest, true),
    ).rejects.toThrow(MailDenied);
    await expect(decide({ ...list, digest: "0".repeat(64) })).rejects.toThrow(
      MailDenied,
    );
    expect(p.read).not.toHaveBeenCalled();
    expect(await decide(list)).toEqual({ state: "succeeded" });
    expect(p.read).toHaveBeenCalledExactlyOnceWith(inbox, readKey);
    const result = await getMail(t.db, bot, list.id);
    expect(JSON.stringify(result)).not.toContain("PRIVATE PREVIEW");
    expect(await getMail(t.db, other, list.id)).toBeNull();
    const read = await proposeMail(t.db, bot, "bot-a-2", {
      op: "detail",
      messageId: message.message_id,
    });
    expect(read.payload).toMatchObject({
      op: "detail",
      from: message.from,
      subject: message.subject,
    });
    expect(p.detail).not.toHaveBeenCalled();
    expect(await decide(read)).toEqual({ state: "succeeded" });
    expect(p.detail).toHaveBeenCalledExactlyOnceWith(
      inbox,
      readKey,
      message.message_id,
    );
    const body = await getMail(t.db, bot, read.id);
    expect(body).toMatchObject({
      result: { text: "New message text.", truncated: false },
    });
    expect(JSON.stringify(body)).not.toContain("PRIVATE HTML");
    await mailAction(t.db, p, secret, "alpha", { action: "disconnect" });
    expect(await getMail(t.db, bot, read.id)).toBeNull();
    expect(
      (await listMail(t.db, "alpha")).find((r) => r.id === read.id)?.result,
    ).toBeNull();
  });
  it("does not disclose a message whose sender/subject changed after the owner selected it", async () => {
    const list = await proposeMail(t.db, bot, "bot-a-1", { op: "list" });
    await decide(list);
    const read = await proposeMail(t.db, bot, "bot-a-2", {
      op: "detail",
      messageId: message.message_id,
    });
    p.detail = vi.fn(async () => ({
      ...message,
      from: "other@example.test",
      extracted_text: "PRIVATE UNEXPECTED",
    }));
    expect(await decide(read)).toEqual({ state: "failed" });
    expect(await getMail(t.db, bot, read.id)).toMatchObject({
      state: "failed",
      result: null,
    });
  });
  it("requires sending key and explicit recipient; exact approve once, stable idempotency", async () => {
    await expect(
      proposeMail(t.db, bot, "bot-a-1", { op: "send", draft }),
    ).rejects.toThrow(MailDenied);
    await enable();
    await expect(
      proposeMail(t.db, bot, "bot-a-1", {
        op: "send",
        draft: { ...draft, to: "foreign@example.test" },
      }),
    ).rejects.toThrow(MailDenied);
    const a = await proposeMail(t.db, bot, "bot-a-1", { op: "send", draft });
    expect(a.state).toBe("waiting_approval");
    expect(p.send).not.toHaveBeenCalled();
    expect(
      await proposeMail(t.db, bot, "bot-a-1", { op: "send", draft }),
    ).toMatchObject({ id: a.id });
    const results = await Promise.allSettled([decide(a), decide(a)]);
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(p.send).toHaveBeenCalledExactlyOnceWith(inbox, sendKey, draft, a.id);
    expect(await getMail(t.db, bot, a.id)).toMatchObject({
      state: "succeeded",
      result: { message_id: "<sent@example.test>" },
    });
    expect(
      await proposeMail(t.db, bot, "bot-a-2", { op: "send", draft }),
    ).toMatchObject({ id: a.id });
    await expect(decide(a)).rejects.toThrow(MailDenied);
    expect(p.send).toHaveBeenCalledTimes(1);
  });
  it("rejects tampered payload, expiry, revoked config, malformed recipients, and automation", async () => {
    await enable();
    const a = await proposeMail(t.db, bot, "bot-a-1", { op: "send", draft });
    await t.db.zipbotMailAction.update({
      where: { id: a.id },
      data: { payload: { op: "send", draft: { ...draft, text: "changed" } } },
    });
    await expect(decide(a)).rejects.toThrow(MailDenied);
    const b = await proposeMail(t.db, bot, "bot-a-2", {
      op: "send",
      draft: { ...draft, subject: "another" },
    });
    await mailAction(t.db, p, secret, "alpha", { action: "disableSend" });
    await expect(decide(b)).rejects.toThrow(MailDenied);
    await enable();
    const c = await proposeMail(t.db, bot, "bot-a-3", {
      op: "send",
      draft: { ...draft, subject: "expired" },
    });
    await t.db.zipbotMailAction.update({
      where: { id: c.id },
      data: { expiresAt: new Date(0) },
    });
    await expect(decide(c)).rejects.toThrow(MailDenied);
    await t.db.run.update({
      where: { id: "bot-a-4" },
      data: { source: "routine" },
    });
    await expect(
      proposeMail(t.db, bot, "bot-a-4", { op: "send", draft }),
    ).rejects.toThrow(MailDenied);
    expect(p.send).not.toHaveBeenCalled();
    expect(
      proposal.safeParse({
        op: "send",
        draft: { ...draft, cc: "x@example.test" },
      }).success,
    ).toBe(false);
    expect(
      proposal.safeParse({
        op: "send",
        draft: { ...draft, subject: "hello\nBcc: x@example.test" },
      }).success,
    ).toBe(false);
    expect(
      ownerInput.safeParse({
        action: "decide",
        id: a.id,
        digest: a.digest,
        approve: true,
        ownerId: "beta",
      }).success,
    ).toBe(false);
  });
  it("lost response is unconfirmed; no retry nor duplicate across credential rotation", async () => {
    await enable();
    const a = await proposeMail(t.db, bot, "bot-a-1", { op: "send", draft });
    p.send = vi.fn(async () => {
      throw Error("PRIVATE PROVIDER ERROR");
    });
    expect(await decide(a)).toEqual({ state: "unconfirmed" });
    expect(await getMail(t.db, bot, a.id)).toMatchObject({
      state: "unconfirmed",
      result: null,
    });
    await enable();
    expect(
      await proposeMail(t.db, bot, "bot-a-2", { op: "send", draft }),
    ).toMatchObject({ id: a.id, state: "unconfirmed" });
    await expect(decide(a)).rejects.toThrow(MailDenied);
    expect(p.send).toHaveBeenCalledTimes(1);
  });
});
