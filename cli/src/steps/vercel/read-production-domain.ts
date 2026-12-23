import { z } from "zod";
import { HttpStatusError } from "../../http/errors.ts";
import { request } from "../../http/request.ts";
import type { SetupStep } from "../../errors.ts";

const domainsSchema = z.object({
  domains: z.array(
    z.object({
      name: z.string(),
      redirect: z.string().nullish(),
      gitBranch: z.string().nullish(),
      verified: z.boolean().optional(),
    }),
  ),
});

/**
 * The project's production domain, from GET /v9/projects/{id}/domains: a `*.vercel.app` one if listed, else a verified other one, else any. Undefined while Vercel lists none.
 * A team with a default custom domain gives a new project only that domain (`<name>.preview.example.com`), with no `*.vercel.app` at all.
 */
export async function readProductionDomain(input: {
  teamId: string;
  projectId: string;
  step: SetupStep;
}): Promise<string | undefined> {
  const listed = await request("vercel", {
    method: "GET",
    path: `/v9/projects/${encodeURIComponent(input.projectId)}/domains?teamId=${encodeURIComponent(input.teamId)}`,
    schema: domainsSchema,
    step: input.step,
  }).catch((error: Error) => {
    if (error instanceof HttpStatusError && error.status === 404)
      return { domains: [] };
    throw error;
  });
  const production = listed.domains.filter(
    (domain) => !domain.redirect && !domain.gitBranch,
  );
  return (
    production.find((domain) => domain.name.endsWith(".vercel.app")) ??
    production.find((domain) => domain.verified !== false) ??
    production[0]
  )?.name;
}
