import { asciiFragmentShader, glyphAtlas, monoFont, type AsciiLook } from '../ascii/shaders.ts';
import { requestFrame } from '../clock.ts';
import { fieldMaterial } from '../glass/renderer.ts';
import { invalidateMaterialCache } from '../paint.ts';
import type { CanvasMaterial } from './material.ts';

export type { AsciiLook };

/** A character-art finish of your own. Each one compiles its own shader and owns a WebGL context, so make it once. */
export function asciiLook(id: string, look: AsciiLook): CanvasMaterial {
  const make = () => fieldMaterial(asciiFragmentShader(look), `open-bot-avatar: ${id} is unavailable, drawing flat`, () => glyphAtlas(look).canvas);
  let render = make();
  let waiting = look.font === 'mono';
  return {
    id,
    margin: 3,
    // The same cell the shader settles on (see `shade` in ascii/shaders.ts); a dot glyph's ribbons use its dots.
    streaks: (scale) => {
      if (look.font === 'pixels') return { cell: Math.max(2, Math.round(look.cell * scale)), tones: look.dither === 'mono' ? 'mono' : 'color' };
      if (look.font === 'dots') return { cell: Math.max(2, Math.max(6, 6 * Math.round((look.cell * scale) / 6)) / 6), tones: 'mono' };
      return null;
    },
    render: (...args) => {
      // A web font that has not arrived draws as the fallback. Ask for it once, then redraw the glyphs with it.
      if (waiting) {
        waiting = false;
        const font = monoFont(look.family, 16);
        if (typeof document !== 'undefined' && document.fonts && !document.fonts.check(font)) {
          void document.fonts.load(font).then(() => {
            render = make();
            invalidateMaterialCache();
            requestFrame();
          });
        }
      }
      return render(...args);
    },
  };
}

const RAMP = ".,:;-~=+*!ixocea%#8&@$";
const FAMILY = '600 "Geist Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace';

/** Dot-matrix character art: chunky 5x5 glyphs in square cells, a stepped outline, block eyes. */
export const ascii: CanvasMaterial = /* @__PURE__ */ asciiLook('ascii', { font: 'dots', ramp: RAMP, family: FAMILY, cell: 3, screen: 0.92, edges: 'grid' });
/** No characters: one flat shade of the body color per square cell, stepped outline, block eyes. */
export const pixels: CanvasMaterial = /* @__PURE__ */ asciiLook('pixels', { font: 'pixels', ramp: RAMP, family: FAMILY, cell: 2, screen: 1, edges: 'grid', outline: 2 });
/** Pixel art with dithering: four shades, mixed in a checker pattern where one turns into the next. */
export const dither: CanvasMaterial = /* @__PURE__ */ asciiLook('dither', { font: 'pixels', ramp: RAMP, family: FAMILY, cell: 2, screen: 1, edges: 'grid', dither: 'shades', shades: 4, outline: 2 });
/** One-bit dithering: lit cells on a dark ground, every gradation a pattern. */
export const ditherMono: CanvasMaterial = /* @__PURE__ */ asciiLook('dither-mono', { font: 'pixels', ramp: RAMP, family: FAMILY, cell: 2, screen: 1, edges: 'grid', dither: 'mono', outline: 2 });
/** Pen hatching: diagonal strokes that thicken into a crosshatch where the light falls, on fine square cells. */
export const hatch: CanvasMaterial = /* @__PURE__ */ asciiLook('hatch', { font: 'hatch', ramp: RAMP, family: FAMILY, cell: 2.4, screen: 0.92, edges: 'grid' });
/** The same all-cell look set in Geist Mono (or the system monospace without it), on a finer grid of text cells. */
export const asciiType: CanvasMaterial = /* @__PURE__ */ asciiLook('ascii-type', { font: 'mono', ramp: RAMP, family: FAMILY, cell: 2.4, screen: 0.92, edges: 'grid' });
