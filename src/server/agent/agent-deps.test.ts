import { beforeEach, describe, expect, it, vi } from "vitest";

const composio = vi.hoisted(() => ({
  local: vi.fn(() => false),
  localModel: vi.fn(() => ({ modelId: "reviewed-local" })),
  create: vi.fn(),
  tools: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("~/env", () => ({
  env: { BOTSTACK_DEFAULT_MODEL: "test/model" },
}));
vi.mock("~/server/model-access/local-model", () => ({
  localConfigured: composio.local,
  localLanguageModel: composio.localModel,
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
    composio.local.mockReturnValue(false);
    composio.tools.mockResolvedValue({});
    composio.create.mockResolvedValue({ tools: composio.tools });
  });

  it("uses the selected local adapter without looking up cloud credentials", async () => {
    composio.local.mockReturnValue(true);
    const deps = await defaultAgentDeps("owner-1");
    expect(deps.model).toEqual({ modelId: "reviewed-local" });
    expect(composio.localModel).toHaveBeenCalled();
  });
  it("fails closed without constructing or calling a generic provider session", async () => {
    const deps = await defaultAgentDeps();
    expect(await deps.composioTools("owner-1")).toEqual({});
    expect(composio.create).not.toHaveBeenCalled();
    expect(composio.tools).not.toHaveBeenCalled();
  });
});
