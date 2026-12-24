import { describe, it, expect, vi, beforeEach } from "vitest";
const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  approve: vi.fn(),
  list: vi.fn(),
}));
vi.mock("~/server/better-auth", () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock("~/server/db", () => ({ db: {} }));
vi.mock("~/server/app-actions/provider", () => ({ gmailProvider: {} }));
vi.mock("~/server/app-actions/service", () => ({
  approve: mocks.approve,
  list: mocks.list,
  Denied: class extends Error {},
}));
import { POST } from "./route";
const req = (data: unknown, origin: string | null = "https://zip.example") =>
  new Request("https://zip.example/api/app-actions/owner", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(origin ? { Origin: origin } : {}),
    },
    body: JSON.stringify(data),
  });
describe("app owner route", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getSession.mockResolvedValue({ user: { id: "alpha" } });
  });
  it("rejects unauthenticated, missing origin, foreign origin and unknown parameters", async () => {
    mocks.getSession.mockResolvedValueOnce(null);
    expect((await POST(req({ action: "list" }))).status).toBe(401);
    expect((await POST(req({ action: "list" }, null))).status).toBe(403);
    expect(
      (await POST(req({ action: "list" }, "https://elsewhere.test"))).status,
    ).toBe(403);
    expect((await POST(req({ action: "list", ownerId: "beta" }))).status).toBe(
      400,
    );
    expect(mocks.approve).not.toHaveBeenCalled();
    expect(mocks.list).not.toHaveBeenCalled();
  });
  it("uses only session owner and returns no-store response", async () => {
    mocks.approve.mockResolvedValue({ state: "succeeded" });
    const a = {
      action: "approve",
      id: "a",
      expectedHash: "a".repeat(64),
      approved: true,
    };
    const res = await POST(req(a));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(mocks.approve).toHaveBeenCalledExactlyOnceWith(
      {},
      {},
      "alpha",
      "a",
      a.expectedHash,
      true,
    );
  });
});
