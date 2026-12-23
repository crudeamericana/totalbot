import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSlackComposio as composio } from "~/server/testing/fake-slack-composio";
import { createTestDb } from "~/server/testing/test-db";

vi.mock("~/server/clients/composio", async () => {
  const { fakeSlackComposio } =
    await import("~/server/testing/fake-slack-composio");
  return { composioClient: fakeSlackComposio.client };
});

const { finishSlackConnection } =
  await import("~/server/channels/slack/finish-slack-connection");

const testDatabase = await createTestDb();
const { db } = testDatabase;

beforeEach(async () => {
  await testDatabase.reset();
  composio.reset();
  await db.user.create({
    data: { id: "owner-1", name: "One", email: "one@example.com" },
  });
});
afterAll(async () => {
  await testDatabase.close();
});

// What a concurrent finish of the same connection saves.
const linkWaiting = () =>
  db.channelLink.create({
    data: {
      ownerId: "owner-1",
      channel: "slack",
      externalId: "T0EXAMPLE:pending:ca_new",
      details: {
        channel: "slack",
        connectedAccountId: "ca_new",
        triggerId: "ti_theirs",
        teamId: "T0EXAMPLE",
        slackUserId: null,
        botUserId: "U0BOT",
        teamName: "Example Team",
      },
    },
  });

const finish = () =>
  finishSlackConnection(db, {
    ownerId: "owner-1",
    authConfigId: "ac_example",
    now: new Date(),
  });

describe("finishSlackConnection races and failures", () => {
  it("a concurrent finish for the same connection keeps the winner's link and gives it a code", async () => {
    // The other finish creates its link while this one creates its trigger.
    composio.createTrigger.mockImplementationOnce(async () => {
      await linkWaiting();
      return { triggerId: "ti_new" };
    });
    await expect(finish()).resolves.toMatchObject({
      externalId: "T0EXAMPLE:pending:ca_new",
      details: { connectedAccountId: "ca_new", triggerId: "ti_theirs" },
    });
    expect(composio.deleteTrigger.mock.calls).toEqual([["ti_new"]]);
    expect(composio.deleteAccount).not.toHaveBeenCalled();
    expect(await db.channelLink.count()).toBe(1);
    expect(await db.linkCode.count()).toBe(1);
  });

  it("a concurrent finish that links during the identity read still leaves one trigger", async () => {
    composio.execute.mockImplementationOnce(async () => {
      await linkWaiting();
      return { data: composio.slackAuthTest, error: null, successful: true };
    });
    await finish();
    expect(composio.deleteTrigger.mock.calls).toEqual([["ti_new"]]);
    expect(await db.channelLink.findFirstOrThrow()).toMatchObject({
      details: { triggerId: "ti_theirs" },
    });
  });

  it("deletes the new trigger and keeps the connection when the link write fails", async () => {
    // Removing the owner makes the link's create fail on its foreign key, not a unique index.
    composio.createTrigger.mockImplementationOnce(async () => {
      await db.user.delete({ where: { id: "owner-1" } });
      return { triggerId: "ti_new" };
    });
    await expect(finish()).rejects.toThrow();
    expect(composio.deleteTrigger.mock.calls).toEqual([["ti_new"]]);
    expect(composio.deleteAccount).not.toHaveBeenCalled();
  });

  it("still links when removing the replaced connection fails", async () => {
    await db.channelLink.create({
      data: {
        ownerId: "owner-1",
        channel: "slack",
        externalId: "T0EXAMPLE:U0PERSON",
        details: {
          channel: "slack",
          connectedAccountId: "ca_old",
          triggerId: "ti_old",
          teamId: "T0EXAMPLE",
          slackUserId: "U0PERSON",
          botUserId: "U0BOT",
          teamName: "Example Team",
        },
      },
    });
    composio.deleteAccount.mockRejectedValueOnce(new Error("upstream down"));
    await expect(finish()).resolves.toMatchObject({
      externalId: "T0EXAMPLE:U0PERSON",
      details: { connectedAccountId: "ca_new", slackUserId: "U0PERSON" },
    });
  });
});
