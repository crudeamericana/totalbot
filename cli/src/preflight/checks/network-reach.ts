import { services, type Service } from "../../http/service.ts";
import type { PreflightProblem } from "../preflight-problem.ts";

const needed: Service[] = ["github", "vercel", "composio"];

/** Any HTTP answer counts as reachable; only a timeout or a refused connection is a problem. */
export async function checkNetworkReach(): Promise<PreflightProblem[]> {
  const results = await Promise.all(
    needed.map(async (service): Promise<PreflightProblem | undefined> => {
      const { label, baseUrl, statusPage } = services[service];
      try {
        await fetch(baseUrl, {
          method: "HEAD",
          signal: AbortSignal.timeout(5000),
        });
        return undefined;
      } catch {
        return {
          what: `Cannot reach ${label} (no answer in 5 seconds)`,
          fix: `Check your internet connection, VPN or proxy, and ${statusPage}.`,
        };
      }
    }),
  );
  return results.filter((p) => p !== undefined);
}
