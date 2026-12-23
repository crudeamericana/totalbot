import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { composioSessionConfig } from "~/server/composio/session-config";
import { fakeComposio } from "~/server/testing/fake-composio";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

vi.mock("~/env", () => ({
  env: { BETTER_AUTH_URL: "https://app.example" },
}));
vi.mock("~/server/clients/composio", async () => {
  const { fakeComposio: fake } = await import("~/server/testing/fake-composio");
  return { composioClient: fake.client };
});

const testDatabase = await createTestDb();
const { db } = testDatabase;

beforeEach(async () => {
  await testDatabase.reset();
  await db.user.create({
    data: { id: "owner-1", name: "One", email: "one@example.com" },
  });
  fakeComposio.toolkitsRetrieveMulti.mockResolvedValue({
    items: [fakeComposio.toolkit({ slug: "gmail", name: "Gmail" })],
  });
});
afterEach(() => fakeComposio.reset());
afterAll(async () => {
  await testDatabase.close();
});

const connect = (input: {
  toolkit: string;
  returnTo: string;
  replaceAccountId?: string;
}) => createTestCaller({ db, userId: "owner-1" }).connections.connect(input);

const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();

const gmail = (
  id: string,
  status: "ACTIVE" | "INITIATED" | "EXPIRED" = "ACTIVE",
  createdAt = minutesAgo(1000),
  statusReason?: string,
) =>
  fakeComposio.account({
    id,
    toolkit: "gmail",
    status,
    createdAt,
    statusReason,
  });

const hasAccounts = (...items: object[]) =>
  fakeComposio.listAccounts.mockResolvedValue({ items, totalPages: 1 });

describe("connections.connect", () => {
  it("opens Composio's page through the session with the callback", async () => {
    hasAccounts();

    const result = await connect({
      toolkit: "gmail",
      returnTo: "/connections",
    });

    expect(result).toEqual({ redirectUrl: "https://connect.example/link" });
    expect(fakeComposio.createSession).toHaveBeenCalledWith(
      "owner-1",
      composioSessionConfig(),
    );
    expect(fakeComposio.authorize).toHaveBeenCalledWith("gmail", {
      callbackUrl: "https://app.example/connections?connected=gmail",
    });
  });

  it("carries the account being replaced in the callback", async () => {
    hasAccounts(gmail("old", "EXPIRED"));

    await connect({
      toolkit: "gmail",
      returnTo: "/connections",
      replaceAccountId: "old",
    });

    expect(fakeComposio.authorize).toHaveBeenCalledWith("gmail", {
      callbackUrl:
        "https://app.example/connections?connected=gmail&replace=old",
    });
  });

  it("refuses a sixth account", async () => {
    hasAccounts(
      gmail("a1"),
      gmail("a2"),
      gmail("a3"),
      gmail("a4", "EXPIRED"),
      gmail("a5"),
    );

    await expect(
      connect({ toolkit: "gmail", returnTo: "/connections" }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "You can connect up to 5 Gmail accounts. Remove one first.",
    });
    expect(fakeComposio.authorize).not.toHaveBeenCalled();
  });

  it("lets a Reconnect past the limit", async () => {
    hasAccounts(
      gmail("a1"),
      gmail("a2"),
      gmail("a3"),
      gmail("a4"),
      gmail("a5", "EXPIRED"),
    );

    await connect({
      toolkit: "gmail",
      returnTo: "/connections",
      replaceAccountId: "a5",
    });

    expect(fakeComposio.authorize).toHaveBeenCalledTimes(1);
  });

  it("connect deletes stale connecting accounts and does not count them", async () => {
    hasAccounts(
      gmail("a1"),
      gmail("a2"),
      gmail("a3"),
      gmail("a4"),
      gmail("stale-1", "INITIATED", minutesAgo(11)),
      gmail("stale-2", "INITIATED", minutesAgo(30)),
      gmail("fresh", "INITIATED", minutesAgo(2)),
    );

    await connect({ toolkit: "gmail", returnTo: "/connections" });

    expect(fakeComposio.deleteAccount.mock.calls).toEqual([
      ["stale-1"],
      ["stale-2"],
    ]);
    expect(fakeComposio.authorize).toHaveBeenCalledTimes(1);
  });

  it("connect deletes expired unfinished connects and does not count them", async () => {
    hasAccounts(
      gmail("a1"),
      gmail("a2"),
      gmail("a3"),
      gmail("a4"),
      gmail(
        "expired-unfinished",
        "EXPIRED",
        minutesAgo(5),
        "Authorization was started but not completed within 10 minutes",
      ),
    );

    await connect({ toolkit: "gmail", returnTo: "/connections" });

    expect(fakeComposio.deleteAccount.mock.calls).toEqual([
      ["expired-unfinished"],
    ]);
    expect(fakeComposio.authorize).toHaveBeenCalledTimes(1);
  });

  it("connect refuses a returnTo outside the app", async () => {
    hasAccounts();

    for (const returnTo of [
      "//evil.example",
      "https://evil.example",
      "/bots/../connections",
      "/connections/../../x",
      "/bots/abc",
    ]) {
      await expect(
        connect({ toolkit: "gmail", returnTo }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    expect(fakeComposio.authorize).not.toHaveBeenCalled();
  });

  it("accepts a bot page as returnTo", async () => {
    hasAccounts();
    const botPath = "/bots/clxyz0123456789abcdefghij";

    await connect({ toolkit: "gmail", returnTo: botPath });

    expect(fakeComposio.authorize).toHaveBeenCalledWith("gmail", {
      callbackUrl: `https://app.example${botPath}?connected=gmail`,
    });
  });

  it("refuses to replace an account that is not the caller's", async () => {
    hasAccounts(gmail("mine"));

    await expect(
      connect({
        toolkit: "gmail",
        returnTo: "/connections",
        replaceAccountId: "someone-elses",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(fakeComposio.authorize).not.toHaveBeenCalled();
  });

  it("refuses to replace an account that is not broken", async () => {
    hasAccounts(gmail("fine"), gmail("pending", "INITIATED", minutesAgo(1)));

    for (const replaceAccountId of ["fine", "pending"]) {
      await expect(
        connect({
          toolkit: "gmail",
          returnTo: "/connections",
          replaceAccountId,
        }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    expect(fakeComposio.authorize).not.toHaveBeenCalled();
  });

  it("refuses a custom server that is not the caller's", async () => {
    hasAccounts();
    await db.user.create({
      data: { id: "owner-2", name: "Two", email: "two@example.com" },
    });
    await db.customMcpServer.create({
      data: {
        ownerId: "owner-2",
        toolkitSlug: "CUSTOM_WIKI_AB12C",
        name: "Wiki",
        url: "https://mcp.example/mcp",
        authScheme: "API_KEY",
      },
    });

    for (const toolkit of ["CUSTOM_WIKI_AB12C", "custom_unknown"]) {
      await expect(
        connect({ toolkit, returnTo: "/connections" }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    expect(fakeComposio.authorize).not.toHaveBeenCalled();
  });

  it("connects the caller's own custom server", async () => {
    hasAccounts();
    await db.customMcpServer.create({
      data: {
        ownerId: "owner-1",
        toolkitSlug: "CUSTOM_WIKI_AB12C",
        name: "Wiki",
        url: "https://mcp.example/mcp",
        authScheme: "API_KEY",
      },
    });

    await connect({ toolkit: "custom_wiki_ab12c", returnTo: "/connections" });

    expect(fakeComposio.authorize).toHaveBeenCalledTimes(1);
  });

  it("refuses slackbot", async () => {
    hasAccounts();

    await expect(
      connect({ toolkit: "slackbot", returnTo: "/connections" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(fakeComposio.authorize).not.toHaveBeenCalled();
  });

  it("refuses to replace an account of another app", async () => {
    hasAccounts(
      fakeComposio.account({
        id: "gh",
        toolkit: "github",
        status: "EXPIRED",
        createdAt: minutesAgo(1000),
      }),
    );

    await expect(
      connect({
        toolkit: "gmail",
        returnTo: "/connections",
        replaceAccountId: "gh",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("says an app that needs no sign-in is ready, when Composio refuses to authorize it", async () => {
    hasAccounts();
    fakeComposio.toolkitsRetrieveMulti.mockResolvedValue({
      items: [
        fakeComposio.toolkit({ slug: "hackernews", name: "Hacker News" }),
      ],
    });
    fakeComposio.authorize.mockRejectedValue(
      fakeComposio.noAuthRefusal("hackernews"),
    );

    await expect(
      connect({ toolkit: "hackernews", returnTo: "/connections" }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Hacker News needs no sign-in. Your bots can already use it.",
    });
  });

  it("still says Composio is unreachable for any other refusal", async () => {
    hasAccounts();
    fakeComposio.authorize.mockRejectedValue(
      Object.assign(new Error("400"), {
        status: 400,
        error: { error: { message: "Bad toolkit", code: 4000 } },
      }),
    );

    await expect(
      connect({ toolkit: "gmail", returnTo: "/connections" }),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});
