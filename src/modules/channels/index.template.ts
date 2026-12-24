import "server-only";
import { env } from "~/env";
import type { ChannelModule } from "~/modules/channels/types";
/*@modules:imports*/

const selectedChannels: readonly ChannelModule[] = [/*@modules:list*/];
export const channelModules: readonly ChannelModule[] =
  env.ZIPBOT_LOCAL_WEB_ONLY === "1" ? [] : selectedChannels;
