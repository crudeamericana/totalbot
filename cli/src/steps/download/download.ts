import { completeStep, loadSetupState } from "../../state/setup-state.ts";
import { fetchTemplate } from "./_utils/fetch-template.ts";

/**
 * Puts the template in `dir`: copies `template` when it is a folder, otherwise fetches it as a git ref of crudeamericana/totalbot.
 * Does nothing once the setup state in `dir` has the step done.
 */
export async function download(input: {
  template: string;
  dir: string;
}): Promise<void> {
  const { template, dir } = input;
  const state = await loadSetupState(dir, "download");
  if (state?.completedSteps.includes("download")) return;

  await fetchTemplate({ template, dir, step: "download" });

  if (state !== undefined) await completeStep(dir, "download");
}
