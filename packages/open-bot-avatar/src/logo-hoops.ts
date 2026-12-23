/**
 * The Composio mark as a celebration's hoops: each loop of its outline (the silhouette and the three
 * windows cut from it) is a path a ribbon rides round instead of a circle.
 */
import { flattenPath, parsePath, type Point } from './path.ts';

export type CelebrationShape = 'atom' | 'composio';

let shape: CelebrationShape = 'atom';

/** How a celebration's ribbons run: round three tilted hoops ('atom', the default) or along the Composio mark. */
export function setCelebrationShape(next: CelebrationShape): void {
  shape = next;
}

export function celebrationShape(): CelebrationShape {
  return shape;
}

/** The mark's own path, from its 64-unit favicon: the outer silhouette and the three windows cut from it. */
const MARK_PATH =
  'M30.6983 4.73539C30.6984 1.34782 34.161 -0.917709 37.2617 0.379183L37.4093 0.443562L37.4126 0.445442L56.7025 9.35428C58.3954 10.1174 59.4565 11.8082 59.4569 13.6442V21.1912C59.4569 23.9444 57.112 26.1189 54.3726 25.9069L32.5258 24.2763V39.6193L54.3692 37.9887L54.6252 37.9755C57.2487 37.9116 59.456 40.0302 59.4406 42.6889V50.2358C59.4406 52.086 58.3516 53.7519 56.6895 54.5248L56.6867 54.5257L37.413 63.4183L37.4135 63.4188C34.2705 64.8735 30.6983 62.5825 30.6983 59.1294V51.9373C30.5567 51.9931 30.405 52.0302 30.2458 52.0417L19.585 52.8093C18.6942 52.8733 17.9362 52.1673 17.9361 51.2742V43.3595C17.9361 43.0526 18.0277 42.7648 18.1851 42.5225L9.41491 43.1776H9.41164C6.67967 43.3713 4.33082 41.2037 4.33081 38.4614V25.4342C4.33101 22.6801 6.67776 20.5047 9.41823 20.7185H9.41775L17.9939 21.3585C17.9567 21.2261 17.9361 21.0869 17.9361 20.9431V12.6057C17.9361 11.3884 19.025 10.4599 20.227 10.6522L30.3783 12.2763C30.4899 12.2941 30.5967 12.3247 30.6983 12.3646V4.73539ZM54.5116 39.8111H54.5083L32.5258 41.452V50.9913L57.6135 45.7476V42.6823L57.6106 42.5272C57.5355 40.9328 56.1381 39.6842 54.5116 39.8111ZM17.5836 23.1607C17.7369 23.4005 17.8261 23.6847 17.8261 23.9882V40.1889C17.8261 40.3767 17.7909 40.5566 17.7289 40.7236L30.6983 39.7556V24.1395L17.5836 23.1607ZM32.5258 22.4436L54.5083 24.0845L54.5116 24.085L54.6675 24.093C56.2752 24.1322 57.6293 22.8309 57.6293 21.1912V18.0187L32.5258 12.7711V22.4436Z';
const PANELS: Point[][] = flattenPath(parsePath(MARK_PATH, false));
const CENTER: Point = [32, 32];
const SAMPLES = 360;
/** Passes of neighbour averaging that soften the outline's corners into smooth curves. */
const SMOOTH_PASSES = 6;
const SMOOTH_REACH = 3;

interface Loop {
  /** Evenly spaced along the outline, centred on the mark's middle: x, y, unit normal, bend radius. */
  at: [number, number, number, number, number][];
}

function resample(loop: Point[]): Loop {
  const lengths = [0];
  for (let i = 0; i < loop.length; i++) {
    const p = loop[i], q = loop[(i + 1) % loop.length];
    lengths.push(lengths[i] + Math.hypot(q[0] - p[0], q[1] - p[1]));
  }
  const total = lengths[loop.length];
  const pts: Point[] = [];
  let seg = 0;
  for (let k = 0; k < SAMPLES; k++) {
    const s = (k / SAMPLES) * total;
    while (lengths[seg + 1] < s) seg++;
    const p = loop[seg], q = loop[(seg + 1) % loop.length];
    const u = (s - lengths[seg]) / (lengths[seg + 1] - lengths[seg] || 1);
    pts.push([p[0] + (q[0] - p[0]) * u - CENTER[0], p[1] + (q[1] - p[1]) * u - CENTER[1]]);
  }
  for (let pass = 0; pass < SMOOTH_PASSES; pass++) {
    const prev = pts.map((p) => [p[0], p[1]] satisfies Point);
    for (let k = 0; k < SAMPLES; k++) {
      let x = 0, y = 0;
      for (let d = -SMOOTH_REACH; d <= SMOOTH_REACH; d++) {
        const q = prev[(k + d + SAMPLES) % SAMPLES];
        x += q[0];
        y += q[1];
      }
      pts[k] = [x / (2 * SMOOTH_REACH + 1), y / (2 * SMOOTH_REACH + 1)];
    }
  }
  const at = pts.map((p, k) => {
    const a = pts[(k + SAMPLES - 1) % SAMPLES], b = pts[(k + 1) % SAMPLES];
    const tx = b[0] - a[0], ty = b[1] - a[1], tl = Math.hypot(tx, ty) || 1;
    // The radius of the circle through the point and its neighbours: how tightly the outline turns.
    const ab = Math.hypot(tx, ty), ap = Math.hypot(p[0] - a[0], p[1] - a[1]), pb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const cross = Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0]));
    const bend = cross > 1e-9 ? (ab * ap * pb) / (2 * cross) : 1e6;
    return [p[0], p[1], -ty / tl, tx / tl, bend] satisfies [number, number, number, number, number];
  });
  return { at };
}

const LOOPS = PANELS.map((loop) => resample(loop));

/** The farthest any panel's outline reaches from the mark's middle, mark units. */
export const LOGO_REACH = Math.max(...LOOPS.flatMap((loop) => loop.at.map(([x, y]) => Math.hypot(x, y))));

/**
 * A point on panel `panel`'s outline at orbit angle `lam` (radians, one turn is once round), centred
 * on the mark's middle in mark units: x, y, unit normal x, y, and the bend radius there.
 */
export function logoPoint(panel: number, lam: number): [number, number, number, number, number] {
  const loop = LOOPS[panel % LOOPS.length].at;
  const s = ((((lam / (2 * Math.PI)) % 1) + 1) % 1) * SAMPLES;
  const i = Math.floor(s), u = s - i;
  const p = loop[i % SAMPLES], q = loop[(i + 1) % SAMPLES];
  const nx = p[2] + (q[2] - p[2]) * u, ny = p[3] + (q[3] - p[3]) * u, nl = Math.hypot(nx, ny) || 1;
  return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, nx / nl, ny / nl, Math.min(p[4], q[4])];
}

/** How many loops the mark has: one ribbon traces each. */
export const LOGO_LOOPS = LOOPS.length;

