import "server-only";
import type { ToolSet } from "ai";
import { toToolErrorResult } from "~/server/errors";

type ToolExecute = NonNullable<ToolSet[string]["execute"]>;
type ToolExecuteResult = ReturnType<ToolExecute>;

const isAsyncIterable = (
  result: ToolExecuteResult,
): result is Extract<ToolExecuteResult, AsyncIterable<object>> =>
  typeof result === "object" &&
  result !== null &&
  Symbol.asyncIterator in result;

// The SDK treats the last value a stream yields as the tool's output, so a failure ends it with the readable result.
async function* catchStreamErrors<Output>(stream: AsyncIterable<Output>) {
  try {
    yield* stream;
  } catch (error) {
    yield toToolErrorResult(error);
  }
}

/**
 * Wraps each tool's `execute` so a throw becomes a readable result the bot can act on. A streaming execute
 * (an async iterable) is returned as a stream, not inside a promise, because the SDK only streams a direct iterable.
 */
export const catchToolErrors = (tools: ToolSet): ToolSet =>
  Object.fromEntries(
    Object.entries(tools).map(([name, tool]) => {
      const { execute } = tool;
      if (execute === undefined) return [name, tool];
      const safeExecute: ToolExecute = (input, options) => {
        try {
          const result = execute(input, options);
          if (isAsyncIterable(result)) return catchStreamErrors(result);
          return Promise.resolve(result).catch(toToolErrorResult);
        } catch (error) {
          return toToolErrorResult(error);
        }
      };
      return [name, { ...tool, execute: safeExecute }];
    }),
  );
