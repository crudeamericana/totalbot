import { SetupError } from "../../errors.ts";
import type { PromptFn } from "../../answers/prompt-fn.ts";
import type { Machine } from "../../clis/machine.ts";
import { ensureVercelSignedIn } from "../../clis/vercel/ensure-vercel-signed-in.ts";
import type { RunLog } from "../../output/run-log.ts";
import { chooseVercelTeam } from "./_utils/choose-vercel-team.ts";
import { listVercelTeams, readVercelTeam } from "./_utils/read-vercel-teams.ts";

const knownPlans = ["hobby", "pro", "enterprise"] as const;

export type VercelSession = {
  teamId: string;
  teamSlug: string;
  plan: (typeof knownPlans)[number];
};

/** Makes sure the Vercel CLI is signed in, then picks the team: `VERCEL_TEAM_ID` wins, then the team this setup already saved, else the only team or the person's choice. */
export async function vercelSignIn(input: {
  machine: Machine;
  prompt: PromptFn;
  yes: boolean;
  info: (message: string) => void;
  log: Pick<RunLog, "write">;
  savedTeamId?: string;
}): Promise<VercelSession> {
  await ensureVercelSignedIn(input);
  const teamId = input.machine.env.VERCEL_TEAM_ID ?? input.savedTeamId ?? "";
  const freeOnly = input.machine.env.ZIPBOT_FREE_SETUP === "1";
  const teams = teamId === "" ? await listVercelTeams() : [];
  const eligible = freeOnly
    ? teams.filter((team) => team.billing?.plan === "hobby")
    : teams;
  if (freeOnly && teamId === "" && eligible.length === 0)
    throw freeHostingError();
  const team =
    teamId === ""
      ? await chooseVercelTeam(eligible, input.prompt, input.yes)
      : await readVercelTeam(teamId);
  if (freeOnly && team.billing?.plan !== "hobby") throw freeHostingError();
  const reported = team.billing?.plan ?? undefined;
  const plan = knownPlans.find((known) => known === reported);
  if (plan === undefined)
    input.log.write(
      `Vercel reported the plan "${reported ?? "none"}" for ${team.slug}; treating it as hobby, the most restrictive.`,
    );
  return { teamId: team.id, teamSlug: team.slug, plan: plan ?? "hobby" };
}

function freeHostingError() {
  return new SetupError({
    step: "vercel",
    userMessage: "Free setup needs a confirmed Vercel Hobby team",
    why: "Hobby is for personal, non-commercial projects. ZipBot won't deploy to a paid or unverified team in free setup.",
    fix: "Choose your Hobby team, switch to Local in python setup.py, or explicitly choose --allow-paid-infra for advanced hosting. No project was created by this step.",
  });
}
