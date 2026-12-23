import "server-only";
import type { ChannelId } from "~/generated/prisma/enums";
import { channelModules } from "~/modules/channels";
import { ChannelNotSetUpError } from "~/server/channels/errors";

/** The kept module for `channel`; `ChannelNotSetUpError` when this app was set up without it. */
export const requireChannelModule = (channel: ChannelId) => {
  const module = channelModules.find((candidate) => candidate.id === channel);
  if (module === undefined) throw new ChannelNotSetUpError(channel);
  return module;
};
