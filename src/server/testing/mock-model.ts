import "server-only";
import { MockLanguageModelV4 } from "ai/test";

type StreamResult = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>;
type StreamPart =
  StreamResult["stream"] extends ReadableStream<infer Part> ? Part : never;

/** One model call: a text reply, a tool call, or text that fails midway. `hold` keeps the stream open until it settles. */
export type MockTurn =
  | { text: string; hold?: Promise<void> }
  | { toolCall: { toolName: string; input: string } }
  | { text: string; error: Error };

const usage = {
  inputTokens: {
    total: 3,
    noCache: 3,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 2, text: 2, reasoning: undefined },
};

const partsOf = (
  turn: MockTurn,
): { head: StreamPart[]; tail: StreamPart[] } => {
  if ("toolCall" in turn) {
    return {
      head: [
        {
          type: "tool-call",
          toolCallId: "call-1",
          toolName: turn.toolCall.toolName,
          input: turn.toolCall.input,
        },
        {
          type: "finish",
          usage,
          finishReason: { unified: "tool-calls", raw: undefined },
        },
      ],
      tail: [],
    };
  }
  const head: StreamPart[] = [
    { type: "text-start", id: "text-1" },
    { type: "text-delta", id: "text-1", delta: turn.text },
  ];
  if ("error" in turn)
    return { head: [...head, { type: "error", error: turn.error }], tail: [] };
  return {
    head,
    tail: [
      { type: "text-end", id: "text-1" },
      { type: "finish", usage, finishReason: { unified: "stop", raw: "stop" } },
    ],
  };
};

/** A model that answers each call with the next turn, for `runBotTurn` tests. */
export const createMockModel = (turns: MockTurn[]) =>
  new MockLanguageModelV4({
    doStream: turns.map((turn) => {
      const { head, tail } = partsOf(turn);
      const hold = "hold" in turn ? turn.hold : undefined;
      return {
        stream: new ReadableStream<StreamPart>({
          async start(controller) {
            head.forEach((part) => controller.enqueue(part));
            await hold;
            tail.forEach((part) => controller.enqueue(part));
            controller.close();
          },
        }),
      };
    }),
  });
