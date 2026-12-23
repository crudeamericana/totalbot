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
const {
  db,
  ownerId,
  depsFor,
  pendingExternalId,
  pendingDetails,
  addCode,
  slackMessage,
  slackLink,
} = slackTest;

const code = "abcdefgh_123-XYZ";
const connected = (sender: string) =>
  `Connected to <@${sender}>. Mention me any time.`;
const notAClaim =
  "A code works once, posted as an @mention of the bot followed by link and the code, so this one no longer works. Open Settings and choose Get a new code.";
const unknownCode =
  "That code isn't valid or has expired. Open Settings and choose Get a new code.";

beforeEach(() => slackTest.seed());
afterEach(() => vi.restoreAllMocks());
afterAll(() => slackTest.close());

const expectStillWaiting = async () =>
  expect((await slackLink()).externalId).toBe(pendingExternalId);

describe("handleInbound claiming a Slack link with its code", () => {
  it("claims the link for the sender and names them in the reply", async () => {
    await addCode(code, ownerId, 60_000);
    const { message, sends } = slackMessage(`link ${code}`);
    const { deps, model } = depsFor();
    await handleInbound(message, deps);
    expect(sends).toEqual([connected("U0PERSON")]);
    expect(await slackLink()).toMatchObject({
      externalId: "T0EXAMPLE:U0PERSON",
      details: { ...pendingDetails, slackUserId: "U0PERSON" },
    });
    expect(await db.linkCode.count()).toBe(0);
    expect(model.doStreamCalls).toHaveLength(0);
  });

  it("takes the word link in any case", async () => {
    await addCode(code, ownerId, 60_000);
    const { message, sends } = slackMessage(`  LINK   ${code} `);
    await handleInbound(message, depsFor().deps);
    expect(sends).toEqual([connected("U0PERSON")]);
  });

  it("spends an expired code it sees and keeps waiting", async () => {
    await addCode(code, ownerId, -1);
    const { message, sends } = slackMessage(`link ${code}`);
    await handleInbound(message, depsFor().deps);
    expect(sends).toEqual([
      "That code has expired. Open Settings and choose Get a new code.",
    ]);
    expect(await db.linkCode.count()).toBe(0);
    await expectStillWaiting();
  });

  it("refuses an unknown code and keeps waiting", async () => {
    const { message, sends } = slackMessage(`link ${code}`);
    await handleInbound(message, depsFor().deps);
    expect(sends).toEqual([unknownCode]);
    await expectStillWaiting();
  });

  it("stays quiet on another owner's code, which their own trigger answers", async () => {
    await addCode(code, "owner-2", 60_000);
    const { message, sends } = slackMessage(`link ${code}`);
    await handleInbound(message, depsFor().deps);
    expect(sends).toEqual([]);
    expect(await db.linkCode.count()).toBe(1);
  });

  it("spends the code when the sender's Slack account belongs to another owner", async () => {
    await addCode(code, ownerId, 60_000);
    await db.channelLink.create({
      data: {
        ownerId: "owner-2",
        channel: "slack",
        externalId: "T0EXAMPLE:U0PERSON",
        details: { ...pendingDetails, slackUserId: "U0PERSON" },
      },
    });
    const { message, sends } = slackMessage(`link ${code}`);
    await handleInbound(message, depsFor().deps);
    expect(sends).toEqual([
      "That Slack account is already connected to another account here.",
    ]);
    expect(await db.linkCode.count()).toBe(0);
    // Nothing re-arms it: the same code from anyone later is refused.
    const later = slackMessage(`link ${code}`, { sender: "U0SOMEONE" });
    await handleInbound(later.message, depsFor().deps);
    expect(later.sends).toEqual([unknownCode]);
    await expectStillWaiting();
  });

  it.each([
    ["with words after it", `link ${code} thanks`, true],
    ["in backticks", `link \`${code}\``, true],
    ["without a real mention", `@composio link ${code}`, false],
  ])(
    "spends a code posted %s, so nobody can claim it after",
    async (_case, text, mentioned) => {
      await addCode(code, ownerId, 60_000);
      const botched = slackMessage(text, { mentioned });
      await handleInbound(botched.message, depsFor().deps);
      expect(botched.sends).toEqual([notAClaim]);
      expect(await db.linkCode.count()).toBe(0);
      const copied = slackMessage(`link ${code}`, { sender: "U0SOMEONE" });
      await handleInbound(copied.message, depsFor().deps);
      expect(copied.sends).toEqual([unknownCode]);
      await expectStillWaiting();
    },
  );

  it("lets only the first of two posts of a code claim", async () => {
    await addCode(code, ownerId, 60_000);
    const first = slackMessage(`link ${code}`);
    const second = slackMessage(`link ${code}`, { sender: "U0SOMEONE" });
    await Promise.all([
      handleInbound(first.message, depsFor().deps),
      handleInbound(second.message, depsFor().deps),
    ]);
    const claimant = (await slackLink()).externalId.replace("T0EXAMPLE:", "");
    const [won, lost] =
      claimant === "U0PERSON" ? [first, second] : [second, first];
    expect(won.sends).toEqual([connected(claimant)]);
    // Depending on timing the loser sees the code spent, or already gone.
    expect([
      ["That code was already used. Open Settings and choose Get a new code."],
      [unknownCode],
    ]).toContainEqual(lost.sends);
  });
});
