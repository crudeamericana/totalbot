import "server-only";
import { vi } from "vitest";

type ToolResult = { data: object; error: string | null; successful: boolean };

// Slack's `auth.test` for the bot token, as `SLACKBOT_TEST_AUTH` returned it live, ids replaced.
const slackAuthTest = {
  ok: true,
  team: "Example Team",
  team_id: "T0EXAMPLE",
  user: "composio",
  user_id: "U0BOT",
  bot_id: "B0BOT",
};

const execute = vi.fn(
  async (_slug: string, _body: object): Promise<ToolResult> => ({
    data: slackAuthTest,
    error: null,
    successful: true,
  }),
);
const listAccounts = vi.fn(
  async (_query: object): Promise<{ items: object[] }> => ({ items: [] }),
);
const deleteAccount = vi.fn(async (_id: string) => ({ success: true }));
const createTrigger = vi.fn(
  async (_userId: string, _slug: string, _body: object) => ({
    triggerId: "ti_new",
  }),
);
const deleteTrigger = vi.fn(async (_id: string) => ({ triggerId: "ti_new" }));

/**
 * Composio's client for Slack connecting, faked at its boundary. Use it from a `vi.mock("~/server/clients/composio")`
 * factory as `composioClient: fakeSlackComposio.client`; `reset` restores the defaults between tests.
 */
export const fakeSlackComposio = {
  slackAuthTest,
  execute,
  listAccounts,
  deleteAccount,
  createTrigger,
  deleteTrigger,
  account: (id: string, createdAt: string, authConfigId = "ac_example") => ({
    id,
    status: "ACTIVE",
    authConfig: { id: authConfigId },
    createdAt,
  }),
  client: () => ({
    connectedAccounts: { list: listAccounts, delete: deleteAccount },
    tools: { execute },
    triggers: { create: createTrigger, delete: deleteTrigger },
  }),
  // mockReset restores each fake's own implementation and drops queued once-values.
  reset: () => {
    for (const mock of [execute, deleteAccount, createTrigger, deleteTrigger]) {
      mock.mockReset();
    }
    listAccounts.mockReset();
    listAccounts.mockResolvedValue({
      items: [fakeSlackComposio.account("ca_new", "2026-12-17T12:00:00.000Z")],
    });
  },
};
