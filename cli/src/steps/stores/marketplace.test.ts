import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadSetupState } from "../../state/setup-state.ts";
import {
  cleanTempDirs,
  json,
  stubGithub as stubFetch,
} from "../github/github-test-helpers.ts";
import { failure } from "../vercel/vercel-test-helpers.ts";
import { ensureStores } from "./stores.ts";
import {
  input,
  install,
  marketplace,
  resetClients,
  setup,
} from "./stores-test-helpers.ts";

vi.mock("../../clis/machine.ts", async () => ({
  realMachine: (
    await import("../../clis/cli-test-helpers.ts")
  ).fetchBridgeMachine(),
}));

vi.mock("pg", async () => (await import("./stores-test-helpers.ts")).pgModule);
vi.mock(
  "redis",
  async () => (await import("./stores-test-helpers.ts")).redisModule,
);

beforeEach(resetClients);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  cleanTempDirs();
});

describe("ensureStores, Marketplace", () => {
  it("records intent before each create, connects, waits for the variables the integration sets, and leaves migration to the build", async () => {
    const dir = await setup();
    const { calls, stateAtCreate } = marketplace(dir);
    const { args } = input(dir);
    expect(await ensureStores(args)).toEqual({
      migrationUrl: undefined,
      projectEnv: {},
    });

    expect(stateAtCreate[0]).toContain('"status": "intended"');
    expect(stateAtCreate[0]).toContain("my-bot-db");
    expect(stateAtCreate[1]).toContain("my-bot-redis");
    const creates = calls.filter((c) =>
      c.url.includes("/storage/stores/integration/direct"),
    );
    expect(creates.map((c) => JSON.parse(c.body ?? "{}").name)).toEqual([
      "my-bot-db",
      "my-bot-redis",
    ]);
    expect(JSON.parse(creates[0]?.body ?? "{}")).toMatchObject({
      integrationConfigurationId: "icfg_neon",
      integrationProductIdOrSlug: "neon",
      source: "cli",
      metadata: { region: "iad1", auth: false },
    });
    expect(JSON.parse(creates[1]?.body ?? "{}")).toMatchObject({
      metadata: { primaryRegion: "iad1" },
    });
    const connect = calls.find((c) =>
      c.url.includes(
        "/v1/storage/stores/store_my-bot-db/connections?teamId=team_1",
      ),
    );
    expect(JSON.parse(connect?.body ?? "{}")).toMatchObject({
      projectId: "prj_1",
    });
    expect(
      calls
        .filter((c) => c.url.includes("/env?"))
        .every((c) => !c.url.includes("decrypt")),
    ).toBe(true);

    const state = await loadSetupState(dir, "stores");
    expect(state?.resources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "neonStore",
          name: "my-bot-db",
          id: "store_my-bot-db",
          status: "created",
        }),
        expect.objectContaining({
          kind: "upstashStore",
          name: "my-bot-redis",
          status: "created",
        }),
      ]),
    );
  });

  it("reuses stores our state recorded instead of creating again", async () => {
    const dir = await setup("created");
    const { calls } = marketplace(dir, {
      stores: [
        { id: "store_my-bot-db", name: "my-bot-db" },
        { id: "store_my-bot-redis", name: "my-bot-redis" },
      ],
    });
    await ensureStores(input(dir).args);
    expect(
      calls.some(
        (c) => c.method === "POST" && c.url.includes("/integration/direct"),
      ),
    ).toBe(false);
    expect(calls.some((c) => c.url.includes("/connections"))).toBe(true);
  });

  it("reuses a store found by name when only the intent was recorded (crash before the id was saved)", async () => {
    const dir = await setup("intended");
    const { calls } = marketplace(dir, {
      stores: [
        { id: "store_a", name: "my-bot-db" },
        { id: "store_b", name: "my-bot-redis" },
      ],
    });
    await ensureStores(input(dir).args);
    expect(calls.some((c) => c.url.includes("/integration/direct"))).toBe(
      false,
    );
    expect(
      calls.some((c) =>
        c.url.includes("/v1/storage/stores/store_a/connections"),
      ),
    ).toBe(true);
    const state = await loadSetupState(dir, "stores");
    expect(state?.resources.find((r) => r.name === "my-bot-db")?.id).toBe(
      "store_a",
    );
  });

  it("refuses a same-named store Totalbot did not record", async () => {
    const dir = await setup();
    marketplace(dir, { stores: [{ id: "store_x", name: "my-bot-db" }] });
    const error = await failure(ensureStores(input(dir).args));
    expect(error.userMessage).toContain("my-bot-db");
    expect(error.fix).toContain("BOTSTACK_PROJECT_NAME");
  });

  it("treats an already-connected store (409) as connected", async () => {
    const dir = await setup("created");
    const calls = stubFetch((call) => {
      const { pathname } = new URL(call.url);
      if (pathname === "/v1/integrations/configurations")
        return json([
          install(
            new URL(call.url).searchParams.get("integrationIdOrSlug") ?? "",
            "icfg_1",
          ),
        ]);
      if (pathname === "/v1/storage/stores")
        return json({
          stores: [
            { id: "store_my-bot-db", name: "my-bot-db", status: "available" },
            {
              id: "store_my-bot-redis",
              name: "my-bot-redis",
              status: "available",
            },
          ],
        });
      if (pathname.endsWith("/connections"))
        return json({ error: {} }, { status: 409 });
      if (pathname === "/v9/projects/prj_1/env")
        return json({
          envs: [
            { key: "DATABASE_URL", type: "sensitive" },
            { key: "REDIS_URL", type: "sensitive" },
          ],
        });
      return undefined;
    });
    await ensureStores(input(dir).args);
    expect(calls.length).toBeGreaterThan(0);
  });

  it("fails naming the store when the integration never puts its variable on the project", async () => {
    const dir = await setup();
    marketplace(dir, { env: [{ key: "REDIS_URL", type: "sensitive" }] });
    const error = await failure(ensureStores(input(dir).args));
    expect(error.step).toBe("stores");
    expect(error.userMessage).toBe(
      "Vercel didn't add DATABASE_URL to the project",
    );
    expect(error.fix).toBe(
      "Check that my-bot-db is connected to the project at https://vercel.com/octo/~/stores.",
    );
  });

  it("waits until the variables appear, reading only their names", async () => {
    const dir = await setup();
    const polls = { count: 0 };
    const { calls } = marketplace(dir, {
      env: () => {
        polls.count += 1;
        return polls.count < 3
          ? []
          : [
              { key: "DATABASE_URL", type: "sensitive" },
              { key: "REDIS_URL", type: "sensitive" },
            ];
      },
    });
    await ensureStores(input(dir).args);
    expect(polls.count).toBeGreaterThanOrEqual(3);
    const envReads = calls.filter((c) => c.url.includes("/env?"));
    expect(envReads.some((c) => c.url.includes("decrypt"))).toBe(false);
  });

  it("prints the Neon limit copy with the team filled in", async () => {
    const dir = await setup();
    marketplace(dir, {
      create: () =>
        json(
          { error: { code: "limit_exceeded", message: "Store limit reached" } },
          { status: 403 },
        ),
    });
    const error = await failure(ensureStores(input(dir).args));
    expect(error.userMessage).toBe("Couldn't create the Neon database.");
    expect(error.why).toBe(
      "your Vercel team has reached the free plan's limit of 1 Neon project.",
    );
    expect(error.fix).toBe(
      "Create my-bot-db yourself at https://vercel.com/octo/~/stores on a plan you choose, delete an unused database there, or use a Postgres database you already have: set BOTSTACK_DATABASE_URL to its URL. Then run setup again.",
    );
  });

  it("prints the matching Upstash copy for Redis", async () => {
    const dir = await setup();
    marketplace(dir, {
      create: (call) =>
        call.body?.includes("my-bot-redis")
          ? json({ error: { message: "limit reached" } }, { status: 402 })
          : undefined,
    });
    const error = await failure(ensureStores(input(dir).args));
    expect(error.userMessage).toBe(
      "Couldn't create the Upstash Redis database.",
    );
    expect(error.why).toContain("limit of 1 Upstash Redis database");
    expect(error.fix).toContain("https://vercel.com/octo/~/stores");
    expect(error.fix).toContain("set BOTSTACK_REDIS_URL to its URL");
  });

  it("treats Vercel's no-free-plan 400 as the limit", async () => {
    const dir = await setup();
    marketplace(dir, {
      create: (call) =>
        call.body?.includes("my-bot-redis")
          ? json(
              {
                error: {
                  message:
                    "No free billing plans are available for product 'upstash-kv' in this integration. Use billingPlanId parameter for paid plans.",
                },
              },
              { status: 400 },
            )
          : undefined,
    });
    const error = await failure(ensureStores(input(dir).args));
    expect(error.why).toContain("limit of 1 Upstash Redis database");
    expect(error.fix).toContain("set BOTSTACK_REDIS_URL to its URL");
  });

  it("waits for a store created in the Vercel dashboard when the free plan is used up", async () => {
    const dir = await setup();
    const created = { redis: false };
    const { calls } = marketplace(dir, {
      stores: () =>
        created.redis ? [{ id: "store_paid", name: "my-bot-redis" }] : [],
      create: (call) => {
        if (!call.body?.includes("my-bot-redis")) return undefined;
        setTimeout(() => {
          created.redis = true;
        }, 5);
        return json(
          { error: { message: "No free billing plans are available" } },
          { status: 400 },
        );
      },
    });
    const { args, lines, opened } = input(dir);
    await ensureStores(args);
    expect(lines.join("\n")).toContain("pick a plan for my-bot-redis");
    expect(opened).toEqual([
      "https://vercel.com/octo/~/integrations/checkout/upstash?productSlug=upstash-kv&defaultResourceName=my-bot-redis&source=cli&metadata=%7B%22primaryRegion%22%3A%22iad1%22%7D",
    ]);
    expect(
      calls.some((c) =>
        c.url.includes("/v1/storage/stores/store_paid/connections"),
      ),
    ).toBe(true);
    const state = await loadSetupState(dir, "stores");
    expect(state?.resources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "upstashStore",
          name: "my-bot-redis",
          id: "store_paid",
          status: "created",
        }),
      ]),
    );
  });

  it("treats a suspended-for-store-count status as the limit too", async () => {
    const dir = await setup();
    marketplace(dir, {
      create: () =>
        json({
          store: {
            id: "s",
            name: "x",
            status: "limits-exceeded-suspended-store-count",
          },
        }),
    });
    const error = await failure(ensureStores(input(dir).args));
    expect(error.userMessage).toBe("Couldn't create the Neon database.");
  });

  it.each(["suspended", "uninstalled"])(
    "never connects a recorded store whose status is %s",
    async (status) => {
      const dir = await setup("created");
      const { calls } = marketplace(dir, {
        stores: [
          { id: "store_my-bot-db", name: "my-bot-db", status },
          { id: "store_my-bot-redis", name: "my-bot-redis" },
        ],
      });
      const error = await failure(ensureStores(input(dir).args));
      expect(error.userMessage).toContain("my-bot-db");
      expect(error.userMessage).toContain(status);
      expect(error.fix).toBe(
        "Restore or delete my-bot-db at https://vercel.com/octo/~/stores.",
      );
      expect(calls.some((c) => c.url.includes("/connections"))).toBe(false);
    },
  );

  it("refuses a recorded store whose usage quota is exceeded", async () => {
    const dir = await setup("created");
    marketplace(dir, {
      stores: [
        { id: "store_my-bot-db", name: "my-bot-db", usageQuotaExceeded: true },
        { id: "store_my-bot-redis", name: "my-bot-redis" },
      ],
    });
    const error = await failure(ensureStores(input(dir).args));
    expect(error.userMessage).toContain("usage quota");
  });

  it("does not recreate a recorded store that was deleted outside create-botstack", async () => {
    const dir = await setup("created");
    const { calls } = marketplace(dir, { stores: [] });
    const error = await failure(ensureStores(input(dir).args));
    expect(error.userMessage).toContain("my-bot-db");
    expect(error.why).toContain("deleted");
    expect(error.fix).toContain("BOTSTACK_PROJECT_NAME");
    expect(calls.some((c) => c.url.includes("/integration/direct"))).toBe(
      false,
    );
  });

  it("fails naming the expected product when the integration has no exact match", async () => {
    const dir = await setup();
    marketplace(dir, { products: [{ id: "prd_9", slug: "redis" }] });
    const error = await failure(ensureStores(input(dir).args));
    expect(error.userMessage).toContain("neon");
    expect(error.userMessage).toContain("product");
  });

  it("says delete an unused Redis database in the Upstash limit copy", async () => {
    const dir = await setup();
    marketplace(dir, {
      create: (call) =>
        call.body?.includes("my-bot-redis")
          ? json({ error: { message: "limit reached" } }, { status: 402 })
          : undefined,
    });
    const error = await failure(ensureStores(input(dir).args));
    expect(error.fix).toContain("delete an unused Redis database there");
  });

  it("connects with readable env vars in every environment", async () => {
    const dir = await setup();
    const { calls } = marketplace(dir);
    await ensureStores(input(dir).args);
    const connect = calls.find((c) => c.url.includes("/connections"));
    expect(JSON.parse(connect?.body ?? "{}")).toEqual({
      projectId: "prj_1",
      makeEnvVarsSensitive: false,
      envVarEnvironments: ["production", "preview", "development"],
    });
  });
});
