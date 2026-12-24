import "server-only";
import { composioClient } from "~/server/clients/composio";
import { composioUserId } from "~/server/identity";
import {
  account,
  endpoint,
  fields,
  labelsResponse,
  calendarEndpoint,
  calendarParams,
  calendarResponse,
  type ActionKind,
} from "./contract";
import type { Account } from "./contract";

export type Provider = {
  list(ownerId: string, kind?: ActionKind): Promise<Account[]>;
  readLabels(ownerId: string, accountId: string): Promise<unknown>;
  readCalendar?(
    ownerId: string,
    accountId: string,
    window: { windowStart: string; windowEnd: string },
  ): Promise<unknown>;
};

/** Fixed read-only operation; no user/model-controlled URL, method or payload. */
export const gmailProvider: Provider = {
  async list(ownerId, kind = "gmail_list_labels") {
    const toolkit = kind === "gmail_list_labels" ? "gmail" : "googlecalendar";
    const signal = AbortSignal.timeout(15000);
    const accounts: Account[] = [];
    let cursor: string | undefined;
    const seen = new Set<string>();
    for (let page = 0; page < 10; page++) {
      const result = await composioClient().connectedAccounts.list(
        {
          userIds: [composioUserId(ownerId)],
          limit: 100,
          cursor,
        },
        { signal },
      );
      for (const row of result.items) {
        if (row.toolkit.slug !== toolkit || row.status !== "ACTIVE") continue;
        if (seen.has(row.id)) throw Error("Repeated account");
        seen.add(row.id);
        accounts.push(
          account.parse({
            id: row.id,
            label: (
              row.alias || (toolkit === "gmail" ? "Gmail" : "Google Calendar")
            ).slice(0, 256),
            createdAt: row.createdAt,
          }),
        );
      }
      if (!result.nextCursor) return accounts;
      cursor = result.nextCursor;
    }
    throw Error("Account list exceeded limit");
  },
  async readLabels(ownerId, accountId) {
    const res = await composioClient().tools.proxyExecute(
      {
        endpoint,
        method: "GET",
        connectedAccountId: accountId,
        userId: composioUserId(ownerId),
        parameters: [{ in: "query", name: "fields", value: fields }],
      },
      { signal: AbortSignal.timeout(15000) },
    );
    if (res.status !== 200) throw Error("Gmail did not return labels");
    return labelsResponse.parse(res.data);
  },
  async readCalendar(ownerId, accountId, window) {
    const res = await composioClient().tools.proxyExecute(
      {
        endpoint: calendarEndpoint,
        method: "GET",
        connectedAccountId: accountId,
        userId: composioUserId(ownerId),
        parameters: Object.entries(calendarParams(window)).map(
          ([name, value]) => ({ in: "query" as const, name, value }),
        ),
      },
      { signal: AbortSignal.timeout(15000) },
    );
    if (res.status !== 200) throw Error("Calendar read failed");
    return calendarResponse.parse(res.data);
  },
};
