import { beforeEach, describe, expect, it, vi } from "vitest";
import { maxDuration as resumeMaxDuration } from "~/app/api/chat/[id]/stream/route";
import { maxDuration, POST } from "~/app/api/chat/route";
import { startWebTurn } from "~/server/channels/web-chat";
import { auth } from "~/server/better-auth";
import { turnMaxDurationSeconds } from "~/server/clients/turn-limits";

vi.mock("~/server/better-auth", () => ({
  auth: { api: { getSession: vi.fn() } },
}));
vi.mock("~/server/channels/web-chat", () => ({
  startWebTurn: vi.fn(async () => new Response("streamed")),
  resumeWebTurn: vi.fn(),
}));

const createdAt = new Date("2026-12-13T09:00:00Z");
const signedIn = {
  session: {
    id: "session-1",
    userId: "owner-1",
    token: "token-1",
    createdAt,
    updatedAt: createdAt,
    expiresAt: createdAt,
  },
  user: {
    id: "owner-1",
    name: "Riley",
    email: "riley@example.com",
    emailVerified: true,
    createdAt,
    updatedAt: createdAt,
  },
} satisfies NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>;
const getSession = vi.mocked(auth.api.getSession);

const post = (body: string) =>
  POST(
    new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    }),
  );

const validBody = JSON.stringify({
  id: "thread-1",
  botId: "bot-1",
  message: { id: "u1", role: "user", parts: [{ type: "text", text: "Hi" }] },
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/chat", () => {
  it("answers 401 with the sign-in copy when signed out", async () => {
    getSession.mockResolvedValueOnce(null);
    const response = await post(validBody);
    expect(response.status).toBe(401);
    expect(await response.text()).toBe("Sign in to continue.");
    expect(startWebTurn).not.toHaveBeenCalled();
  });

  it.each([
    ["a body that is not JSON", "{not json"],
    [
      "a message with no text",
      JSON.stringify({
        id: "thread-1",
        botId: "bot-1",
        message: { id: "u1", role: "user", parts: [] },
      }),
    ],
    [
      "a chat id with a slash",
      JSON.stringify({
        id: "../x",
        botId: "bot-1",
        message: {
          id: "u1",
          role: "user",
          parts: [{ type: "text", text: "Hi" }],
        },
      }),
    ],
  ])("answers 400 with the invalid-input copy for %s", async (_, body) => {
    getSession.mockResolvedValueOnce(signedIn);
    const response = await post(body);
    expect(response.status).toBe(400);
    expect(await response.text()).toBe(
      "Some of that input isn't valid. Check it and try again.",
    );
    expect(startWebTurn).not.toHaveBeenCalled();
  });

  it("starts the caller's turn with only the new message", async () => {
    getSession.mockResolvedValueOnce(signedIn);
    const response = await post(validBody);
    expect(await response.text()).toBe("streamed");
    expect(startWebTurn).toHaveBeenCalledWith({
      ownerId: "owner-1",
      botId: "bot-1",
      threadId: "thread-1",
      message: {
        id: "u1",
        role: "user",
        parts: [{ type: "text", text: "Hi" }],
      },
    });
  });

  it("both chat routes may run exactly as long as a turn", () => {
    expect(maxDuration).toBe(turnMaxDurationSeconds);
    expect(resumeMaxDuration).toBe(turnMaxDurationSeconds);
  });
});
