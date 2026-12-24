import { beforeEach, describe, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({
  session: vi.fn(),
  start: vi.fn(),
  status: vi.fn(),
  disconnect: vi.fn(),
  gateway: vi.fn(),
  groq: vi.fn(),
  byok: vi.fn(),
  disconnectGroq: vi.fn(),
  disconnectByok: vi.fn(),
}));
vi.mock("~/server/better-auth", () => ({
  auth: { api: { getSession: m.session } },
}));
vi.mock("~/server/db", () => ({ db: {} }));
vi.mock("~/env", () => ({
  env: {
    BETTER_AUTH_URL: "https://zip.example",
    BETTER_AUTH_SECRET: "fixture-secret",
  },
}));
vi.mock("~/server/model-access/service", () => ({
  checkedOrigin: () => "https://zip.example",
  startFree: m.start,
  status: m.status,
  disconnectFree: m.disconnect,
  selectExistingGateway: m.gateway,
  connectGroq: m.groq,
  connectByok: m.byok,
  disconnectGroq: m.disconnectGroq,
  disconnectByok: m.disconnectByok,
}));
import { POST } from "./route";
const req = (data: unknown, origin = "https://zip.example") =>
  new Request("https://zip.example/api/model-access/owner", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
describe("model access owner API", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.session.mockResolvedValue({
      user: { id: "owner" },
      session: { id: "session-1" },
    });
  });
  it("protects state mutations and ignores no caller-supplied owner or callback", async () => {
    m.session.mockResolvedValueOnce(null);
    expect((await POST(req({ action: "connect" }))).status).toBe(401);
    expect(
      (await POST(req({ action: "connect" }, "https://foreign.example")))
        .status,
    ).toBe(403);
    expect(
      (await POST(req({ action: "connect", ownerId: "other" }))).status,
    ).toBe(400);
    expect(
      (
        await POST(
          req({ action: "connect", callback: "https://foreign.example" }),
        )
      ).status,
    ).toBe(400);
    expect(m.start).not.toHaveBeenCalled();
    m.start.mockResolvedValue("https://openrouter.ai/auth?fixture");
    const res = await POST(req({ action: "connect" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({
      url: "https://openrouter.ai/auth?fixture",
    });
    expect(m.start).toHaveBeenCalledExactlyOnceWith(
      {},
      "owner",
      "session-1",
      "https://zip.example",
      "fixture-secret",
    );
  });
  it("requires explicit confirmation for optional provider and BYOK keys; never echoes them", async () => {
    const key = "gsk_synthetic-fixture-key-000000000";
    expect(
      (await POST(req({ action: "groq", key, confirmed: false }))).status,
    ).toBe(400);
    expect(
      (await POST(req({ action: "byok", key, confirmed: false }))).status,
    ).toBe(400);
    expect(
      (await POST(req({ action: "groq", key, confirmed: true }))).status,
    ).toBe(400);
    expect(
      (
        await POST(
          req({
            action: "groq",
            key,
            confirmed: true,
            eligibleDeveloper: false,
          }),
        )
      ).status,
    ).toBe(400);
    expect(m.groq).not.toHaveBeenCalled();
    expect(m.byok).not.toHaveBeenCalled();
    m.status.mockResolvedValue({ mode: "free", groqConnected: true });
    const res = await POST(
      req({ action: "groq", key, confirmed: true, eligibleDeveloper: true }),
    );
    expect(res.status).toBe(200);
    expect(await res.text()).not.toContain(key);
    expect(m.groq).toHaveBeenCalledExactlyOnceWith(
      {},
      "owner",
      key,
      "fixture-secret",
      true,
      true,
    );
  });
});
