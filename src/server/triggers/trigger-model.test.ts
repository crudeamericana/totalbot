import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { messageMetadataSchema } from "~/server/agent/message-metadata.schema";
import { createTestDb } from "~/server/testing/test-db";

const testDatabase = await createTestDb();
const { db } = testDatabase;

beforeEach(async () => {
  await testDatabase.reset();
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
});

afterAll(async () => {
  await testDatabase.close();
});

describe("TriggerSubscription model", () => {
  it("stores the name, toolkit and output settings", async () => {
    const created = await db.triggerSubscription.create({
      data: {
        botId: "bot-1",
        composioTriggerId: "ti_1",
        triggerSlug: "GMAIL_NEW_GMAIL_MESSAGE",
        toolkitSlug: "gmail",
        name: "New Gmail message",
        instructions: "Tell me about invoices",
        outputFormat: "One line",
        outputChannels: ["telegram"],
      },
    });
    const found = await db.triggerSubscription.findUniqueOrThrow({
      where: { id: created.id },
    });
    expect(found).toMatchObject({
      toolkitSlug: "gmail",
      name: "New Gmail message",
      instructions: "Tell me about invoices",
      outputFormat: "One line",
      outputChannels: ["telegram"],
      enabled: true,
    });
    expect(found.createdAt).toBeInstanceOf(Date);
  });

  it("defaults to no output channels", async () => {
    const created = await db.triggerSubscription.create({
      data: {
        botId: "bot-1",
        composioTriggerId: "ti_2",
        triggerSlug: "GMAIL_NEW_GMAIL_MESSAGE",
        toolkitSlug: "gmail",
        name: "New Gmail message",
      },
    });
    expect(created.outputChannels).toEqual([]);
    expect(created.outputFormat).toBeNull();
  });

  it("is deleted with its bot", async () => {
    await db.triggerSubscription.create({
      data: {
        botId: "bot-1",
        composioTriggerId: "ti_3",
        triggerSlug: "GMAIL_NEW_GMAIL_MESSAGE",
        toolkitSlug: "gmail",
        name: "New Gmail message",
      },
    });
    await db.bot.delete({ where: { id: "bot-1" } });
    expect(await db.triggerSubscription.count()).toBe(0);
  });
});

describe("messageMetadataSchema", () => {
  it("accepts the trigger that produced a message", () => {
    expect(
      messageMetadataSchema.parse({
        trigger: { id: "t1", name: "New Gmail message" },
      }),
    ).toEqual({ trigger: { id: "t1", name: "New Gmail message" } });
  });
});
