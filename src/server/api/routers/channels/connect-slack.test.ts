import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { keepFakeChannels } from "~/server/testing/fake-channel-modules";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

const composio = vi.hoisted(() => {
  vi.stubEnv("BETTER_AUTH_URL", "https://bot.example.com");
  return {
    link: vi.fn(
      async (
        _userId: string,
        _authConfigId: string,
        _options: { callbackUrl: string },
      ): Promise<{ id: string; redirectUrl: string | null }> => ({
        id: "ca_new",
        redirectUrl: "https://connect.composio.dev/link/lk_example",
      }),
    ),
  };
});
vi.mock("~/server/clients/composio", () => ({
  composioClient: () => ({ connectedAccounts: { link: composio.link } }),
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
  await db.user.create({
    data: { id: "owner-1", name: "One", email: "one@example.com" },
  });
});
afterEach(() => vi.clearAllMocks());
afterAll(async () => {
  await testDatabase.close();
});

describe("channels.connectSlack", () => {
  it("returns Composio's link for the owner, back to Settings", async () => {
    const result = await createTestCaller({
      db,
      userId: "owner-1",
    }).channels.connectSlack();
    expect(result).toEqual({
      url: "https://connect.composio.dev/link/lk_example",
    });
    expect(composio.link).toHaveBeenCalledWith("owner-1", "ac_example", {
      callbackUrl: "https://bot.example.com/settings?slack=done",
      allowMultiple: true,
    });
  });

  it("says so when Composio gives no link", async () => {
    composio.link.mockResolvedValueOnce({ id: "ca_new", redirectUrl: null });
    await expect(
      createTestCaller({ db, userId: "owner-1" }).channels.connectSlack(),
    ).rejects.toMatchObject({
      code: "BAD_GATEWAY",
      message: "Couldn't reach Slack. Try again in a minute.",
    });
  });

  it("maps a Composio failure to its sentence", async () => {
    composio.link.mockRejectedValueOnce(new Error("upstream said no"));
    await expect(
      createTestCaller({ db, userId: "owner-1" }).channels.connectSlack(),
    ).rejects.toMatchObject({
      code: "BAD_GATEWAY",
      message: "Couldn't reach Slack. Try again in a minute.",
    });
  });

  it("refuses when this app has no Slack", async () => {
    keepFakeChannels(["telegram"]);
    await expect(
      createTestCaller({ db, userId: "owner-1" }).channels.connectSlack(),
    ).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message:
        "Slack isn't set up for this app. Run python setup.py again from your downloaded Totalbot folder to add it.",
    });
    expect(composio.link).not.toHaveBeenCalled();
  });

  it("rejects an anonymous caller", async () => {
    await expect(
      createTestCaller({ db }).channels.connectSlack(),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
