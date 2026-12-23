import "server-only";
import type { MemoryPreset } from "~/modules/memory-presets/types";
/*@modules:imports*/

const memoryPresets: readonly [MemoryPreset, ...MemoryPreset[]] = [/*@modules:list*/];

export const [memoryPreset] = memoryPresets;
