/**
 * The avatar as character art, over the distance field glass bakes (see glass/renderer.ts). The image
 * is cut into a fixed grid of text cells; each cell takes one ray through its centre, and the light
 * it finds there picks a character from a ramp sorted by how much ink each one lays down. The grid
 * stays still while the body turns under it, so the text rewrites itself as it moves. The outline and
 * the eyes are drawn per pixel, so the silhouette stays the avatar's own and the eyes keep their shape.
 */
import { SOCKET_PAD } from '../materials/socket.ts';

const float = (n: number) => (Number.isInteger(n) ? `${n}.` : `${n}`);

export interface AsciiLook {
  /**
   * `mono`: the browser's monospace font, in tall text cells. `dots`: a 5x5 dot-matrix font, in square
   * cells. `pixels`: no characters at all, each square cell one flat shade of the body color.
   * `hatch`: pen strokes, one diagonal in shadow building to a dense crosshatch in the light.
   */
  font: 'mono' | 'dots' | 'pixels' | 'hatch';
  /** For `mono`, the characters to draw with, in any order: they are sorted by measured ink. */
  ramp: string;
  /** For `mono`, the CSS font, weight first, without a size: `600 "Geist Mono", ui-monospace, monospace`. */
  family: string;
  /** Cell width in viewBox units; a body is about 100 wide. Cells never drop below 5 device pixels. */
  cell: number;
  /** 0 characters alone on a clear ground, 1 a solid dark cell behind each. */
  screen: number;
  /**
   * For `pixels`. `shades`: neighbouring shades are mixed in a 4x4 ordered pattern where one turns
   * into the next, as pixel art does. `mono`: two tones only, light on dark, every gradation a pattern.
   */
  dither?: 'shades' | 'mono';
  /** For `pixels`, how many flat shades the body has. Default 5. */
  shades?: number;
  /**
   * With `grid` edges, how many steps the outline takes across one cell. 1 (default) steps a whole
   * cell at a time; 2 or 3 give a rounder silhouette while the shading keeps its full-size cells.
   */
  outline?: number;
  /**
   * `grid`: everything is cells. The outline steps along them and an eye is a block of lit cells.
   * `smooth`: the outline and the eyes keep the avatar's own shape, with text only inside.
   */
  edges: 'grid' | 'smooth';
}

/** 5x5 dot glyphs, one bit per dot, row by row from the bottom left: . : - = + * o 8 # @ */
const DOTS = [4096, 65600, 14336, 459200, 145536, 332772, 15255086, 15252014, 11512810, 13199452];

interface Atlas {
  canvas: HTMLCanvasElement;
  count: number;
  /** Cell height over width, on the atlas and on screen. */
  shape: number;
  /** Atlas cell width in pixels. */
  width: number;
}

const blank = (width: number, height: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#fff';
  return { canvas, ctx };
};

const monoChars = (ramp: string) => [...new Set(ramp.replace(/\s/g, ''))];
const MONO = { width: 40, height: 64 };
const DOT = 8;

/** `family` with a size put after its weight, as the canvas and `document.fonts` want it. */
export function monoFont(family: string, px: number): string {
  const [weight, ...rest] = family.trim().split(/\s+/);
  return /^\d+$|^bold$|^normal$/.test(weight) ? `${weight} ${px}px ${rest.join(' ')}` : `${px}px ${family}`;
}

/** What an atlas will hold, known without drawing it: the shader is written before any canvas exists. */
export function atlasShape(look: AsciiLook): { count: number; shape: number; width: number } {
  if (look.font === 'pixels' || look.font === 'hatch') return { count: 1, shape: 1, width: 2 };
  return look.font === 'dots' ? { count: DOTS.length, shape: 1, width: 6 * DOT } : { count: monoChars(look.ramp).length, shape: MONO.height / MONO.width, width: MONO.width };
}

/**
 * The ramp as one row of white glyphs on black, dimmest first. For `mono`, ink is measured from what
 * the browser's own font drew, so the order is right whichever font that is.
 */
export function glyphAtlas(look: AsciiLook): Atlas {
  const { count, shape, width } = atlasShape(look);
  // Pixels read no glyph, but the shader's sampler still needs an image behind it.
  if (look.font === 'pixels' || look.font === 'hatch') return { canvas: blank(width, width).canvas, count, shape, width };
  if (look.font === 'dots') {
    const { canvas, ctx } = blank(width * count, width);
    DOTS.forEach((bits, i) => {
      for (let at = 0; at < 25; at++) {
        if (!((bits >> at) & 1)) continue;
        ctx.fillRect(i * width + (0.5 + (at % 5)) * DOT, (0.5 + (4 - Math.floor(at / 5))) * DOT, DOT, DOT);
      }
    });
    return { canvas, count, shape, width };
  }
  const chars = monoChars(look.ramp);
  const { canvas, ctx } = blank(width * count, MONO.height);
  const draw = (order: string[]) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#fff';
    ctx.font = monoFont(look.family, MONO.height * 0.82);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    order.forEach((char, i) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(i * width, 0, width, MONO.height);
      ctx.clip();
      ctx.fillText(char, (i + 0.5) * width, MONO.height * 0.52);
      ctx.restore();
    });
  };
  draw(chars);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const ink = chars.map((_, i) => {
    let sum = 0;
    for (let y = 0; y < MONO.height; y++) for (let x = 0; x < width; x++) sum += pixels[4 * (y * canvas.width + i * width + x)];
    return sum;
  });
  draw(chars.map((char, i) => ({ char, ink: ink[i] })).sort((a, b) => a.ink - b.ink).map((entry) => entry.char));
  return { canvas, count, shape, width };
}

export const asciiFragmentShader = (look: AsciiLook) => `#version 300 es
precision highp float;
precision highp int;

uniform sampler2D atlas;             // glyphAtlas(): the ramp in one row, dimmest first
in vec2 vNdc;
out vec4 result;

uniform highp sampler3D volumeField; // R16F 3D SDF (positive inside, z >= 0 mirrored)
uniform highp sampler2D eyeField;    // socket.ts signed distance tiles
uniform vec3 boxMin;                 // (x0, y0, z0) in viewBox units
uniform vec3 boxSpan;                // (spanX, spanY, spanZ) in viewBox units
uniform vec2 voxelStep;              // (stepXY, stepZ) for smooth normal gradients
uniform vec3 pivot;                  // (cx, cy, 0) in viewBox units
uniform float radius;                // half-size of orthographic render square, viewBox units
uniform float halfDepth;             // max half depth, viewBox units
uniform float bottomY;               // bottom of avatar bounds, viewBox units
uniform float pixelSize;             // viewBox units per pixel
uniform int isCapsule;               // 1 for state marks (thinking dots / blocked bar)
uniform vec2 capsuleDims;            // (radius, halfStem) for capsule marks
uniform mat3 view;                   // yaw-then-pitch rotation matrix (model -> screen, Y-down)
uniform vec3 color;                  // body color (0..1)
uniform vec3 ink;                    // eye ink color (0..1)
uniform vec4 eyeRegion[2];           // face-plane center, square span, max host depth
uniform vec2 eyeSize[2];

const float FAR = ${float(SOCKET_PAD)};

// Exact 3D Signed Distance (negative inside, positive outside) directly from Volume.parts!
float mapSDF(vec3 p) {
  if (isCapsule == 1) {
    vec3 q = p - pivot;
    q.y -= clamp(q.y, -capsuleDims.y, capsuleDims.y);
    return length(q) - capsuleDims.x;
  }
  vec3 q = vec3(p.x, p.y, abs(p.z));
  vec3 boxMax = boxMin + boxSpan;
  vec3 cl = clamp(q, boxMin, boxMax);
  vec3 outVec = q - cl;
  float outDist = length(outVec);

  // Sample 3D texture at clamped coordinates; map texel centers [0..N-1] accurately
  vec3 texSize = vec3(textureSize(volumeField, 0));
  vec3 norm = (cl - boxMin) / boxSpan;
  vec3 uvw = (norm * (texSize - 1.0) + 0.5) / texSize;
  float sdInsidePos = texture(volumeField, uvw).r;

  if (outDist > 0.0001) {
    return max(-sdInsidePos, 0.0) + outDist;
  }
  return -sdInsidePos;
}

// Exact 6-tap central-difference gradient over the 3D SDF (correctly scaled for anisotropic voxelStep,
// zero mixed-derivative contamination at concave grooves/corners!).
vec3 calcNormalStride(vec3 p, float mult) {
  if (isCapsule == 1) {
    const float e = 0.12;
    return normalize(vec3(
      mapSDF(p + vec3(e, 0., 0.)) - mapSDF(p - vec3(e, 0., 0.)),
      mapSDF(p + vec3(0., e, 0.)) - mapSDF(p - vec3(0., e, 0.)),
      mapSDF(p + vec3(0., 0., e)) - mapSDF(p - vec3(0., 0., e))
    ));
  }
  float hx = voxelStep.x * mult;
  float hz = voxelStep.y * mult;
  vec3 g = vec3(
    (mapSDF(p + vec3(hx, 0., 0.)) - mapSDF(p - vec3(hx, 0., 0.))) / hx,
    (mapSDF(p + vec3(0., hx, 0.)) - mapSDF(p - vec3(0., hx, 0.))) / hx,
    (mapSDF(p + vec3(0., 0., hz)) - mapSDF(p - vec3(0., 0., hz))) / hz
  );
  float len = length(g);
  return len > 1e-5 ? g / len : vec3(0.0, 0.0, 1.0);
}

vec3 calcNormal(vec3 p) {
  return calcNormalStride(p, 0.90);
}

// Eye socket distance field (same coordinates as fluffy/shaders.ts)
float socketDistance(vec3 p, vec3 normal, out vec2 uv, out vec3 local) {
  uv = vec2(0.);
  local = vec3(0.);
  if (normal.z < 0.05 || p.z < 0.0) return FAR;
  for (int i = 0; i < 2; i++) {
    vec4 e = eyeRegion[i];
    vec2 delta = p.xy - e.xy;
    if (e.z > 0. && p.z <= e.w + 2.5 && max(abs(delta.x), abs(delta.y)) < e.z * 0.49) {
      vec2 coords = delta / e.z;
      vec2 sampleUV = (coords + 0.5 + vec2(float(i), 0.)) * vec2(0.5, 1.0);
      float d = (textureLod(eyeField, sampleUV, 0.).r - 0.5) * ${float(2 * SOCKET_PAD)};
      if (d >= 3.6) continue;
      uv = sampleUV;
      local.xy = 2.0 * delta / max(eyeSize[i], vec2(0.01));
      local.z = smoothstep(0.35, 1.5, eyeSize[i].y / max(0.01, eyeSize[i].x));
      return d;
    }
  }
  return FAR;
}


const float CELL = ${float(look.cell)};
const float SCREEN = ${float(look.screen)};
const bool GRID = ${look.edges === 'grid'};
const bool DOTTED = ${look.font === 'dots'};
const bool SOLID = ${look.font === 'pixels'};
const bool HATCH = ${look.font === 'hatch'};
const float OUTLINE = ${float(Math.max(1, Math.round(look.outline ?? 1)))};
const float SHADES = ${float(look.shades ?? 5)};
const int DITHER = ${look.dither === 'mono' ? 2 : look.dither === 'shades' ? 1 : 0};
// The 4x4 Bayer matrix: the order in which a block of 16 cells switches on as the light rises.
const float BAYER[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
const float COUNT = ${float(atlasShape(look).count)};
const float SHAPE = ${float(atlasShape(look).shape)};

// x: light in 0..1, y: how much of this point is eye, z: distance to the nearest eye's edge. a < 0 is a miss.
// eyeLocal: where in the nearest eye the point is, -1..1 across it (Y-down), for the glint.
vec4 traceRay(vec2 screenXY, mat3 invView, out vec2 eyeLocal) {
  eyeLocal = vec2(0.0);
  vec3 rdS = vec3(0.0, 0.0, -1.0);
  vec3 roS = vec3(screenXY, radius * 1.25);
  vec3 ro = pivot + invView * roS;
  vec3 rd = invView * rdS;

  vec3 oc = ro - pivot;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - radius * radius;
  float disc = b * b - c;
  if (disc < 0.0) return vec4(0.0, 0.0, 0.0, -1.0);

  float tMin = max(0.0, -b - sqrt(disc));
  float tMax = -b + sqrt(disc);
  float t = tMin;
  float tPrev = tMin;
  bool hit = false;

  for (int i = 0; i < 64; i++) {
    float d = mapSDF(ro + rd * t);
    if (d <= 0.004) {
      if (d <= 0.0) {
        hit = true;
        break;
      }
      // Verify genuine surface crossing (prevents midair false hits grazing flat parallel walls!)
      float tProbe = min(tMax, t + 0.06);
      if (mapSDF(ro + rd * tProbe) <= 0.0) {
        tPrev = t;
        t = tProbe;
        hit = true;
        break;
      }
    }
    tPrev = t;
    t += max(d * 0.82, 0.08);
    if (t > tMax) break;
  }
  if (!hit) return vec4(0.0, 0.0, 0.0, -1.0);

  // 6-step bisection on strictly bracketed mapSDF = 0 crossing for razor-clean hit point & normals
  float lo = tPrev, hi = t;
  for (int i = 0; i < 6; i++) {
    float mid = 0.5 * (lo + hi);
    if (mapSDF(ro + rd * mid) <= 0.0) hi = mid;
    else lo = mid;
  }
  t = hi;


  vec3 p1 = ro + rd * t;
  vec3 n1 = calcNormal(p1);
  vec3 n1S = normalize(view * n1);

  // A key from the upper left, a low fill, a rim, and one hot spot for the brightest characters.
  float key = max(0.0, dot(n1S, normalize(vec3(-0.55, -0.62, 0.56))));
  float fill = max(0.0, dot(n1S, normalize(vec3(0.70, 0.25, 0.66)))) * 0.26;
  float rim = pow(1.0 - clamp(n1S.z, 0.0, 1.0), 2.4) * 0.34;
  float gloss = pow(max(0.0, dot(reflect(rdS, n1S), normalize(vec3(-0.50, -0.62, 0.60)))), 14.0) * 0.8;
  const float REACH = 2.4;
  float open = clamp(mapSDF(p1 + n1 * REACH) / REACH, 0.0, 1.0);
  float light = (0.05 + key * 0.72 + fill + rim + gloss) * mix(0.45, 1.0, open);
  // Most of a rounded body faces the key; this curve keeps it from all being the densest characters.
  light = pow(clamp(light, 0.0, 1.0), 1.55);

  float eye = 0.0;
  float dEye = FAR;
  if (isCapsule == 0) {
    vec2 eyeUV;
    vec3 local;
    dEye = socketDistance(p1, n1, eyeUV, local);
    eyeLocal = local.xy;
    float aa = max(0.10, pixelSize * 1.2);
    if (dEye < 1.8) eye = 1.0 - smoothstep(-aa * 0.5, aa * 0.5, dEye - 0.2);
  }
  return vec4(light, eye, dEye, 1.0);
}

vec4 shade(vec2 screenXY, mat3 invView, vec3 glow, vec3 ground) {
  // Cells are a whole number of device pixels and sit on the pixel grid, so glyphs stay crisp. A dot
  // glyph is 6 dots wide, so its cells step in sixes: every dot is then a whole number of pixels.
  float unit = DOTTED ? 6.0 : 1.0;
  float minimum = DOTTED ? 6.0 : SOLID ? 2.0 : HATCH ? 4.0 : 8.0;
  float wPx = max(minimum, unit * floor(CELL / pixelSize / unit + 0.5));
  vec2 sizePx = vec2(wPx, floor(wPx * SHAPE + 0.5));
  vec2 px = (screenXY + radius) / pixelSize;
  vec2 cellAt = floor(px / sizePx);
  vec2 uv = px / sizePx - cellAt;
  float w = wPx * pixelSize;
  vec2 local;
  vec4 centre = traceRay((cellAt + 0.5) * sizePx * pixelSize - radius, invView, local);
  // At the smallest cell there is room for a few characters only: fewer, bolder steps read better.
  bool small = wPx <= minimum;

  float light;
  float eye;
  // In the grid look an eye is cut at the outline's fineness, from its true distance field: the
  // pieces within its edge are lit, and the pieces within one piece of it are the dark ring.
  bool eyeOn = false;
  bool ring = false;
  if (GRID) {
    vec4 part = centre;
    if (OUTLINE > 1.0) {
      // The outline is cut finer than the cells: this piece of the cell shows only if the body is
      // under its own centre, and borrows that light when the cell's centre is off the body.
      // The small bias settles a pixel centre that lands exactly on a piece boundary (an odd cell cut in two).
      vec2 piece = (floor(uv * OUTLINE - 1e-3) + 0.5) / OUTLINE;
      part = traceRay((cellAt + piece) * sizePx * pixelSize - radius, invView, local);
      if (part.a < 0.0) return vec4(0.0);
      if (centre.a < 0.0) centre = vec4(part.x, 0.0, FAR, 1.0);
    }
    if (centre.a < 0.0) return vec4(0.0);
    light = centre.x;
    float reach = w / OUTLINE;
    eyeOn = part.z < 0.2;
    // The eye's distance is only known about 3.6 units out; a ring reaching that far is cut off unevenly,
    // so it stays well inside: one cell, or less where cells are large.
    ring = !eyeOn && part.z < 0.2 + min(2.2, reach * 0.9);
    // At the smallest dot cells an eye is only two or three cells across, so whole cells make it ragged.
    // It is cut in thirds of a cell instead, with a ring one third thick: still blocky, but an even oval.
    bool fineEyes = DOTTED && small;
    if (fineEyes) {
      vec2 third = (floor(uv * 3.0 - 1e-3) + 0.5) / 3.0;
      vec2 eyeLocal;
      vec4 piece = traceRay((cellAt + third) * sizePx * pixelSize - radius, invView, eyeLocal);
      eyeOn = piece.a >= 0.0 && piece.z < 0.2;
      ring = piece.a >= 0.0 && !eyeOn && piece.z < 0.2 + w / 3.0;
    }
    // Whole glyph cells keep a hairline between eye cells; finer pieces and solid pixels sit flush.
    float gap = SOLID || OUTLINE > 1.0 || fineEyes ? 0.0 : 0.07;
    eye = float(eyeOn) * step(gap, uv.x) * step(uv.x, 1.0 - gap) * step(gap / SHAPE, uv.y) * step(uv.y, 1.0 - gap / SHAPE);
  } else {
    vec2 unused;
    vec4 own = traceRay(screenXY, invView, unused);
    if (own.a < 0.0) return vec4(0.0);
    // A cell on the outline whose centre misses the body borrows this pixel's own light.
    light = centre.a < 0.0 ? own.x : centre.x;
    eye = own.y;
  }

  float level = min(COUNT - 1.0, floor(light * COUNT));
  if (small) {
    float coarse = min(3.0, floor((light * 0.85 + 0.15) * 4.0));
    level = floor(mix(COUNT * 0.3, COUNT - 1.0, coarse / 3.0));
  }
  float ink = textureLod(atlas, vec2((level + clamp(uv.x, 0.03, 0.97)) / COUNT, uv.y), log2(max(1.0, ${float(atlasShape(look).width)} * pixelSize / w))).r;
  if (eyeOn) ink = 0.0;

  // Characters are drawn in the body's own color, undiluted at mid light; only the brightest lean white.
  // Washing every level toward white turns a bold color pastel.
  vec3 pure = pow(color, vec3(2.2)) + 0.03;
  vec3 lit = mix(pure * 0.5, pure, smoothstep(0.0, 0.6, light));
  lit = mix(lit, mix(pure, vec3(1.0), 0.45), smoothstep(0.75, 1.0, light));
  // Too small for characters to read, a dot glyph is only noise: each cell becomes one solid pixel in
  // three shades, so a small avatar is crisp pixel art that grows into text as it gets bigger.
  if (DOTTED && small) {
    float tone = min(2.0, floor(light * 3.0)) / 2.0;
    lit = mix(pure * 0.45, pure, min(1.0, tone * 2.0));
    lit = mix(lit, mix(pure, vec3(1.0), 0.36), step(0.99, tone));
    ink = eyeOn ? 0.0 : 1.0;
  }
  if (SOLID) {
    // One flat shade per cell: shadow, body, and a highlight that leans white.
    float threshold = (BAYER[int(mod(cellAt.x, 4.0)) + 4 * int(mod(cellAt.y, 4.0))] + 0.5) / 16.0;
    float shade = min(SHADES - 1.0, floor(light * SHADES)) / (SHADES - 1.0);
    if (DITHER == 1) {
      float exact = light * (SHADES - 1.0);
      shade = min(SHADES - 1.0, floor(exact) + step(threshold, fract(exact))) / (SHADES - 1.0);
    }
    // Pixels are paint, not light: the mid shade is the body color itself, undiluted, and only the
    // top shade leans toward white. A stronger wash here turns a bold color into a pastel.
    vec3 pure = pow(color, vec3(2.2));
    lit = mix(pure * 0.34, pure, smoothstep(0.0, 0.6, shade));
    lit = mix(lit, mix(pure, vec3(1.0), 0.36), smoothstep(0.7, 1.0, shade));
    ink = 1.0;
    if (DITHER == 2) {
      // Two tones: a cell is lit or it is not, and only the pattern carries the shading.
      lit = glow;
      ink = step(threshold, light * 1.08 + 0.04);
    }
  }
  if (HATCH) {
    // Strokes run through the cells on the pixel grid, so they join up from one cell to the next.
    // The cell only decides how many: nothing, a wide diagonal, a close one, then the cross strokes.
    float period = max(4.0, wPx);
    float thick = max(1.0, floor(period / 5.0));
    vec2 at = floor(px);
    float tone = min(5.0, floor(light * 6.0));
    float rise = mod(at.x + at.y, tone >= 2.0 ? period : period * 2.0) < thick ? 1.0 : 0.0;
    float fall = mod(at.x - at.y, tone >= 4.0 ? period : period * 2.0) < thick ? 1.0 : 0.0;
    ink = tone < 1.0 ? 0.0 : max(rise, tone >= 3.0 ? fall : 0.0);
    if (tone >= 5.0) ink = max(ink, mod(at.x + at.y + floor(period / 2.0), period) < thick ? 1.0 : 0.0);
    if (eyeOn) ink = 0.0;
  }
  // The ring is empty and darker than the ground, so a lit eye never runs into lit cells beside it.
  bool moat = ring;
  if (moat) ink = 0.0;
  if (SOLID && (eyeOn || ring)) {
    // Pixel eyes: a plain dark eye in a light rim. Dark reads on a lit body and the rim reads on a
    // shaded one, so the eye holds wherever the dithering puts it.
    vec3 eyeCol = eyeOn ? ground * 0.3 : mix(glow, vec3(1.0), 0.85);
    return vec4(pow(clamp(eyeCol, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
  }
  vec3 col = mix(moat ? ground * 0.35 : ground, lit, ink);
  float alpha = max(ink, moat ? 1.0 : SCREEN);
  col = mix(col, mix(glow, vec3(1.0), 0.82), eye);
  alpha = max(alpha, eye);
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  return vec4(col * alpha, alpha);
}

void main() {
  vec2 screenXY = vec2(vNdc.x, -vNdc.y) * radius;
  mat3 invView = transpose(view);

  vec3 linear = pow(color, vec3(2.2));
  // Characters glow in the body color; a near-black body still gets a readable grey.
  vec3 glow = mix(linear, vec3(1.0), 0.14) + 0.07;
  vec3 ground = linear * 0.05 + 0.006;

  vec3 probePos = pivot + invView * vec3(screenXY, 0.0);
  float edgeDist = abs(mapSDF(probePos));
  // Cell edges are meant to be hard, so the grid look takes one sample.
  if (!GRID && pixelSize < 0.85 && edgeDist < max(2.2, pixelSize * 3.0)) {
    vec2 o1 = vec2( 0.375,  0.125) * pixelSize;
    vec2 o2 = vec2(-0.125,  0.375) * pixelSize;
    vec2 o3 = vec2(-0.375, -0.125) * pixelSize;
    vec2 o4 = vec2( 0.125, -0.375) * pixelSize;
    result = 0.25 * (
      shade(screenXY + o1, invView, glow, ground) +
      shade(screenXY + o2, invView, glow, ground) +
      shade(screenXY + o3, invView, glow, ground) +
      shade(screenXY + o4, invView, glow, ground)
    );
  } else {
    result = shade(screenXY, invView, glow, ground);
  }
}`;
