import { z } from "zod";
import { SetupError } from "../../../errors.ts";
import { HttpStatusError } from "../../../http/errors.ts";
import { request } from "../../../http/request.ts";
import { readEnvValue } from "../../env/read-env-value.ts";

const envSchema = z.object({
  envs: z.array(
    z.object({
      id: z.string(),
      key: z.string(),
      type: z.string(),
      target: z.array(z.string()).optional(),
      updatedAt: z.number().nullish(),
    }),
  ),
});

/** The project's production BETTER_AUTH_URL and when it last changed. A sensitive entry has no readable value. */
export async function readAuthUrl(input: {
  teamId: string;
  projectId: string;
}): Promise<{ value?: string; sensitive: boolean; updatedAt?: number }> {
  const { envs } = await request("vercel", {
    method: "GET",
    path: `/v9/projects/${encodeURIComponent(input.projectId)}/env?decrypt=false&teamId=${encodeURIComponent(input.teamId)}`,
    schema: envSchema,
    step: "deploy",
  }).catch((error: Error) => {
    if (error instanceof HttpStatusError)
      throw new SetupError({
        step: "deploy",
        userMessage: "Vercel wouldn't list the project's environment variables",
        why: `Vercel answered with status ${error.status}.`,
        fix: "Check that the token can read this project's environment variables.",
      });
    throw error;
  });
  const entries = envs.filter((e) => e.key === "BETTER_AUTH_URL");
  const entry =
    entries.find((e) => e.target?.includes("production")) ?? entries[0];
  return {
    value:
      entry === undefined || entry.type === "sensitive"
        ? undefined
        : await readEnvValue({
            ...input,
            envId: entry.id,
            key: "BETTER_AUTH_URL",
            step: "deploy",
          }),
    sensitive: entry?.type === "sensitive",
    updatedAt: entry?.updatedAt ?? undefined,
  };
}
