import { describe, expect, it } from "vitest";
import { describeAccounts } from "~/server/composio/describe-accounts";
import { fakeComposio } from "~/server/testing/fake-composio";

const now = new Date("2026-12-17T12:00:00Z");

const account = fakeComposio.account;

const gmail = (
  id: string,
  createdAt: string,
  extra: { alias?: string; displayName?: string } = {},
) => account({ id, toolkit: "gmail", status: "ACTIVE", createdAt, ...extra });

describe("describeAccounts", () => {
  it("labels by alias, then display name, then position", () => {
    const labels = describeAccounts(
      [
        gmail("a", "2026-12-01T00:00:00Z", { alias: "work" }),
        gmail("b", "2026-12-02T00:00:00Z", { displayName: "ada@example.com" }),
        gmail("c", "2026-12-03T00:00:00Z"),
      ],
      now,
    ).map((described) => described.label);

    expect(labels).toEqual(["work", "ada@example.com", "Gmail 3"]);
  });

  it("labels fall back to position by creation date", () => {
    const labels = describeAccounts(
      [
        gmail("c", "2026-12-03T00:00:00Z"),
        gmail("a", "2026-12-01T00:00:00Z", { alias: "renamed" }),
        gmail("b", "2026-12-02T00:00:00Z"),
      ],
      now,
    ).map((described) => [described.id, described.label]);

    expect(labels).toEqual([
      ["a", "renamed"],
      ["b", "Gmail 2"],
      ["c", "Gmail 3"],
    ]);
  });

  it("uses the app's name from Composio in position labels", () => {
    const [described] = describeAccounts(
      [
        account({
          id: "a",
          toolkit: "github",
          status: "ACTIVE",
          createdAt: "2026-12-01T00:00:00Z",
        }),
      ],
      now,
      new Map([["github", "GitHub"]]),
    );

    expect(described?.label).toBe("GitHub 1");
  });

  it("maps EXPIRED, FAILED, INACTIVE and REVOKED to broken, INITIATED and INITIALIZING to connecting", () => {
    const statuses = [
      "ACTIVE",
      "EXPIRED",
      "FAILED",
      "INACTIVE",
      "REVOKED",
      "INITIATED",
      "INITIALIZING",
    ] as const;
    const described = describeAccounts(
      statuses.map((status) => ({
        ...gmail(status, "2026-12-17T11:58:00Z"),
        status,
      })),
      now,
    );

    expect(described.map((item) => [item.id, item.status])).toEqual([
      ["ACTIVE", "active"],
      ["EXPIRED", "broken"],
      ["FAILED", "broken"],
      ["INACTIVE", "broken"],
      ["REVOKED", "broken"],
      ["INITIATED", "connecting"],
      ["INITIALIZING", "connecting"],
    ]);
  });

  it("hides connecting accounts older than 10 minutes", () => {
    const described = describeAccounts(
      [
        { ...gmail("old", "2026-12-17T11:49:00Z"), status: "INITIATED" },
        { ...gmail("new", "2026-12-17T11:51:00Z"), status: "INITIATED" },
        { ...gmail("expired", "2026-12-01T00:00:00Z"), status: "EXPIRED" },
      ],
      now,
    );

    expect(described.map((item) => item.id)).toEqual(["expired", "new"]);
  });
});
