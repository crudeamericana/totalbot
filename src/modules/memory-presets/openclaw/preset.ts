import "server-only";
import { openclaw } from "@bettermemory/core/openclaw";
import type { MemoryPreset } from "~/modules/memory-presets/types";

// Group scope shares USER.md (facts about the owner) across the owner's bots; SOUL.md stays per bot.
export const openclawPreset: MemoryPreset = {
  id: "openclaw",
  plugins: [openclaw(), openclaw.userFile({ scope: "group" })],
};
