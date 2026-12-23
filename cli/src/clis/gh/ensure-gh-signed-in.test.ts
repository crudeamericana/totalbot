import { describe, expect, it } from "vitest";
import { SetupError } from "../../errors.ts";
import {
  choosingPrompt,
  result,
  scriptedMachine,
  type MachineCall,
} from "../cli-test-helpers.ts";
import type { Machine } from "../machine.ts";
import { ensureGhSignedIn } from "./ensure-gh-signed-in.ts";

type Account =
  | "repo"
  | "noScope"
  | "fineGrained"
  | "fineGrainedNoAccess"
  | "signedOut"
  | "rejected"
  | "offline";

const http = (status: string, headers: string[], body: string) =>
  result(
    status.startsWith("200") ? 0 : 1,
    [`HTTP/2.0 ${status}`, ...headers, "", body].join("\r\n"),
  );

function answerFor(account: Account, call: MachineCall) {
  if (call.args.includes("/user/repos?per_page=1"))
    return account === "fineGrained"
      ? result(0, "[]")
      : result(1, "", "gh: Forbidden (HTTP 403)");
  if (account === "signedOut")
    return result(
      4,
      "",
      "To get started with GitHub CLI, please run:  gh auth login",
    );
  if (account === "rejected")
    return http("401 Unauthorized", [], '{"message":"Bad credentials"}');
  if (account === "offline")
    return result(1, "", "error connecting to api.github.com");
  const scopes =
    account === "repo"
      ? ["X-Oauth-Scopes: repo, workflow"]
      : account === "noScope"
        ? ["X-Oauth-Scopes: read:org"]
        : [];
  return http("200 OK", scopes, '{"login":"octo"}');
}

/** gh answers as `states[0]` until a fix runs, then as the next state. */
function machine(
  states: Account[],
  input: { env?: Machine["env"]; fixCode?: number } = {},
) {
  const state = { at: 0 };
  return scriptedMachine({
    platform: "darwin",
    env: input.env,
    answer: (call) => {
      if (call.options.interactive) {
        if ((input.fixCode ?? 0) === 0)
          state.at = Math.min(state.at + 1, states.length - 1);
        return result(input.fixCode ?? 0);
      }
      return answerFor(states[state.at] ?? "signedOut", call);
    },
  });
}

async function failure(promise: Promise<unknown>): Promise<SetupError> {
  const error = await promise.then(
    () => undefined,
    (caught: Error) => caught,
  );
  if (!(error instanceof SetupError))
    return expect.unreachable("expected a SetupError");
  return error;
}

const run = (m: ReturnType<typeof machine>, choices: string[], yes = false) => {
  const { prompt } = choosingPrompt(choices);
  return ensureGhSignedIn({
    machine: m,
    gh: "gh",
    prompt,
    yes,
    info: () => undefined,
  });
};
const fixes = (m: ReturnType<typeof machine>) =>
  m.calls.filter((c) => c.options.interactive).map((c) => c.args.join(" "));

describe("ensureGhSignedIn", () => {
  it("returns the login when gh is signed in with the repo scope, asking nothing", async () => {
    const m = machine(["repo"]);
    expect(await run(m, [])).toEqual({ login: "octo" });
    expect(fixes(m)).toEqual([]);
  });

  it("offers gh auth login in the browser when signed out, then checks again", async () => {
    const m = machine(["signedOut", "repo"]);
    expect(await run(m, ["run"])).toEqual({ login: "octo" });
    expect(fixes(m)).toEqual([
      "auth login --hostname github.com --web --git-protocol https --scopes repo",
    ]);
  });

  it("treats a rejected saved sign-in like a signed-out one", async () => {
    const m = machine(["rejected", "repo"]);
    expect(await run(m, ["run"])).toEqual({ login: "octo" });
  });

  it("offers gh auth refresh when the repo scope is missing", async () => {
    const m = machine(["noScope", "repo"]);
    expect(await run(m, ["run"])).toEqual({ login: "octo" });
    expect(fixes(m)).toEqual([
      "auth refresh --hostname github.com --scopes repo",
    ]);
  });

  it("accepts a fine-grained token that can list repositories", async () => {
    expect(await run(machine(["fineGrained"]), [])).toEqual({ login: "octo" });
  });

  it("under --yes stops with the sign-in command instead of asking", async () => {
    const m = machine(["signedOut"]);
    const error = await failure(run(m, [], true));
    expect(error.userMessage).toBe("You're not signed in to the GitHub CLI");
    expect(error.fix).toContain("gh auth login --scopes repo");
    expect(fixes(m)).toEqual([]);
  });

  it("stops when the person cancels", async () => {
    const error = await failure(run(machine(["noScope"]), ["decline"]));
    expect(error.fix).toBe("Run `gh auth refresh --scopes repo`.");
  });

  it("says sign-in didn't finish when gh auth login fails", async () => {
    const m = machine(["signedOut", "repo"], { fixCode: 1 });
    const error = await failure(run(m, ["run"]));
    expect(error.userMessage).toBe("GitHub sign-in didn't finish");
  });

  it("stops after two fixes that change nothing", async () => {
    const m = machine(["signedOut"]);
    const error = await failure(run(m, ["run", "run"]));
    expect(error.userMessage).toBe("You're not signed in to the GitHub CLI");
    expect(fixes(m)).toHaveLength(2);
  });

  it("names GITHUB_TOKEN when gh rejects the token from it, and never signs in over it", async () => {
    const m = machine(["rejected"], { env: { GITHUB_TOKEN: "ghp_x" } });
    const error = await failure(run(m, ["run"]));
    expect(error.userMessage).toBe(
      "GitHub didn't accept the token in GITHUB_TOKEN",
    );
    expect(fixes(m)).toEqual([]);
  });

  it("names GH_TOKEN over GITHUB_TOKEN, as gh reads it first", async () => {
    const m = machine(["rejected"], {
      env: { GH_TOKEN: "a", GITHUB_TOKEN: "b" },
    });
    expect((await failure(run(m, []))).userMessage).toContain("GH_TOKEN");
  });

  it("says the token from the environment lacks the repo scope", async () => {
    const m = machine(["fineGrainedNoAccess"], {
      env: { GITHUB_TOKEN: "github_pat_x" },
    });
    const error = await failure(run(m, ["run"]));
    expect(error.userMessage).toBe(
      "The token in GITHUB_TOKEN can't create private repositories",
    );
  });

  it("says GitHub can't be reached when gh gets no answer", async () => {
    const error = await failure(run(machine(["offline"]), []));
    expect(error.userMessage).toBe("Couldn't reach GitHub");
  });
});
