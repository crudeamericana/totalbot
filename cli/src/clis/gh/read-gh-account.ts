import { z } from "zod";
import { parseJson } from "../../http/_utils/parse-json.ts";
import type { Machine } from "../machine.ts";
import { parseHttpResponse } from "../parse-http-response.ts";

export type GhAccount =
  | { kind: "signedIn"; login: string; hasRepoScope: boolean }
  | { kind: "signedOut" }
  | { kind: "rejected" }
  | { kind: "unreachable"; detail: string };

const user = z.object({ login: z.string() });

/** Who gh is signed in as, and whether it can create and push private repositories. */
export async function readGhAccount(
  machine: Machine,
  gh: string,
): Promise<GhAccount> {
  const result = await machine.run(gh, ["api", "-i", "/user"], {
    timeoutMs: 30_000,
  });
  const response = parseHttpResponse(result.stdout);
  if (response === undefined)
    // gh exits 4 when it has no sign-in at all.
    return result.code === 4 || /gh auth login/.test(result.stderr)
      ? { kind: "signedOut" }
      : { kind: "unreachable", detail: result.stderr.trim() };
  if (response.status === 401) return { kind: "rejected" };
  const parsed = user.safeParse(parseJson(response.body.toString()));
  if (response.status !== 200 || !parsed.success)
    return { kind: "unreachable", detail: `HTTP ${response.status}` };

  const scopes = response.headers.get("x-oauth-scopes");
  if (scopes !== null)
    return {
      kind: "signedIn",
      login: parsed.data.login,
      hasRepoScope: scopes.split(",").some((scope) => scope.trim() === "repo"),
    };
  // Fine-grained tokens send no scope header, so listing a repository stands in for the check.
  const probe = await machine.run(gh, ["api", "/user/repos?per_page=1"], {
    timeoutMs: 30_000,
  });
  return {
    kind: "signedIn",
    login: parsed.data.login,
    hasRepoScope: probe.code === 0,
  };
}
