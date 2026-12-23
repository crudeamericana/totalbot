import { existsSync, readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fillRegistryTemplate } from "../../../prune/fill-registry-template.ts";
import type { ChannelId } from "../../../prune/selection.ts";
import { registryListsChannel } from "./registry-lists-channel.ts";

const channelsFolder = "src/modules/channels";

/**
 * What the channel list needs for `channel`: `write` is the new source when the file is exactly what setup would have produced for the channels present
 * (so nothing of the user's is lost), `edited` when it differs from that, and neither when it already lists the channel.
 */
export async function planRegistry(input: {
  dir: string;
  channel: ChannelId;
  fallbackTemplate: string;
}): Promise<{ write?: string; edited?: boolean; target: string }> {
  const { dir, channel } = input;
  const read = (path: string) => readFile(path, "utf8").catch(() => undefined);
  const source =
    (await read(join(dir, channelsFolder, "index.template.ts"))) ??
    input.fallbackTemplate;
  const present = readdirSync(join(dir, channelsFolder), {
    withFileTypes: true,
  })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        existsSync(join(dir, channelsFolder, entry.name, "module.json")),
    )
    .map((entry) => entry.name);
  const target = fillRegistryTemplate(source, "channels", [
    ...new Set([...present, channel]),
  ]);
  const before = fillRegistryTemplate(
    source,
    "channels",
    present.filter((id) => id !== channel),
  );
  const current = await read(join(dir, channelsFolder, "index.ts"));
  if (current !== undefined && registryListsChannel(current, channel))
    return { target };
  if (current === target) return { target };
  if (current === before) return { write: target, target };
  return { edited: true, target };
}
