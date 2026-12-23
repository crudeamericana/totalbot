import { SetupError } from "../../../errors.ts";
import { HttpStatusError } from "../../../http/errors.ts";
import { request } from "../../../http/request.ts";
import { deploymentSchema } from "./deployment-schema.ts";

/** Reads one deployment; a 404 gives undefined so a resume can start a new one. */
export async function readDeployment(input: {
  teamId: string;
  deploymentId: string;
}) {
  return request("vercel", {
    method: "GET",
    path: `/v13/deployments/${encodeURIComponent(input.deploymentId)}?teamId=${encodeURIComponent(input.teamId)}`,
    schema: deploymentSchema,
    step: "deploy",
  }).catch((error: Error) => {
    if (error instanceof HttpStatusError && error.status === 404)
      return undefined;
    if (error instanceof HttpStatusError)
      throw new SetupError({
        step: "deploy",
        userMessage: "Vercel wouldn't report the deployment's status",
        why: `Vercel answered with status ${error.status}.`,
        fix: "Check that the token can read this project's deployments.",
        cause: error,
      });
    throw error;
  });
}
