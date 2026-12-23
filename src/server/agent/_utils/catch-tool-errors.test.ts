import { tool, type ToolExecutionOptions } from "ai";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { catchToolErrors } from "~/server/agent/_utils/catch-tool-errors";
import { NotFoundError } from "~/server/errors";

const options: ToolExecutionOptions<Record<string, never>> = {
  toolCallId: "call-1",
  messages: [],
  context: {},
};

const executeOf = (tools: ReturnType<typeof catchToolErrors>, name: string) => {
  const execute = tools[name]?.execute;
  if (execute === undefined) throw new Error(`expected ${name} to execute`);
  return execute;
};

const collect = async (iterable: AsyncIterable<object | string>) => {
  const values: (object | string)[] = [];
  for await (const value of iterable) values.push(value);
  return values;
};

const isAsyncIterable = (
  value: object | string | PromiseLike<object | string>,
): value is AsyncIterable<object | string> =>
  typeof value === "object" && Symbol.asyncIterator in value;

describe("catchToolErrors", () => {
  it("turns a throwing execute into a readable result", async () => {
    const tools = catchToolErrors({
      read: tool({
        inputSchema: z.object({}),
        execute: async (): Promise<string> => {
          throw new NotFoundError("file");
        },
      }),
    });
    await expect(executeOf(tools, "read")({}, options)).resolves.toEqual({
      ok: false,
      message: "We couldn't find that file.",
    });
  });

  it("keeps a streaming execute streaming, and ends it with a readable result when it throws", async () => {
    const tools = catchToolErrors({
      search: tool({
        inputSchema: z.object({}),
        execute: async function* (): AsyncGenerator<string> {
          yield "searching";
          throw new NotFoundError("file");
        },
      }),
    });
    const result = executeOf(tools, "search")({}, options);
    if (!isAsyncIterable(result)) throw new Error("expected a stream");
    expect(await collect(result)).toEqual([
      "searching",
      { ok: false, message: "We couldn't find that file." },
    ]);
  });
});
