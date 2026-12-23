import type { PublicAnswers } from "../answers-schema.ts";

export const publicAnswersFixture: PublicAnswers = {
  projectName: "my-bot",
  defaultModel: "anthropic/claude-opus-5.5",
  selection: { channels: [], memoryPreset: "openclaw" },
  database: { kind: "marketplace" },
  redis: { kind: "marketplace" },
};
