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
});
afterEach(() => fakeComposio.reset());
afterAll(async () => {
  await testDatabase.close();
});

const finishConnect = (input: {
  status: "success" | "failed";
  newAccountId?: string;
  replaceAccountId?: string;
}) =>
  createTestCaller({ db, userId: "owner-1" }).connections.finishConnect(input);

const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();

const account = (
  id: string,
  options: {
    toolkit?: string;
    status?: "ACTIVE" | "INITIATED" | "EXPIRED";
    alias?: string;
    createdAt?: string;
  } = {},
) =>
  fakeComposio.account({
    id,
    toolkit: options.toolkit ?? "gmail",
    status: options.status ?? "ACTIVE",
    createdAt: options.createdAt ?? minutesAgo(id === "new" ? 1 : 1000),
    alias: options.alias,
  });

const owns = (...items: object[]) =>
  fakeComposio.listAccounts.mockResolvedValue({ items, totalPages: 1 });

const reconnect = {
  status: "success",
  newAccountId: "new",
  replaceAccountId: "old",
} as const;

const expectNothingChanged = () => {
  expect(fakeComposio.deleteAccount).not.toHaveBeenCalled();
  expect(fakeComposio.updateAccount).not.toHaveBeenCalled();
};

describe("connections.finishConnect", () => {
  it("replaces the old account with the new one and carries the alias", async () => {
    owns(account("old", { status: "EXPIRED", alias: "work" }), account("new"));
    const order: string[] = [];
    fakeComposio.deleteAccount.mockImplementation(async () => {
      order.push("delete");
      return { success: true };
    });
    fakeComposio.updateAccount.mockImplementation(async () => {
      order.push("update");
      return { status: "success" };
    });

    expect(await finishConnect(reconnect)).toEqual({ ok: true });

    expect(fakeComposio.deleteAccount).toHaveBeenCalledWith("old");
    expect(fakeComposio.updateAccount).toHaveBeenCalledWith("new", {
      alias: "work",
    });
    expect(order).toEqual(["delete", "update"]);
  });

  it("deletes the old account without an update when it had no alias", async () => {
    owns(account("old", { status: "EXPIRED" }), account("new"));

    await finishConnect(reconnect);

    expect(fakeComposio.deleteAccount).toHaveBeenCalledWith("old");
    expect(fakeComposio.updateAccount).not.toHaveBeenCalled();
  });

  it("does nothing on failed", async () => {
    owns(account("old", { status: "EXPIRED" }), account("new"));

    expect(await finishConnect({ ...reconnect, status: "failed" })).toEqual({
      ok: true,
    });
    expectNothingChanged();
  });

  it("finishConnect ignores a new account that is not the caller's", async () => {
    owns(account("old", { status: "EXPIRED" }));

    await finishConnect({ ...reconnect, newAccountId: "someone-elses" });

    expectNothingChanged();
  });

  it("ignores a new account of another app", async () => {
    owns(
      account("old", { status: "EXPIRED" }),
      account("new", { toolkit: "github" }),
    );

    await finishConnect(reconnect);

    expectNothingChanged();
  });

  it("ignores a new account that is not active", async () => {
    owns(
      account("old", { status: "EXPIRED" }),
      account("new", { status: "INITIATED" }),
    );

    await finishConnect(reconnect);

    expectNothingChanged();
  });

  it("ignores an old account that is not the caller's", async () => {
    owns(account("new"));

    await finishConnect(reconnect);

    expectNothingChanged();
  });

  it("ignores an old account that is not broken", async () => {
    for (const status of ["ACTIVE", "INITIATED"] as const) {
      owns(account("old", { status, alias: "work" }), account("new"));

      await finishConnect(reconnect);

      expectNothingChanged();
    }
  });

  it("ignores an existing account passed as the new one", async () => {
    owns(
      account("old", { status: "EXPIRED", alias: "work" }),
      account("existing", { createdAt: minutesAgo(500) }),
    );

    await finishConnect({ ...reconnect, newAccountId: "existing" });

    expectNothingChanged();
  });

  it("ignores a new account made over ten minutes ago", async () => {
    owns(
      account("old", { status: "EXPIRED" }),
      account("new", { createdAt: minutesAgo(11) }),
    );

    await finishConnect(reconnect);

    expectNothingChanged();
  });

  it("ignores a new account whose creation date cannot be read", async () => {
    owns(
      account("old", { status: "EXPIRED", alias: "work" }),
      account("new", { createdAt: "not a date" }),
    );

    await finishConnect(reconnect);

    expectNothingChanged();
  });

  it("does nothing when the new account is the old one", async () => {
    owns(account("old"));

    await finishConnect({ ...reconnect, newAccountId: "old" });

    expectNothingChanged();
  });

  it("does nothing without replaceAccountId", async () => {
    owns(account("new"));

    await finishConnect({ status: "success", newAccountId: "new" });

    expectNothingChanged();
    expect(fakeComposio.listAccounts).not.toHaveBeenCalled();
  });

  it("does nothing without newAccountId", async () => {
    owns(account("old", { status: "EXPIRED" }));

    await finishConnect({ status: "success", replaceAccountId: "old" });

    expectNothingChanged();
  });
});
