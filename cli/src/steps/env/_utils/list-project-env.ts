import { z } from "zod";
import { SetupError } from "../../../errors.ts";
import { HttpStatusError } from "../../../http/errors.ts";
import { request } from "../../../http/request.ts";

const projectEnvSchema = z.object({
  envs: z.array(
    z.object({
      id: z.string(),
      key: z.string(),
      type: z.string(),
      target: z.array(z.string()).optional(),
    }),
  ),
});

export type ProjectEnvEntry = z.infer<typeof projectEnvSchema>["envs"][number];

/** Lists the project's variables by id, name, type and target. A listing never carries a readable value: `readEnvValue` reads one. */
export async function listProjectEnv(input: {
  teamId: string;
  projectId: string;
}): Promise<ProjectEnvEntry[]> {
  const { envs } = await request("vercel", {
    method: "GET",
    path: `/v9/projects/${encodeURIComponent(input.projectId)}/env?decrypt=false&teamId=${encodeURIComponent(input.teamId)}`,
    schema: projectEnvSchema,
    step: "env",
  }).catch((error: Error) => {
    if (error instanceof HttpStatusError)
      throw new SetupError({
        step: "env",
        userMessage: "Vercel wouldn't list the project's environment variables",
        why: `Vercel answered with status ${error.status}.`,
        fix: "Check that your Vercel account can read this project's environment variables.",
      });
    throw error;
  });
  return envs;
}
