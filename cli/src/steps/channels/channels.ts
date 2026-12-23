import type { ChannelId } from "../../prune/selection.ts";
import type { ChannelSetup } from "./channel-setup.ts";
import { photonSetup } from "./photon/photon-setup.ts";
import { slackSetup } from "./slack/slack-setup.ts";

/** Each channel's setup. iMessage and Telegram share one Photon project and webhook. */
export const channelSetups: Record<ChannelId, ChannelSetup> = {
  telegram: photonSetup("telegram"),
  imessage: photonSetup("imessage"),
  slack: slackSetup,
};
