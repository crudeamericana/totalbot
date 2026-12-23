import type { z } from "zod";
import { SetupError, type SetupStep } from "../../../../errors.ts";
import { HttpStatusError } from "../../../../http/errors.ts";
import { request } from "../../../../http/request.ts";

const keysPage = "https://dashboard.composio.dev/~/project/api-keys";

/**
 * One Composio REST call with the project's key: the published `/api/v3` first, then `/api/v3.1` (the SDK's) if that 404s, since which of the two the CLI should use isn't pinned.
 * A 404 from both stays an HttpStatusError for the caller to read as "gone"; any other refusal is a SetupError naming `action`. The key and response bodies never reach the copy.
 */
export async function callComposio<T>(input: {
  apiKey: string;
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /** The path after the version, such as `/auth_configs`. */
  path: string;
  body?: object;
  schema: z.ZodType<T>;
  step: SetupStep;
  /** What setup was doing, for the error: "create the Slack auth config". */
  action: string;
}): Promise<T> {
  const send = (version: "v3" | "v3.1") =>
    request("composio", {
      method: input.method,
      path: `/api/${version}${input.path}`,
      headers: { "x-api-key": input.apiKey },
      body: input.body,
      schema: input.schema,
      step: input.step,
    });
  return send("v3")
    .catch((error: Error) => {
      if (error instanceof HttpStatusError && error.status === 404)
        return send("v3.1");
      throw error;
    })
    .catch((error: Error) => {
      if (!(error instanceof HttpStatusError) || error.status === 404)
        throw error;
      if (error.status === 401 || error.status === 403)
        throw new SetupError({
          step: input.step,
          userMessage: "Composio didn't accept the API key",
          why: `Composio answered with status ${error.status} when setup tried to ${input.action}.`,
          fix: `Check COMPOSIO_API_KEY on the Vercel project, or make a new key at ${keysPage} and set COMPOSIO_API_KEY to it.`,
          nextCommand: "resume",
          cause: error,
        });
      throw new SetupError({
        step: input.step,
        userMessage: `Composio wouldn't ${input.action}`,
        why: `Composio answered with status ${error.status}.`,
        fix: "Check https://status.composio.dev, then run setup again.",
        nextCommand: "resume",
        cause: error,
      });
    });
}
