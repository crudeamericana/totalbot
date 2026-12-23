import { tool } from "ai";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { buildTools } from "~/server/agent/build-tools";

const noop = tool({
  description: "Does nothing",
  inputSchema: z.object({}),
  execute: async () => "ok",
});

describe("buildTools", () => {
  it("refuses two tools with the same name, naming both sources", () => {
    expect(() =>
      buildTools({
        composio: { memory: noop },
        memory: { memory: noop },
        bot: {},
      }),
    ).toThrow('tool "memory" comes from both composio and memory');
  });
});
