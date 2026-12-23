import { describe, expect, it } from "vitest";
import { splitMessage } from "~/server/clients/photon/split-message";

const normalize = (text: string) => text.replace(/\s+/g, " ").trim();

describe("splitMessage", () => {
  it("returns one part under the limit", () => {
    expect(splitMessage("Hello there.", 4096)).toEqual(["Hello there."]);
  });

  it("splits a long reply", () => {
    const paragraph = `${"word ".repeat(199)}word`;
    const text = Array.from({ length: 9 }, () => paragraph).join("\n\n");
    expect(text.length).toBeGreaterThanOrEqual(9000);
    const parts = splitMessage(text, 4096);
    expect(parts).toHaveLength(3);
    for (const part of parts) {
      expect(part.length).toBeGreaterThan(0);
      expect(part.length).toBeLessThanOrEqual(4096);
    }
    expect(normalize(parts.join(" "))).toBe(normalize(text));
  });

  it("splits on a paragraph before a line, and a line before a word", () => {
    expect(splitMessage("one two\nthree four\n\nfive", 20)).toEqual([
      "one two\nthree four",
      "five",
    ]);
    expect(splitMessage("one two\nthree four", 12)).toEqual([
      "one two",
      "three four",
    ]);
  });

  it("never splits inside a word when a boundary exists", () => {
    const parts = splitMessage("alpha beta gamma delta epsilon", 12);
    expect(parts).toEqual(["alpha beta", "gamma delta", "epsilon"]);
  });

  it("cuts a word longer than the limit", () => {
    expect(splitMessage("abcdefghij", 4)).toEqual(["abcd", "efgh", "ij"]);
  });

  it("returns no parts for blank text", () => {
    expect(splitMessage("  \n\n ", 10)).toEqual([]);
  });
});
