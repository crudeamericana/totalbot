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

const rename = (accountId: string, alias: string) =>
  createTestCaller({ db, userId: "owner-1" }).connections.rename({
    accountId,
    alias,
  });

describe("connections.rename", () => {
  it("sets the trimmed alias", async () => {
    owns(gmail("mine"));

    expect(await rename("mine", "  work ")).toEqual({ ok: true });

    expect(fakeComposio.updateAccount).toHaveBeenCalledWith("mine", {
      alias: "work",
    });
  });

  it("refuses an account that is not the caller's and calls nothing", async () => {
    owns(gmail("mine"));

    await expect(rename("someone-elses", "work")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(fakeComposio.updateAccount).not.toHaveBeenCalled();
  });

  it("maps a taken alias to AliasTakenError", async () => {
    owns(gmail("mine"), gmail("other", "Work"));

    await expect(rename("mine", " work ")).rejects.toMatchObject({
      code: "CONFLICT",
      message: "You already have a Gmail account called work.",
    });
    expect(fakeComposio.updateAccount).not.toHaveBeenCalled();
  });

  it("lets an account keep its own alias", async () => {
    owns(gmail("mine", "work"));

    await rename("mine", "Work");

    expect(fakeComposio.updateAccount).toHaveBeenCalledWith("mine", {
      alias: "Work",
    });
  });

  it("ignores the same alias on another app", async () => {
    owns(
      gmail("mine"),
      fakeComposio.account({
        id: "gh",
        toolkit: "github",
        status: "ACTIVE",
        createdAt: "2026-01-01T00:00:00.000Z",
        alias: "work",
      }),
    );

    await rename("mine", "work");

    expect(fakeComposio.updateAccount).toHaveBeenCalledTimes(1);
  });

  it("clears the alias with an empty name and skips the uniqueness check", async () => {
    owns(gmail("mine", "work"), gmail("other", ""));

    await rename("mine", "  ");

    expect(fakeComposio.updateAccount).toHaveBeenCalledWith("mine", {
      alias: "",
    });
    expect(fakeComposio.toolkitsRetrieveMulti).not.toHaveBeenCalled();
  });

  it("refuses an alias over 40 characters", async () => {
    owns(gmail("mine"));

    await expect(rename("mine", "x".repeat(41))).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });
});
