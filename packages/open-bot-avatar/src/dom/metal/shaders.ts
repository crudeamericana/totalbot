/**
 * Ray-marched metal over the distance field glass bakes (see glass/renderer.ts). Opaque: one front
 * hit, a tinted Fresnel reflection of a synthetic studio, blurred by the finish's roughness and
 * stretched across the grain when brushed. The studio is procedural; nothing behind the canvas is sampled.
 */
import { SOCKET_PAD } from '../materials/socket.ts';

const float = (n: number) => (Number.isInteger(n) ? `${n}.` : `${n}`);

/** How a metal is finished. Every value is baked into the shader, so each finish is its own material. */
export interface MetalFinish {
  /** 0 mirror, 1 fully diffuse. Above 0.02 the reflection is blurred over 24 taps of a studio softened to match. */
  roughness: number;
  /** 0 none, 1 strong horizontal grain: highlights stretch across it and fine streaks appear. */
  brushed: number;
  /** 0 neutral silver whatever the body color, 1 the body color as the metal's own (anodized, gold, copper). */
  tint: number;
}

export const metalFragmentShader = ({ roughness, brushed, tint }: MetalFinish) => `#version 300 es
precision highp float;
precision highp int;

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

float softbox(vec3 dir, vec3 center, vec2 halfSize, float softness, float tilt) {
  vec3 c = normalize(center);
  float f = dot(dir, c);
  if (f <= 0.05) return 0.0;
  vec3 up = abs(c.y) < 0.92 ? vec3(0., -1., 0.) : vec3(1., 0., 0.);
  vec3 u = normalize(cross(up, c));
  vec3 v = cross(c, u);
  vec2 proj = vec2(dot(dir, u), dot(dir, v)) / max(f, 0.25);
  float ct = cos(tilt), st = sin(tilt);
  proj = mat2(ct, -st, st, ct) * proj;
  vec2 q = abs(proj) - halfSize;
  float dist = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  return 1.0 - smoothstep(-softness, softness, dist);
}


const float ROUGH = ${float(roughness)};
const float BRUSH = ${float(brushed)};
const float TINT = ${float(tint)};
const int TAPS = 24;

float hash11(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float noise1(float x) {
  float i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(hash11(i), hash11(i + 1.0), f);
}

// A photo studio seen in a mirror: bright ceiling, a dark horizon line, a warm floor, and softboxes.
// Screen space is Y-down, so "up" is -y; +z is toward the camera.
// blur softens every edge in the room, so a few taps of a rough finish blend without banding.
vec3 studio(vec3 dirS, float blur) {
  vec3 d = normalize(dirS);
  float up = -d.y;
  vec3 sky = mix(vec3(0.42, 0.46, 0.54), vec3(1.05, 1.10, 1.20), smoothstep(0.0, 0.95, up));
  vec3 ground = mix(vec3(0.10, 0.10, 0.105), vec3(0.50, 0.48, 0.46), smoothstep(0.0, 0.9, -up));
  vec3 col = mix(ground, sky, smoothstep(-0.05 - blur, 0.07 + blur, up));
  col *= mix(0.22 + 1.6 * blur, 1.0, smoothstep(0.0, 0.30 + blur, abs(up + 0.01)));

  float key   = softbox(d, vec3(-0.52, -0.60, 0.60), vec2(0.40, 0.26), 0.10 + blur, -0.35);
  float top   = softbox(d, vec3( 0.10, -0.96, 0.12), vec2(0.62, 0.15), 0.12 + blur,  0.00);
  float strip = softbox(d, vec3( 0.86, -0.12, 0.30), vec2(0.085, 0.56), 0.08 + blur, 0.12);
  float rimL  = softbox(d, vec3(-0.94,  0.04, -0.28), vec2(0.10, 0.46), 0.08 + blur, 0.00);
  float rimR  = softbox(d, vec3( 0.78, -0.30, -0.52), vec2(0.12, 0.40), 0.08 + blur, 0.20);
  col += vec3(1.0, 0.98, 0.95) * (key * 5.2 + top * 2.8);
  col += vec3(0.90, 0.95, 1.0) * (strip * 3.8 + rimL * 3.4 + rimR * 3.0);
  return col;
}

// The reflection, blurred by roughness on a fixed golden-angle disc (no per-pixel noise, so small avatars stay clean).
vec3 glossy(vec3 r) {
  if (ROUGH < 0.02) return studio(r, 0.0);
  float blur = ROUGH * 0.45;
  vec3 t = normalize(cross(r, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0));
  vec3 b = cross(r, t);
  vec3 acc = vec3(0.0);
  for (int i = 0; i < TAPS; i++) {
    float a = float(i) * 2.39996;
    float rad = sqrt((float(i) + 0.5) / float(TAPS)) * ROUGH;
    // Grain runs along x, so the blur narrows along it and stretches across it.
    vec2 o = vec2(cos(a) * (1.0 - 0.65 * BRUSH), sin(a) * (1.0 + 3.2 * BRUSH)) * rad;
    acc += studio(r + t * o.x + b * o.y, blur);
  }
  return acc / float(TAPS);
}

vec4 traceRay(vec2 screenXY, mat3 invView, vec3 base) {
  vec3 rdS = vec3(0.0, 0.0, -1.0);
  vec3 roS = vec3(screenXY, radius * 1.25);
  vec3 ro = pivot + invView * roS;
  vec3 rd = invView * rdS;

  vec3 oc = ro - pivot;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - radius * radius;
  float disc = b * b - c;
  if (disc < 0.0) return vec4(0.0);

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
  if (!hit) return vec4(0.0);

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

  // Brushing: fine horizontal streaks that tip the normal, fixed to the body so they turn with it.
  // They fade out as the avatar shrinks, where they would only alias.
  if (BRUSH > 0.0 && isCapsule == 0) {
    float fine = smoothstep(0.9, 0.22, pixelSize);
    float y = p1.y + 0.35 * p1.z;
    float streak = (noise1(y * 5.3) - 0.5) * 0.6 + (noise1(y * 13.7 + 9.0) - 0.5) * 0.4;
    n1 = normalize(n1 + vec3(0.0, streak * 0.22 * BRUSH * fine, 0.0));
  }
  vec3 n1S = normalize(view * n1);
  float cos1 = clamp(n1S.z, 0.0, 1.0);

  // Metals reflect in their own color; only the grazing rim goes white.
  vec3 fresnel = base + (vec3(1.0) - base) * pow(1.0 - cos1, 5.0);
  // A flat face mirrors one direction and so one flat color. Reading the studio as from a near eye
  // point spreads it across the face, and sweeps it as the avatar turns.
  vec3 p1S = view * (p1 - pivot);
  vec3 eyeRay = normalize(vec3(p1S.xy * (0.62 / radius), -1.0));
  vec3 accum = glossy(reflect(eyeRay, n1S)) * fresnel;

  // Creases and the join between parts sit in shadow.
  const float REACH = 2.4;
  float open = clamp(mapSDF(p1 + n1 * REACH) / REACH, 0.0, 1.0);
  accum *= mix(0.55, 1.0, open);

  // Eyes: glossy dark beads pressed into the metal, each in a machined lip that catches the key light.
  float eyeMask = 0.0;
  vec3 eyeColor = vec3(0.0);
  if (isCapsule == 0) {
    vec2 eyeUV;
    vec3 local;
    float dEye = socketDistance(p1, n1, eyeUV, local);
    if (dEye < 1.8) {
      float lip = smoothstep(0.95, 0.04, dEye) * smoothstep(-0.06, 0.18, dEye);
      float lit = smoothstep(-0.25, 0.85, local.y * 0.80 + local.x * 0.45);
      float shade = smoothstep(-0.25, 0.85, -local.y * 0.80 - local.x * 0.45);
      accum += mix(base, vec3(1.0), 0.6) * (lip * lit * 1.3);
      accum *= 1.0 - 0.55 * lip * shade;
      if (dEye < 0.35) {
        vec2 curve = clamp(local.xy * 0.90, vec2(-0.96), vec2(0.96));
        vec3 dome = normalize(vec3(curve, sqrt(max(0.04, 1.0 - dot(curve, curve)))));
        vec3 beadRefl = reflect(rdS, normalize(view * dome));
        float beadSpec = softbox(beadRefl, vec3(-0.52, -0.68, 0.52), vec2(0.22, 0.28), 0.10, -0.35);
        eyeColor = ink * 0.10 + vec3(1.0) * (beadSpec * 1.45);
        float aa = max(0.10, pixelSize * 1.2);
        eyeMask = 1.0 - smoothstep(-aa * 0.5, aa * 0.5, dEye);
      }
    }
  }

  float peak = max(accum.r, max(accum.g, accum.b));
  vec3 col = accum;
  if (peak > 0.0001) {
    float mapped = peak / (1.0 + peak * 0.55);
    col = accum * (mapped / peak);
    col = mix(col, vec3(mapped), smoothstep(2.4, 5.5, peak) * 0.8);
  }
  if (eyeMask > 0.001) {
    float ePeak = max(eyeColor.r, max(eyeColor.g, eyeColor.b));
    vec3 eMapped = ePeak > 0.0001 ? eyeColor * ((ePeak / (1.0 + ePeak * 0.4)) / ePeak) : vec3(0.0);
    col = mix(col, eMapped, eyeMask);
  }
  return vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
}

void main() {
  vec2 screenXY = vec2(vNdc.x, -vNdc.y) * radius;
  mat3 invView = transpose(view);

  // The body color, as reflectance. Untinted it is silver; a near-black body reads as gunmetal.
  vec3 linear = pow(color, vec3(2.2));
  vec3 base = clamp(mix(vec3(0.80, 0.81, 0.83), linear * 1.10 + 0.06, TINT), 0.0, 0.97);

  vec3 probePos = pivot + invView * vec3(screenXY, 0.0);
  float edgeDist = abs(mapSDF(probePos));
  if (pixelSize < 0.85 && edgeDist < max(2.2, pixelSize * 3.0)) {
    vec2 o1 = vec2( 0.375,  0.125) * pixelSize;
    vec2 o2 = vec2(-0.125,  0.375) * pixelSize;
    vec2 o3 = vec2(-0.375, -0.125) * pixelSize;
    vec2 o4 = vec2( 0.125, -0.375) * pixelSize;
    result = 0.25 * (
      traceRay(screenXY + o1, invView, base) +
      traceRay(screenXY + o2, invView, base) +
      traceRay(screenXY + o3, invView, base) +
      traceRay(screenXY + o4, invView, base)
    );
  } else {
    result = traceRay(screenXY, invView, base);
  }
}`;
