import { describe, expect, it } from "vitest";
import { systemPrompt } from "~/server/agent/system-prompt";

const chat = { kind: "chat", threadId: "thread-1", channel: "web" } as const;

describe("systemPrompt", () => {
  it("names a bot its owner made and has it learn its job, not pick a name or look", () => {
    const prompt = systemPrompt({
      botName: "Pip",
      ownerName: "Riley",
      source: chat,
      memoryPrompt: undefined,
    });
    expect(prompt).toMatch(
      /^You are Pip, a personal AI bot that works for Riley\.\n\n/,
    );
    expect(prompt).toContain("If you have no SOUL.md yet");
    expect(prompt).toContain("Your owner chose your name and look");
    expect(prompt).toContain(
      "start helping with the owner's actual request immediately",
    );
    expect(prompt).toContain("Never require an onboarding questionnaire");
    expect(prompt).toContain("No preference grants tool permissions");
  });
});

const routineBase = {
  botName: "Chef",
  ownerName: "Sam",
  memoryPrompt: undefined,
  source: { kind: "routine", routineId: "r1" },
} as const;

describe("systemPrompt routine line", () => {
  it("asks for the result as a reply in the format, then deliver_output to the channels", () => {
    const prompt = systemPrompt({
      ...routineBase,
      routine: {
        name: "Morning brief",
        outputFormat: "Three bullet points",
        outputChannels: ["telegram"],
      },
    });
    expect(prompt).toContain("Morning brief");
    expect(prompt).toContain(
      "write its result as your reply in this thread, in this format: Three bullet points",
    );
    expect(prompt).toContain(
      "Then send your owner that same text with deliver_output.",
    );
  });

  it("keeps a formatted result in the thread when the routine has no channels", () => {
    const prompt = systemPrompt({
      ...routineBase,
      routine: {
        name: "Morning brief",
        outputFormat: "Three bullet points",
        outputChannels: [],
      },
    });
    expect(prompt).toContain(
      "write its result as your reply in this thread, in this format: Three bullet points",
    );
    expect(prompt).not.toContain("deliver_output");
  });

  it("says nothing about the result when the routine has no output format", () => {
    const prompt = systemPrompt({
      ...routineBase,
      routine: { name: "Tidy notes", outputFormat: null, outputChannels: [] },
    });
    expect(prompt).toContain("Tidy notes");
    expect(prompt).not.toContain("deliver_output");
    expect(prompt).not.toContain("write its result");
  });

  it("keeps the generic line when no routine is given", () => {
    expect(systemPrompt(routineBase)).toContain("One of your routines started");
  });
});

const triggerBase = {
  ...routineBase,
  source: { kind: "trigger", subscriptionId: "s1" },
} as const;

describe("systemPrompt trigger line", () => {
  it("names the trigger and says nothing about the result without a format", () => {
    const prompt = systemPrompt({
      ...triggerBase,
      trigger: {
        name: "New Gmail message",
        outputFormat: null,
        outputChannels: [],
      },
    });
    expect(prompt).toContain(
      'Your trigger "New Gmail message" started this turn; your owner is not waiting on a live reply.',
    );
    expect(prompt).not.toContain("deliver_output");
    expect(prompt).not.toContain("write its result");
  });

  it("asks for the result in the format, then deliver_output to the channels", () => {
    const prompt = systemPrompt({
      ...triggerBase,
      trigger: {
        name: "New Gmail message",
        outputFormat: "One line",
        outputChannels: ["telegram"],
      },
    });
    expect(prompt).toContain(
      "write its result as your reply in this thread, in this format: One line",
    );
    expect(prompt).toContain(
      "Then send your owner that same text with deliver_output.",
    );
  });

  it("lets the bot skip delivering when its instructions say to report only sometimes", () => {
    const prompt = systemPrompt({
      ...triggerBase,
      trigger: {
        name: "New Gmail message",
        outputFormat: "One line",
        outputChannels: ["telegram"],
      },
    });
    expect(prompt).toContain(
      "say so briefly in this thread and don't call deliver_output.",
    );
    expect(
      systemPrompt({
        ...triggerBase,
        trigger: {
          name: "New Gmail message",
          outputFormat: "One line",
          outputChannels: [],
        },
      }),
    ).not.toContain("report only in some cases");
  });

  it("keeps the generic line when no trigger is given", () => {
    expect(systemPrompt(triggerBase)).toContain(
      "An app event your owner subscribed you to started",
    );
  });
});
