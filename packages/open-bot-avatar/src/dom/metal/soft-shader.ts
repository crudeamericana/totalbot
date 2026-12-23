/**
 * Soft: almost flat. The bot keeps its own color with only a gentle turn from light to shade, so as it
 * looks around the light slides across it, and Composio's flowing blue-aqua-white gradient washes its edges.
 * It shares the metal shader's ray march, eyes and edge smoothing, and replaces only how a hit is shaded.
 */
import { metalFragmentShader } from './shaders.ts';

const shadeStart = '  float cos1 = clamp(n1S.z, 0.0, 1.0);\n';
const shadeEnd = '  return vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);';

const softShading = (look: SoftLook) => `  const float SHADE = ${float(look.shade)};
  const float PAINT = ${float(look.paint ?? 0)};
  const float VARIETY = ${float(look.variety ?? 1)};
  const float HUE_SHIFT = ${float(look.hueShift ?? 0)};
  const float WASH_FACE = ${float(look.washFace)};
  const float WASH_EDGE = ${float(look.washEdge)};
  const float EDGE_START = ${float(look.edgeStart)};
  const float FLOW_SCALE = ${float(look.flowScale ?? 0.02)};
  const float FOLD_LIGHT = ${float(look.foldLight ?? 0.35)};
  const float FOLD_WIDTH = ${float(look.foldWidth ?? 0.2)};
  const float FLOW_SPEED = ${float(look.speed ?? 0.15)};
  const float BRAND = ${float(look.brand ?? 0.15)};
  const float STIR = ${float(look.stir ?? 0)};
  float cos1 = clamp(n1S.z, 0.0, 1.0);
  vec3 body = capColor(p1, pow(color, vec3(2.2)));

  // Two tones with a soft terminator: close to flat, but the light moves as the body turns.
  vec3 toLight = normalize(vec3(-0.45, -0.62, 0.64));
  float tone = smoothstep(-0.15, 0.55, dot(n1S, toLight));
  // Paint keeps the full turn from light to shade, so the body keeps its depth without any shine.
  float shade = SHADE * (1.0 + PAINT * 0.2);
  vec3 col = mix(body * (1.0 - shade), body * (1.0 + shade * 0.2), tone);

  // Creases and the joins between parts sit a little darker.
  const float REACH = 2.4;
  float open = clamp(mapSDF(p1 + n1 * REACH) / REACH, 0.0, 1.0);
  col *= mix(1.0 - shade * 0.55, 1.0, open);

  // Composio's flowing gradient (composio.dev): white, brand blue #51A2FF and aqua #6BFFFB, mixed in
  // Oklab over warped noise. It is laid over the body by which way the surface faces, so it slides
  // as the bot turns, and kept faint so the bot stays its own color.
  if (isCapsule == 0) {
    // Anchored to the body, nudged by which way the surface faces, so the swirls cover the whole bot
    // and slide as it turns. The warps and folds follow the landing site's FlowingGradient.
    float t = time * FLOW_SPEED;
    // Swirls are sized to the bot, and broaden as it shrinks: at the pill's size a few large ones read
    // where many small ones would blur into noise. pixelSize is viewBox units per device pixel.
    float detail = smoothstep(2.4, 0.35, pixelSize);
    vec2 q = p1.xy * FLOW_SCALE * mix(0.45, 1.0, detail) + n1S.xy * mix(0.7, 1.25, detail) * (1.0 - PAINT * 0.85) + vec2(t * 0.4, -t * 0.25);
    float w1 = flowNoise(vec3(q + vec2(5.2, 1.3), t * 0.5));
    float w2 = flowNoise(vec3(q + vec2(1.7, 9.2), t * 0.5));
    vec2 warped = q + vec2(w1, w2) * 0.6;
    // Working: a faster stir on top of the same flow, so switching to it does not jump the pattern.
    if (STIR > 0.0) {
      float st = time * 0.9;
      warped += vec2(flowNoise(vec3(q * 2.2, st)), flowNoise(vec3(q * 2.2 + 4.0, st))) * 0.35 * STIR;
    }
    float w3 = flowNoise(vec3(warped * 1.5 + vec2(8.3, 2.8), t * 0.3));
    float w4 = flowNoise(vec3(warped * 1.5 + vec2(3.1, 7.4), t * 0.3));
    vec2 warped2 = warped + vec2(w3, w4) * 0.4;
    float zone = flowNoise(vec3(warped2 * 1.8, t * 0.3));
    // Some boundaries soft, some sharp: the sharp ones read as folds in a liquid.
    float hardness = pow(w1 * 0.5 + 0.5, 1.5);
    // The landing shader blurs its gradient heavily; on a small body the same calm comes from wider edges.
    // Paint draws crisper boundaries between washes, so the colors read as separate.
    float width = mix(mix(0.6, 0.32, PAINT), FOLD_WIDTH, hardness);
    float t1 = smoothstep(-width, width, zone);
    float t2 = smoothstep(-width, width, w4);
    float fold = max(1.0 - abs(t1 * 2.0 - 1.0), 1.0 - abs(t2 * 2.0 - 1.0)) * hardness;
    // The four flow colors come from the body's own: itself, a deeper shade, a neighboring hue and a
    // pale tint, like the landing gradient's blue, aqua and white but in the bot's color. BRAND pulls
    // them toward Composio's own blue, aqua and white.
    vec3 labBody = linearToOklab(col);
    float hueTurn = 0.45 * VARIETY;
    mat2 turn = mat2(cos(hueTurn), sin(hueTurn), -sin(hueTurn), cos(hueTurn));
    vec3 labDeep = vec3(labBody.x - mix(0.07, 0.11, PAINT) * VARIETY, labBody.yz * (1.0 + (mix(1.15, 1.3, PAINT) - 1.0) * VARIETY));
    vec3 labNeighbor = vec3(labBody.x + 0.06, turn * labBody.yz * 1.05);
    labNeighbor.yz = mix(labNeighbor.yz, mat2(cos(0.3), sin(0.3), -sin(0.3), cos(0.3)) * labNeighbor.yz, PAINT);
    // Paint keeps the light wash close to the body's own value, so it reads as thinner pigment, not a highlight.
    vec3 labPale = vec3(min(0.97, labBody.x + mix(0.2, 0.13, PAINT)), labBody.yz * mix(0.35, 0.55, PAINT));
    labDeep = mix(labDeep, linearToOklab(pow(vec3(0.318, 0.635, 1.0), vec3(2.2))), BRAND);
    labNeighbor = mix(labNeighbor, linearToOklab(pow(vec3(0.420, 1.0, 0.984), vec3(2.2))), BRAND);
    labPale = mix(labPale, linearToOklab(vec3(1.0)), BRAND);
    // Hue flow: the washes keep the body's lightness and swing round the color wheel instead,
    // so the bot reads as a gradient of colors rather than light and shade.
    if (HUE_SHIFT > 0.0) {
      vec2 ab = labBody.yz * 1.12 + normalize(labBody.yz + vec2(1e-4)) * 0.025;
      mat2 left = mat2(cos(-HUE_SHIFT), sin(-HUE_SHIFT), -sin(-HUE_SHIFT), cos(-HUE_SHIFT));
      mat2 right = mat2(cos(HUE_SHIFT), sin(HUE_SHIFT), -sin(HUE_SHIFT), cos(HUE_SHIFT));
      mat2 far = mat2(cos(HUE_SHIFT * 1.6), sin(HUE_SHIFT * 1.6), -sin(HUE_SHIFT * 1.6), cos(HUE_SHIFT * 1.6));
      labDeep = vec3(labBody.x - 0.02, left * ab);
      labNeighbor = vec3(labBody.x + 0.02, right * ab);
      labPale = vec3(labBody.x + 0.04, far * ab * 0.9);
    }
    vec3 flow = oklabToLinear(mix(mix(labBody, labDeep, t1), mix(labNeighbor, labPale, t1), t2));
    // Glossy: folds catch light. Paint leaves them unlit, so nothing reads as a reflection.
    flow *= 1.0 + fold * (FOLD_LIGHT + 0.15 * STIR) * (1.0 - PAINT);
    float edge = smoothstep(EDGE_START, 0.97, 1.0 - cos1);
    col = mix(col, flow, clamp(WASH_FACE + WASH_EDGE * edge * (1.0 - PAINT), 0.0, 1.0));
  }

  // Eyes: flat ink, no shine.
  if (isCapsule == 0) {
    vec2 eyeUV;
    vec3 local;
    float dEye = socketDistance(p1, n1, eyeUV, local);
    float aa = max(0.10, pixelSize * 1.2);
    col = mix(col, pow(ink, vec3(2.2)), 1.0 - smoothstep(-aa * 0.5, aa * 0.5, dEye));
  }
`;

// Smooth 2D value noise in -1..1, and Oklab conversions, for the flowing brand gradient.
const flowHelpers = `
float flowHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
uniform float time;
float flowHash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
// 3D value noise in -1..1: the third axis is time, so the pattern evolves in place rather than sliding.
float flowNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(flowHash3(i), flowHash3(i + vec3(1, 0, 0)), f.x), mix(flowHash3(i + vec3(0, 1, 0)), flowHash3(i + vec3(1, 1, 0)), f.x), f.y);
  float b = mix(mix(flowHash3(i + vec3(0, 0, 1)), flowHash3(i + vec3(1, 0, 1)), f.x), mix(flowHash3(i + vec3(0, 1, 1)), flowHash3(i + vec3(1, 1, 1)), f.x), f.y);
  return mix(a, b, f.z) * 2.0 - 1.0;
}
vec3 linearToOklab(vec3 c) {
  vec3 lms = vec3(
    0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b,
    0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b,
    0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b);
  lms = pow(max(lms, vec3(0.0)), vec3(1.0 / 3.0));
  return vec3(
    0.2104542553 * lms.x + 0.7936177850 * lms.y - 0.0040720468 * lms.z,
    1.9779984951 * lms.x - 2.4285922050 * lms.y + 0.4505937099 * lms.z,
    0.0259040371 * lms.x + 0.7827717662 * lms.y - 0.8086757660 * lms.z);
}
vec3 oklabToLinear(vec3 c) {
  float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
  float m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
  float s = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
  l = l * l * l; m = m * m * m; s = s * s * s;
  return max(vec3(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960771 * l - 0.7034186147 * m + 1.7076147010 * s), vec3(0.0));
}
`;
const helpersBefore = 'vec4 traceRay(';

/** A Santa hat painted onto the part of the silhouette that is the hat: red cone, cream brim and pom-pom. */
const capHelpers = (cap: SoftCap | undefined) => `
vec3 capColor(vec3 p, vec3 base) {
${cap ? `  const vec3 red = vec3(0.62, 0.06, 0.06);
  const vec3 cream = vec3(0.92, 0.89, 0.83);
  float aa = max(0.35, pixelSize);
  vec2 q = p.xy;
  float pom = 1.0 - smoothstep(-aa, aa, length(q - vec2(${float(cap.tipX)}, ${float(cap.tipY)})) - ${float(cap.pom)});
  float trim = (1.0 - smoothstep(-aa, aa, abs(q.y - ${float(cap.brimY)}) - ${float(cap.trim)}))
    * (1.0 - smoothstep(-aa, aa, abs(q.x - ${float(cap.x)}) - ${float(cap.width / 2 + 2.5)}));
  float k = clamp((${float(cap.brimY)} - q.y) / ${float(cap.brimY - cap.tipY)}, 0.0, 1.0);
  float cx = mix(${float(cap.x)}, ${float(cap.tipX)}, k * k);
  float coneHalf = mix(${float(cap.width / 2)}, 1.2, k);
  float cone = (1.0 - smoothstep(-aa, aa, abs(q.x - cx) - coneHalf - 0.6))
    * (1.0 - smoothstep(-aa, aa, q.y - ${float(cap.brimY)}))
    * (1.0 - smoothstep(-aa, aa, ${float(cap.tipY - 1)} - q.y));
  vec3 c = mix(base, red, cone);
  return mix(c, cream, max(pom, trim));` : '  return base;'}
}
`;

const float = (n: number) => (Number.isInteger(n) ? `${n}.` : `${n}`);

/** How a soft finish is tuned. Every value is baked into its shader. */
/** A Santa hat in viewBox units: brim center and width, the tip the cone bends to, and the trim and pom sizes. */
export interface SoftCap {
  x: number;
  brimY: number;
  width: number;
  tipX: number;
  tipY: number;
  trim: number;
  pom: number;
}

export interface SoftLook {
  /** How far the shaded side darkens: 0 fully flat, 0.15 a gentle turn. */
  shade: number;
  /** How much brand gradient sits on the face that looks at you. */
  washFace: number;
  /** How much more it gathers toward the outline. */
  washEdge: number;
  /** Where the edge wash begins, 0 (whole body) to 1 (only the very rim). */
  edgeStart: number;
  /** How dense the swirls are at full size, per viewBox unit: smaller is broader. Default 0.02. */
  flowScale?: number;
  /** How bright the folds between swirls catch the light. Default 0.35. */
  foldLight?: number;
  /** How soft the sharpest boundaries stay: 0.03 crisp, 0.2 (default) soft. */
  foldWidth?: number;
  /** How fast the flow evolves; 0 holds it still. Default 0.15. */
  speed?: number;
  /** 0 flows only in the body's own colors, 1 in Composio's blue, aqua and white. Default 0.15. */
  brand?: number;
  /** A faster stir over the flow, for a bot at work: 0 (default) none, 1 strong. */
  stir?: number;
  /** A Santa hat the silhouette already includes, in viewBox units: where to paint it red and cream. */
  cap?: SoftCap;
  /** How far the flow's colors stray from the body's: 1 (default) as tuned, higher for more dramatic shifts. */
  variety?: number;
  /** Radians the flow's colors turn round the hue wheel at the body's own lightness; 0 (default) uses light and deep tones. */
  hueShift?: number;
  /** 0 (default) glossy liquid; 1 painted: the pattern stays on the body, crisp unlit washes. */
  paint?: number;
}

/** The soft fragment shader: the metal shader's geometry with flat, rim-lit shading in place of reflection. */
export function softFragmentShader(look: SoftLook): string {
  const metal = metalFragmentShader({ roughness: 0, brushed: 0, tint: 1 });
  const start = metal.indexOf(shadeStart);
  const end = metal.indexOf(shadeEnd);
  if (start < 0 || end < start) throw new Error('open-bot-avatar: the metal shader changed; soft cannot find its shading');
  const helpers = metal.indexOf(helpersBefore);
  if (helpers < 0 || helpers > start) throw new Error('open-bot-avatar: the metal shader changed; soft cannot place its helpers');
  // Metal skips edge smoothing on small avatars, where its glints alias anyway; a flat body shows every
  // stair step of its outline instead, so soft smooths its edges at every size.
  const edgeTest = 'if (pixelSize < 0.85 && edgeDist';
  const tail = metal.slice(end);
  if (!tail.includes(edgeTest)) throw new Error('open-bot-avatar: the metal shader changed; soft cannot find its edge smoothing');
  return metal.slice(0, helpers) + flowHelpers + capHelpers(look.cap) + metal.slice(helpers, start) + softShading(look) + tail.replace(edgeTest, 'if (edgeDist');
}
