import { afterEach, describe, expect, it, vi } from "vitest";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});
describe("local web-only mode", () => {
  it("does not load or expose unconfigured optional channels", async () => {
    vi.stubEnv("ZIPBOT_LOCAL_WEB_ONLY", "1");
    vi.resetModules();
    const { channelModules } = await import("./index");
    expect(channelModules).toEqual([]);
    const slack = await import("./slack/env");
    const telegram = await import("./telegram/env");
    expect(() => slack.env.COMPOSIO_SLACK_AUTH_CONFIG_ID).toThrow(
      "channel slack is not in this app",
    );
    expect(() => telegram.env.PHOTON_TELEGRAM_BOT_USERNAME).toThrow(
      "channel telegram is not in this app",
    );
  });
});
