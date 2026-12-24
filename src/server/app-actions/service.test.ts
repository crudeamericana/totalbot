import {
  beforeAll,
  afterAll,
  beforeEach,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { createTestDb } from "~/server/testing/test-db";
import { approve, Denied, get, list, propose } from "./service";
import type { Provider } from "./provider";
import { input, request } from "./contract";
const account = {
  id: "gmail-alpha",
  label: "Personal",
  createdAt: "2026-01-01T00:00:00Z",
};
const bot = { id: "alpha-bot", ownerId: "alpha" },
  other = { id: "beta-bot", ownerId: "beta" };
describe("exact app approvals", () => {
  let t: Awaited<ReturnType<typeof createTestDb>>;
  let p: Provider;
  const make = async (run = "run") => {
    const row = await propose(t.db, p, bot, run, {});
    if (!("id" in row)) throw Error("missing request");
    return row;
  };
  beforeAll(async () => {
    t = await createTestDb();
  }, 60000);
  beforeEach(async () => {
    await t.reset();
    for (const b of [bot, other]) {
      await t.db.user.create({
        data: {
          id: b.ownerId,
          name: b.ownerId,
          email: b.ownerId + "@example.test",
        },
      });
      await t.db.bot.create({
        data: {
          ...b,
          name: b.id,
          nameKey: b.id,
          palette: "blue",
          shape: "star",
        },
      });
    }
    p = {
      list: vi.fn(async (owner: string) =>
        owner === "alpha" ? [account] : [],
      ),
      readLabels: vi.fn(async () => ({
        labels: [{ id: "a", name: "Inbox", type: "system", secret: "private" }],
        secret: "private",
      })),
    };
  });
  afterAll(async () => {
    await t?.close();
  });
  it("proposes idempotently; no provider dispatch until exact owner approval; strips extra fields", async () => {
    const row = await make(),
      again = await make();
    expect(again.id).toBe(row.id);
    expect(p.readLabels).not.toHaveBeenCalled();
    expect(await get(t.db, other, row.id)).toBeNull();
    expect(await list(t.db, "beta")).toEqual([]);
    await expect(
      approve(t.db, p, "beta", row.id, row.payloadHash, true),
    ).rejects.toThrow(Denied);
    await expect(
      approve(t.db, p, "alpha", row.id, "0".repeat(64), true),
    ).rejects.toThrow(Denied);
    expect(p.readLabels).not.toHaveBeenCalled();
    expect(
      await approve(t.db, p, "alpha", row.id, row.payloadHash, true),
    ).toEqual({ state: "succeeded" });
    expect(p.readLabels).toHaveBeenCalledExactlyOnceWith("alpha", account.id);
    expect(await get(t.db, bot, row.id)).toMatchObject({
      result: {
        labels: [{ id: "a", name: "Inbox", type: "system" }],
        truncated: false,
      },
    });
    await expect(
      approve(t.db, p, "alpha", row.id, row.payloadHash, true),
    ).rejects.toThrow(Denied);
    expect(p.readLabels).toHaveBeenCalledTimes(1);
  });
  it("requires an explicit account when multiple or none, ignores foreign selection", async () => {
    p.list = vi.fn(async () => [account, { ...account, id: "two" }]);
    expect(await propose(t.db, p, bot, "a", {})).toMatchObject({
      state: "choose_account",
      accounts: [{ id: account.id }, { id: "two" }],
    });
    expect(
      await propose(t.db, p, bot, "a", { accountId: "foreign" }),
    ).toMatchObject({ state: "choose_account" });
    expect(
      await propose(t.db, p, bot, "a", { accountId: "two" }),
    ).toMatchObject({ state: "waiting_approval", accountId: "two" });
    p.list = vi.fn(async () => []);
    expect(await propose(t.db, p, bot, "b", {})).toMatchObject({
      state: "choose_account",
      accounts: [],
    });
    expect(p.readLabels).not.toHaveBeenCalled();
  });
  it("rejects altered fields and unsupported operations", async () => {
    expect(
      request.safeParse({ accountId: account.id, method: "POST" }).success,
    ).toBe(false);
    expect(
      input.safeParse({
        action: "approve",
        id: "a",
        expectedHash: "0".repeat(64),
        approved: true,
        ownerId: "beta",
      }).success,
    ).toBe(false);
    const row = await make();
    await t.db.zipbotAppAction.update({
      where: { id: row.id },
      data: { accountId: "changed" },
    });
    await expect(
      approve(t.db, p, "alpha", row.id, row.payloadHash, true),
    ).rejects.toThrow(Denied);
    expect(p.readLabels).not.toHaveBeenCalled();
  });
  it("rejects, expires, and cannot execute a removed or replaced account", async () => {
    const rejected = await make("reject");
    expect(
      await approve(t.db, p, "alpha", rejected.id, rejected.payloadHash, false),
    ).toEqual({ state: "cancelled" });
    const expired = await make("expire");
    await t.db.zipbotAppAction.update({
      where: { id: expired.id },
      data: { expiresAt: new Date(0) },
    });
    await expect(
      approve(t.db, p, "alpha", expired.id, expired.payloadHash, true),
    ).rejects.toThrow(Denied);
    expect(await list(t.db, "alpha")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: expired.id, state: "cancelled" }),
      ]),
    );
    const removed = await make("removed");
    p.list = vi.fn(async () => []);
    expect(
      await approve(t.db, p, "alpha", removed.id, removed.payloadHash, true),
    ).toEqual({ state: "failed" });
    p.list = vi.fn(async () => [account]);
    const replaced = await make("replaced");
    p.list = vi.fn(async () => [{ ...account, createdAt: "different" }]);
    expect(
      await approve(t.db, p, "alpha", replaced.id, replaced.payloadHash, true),
    ).toEqual({ state: "failed" });
    expect(p.readLabels).not.toHaveBeenCalled();
  });
  it("malformed response fails without retry and provider errors remain private", async () => {
    const row = await make();
    p.readLabels = vi.fn(async () => ({ labels: [{ name: "private" }] }));
    expect(
      await approve(t.db, p, "alpha", row.id, row.payloadHash, true),
    ).toEqual({ state: "failed" });
    expect(await get(t.db, bot, row.id)).toMatchObject({ result: null });
    await expect(
      approve(t.db, p, "alpha", row.id, row.payloadHash, true),
    ).rejects.toThrow(Denied);
    expect(p.readLabels).toHaveBeenCalledTimes(1);
  });
  it("binds Calendar to a stable exact seven-day window, strips extra data and dispatches once", async () => {
    p.readCalendar = vi.fn(async () => ({
      items: [
        {
          id: "event",
          summary: "Synthetic",
          start: { date: "2027-01-01", secret: "hidden" },
          end: { date: "2027-01-02" },
          description: "private",
          attendees: ["private"],
        },
      ],
      nextPageToken: "private token",
    }));
    const row = await propose(
      t.db,
      p,
      bot,
      "calendar",
      {},
      "calendar_list_events",
    );
    if (!("id" in row)) throw Error("missing request");
    expect(row.kind).toBe("calendar_list_events");
    expect(Date.parse(row.windowEnd!) - Date.parse(row.windowStart!)).toBe(
      7 * 86400000,
    );
    expect(
      await propose(t.db, p, bot, "calendar", {}, "calendar_list_events"),
    ).toMatchObject({
      id: row.id,
      payloadHash: row.payloadHash,
      windowStart: row.windowStart,
    });
    expect(p.list).toHaveBeenCalledWith("alpha", "calendar_list_events");
    expect(p.readCalendar).not.toHaveBeenCalled();
    await expect(
      approve(t.db, p, "beta", row.id, row.payloadHash, true),
    ).rejects.toThrow(Denied);
    const r = await approve(t.db, p, "alpha", row.id, row.payloadHash, true);
    expect(r).toEqual({ state: "succeeded" });
    expect(p.readCalendar).toHaveBeenCalledExactlyOnceWith(
      "alpha",
      account.id,
      { windowStart: row.windowStart, windowEnd: row.windowEnd },
    );
    expect(p.readLabels).not.toHaveBeenCalled();
    expect(await get(t.db, bot, row.id)).toMatchObject({
      result: {
        events: [
          {
            id: "event",
            summary: "Synthetic",
            start: { date: "2027-01-01" },
            end: { date: "2027-01-02" },
          },
        ],
        truncated: true,
      },
    });
    const record = await get(t.db, bot, row.id);
    expect(JSON.stringify(record)).not.toContain("private");
    await expect(
      approve(t.db, p, "alpha", row.id, row.payloadHash, true),
    ).rejects.toThrow(Denied);
  });
  it("fails closed if Calendar window changes, or the calendar account is replaced", async () => {
    p.readCalendar = vi.fn(async () => ({ items: [] }));
    const row = await propose(
      t.db,
      p,
      bot,
      "calendar1",
      {},
      "calendar_list_events",
    );
    if (!("id" in row)) throw Error("missing request");
    await t.db.zipbotAppAction.update({
      where: { id: row.id },
      data: {
        windowStart: new Date(
          Date.parse(row.windowStart!) + 1000,
        ).toISOString(),
        windowEnd: new Date(Date.parse(row.windowEnd!) + 1000).toISOString(),
      },
    });
    await expect(
      approve(t.db, p, "alpha", row.id, row.payloadHash, true),
    ).rejects.toThrow(Denied);
    const row2 = await propose(
      t.db,
      p,
      bot,
      "calendar2",
      {},
      "calendar_list_events",
    );
    if (!("id" in row2)) throw Error("missing request");
    p.list = vi.fn(async () => [{ ...account, createdAt: "replacement" }]);
    expect(
      await approve(t.db, p, "alpha", row2.id, row2.payloadHash, true),
    ).toEqual({ state: "failed" });
    expect(p.readCalendar).not.toHaveBeenCalled();
  });
  it("only one concurrent approval reaches the provider", async () => {
    const row = await make();
    const outcomes = await Promise.allSettled([
      approve(t.db, p, "alpha", row.id, row.payloadHash, true),
      approve(t.db, p, "alpha", row.id, row.payloadHash, true),
    ]);
    expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(1);
    expect(p.readLabels).toHaveBeenCalledTimes(1);
  });
});
