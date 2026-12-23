import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { catchToolErrors } from "~/server/agent/_utils/catch-tool-errors";
import { createRateLimiter } from "~/server/clients/rate-limit";
import { createAgentTest } from "~/server/testing/agent-test";
import { composioUserId } from "~/server/identity";
import { createFakeRedis } from "~/server/testing/fake-redis";
import { triggerTools } from "~/server/triggers/trigger-tools";

// Composio's client throws an APIError with the HTTP status on it.
class FakeApiError extends Error {
  constructor(readonly status: number) {
    super(`status ${status}`);
  }
}

const composio = vi.hoisted(() => {
  const noItems: object[] = [];
  return {
    listTypes: vi.fn(async (_query: object) => ({ items: noItems })),
    getType: vi.fn(async (_slug: string): Promise<object> => ({})),
    create: vi.fn(async (_userId: string, _slug: string, _body: object) => ({
      triggerId: "ti_new",
    })),
    delete: vi.fn(async (_id: string) => ({ triggerId: "ti_1" })),
    accounts: vi.fn(async (_query: object) => ({
      items: noItems,
      nextCursor: undefined,
    })),
  };
});
vi.mock("~/server/clients/composio", () => ({
  composioClient: () => ({
    triggers: composio,
    connectedAccounts: { list: composio.accounts },
  }),
}));

const agentTest = await createAgentTest();
const { db, botId, ownerId } = agentTest;
const now = new Date("2027-01-01T07:00:00.000Z");
const options = { toolCallId: "t", messages: [], context: {} };

const gmailType = {
  slug: "GMAIL_NEW_GMAIL_MESSAGE",
  name: "New Gmail message",
  description: "Fires on new mail.",
  toolkit: { slug: "gmail", name: "Gmail", logo: "" },
  config: {
    properties: {
      labelIds: { type: "string", description: "Label to watch" },
      interval: { type: "integer" },
    },
    required: ["labelIds"],
  },
};
const base = {
  slug: "GMAIL_NEW_GMAIL_MESSAGE",
  config: { labelIds: "INBOX" },
  instructions: "Summarize it",
  output: null,
};
const activeGmail = {
  items: [{ id: "ca_1", status: "ACTIVE", toolkit: { slug: "GMAIL" } }],
  nextCursor: undefined,
};

const toolsFor = (id = botId) => {
  const limiter = createRateLimiter(createFakeRedis().store);
  return catchToolErrors(
    triggerTools({
      db,
      bot: { id, ownerId },
      enforceRateLimit: limiter.enforceRateLimit,
      now: () => now,
    }),
  );
};

// A method signature, so the ToolSet's `never` input accepts the plain objects a model would send.
type Runnable = {
  execute?(input: object, runOptions: typeof options): PromiseLike<object>;
};

const call = async (name: string, input: object, tools = toolsFor()) => {
  const runnable: Runnable | undefined = tools[name];
  return runnable?.execute?.(input, options);
};

beforeEach(async () => {
  await agentTest.seed();
  composio.listTypes.mockReset().mockResolvedValue({ items: [gmailType] });
  composio.getType.mockReset().mockResolvedValue(gmailType);
  composio.create.mockReset().mockResolvedValue({ triggerId: "ti_new" });
  composio.delete.mockReset().mockResolvedValue({ triggerId: "ti_1" });
  composio.accounts.mockReset().mockResolvedValue(activeGmail);
});

afterAll(async () => {
  await agentTest.close();
});

describe("find_triggers", () => {
  it("refuses an app with no active connection", async () => {
    composio.accounts.mockResolvedValue({ items: [], nextCursor: undefined });
    expect(await call("find_triggers", { toolkit: "gmail" })).toEqual({
      ok: false,
      message: "Connect Gmail first.",
      action: { kind: "link", label: "Open Apps", href: "/connections" },
    });
    expect(composio.listTypes).not.toHaveBeenCalled();
  });

  it("ignores an account that is not active", async () => {
    composio.accounts.mockResolvedValue({
      items: [{ id: "ca_1", status: "EXPIRED", toolkit: { slug: "gmail" } }],
      nextCursor: undefined,
    });
    expect(await call("find_triggers", { toolkit: "gmail" })).toMatchObject({
      ok: false,
    });
  });

  it("lists the trigger types with their config fields", async () => {
    expect(await call("find_triggers", { toolkit: "Gmail" })).toEqual({
      ok: true,
      triggers: [
        {
          slug: "GMAIL_NEW_GMAIL_MESSAGE",
          name: "New Gmail message",
          description: "Fires on new mail.",
          config: [
            {
              name: "labelIds",
              type: "string",
              description: "Label to watch",
              required: true,
            },
            {
              name: "interval",
              type: "integer",
              description: "",
              required: false,
            },
          ],
        },
      ],
    });
    expect(composio.listTypes).toHaveBeenCalledWith({ toolkits: ["gmail"] });
  });
});

describe("subscribe_trigger", () => {
  it("saves the subscription after creating the Composio trigger", async () => {
    const result = await call("subscribe_trigger", {
      ...base,
      output: { format: "One line", channels: [] },
    });
    expect(result).toMatchObject({
      ok: true,
      trigger: { name: "New Gmail message", app: "gmail", enabled: true },
    });
    expect(composio.create).toHaveBeenCalledWith(
      composioUserId(ownerId),
      "GMAIL_NEW_GMAIL_MESSAGE",
      { triggerConfig: { labelIds: "INBOX" } },
    );
    expect(await db.triggerSubscription.findFirstOrThrow()).toMatchObject({
      botId,
      name: "New Gmail message",
      toolkitSlug: "gmail",
      triggerSlug: "GMAIL_NEW_GMAIL_MESSAGE",
      composioTriggerId: "ti_new",
      instructions: "Summarize it",
      outputFormat: "One line",
      outputChannels: [],
    });
  });

  it("refuses the Slack channel's trigger type without calling Composio", async () => {
    expect(
      await call("subscribe_trigger", {
        ...base,
        slug: "SLACKBOT_CHANNEL_MESSAGE_RECEIVED",
      }),
    ).toEqual({
      ok: false,
      message: "Slack messages already reach your main bot.",
    });
    expect(composio.getType).not.toHaveBeenCalled();
    expect(composio.create).not.toHaveBeenCalled();
  });

  it("refuses a Slack type under another slug after looking it up, before the connection check", async () => {
    composio.getType.mockResolvedValue({
      ...gmailType,
      slug: "SLACKBOT_OTHER",
      toolkit: { slug: "SLACKBOT", name: "Slackbot", logo: "" },
    });
    expect(
      await call("subscribe_trigger", { ...base, slug: "SLACKBOT_OTHER" }),
    ).toEqual({
      ok: false,
      message: "Slack messages already reach your main bot.",
    });
    expect(composio.create).not.toHaveBeenCalled();
  });

  it("refuses the Slack channel's slug in another case", async () => {
    composio.getType.mockResolvedValue(gmailType);
    expect(
      await call("subscribe_trigger", {
        ...base,
        slug: "slackbot_channel_message_received",
      }),
    ).toEqual({
      ok: false,
      message: "Slack messages already reach your main bot.",
    });
    expect(composio.create).not.toHaveBeenCalled();
  });

  it("says when the event type is unknown", async () => {
    composio.getType.mockRejectedValue(new FakeApiError(404));
    expect(await call("subscribe_trigger", base)).toMatchObject({
      ok: false,
      message:
        "I couldn't find that event. Use find_triggers to see what the app offers.",
    });
  });

  it("names the missing required config before any create call", async () => {
    expect(await call("subscribe_trigger", { ...base, config: {} })).toEqual({
      ok: false,
      message: "New Gmail message needs: labelIds.",
    });
    expect(composio.create).not.toHaveBeenCalled();
  });

  it("refuses an app the owner has not connected", async () => {
    composio.accounts.mockResolvedValue({ items: [], nextCursor: undefined });
    expect(await call("subscribe_trigger", base)).toEqual({
      ok: false,
      message: "Connect Gmail first.",
      action: { kind: "link", label: "Open Apps", href: "/connections" },
    });
    expect(composio.create).not.toHaveBeenCalled();
  });

  it("refuses an output channel the owner has not linked", async () => {
    const result = await call("subscribe_trigger", {
      ...base,
      output: { format: "One line", channels: ["telegram"] },
    });
    expect(result).toMatchObject({
      ok: false,
      message: "You haven't connected Telegram. Connect it in Settings first.",
    });
    expect(composio.create).not.toHaveBeenCalled();
  });

  it("charges trigger-create and stops at the 21st", async () => {
    const tools = toolsFor();
    for (const attempt of Array.from({ length: 20 }, (_, index) => index)) {
      composio.create.mockResolvedValueOnce({ triggerId: `ti_${attempt}` });
      expect(await call("subscribe_trigger", base, tools)).toMatchObject({
        ok: true,
      });
    }
    expect(await call("subscribe_trigger", base, tools)).toMatchObject({
      ok: false,
      message: "You've hit the limit for now. Try again in about 24 hours.",
    });
    expect(await db.triggerSubscription.count()).toBe(20);
    expect(composio.create).toHaveBeenCalledTimes(20);
  });

  it("saves and deletes nothing when Composio returns a trigger another bot holds", async () => {
    await db.bot.create({
      data: {
        id: "bot-2",
        ownerId,
        name: "Atlas",
        nameKey: "atlas",
        palette: "teal",
        shape: "ghost",
      },
    });
    await db.triggerSubscription.create({
      data: {
        botId: "bot-2",
        composioTriggerId: "ti_new",
        triggerSlug: "GMAIL_NEW_GMAIL_MESSAGE",
        toolkitSlug: "gmail",
        name: "New Gmail message",
      },
    });
    expect(await call("subscribe_trigger", base)).toEqual({
      ok: false,
      message: "That event already wakes Atlas.",
    });
    expect(await db.triggerSubscription.count()).toBe(1);
    expect(composio.delete).not.toHaveBeenCalled();
  });

  it("says the Slack channel holds a trigger a Slack link owns", async () => {
    await db.channelLink.create({
      data: {
        ownerId,
        channel: "slack",
        externalId: "U1",
        details: {
          channel: "slack",
          connectedAccountId: "ca_s",
          triggerId: "ti_new",
          teamId: "T1",
          slackUserId: null,
          botUserId: "B1",
          teamName: "Team",
        },
      },
    });
    expect(await call("subscribe_trigger", base)).toEqual({
      ok: false,
      message: "That event already wakes the Slack channel.",
    });
    expect(await db.triggerSubscription.count()).toBe(0);
    expect(composio.delete).not.toHaveBeenCalled();
  });

  it("answers in plain words when Composio rejects the config", async () => {
    composio.create.mockRejectedValue(new FakeApiError(400));
    expect(await call("subscribe_trigger", base)).toEqual({
      ok: false,
      message:
        "Composio didn't accept those settings for New Gmail message. Check them with find_triggers and try again.",
    });
    expect(await db.triggerSubscription.count()).toBe(0);
  });

  it("hides any other Composio failure behind the unavailable copy", async () => {
    composio.create.mockRejectedValue(new FakeApiError(500));
    const result = await call("subscribe_trigger", base);
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).not.toContain("status 500");
  });
});

describe("list_triggers and delete_trigger", () => {
  const seedSubscription = async (id: string, owningBotId: string) =>
    db.triggerSubscription.create({
      data: {
        id,
        botId: owningBotId,
        composioTriggerId: `ti_${id}`,
        triggerSlug: "GMAIL_NEW_GMAIL_MESSAGE",
        toolkitSlug: "gmail",
        name: "New Gmail message",
        instructions: "Summarize it",
      },
    });

  beforeEach(async () => {
    await db.bot.create({
      data: {
        id: "bot-2",
        ownerId,
        name: "Atlas",
        nameKey: "atlas",
        palette: "teal",
        shape: "ghost",
      },
    });
    await seedSubscription("sub-mine", botId);
    await seedSubscription("sub-theirs", "bot-2");
  });

  it("lists only this bot's triggers", async () => {
    expect(await call("list_triggers", {})).toEqual({
      ok: true,
      triggers: [
        {
          id: "sub-mine",
          name: "New Gmail message",
          app: "gmail",
          instructions: "Summarize it",
          output: null,
          enabled: true,
        },
      ],
    });
  });

  it("deletes this bot's trigger", async () => {
    expect(await call("delete_trigger", { id: "sub-mine" })).toEqual({
      ok: true,
      id: "sub-mine",
    });
    expect(composio.delete).toHaveBeenCalledWith("ti_sub-mine");
    expect(await db.triggerSubscription.count()).toBe(1);
  });

  it("does not find another bot's trigger", async () => {
    expect(await call("delete_trigger", { id: "sub-theirs" })).toMatchObject({
      ok: false,
    });
    expect(composio.delete).not.toHaveBeenCalled();
    expect(await db.triggerSubscription.count()).toBe(2);
  });
});
