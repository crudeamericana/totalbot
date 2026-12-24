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
import { mailAction } from "./service";
import { seal, unseal } from "./vault";
import { input } from "./contract";
import type { MailProvider } from "./provider";
const secret = "test-only-secret-length-at-least-32";
const key = "am_synthetic_never_real_123456";
const inbox = "qa@agentmail.to";
describe("private AgentMail connection", () => {
  let t: Awaited<ReturnType<typeof createTestDb>>;
  let p: MailProvider;
  beforeAll(async () => {
    t = await createTestDb();
  }, 60000);
  beforeEach(async () => {
    await t.reset();
    for (const id of ["alpha", "beta"])
      await t.db.user.create({
        data: { id, name: id, email: id + "@example.test" },
      });
    p = {
      verify: vi.fn(async () => ({ inbox_id: inbox, email: inbox })),
      read: vi.fn(async () => ({
        messages: [
          {
            message_id: "msg",
            inbox_id: inbox,
            from: "sender@example.test",
            subject: "Hello",
            timestamp: "2026-12-24T12:00:00Z",
            preview: "PRIVATE BODY",
            headers: { secret: "PRIVATE" },
          },
        ],
      })),
    };
  });
  afterAll(async () => {
    await t?.close();
  });
  it("verifies one inbox, encrypts key using authenticated owner/inbox binding, filters messages", async () => {
    const conn = await mailAction(t.db, p, secret, "alpha", {
      action: "connect",
      key,
      inbox,
    });
    expect(conn).toMatchObject({ connection: { email: inbox } });
    expect(JSON.stringify(conn)).not.toContain(key);
    expect(p.verify).toHaveBeenCalledExactlyOnceWith(inbox, key);
    expect(p.read).not.toHaveBeenCalled();
    const stored = await t.db.zipbotAgentMail.findUniqueOrThrow({
      where: { ownerId: "alpha" },
    });
    expect(stored.sealedKey).not.toContain(key);
    expect(unseal(secret, "alpha", inbox, stored.sealedKey)).toBe(key);
    expect(() => unseal(secret, "beta", inbox, stored.sealedKey)).toThrow();
    expect(() =>
      unseal(secret, "alpha", "other@agentmail.to", stored.sealedKey),
    ).toThrow();
    expect(() => unseal("wrong", "alpha", inbox, stored.sealedKey)).toThrow();
    expect(
      await mailAction(t.db, p, secret, "beta", { action: "status" }),
    ).toEqual({ connection: null });
    await expect(
      mailAction(t.db, p, secret, "beta", { action: "read" }),
    ).rejects.toThrow();
    const read = await mailAction(t.db, p, secret, "alpha", { action: "read" });
    expect(read).toEqual({
      messages: [
        {
          id: "msg",
          from: "sender@example.test",
          subject: "Hello",
          timestamp: "2026-12-24T12:00:00Z",
        },
      ],
    });
    expect(p.read).toHaveBeenCalledExactlyOnceWith(inbox, key);
    await expect(
      mailAction(t.db, p, secret, "alpha", { action: "read" }),
    ).rejects.toThrow();
    expect(p.read).toHaveBeenCalledTimes(1);
    await expect(
      mailAction(t.db, p, secret, "alpha", { action: "connect", key, inbox }),
    ).rejects.toThrow();
    expect(
      await mailAction(t.db, p, secret, "alpha", { action: "disconnect" }),
    ).toEqual({ connection: null });
    expect(
      await t.db.zipbotAgentMail.findUnique({ where: { ownerId: "alpha" } }),
    ).toBeNull();
  });
  it("never allows other API actions, wrong inbox, or tampered credentials", async () => {
    expect(input.safeParse({ action: "send", key, inbox }).success).toBe(false);
    expect(input.safeParse({ action: "read", inbox }).success).toBe(false);
    p.verify = vi.fn(async () => ({
      inbox_id: "other@agentmail.to",
      email: "other@agentmail.to",
    }));
    await expect(
      mailAction(t.db, p, secret, "alpha", { action: "connect", key, inbox }),
    ).rejects.toThrow();
    expect(await t.db.zipbotAgentMail.count()).toBe(0);
    p.verify = vi.fn(async () => ({ inbox_id: inbox, email: inbox }));
    await mailAction(t.db, p, secret, "alpha", {
      action: "connect",
      key,
      inbox,
    });
    p.read = vi.fn(async () => ({
      messages: [
        {
          message_id: "m",
          inbox_id: "other@agentmail.to",
          from: "x",
          timestamp: "2026-12-24T12:00:00Z",
        },
      ],
    }));
    await expect(
      mailAction(t.db, p, secret, "alpha", { action: "read" }),
    ).rejects.toThrow();
    expect(seal(secret, "alpha", inbox, key)).not.toBe(
      seal(secret, "alpha", inbox, key),
    );
  });
});
