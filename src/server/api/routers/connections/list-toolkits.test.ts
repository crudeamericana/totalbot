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
  await db.user.create({
    data: { id: "owner-1", name: "One", email: "one@example.com" },
  });
});
afterEach(() => fakeComposio.reset());
afterAll(async () => {
  await testDatabase.close();
});

const listToolkits = (input: { search?: string; cursor?: string } = {}) =>
  createTestCaller({ db, userId: "owner-1" }).connections.listToolkits(input);

const page = (items: object[], nextCursor: string | null = null) => ({
  items,
  next_cursor: nextCursor,
  total_items: items.length,
});

describe("connections.listToolkits", () => {
  it("keeps apps Composio can connect, drops slackbot and credential-needing ones", async () => {
    fakeComposio.toolkitsList.mockResolvedValue(
      page([
        fakeComposio.toolkit({ slug: "gmail", name: "Gmail" }),
        fakeComposio.toolkit({
          slug: "weather",
          name: "Weather",
          managed: false,
          noAuth: true,
        }),
        fakeComposio.toolkit({
          slug: "custom",
          name: "Custom",
          managed: false,
        }),
        fakeComposio.toolkit({ slug: "slackbot", name: "Slackbot" }),
      ]),
    );

    const { items } = await listToolkits();

    expect(items.map((item) => item.slug)).toEqual(["gmail", "weather"]);
  });

  it("lists a toolkit carrying Composio's real deprecated object", async () => {
    const gmail = fakeComposio.toolkit({ slug: "gmail", name: "Gmail" });
    expect(gmail.deprecated).toEqual({ toolkitId: expect.any(String) });
    fakeComposio.toolkitsList.mockResolvedValue(page([gmail]));

    const { items } = await listToolkits();

    expect(items.map((item) => item.slug)).toEqual(["gmail"]);
  });

  it("hides Composio's own internal toolkit", async () => {
    fakeComposio.toolkitsList.mockResolvedValue(
      page([
        fakeComposio.toolkit({
          slug: "composio",
          name: "Composio",
          noAuth: true,
          managed: false,
        }),
        fakeComposio.toolkit({ slug: "gmail", name: "Gmail" }),
      ]),
    );

    const { items } = await listToolkits();

    expect(items.map((item) => item.slug)).toEqual(["gmail"]);
  });

  it("passes search and cursor through and returns next_cursor", async () => {
    fakeComposio.toolkitsList.mockResolvedValue(
      page([fakeComposio.toolkit({ slug: "gmail", name: "Gmail" })], "next-1"),
    );

    const result = await listToolkits({ search: " mail ", cursor: "c-1" });

    expect(fakeComposio.toolkitsList).toHaveBeenCalledWith({
      search: "mail",
      cursor: "c-1",
      limit: 48,
      sort_by: "usage",
      type: "native",
    });
    expect(result.nextCursor).toBe("next-1");
  });

  it("uses the first category", async () => {
    fakeComposio.toolkitsList.mockResolvedValue(
      page([fakeComposio.toolkit({ slug: "gmail", name: "Gmail" })]),
    );

    const { items } = await listToolkits();

    expect(items[0]).toEqual({
      slug: "gmail",
      name: "Gmail",
      logoUrl: "https://logos.example/gmail.png",
      category: "Productivity",
      noAuth: false,
    });
  });

  it("marks an app that needs no sign-in", async () => {
    fakeComposio.toolkitsList.mockResolvedValue(
      page([
        fakeComposio.toolkit({
          slug: "hackernews",
          name: "Hacker News",
          managed: false,
          noAuth: true,
        }),
        fakeComposio.toolkit({ slug: "gmail", name: "Gmail" }),
      ]),
    );

    const { items } = await listToolkits();

    expect(items.map((item) => [item.slug, item.noAuth])).toEqual([
      ["hackernews", true],
      ["gmail", false],
    ]);
  });

  it("drops a logo that is not a URL and still lists the rest", async () => {
    const withLogo = (slug: string, logo: string) => {
      const toolkit = fakeComposio.toolkit({ slug, name: slug });
      return { ...toolkit, meta: { ...toolkit.meta, logo } };
    };
    fakeComposio.toolkitsList.mockResolvedValue(
      page([
        withLogo("empty", ""),
        withLogo("broken", "not a url"),
        fakeComposio.toolkit({ slug: "gmail", name: "Gmail" }),
      ]),
    );

    const { items } = await listToolkits();

    expect(items.map((item) => [item.slug, item.logoUrl])).toEqual([
      ["empty", undefined],
      ["broken", undefined],
      ["gmail", "https://logos.example/gmail.png"],
    ]);
  });

  it("requires a session", async () => {
    await expect(
      createTestCaller({ db }).connections.listToolkits({}),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("maps a Composio failure to ComposioUnavailableError", async () => {
    fakeComposio.toolkitsList.mockRejectedValue(new Error("boom"));

    await expect(listToolkits()).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      message: new ComposioUnavailableError().userMessage,
    });
  });
});
