import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { keepFakeChannels } from "~/server/testing/fake-channel-modules";
import { fakeSlackComposio as composio } from "~/server/testing/fake-slack-composio";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

vi.mock("~/server/clients/composio", async () => {
  const { fakeSlackComposio } =
    await import("~/server/testing/fake-slack-composio");
  return { composioClient: fakeSlackComposio.client };
});
vi.mock("~/modules/channels", async () => {
  const { fakeChannelModules } =
    await import("~/server/testing/fake-channel-modules");
  return { channelModules: fakeChannelModules };
});

const testDatabase = await createTestDb();
const { db } = testDatabase;

beforeEach(async () => {
  await testDatabase.reset();
  composio.reset();
  keepFakeChannels(["imessage", "slack", "telegram"]);
  await db.user.createMany({
    data: [
      { id: "owner-1", name: "One", email: "one@example.com" },
      { id: "owner-2", name: "Two", email: "two@example.com" },
    ],
  });
});
afterAll(async () => {
  await testDatabase.close();
});

const linkSlack = (
  ownerId: string,
  connectedAccountId: string,
  options: { slackUserId?: string | null; teamId?: string } = {},
) => {
  const teamId = options.teamId ?? "T0EXAMPLE";
  const slackUserId =
    options.slackUserId === undefined ? "U0PERSON" : options.slackUserId;
  return db.channelLink.create({
    data: {
      ownerId,
      channel: "slack",
      externalId:
        slackUserId === null
          ? `${teamId}:pending:${connectedAccountId}`
          : `${teamId}:${slackUserId}`,
      details: {
        channel: "slack",
        connectedAccountId,
        triggerId: `ti_${connectedAccountId}`,
        teamId,
        slackUserId,
        botUserId: "U0BOT",
        teamName: "Example Team",
        userName: slackUserId === null ? null : "Ada",
      },
    },
  });
};

const addCode = (code: string, expiresInMilliseconds: number) =>
  db.linkCode.create({
    data: {
      code,
      ownerId: "owner-1",
      channel: "slack",
      expiresAt: new Date(Date.now() + expiresInMilliseconds),
    },
  });

const finish = () =>
  createTestCaller({ db, userId: "owner-1" }).channels.finishSlack();
const slackCodes = async () =>
  (await db.linkCode.findMany({ where: { channel: "slack" } })).map(
    (row) => row.code,
  );

describe("channels.finishSlack on reload and reconnect", () => {
  it("a reload of a waiting link keeps its link and its live code", async () => {
    await linkSlack("owner-1", "ca_new", { slackUserId: null });
    await addCode("live_code_000000", 60_000);
    await expect(finish()).resolves.toMatchObject({
      pending: { code: "live_code_000000" },
    });
    expect(composio.createTrigger).not.toHaveBeenCalled();
    expect(composio.execute).not.toHaveBeenCalled();
    expect(await slackCodes()).toEqual(["live_code_000000"]);
  });

  it("a reload of a waiting link whose code expired issues a new one", async () => {
    await linkSlack("owner-1", "ca_new", { slackUserId: null });
    await addCode("old_code_0000000", -1);
    const { pending } = await finish();
    expect(pending?.code).toMatch(/^[\w-]{16}$/);
    expect(await slackCodes()).toEqual([pending?.code]);
  });

  it("a reload of a claimed link is a no-op and shows it connected", async () => {
    await linkSlack("owner-1", "ca_new");
    await expect(finish()).resolves.toEqual({
      id: "slack",
      connected: {
        label: "Ada in Example Team",
        detail:
          "Connected. Invite the bot to a channel with /invite @Composio, then @mention it.",
      },
    });
    expect(composio.createTrigger).not.toHaveBeenCalled();
    expect(await db.linkCode.count()).toBe(0);
  });

  it("a reconnect in the same workspace keeps the claim and replaces the old connection", async () => {
    await linkSlack("owner-1", "ca_old");
    await finish();
    expect(await db.channelLink.findMany()).toMatchObject([
      {
        externalId: "T0EXAMPLE:U0PERSON",
        details: {
          connectedAccountId: "ca_new",
          triggerId: "ti_new",
          slackUserId: "U0PERSON",
          userName: "Ada",
        },
      },
    ]);
    expect(composio.deleteTrigger).toHaveBeenCalledWith("ti_ca_old");
    expect(composio.deleteAccount).toHaveBeenCalledWith("ca_old");
    expect(await db.linkCode.count()).toBe(0);
  });

  it("a reconnect of a waiting link moves it to the new connection with a new code", async () => {
    await linkSlack("owner-1", "ca_old", { slackUserId: null });
    await addCode("old_code_0000000", 60_000);
    const { pending } = await finish();
    expect(await db.channelLink.findMany()).toMatchObject([
      {
        externalId: "T0EXAMPLE:pending:ca_new",
        details: { connectedAccountId: "ca_new", slackUserId: null },
      },
    ]);
    expect(await slackCodes()).toEqual([pending?.code]);
    expect(pending?.code).not.toBe("old_code_0000000");
    expect(composio.deleteAccount).toHaveBeenCalledWith("ca_old");
  });

  it("a connection to another workspace waits for its own code beside the claimed link", async () => {
    await linkSlack("owner-1", "ca_old", { teamId: "T0OTHER" });
    const { pending } = await finish();
    expect(pending?.code).toMatch(/^[\w-]{16}$/);
    const links = await db.channelLink.findMany({
      orderBy: { linkedAt: "asc" },
    });
    expect(links.map((link) => link.externalId)).toEqual([
      "T0OTHER:U0PERSON",
      "T0EXAMPLE:pending:ca_new",
    ]);
    expect(composio.deleteAccount).not.toHaveBeenCalled();
  });

  it("another owner's claimed link in the workspace doesn't block connecting", async () => {
    await linkSlack("owner-2", "ca_theirs");
    await expect(finish()).resolves.toMatchObject({
      pending: { botName: "composio" },
    });
    expect(composio.deleteAccount).not.toHaveBeenCalled();
    expect(await db.channelLink.count()).toBe(2);
  });
});
