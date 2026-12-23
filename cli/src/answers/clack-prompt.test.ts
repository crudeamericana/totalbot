import { beforeEach, describe, expect, it, vi } from "vitest";
import { SetupError } from "../errors.ts";
import { clackPrompt } from "./clack-prompt.ts";

const clack = vi.hoisted(() => ({
  cancelled: Symbol("cancel"),
  text: vi.fn(),
  select: vi.fn(),
  multiselect: vi.fn(),
}));
vi.mock("@clack/prompts", () => ({
  text: clack.text,
  select: clack.select,
  multiselect: clack.multiselect,
  isCancel: (value: unknown) => value === clack.cancelled,
}));

const options = [
  { value: "a", label: "A" },
  { value: "b", label: "B" },
];

beforeEach(() => vi.resetAllMocks());

describe("clackPrompt", () => {
  it("returns what the user picked", async () => {
    clack.text.mockResolvedValue("my-bot");
    clack.select.mockResolvedValue("b");
    clack.multiselect.mockResolvedValue(["a"]);
    expect(await clackPrompt.text({ message: "name" })).toBe("my-bot");
    expect(await clackPrompt.select({ message: "pick", options })).toBe("b");
    expect(await clackPrompt.multiselect({ message: "pick", options })).toEqual(
      ["a"],
    );
  });

  it("turns Ctrl-C at any prompt into a SetupError", async () => {
    clack.text.mockResolvedValue(clack.cancelled);
    clack.select.mockResolvedValue(clack.cancelled);
    clack.multiselect.mockResolvedValue(clack.cancelled);
    for (const ask of [
      clackPrompt.text({ message: "x" }),
      clackPrompt.select({ message: "x", options }),
      clackPrompt.multiselect({ message: "x", options }),
    ]) {
      await expect(ask).rejects.toBeInstanceOf(SetupError);
    }
  });
});
