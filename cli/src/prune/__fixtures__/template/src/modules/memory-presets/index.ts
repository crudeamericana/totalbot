import "server-only";
import type { MemoryPreset } from "~/modules/memory-presets/types";
import { hermesPreset } from "~/modules/memory-presets/hermes/preset";
import { openclawPreset } from "~/modules/memory-presets/openclaw/preset";

const memoryPresets: readonly [MemoryPreset, ...MemoryPreset[]] = [
  hermesPreset,
  openclawPreset,
];

export const [memoryPreset] = memoryPresets;
