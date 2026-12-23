import {
  json,
  stubGithub as stubFetch,
} from "../github/github-test-helpers.ts";
import { envEntry, fakeVercelEnv } from "../env/fake-vercel-env.ts";
import { isPost } from "./deploy-test-helpers.ts";

type FakeDeployment = { uid: string; created: number };

/** A Vercel project with one BETTER_AUTH_URL entry (served by `fakeVercelEnv`), a production domain, and deployments that are READY as soon as they exist; timestamps come from the faked Date. */
export function fakeVercelProject(start: {
  domain?: string;
  authUrl: string;
  authUpdatedAt: number;
  deployments?: FakeDeployment[];
}) {
  const env = fakeVercelEnv([
    envEntry("BETTER_AUTH_URL", start.authUrl, {
      updatedAt: start.authUpdatedAt,
    }),
  ]);
  const world = {
    get authUrl() {
      return env.world.entries.find((e) => e.key === "BETTER_AUTH_URL")?.value;
    },
    get envWrites() {
      return env.world.writes.length;
    },
    deployments: [...(start.deployments ?? [])],
    deploymentPosts: 0,
  };
  const calls = stubFetch((call) => {
    if (call.url.includes("/domains"))
      return json({
        domains: start.domain === undefined ? [] : [{ name: start.domain }],
      });
    const envAnswer = env.respond(call);
    if (envAnswer !== undefined) return envAnswer;
    if (call.url.includes("/v6/deployments"))
      return json({
        deployments: world.deployments.map((d) => ({ ...d, state: "READY" })),
      });
    if (isPost(call)) {
      world.deploymentPosts++;
      const made = { uid: `dpl_${world.deploymentPosts}`, created: Date.now() };
      world.deployments.unshift(made);
      return json({
        id: made.uid,
        readyState: "QUEUED",
        createdAt: made.created,
      });
    }
    const found = world.deployments.find((d) => call.url.includes(d.uid));
    return found === undefined
      ? undefined
      : json({ id: found.uid, readyState: "READY", createdAt: found.created });
  });
  return { world, calls };
}
