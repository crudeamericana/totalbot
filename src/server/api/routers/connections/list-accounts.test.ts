import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { ComposioUnavailableError } from "~/server/composio/errors";
import { fakeComposio } from "~/server/testing/fake-composio";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

vi.mock("~/server/clients/composio", async () => {
  const { fakeComposio: fake } = await import("~/server/testing/fake-composio");
  return { composioClient: fake.client };
});

const testDatabase = await createTestDb();
const { db } = testDatabase;

beforeEach(async () => {
  await testDatabase.reset();
  await db.user.createMany({
    data: [
      { id: "owner-1", name: "One", email: "one@example.com" },
      { id: "owner-2", name: "Two", email: "two@example.com" },
    ],
  });
});
afterEach(() => fakeComposio.reset());
afterAll(async () => {
  await testDatabase.close();
});

const listAccounts = () =>
  createTestCaller({ db, userId: "owner-1" }).connections.listAccounts();

const accountsPage = (items: object[], nextCursor?: string) => ({
  items,
  nextCursor,
  totalPages: 1,
});

const customServer = (
  ownerId: string,
  toolkitSlug: string,
  name: string,
  authScheme: "NO_AUTH" | "API_KEY" | "DCR_OAUTH" = "NO_AUTH",
) => ({
  ownerId,
  toolkitSlug,
  name,
  url: "https://mcp.example/mcp",
  authScheme,
});

const gmailAccount = (id: string, createdAt: string) =>
  fakeComposio.account({ id, toolkit: "gmail", status: "ACTIVE", createdAt });

describe("connections.listAccounts", () => {
  it("lists the caller's accounts grouped by app", async () => {
    fakeComposio.listAccounts.mockResolvedValue(
      accountsPage([
        gmailAccount("a1", "2026-12-01T00:00:00Z"),
        fakeComposio.account({
          id: "g1",
          toolkit: "github",
          status: "EXPIRED",
          createdAt: "2026-12-02T00:00:00Z",
          alias: "work",
        }),
        gmailAccount("a2", "2026-12-03T00:00:00Z"),
      ]),
    );
    fakeComposio.toolkitsRetrieveMulti.mockResolvedValue({
      items: [
        fakeComposio.toolkit({ slug: "gmail", name: "Gmail" }),
        fakeComposio.toolkit({ slug: "github", name: "GitHub", custom: true }),
      ],
    });

    const { apps } = await listAccounts();

    expect(fakeComposio.listAccounts).toHaveBeenCalledWith(
      expect.objectContaining({ userIds: ["owner-1"] }),
    );
    expect(fakeComposio.toolkitsRetrieveMulti).toHaveBeenCalledWith(
      expect.objectContaining({ toolkits: ["gmail", "github"] }),
    );
    expect(apps).toEqual([
      {
        slug: "github",
        name: "GitHub",
        logoUrl: "https://logos.example/github.png",
        // Only the caller's own servers are custom, whatever Composio calls the toolkit.
        custom: false,
        noAuth: false,
        accounts: [
          { id: "g1", label: "work", alias: "work", status: "broken" },
        ],
      },
      {
        slug: "gmail",
        name: "Gmail",
        logoUrl: "https://logos.example/gmail.png",
        custom: false,
        noAuth: false,
        accounts: [
          { id: "a1", label: "Gmail 1", status: "active" },
          { id: "a2", label: "Gmail 2", status: "active" },
        ],
      },
    ]);
  });

  it("hides a connect Composio expired unfinished and does not number it", async () => {
    fakeComposio.listAccounts.mockResolvedValue(
      accountsPage([
        fakeComposio.account({
          id: "abandoned",
          toolkit: "gmail",
          status: "EXPIRED",
          statusReason:
            "Authorization was started but not completed within 10 minutes",
          createdAt: "2026-12-01T00:00:00Z",
        }),
        gmailAccount("real", "2026-12-02T00:00:00Z"),
      ]),
    );

    const { apps } = await listAccounts();

    expect(apps[0]?.accounts).toEqual([
      { id: "real", label: "Gmail 1", status: "active" },
    ]);
  });

  it("still shows other expired accounts as broken", async () => {
    fakeComposio.listAccounts.mockResolvedValue(
      accountsPage([
        fakeComposio.account({
          id: "other",
          toolkit: "gmail",
          status: "EXPIRED",
          statusReason: "Token was revoked",
          createdAt: "2026-12-01T00:00:00Z",
        }),
        fakeComposio.account({
          id: "none",
          toolkit: "gmail",
          status: "EXPIRED",
          createdAt: "2026-12-02T00:00:00Z",
        }),
      ]),
    );

    const { apps } = await listAccounts();

    expect(apps[0]?.accounts.map((account) => account.status)).toEqual([
      "broken",
      "broken",
    ]);
  });

  it("reads every page of accounts", async () => {
    fakeComposio.listAccounts
      .mockResolvedValueOnce(
        accountsPage([gmailAccount("a1", "2026-12-01T00:00:00Z")], "page-2"),
      )
      .mockResolvedValueOnce(
        accountsPage([gmailAccount("a2", "2026-12-02T00:00:00Z")]),
      );
    fakeComposio.toolkitsRetrieveMulti.mockResolvedValue({
      items: [fakeComposio.toolkit({ slug: "gmail", name: "Gmail" })],
    });

    const { apps } = await listAccounts();

    expect(apps[0]?.accounts).toHaveLength(2);
    expect(fakeComposio.listAccounts).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: "page-2" }),
    );
  });

  it("never lists slackbot", async () => {
    fakeComposio.listAccounts.mockResolvedValue(
      accountsPage([
        fakeComposio.account({
          id: "s1",
          toolkit: "slackbot",
          status: "ACTIVE",
          createdAt: "2026-12-01T00:00:00Z",
        }),
      ]),
    );

    expect(await listAccounts()).toEqual({ apps: [] });
    expect(fakeComposio.toolkitsRetrieveMulti).not.toHaveBeenCalled();
  });

  it("returns no apps when there are no accounts", async () => {
    fakeComposio.listAccounts.mockResolvedValue(accountsPage([]));

    expect(await listAccounts()).toEqual({ apps: [] });
  });

  it("falls back to the title-cased slug when Composio omits the toolkit", async () => {
    fakeComposio.listAccounts.mockResolvedValue(
      accountsPage([
        fakeComposio.account({
          id: "c1",
          toolkit: "google_calendar",
          status: "ACTIVE",
          createdAt: "2026-12-01T00:00:00Z",
        }),
      ]),
    );

    const { apps } = await listAccounts();

    expect(apps[0]).toMatchObject({
      name: "Google Calendar",
      custom: false,
      accounts: [{ label: "Google Calendar 1" }],
    });
    expect(apps[0]?.logoUrl).toBeUndefined();
  });

  it("includes each of the caller's MCP servers, with accounts or not", async () => {
    await db.customMcpServer.createMany({
      data: [
        customServer("owner-1", "CUSTOM_WIKI_AAAAA", "Wiki"),
        customServer("owner-1", "CUSTOM_DOCS_BBBBB", "Docs"),
        customServer("owner-2", "CUSTOM_THEIRS_CCCCC", "Theirs"),
      ],
    });
    fakeComposio.listAccounts.mockResolvedValue(
      accountsPage([
        fakeComposio.account({
          id: "w1",
          toolkit: "CUSTOM_WIKI_AAAAA",
          status: "ACTIVE",
          createdAt: "2026-12-01T00:00:00Z",
        }),
      ]),
    );
    fakeComposio.toolkitsRetrieveMulti.mockResolvedValue({
      items: [
        fakeComposio.toolkit({
          slug: "CUSTOM_WIKI_AAAAA",
          name: "Composio's name",
          custom: true,
        }),
      ],
    });

    const { apps } = await listAccounts();

    expect(fakeComposio.toolkitsRetrieveMulti).toHaveBeenCalledWith(
      expect.objectContaining({
        toolkits: ["CUSTOM_WIKI_AAAAA", "CUSTOM_DOCS_BBBBB"],
      }),
    );
    expect(apps).toEqual([
      {
        slug: "CUSTOM_DOCS_BBBBB",
        name: "Docs",
        logoUrl: undefined,
        custom: true,
        noAuth: true,
        accounts: [],
      },
      {
        slug: "CUSTOM_WIKI_AAAAA",
        name: "Wiki",
        logoUrl: "https://logos.example/CUSTOM_WIKI_AAAAA.png",
        custom: true,
        noAuth: true,
        accounts: [{ id: "w1", label: "Wiki 1", status: "active" }],
      },
    ]);
  });

  it("marks only the caller's servers added without sign-in as needing none", async () => {
    await db.customMcpServer.createMany({
      data: [
        customServer("owner-1", "CUSTOM_WIKI_AAAAA", "Wiki"),
        customServer("owner-1", "CUSTOM_KEYED_BBBBB", "Keyed", "API_KEY"),
        customServer("owner-1", "CUSTOM_OAUTH_CCCCC", "Signed", "DCR_OAUTH"),
      ],
    });
    fakeComposio.listAccounts.mockResolvedValue(
      accountsPage([gmailAccount("a1", "2026-12-01T00:00:00Z")]),
    );

    const { apps } = await listAccounts();

    expect(apps.map((app) => [app.slug, app.noAuth])).toEqual([
      ["gmail", false],
      ["CUSTOM_KEYED_BBBBB", false],
      ["CUSTOM_OAUTH_CCCCC", false],
      ["CUSTOM_WIKI_AAAAA", true],
    ]);
  });

  it("drops a logo that is not a URL and still lists the rest", async () => {
    fakeComposio.listAccounts.mockResolvedValue(
      accountsPage([
        gmailAccount("a1", "2026-12-01T00:00:00Z"),
        fakeComposio.account({
          id: "g1",
          toolkit: "github",
          status: "ACTIVE",
          createdAt: "2026-12-02T00:00:00Z",
        }),
        fakeComposio.account({
          id: "n1",
          toolkit: "notion",
          status: "ACTIVE",
          createdAt: "2026-12-03T00:00:00Z",
        }),
      ]),
    );
    const withLogo = (slug: string, name: string, logo: string) => {
      const toolkit = fakeComposio.toolkit({ slug, name });
      return { ...toolkit, meta: { ...toolkit.meta, logo } };
    };
    fakeComposio.toolkitsRetrieveMulti.mockResolvedValue({
      items: [
        withLogo("github", "GitHub", ""),
        withLogo("notion", "Notion", "not a url"),
        fakeComposio.toolkit({ slug: "gmail", name: "Gmail" }),
      ],
    });

    const { apps } = await listAccounts();

    expect(apps.map((app) => [app.slug, app.logoUrl])).toEqual([
      ["github", undefined],
      ["gmail", "https://logos.example/gmail.png"],
      ["notion", undefined],
    ]);
  });

  it("maps a Composio failure to ComposioUnavailableError", async () => {
    fakeComposio.listAccounts.mockRejectedValue(new Error("boom"));

    await expect(listAccounts()).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      message: new ComposioUnavailableError().userMessage,
    });
  });
});
