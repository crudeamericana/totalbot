import "server-only";
import { z } from "zod";

const withCode = z.object({ code: z.string() });

/** A log-safe label for a failure: its `code` or `name`, never its message (which can carry a URL). */
export const errorCode = (
  error: object | string | number | boolean | null | undefined,
) => {
  if (!(error instanceof Error)) return "NonErrorFailure";
  const parsed = withCode.safeParse(error);
  return parsed.success ? parsed.data.code : error.name;
};
