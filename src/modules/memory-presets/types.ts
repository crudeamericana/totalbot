import type { Plugin } from "@bettermemory/core";

/** @public Used by consumers of the registry. */
export type MemoryPresetId = "openclaw" | "hermes";

export type MemoryPreset = {
  id: MemoryPresetId;
  plugins: ReadonlyArray<Plugin | readonly Plugin[]>;
  /** A line for the system prompt about how this preset's memory tools divide the work. */
  prompt?: string;
};
