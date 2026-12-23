import { createHmac, randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChannelModule, InboundMessage } from "~/modules/channels/types";
import { turnMaxDurationSeconds } from "~/server/clients/turn-limits";

const fakes = vi.hoisted(() => {
  const signingKey = Buffer.from("fake-photon-signing-key-for-tests");
  const env: { PHOTON_WEBHOOK_SECRET?: string } = {
    PHOTON_WEBHOOK_SECRET: `whsec_${signingKey.toString("base64")}`,
  };
  const scheduled: (() => Promise<void>)[] = [];
  const handle = { current: async (_message: InboundMessage) => undefined };
  return { signingKey, env, scheduled, handle };
});
vi.mock("~/env", () => ({ env: fakes.env }));
vi.mock("~/modules/channels", () => ({
  channelModules: [
    {
      id: "telegram",
      source: "photon",
      connectHint: "connect Telegram in Settings",
      send: async () => undefined,
      connect: { kind: "link", createLink: async () => "https://example.com" },
      parse: async (event) =>
        "type" in event && event.type === "message.received"
          ? {
              channel: "telegram",
              externalId: "123456789",
              ownerId: null,
              text: "Hi bot",
              reply: {
                send: async () => undefined,
                typing: async () => undefined,
              },
            }
          : null,
    },
  ] satisfies ChannelModule[],
}));
vi.mock("~/server/channels/receive-webhook-deps", async () => {
  const { createFakeRedis } = await import("~/server/testing/fake-redis");
  const { store } = createFakeRedis();
  return {
    defaultReceiveWebhookDeps: () => ({
      db: {},
      store,
      handle: (message: InboundMessage) => fakes.handle.current(message),
      after: (task: () => Promise<void>) => {
        fakes.scheduled.push(task);
      },
    }),
  };
});

const { maxDuration, POST } = await import("~/app/api/channels/photon/route");

afterEach(() => {
  fakes.scheduled.length = 0;
  fakes.env.PHOTON_WEBHOOK_SECRET = `whsec_${fakes.signingKey.toString("base64")}`;
});

const messageBody = JSON.stringify({
  id: "pho_evt_1",
  type: "message.received",
  data: { object: { content: { type: "text", text: "Hi bot" } } },
});

const post = (input: { id: string; body?: string; signature?: string }) => {
  const body = input.body ?? messageBody;
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature =
    input.signature ??
    `v1,${createHmac("sha256", fakes.signingKey).update(`${input.id}.${timestamp}.${body}`).digest("base64")}`;
  return POST(
    new Request("http://localhost/api/channels/photon", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "webhook-id": input.id,
        "webhook-timestamp": timestamp,
        "webhook-signature": signature,
      },
      body,
    }),
  );
};

describe("POST /api/channels/photon", () => {
  it("rejects an unsigned request with 401", async () => {
    const response = await post({
      id: "msg_unsigned",
      signature: `v1,${randomBytes(32).toString("base64")}`,
    });
    expect(response.status).toBe(401);
    expect(await response.text()).toBe("Invalid signature");
    expect(fakes.scheduled).toHaveLength(0);
  });

  it("answers 503 when the signing secret isn't configured", async () => {
    fakes.env.PHOTON_WEBHOOK_SECRET = undefined;
    const response = await post({ id: "msg_no_secret" });
    expect(response.status).toBe(503);
    expect(fakes.scheduled).toHaveLength(0);
  });

  it("answers 200 before the turn finishes", async () => {
    const turn = { finish: () => {} };
    const handle = vi.fn(
      () =>
        new Promise<undefined>((resolve) => {
          turn.finish = () => resolve(undefined);
        }),
    );
    fakes.handle.current = handle;
    const response = await post({ id: "msg_turn" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(fakes.scheduled).toHaveLength(1);

    const running = Promise.all(fakes.scheduled.map((task) => task()));
    expect(handle).toHaveBeenCalledWith(
      expect.objectContaining({ channel: "telegram" }),
    );
    turn.finish();
    await running;
  });

  it("dedupes on webhook-id", async () => {
    await post({ id: "msg_twice" });
    const again = await post({ id: "msg_twice" });
    expect(again.status).toBe(200);
    expect(fakes.scheduled).toHaveLength(1);
  });

  it.each([
    ["a body that is not JSON", "{not json"],
    ["an event without data", JSON.stringify({ type: "space.created" })],
    [
      "an event no module parses",
      JSON.stringify({ type: "space.created", data: {} }),
    ],
  ])("acknowledges %s with 200 and runs nothing", async (_name, body) => {
    const response = await post({ id: "msg_ignored", body });
    expect(response.status).toBe(200);
    expect(fakes.scheduled).toHaveLength(0);
  });

  it("sets maxDuration", () => {
    expect(maxDuration).toBe(turnMaxDurationSeconds);
  });
});
