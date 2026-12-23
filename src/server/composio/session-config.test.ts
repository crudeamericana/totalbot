import { describe, expect, it } from "vitest";
import { composioSessionConfig, maxAccountsPerApp } from "./session-config";

describe("composioSessionConfig", () => {
  it("waits for connections, turns on multi-account and keeps slackbot off", () => {
    expect(maxAccountsPerApp).toBe(5);
    expect(composioSessionConfig()).toEqual({
      toolkits: { disable: ["slackbot"] },
      manageConnections: { waitForConnections: true },
      multiAccount: {
        enable: true,
        maxAccountsPerToolkit: 5,
        requireExplicitSelection: true,
      },
    });
  });
});
