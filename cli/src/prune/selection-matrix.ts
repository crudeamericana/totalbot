import type { Selection } from "./selection.ts";

/** The smallest set of selections that covers every channel alone and together, both presets, and no channels. */
export const selectionMatrix = [
  { channels: [], memoryPreset: "hermes" },
  { channels: ["slack"], memoryPreset: "openclaw" },
  { channels: ["telegram"], memoryPreset: "hermes" },
  { channels: ["imessage"], memoryPreset: "openclaw" },
  { channels: ["slack", "telegram", "imessage"], memoryPreset: "hermes" },
] as const satisfies readonly Selection[];
