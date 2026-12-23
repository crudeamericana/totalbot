"use client";

import { BotAvatar } from "~/app/_components/mascot/bot-avatar";
import { botShapes } from "~/app/_components/mascot/_utils/bot-shapes";
import { IconButton } from "~/design-system/components/button";
import { BotPalette, BotShape } from "~/generated/prisma/enums";
import { botPalette } from "~/styles/bot-palette";

const shapes = Object.values(BotShape);
const colors = Object.values(BotPalette);
const colorName = (palette: BotPalette) =>
  palette.charAt(0).toUpperCase() + palette.slice(1);

/** Every shape, drawn in the chosen color, over a row of every color: where a bot's look is picked. */
export function AvatarPicker({
  palette,
  shape: chosenShape,
  onPalette,
  onShape,
}: {
  palette: BotPalette;
  shape: BotShape;
  onPalette: (palette: BotPalette) => void;
  onShape: (shape: BotShape) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div
        role="group"
        aria-label="Shape"
        className="flex flex-wrap justify-center gap-1"
      >
        {shapes.map((shape) => (
          <IconButton
            key={shape}
            size="lg"
            aria-label={botShapes[shape].name}
            aria-pressed={shape === chosenShape}
            // The avatar sizes itself; the button's own size would crop it.
            className="size-14 rounded-bubble aria-pressed:bg-wash-strong"
            onClick={() => onShape(shape)}
          >
            <BotAvatar
              palette={palette}
              shape={shape}
              state="idle"
              size={44}
              track={false}
            />
          </IconButton>
        ))}
      </div>
      <div
        role="group"
        aria-label="Color"
        className="grid grid-cols-6 justify-items-center gap-1 border-t border-line pt-3"
      >
        {colors.map((color) => (
          <IconButton
            key={color}
            aria-label={colorName(color)}
            aria-pressed={color === palette}
            className="rounded-full aria-pressed:bg-wash-strong"
            onClick={() => onPalette(color)}
          >
            <span
              className="size-5 rounded-full"
              style={{ background: botPalette[color].body }}
            />
          </IconButton>
        ))}
      </div>
    </div>
  );
}
