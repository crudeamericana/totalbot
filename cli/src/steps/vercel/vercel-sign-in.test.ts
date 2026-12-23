import { afterEach, describe, expect, it, vi } from "vitest";
import { fakePrompt } from "../github/github-test-helpers.ts";

const vercel = vi.hoisted(() => ({
  team: (id: string) => ({
    id,
    slug: `slug-${id}`,
    billing: { plan: "pro" },
  }),
  listVercelTeams: vi.fn(),
  readVercelTeam: vi.fn(),
}));
vi.mock("../../clis/vercel/ensure-vercel-signed-in.ts", () => ({
  ensureVercelSignedIn: vi.fn(async () => ({ username: "someone" })),
}));
vi.mock("./_utils/read-vercel-teams.ts", () => ({
  listVercelTeams: vercel.listVercelTeams,
  readVercelTeam: vercel.readVercelTeam,
}));

const { vercelSignIn } = await import("./vercel-sign-in.ts");

const signIn = (
  env: Record<string, string>,
  savedTeamId?: string,
  prompt = fakePrompt([]).prompt,
) =>
  vercelSignIn({
    machine: {
      platform: "darwin",
      env,
      run: async () => ({ code: 0, stdout: Buffer.from(""), stderr: "" }),
      isFile: () => false,
    },
    prompt,
    yes: false,
    info: () => undefined,
    log: { write: () => undefined },
    savedTeamId,
  });

afterEach(() => vi.clearAllMocks());

describe("vercelSignIn", () => {
  it("reuses the team this setup saved instead of asking again", async () => {
    vercel.readVercelTeam.mockImplementation(async (id: string) =>
      vercel.team(id),
    );
    await expect(signIn({}, "team_saved")).resolves.toMatchObject({
      teamId: "team_saved",
    });
    expect(vercel.listVercelTeams).not.toHaveBeenCalled();
  });

  it("lets VERCEL_TEAM_ID win over the saved team", async () => {
    vercel.readVercelTeam.mockImplementation(async (id: string) =>
      vercel.team(id),
    );
    await expect(
      signIn({ VERCEL_TEAM_ID: "team_env" }, "team_saved"),
    ).resolves.toMatchObject({ teamId: "team_env" });
  });

  it("asks when nothing is saved and there are several teams", async () => {
    vercel.listVercelTeams.mockResolvedValue([
      vercel.team("a"),
      vercel.team("b"),
    ]);
    const { prompt, asked } = fakePrompt([], ["slug-b"]);
    await expect(signIn({}, undefined, prompt)).resolves.toMatchObject({
      teamId: "b",
    });
    expect(asked).toEqual(["Which Vercel team should own the project?"]);
  });
});
