import { beforeEach, describe, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({ session: vi.fn(), act: vi.fn() }));
vi.mock("~/server/better-auth", () => ({
  auth: { api: { getSession: m.session } },
}));
vi.mock("~/server/db", () => ({ db: {} }));
vi.mock("~/server/clients/rate-limit", () => ({ enforceRateLimit: vi.fn() }));
vi.mock("~/env", () => ({ env: { BETTER_AUTH_SECRET: "synthetic" } }));
vi.mock("~/server/agent-mail/provider", () => ({
  agentMailProvider: () => ({}),
}));
vi.mock("~/server/agent-mail/service", () => ({ mailAction: m.act }));
import { POST } from "./route";
const req = (data: unknown, origin = "https://zip.example") =>
  new Request("https://zip.example/api/agent-mail/owner", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
describe("AgentMail owner route", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.session.mockResolvedValue({ user: { id: "alpha" } });
  });
  it("requires authenticated same origin; rejects send and arbitrary owner", async () => {
    m.session.mockResolvedValueOnce(null);
    expect((await POST(req({ action: "status" }))).status).toBe(401);
    expect(
      (await POST(req({ action: "read" }, "https://elsewhere.example"))).status,
    ).toBe(403);
    expect((await POST(req({ action: "send" }))).status).toBe(400);
    expect(
      (await POST(req({ action: "status", ownerId: "beta" }))).status,
    ).toBe(400);
    expect(m.act).not.toHaveBeenCalled();
  });
  it("uses session owner, no-store response, never returns provider errors", async () => {
    m.act.mockResolvedValueOnce({ connection: null });
    const res = await POST(req({ action: "status" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(m.act).toHaveBeenCalledExactlyOnceWith(
      {},
      {},
      "synthetic",
      "alpha",
      { action: "status" },
    );
    m.act.mockRejectedValueOnce(Error("PRIVATE KEY"));
    const failed = await POST(req({ action: "read" }));
    expect(await failed.text()).not.toContain("PRIVATE KEY");
  });
});
