import { describe, expect, it } from "vitest";
import type { PromptFn } from "./prompt-fn.ts";
import { promptMissing } from "./prompt-missing.ts";

type Asked = Parameters<PromptFn["select"]>[0];
type AskedMulti = Parameters<PromptFn["multiselect"]>[0];

function recordingPrompt() {
  const selects: Asked[] = [];
  const prompt: PromptFn = {
    text: async () => "",
    password: async () => "",
    async select(question) {
      selects.push(question);
      const first = question.options[0];
      if (first === undefined) return expect.unreachable("no options");
      return first.value;
    },
    multiselect: async () => [],
  };
  return { prompt, selects };
}

describe("promptMissing, default model", () => {
  it("offers a free-credit model first, so Enter picks one", async () => {
    const { prompt, selects } = recordingPrompt();
    const answers = await promptMissing(
      {
        projectName: "my-bot",
        channels: [],
        memory: "openclaw",
      },
      prompt,
    );
    const model = selects.find((q) => q.message.startsWith("Default model"));
    expect(model?.options[0]?.hint).toBe("free");
    expect(answers.defaultModel).toBe("openai/gpt-5-mini");
  });

  it("says which models need AI Gateway credit and where to find free-credit ones", async () => {
    const { prompt, selects } = recordingPrompt();
    await promptMissing(
      {
        projectName: "my-bot",
        channels: [],
        memory: "openclaw",
      },
      prompt,
    );
    const model = selects.find((q) => q.message.startsWith("Default model"));
    expect(model?.message).toBe(
      "Default model (Vercel's free AI Gateway credit covers only models marked Free Credit at https://vercel.com/ai-gateway/models)",
    );
    const hints = Object.fromEntries(
      (model?.options ?? []).map((o) => [o.value, o.hint]),
    );
    for (const paid of [
      "anthropic/claude-opus-5.5",
      "anthropic/claude-sonnet-5.5",
      "anthropic/claude-haiku-5.5",
      "openai/gpt-6.3-astra",
      "openai/gpt-6.2-sol",
      "openai/gpt-6-luna",
      "spacexai/grok-4.7",
    ])
      expect(hints[paid]).toBe("needs AI Gateway credit");
    for (const free of [
      "openai/gpt-5-mini",
      "alibaba/qwen4-35b-a3b",
      "thinkingmachines/inkling-2-small",
      "meta/muse-ember",
      "minimax/minimax-m3.1-flash",
    ])
      expect(hints[free]).toBe("free");
    expect(model?.options.find((o) => o.value === "other")?.hint).toBe(
      "use this for a free-credit model",
    );
  });
});

describe("promptMissing, locked channels", () => {
  it("names recorded channels as already on and offers only the others", async () => {
    const asked: AskedMulti[] = [];
    const prompt: PromptFn = {
      ...recordingPrompt().prompt,
      async multiselect(question) {
        asked.push(question);
        return [];
      },
    };
    const result = await promptMissing(
      {
        projectName: "my-bot",
        defaultModel: "anthropic/claude-opus-5.5",
        memory: "openclaw",
      },
      prompt,
      { lockedChannels: ["telegram"] },
    );
    expect(asked[0]?.message).toBe("Add channels (already on: Telegram)");
    expect(asked[0]?.options.map((o) => o.value)).toEqual([
      "imessage",
      "slack",
    ]);
    expect(result.channels).toEqual(["telegram"]);
  });

  it("asks nothing about channels when every channel is already on", async () => {
    const asked: AskedMulti[] = [];
    const prompt: PromptFn = {
      ...recordingPrompt().prompt,
      async multiselect(question) {
        asked.push(question);
        return [];
      },
    };
    const result = await promptMissing(
      {
        projectName: "my-bot",
        defaultModel: "anthropic/claude-opus-5.5",
        memory: "openclaw",
      },
      prompt,
      { lockedChannels: ["imessage", "telegram", "slack"] },
    );
    expect(asked).toHaveLength(0);
    expect(result.channels).toEqual(["imessage", "telegram", "slack"]);
  });
});
