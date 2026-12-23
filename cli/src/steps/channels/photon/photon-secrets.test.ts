import { afterEach, describe, expect, it, vi } from "vitest";
import { SetupError } from "../../../errors.ts";
import { recordIntent } from "../../../state/setup-state.ts";
import { cleanTempDirs } from "../../github/github-test-helpers.ts";
import { photonSetup } from "./photon-setup.ts";
import { freshWorld, photonContext } from "./photon-test-helpers.ts";

vi.mock("./_utils/wait-ms.ts", () => ({ waitMs: async () => undefined }));

afterEach(() => {
  vi.unstubAllGlobals();
  cleanTempDirs();
});

/** Settles a promise that must reject, to its error. */
const failure = [
  (): Error => expect.unreachable("expected a failure"),
  (error: Error) => error,
] as const;

const keyLines = (lines: string[]) =>
  lines.filter((line) => line.includes("/api-keys"));

describe("photonSetup's API key", () => {
  it("revokes a key a crash left between create and record, once the new one is saved", async () => {
    const world = freshWorld({
      projects: [
        {
          projectId: "pho_prj_1",
          name: "my-bot",
          slug: "my-bot-ab12",
          billingInitialization: "completed",
        },
      ],
      apiKeys: [
        {
          apiKeyId: "pho_key_left",
          name: "botstack-my-bot",
          projectId: "pho_prj_1",
        },
        {
          apiKeyId: "pho_key_other",
          name: "someone-else",
          projectId: "pho_prj_1",
        },
      ],
    });
    const run = await photonContext({ world });
    await recordIntent(run.dir, "channels", "photonProject", "my-bot-ab12");
    await recordIntent(run.dir, "channels", "photonApiKey", "botstack-my-bot");
    const { env } = await photonSetup("imessage").provision(run.context);

    expect(keyLines(run.lines())).toEqual([
      "GET /v1/projects/pho_prj_1/api-keys",
      "POST /v1/projects/pho_prj_1/api-keys",
      "DELETE /v1/projects/pho_prj_1/api-keys/pho_key_left",
    ]);
    expect(world.apiKeys.map((k) => k.apiKeyId).sort()).toEqual([
      "pho_key_1",
      "pho_key_other",
    ]);
    expect(run.logged.lines.join("\n")).not.toContain(env.PHOTON_API_KEY);
  });

  it("leaves alone a key with no name, as Photon's dashboard can make", async () => {
    const world = freshWorld({
      projects: [
        {
          projectId: "pho_prj_1",
          name: "my-bot",
          slug: "my-bot-ab12",
          billingInitialization: "completed",
        },
      ],
      apiKeys: [{ apiKeyId: "pho_key_unnamed", projectId: "pho_prj_1" }],
    });
    const run = await photonContext({ world });
    await recordIntent(run.dir, "channels", "photonProject", "my-bot-ab12");
    await photonSetup("imessage").provision(run.context);

    expect(world.apiKeys.map((k) => k.apiKeyId).sort()).toEqual([
      "pho_key_1",
      "pho_key_unnamed",
    ]);
  });

  it("revokes the recorded key when Vercel no longer has its value, once the new one is saved", async () => {
    const world = freshWorld();
    const first = await photonContext({ world });
    const { env } = await photonSetup("imessage").provision(first.context);
    const again = await photonContext({
      world,
      existingEnv: { ...env, PHOTON_API_KEY: undefined },
    });
    const next = await photonSetup("imessage").provision({
      ...again.context,
      dir: first.dir,
    });

    const lines = keyLines(again.lines());
    expect(lines[1]).toBe("POST /v1/projects/pho_prj_1/api-keys");
    expect(lines[2]).toBe("DELETE /v1/projects/pho_prj_1/api-keys/pho_key_2");
    expect(world.apiKeys.map((k) => k.apiKeyId)).toEqual(["pho_key_4"]);
    expect(next.env.PHOTON_API_KEY).toBe("test-api-key-4");
    expect(again.logged.lines.join("\n")).not.toContain("test-api-key");
  });
});

describe("photonSetup's secrets on a re-run", () => {
  const secretNames = ["PHOTON_API_KEY", "PHOTON_WEBHOOK_SECRET"];

  it("keeps the live key and webhook when Vercel holds them as sensitive", async () => {
    const world = freshWorld();
    const first = await photonContext({ world });
    const { env } = await photonSetup("imessage").provision(first.context);
    const again = await photonContext({
      world,
      existingEnv: { PHOTON_PROJECT_ID: env.PHOTON_PROJECT_ID },
      existingEnvNames: secretNames,
    });
    const next = await photonSetup("imessage").provision({
      ...again.context,
      dir: first.dir,
    });

    expect(
      again.lines().filter((l) => /^(POST|DELETE|PATCH) /.test(l)),
    ).toEqual([]);
    expect(next).toEqual({
      env: { PHOTON_PROJECT_ID: env.PHOTON_PROJECT_ID },
      changed: false,
    });
  });

  for (const [name, gone] of [
    ["PHOTON_API_KEY", "apiKeys"],
    ["PHOTON_WEBHOOK_SECRET", "webhooks"],
  ] as const)
    it(`stops before replacing anything when a sensitive ${name} can't be matched to a live one`, async () => {
      const world = freshWorld();
      const first = await photonContext({ world });
      const { env } = await photonSetup("imessage").provision(first.context);
      if (gone === "apiKeys") world.apiKeys = [];
      else world.webhooks = [];
      const before = structuredClone(world);
      const again = await photonContext({
        world,
        existingEnv: { PHOTON_PROJECT_ID: env.PHOTON_PROJECT_ID },
        existingEnvNames: secretNames,
      });
      const error = await photonSetup("imessage")
        .provision({ ...again.context, dir: first.dir })
        .then(...failure);

      expect(error).toBeInstanceOf(SetupError);
      expect(error instanceof SetupError && error.fix).toContain(
        `Delete ${name}`,
      );
      expect(world).toEqual(before);
    });

  for (const name of secretNames)
    it(`keeps the live ${name === "PHOTON_API_KEY" ? "key" : "webhook"} when saving its replacement fails`, async () => {
      const world = freshWorld();
      const first = await photonContext({ world });
      const { env } = await photonSetup("imessage").provision(first.context);
      const again = await photonContext({
        world,
        existingEnv: { ...env, [name]: undefined },
        failSaving: name,
      });
      await photonSetup("imessage")
        .provision({ ...again.context, dir: first.dir })
        .then(...failure);

      expect(world.apiKeys.map((k) => k.apiKeyId)).toEqual(["pho_key_2"]);
      expect(world.webhooks.map((w) => w.id)).toEqual(["pho_whd_3"]);
    });
});

describe("a failed save of a secret", () => {
  for (const name of ["PHOTON_API_KEY", "PHOTON_WEBHOOK_SECRET"])
    it(`never puts ${name}'s value in the error or the log`, async () => {
      const world = freshWorld();
      const run = await photonContext({ world, failSaving: name });
      const error = await photonSetup("imessage")
        .provision(run.context)
        .then(...failure);

      expect(error).toBeInstanceOf(SetupError);
      const shown =
        error instanceof SetupError
          ? [error.message, error.why, error.fix].join("\n")
          : error.message;
      const printed = `${shown}\n${run.logged.lines.join("\n")}`;
      expect(printed).not.toMatch(/test-api-key|test-signing-secret/);
      expect(run.logged.secrets.length).toBeGreaterThan(0);
      expect(world.apiKeys.length + world.webhooks.length).toBe(
        name === "PHOTON_API_KEY" ? 0 : 1,
      );
    });
});
