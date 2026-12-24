import { describe, expect, it, vi, beforeEach } from "vitest";
const mock = vi.hoisted(() => ({ list: vi.fn(), proxy: vi.fn() }));
vi.mock("~/server/clients/composio", () => ({
  composioClient: () => ({
    connectedAccounts: { list: mock.list },
    tools: { proxyExecute: mock.proxy },
  }),
}));
import { gmailProvider } from "./provider";
describe("Gmail provider boundary", () => {
  beforeEach(() => vi.resetAllMocks());
  it("scopes list to exact owner; ignores non-Gmail and inactive; strips credentials", async () => {
    mock.list.mockResolvedValue({
      items: [
        {
          id: "ca1",
          alias: "My inbox",
          createdAt: "today",
          toolkit: { slug: "gmail" },
          status: "ACTIVE",
          state: { secret: "never" },
        },
        {
          id: "ca2",
          createdAt: "today",
          toolkit: { slug: "gmail" },
          status: "EXPIRED",
        },
        {
          id: "ca3",
          createdAt: "today",
          toolkit: { slug: "slack" },
          status: "ACTIVE",
        },
      ],
    });
    expect(await gmailProvider.list("alpha")).toEqual([
      { id: "ca1", label: "My inbox", createdAt: "today" },
    ]);
    expect(mock.list).toHaveBeenCalledExactlyOnceWith(
      { userIds: ["alpha"], limit: 100, cursor: undefined },
      { signal: expect.any(AbortSignal) },
    );
  });
  it("executes only fixed GET and field mask with exact owner and account", async () => {
    mock.proxy.mockResolvedValue({
      status: 200,
      data: {
        labels: [{ id: "a", name: "A", type: "user", secret: "never" }],
        other: "private",
      },
    });
    expect(await gmailProvider.readLabels("alpha", "ca1")).toEqual({
      labels: [{ id: "a", name: "A", type: "user" }],
    });
    expect(mock.proxy).toHaveBeenCalledExactlyOnceWith(
      {
        endpoint: "https://gmail.googleapis.com/gmail/v1/users/me/labels",
        method: "GET",
        connectedAccountId: "ca1",
        userId: "alpha",
        parameters: [
          { in: "query", name: "fields", value: "labels(id,name,type)" },
        ],
      },
      { signal: expect.any(AbortSignal) },
    );
  });
  it("lists only active Calendar accounts and reads the exact primary calendar window", async () => {
    mock.list.mockResolvedValue({
      items: [
        {
          id: "g",
          createdAt: "today",
          toolkit: { slug: "gmail" },
          status: "ACTIVE",
        },
        {
          id: "c",
          createdAt: "today",
          toolkit: { slug: "googlecalendar" },
          status: "ACTIVE",
        },
      ],
    });
    expect(await gmailProvider.list("alpha", "calendar_list_events")).toEqual([
      { id: "c", label: "Google Calendar", createdAt: "today" },
    ]);
    mock.proxy.mockResolvedValue({
      status: 200,
      data: {
        items: [
          {
            id: "e",
            summary: "Synthetic",
            start: { dateTime: "2027-01-01T09:00:00-08:00" },
            end: { dateTime: "2027-01-01T10:00:00-08:00" },
            description: "never",
          },
        ],
      },
    });
    const window = {
      windowStart: "2027-01-01T00:00:00.000Z",
      windowEnd: "2027-01-08T00:00:00.000Z",
    };
    expect(await gmailProvider.readCalendar!("alpha", "c", window)).toEqual({
      items: [
        {
          id: "e",
          summary: "Synthetic",
          start: { dateTime: "2027-01-01T09:00:00-08:00" },
          end: { dateTime: "2027-01-01T10:00:00-08:00" },
        },
      ],
    });
    expect(mock.proxy).toHaveBeenCalledExactlyOnceWith(
      {
        endpoint:
          "https://www.googleapis.com/calendar/v3/calendars/primary/events",
        method: "GET",
        connectedAccountId: "c",
        userId: "alpha",
        parameters: expect.arrayContaining([
          { in: "query", name: "maxResults", value: "20" },
          { in: "query", name: "timeMin", value: window.windowStart },
          { in: "query", name: "timeMax", value: window.windowEnd },
          {
            in: "query",
            name: "fields",
            value:
              "nextPageToken,items(id,summary,start(date,dateTime,timeZone),end(date,dateTime,timeZone))",
          },
        ]),
      },
      { signal: expect.any(AbortSignal) },
    );
    mock.proxy.mockClear();
    await expect(
      gmailProvider.readCalendar!("alpha", "c", {
        ...window,
        windowEnd: "2027-02-01T00:00:00.000Z",
      }),
    ).rejects.toThrow();
    expect(mock.proxy).not.toHaveBeenCalled();
  });
});
