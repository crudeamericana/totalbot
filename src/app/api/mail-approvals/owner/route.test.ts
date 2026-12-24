import { beforeEach, describe, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({
  session: vi.fn(),
  decide: vi.fn(),
  list: vi.fn(),
}));
vi.mock("~/server/better-auth", () => ({
  auth: { api: { getSession: m.session } },
}));
vi.mock("~/server/db", () => ({ db: {} }));
vi.mock("~/env", () => ({ env: { BETTER_AUTH_SECRET: "synthetic" } }));
vi.mock("~/server/agent-mail/provider", () => ({
  agentMailProvider: () => ({}),
}));
vi.mock("~/server/mail-approvals/service", () => ({
  listMail: m.list,
  decideMail: m.decide,
  MailDenied: class extends Error {},
}));
import { POST } from "./route";
const req = (data: unknown, origin = "https://zip.example") =>
  new Request("https://zip.example/api/mail-approvals/owner", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
describe("mail approvals route", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.session.mockResolvedValue({ user: { id: "alpha" } });
  });
  it("requires session + exact origin + well-formed decision", async () => {
    m.session.mockResolvedValueOnce(null);
    expect((await POST(req({ action: "list" }))).status).toBe(401);
    expect(
      (await POST(req({ action: "list" }, "https://foreign.example"))).status,
    ).toBe(403);
    expect((await POST(req({ action: "send" }))).status).toBe(400);
    expect(m.decide).not.toHaveBeenCalled();
    m.decide.mockResolvedValue({ state: "succeeded" });
    const input = {
      action: "decide",
      id: "12345678-1234-4234-8234-123456789abc",
      digest: "a".repeat(64),
      approve: true,
    };
    expect((await POST(req({ ...input, ownerId: "beta" }))).status).toBe(400);
    const res = await POST(req(input));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(m.decide).toHaveBeenCalledExactlyOnceWith(
      {},
      {},
      "synthetic",
      "alpha",
      input.id,
      input.digest,
      true,
    );
  });
});
