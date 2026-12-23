import type { Machine } from "../../clis/machine.ts";
import type { ChannelId } from "../../prune/selection.ts";
import type { StepLog } from "../../setup-context.ts";
import { loadSetupState, recordTemplateRef } from "../../state/setup-state.ts";
import { runGit } from "../github/_utils/run-git.ts";
import { channelInPlace } from "./_utils/channel-in-place.ts";
import { channelOrder } from "./_utils/channel-order.ts";
import { restoreChannelModule } from "./restore-channel-module.ts";

/**
 * Restores each picked channel's code that isn't committed, listed, installed and pushed yet, in channel order, from the template version the bot was made from.
 * A bot made before that version was recorded gets `template` recorded now. `markStale` is called as soon as a commit is added or pushed, so a later channel's failure still leaves the redeploy flagged.
 */
export async function restorePickedChannels(input: {
  dir: string;
  channels: ChannelId[];
  template: string;
  machine: Machine;
  gh: string;
  log: StepLog;
  markStale: () => void;
}): Promise<void> {
  const { dir, template, machine, gh, log } = input;
  const picked = channelOrder.filter((id) => input.channels.includes(id));
  const placed = await Promise.all(
    picked.map((channel) => channelInPlace({ dir, channel })),
  );
  const missing = picked.filter((_, at) => placed[at] !== true);
  if (missing.length === 0) return;
  const recorded = (await loadSetupState(dir, "channels"))?.templateRef;
  if (recorded === undefined) await recordTemplateRef(dir, template);
  const tips = async () =>
    (
      await Promise.all(
        ["HEAD", "@{u}"].map((ref) => runGit(["rev-parse", ref], { cwd: dir })),
      )
    )
      .map((tip) => tip.output)
      .join();
  for (const channel of missing) {
    const before = await tips();
    try {
      await restoreChannelModule({
        dir,
        channel,
        templateRef: recorded ?? template,
        machine,
        gh,
        log,
      });
    } finally {
      if ((await tips()) !== before) input.markStale();
    }
  }
}
