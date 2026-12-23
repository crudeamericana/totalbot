import { describe, expect, it } from "vitest";
import { selectionSchema } from "./selection.ts";
import { selectionMatrix } from "./selection-matrix.ts";

const allChannels = selectionSchema.shape.channels.element.options
  .slice()
  .sort();

describe("selectionMatrix", () => {
  it("holds only valid selections", () => {
    for (const selection of selectionMatrix) {
      expect(selectionSchema.safeParse(selection).success).toBe(true);
    }
  });

  it("covers every channel alone, all channels together, both presets, and no channels", () => {
    const alone = selectionMatrix
      .filter(({ channels }) => channels.length === 1)
      .flatMap(({ channels }) => channels);
    const presets = new Set(
      selectionMatrix.map(({ memoryPreset }) => memoryPreset),
    );
    expect(alone.slice().sort()).toEqual(allChannels);
    expect([...presets].sort()).toEqual(["hermes", "openclaw"]);
    expect(
      selectionMatrix.some(
        ({ channels }) => channels.length === allChannels.length,
      ),
    ).toBe(true);
    expect(selectionMatrix.some(({ channels }) => channels.length === 0)).toBe(
      true,
    );
    expect(selectionMatrix).toHaveLength(allChannels.length + 2);
  });
});
