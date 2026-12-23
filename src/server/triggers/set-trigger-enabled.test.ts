import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError } from "~/server/errors";
import { TriggerSwitchFailedError } from "~/server/triggers/errors";
import { setTriggerEnabled } from "~/server/triggers/set-trigger-enabled";
import { createTestDb } from "~/server/testing/test-db";

const composio = vi.hoisted(() => ({
  enable: vi.fn(async (_id: string) => ({})),
  disable: vi.fn(async (_id: string) => ({})),
}));
vi.mock("~/server/clients/composio", () => ({
  composioClient: () => ({ triggers: composio }),
}));

const testDatabase = await createTestDb();
const { db } = testDatabase;

const switchInput = (enabled: boolean, ownerId = "owner-1") => ({
  subscriptionId: "sub-1",
  ownerId,
  enabled,
});

beforeEach(async () => {
  await testDatabase.reset();
  composio.enable.mockReset();
  composio.disable.mockReset();
  await db.user.create({
    data: { id: "owner-1", name: "One", email: "one@example.com" },
  });
  await db.bot.create({
    data: {
      id: "bot-1",
      ownerId: "owner-1",
      name: "Nova",
      nameKey: "nova",
      palette: "teal",
      shape: "ghost",
      isMain: true,
    },
  });
  await db.triggerSubscription.create({
    data: {
      id: "sub-1",
      botId: "bot-1",
      composioTriggerId: "ti_1",
      triggerSlug: "GMAIL_NEW_GMAIL_MESSAGE",
      toolkitSlug: "gmail",
      name: "New Gmail message",
    },
  });
});

afterAll(async () => {
  await testDatabase.close();
});

describe("setTriggerEnabled", () => {
  it("disables in Composio, then the row", async () => {
    const result = await setTriggerEnabled(db, switchInput(false));
    expect(composio.disable).toHaveBeenCalledWith("ti_1");
    expect(result.enabled).toBe(false);
    const row = await db.triggerSubscription.findUniqueOrThrow({
      where: { id: "sub-1" },
    });
    expect(row.enabled).toBe(false);
  });

  it("enables a disabled trigger", async () => {
    await db.triggerSubscription.update({
      where: { id: "sub-1" },
      data: { enabled: false },
    });
    const result = await setTriggerEnabled(db, switchInput(true));
    expect(composio.enable).toHaveBeenCalledWith("ti_1");
    expect(result.enabled).toBe(true);
  });

  it("makes no Composio call when the state is unchanged", async () => {
    await setTriggerEnabled(db, switchInput(true));
    expect(composio.enable).not.toHaveBeenCalled();
    expect(composio.disable).not.toHaveBeenCalled();
  });

  it("leaves the row alone when Composio fails", async () => {
    composio.disable.mockRejectedValue(new Error("boom"));
    const failure = await setTriggerEnabled(db, switchInput(false)).catch(
      (error: Error) => error,
    );
    expect(failure).toBeInstanceOf(TriggerSwitchFailedError);
    expect(failure).toMatchObject({
      userMessage: "Couldn't switch New Gmail message. Try again.",
    });
    const row = await db.triggerSubscription.findUniqueOrThrow({
      where: { id: "sub-1" },
    });
    expect(row.enabled).toBe(true);
  });

  it("does not find another owner's trigger", async () => {
    await expect(
      setTriggerEnabled(db, switchInput(false, "owner-2")),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(composio.disable).not.toHaveBeenCalled();
  });
});
