import "server-only";
import type { ChannelId } from "~/generated/prisma/enums";
import type { ChannelLink } from "~/generated/prisma/client";
import type { ChannelModule } from "~/modules/channels/types";
import { createTelegramLink } from "~/server/channels/create-telegram-link";
import { finishSlackConnection } from "~/server/channels/slack/finish-slack-connection";
import { startSlackConnection } from "~/server/channels/slack/start-slack-connection";

/** @public Every `send` the fake channels received, in order; clear it between tests. */
export const fakeChannelSends: {
  channel: ChannelId;
  link: ChannelLink;
  text: string;
  botName: string;
}[] = [];

const recordSend =
  (channel: ChannelId): ChannelModule["send"] =>
  async (input) => {
    fakeChannelSends.push({ channel, ...input });
  };

const allChannels: ChannelModule[] = [
  {
    id: "imessage",
    send: recordSend("imessage"),
    source: "photon",
    connectHint: "add your number for iMessage in Settings",
    parse: async () => null,
    connect: { kind: "phone" },
  },
  {
    id: "slack",
    send: recordSend("slack"),
    source: "composio",
    connectHint: "connect Slack in Settings",
    parse: async () => null,
    connect: {
      kind: "link",
      createLink: ({ ownerId }) =>
        startSlackConnection({ ownerId, authConfigId: "ac_example" }),
      finishLink: ({ db, ownerId, now }) =>
        finishSlackConnection(db, { ownerId, now, authConfigId: "ac_example" }),
    },
  },
  {
    id: "telegram",
    send: recordSend("telegram"),
    source: "photon",
    connectHint: "connect Telegram in Settings",
    parse: async () => null,
    connect: {
      kind: "link",
      createLink: (input) =>
        createTelegramLink({ ...input, botUsername: "example_bot" }),
    },
  },
];

/**
 * A registry wired like the real modules, with example config, so router tests hold in any pruned app.
 * Pass it as `channelModules` from a `vi.mock("~/modules/channels")` factory.
 */
export const fakeChannelModules: ChannelModule[] = [...allChannels];

/** Keeps only `ids` in `fakeChannelModules`, as pruning would. */
export const keepFakeChannels = (ids: readonly ChannelId[]) => {
  fakeChannelModules.splice(
    0,
    fakeChannelModules.length,
    ...allChannels.filter((module) => ids.includes(module.id)),
  );
};
