import { afterEach, describe, expect, it, vi } from "vitest";
import { SetupError } from "../../../errors.ts";
import { cleanTempDirs } from "../../github/github-test-helpers.ts";
import { photonSetup } from "./photon-setup.ts";
import {
  freshWorld,
  photonContext,
  signInLink,
  type PhotonWorld,
} from "./photon-test-helpers.ts";

const waits = vi.hoisted((): number[] => []);
vi.mock("./_utils/wait-ms.ts", () => ({
  waitMs: async (ms: number) => {
    waits.push(ms);
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  cleanTempDirs();
  waits.length = 0;
});

const signIn = async (world: PhotonWorld, over = {}) => {
  const run = await photonContext({ world, env: {}, terminal: true, ...over });
  const outcome = await photonSetup("imessage")
    .provision(run.context)
    .then(
      (provisioned) => ({ provisioned, error: undefined }),
      (error: Error) => ({ provisioned: undefined, error }),
    );
  return { ...run, ...outcome };
};
const authLines = (lines: string[]) =>
  lines.filter((line) => line.includes("/v1/auth/"));

describe("Photon sign-in", () => {
  it("shows and opens the link, waits while the approval is pending, then works as the account", async () => {
    const world = freshWorld({
      deviceAnswers: ["authorization_pending", "authorization_pending"],
    });
    const run = await signIn(world);

    expect(run.error).toBeUndefined();
    expect(run.opened).toEqual([signInLink]);
    expect(run.logged.lines).toContain(
      "Sign in to Photon: open the link below and approve the code ABCD-EFGH.",
    );
    expect(run.logged.lines).toContain(signInLink);
    expect(run.logged.lines).toContain(
      "✓ Signed in to Photon as me@example.com",
    );
    expect(authLines(run.lines())).toEqual([
      "POST /v1/auth/device/code",
      "POST /v1/auth/device/token",
      "POST /v1/auth/device/token",
      "POST /v1/auth/device/token",
    ]);
    expect(run.calls[1]?.body).toEqual({
      device_code: "test-device-code",
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    });
    expect(waits).toEqual([5000, 5000, 5000]);
    expect(run.logged.secrets).toContain("test-photon-token");
    expect(run.logged.lines.join("\n")).not.toContain("test-photon-token");
  });

  it("signs in once per run: the webhook step reuses the token", async () => {
    const world = freshWorld();
    const run = await signIn(world);
    await photonSetup("imessage").connect({
      ...run.context,
      existingEnv: run.provisioned?.env ?? {},
    });

    expect(
      authLines(run.lines()).filter((l) => l.endsWith("/device/code")),
    ).toHaveLength(1);
  });

  it("waits 5 seconds longer after each slow_down", async () => {
    const run = await signIn(freshWorld({ deviceAnswers: ["slow_down"] }));
    expect(run.error).toBeUndefined();
    expect(waits).toEqual([5000, 10000]);
  });

  for (const [answer, message] of [
    ["access_denied", "Photon sign-in was declined"],
    ["expired_token", "The Photon sign-in code expired"],
  ] as const)
    it(`stops when Photon answers ${answer}`, async () => {
      const world = freshWorld({ deviceAnswers: [answer] });
      const run = await signIn(world);
      expect(run.error).toBeInstanceOf(SetupError);
      expect(run.error?.message).toBe(message);
      expect(run.lines().some((l) => l.includes("/projects"))).toBe(false);
    });

  it("gives up when nobody approves before the code expires", async () => {
    const world = freshWorld({
      deviceAnswers: Array.from({ length: 200 }, () => "authorization_pending"),
    });
    const run = await signIn(world);
    expect(run.error?.message).toBe("The Photon sign-in code expired");
    expect(waits.reduce((sum, ms) => sum + ms, 0)).toBe(600_000);
  });

  it("refreshes the token a minute before it expires", async () => {
    const run = await signIn(freshWorld({ grantSeconds: 30 }));
    expect(run.error).toBeUndefined();
    const refreshes = run.calls.filter(
      (c) => c.body?.grant_type === "refresh_token",
    );
    expect(refreshes.length).toBeGreaterThan(0);
    expect(run.logged.secrets).toContain(
      String(refreshes[0]?.body?.refresh_token),
    );
  });

  it("uses PHOTON_API_TOKEN without signing in", async () => {
    const run = await signIn(freshWorld(), {
      env: { PHOTON_API_TOKEN: "test-photon-token" },
      yes: true,
      terminal: false,
    });
    expect(run.error).toBeUndefined();
    expect(authLines(run.lines())).toEqual([]);
    expect(run.opened).toEqual([]);
  });

  it("under --yes with no terminal names PHOTON_API_TOKEN instead of asking", async () => {
    const run = await signIn(freshWorld(), { yes: true, terminal: false });
    expect(run.error instanceof SetupError && run.error.fix).toContain(
      "PHOTON_API_TOKEN",
    );
    expect(run.lines()).toEqual([]);
    expect(run.asked).toEqual([]);
  });
});

describe("the Photon organization", () => {
  const two = [
    { organizationId: "pho_org_1", name: "Work" },
    { organizationId: "pho_org_2", name: "Home" },
  ];

  it("asks which one when the account has several", async () => {
    const run = await signIn(freshWorld({ organizations: two }), {
      env: { PHOTON_API_TOKEN: "test-photon-token" },
      pickOrganization: "pho_org_2",
    });
    expect(run.asked).toEqual([
      "Which Photon organization should the bot's project go in?",
    ]);
    expect(run.lines()).toContain("POST /v1/organizations/pho_org_2/projects");
  });

  it("under --yes names PHOTON_ORGANIZATION_ID, and uses it when set", async () => {
    const world = freshWorld({ organizations: two });
    const refused = await signIn(world, {
      env: { PHOTON_API_TOKEN: "test-photon-token" },
      yes: true,
    });
    expect(refused.error instanceof SetupError && refused.error.fix).toContain(
      "PHOTON_ORGANIZATION_ID",
    );
    expect(world.projects).toEqual([]);

    const chosen = await signIn(world, {
      env: {
        PHOTON_API_TOKEN: "test-photon-token",
        PHOTON_ORGANIZATION_ID: "pho_org_2",
      },
      yes: true,
    });
    expect(chosen.lines()).not.toContain("GET /v1/organizations?pageSize=100");
    expect(chosen.lines()).toContain(
      "POST /v1/organizations/pho_org_2/projects",
    );
  });
});
