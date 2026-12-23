import { z } from "zod";
import type { moduleKinds } from "./module-manifest.ts";

export const selectionSchema = z.object({
  channels: z
    .array(z.enum(["slack", "telegram", "imessage"]))
    .refine((channels) => new Set(channels).size === channels.length, {
      message: "Pick each channel at most once",
    }),
  memoryPreset: z.enum(["openclaw", "hermes"]),
});

export type ChannelId = Selection["channels"][number];
export type Selection = z.infer<typeof selectionSchema>;

export function selectedModuleIds(
  selection: Selection,
): Record<(typeof moduleKinds)[number], readonly string[]> {
  return {
    channels: selection.channels,
    "memory-presets": [selection.memoryPreset],
  };
}
