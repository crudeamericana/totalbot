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

describe("Routine model", () => {
  it("stores the due time and the output settings", async () => {
    const nextRunAt = new Date("2027-01-01T08:00:00.000Z");
    const created = await db.routine.create({
      data: {
        botId: "bot-1",
        name: "Brief",
        cron: "0 8 * * *",
        timezone: "UTC",
        prompt: "Summarize my day",
        nextRunAt,
        outputFormat: "Three bullets",
        outputChannels: ["telegram"],
      },
    });
    const found = await db.routine.findUniqueOrThrow({
      where: { id: created.id },
    });
    expect(found.nextRunAt).toEqual(nextRunAt);
    expect(found.outputFormat).toBe("Three bullets");
    expect(found.outputChannels).toEqual(["telegram"]);
    expect(found.createdAt).toBeInstanceOf(Date);
  });

  it("defaults to no output and no due time", async () => {
    const created = await db.routine.create({
      data: {
        botId: "bot-1",
        name: "Quiet",
        cron: "0 8 * * *",
        timezone: "UTC",
        prompt: "Tidy up",
      },
    });
    expect(created.nextRunAt).toBeNull();
    expect(created.outputFormat).toBeNull();
    expect(created.outputChannels).toEqual([]);
  });
});

describe("messageMetadataSchema", () => {
  it("accepts the routine that produced a message", () => {
    expect(
      messageMetadataSchema.parse({ routine: { id: "r1", name: "Brief" } }),
    ).toEqual({ routine: { id: "r1", name: "Brief" } });
  });
});
