import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { PhotonRequestError } from "~/server/clients/photon/errors";
import { keepFakeChannels } from "~/server/testing/fake-channel-modules";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

const services = vi.hoisted(() => ({
  deleteAccount: vi.fn(async (_id: string) => ({ success: true })),
  deleteTrigger: vi.fn(async (_id: string) => ({ triggerId: "ti_example" })),
  releaseSharedLine: vi.fn(async (_assignmentId: string) => undefined),
}));
vi.mock("~/server/clients/composio", () => ({
  composioClient: () => ({
    connectedAccounts: { delete: services.deleteAccount },
    triggers: { delete: services.deleteTrigger },
  }),
}));
vi.mock("~/server/clients/photon/release-shared-line", () => ({
  releaseSharedLine: services.releaseSharedLine,
}));
vi.mock("~/modules/channels", async () => {
  const { fakeChannelModules } =
    await import("~/server/testing/fake-channel-modules");
  return { channelModules: fakeChannelModules };
});

const testDatabase = await createTestDb();
const { db } = testDatabase;

beforeEach(async () => {
  await testDatabase.reset();
  keepFakeChannels(["imessage", "slack", "telegram"]);
  await db.user.createMany({
    data: [
      { id: "owner-1", name: "One", email: "one@example.com" },
      { id: "owner-2", name: "Two", email: "two@example.com" },
    ],
  });
  await db.channelLink.createMany({
    data: [
      {
        ownerId: "owner-1",
        channel: "slack",
        externalId: "T0EXAMPLE:U0PERSON",
        details: {
          channel: "slack",
          connectedAccountId: "ca_example",
          triggerId: "ti_example",
          teamId: "T0EXAMPLE",
          slackUserId: "U0PERSON",
          botUserId: "U0BOT",
          teamName: "Example Team",
          userName: "Ada",
        },
      },
      {
        ownerId: "owner-1",
        channel: "imessage",
        externalId: "+15550000000",
        details: {
          channel: "imessage",
          assignmentId: "pho_asg_1",
          botNumber: "+15550000001",
        },
      },
      {
        ownerId: "owner-1",
        channel: "telegram",
        externalId: "123456789",
        details: { channel: "telegram", displayName: null },
      },
      {
        ownerId: "owner-2",
        channel: "telegram",
        externalId: "987654321",
        details: { channel: "telegram", displayName: null },
      },
    ],
  });
});
afterEach(() => vi.clearAllMocks());
afterAll(async () => {
  await testDatabase.close();
});

const disconnect = (channel: "slack" | "imessage" | "telegram") =>
  createTestCaller({ db, userId: "owner-1" }).channels.disconnect({ channel });

const ownerChannels = async () =>
  (
    await db.channelLink.findMany({
      where: { ownerId: "owner-1" },
      orderBy: { channel: "asc" },
    })
  ).map((link) => link.channel);

describe("channels.disconnect", () => {
  it("Slack: deletes the trigger and the connection, then the link", async () => {
    await expect(disconnect("slack")).resolves.toEqual({ removed: 1 });
    expect(services.deleteTrigger).toHaveBeenCalledWith("ti_example");
    expect(services.deleteAccount).toHaveBeenCalledWith("ca_example");
    expect(await ownerChannels()).toEqual(["telegram", "imessage"]);
  });

  it("iMessage: releases the shared line, then the link", async () => {
    await expect(disconnect("imessage")).resolves.toEqual({ removed: 1 });
    expect(services.releaseSharedLine).toHaveBeenCalledWith("pho_asg_1");
    expect(await ownerChannels()).toEqual(["telegram", "slack"]);
  });

  it("Telegram: removes only the owner's link", async () => {
    await expect(disconnect("telegram")).resolves.toEqual({ removed: 1 });
    expect(await ownerChannels()).toEqual(["imessage", "slack"]);
    expect(await db.channelLink.count({ where: { ownerId: "owner-2" } })).toBe(
      1,
    );
  });

  it("disconnect keeps the link when the service call fails", async () => {
    services.releaseSharedLine.mockRejectedValueOnce(
      new PhotonRequestError({
        path: "/platforms/imessage/assignments/pho_asg_1",
        status: 500,
        code: null,
      }),
    );
    await expect(disconnect("imessage")).rejects.toMatchObject({
      code: "BAD_GATEWAY",
      message: "Couldn't reach Photon. Try again in a minute.",
    });
    services.deleteAccount.mockRejectedValueOnce(new Error("upstream down"));
    await expect(disconnect("slack")).rejects.toMatchObject({
      code: "BAD_GATEWAY",
      message: "Couldn't reach Slack. Try again in a minute.",
    });
    expect(await ownerChannels()).toEqual(["telegram", "imessage", "slack"]);
  });

  it("treats a Slack connection Composio no longer has as gone", async () => {
    services.deleteTrigger.mockRejectedValueOnce(
      Object.assign(new Error("not found"), { status: 404 }),
    );
    services.deleteAccount.mockRejectedValueOnce(
      Object.assign(new Error("not found"), { status: 404 }),
    );
    await expect(disconnect("slack")).resolves.toEqual({ removed: 1 });
  });

  it("removes nothing when the channel isn't connected", async () => {
    await db.channelLink.deleteMany({ where: { channel: "slack" } });
    await expect(disconnect("slack")).resolves.toEqual({ removed: 0 });
    expect(services.deleteAccount).not.toHaveBeenCalled();
  });

  it("rejects an anonymous caller", async () => {
    await expect(
      createTestCaller({ db }).channels.disconnect({ channel: "telegram" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
