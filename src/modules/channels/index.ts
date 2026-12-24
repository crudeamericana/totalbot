import "server-only";
import { env } from "~/env";
import type { ChannelModule } from "~/modules/channels/types";

const selectedChannels: readonly ChannelModule[] = [];
export const channelModules: readonly ChannelModule[] =
  env.ZIPBOT_LOCAL_WEB_ONLY === "1" ? [] : selectedChannels;
