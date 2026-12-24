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
});
