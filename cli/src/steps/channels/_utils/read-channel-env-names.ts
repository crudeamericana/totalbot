import type { ChannelId } from "../../../prune/selection.ts";
import { readProjectEnvNames } from "../../env/read-project-env-names.ts";
import type { ChannelSetup } from "../channel-setup.ts";

/** The names of the picked channels' value-free variables that the project already has. No such names, no request. */
export async function readChannelEnvNames(input: {
  channels: ChannelId[];
  setups: Record<ChannelId, ChannelSetup>;
  teamId: string;
  projectId: string;
}): Promise<Set<string>> {
  const names = [
    ...new Set(
      input.channels.flatMap((id) => input.setups[id].presenceNames ?? []),
    ),
  ];
  if (names.length === 0) return new Set();
  return readProjectEnvNames({ ...input, names });
}
