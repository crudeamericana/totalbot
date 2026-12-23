import { fieldMaterial } from '../glass/renderer.ts';
import { metalFragmentShader, type MetalFinish } from '../metal/shaders.ts';
import { softFragmentShader, type SoftCap, type SoftLook } from '../metal/soft-shader.ts';
import type { CanvasMaterial } from './material.ts';

export type { MetalFinish };

/**
 * A metal finish of your own. Each finish compiles its own shader and owns a WebGL context (made on
 * its first render), so make it once and reuse it, as the built-in ones below are.
 */
export function metalFinish(id: string, finish: MetalFinish): CanvasMaterial {
  const render = fieldMaterial(metalFragmentShader(finish), `open-bot-avatar: ${id} is unavailable, drawing flat`);
  return { id, margin: 3, render: (...args) => render(...args) };
}

/** Polished: a mirror in the body's color. */
export const chrome: CanvasMaterial = /* @__PURE__ */ metalFinish('chrome', { roughness: 0, brushed: 0, tint: 0.85 });
/** Satin: the same metal bead-blasted, with soft wide highlights. */
export const satin: CanvasMaterial = /* @__PURE__ */ metalFinish('satin', { roughness: 0.42, brushed: 0, tint: 0.9 });
/** Brushed: a horizontal grain that pulls the highlights into vertical streaks. */
export const brushed: CanvasMaterial = /* @__PURE__ */ metalFinish('brushed', { roughness: 0.2, brushed: 1, tint: 0.9 });

export type { SoftCap, SoftLook };

/** A soft finish of your own. Like a metal finish, each compiles its own shader: make it once and reuse it. */
export function softFinish(id: string, look: SoftLook): CanvasMaterial {
  const flowing = (look.speed ?? 0.15) > 0;
  const render = fieldMaterial(softFragmentShader(look), `open-bot-avatar: ${id} is unavailable, drawing flat`, undefined, flowing);
  return { id, margin: 3, flowing, render: (...args) => render(...args) };
}

/**
 * Soft: close to flat, in the body's own color, with a gentle light that moves as the bot turns and
 * Composio's flowing blue-aqua-white gradient washing its edges.
 */
/** The app finish's tuning, for building variants of it (a hat, a working stir). */
export const softLook: SoftLook = { shade: 0.1, washFace: 0.4, washEdge: 0.35, edgeStart: 0.2, flowScale: 0.02, foldLight: 0.18, foldWidth: 0.22, speed: 0.4, brand: 0.15 };
export const soft: CanvasMaterial = /* @__PURE__ */ softFinish('soft', softLook);
/** Soft while the bot is at work: the same flow, stirred faster. Swap it in and out with `soft`. */
export const softWorking: CanvasMaterial = /* @__PURE__ */ softFinish('soft-working', { ...softLook, washFace: 0.65, stir: 1 });
