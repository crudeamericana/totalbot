import { describe, expect, it } from "vitest";

import { appStatus } from "~/app/(app)/bots/[botId]/_utils/app-status";
import type { AccountStatus } from "~/server/api/routers/connections/list-accounts.schema";

const account = (label: string, status: AccountStatus = "active") => ({
  id: label,
  label,
  status,
});

describe("appStatus", () => {
  it("names the only account", () => {
    expect(appStatus([account("you@example.com")])).toEqual({
      text: "you@example.com",
      critical: false,
    });
  });

  it("counts several accounts", () => {
    expect(appStatus([account("Gmail 1"), account("Gmail 2")])).toEqual({
      text: "2 accounts",
      critical: false,
    });
  });

  it("puts a broken account before the label or the count", () => {
    expect(appStatus([account("work", "broken")])).toEqual({
      text: "Needs reconnecting",
      critical: true,
    });
    expect(appStatus([account("Gmail 1"), account("work", "broken")])).toEqual({
      text: "Needs reconnecting",
      critical: true,
    });
  });

  it("says an only account is still connecting", () => {
    expect(appStatus([account("Gmail 1", "connecting")])).toEqual({
      text: "Connecting…",
      critical: false,
    });
  });
});
