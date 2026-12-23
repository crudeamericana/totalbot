import { completeStep } from "../../state/setup-state.ts";
import { readProductionDomain } from "../vercel/read-production-domain.ts";
import { readAuthUrl } from "./_utils/read-auth-url.ts";
import { setAuthUrl } from "./_utils/set-auth-url.ts";
import { deploy } from "./deploy.ts";
import { planLimitWarnings } from "./plan-limits.ts";

/**
 * Prints the plan-limit warnings and deploys with BETTER_AUTH_URL set to the production URL. A build made before BETTER_AUTH_URL last changed is never reused, and with `forceNew` no existing build is.
 * When the URL was only guessed and Vercel assigned another domain, it points BETTER_AUTH_URL at that domain, deploys again.
 */
export async function runDeployStep(
  input: Parameters<typeof deploy>[0] & {
    plan: Parameters<typeof planLimitWarnings>[0];
    productionUrlConfirmed: boolean;
    forceNew: boolean;
    log: { info(message: string): void };
  },
): Promise<{ deploymentId: string; url: string }> {
  for (const warning of planLimitWarnings(input.plan)) input.log.info(warning);

  const deployFor = async (url: string) => {
    const current = await readAuthUrl(input);
    if (current.sensitive)
      input.log.info(
        `BETTER_AUTH_URL is a sensitive variable, so it was left as is. It must be ${url} for sign-in to work.`,
      );
    const changed = !current.sensitive && current.value !== url;
    if (changed) await setAuthUrl({ ...input, url });
    const notBefore = changed
      ? (await readAuthUrl(input)).updatedAt
      : current.updatedAt;
    return deploy({ ...input, productionUrl: url, notBefore });
  };

  const first = await deployFor(input.productionUrl);
  const domain = input.productionUrlConfirmed
    ? undefined
    : await readProductionDomain({ ...input, step: "deploy" });
  const assigned = domain === undefined ? undefined : `https://${domain}`;
  const result =
    assigned === undefined || assigned === input.productionUrl
      ? first
      : await deployFor(assigned);
  await completeStep(input.dir, "deploy");
  return result;
}
