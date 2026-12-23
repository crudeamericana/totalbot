import type { ChannelId } from "../../prune/selection.ts";
import type { ChannelContext, ChannelSetup } from "./channel-setup.ts";
import { channelOrder } from "./_utils/channel-order.ts";

/**
 * Provisions each picked channel in channel order and merges the env vars they return. Each channel's env is handed to `keep` as soon as it is provisioned, so a run that stops at a later channel doesn't ask for it again.
 * `changed` is true when any channel did something.
 */
export async function provisionChannels(input: {
  channels: ChannelId[];
  setups: Record<ChannelId, ChannelSetup>;
  context: ChannelContext;
  keep: (env: Record<string, string>) => Promise<void>;
}): Promise<{ env: Record<string, string>; changed: boolean }> {
  const env: Record<string, string> = {};
  const changes: boolean[] = [];
  for (const id of channelOrder.filter((c) => input.channels.includes(c))) {
    const result = await input.setups[id].provision(input.context);
    if (Object.keys(result.env).length > 0) await input.keep(result.env);
    Object.assign(env, result.env);
    changes.push(result.changed);
  }
  return { env, changed: changes.some(Boolean) };
}
