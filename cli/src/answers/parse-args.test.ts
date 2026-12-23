import { describe, expect, it } from "vitest";
import { parseArgs } from "./parse-args.ts";

describe("parseArgs", () => {
  it("reads resume and --verbose", () => {
    expect(parseArgs(["resume", "--verbose"])).toEqual({
      command: "resume",
      verbose: true,
      yes: false,
    });
  });

  it("no command means continue-or-create", () => {
    expect(parseArgs([])).toEqual({ verbose: false, yes: false });
    expect(parseArgs([]).command).toBeUndefined();
  });

  it("reads flags with values, in both spellings", () => {
    expect(
      parseArgs([
        "--yes",
        "--answers",
        "a.json",
        "--template=v1",
        "--dir",
        "x",
      ]),
    ).toEqual({
      yes: true,
      verbose: false,
      answersFile: "a.json",
      template: "v1",
      dir: "x",
    });
    expect(parseArgs(["-y"]).yes).toBe(true);
  });

  it("rejects an unknown flag, a missing value and an unknown command", () => {
    for (const argv of [["--nope"], ["--answers"], ["deploy"]]) {
      expect(() => parseArgs(argv)).toThrow(
        expect.objectContaining({ _tag: "SetupError", step: "answers" }),
      );
    }
  });
});
