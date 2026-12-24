import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { keepFakeChannels } from "~/server/testing/fake-channel-modules";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

vi.mock("~/modules/channels", async () => {
  const { fakeChannelModules } =
    await import("~/server/testing/fake-channel-modules");
  return { channelModules: fakeChannelModules };
});

const testDatabase = await createTestDb();
const { db } = testDatabase;

const tenMinutes = 10 * 60 * 1000;

beforeEach(async () => {
  await testDatabase.reset();
  keepFakeChannels(["imessage", "slack", "telegram"]);
  await db.user.create({
    data: { id: "owner-1", name: "One", email: "one@example.com" },
  });
});
afterAll(async () => {
  await testDatabase.close();
});

describe("channels.telegramLink", () => {
  it("returns a t.me link that carries a new code for the owner", async () => {
    const { url, code } = await createTestCaller({
      db,
      userId: "owner-1",
    }).channels.telegramLink();
    expect(url).toBe(`https://t.me/example_bot?start=${code}`);
    // Telegram's deep-link payload takes at most 64 of A-Z a-z 0-9 _ -.
    expect(code).toMatch(/^[\w-]{16}$/);
    const stored = await db.linkCode.findMany();
    expect(stored).toEqual([
      {
        code,
        ownerId: "owner-1",
        channel: "telegram",
        expiresAt: expect.any(Date),
      },
    ]);
  });

  it("telegramLink codes expire after 10 minutes", async () => {
    const before = Date.now();
    await createTestCaller({ db, userId: "owner-1" }).channels.telegramLink();
    const after = Date.now();
    const { expiresAt } = await db.linkCode.findFirstOrThrow();
    expect(expiresAt.getTime()).toBeGreaterThanOrEqual(before + tenMinutes);
    expect(expiresAt.getTime()).toBeLessThanOrEqual(after + tenMinutes);
  });

  it("makes a different code each time", async () => {
    const caller = createTestCaller({ db, userId: "owner-1" });
    const first = await caller.channels.telegramLink();
    const second = await caller.channels.telegramLink();
    expect(first.url).not.toBe(second.url);
  });

  it("refuses when this app has no Telegram", async () => {
    keepFakeChannels(["slack"]);
    await expect(
      createTestCaller({ db, userId: "owner-1" }).channels.telegramLink(),
    ).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message:
        "Telegram isn't set up for this app. Run python setup.py again from your downloaded Totalbot folder to add it.",
    });
    expect(await db.linkCode.count()).toBe(0);
  });

  it("rejects an anonymous caller", async () => {
    await expect(
      createTestCaller({ db }).channels.telegramLink(),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
