import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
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
  fakeComposio.toolkitsRetrieveMulti.mockResolvedValue({
    items: [fakeComposio.toolkit({ slug: "gmail", name: "Gmail" })],
  });
});
afterEach(() => fakeComposio.reset());
afterAll(async () => {
  await testDatabase.close();
});

const gmail = (id: string, alias?: string) =>
  fakeComposio.account({
    id,
    toolkit: "gmail",
    status: "ACTIVE",
    createdAt: "2026-01-01T00:00:00.000Z",
    alias,
  });

const owns = (...items: object[]) =>
  fakeComposio.listAccounts.mockResolvedValue({ items, totalPages: 1 });

const disconnect = (accountId: string) =>
  createTestCaller({ db, userId: "owner-1" }).connections.disconnect({
    accountId,
  });

describe("connections.disconnect", () => {
  it("deletes the caller's account", async () => {
    owns(gmail("mine"));

    expect(await disconnect("mine")).toEqual({ ok: true });

    expect(fakeComposio.deleteAccount).toHaveBeenCalledWith("mine");
  });

  it("refuses an account that is not the caller's and calls nothing", async () => {
    owns(gmail("mine"));

    await expect(disconnect("someone-elses")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(fakeComposio.deleteAccount).not.toHaveBeenCalled();
  });
});
