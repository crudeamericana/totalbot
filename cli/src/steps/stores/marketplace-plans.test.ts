import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanTempDirs,
  json,
  stubGithub as stubFetch,
} from "../github/github-test-helpers.ts";
import { chooseFreePlan } from "./_utils/free-plan.ts";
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

describe("cardless free setup", () => {
  const free = {
    id: "free",
    name: "Free",
    cost: "$0/month",
    paymentMethodRequired: false,
  };
  it("requires an unambiguous available free plan that needs no card or payment", () => {
    expect(chooseFreePlan([free])).toEqual(free);
    for (const unsafe of [
      { ...free, cost: "$0 then $5" },
      { ...free, cost: "" },
      { ...free, name: "Trial" },
      { ...free, paymentMethodRequired: true },
      { ...free, paymentMethodRequired: undefined },
      { ...free, disabled: true },
      { ...free, initialCharge: "$5" },
      { ...free, preauthorizationAmount: 1 },
      { ...free, type: "prepayment" },
      { ...free, minimumAmount: "5.00" },
      { ...free, maximumAmountAutoPurchasePerPeriod: 5 },
      { ...free, quote: [{ amount: "1.01" }] },
    ])
      expect(chooseFreePlan([unsafe])).toBeUndefined();
    expect(chooseFreePlan([free, { ...free, id: "another" }])).toBeUndefined();
    expect(chooseFreePlan([free], "paid")).toBeUndefined();
  });
  it("selects the explicit plan id for both free stores", async () => {
    const dir = await setup();
    const { calls } = marketplace(dir, { plans: [free] });
    await ensureStores({ ...input(dir).args, freeOnly: true });
    expect(
      calls.filter((c) => new URL(c.url).pathname.endsWith("/plans")),
    ).toHaveLength(2);
    const creates = calls.filter((c) =>
      c.url.includes("/storage/stores/integration/direct"),
    );
    expect(creates).toHaveLength(2);
    for (const call of creates)
      expect(JSON.parse(call.body ?? "{}").billingPlanId).toBe("free");
  });
  it("never creates a store on a paid or unverified plan", async () => {
    const dir = await setup();
    const { calls } = marketplace(dir, {
      plans: [free],
      installs: (call) =>
        json([
          {
            ...install("neon", "icfg_neon"),
            billingPlan: { id: "scale_v3", scope: "installation" },
          },
        ]),
    });
    const open = vi.fn();
    await expect(
      ensureStores({ ...input(dir).args, freeOnly: true, open }),
    ).rejects.toMatchObject({
      userMessage: expect.stringContaining("No verified no-card Free plan"),
    });
    expect(calls.some((c) => c.url.includes("integration/direct"))).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });
  it("never opens paid checkout after free allocation is exhausted", async () => {
    const dir = await setup();
    marketplace(dir, {
      plans: [free],
      create: () =>
        json(
          { error: { message: "No free billing plans are available" } },
          { status: 400 },
        ),
    });
    const open = vi.fn();
    await expect(
      ensureStores({ ...input(dir).args, freeOnly: true, open }),
    ).rejects.toMatchObject({
      userMessage: expect.stringContaining("No verified no-card Free plan"),
    });
    expect(open).not.toHaveBeenCalled();
  });
  it("does not reconnect a previously created store without confirming its current plan", async () => {
    const dir = await setup("created");
    const { calls } = marketplace(dir, {
      stores: [{ id: "store_my-bot-db", name: "my-bot-db" }],
    });
    const confirmExistingFree = vi.fn().mockResolvedValue(false);
    await expect(
      ensureStores({ ...input(dir).args, freeOnly: true, confirmExistingFree }),
    ).rejects.toMatchObject({
      userMessage: expect.stringContaining("No verified no-card Free plan"),
    });
    expect(confirmExistingFree).toHaveBeenCalledWith("Neon", "my-bot-db");
    expect(calls.some((c) => c.url.endsWith("/connections"))).toBe(false);
  });
});
