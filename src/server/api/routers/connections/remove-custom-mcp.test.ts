import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  AccountNotFoundError,
  ComposioUnavailableError,
} from "~/server/composio/errors";
import { fakeComposio } from "~/server/testing/fake-composio";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

vi.mock("~/server/clients/composio", async () => {
  const { fakeComposio: fake } = await import("~/server/testing/fake-composio");
  return { composioClient: fake.client };
});

const testDatabase = await createTestDb();
const { db } = testDatabase;

const server = (ownerId: string, toolkitSlug: string) => ({
  ownerId,
  toolkitSlug,
  name: "Wiki",
  url: "https://mcp.example/mcp",
  authScheme: "NO_AUTH" as const,
});

beforeEach(async () => {
  await testDatabase.reset();
  await db.user.createMany({
    data: [
      { id: "owner-1", name: "One", email: "one@example.com" },
      { id: "owner-2", name: "Two", email: "two@example.com" },
    ],
  });
  await db.customMcpServer.createMany({
    data: [
      server("owner-1", "CUSTOM_MINE_AAAAA"),
      server("owner-2", "CUSTOM_THEIRS_BBBBB"),
    ],
  });
});
afterEach(() => fakeComposio.reset());
afterAll(async () => {
  await testDatabase.close();
});

const removeCustomMcp = (slug: string) =>
  createTestCaller({ db, userId: "owner-1" }).connections.removeCustomMcp({
    slug,
  });

const slugs = async () =>
  (await db.customMcpServer.findMany({ orderBy: { toolkitSlug: "asc" } })).map(
    (row) => row.toolkitSlug,
  );

describe("connections.removeCustomMcp", () => {
  it("deletes the Composio toolkit first, then the row", async () => {
    const rowsWhenComposioDeleted: string[][] = [];
    fakeComposio.deleteCustomToolkit.mockImplementation(async (slug) => {
      rowsWhenComposioDeleted.push(await slugs());
      return {
        slug,
        deleted: true,
        revokeJobIds: [],
        authConfigsDeleted: 1,
        connectedAccountsDeleted: 1,
      };
    });

    expect(await removeCustomMcp("CUSTOM_MINE_AAAAA")).toEqual({ ok: true });

    expect(fakeComposio.deleteCustomToolkit).toHaveBeenCalledWith(
      "CUSTOM_MINE_AAAAA",
    );
    expect(rowsWhenComposioDeleted).toEqual([
      ["CUSTOM_MINE_AAAAA", "CUSTOM_THEIRS_BBBBB"],
    ]);
    expect(await slugs()).toEqual(["CUSTOM_THEIRS_BBBBB"]);
  });

  it("refuses another owner's server and calls nothing", async () => {
    await expect(removeCustomMcp("CUSTOM_THEIRS_BBBBB")).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: new AccountNotFoundError().userMessage,
    });

    expect(fakeComposio.deleteCustomToolkit).not.toHaveBeenCalled();
    expect(await slugs()).toEqual(["CUSTOM_MINE_AAAAA", "CUSTOM_THEIRS_BBBBB"]);
  });

  it("removes the row when Composio has already deleted the toolkit", async () => {
    fakeComposio.deleteCustomToolkit.mockRejectedValue(
      Object.assign(new Error("not found"), { status: 404 }),
    );

    expect(await removeCustomMcp("CUSTOM_MINE_AAAAA")).toEqual({ ok: true });
    expect(await slugs()).toEqual(["CUSTOM_THEIRS_BBBBB"]);
  });

  it("keeps the row when Composio fails, so removing can be retried", async () => {
    fakeComposio.deleteCustomToolkit.mockRejectedValue(new Error("boom"));

    await expect(removeCustomMcp("CUSTOM_MINE_AAAAA")).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      message: new ComposioUnavailableError().userMessage,
    });
    expect(await slugs()).toEqual(["CUSTOM_MINE_AAAAA", "CUSTOM_THEIRS_BBBBB"]);
  });
});
