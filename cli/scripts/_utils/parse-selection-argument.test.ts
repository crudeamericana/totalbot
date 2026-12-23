import { describe, expect, it } from "vitest";
import { parseSelectionArgument } from "./parse-selection-argument.ts";

describe("parseSelectionArgument", () => {
  it("accepts a valid selection", () => {
    expect(
      parseSelectionArgument('{"channels":[],"memoryPreset":"hermes"}'),
    ).toEqual({
      ok: true,
      selection: { channels: [], memoryPreset: "hermes" },
    });
  });

  it("says when the argument isn't JSON", () => {
    expect(parseSelectionArgument("slack,telegram")).toEqual({
      ok: false,
      problems: ["the selection: isn't valid JSON"],
    });
  });

  it("names each wrong field, what it accepts and the value given", () => {
    expect(
      parseSelectionArgument('{"channels":["fax","slack","slack"]}'),
    ).toEqual({
      ok: false,
      problems: [
        'channels.0: Invalid option: expected one of "slack"|"telegram"|"imessage" (got "fax")',
        'memoryPreset: Invalid option: expected one of "openclaw"|"hermes" (missing)',
      ],
    });
  });

  it("says a channel picked twice is the problem", () => {
    expect(
      parseSelectionArgument(
        '{"channels":["slack","slack"],"memoryPreset":"hermes"}',
      ),
    ).toEqual({
      ok: false,
      problems: [
        'channels: Pick each channel at most once (got ["slack","slack"])',
      ],
    });
  });
});
