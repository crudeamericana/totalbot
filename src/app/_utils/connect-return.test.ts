import { describe, expect, it } from "vitest";

import { readConnectReturn } from "~/app/_utils/connect-return";

const read = (query: string) => readConnectReturn(new URLSearchParams(query));

describe("readConnectReturn", () => {
  it("is nothing on an ordinary page load", () => {
    expect(read("")).toEqual({ kind: "none" });
    expect(read("search=gmail")).toEqual({ kind: "none" });
  });

  it("is an unnamed return when Composio comes back from a custom server", () => {
    expect(read("status=success&connected_account_id=ca_1")).toEqual({
      kind: "unnamed",
    });
    expect(read("status=failed")).toEqual({ kind: "unnamed" });
  });

  it("reads a successful Reconnect", () => {
    expect(
      read(
        "connected=gmail&status=success&connected_account_id=ca_2&replace=ca_1",
      ),
    ).toEqual({
      kind: "success",
      toolkit: "gmail",
      input: {
        status: "success",
        newAccountId: "ca_2",
        replaceAccountId: "ca_1",
      },
    });
  });

  it("reads a new connect with no account to replace", () => {
    expect(
      read("connected=gmail&status=success&connected_account_id=ca_2"),
    ).toEqual({
      kind: "success",
      toolkit: "gmail",
      input: { status: "success", newAccountId: "ca_2" },
    });
  });

  it("reads a failed connect", () => {
    expect(read("connected=gmail&status=failed")).toEqual({
      kind: "failed",
      toolkit: "gmail",
    });
  });

  it("is unreadable when the status is missing or unknown", () => {
    expect(read("connected=gmail")).toEqual({ kind: "unreadable" });
    expect(read("connected=gmail&status=maybe")).toEqual({
      kind: "unreadable",
    });
  });
});
