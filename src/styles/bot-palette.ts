import type { BotPalette } from "~/generated/prisma/enums";

/**
 * The one place bot palettes become colors; components read it instead of hardcoding a color.
 * The colors in hue order, neutrals at the end (no black: it reads as a hole in this finish). `bodyHex` is `body` in sRGB hex for the avatar renderer.
 * `ink` is the text that reads on `body` (your messages wear your bot's color).
 */
export const botPalette = {
  brown: {
    body: "oklch(0.52 0.076 57)",
    bodyHex: "#8b5e3c",
    ink: "oklch(0.985 0 0)",
  },
  red: {
    body: "oklch(0.63 0.198 28)",
    bodyHex: "#e8483f",
    ink: "oklch(0.2 0.01 300)",
  },
  orange: {
    body: "oklch(0.73 0.162 59)",
    bodyHex: "#f08a24",
    ink: "oklch(0.2 0.01 300)",
  },
  amber: {
    body: "oklch(0.8 0.156 83)",
    bodyHex: "#f0b429",
    ink: "oklch(0.2 0.01 300)",
  },
  green: {
    body: "oklch(0.76 0.154 159)",
    bodyHex: "#3ecf8e",
    ink: "oklch(0.2 0.01 300)",
  },
  teal: {
    body: "oklch(0.72 0.126 174)",
    bodyHex: "#2fbfa0",
    ink: "oklch(0.2 0.01 300)",
  },
  blue: {
    body: "oklch(0.66 0.162 253)",
    bodyHex: "#3b93f0",
    ink: "oklch(0.2 0.01 300)",
  },
  violet: {
    body: "oklch(0.61 0.219 293)",
    bodyHex: "#8b5cf6",
    ink: "oklch(0.2 0.01 300)",
  },
  pink: {
    body: "oklch(0.66 0.203 344)",
    bodyHex: "#e152b0",
    ink: "oklch(0.2 0.01 300)",
  },
  gray: {
    body: "oklch(0.72 0 0)",
    bodyHex: "#a3a3a3",
    ink: "oklch(0.2 0.01 300)",
  },
  cream: {
    body: "oklch(0.95 0.008 91)",
    bodyHex: "#f1efe9",
    ink: "oklch(0.2 0.01 300)",
  },
} as const satisfies Record<
  BotPalette,
  {
    body: string;
    bodyHex: string;
    ink: string;
  }
>;
