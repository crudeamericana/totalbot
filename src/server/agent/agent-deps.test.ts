import { beforeEach, describe, expect, it, vi } from "vitest";

const composio = vi.hoisted(() => ({
  create: vi.fn(),
  tools: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("~/env", () => ({
  env: { BOTSTACK_DEFAULT_MODEL: "test/model" },
}));
vi.mock("~/server/db", () => ({ db: {} }));
vi.mock("~/server/memory/memory", () => ({ createMemory: vi.fn() }));
vi.mock("~/server/clients/rate-limit", () => ({
  acquireBotLock: vi.fn(),
  enforceRateLimit: vi.fn(),
}));
vi.mock("~/server/clients/composio", () => ({
  composioClient: () => ({ create: composio.create }),
}));

import { defaultAgentDeps } from "./agent-deps";

describe("defaultAgentDeps", () => {
  beforeEach(() => {
    composio.tools.mockResolvedValue({});
    composio.create.mockResolvedValue({ tools: composio.tools });
  });

  it("fails closed without constructing or calling a generic provider session", async () => {
    const deps = await defaultAgentDeps();
    expect(await deps.composioTools("owner-1")).toEqual({});
    expect(composio.create).not.toHaveBeenCalled();
    expect(composio.tools).not.toHaveBeenCalled();
  });
});
