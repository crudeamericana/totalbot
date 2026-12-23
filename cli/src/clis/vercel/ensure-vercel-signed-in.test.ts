import { describe, expect, it } from "vitest";
import { SetupError } from "../../errors.ts";
import {
  choosingPrompt,
  result,
  scriptedMachine,
} from "../cli-test-helpers.ts";
import type { Machine } from "../machine.ts";
import { ensureVercelSignedIn } from "./ensure-vercel-signed-in.ts";

type State = "signedIn" | "signedOut" | "badToken" | "offline";

const answers: Record<State, ReturnType<typeof result>> = {
  signedIn: result(0, JSON.stringify({ username: "riley", teams: [] })),
  signedOut: result(1, "", "> Logged out.\n> Run `vercel login` to log in."),
  badToken: result(
    1,
    JSON.stringify({
      status: "error",
      reason: "login_required",
      message: "The token in VERCEL_TOKEN is not valid.",
    }),
  ),
  offline: result(1, "", "Error: getaddrinfo ENOTFOUND api.vercel.com"),
};

function machine(
  states: State[],
  input: { env?: Machine["env"]; fixCode?: number } = {},
) {
  const state = { at: 0 };
  return scriptedMachine({
    platform: "win32",
    env: input.env,
    answer: (call) => {
      if (call.options.interactive) {
        if ((input.fixCode ?? 0) === 0)
          state.at = Math.min(state.at + 1, states.length - 1);
        return result(input.fixCode ?? 0);
      }
      return answers[states[state.at] ?? "signedOut"];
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
  return ensureVercelSignedIn({
    machine: m,
    prompt,
    yes,
    info: () => undefined,
  });
};
const fixes = (m: ReturnType<typeof machine>) =>
  m.calls.filter((c) => c.options.interactive).map((c) => c.args.at(-1));

describe("ensureVercelSignedIn", () => {
  it("runs the pinned Vercel CLI through this Node, so it is never missing", async () => {
    const m = machine(["signedIn"]);
    expect(await run(m, [])).toEqual({ username: "riley" });
    const [call] = m.calls;
    expect(call?.command).toBe(process.execPath);
    expect(call?.args[0]).toMatch(/vercel[\\/]dist[\\/]vc\.js$/);
    expect(call?.args.slice(1)).toEqual([
      "whoami",
      "--format",
      "json",
      "--non-interactive",
    ]);
  });

  it("offers vercel login when signed out, then checks again", async () => {
    const m = machine(["signedOut", "signedIn"]);
    expect(await run(m, ["login"])).toEqual({ username: "riley" });
    expect(fixes(m)).toEqual(["login"]);
  });

  it("offers vercel signup for someone without an account", async () => {
    const m = machine(["signedOut", "signedIn"]);
    await run(m, ["signup"]);
    expect(fixes(m)).toEqual(["signup"]);
  });

  it("stops when the person cancels", async () => {
    const error = await failure(run(machine(["signedOut"]), ["cancel"]));
    expect(error.fix).toBe("Run `npx vercel login`.");
  });

  it("under --yes stops with the sign-in command instead of asking", async () => {
    const m = machine(["signedOut"]);
    const error = await failure(run(m, [], true));
    expect(error.fix).toContain("npx vercel login");
    expect(fixes(m)).toEqual([]);
  });

  it("says sign-in didn't finish when vercel login fails", async () => {
    const error = await failure(
      run(machine(["signedOut"], { fixCode: 1 }), ["login"]),
    );
    expect(error.userMessage).toBe("Vercel sign-in didn't finish");
  });

  it("names VERCEL_TOKEN when Vercel rejects it, and never signs in over it", async () => {
    const m = machine(["badToken"], { env: { VERCEL_TOKEN: "vcp_x" } });
    const error = await failure(run(m, ["login"]));
    expect(error.userMessage).toBe(
      "Vercel didn't accept the token in VERCEL_TOKEN",
    );
    expect(fixes(m)).toEqual([]);
  });

  it("says Vercel can't be reached on any other failure", async () => {
    const error = await failure(run(machine(["offline"]), []));
    expect(error.userMessage).toBe("Couldn't reach Vercel");
  });
});
