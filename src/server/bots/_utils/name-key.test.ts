import { describe, expect, it } from "vitest";
import { toNameKey } from "~/server/bots/_utils/name-key";

describe("toNameKey", () => {
  it("trims and lowercases so Chef and chef share a key", () => {
    expect(toNameKey("  Chef ")).toBe("chef");
    expect(toNameKey("chef")).toBe("chef");
  });

  it("lowercases without locale rules", () => {
    expect(toNameKey("TITLE")).toBe("title");
  });
});
