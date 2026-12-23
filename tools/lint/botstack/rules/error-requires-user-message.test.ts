import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const lint = (code: string) =>
  lintFixture(code, "src/server/bots/errors.ts", "error-requires-user-message");

describe("error-requires-user-message", () => {
  it("flags an error class without a userMessage", async () => {
    const code = `export class BotBusyError extends BotstackError {
  readonly _tag = "BotBusyError";
}`;
    expect(await lint(code)).toHaveLength(1);
  });
  it("allows a readonly userMessage field", async () => {
    const code = `export class BotBusyError extends BotstackError {
  readonly _tag = "BotBusyError";
  readonly userMessage = "That bot is still working on your last message.";
}`;
    expect(await lint(code)).toHaveLength(0);
  });
  it("allows a userMessage set in the constructor", async () => {
    const code = `export class BotBusyError extends BotstackError {
  readonly userMessage: string;
  constructor(name: string) {
    super("busy");
    this.userMessage = name + " is still working on your last message";
  }
}`;
    expect(await lint(code)).toHaveLength(0);
  });
  it("allows a userMessage declared as a constructor parameter property", async () => {
    const code = `export class BotBusyError extends BotstackError {
  constructor(readonly userMessage: string) {
    super("busy");
  }
}`;
    expect(await lint(code)).toHaveLength(0);
  });
  it("ignores classes that do not extend BotstackError", async () => {
    expect(await lint("export class Other extends Error {}")).toHaveLength(0);
  });
});
