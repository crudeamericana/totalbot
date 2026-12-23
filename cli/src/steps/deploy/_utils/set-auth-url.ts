import { z } from "zod";
import { SetupError } from "../../../errors.ts";
import { HttpStatusError } from "../../../http/errors.ts";
import { request } from "../../../http/request.ts";

/** Upserts BETTER_AUTH_URL as encrypted for production and preview, the way the env step writes it. */
export async function setAuthUrl(input: {
  teamId: string;
  projectId: string;
  url: string;
}): Promise<void> {
  await request("vercel", {
    method: "POST",
    path: `/v10/projects/${encodeURIComponent(input.projectId)}/env?upsert=true&teamId=${encodeURIComponent(input.teamId)}`,
    body: {
      key: "BETTER_AUTH_URL",
      value: input.url,
      type: "encrypted",
      target: ["production", "preview"],
    },
    schema: z.looseObject({}),
    step: "deploy",
  }).catch((error: Error) => {
    if (error instanceof HttpStatusError)
      throw new SetupError({
        step: "deploy",
        userMessage: "Vercel would not update BETTER_AUTH_URL on the project",
        why: `Vercel answered with status ${error.status}.`,
        fix: `Check that the token can edit this project's environment variables, or set BETTER_AUTH_URL to ${input.url} in the Vercel project yourself.`,
      });
    throw error;
  });
}
