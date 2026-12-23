import { z } from "zod";
import { SetupError } from "../../../errors.ts";
import { HttpStatusError } from "../../../http/errors.ts";
import { request } from "../../../http/request.ts";
import { vercelTeamSchema, type VercelTeam } from "./vercel-team.ts";

/** Lists the teams the Vercel CLI's account can see. */
export async function listVercelTeams(): Promise<VercelTeam[]> {
  const { teams } = await request("vercel", {
    method: "GET",
    path: "/v2/teams?limit=100",
    schema: z.object({ teams: z.array(vercelTeamSchema) }),
    step: "vercel",
  });
  return teams;
}

/** Reads one team; an account that cannot see `teamId` gets the "can't reach team" error. */
export async function readVercelTeam(teamId: string): Promise<VercelTeam> {
  return request("vercel", {
    method: "GET",
    path: `/v2/teams/${encodeURIComponent(teamId)}`,
    schema: vercelTeamSchema,
    step: "vercel",
  }).catch((error: Error) => {
    if (
      error instanceof HttpStatusError &&
      [401, 403, 404].includes(error.status)
    )
      throw new SetupError({
        step: "vercel",
        userMessage: `Your Vercel account can't reach team ${teamId}`,
        why: "The Vercel CLI is signed in to an account outside that team, or the team id is mistyped.",
        fix: "Fix VERCEL_TEAM_ID, or sign the Vercel CLI in to an account in that team (`npx vercel login`).",
        cause: error,
      });
    throw error;
  });
}
