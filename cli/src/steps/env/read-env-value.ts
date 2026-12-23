import { z } from "zod";
import { SetupError, type SetupStep } from "../../errors.ts";
import { HttpStatusError } from "../../http/errors.ts";
import { request } from "../../http/request.ts";

const envValueSchema = z.object({
  decrypted: z.boolean().optional(),
  value: z.string().optional(),
});

/** One variable's plain value. Vercel decrypts only on this single-entry read, never in a listing; a sensitive entry has no value, so it is undefined. */
export async function readEnvValue(input: {
  teamId: string;
  projectId: string;
  envId: string;
  key: string;
  step: SetupStep;
}): Promise<string | undefined> {
  const entry = await request("vercel", {
    method: "GET",
    path: `/v1/projects/${encodeURIComponent(input.projectId)}/env/${encodeURIComponent(input.envId)}?teamId=${encodeURIComponent(input.teamId)}`,
    schema: envValueSchema,
    step: input.step,
  }).catch((error: Error) => {
    if (error instanceof HttpStatusError)
      throw new SetupError({
        step: input.step,
        userMessage: `Vercel wouldn't read ${input.key} on the project`,
        why: `Vercel answered with status ${error.status}.`,
        fix: "Check that your Vercel account can read this project's environment variables.",
      });
    throw error;
  });
  return entry.decrypted === true && entry.value ? entry.value : undefined;
}
