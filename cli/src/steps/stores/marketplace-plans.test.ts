import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanTempDirs,
  json,
  stubGithub as stubFetch,
} from "../github/github-test-helpers.ts";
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

describe("ensureStores, Marketplace plans and other stores", () => {
  it("creates each store on the plan its integration's installation is on, so a paid team is never moved to the free plan", async () => {
    const dir = await setup();
    const { calls } = marketplace(dir, {
      installs: (call) => {
        const slug = new URL(call.url).searchParams.get("integrationIdOrSlug");
        return json([
          {
            ...install(slug ?? "", `icfg_${slug}`),
            billingPlan:
              slug === "neon"
                ? { id: "scale_v3", scope: "installation" }
                : { id: "payg", scope: "resource" },
          },
        ]);
      },
    });
    await ensureStores(input(dir).args);
    const bodies = calls
      .filter((c) => c.url.includes("/storage/stores/integration/direct"))
      .map((c) => JSON.parse(c.body ?? "{}"));
    expect(bodies[0]).toMatchObject({ billingPlanId: "scale_v3" });
    expect(bodies[1]).not.toHaveProperty("billingPlanId");
  });

  it("leaves the plan to Vercel when the installation reports none", async () => {
    const dir = await setup();
    const { calls } = marketplace(dir);
    await ensureStores(input(dir).args);
    const bodies = calls
      .filter((c) => c.url.includes("/storage/stores/integration/direct"))
      .map((c) => JSON.parse(c.body ?? "{}"));
    expect(bodies).toHaveLength(2);
    for (const body of bodies) expect(body).not.toHaveProperty("billingPlanId");
  });

  it("accepts other stores on the team that have no status, like Edge Config", async () => {
    const dir = await setup("created");
    stubFetch((call) => {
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
            { id: "ecfg_1", name: "flags", status: null },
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
  });
});
