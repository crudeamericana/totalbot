import type { ChannelId } from "../../../prune/selection.ts";
import type { RunLog } from "../../../output/run-log.ts";
import { readProjectEnv } from "../../env/read-project-env.ts";
import type { ChannelSetup } from "../channel-setup.ts";

/** The union of the variables the picked channels declare, read once. No channels, no request. */
export async function readChannelEnv(input: {
  channels: ChannelId[];
  setups: Record<ChannelId, ChannelSetup>;
  teamId: string;
  projectId: string;
  log: Pick<RunLog, "registerSecret">;
}): Promise<Record<string, string | undefined>> {
  const names = [
    ...new Set(input.channels.flatMap((id) => input.setups[id].envNames)),
  ];
  if (names.length === 0) return {};
  return readProjectEnv({ ...input, names });
}
