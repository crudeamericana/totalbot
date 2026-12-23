import { loadSetupState } from "../../state/setup-state.ts";

/** The address the live deployment was built for, as recorded with it once deploy has completed; undefined before then. */
export async function readDeployedUrl(input: {
  dir: string;
  projectName: string;
}): Promise<string | undefined> {
  const state = await loadSetupState(input.dir, "vercel");
  if (state?.completedSteps.includes("deploy") !== true) return undefined;
  const recorded = state.resources.find(
    (r) =>
      r.kind === "deployment" &&
      r.name === input.projectName &&
      r.status === "created",
  );
  return recorded?.url;
}
