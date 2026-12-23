import { afterEach, describe, expect, it, vi } from "vitest";
import { SetupError } from "../../../errors.ts";
import { loadSetupState, recordIntent } from "../../../state/setup-state.ts";
import { cleanTempDirs } from "../../github/github-test-helpers.ts";
import { photonSetup } from "./photon-setup.ts";
import {
  freshWorld,
  hookUrl,
  photonContext,
  type PhotonWorld,
} from "./photon-test-helpers.ts";

vi.mock("./_utils/wait-ms.ts", () => ({ waitMs: async () => undefined }));

afterEach(() => {
  vi.unstubAllGlobals();
  cleanTempDirs();
});

const creates = (lines: string[]) =>
  lines.filter((line) => line.startsWith("POST "));

async function firstRun(world: PhotonWorld) {
  const run = await photonContext({ world });
  const provisioned = await photonSetup("imessage").provision(run.context);
  return { ...run, provisioned };
}

/** Settles a promise that must reject, to its error. */
const failure = [
  (): Error => expect.unreachable("expected a failure"),
  (error: Error) => error,
] as const;

describe("photonSetup", () => {
  it("creates project, key and webhook on a fresh run", async () => {
    const world = freshWorld();
    const { provisioned, lines, calls, saved, dir } = await firstRun(world);

    expect(creates(lines())).toEqual([
      "POST /v1/organizations/pho_org_1/projects",
      "POST /v1/projects/pho_prj_1/api-keys",
      "POST /v1/projects/pho_prj_1/webhooks/destinations",
    ]);
    const posts = calls.filter((c) => c.method === "POST");
    expect(posts[0]?.body).toEqual({
      name: "my-bot",
      slug: expect.stringMatching(/^my-bot-[a-z0-9]{4}$/),
    });
    expect(posts[1]?.body).toEqual({
      name: "botstack-my-bot",
      permissions: ["project:write", "platforms:read", "platforms:write"],
    });
    expect(posts[2]?.body).toEqual({
      apiVersion: "2026-07-01",
      enabledEvents: ["message.received"],
      name: "botstack",
      status: "enabled",
      url: hookUrl,
    });
    for (const call of calls) {
      expect(call.headers.get("Photon-Version")).toBe("2026-07-01");
      expect(call.headers.get("Authorization")).toBe(
        "Bearer test-photon-token",
      );
    }
    expect(posts.every((c) => c.headers.get("Idempotency-Key") !== null)).toBe(
      true,
    );
    expect(provisioned).toEqual({
      changed: true,
      env: {
        PHOTON_PROJECT_ID: "pho_prj_1",
        PHOTON_API_KEY: "test-api-key-2",
        PHOTON_WEBHOOK_SECRET: "test-signing-secret-3",
      },
    });
    expect(saved).toEqual([
      { PHOTON_API_KEY: "test-api-key-2" },
      { PHOTON_WEBHOOK_SECRET: "test-signing-secret-3" },
    ]);
    const resources = (await loadSetupState(dir, "channels"))?.resources;
    expect(
      resources?.map(({ kind, id, status }) => ({ kind, id, status })),
    ).toEqual([
      { kind: "photonProject", id: "pho_prj_1", status: "created" },
      { kind: "photonApiKey", id: "pho_key_2", status: "created" },
      { kind: "photonWebhook", id: "pho_whd_3", status: "created" },
    ]);
    expect(world.projects[0]?.slug).toBe(resources?.[0]?.name);
  });

  it("already done on a re-run, though Photon leaves deletedAt out of the project", async () => {
    const world = freshWorld();
    const first = await firstRun(world);
    expect(world.projects[0]).not.toHaveProperty("deletedAt");
    const again = await photonContext({
      world,
      existingEnv: first.provisioned.env,
    });
    const provisioned = await photonSetup("imessage").provision({
      ...again.context,
      dir: first.dir,
    });

    expect(again.lines()).toContain("GET /v1/projects/pho_prj_1");
    expect(provisioned).toEqual({ changed: false, env: first.provisioned.env });
    expect(creates(again.lines())).toEqual([]);
    expect(again.saved).toEqual([]);
    expect(again.logged.lines).toContain("✓ iMessage: already done");
  });

  it("continues after a crash between create and record, finding the project by its slug", async () => {
    const world = freshWorld({
      projects: [
        {
          projectId: "pho_prj_8",
          name: "my-bot-old",
          slug: "my-bot-zz99",
        },
        {
          projectId: "pho_prj_9",
          name: "my-bot",
          slug: "my-bot-ab12",
          billingInitialization: "completed",
        },
      ],
    });
    const run = await photonContext({ world });
    await recordIntent(run.dir, "channels", "photonProject", "my-bot-ab12");
    const provisioned = await photonSetup("imessage").provision(run.context);

    expect(provisioned.env.PHOTON_PROJECT_ID).toBe("pho_prj_9");
    expect(run.lines()).toContain(
      "GET /v1/organizations/pho_org_1/projects?pageSize=100&query=my-bot",
    );
    expect(run.lines()).not.toContain(
      "POST /v1/organizations/pho_org_1/projects",
    );
    expect(world.projects).toHaveLength(2);
    const project = (await loadSetupState(run.dir, "channels"))?.resources[0];
    expect(project).toMatchObject({ id: "pho_prj_9", status: "created" });
  });

  it("makes a new project when the recorded one is gone", async () => {
    const world = freshWorld();
    const first = await firstRun(world);
    world.projects = [];
    const again = await photonContext({
      world,
      existingEnv: first.provisioned.env,
    });
    const provisioned = await photonSetup("imessage").provision({
      ...again.context,
      dir: first.dir,
    });

    expect(provisioned.changed).toBe(true);
    expect(provisioned.env.PHOTON_PROJECT_ID).toBe("pho_prj_4");
    expect(creates(again.lines())).toHaveLength(3);
    expect(again.logged.lines).toContain(
      "The Photon project pho_prj_1 is gone, so setup is making a new one.",
    );
  });

  it("stops while Photon is still setting up the project's billing", async () => {
    const run = await photonContext({
      world: freshWorld({ newBilling: "pending" }),
    });
    const error = await photonSetup("imessage")
      .provision(run.context)
      .then(...failure);

    expect(error).toBeInstanceOf(SetupError);
    expect(error.message).toBe(
      "Photon is still setting up this project's billing; run setup again in a minute.",
    );
    expect(error instanceof SetupError && error.why).toContain("pho_prj_1");
    expect(
      run.lines().filter((l) => l === "GET /v1/projects/pho_prj_1"),
    ).toHaveLength(60);
    expect(run.lines().some((l) => l.endsWith("/api-keys"))).toBe(false);
  });

  it("deletes the webhook when saving its secret fails", async () => {
    const world = freshWorld();
    const run = await photonContext({
      world,
      failSaving: "PHOTON_WEBHOOK_SECRET",
    });
    const error = await photonSetup("imessage")
      .provision(run.context)
      .then(...failure);

    expect(error).toBeInstanceOf(SetupError);
    expect(world.webhooks).toEqual([]);
    expect(run.lines()).toContain(
      "DELETE /v1/projects/pho_prj_1/webhooks/destinations/pho_whd_3",
    );
    const webhook = (await loadSetupState(run.dir, "channels"))?.resources.find(
      (r) => r.kind === "photonWebhook",
    );
    expect(webhook?.status).toBe("intended");
  });

  it("replaces a webhook left at the bot's address by a crash", async () => {
    const world = freshWorld();
    const first = await firstRun(world);
    world.webhooks.push({
      id: "pho_whd_orphan",
      name: "botstack",
      url: hookUrl,
      projectId: "pho_prj_1",
    });
    const again = await photonContext({
      world,
      existingEnv: {
        ...first.provisioned.env,
        PHOTON_WEBHOOK_SECRET: undefined,
      },
    });
    await photonSetup("imessage").provision({
      ...again.context,
      dir: first.dir,
    });

    expect(world.webhooks.map((w) => w.id)).toEqual(["pho_whd_4"]);
  });

  it("says Photon refused the sign-in when the token stops working", async () => {
    const world = freshWorld();
    const first = await firstRun(world);
    world.token = "a-rotated-token";
    const again = await photonContext({
      world,
      env: { PHOTON_API_TOKEN: "test-photon-token" },
    });
    const refused = await photonSetup("imessage")
      .provision({ ...again.context, dir: first.dir })
      .then(...failure);
    expect(refused).toBeInstanceOf(SetupError);
    expect(refused.message).toBe("Photon didn't accept the sign-in");
    expect(refused instanceof SetupError && refused.fix).toContain(
      "PHOTON_API_TOKEN",
    );
  });

  it("never prints the key or signing secret", async () => {
    const { logged, provisioned } = await firstRun(freshWorld());
    const secrets = [
      provisioned.env.PHOTON_API_KEY ?? "missing",
      provisioned.env.PHOTON_WEBHOOK_SECRET ?? "missing",
      "test-photon-token",
    ];

    for (const secret of secrets) {
      expect(logged.secrets).toContain(secret);
      expect(logged.lines.join("\n")).not.toContain(secret);
    }
  });
});
