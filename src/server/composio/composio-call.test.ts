import { afterEach, describe, expect, it, vi } from "vitest";
import { log } from "~/server/clients/log";
import { composioCall } from "~/server/composio/composio-call";
import {
  AccountNotFoundError,
  ComposioUnavailableError,
} from "~/server/composio/errors";

describe("composioCall", () => {
  afterEach(() => vi.restoreAllMocks());

  it("turns a thrown error into ComposioUnavailableError", async () => {
    vi.spyOn(log, "warn").mockImplementation(() => undefined);
    await expect(
      composioCall("connectedAccounts.list", async () => {
        throw new Error("boom");
      }),
    ).rejects.toBeInstanceOf(ComposioUnavailableError);
  });

  it("lets a BotstackError through", async () => {
    await expect(
      composioCall("connectedAccounts.delete", async () => {
        throw new AccountNotFoundError();
      }),
    ).rejects.toBeInstanceOf(AccountNotFoundError);
  });

  it("logs only the operation and error name", async () => {
    const warn = vi.spyOn(log, "warn").mockImplementation(() => undefined);
    await expect(
      composioCall("toolkits.list", async () => {
        throw new TypeError("secret https://connect.example/link");
      }),
    ).rejects.toBeInstanceOf(ComposioUnavailableError);
    expect(warn).toHaveBeenCalledWith("Composio call failed", {
      operation: "toolkits.list",
      errorName: "TypeError",
    });
  });

  it("returns the call's result", async () => {
    await expect(composioCall("x", async () => 7)).resolves.toBe(7);
  });
});
