import { describe, it, expect, vi } from "vitest";
import { agentMailProvider } from "./provider";
const key = "am_synthetic_never_real_123456";
const inbox = "qa+test@agentmail.to";
describe("AgentMail fixed read-only transport", () => {
  it("uses only encoded fixed HTTPS inbox routes, excludes redirects and strips private fields", async () => {
    const fake = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ inbox_id: inbox, email: inbox, secret: "private" }),
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            messages: [
              {
                message_id: "x",
                inbox_id: inbox,
                from: "sender",
                timestamp: "2026-12-24T12:00:00Z",
                preview: "private",
              },
            ],
          }),
        ),
      );
    const p = agentMailProvider(fake as typeof fetch);
    expect(await p.verify(inbox, key)).toEqual({
      inbox_id: inbox,
      email: inbox,
    });
    expect(await p.read(inbox, key)).toEqual({
      messages: [
        {
          message_id: "x",
          inbox_id: inbox,
          from: "sender",
          timestamp: "2026-12-24T12:00:00Z",
        },
      ],
    });
    for (const call of fake.mock.calls)
      expect(call[1]).toMatchObject({
        method: "GET",
        redirect: "error",
        cache: "no-store",
        headers: { Authorization: "Bearer " + key },
      });
    expect(fake.mock.calls[0]?.[0]).toBe(
      "https://api.agentmail.to/v0/inboxes/qa%2Btest%40agentmail.to",
    );
    expect(fake.mock.calls[1]?.[0]).toBe(
      "https://api.agentmail.to/v0/inboxes/qa%2Btest%40agentmail.to/messages?limit=20",
    );
    await expect(p.read("https://evil.example", key)).rejects.toThrow();
    expect(fake).toHaveBeenCalledTimes(2);
  });
  it("rejects unsuccessful and overlarge provider responses", async () => {
    const fake = vi
      .fn()
      .mockResolvedValueOnce(new Response("private", { status: 403 }))
      .mockResolvedValueOnce(new Response("a".repeat(550000)));
    const p = agentMailProvider(fake as typeof fetch);
    await expect(p.verify(inbox, key)).rejects.toThrow();
    await expect(p.read(inbox, key)).rejects.toThrow();
  });
});
