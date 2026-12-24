import { beforeEach, describe, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({
  session: vi.fn(),
  status: vi.fn(),
  limit: vi.fn(),
}));
vi.mock("~/server/better-auth", () => ({
  auth: { api: { getSession: m.session } },
}));
vi.mock("~/server/db", () => ({ db: {} }));
vi.mock("~/server/usage/service", async (original) => ({
  ...(await original<typeof import("~/server/usage/service")>()),
  usageStatus: m.status,
  setDailyLimit: m.limit,
}));
import { POST } from "./route";
const req = (data: unknown, origin = "https://zip.example") =>
  new Request("https://zip.example/api/usage/owner", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
describe("owner usage route", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.session.mockResolvedValue({ user: { id: "alpha" } });
  });
  it("requires authenticated same origin, rejects foreign owner and invalid limit", async () => {
    m.session.mockResolvedValueOnce(null);
    expect((await POST(req({ action: "status" }))).status).toBe(401);
    expect(
      (await POST(req({ action: "status" }, "https://elsewhere.example")))
        .status,
    ).toBe(403);
    expect(
      (await POST(req({ action: "setLimit", dailyLimit: 0 }))).status,
    ).toBe(400);
    expect(
      (await POST(req({ action: "setLimit", dailyLimit: 20, ownerId: "beta" })))
        .status,
    ).toBe(400);
    expect(m.limit).not.toHaveBeenCalled();
  });
  it("applies cap to session owner only and prevents response caching", async () => {
    m.limit.mockResolvedValue({ dailyLimit: 20, admitted: 0 });
    const res = await POST(req({ action: "setLimit", dailyLimit: 20 }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(m.limit).toHaveBeenCalledExactlyOnceWith({}, "alpha", 20);
  });
});
