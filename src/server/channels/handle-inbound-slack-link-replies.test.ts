import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { ChannelModule } from "~/modules/channels/types";
import { createPendingSlackLinkTest } from "~/server/testing/pending-slack-link-test";

// Fake modules, so the test holds whichever channels a pruned app keeps.
vi.mock("~/modules/channels", () => ({
  channelModules: [] satisfies ChannelModule[],
}));

const { handleInbound } = await import("~/server/channels/handle-inbound");

const slackTest = await createPendingSlackLinkTest();
const { db, depsFor, pendingDetails, slackMessage } = slackTest;

const hint =
  "Finish connecting: type @, pick the bot from the list, then send link and the code shown in Settings.";
const secondPendingExternalId = "T0EXAMPLE:pending:ca_second";

beforeEach(async () => {
  await slackTest.seed();
  await db.channelLink.create({
    data: {
      ownerId: "owner-2",
      channel: "slack",
      externalId: secondPendingExternalId,
      details: { ...pendingDetails, connectedAccountId: "ca_second" },
    },
  });
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => slackTest.close());

// The same Slack message as each waiting owner's trigger passes it on.
const seenByBothOwners = (text: string) =>
  [
    slackMessage(text, { sender: "U0TEAMMATE" }),
    slackMessage(text, {
      sender: "U0TEAMMATE",
      owner: "owner-2",
      externalId: secondPendingExternalId,
    }),
  ] as const;

describe("handleInbound replies on Slack links waiting for their code", () => {
  it("hints how to finish at most once a minute, and never runs a turn", async () => {
    const { deps, redis, model } = depsFor([{ text: "Hi." }]);
    const first = slackMessage("what's on my calendar?");
    await handleInbound(first.message, deps);
    const second = slackMessage("hello?");
    await handleInbound(second.message, deps);
    expect(first.sends).toEqual([hint]);
    expect(second.sends).toEqual([]);
    redis.clock.now += 60_000;
    const later = slackMessage("hello?");
    await handleInbound(later.message, deps);
    expect(later.sends).toEqual([hint]);
    expect(model.doStreamCalls).toHaveLength(0);
    expect(await db.message.count()).toBe(0);
  });

  it("hints again in another thread", async () => {
    const { deps } = depsFor();
    const first = slackMessage("hello?");
    await handleInbound(first.message, deps);
    const elsewhere = slackMessage("hello?", { thread: "C0OTHER:1.2" });
    await handleInbound(elsewhere.message, deps);
    expect(first.sends).toEqual([hint]);
    expect(elsewhere.sends).toEqual([hint]);
  });

  it("answers a message once between every owner waiting in the workspace", async () => {
    const { deps } = depsFor();
    const [mine, theirs] = seenByBothOwners("what's up");
    await handleInbound(mine.message, deps);
    await handleInbound(theirs.message, deps);
    expect([...mine.sends, ...theirs.sends]).toEqual([hint]);
  });

  it("answers an unknown code once between every owner waiting in the workspace", async () => {
    const { deps } = depsFor();
    const [mine, theirs] = seenByBothOwners("link abcdefgh_123-XYZ");
    await handleInbound(mine.message, deps);
    await handleInbound(theirs.message, deps);
    expect([...mine.sends, ...theirs.sends]).toEqual([
      "That code isn't valid or has expired. Open Settings and choose Get a new code.",
    ]);
  });

  it("stays quiet on a post that neither mentions the bot nor holds a code", async () => {
    const { message, sends } = slackMessage("lunch anyone?", {
      mentioned: false,
    });
    await handleInbound(message, depsFor().deps);
    expect(sends).toEqual([]);
  });

  it("doesn't hint to someone whose own Slack link answers them", async () => {
    await db.channelLink.create({
      data: {
        ownerId: "owner-2",
        channel: "slack",
        externalId: "T0EXAMPLE:U0SOMEONE",
        details: { ...pendingDetails, slackUserId: "U0SOMEONE" },
      },
    });
    const { message, sends } = slackMessage("summarize this", {
      sender: "U0SOMEONE",
    });
    await handleInbound(message, depsFor().deps);
    expect(sends).toEqual([]);
  });
});
