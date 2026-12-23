import { vi } from "vitest";
import { publicAnswersFixture } from "../../answers/_utils/public-answers.fixture.ts";
import {
  completeStep,
  recordCreated,
  recordIntent,
  saveAnswers,
} from "../../state/setup-state.ts";
import {
  json,
  stubGithub as stubFetch,
  tempDir,
  type Call,
} from "../github/github-test-helpers.ts";

export const hobbyLine =
  "Hobby routines run every 15 minutes at most, with 5,000 runs a month.";

export async function stateDir(deployment?: string) {
  const dir = tempDir("botstack-deploy-");
  await saveAnswers(dir, publicAnswersFixture);
  await completeStep(dir, "migrate");
  if (deployment !== undefined) {
    await recordIntent(dir, "deploy", "deployment", "my-bot");
    await recordCreated(dir, "deploy", "deployment", "my-bot", deployment);
  }
  return dir;
}

export const input = (dir: string) => ({
  dir,
  teamId: "team_1",
  teamSlug: "octo",
  projectName: "my-bot",
  projectId: "prj_1",
  repoId: 42,
  productionUrl: "https://my-bot.vercel.app",
});

export async function settle<T>(promise: Promise<T>): Promise<T> {
  const progress = { finished: false };
  const outcome = promise
    .then(
      (value) => ({ value }),
      (error: Error) => ({ error }),
    )
    .finally(() => {
      progress.finished = true;
    });
  while (!progress.finished) await vi.advanceTimersByTimeAsync(5_000);
  const done = await outcome;
  if ("error" in done) throw done.error;
  return done.value;
}

export function stub(
  handler: (call: Call) => Response | undefined,
  listed: object[] = [],
) {
  return stubFetch((call) =>
    call.url.includes("/v6/deployments")
      ? json({ deployments: listed })
      : handler(call),
  );
}

export const isPost = (c: Call) => c.method === "POST";

export function sequence(states: string[]) {
  const progress = { polls: 0 };
  return (call: Call) => {
    if (isPost(call))
      return json({ id: "dpl_new", readyState: "QUEUED", url: "x.vercel.app" });
    const readyState = states[Math.min(progress.polls++, states.length - 1)];
    return json({ id: "dpl_new", readyState, url: "x.vercel.app" });
  };
}
