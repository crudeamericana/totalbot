import { describe, expect, it, vi } from "vitest";
import type { ChannelId } from "../../prune/selection.ts";
import { yesPrompt } from "../../answers/yes-prompt.ts";
import type { ChannelContext, ChannelSetup } from "./channel-setup.ts";
import { connectChannels } from "./connect-channels.ts";
import { provisionChannels } from "./provision-channels.ts";

const log = {
  path: "/tmp/run.log",
  write: () => undefined,
  registerSecret: () => undefined,
  secrets: [],
  info: () => undefined,
};
const context: ChannelContext = {
  dir: "/tmp/bot",
  machine: { platform: "darwin", env: {}, run: vi.fn(), isFile: () => false },
  prompt: yesPrompt,
  yes: true,
  env: {},
  projectName: "my-bot",
  vercel: {
    teamId: "team_1",
    teamSlug: "me",
    projectId: "prj_1",
    productionUrl: "https://my-bot.vercel.app",
  },
  existingEnv: {},
  existingEnvNames: new Set(),
  log,
  saveEnv: async () => undefined,
};

function fakeSetups(
  ran: string[],
  changed: Partial<Record<ChannelId, boolean>> = {},
): Record<ChannelId, ChannelSetup> {
  const make = (id: ChannelId): ChannelSetup => ({
    id,
    envNames: [],
    provision: async () => {
      ran.push(`provision:${id}`);
      return {
        env: { [`${id.toUpperCase()}_TOKEN`]: id },
        changed: changed[id] ?? false,
      };
    },
    connect: async () => {
      ran.push(`connect:${id}`);
    },
  });
  return {
    telegram: make("telegram"),
    imessage: make("imessage"),
    slack: make("slack"),
  };
}

describe("provisionChannels", () => {
  it("runs each picked channel's provision in channel order and merges env", async () => {
    const ran: string[] = [];
    const result = await provisionChannels({
      channels: ["slack", "telegram"],
      setups: fakeSetups(ran, { slack: true }),
      context,
      keep: async () => undefined,
    });
    expect(ran).toEqual(["provision:telegram", "provision:slack"]);
    expect(result.env).toEqual({
      TELEGRAM_TOKEN: "telegram",
      SLACK_TOKEN: "slack",
    });
    expect(result.changed).toBe(true);
  });

  it("reports no change when no channel changed anything", async () => {
    const result = await provisionChannels({
      channels: ["telegram"],
      setups: fakeSetups([]),
      context,
      keep: async () => undefined,
    });
    expect(result).toEqual({
      env: { TELEGRAM_TOKEN: "telegram" },
      changed: false,
    });
  });

  it("keeps each channel's env as soon as it is provisioned, before the next channel runs", async () => {
    const ran: string[] = [];
    await provisionChannels({
      channels: ["slack", "telegram"],
      setups: fakeSetups(ran),
      context,
      keep: async (env) => {
        ran.push(`keep:${Object.keys(env).join()}`);
      },
    });
    expect(ran).toEqual([
      "provision:telegram",
      "keep:TELEGRAM_TOKEN",
      "provision:slack",
      "keep:SLACK_TOKEN",
    ]);
  });
});

describe("connectChannels", () => {
  it("connects each picked channel in channel order", async () => {
    const ran: string[] = [];
    await connectChannels({
      channels: ["slack", "imessage"],
      setups: fakeSetups(ran),
      context,
    });
    expect(ran).toEqual(["connect:imessage", "connect:slack"]);
  });
});
