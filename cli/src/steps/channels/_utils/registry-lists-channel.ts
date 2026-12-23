import type { ChannelId } from "../../../prune/selection.ts";

export function registryListsChannel(
  source: string,
  channel: ChannelId,
): boolean {
  const name = `${channel}Channel`;
  const importLine = `import { ${name} } from "~/modules/channels/${channel}/channel";`;
  return source.includes(importLine) && source.split(name).length > 2;
}
