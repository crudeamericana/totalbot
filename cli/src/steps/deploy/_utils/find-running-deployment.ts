import { z } from "zod";
import { SetupError } from "../../../errors.ts";
import { HttpStatusError } from "../../../http/errors.ts";
import { request } from "../../../http/request.ts";

const listSchema = z.object({
  deployments: z.array(
    z.object({
      uid: z.string(),
      state: z.string().nullish(),
      created: z.number().nullish(),
      meta: z
        .object({ githubCommitRef: z.string().nullish() })
        .loose()
        .nullish(),
    }),
  ),
});

const adoptable = ["QUEUED", "INITIALIZING", "BUILDING", "READY"];

/** The newest production deployment of the project that is running or ready, built from main (a deployment with no branch info counts) and created no earlier than `notBefore`, so the push that linked the repo is not built twice. */
export async function findRunningDeployment(input: {
  teamId: string;
  projectId: string;
  notBefore?: number;
}): Promise<{ id: string; readyState: string } | undefined> {
  const { deployments } = await request("vercel", {
    method: "GET",
    path: `/v6/deployments?projectId=${encodeURIComponent(input.projectId)}&teamId=${encodeURIComponent(input.teamId)}&target=production&limit=5`,
    schema: listSchema,
    step: "deploy",
  }).catch((error: Error) => {
    if (error instanceof HttpStatusError)
      throw new SetupError({
        step: "deploy",
        userMessage: "Vercel wouldn't list the project's deployments",
        why: `Vercel answered with status ${error.status}.`,
        fix: "Check that the token can read this project's deployments.",
      });
    throw error;
  });
  const found = deployments
    .filter(
      (d) =>
        adoptable.includes(d.state ?? "") &&
        (d.meta?.githubCommitRef ?? "main") === "main" &&
        (input.notBefore === undefined ||
          d.created == null ||
          d.created >= input.notBefore),
    )
    .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))[0];
  return found === undefined
    ? undefined
    : { id: found.uid, readyState: found.state ?? "QUEUED" };
}
