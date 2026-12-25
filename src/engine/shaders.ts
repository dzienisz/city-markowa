import * as THREE from 'three';
import { EngineUniforms } from './light';

/** Shared GLSL building blocks inspired directly by OpenCities (`packages/opencities/src/engine/shaders.ts`). */
export const COMMON_GLSL = /* glsl */ `
uniform vec3 uSky;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform vec3 uSun;
uniform vec3 uDisc;
uniform vec3 uBeam;
uniform vec3 uShade;
uniform vec3 uGround;
uniform vec3 uGlare;
uniform float uDark;
uniform float uNight;
uniform float uStorm;
uniform float uWet;
uniform float uAutumn;
uniform float uFar;
uniform float uTime;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i);
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z
  );
}
float fbm2(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise2(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}
float upTo(float x, float a, float b) {
  return floor(x) * (b - a) + clamp(fract(x) - a, 0.0, b - a);
}
float band(float x, float a, float b, float w) {
  w = max(w, 0.001);
  return (upTo(x + w * 0.5, a, b) - upTo(x - w * 0.5, a, b)) / w;
}
vec3 haze(vec3 c, float d) {
  return mix(c, uHorizon, smoothstep(uFar * 0.30, uFar * 1.25, d));
}
vec3 skyColor(vec3 dir) {
  vec3 midC = mix(uMid, uHorizon * 0.90, uStorm * 0.85);
  vec3 topC = mix(uSky, uHorizon * 0.72, uStorm * 0.85);
  vec3 c = mix(uHorizon, midC, smoothstep(-0.02, 0.16, dir.y));
  return mix(c, topC, smoothstep(0.10, 0.48, dir.y));
}
`;

export const PHOTO_GLSL = /* glsl */ `
uniform sampler2D uOrthoBase;
uniform vec4 uOrthoBounds;
uniform sampler2D uHdOrtho;
uniform vec4 uHdBounds;
uniform float uHdReady;

vec3 fromAbove(vec2 xz) {
  vec2 baseUv = clamp((xz - uOrthoBounds.xy) / max(uOrthoBounds.zw, vec2(1.0)), vec2(0.001), vec2(0.999));
  vec3 c = texture2D(uOrthoBase, vec2(baseUv.x, 1.0 - baseUv.y)).rgb;
  if (uHdReady > 0.5) {
    vec2 hdUv = (xz - uHdBounds.xy) / max(uHdBounds.zw, vec2(1.0));
    float edge = min(min(hdUv.x, 1.0 - hdUv.x), min(hdUv.y, 1.0 - hdUv.y));
    float mask = smoothstep(0.0, 0.08, edge) * step(0.0, edge);
    if (mask > 0.001) {
      vec3 hd = texture2D(uHdOrtho, vec2(hdUv.x, 1.0 - hdUv.y)).rgb;
      c = mix(c, hd, mask);
    }
  }
  return c;
}
`;

export const SUNLIGHT_GLSL = /* glsl */ `
uniform sampler2D uFarSunMap;
uniform mat4 uFarSunView;
uniform float uFarSunReady;
uniform sampler2D uNearSunMap;
uniform mat4 uNearSunView;
uniform vec2 uNearSunCenter;
uniform float uNearSunReady;

float pcf4(sampler2D mapTex, mat4 viewMat, vec3 p, vec3 n, float bias, float spread) {
  vec3 s = (viewMat * vec4(p + n * 1.15, 1.0)).xyz * 0.5 + 0.5;
  if (s.x < 0.004 || s.x > 0.996 || s.y < 0.004 || s.y > 0.996 || s.z > 0.999) return -1.0;
  vec2 texel = (1.0 / max(vec2(textureSize(mapTex, 0)), vec2(1.0))) * spread;
  float o = 0.0;
  o += step(s.z - bias, texture2D(mapTex, s.xy + vec2(-texel.x, -texel.y)).r);
  o += step(s.z - bias, texture2D(mapTex, s.xy + vec2( texel.x, -texel.y)).r);
  o += step(s.z - bias, texture2D(mapTex, s.xy + vec2(-texel.x,  texel.y)).r);
  o += step(s.z - bias, texture2D(mapTex, s.xy + vec2( texel.x,  texel.y)).r);
  return o * 0.25;
}

float reached(vec3 p, vec3 n) {
  float farOpen = uFarSunReady > 0.5 ? pcf4(uFarSunMap, uFarSunView, p, n, 0.00055, 0.75) : 1.0;
  if (farOpen < 0.0) farOpen = 1.0;
  if (uNearSunReady < 0.5) return farOpen;
  float dNear = max(abs(p.x - uNearSunCenter.x), abs(p.z - uNearSunCenter.y));
  if (dNear > 168.0) return farOpen;
  float nearOpen = pcf4(uNearSunMap, uNearSunView, p, n, 0.00085, 0.85);
  if (nearOpen < 0.0) return farOpen;
  float blend = smoothstep(130.0, 165.0, dNear);
  return mix(nearOpen, farOpen, blend);
}
`;

/* ---------------- 1. SKY ---------------- */
export const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const skyFragment = /* glsl */ `
${COMMON_GLSL}
varying vec3 vDir;
void main() {
  vec3 dir = normalize(vDir);
  vec3 c = skyColor(dir);
  float sunDot = max(dot(dir, normalize(uDisc)), 0.0);
  c += uGlare * (pow(sunDot, 120.0) * 0.55 + pow(sunDot, 8.0) * 0.14) * (1.0 - uStorm * 0.88);

  if (dir.y > 0.015) {
    vec2 cuv = dir.xz / (dir.y + 0.22) * 1.15 + vec2(uTime * 0.006, uTime * 0.002);
    float cl = smoothstep(0.51, 0.81, fbm2(cuv));
    float vis = (0.36 + 0.42 * uStorm) * smoothstep(0.02, 0.20, dir.y) * (1.0 - uNight * 0.72);
    vec3 cloudCol = mix(vec3(0.99, 0.96, 0.92), uHorizon * 0.84, uStorm * 0.75) + uGlare * pow(sunDot, 4.0) * 0.16 * (1.0 - uStorm);
    c = mix(c, cloudCol, cl * vis);
  }

  float dusk = smoothstep(0.55, 1.0, uNight) * (1.0 - uStorm);
  if (dusk > 0.01 && dir.y > 0.04) {
    vec3 cell = floor(dir * 185.0);
    float st = hash31(cell);
    if (st > 0.9965) {
      float d = length(fract(dir * 185.0) - 0.5);
      c += vec3(0.86, 0.91, 1.0) * (1.0 - smoothstep(0.08, 0.42, d)) * smoothstep(0.05, 0.35, dir.y) * dusk * 0.9;
    }
    c = mix(c, vec3(0.93, 0.94, 0.90), smoothstep(0.99968, 0.99978, sunDot) * dusk);
  }
  c += (hash21(gl_FragCoord.xy) - 0.5) / 140.0;
  gl_FragColor = vec4(c, 1.0);
}
`;

/* ---------------- 2. TERRAIN ---------------- */
export const terrainVertex = /* glsl */ `
attribute float aInside;
varying vec3 vPos;
varying vec3 vNorm;
varying float vDist;
varying float vInside;
void main() {
  vPos = position;
  vNorm = normalize(normal);
  vInside = aInside;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

export const terrainFragment = /* glsl */ `
${COMMON_GLSL}
${PHOTO_GLSL}
${SUNLIGHT_GLSL}
varying vec3 vPos;
varying vec3 vNorm;
varying float vDist;
varying float vInside;

void main() {
  vec3 n = normalize(vNorm);
  vec3 real = fromAbove(vPos.xz);

  // Calm natural Podkarpackie summer palette + gentle autumn gold shift
  float lum = dot(real, vec3(0.299, 0.587, 0.114));
  float greenness = clamp((real.g - max(real.r, real.b) * 0.88) * 3.5, 0.0, 1.0);
  real = mix(real, vec3(lum), 0.08);
  real = mix(real, real * vec3(1.12, 1.01, 0.78), uAutumn * greenness * 0.55);

  // Multi-scale grass/soil grain up close
  float close = 1.0 - smoothstep(30.0, 220.0, vDist);
  float grain = (noise2(vPos.xz * 2.4) - 0.5) * 0.16 + (noise2(vPos.xz * 0.55) - 0.5) * 0.12;
  real *= 1.0 + grain * close * (0.35 + 0.65 * greenness);

  // Gently subdue terrain strictly outside Markowa village boundary (R5473237)
  float insideMask = smoothstep(0.15, 0.85, vInside);
  vec3 outerCol = mix(uHorizon * 0.76, vec3(0.32, 0.36, 0.31), 0.55) * uGround;
  vec3 c = mix(outerCol, real, insideMask);

  // Slope shading sculpts the Markówka valley and hills
  float slopeLit = clamp(dot(n, uSun) / max(uSun.y, 0.25), 0.45, 1.32);
  c *= mix(1.0, slopeLit, 0.52 * (1.0 - uStorm * 0.6));

  // Crisp village + near shadows with cool sky-blue shade tint
  float open = reached(vPos, n);
  c = mix(c * vec3(0.68, 0.72, 0.80), c, mix(1.0, open, uDark * (1.0 - uStorm * 0.75)));
  c *= uGround;
  // Slightly wet darkening in rain
  c *= 1.0 - uWet * 0.12;

  gl_FragColor = vec4(haze(c, vDist), 1.0);
}
`;

/* ---------------- 3. BUILDINGS (Walls + LoD2 Roofs in 2 draw calls!) ---------------- */
export const buildingVertex = /* glsl */ `
attribute vec4 aMeta; // x=palIdx, y=levels, z=withWin (0/1), w=seed
attribute vec2 aWall; // x=meters along / 8.5, y=0..1 ground->eave (roof sets y=-1.0)
varying vec3 vPos;
varying vec3 vNorm;
varying vec2 vWall;
flat varying vec4 vMeta;
varying float vDist;
void main() {
  vPos = position;
  vNorm = normalize(normal);
  vWall = aWall;
  vMeta = aMeta;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

export const buildingFragment = /* glsl */ `
${COMMON_GLSL}
${PHOTO_GLSL}
${SUNLIGHT_GLSL}
varying vec3 vPos;
varying vec3 vNorm;
varying vec2 vWall;
flat varying vec4 vMeta;
varying float vDist;

vec3 wallPalette(float idx) {
  int i = int(floor(idx + 0.5));
  if (i == 0) return vec3(0.84, 0.80, 0.73); // warm cream plaster
  if (i == 1) return vec3(0.79, 0.73, 0.63); // sand stucco
  if (i == 2) return vec3(0.86, 0.85, 0.82); // soft limestone white
  if (i == 3) return vec3(0.76, 0.65, 0.59); // muted terracotta blush
  if (i == 4) return vec3(0.72, 0.74, 0.76); // calm grey plaster
  return vec3(0.40, 0.29, 0.21);             // weathered rural timber
}

vec3 roofPalette(float idx) {
  int i = int(floor(idx + 0.5));
  if (i == 0) return vec3(0.60, 0.27, 0.18); // terracotta tile
  if (i == 1) return vec3(0.24, 0.26, 0.30); // anthracite slate
  if (i == 2) return vec3(0.36, 0.24, 0.18); // warm dark brown metal
  if (i == 3) return vec3(0.22, 0.31, 0.24); // forest green metal
  if (i == 4) return vec3(0.52, 0.55, 0.58); // galvanized silver-grey
  if (i == 5) return vec3(0.42, 0.16, 0.18); // deep burgundy metal
  return vec3(0.52, 0.44, 0.30);             // aged thatch
}

void main() {
  float palIdx = vMeta.x;
  float levels = max(1.0, vMeta.y);
  float withWin = vMeta.z;
  float seed = vMeta.w;
  bool isRoof = vWall.y < -0.5;
  bool isTimber = (!isRoof && palIdx > 4.5);

  vec3 n = normalize(vNorm);
  vec3 eye = normalize(cameraPosition - vPos);
  if (dot(n, eye) < 0.0) n = -n;

  float sunFacing = max(dot(n, uSun), 0.0) * (1.0 - uStorm * 0.75);
  float open = sunFacing > 0.001 ? reached(vPos, n) : 1.0;
  float sun = sunFacing * open;

  vec3 paint = isRoof ? roofPalette(palIdx) : wallPalette(palIdx);
  paint *= 0.92 + 0.16 * seed;
  // Calm desaturation per OpenCities STYLE.md
  paint = mix(paint, vec3(dot(paint, vec3(0.299, 0.587, 0.114))), 0.12);

  vec3 glass = vec3(0.0);
  float pane = 0.0;
  float lamp = 0.0;

  if (isRoof) {
    // Blend real 2024 summer HD aerial roof color so roofs match reality from above!
    vec3 aerial = fromAbove(vPos.xz);
    float aLum = dot(aerial, vec3(0.299, 0.587, 0.114));
    if (aLum > 0.04) {
      paint = mix(paint, aerial * 1.06, 0.48);
    }
    // Crisp procedural tile rows / standing seams fading smoothly with distance
    float close = 1.0 - smoothstep(90.0, 320.0, vDist);
    float seam = abs(fract(vWall.x * 2.8) - 0.5);
    paint *= 1.0 - close * 0.14 * (1.0 - smoothstep(0.03, 0.11, seam));
    float weather = 0.94 + 0.12 * noise2(vPos.xz * 0.24 + seed * 9.0);
    paint *= weather;
  } else {
    // Weathering, rain streaks & subtle close-up mineral grain
    float broad = noise3(vPos * 0.21) * 0.6 + noise3(vPos * 0.75) * 0.4;
    paint *= 0.94 + 0.12 * broad;
    float streak = noise3(vPos * vec3(1.0, 0.14, 1.0));
    if (abs(n.y) < 0.45) paint *= 1.0 - 0.10 * smoothstep(0.56, 0.86, streak);
    float fine = 1.0 - smoothstep(14.0, 52.0, vDist);
    paint *= 1.0 + (noise3(vPos * 10.0) - 0.5) * 0.08 * fine;

    // Stone plinth band at base
    if (!isTimber && abs(n.y) < 0.45) {
      float plinth = 1.0 - smoothstep(0.08, 0.12, vWall.y);
      paint = mix(paint, vec3(0.41, 0.40, 0.38) * (0.9 + 0.2 * broad), plinth * 0.78);
    }

    // OpenCities free AO: darker at ground contact & under roof eaves!
    paint *= mix(0.74, 1.0, smoothstep(0.0, 0.34, vWall.y));
    paint *= mix(1.0, 0.78, smoothstep(0.84, 1.0, vWall.y));

    // Analytical antialiased Polish windows (ZERO shimmer at any distance!)
    if (withWin > 0.5 && abs(n.y) < 0.45 && vWall.y > 0.11 && vWall.y < 0.94) {
      vec2 at = vec2(vWall.x * 3.0, (vWall.y - 0.13) / 0.76 * levels);
      vec2 px = fwidth(at);
      float near = 1.0 - smoothstep(0.32, 0.88, max(px.x, px.y));
      float body = smoothstep(0.02, 0.08, at.y) * (1.0 - smoothstep(levels - 0.06, levels - 0.01, at.y));
      pane = band(at.x, 0.24, 0.76, px.x) * band(at.y, 0.22, 0.80, px.y) * body;

      // Plaster surround trim & sunlit sill
      float trim = clamp(band(at.x, 0.19, 0.81, px.x) * band(at.y, 0.18, 0.84, px.y) - pane, 0.0, 1.0) * body;
      float sill = band(at.x, 0.17, 0.83, px.x) * band(at.y, 0.13, 0.22, px.y) * body;
      paint = mix(paint, vec3(0.85, 0.83, 0.78), trim * 0.52 * near);
      paint = mix(paint, vec3(0.75, 0.73, 0.69), sill * 0.76 * near);

      if (pane > 0.005) {
        vec2 cell = floor(at);
        vec2 wIn = fract(at);
        float odd = hash21(cell + seed * 17.3);
        vec3 baseG = seed < 0.35 ? vec3(0.11, 0.18, 0.24) : seed < 0.7 ? vec3(0.14, 0.20, 0.22) : vec3(0.10, 0.14, 0.19);
        vec3 reflDir = reflect(-eye, n);
        float graze = pow(1.0 - max(dot(n, eye), 0.0), 3.2);
        vec3 mirrored = skyColor(reflDir);
        glass = mix(baseG, mirrored, 0.20 + 0.48 * graze + (odd - 0.5) * 0.12 * near);
        glass += uGlare * vec3(1.0, 0.96, 0.90) * pow(max(dot(reflDir, normalize(uDisc)), 0.0), 14.0) * 0.40 * (1.0 - uStorm);

        // Curtains / blinds in ~30% of windows
        if (hash31(vec3(cell, seed * 11.0)) > 0.70) {
          glass = mix(glass, vec3(0.76, 0.74, 0.69), near * 0.45 * smoothstep(0.45, 0.52, wIn.y));
        }

        // Recessed reveal shadow (instant 3D window depth!)
        glass *= 1.0 - near * 0.45 * max(smoothstep(0.68, 0.80, wIn.y), 1.0 - smoothstep(0.24, 0.34, wIn.x));

        // Muntins (szprosy)
        float muntin = max(band(at.x, 0.48, 0.52, px.x), band(at.y, 0.48, 0.53, px.y)) * near;
        glass = mix(glass, vec3(0.87, 0.85, 0.81), muntin * 0.85);

        // Warm lit windows at dusk & night
        if (uNight > 0.01) {
          float busy = 0.24 + 0.36 * seed;
          float roomOn = step(1.0 - busy, hash31(vec3(cell.yx, seed * 13.7 + 1.9)));
          float ceilingGrad = 0.72 + 0.40 * smoothstep(0.22, 0.80, wIn.y);
          lamp = roomOn * ceilingGrad * (1.0 - muntin * 0.82) * (0.65 + 0.35 * odd);
        }
      }
    }
  }

  vec3 ambient = uShade * mix(vec3(0.48, 0.53, 0.62), vec3(0.64, 0.69, 0.76), 0.5 + 0.5 * n.y);
  vec3 light = ambient + uBeam * sun * 0.68;
  vec3 lit = mix(paint * light, glass * (0.68 * uShade + 0.38 * light), pane);
  // Subtle night glow from street lamps washing lowest wall band
  if (!isRoof && uNight > 0.01) {
    lit += paint * vec3(0.50, 0.33, 0.16) * uNight * (1.0 - smoothstep(0.0, 0.55, vWall.y)) * 0.42;
  }
  vec3 lamps = mix(vec3(1.0, 0.73, 0.39), vec3(1.0, 0.88, 0.64), hash21(vec2(seed, 5.1))) * lamp * pane * uNight * 1.15;
  // Soft highlight compression so sunlit white walls retain relief
  lit = mix(lit, 0.78 + 0.26 * (1.0 - exp(-(lit - 0.78) / 0.26)), step(vec3(0.78), lit));
  gl_FragColor = vec4(haze(lit, vDist) + lamps * (1.0 - smoothstep(uFar * 0.4, uFar * 1.35, vDist)), 1.0);
}
`;

/* ---------------- 4. LIDAR TREES + SLOPE SHADOWS (OpenCities!) ---------------- */
const TREE_STAND_GLSL = /* glsl */ `
attribute vec4 aTree;   // x, z, height, radius
attribute vec4 aGround; // x=y, y=dY/dX, z=dY/dZ, w=species_and_seed
vec3 standTree(vec3 p, out mat2 turn, out float species, out float seed) {
  float raw = aGround.w;
  species = floor(mod(raw, 4.0) + 0.5);
  seed = fract(floor(raw / 4.0) * 0.000125);
  float a = seed * 6.283185;
  turn = mat2(cos(a), sin(a), -sin(a), cos(a));
  vec3 q = p;
  q.xz = turn * q.xz * aTree.w;
  q.y *= aTree.z;
  return q + vec3(aTree.x, aGround.x - 0.18, aTree.y);
}
`;

export const treeVertex = /* glsl */ `
${TREE_STAND_GLSL}
uniform float uTime;
attribute float aLeaf;
varying vec3 vPos;
varying vec3 vNorm;
varying float vDist;
varying float vLeaf;
varying float vUp;
varying float vSpecies;
varying float vSeed;
void main() {
  mat2 turn;
  float sp, sd;
  vec3 wp = standTree(position, turn, sp, sd);
  // Subtle organic wind sway on upper crown
  float sway = sin(uTime * 1.3 + aTree.x * 0.11 + aTree.y * 0.09) * max(0.0, position.y - 0.25) * 0.18;
  wp.x += sway;
  vPos = wp;
  vNorm = normalize(vec3(turn * normal.xz, normal.y).xzy);
  vLeaf = aLeaf;
  vUp = position.y;
  vSpecies = sp;
  vSeed = sd;
  vec4 mv = modelViewMatrix * vec4(wp, 1.0);
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

export const treeFragment = /* glsl */ `
${COMMON_GLSL}
${SUNLIGHT_GLSL}
varying vec3 vPos;
varying vec3 vNorm;
varying float vDist;
varying float vLeaf;
varying float vUp;
varying float vSpecies;
varying float vSeed;

void main() {
  vec3 n = normalize(vNorm);
  vec3 eye = normalize(cameraPosition - vPos);
  float close = 1.0 - smoothstep(260.0, 950.0, vDist);
  float clump = noise3(vPos * 1.15);

  // OpenCities signature: ragged silhouette edge so canopies NEVER look like smooth balls!
  if (vLeaf > 0.5 && close > 0.01) {
    if (noise3(vPos * 2.25 + 7.0) > 0.44 + 1.45 * abs(dot(n, eye)) + (1.0 - close)) discard;
  }

  vec3 col;
  if (vLeaf < 0.5) {
    col = vSpecies > 1.5 ? vec3(0.32, 0.25, 0.19) : vec3(0.28, 0.23, 0.18);
  } else if (vSpecies < 0.5) {
    // Conifer: calm deep Podkarpackie spruce/pine green
    col = mix(vec3(0.14, 0.22, 0.13), vec3(0.22, 0.29, 0.17), vSeed);
  } else if (vSpecies > 1.5) {
    // Orchard: soft apple-tree green with occasional muted blossom tint
    col = mix(vec3(0.24, 0.34, 0.16), vec3(0.32, 0.38, 0.19), vSeed);
    col = mix(col, vec3(0.56, 0.36, 0.15), uAutumn * 0.72);
  } else {
    // Broadleaf: natural olive-forest palette
    col = mix(vec3(0.20, 0.28, 0.14), vec3(0.32, 0.36, 0.19), vSeed);
    vec3 autCol = mix(vec3(0.58, 0.33, 0.12), vec3(0.68, 0.50, 0.16), vSeed);
    col = mix(col, autCol, uAutumn * 0.85);
  }
  col *= 1.0 + close * (clump - 0.5) * 0.58;

  float open = reached(vPos, n);
  float sun = max(dot(n, uSun) * 0.72 + 0.28, 0.0) * (1.0 - uStorm * 0.75) * open;
  vec3 c = col * (uShade * mix(vec3(0.48, 0.52, 0.60), vec3(0.64, 0.69, 0.76), 0.5 + 0.5 * n.y) + uBeam * sun * 0.72);
  // Dark interior/underside -> sunlit top gradient
  c *= mix(0.60, 1.08, smoothstep(0.22, 0.88, vUp));
  // Subtle warm backlit translucency
  float backlit = pow(max(dot(eye, -normalize(uSun)), 0.0), 4.0) * 0.18 * (1.0 - uStorm) * vLeaf;
  c += uGlare * col * backlit;
  gl_FragColor = vec4(haze(c, vDist), 1.0);
}
`;

export const treeShadowVertex = /* glsl */ `
${TREE_STAND_GLSL}
uniform vec3 uSun;
varying float vDist;
void main() {
  mat2 turn;
  float sp, sd;
  vec3 p = standTree(position, turn, sp, sd);
  // Project canopy silhouette onto the sloped ground plane beneath each tree
  vec2 ray = uSun.xz / max(uSun.y, 0.28);
  vec2 off = p.xz - aTree.xy;
  p.xz -= ray * (p.y - aGround.x - dot(aGround.yz, off)) / max(0.35, 1.0 - dot(aGround.yz, ray));
  p.y = aGround.x + dot(aGround.yz, p.xz - aTree.xy) + 0.16;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

export const shadowFragment = /* glsl */ `
uniform float uStorm;
uniform float uFar;
uniform float uDark;
uniform vec3 uGround;
varying float vDist;
void main() {
  float fade = 1.0 - smoothstep(uFar * 0.22, uFar * 0.55, vDist);
  float alpha = uDark * 0.62 * (1.0 - uStorm * 0.8) * fade;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(vec3(0.11, 0.15, 0.24) * uGround, alpha);
}
`;

/* ---------------- 5. CLOSE-UP STREETS (fades seamlessly into HD ortho >180m!) ---------------- */
export const streetVertex = /* glsl */ `
attribute vec4 aRoad; // x=across m, y=halfW m, z=along m, w=kind (0=main, 1=local, 2=sidewalk)
varying vec4 vRoad;
varying vec3 vPos;
varying float vDist;
void main() {
  vRoad = aRoad;
  vPos = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

export const streetFragment = /* glsl */ `
${COMMON_GLSL}
${SUNLIGHT_GLSL}
varying vec4 vRoad;
varying vec3 vPos;
varying float vDist;

float within(float x, float a, float b) {
  float w = max(fwidth(x), 0.002);
  return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x));
}

void main() {
  float across = vRoad.x, halfW = vRoad.y, along = vRoad.z, kind = vRoad.w;
  float off = abs(across);
  float close = 1.0 - smoothstep(28.0, 110.0, vDist);
  float grain = (noise2(vPos.xz * 8.5) - 0.5) * close + (noise2(vPos.xz * 0.42) - 0.5) * 0.8;
  vec3 c;
  float alpha = 1.0 - smoothstep(185.0, 290.0, vDist);

  if (kind > 1.5) {
    // Concrete sidewalk slabs + light curb strip
    c = vec3(0.58, 0.56, 0.53) * (1.0 + 0.09 * grain);
    vec2 slab = vec2(across, along) / 1.6;
    c *= 1.0 + 0.06 * (hash21(floor(slab)) - 0.5) * close;
    c *= 1.0 - 0.16 * close * max(within(fract(slab.x), 0.0, 0.03), within(fract(slab.y), 0.0, 0.03));
    c = mix(c, vec3(0.68, 0.67, 0.64), within(off, halfW - 0.22, halfW));
  } else {
    bool isMain = kind < 0.5;
    c = (isMain ? vec3(0.24, 0.245, 0.258) : vec3(0.32, 0.325, 0.335)) * (1.0 + 0.18 * grain);
    // Gutter darkening along road edges
    c *= 1.0 - (isMain ? 0.26 : 0.16) * smoothstep(halfW - 0.55, halfW, off);
    // Dashed centerline & edge lines on DW 881
    if (isMain) {
      float worn = 0.72 + 0.28 * noise2(vPos.xz * 3.0);
      float dash = within(off, -0.08, 0.08) * within(fract(along / 9.5), 0.0, 0.36);
      float edgeL = within(off, halfW - 0.34, halfW - 0.20);
      c = mix(c, vec3(0.82, 0.81, 0.78), max(dash, edgeL * 0.72) * worn * 0.86);
    } else {
      // Soft outer shoulder blend on secondary roads
      alpha *= 1.0 - smoothstep(halfW * 0.72, halfW, off);
    }
    // Wet rain puddles
    if (uWet > 0.05) {
      float puddle = smoothstep(0.45, 0.72, noise2(vPos.xz * 0.24));
      c = mix(c, skyColor(vec3(0.0, 0.25, 1.0)) * 0.55, puddle * uWet * 0.45);
    }
  }

  float open = reached(vPos, vec3(0.0, 1.0, 0.0));
  c *= uGround * mix(vec3(0.66, 0.70, 0.78), vec3(1.0), mix(1.0, open, uDark * (1.0 - uStorm * 0.75)));
  // Warm pools of streetlamp light on DW 881 at night
  if (kind < 0.5 && uNight > 0.01) {
    c += c * uNight * vec3(0.95, 0.62, 0.28) * (0.55 + 0.45 * cos(along * 0.22));
  }
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(haze(c, vDist), alpha);
}
`;

/* ---------------- 6. WATER ---------------- */
export const waterVertex = /* glsl */ `
varying vec3 vPos;
varying float vDist;
void main() {
  vPos = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

export const waterFragment = /* glsl */ `
${COMMON_GLSL}
varying vec3 vPos;
varying float vDist;
void main() {
  vec3 eye = normalize(cameraPosition - vPos);
  float low = 1.0 - clamp(eye.y, 0.0, 1.0);
  float w = sin(vPos.x * 0.14 + uTime * 0.85) * sin(vPos.z * 0.20 - uTime * 1.1) + 0.5 * sin(vPos.x * 0.06 - vPos.z * 0.09 + uTime * 0.5);
  vec3 c = vec3(0.20, 0.35, 0.45) * uGround;
  c += vec3(0.20, 0.24, 0.26) * smoothstep(0.65, 1.35, w) * 0.35 * (1.0 - smoothstep(200.0, 900.0, vDist));
  c = mix(c, uHorizon * 0.96, clamp(0.14 + pow(low, 3.0) * 0.65, 0.0, 0.72));
  float glint = pow(max(dot(reflect(-eye, vec3(0.0, 1.0, 0.0)), normalize(uDisc)), 0.0), 42.0);
  c += uGlare * glint * 0.5 * (1.0 - uStorm * 0.85);
  gl_FragColor = vec4(haze(c, vDist), 0.92);
}
`;

/* ---------------- 7. CLOSE-UP LANDMARKS (`near-shaders.ts` OpenCities!) ---------------- */
// kind: 0=plaster, 1=brick, 2=corten, 3=timber/thatch, 4=stone/plaza, 5=glass, 6=metal/copper/gold, 7=emissive/lamp
export const nearVertex = /* glsl */ `
varying vec3 vPos;
varying vec3 vNorm;
varying vec2 vUv;
varying float vDist;
void main() {
  vUv = uv;
  vec4 localPos = vec4(position, 1.0);
  vec3 localNorm = normal;
  #ifdef USE_INSTANCING
    localPos = instanceMatrix * localPos;
    localNorm = mat3(instanceMatrix) * localNorm;
  #endif
  vec4 wp = modelMatrix * localPos;
  vPos = wp.xyz;
  vNorm = normalize(mat3(modelMatrix) * localNorm);
  vec4 mv = viewMatrix * wp;
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

export const nearFragment = /* glsl */ `
${COMMON_GLSL}
${SUNLIGHT_GLSL}
uniform vec3 uColor;
uniform float uKind;
uniform float uOpacity;
uniform float uHasMap;
uniform sampler2D uMap;
uniform float uEmitNight;
varying vec3 vPos;
varying vec3 vNorm;
varying vec2 vUv;
varying float vDist;

void main() {
  vec3 n = normalize(vNorm);
  vec3 eye = normalize(cameraPosition - vPos);
  if (dot(n, eye) < 0.0) n = -n;
  float px = max(length(dFdx(vPos)), length(dFdy(vPos)));
  float fine = 1.0 - smoothstep(0.03, 0.16, px);
  vec3 paint = uHasMap > 0.5 ? texture2D(uMap, vUv).rgb * uColor : uColor;
  int k = int(floor(uKind + 0.5));
  bool wall = abs(n.y) < 0.55;
  vec2 along = normalize(vec2(-n.z, n.x) + 1e-5);
  vec2 at = vec2(dot(vPos.xz, along), vPos.y);
  float lamp = 0.0;
  float shine = 0.0;
  float metal = 0.0;

  if (k == 0) {
    // Mineral plaster
    float broad = noise3(vPos * 0.22) * 0.6 + noise3(vPos * 0.85) * 0.4;
    paint *= 0.94 + 0.13 * broad;
    if (wall) paint *= 1.0 - 0.10 * smoothstep(0.55, 0.85, noise3(vPos * vec3(1.1, 0.12, 1.1)));
    paint *= 1.0 + (noise3(vPos * 10.0) - 0.5) * 0.08 * fine;
  } else if (k == 1) {
    // Brick with crisp running-bond mortar joints
    vec2 block = vec2(0.24, 0.075);
    float row = floor(at.y / block.y);
    float sharp = 1.0 - smoothstep(block.y * 0.18, block.y * 0.65, px);
    if (wall && sharp > 0.01) {
      vec2 q = vec2(at.x / block.x + mod(row, 2.0) * 0.5, at.y / block.y);
      vec2 f = fract(q);
      vec2 gap = min(f, 1.0 - f) * block;
      float joint = 1.0 - smoothstep(0.0, max(0.008, px * 1.1), min(gap.x, gap.y));
      paint *= 1.0 + (hash31(vec3(floor(q.x), row, 5.0)) - 0.5) * 0.30 * sharp;
      paint *= 1.0 - joint * 0.28 * sharp;
    }
    paint *= 0.92 + 0.16 * noise3(vPos * 0.26);
  } else if (k == 2) {
    // Sleek standing-seam oxidized Corten steel (Ulma Museum!)
    float pat = noise3(vPos * 0.22) * 0.6 + noise3(vPos * 0.85) * 0.4;
    float streak = noise3(vPos * vec3(1.4, 0.12, 1.4));
    vec3 rust = mix(vec3(0.22, 0.095, 0.05), vec3(0.47, 0.20, 0.095), pat);
    float seamX = (abs(n.x) > abs(n.z) ? vPos.z : vPos.x) / 0.95;
    float sPx = max(fwidth(seamX), 0.002);
    float seam = 1.0 - smoothstep(0.025, 0.025 + sPx * 1.4, min(fract(seamX), 1.0 - fract(seamX)));
    paint = rust * (1.0 - seam * 0.22 * (1.0 - smoothstep(25.0, 120.0, vDist)));
    if (wall) paint *= 1.0 - 0.16 * smoothstep(0.50, 0.85, streak);
    paint *= 1.0 + (noise3(vPos * 8.0) - 0.5) * 0.09 * fine;
    shine = 0.22;
  } else if (k == 3) {
    // Aged rural timber logs / straw thatch
    float grain = noise3(vPos * vec3(0.5, 4.2, 0.5));
    paint *= 0.88 + 0.20 * noise3(vPos * 0.25);
    paint *= 0.90 + 0.20 * grain * fine;
  } else if (k == 4) {
    // Granite / concrete plaza slabs with crisp joints
    float close = 1.0 - smoothstep(24.0, 120.0, vDist);
    vec2 su = vPos.xz / 1.8;
    vec2 sf = fract(su);
    vec2 sPx = max(fwidth(su), vec2(0.002));
    float joint = max(
      1.0 - smoothstep(0.014, 0.014 + sPx.x * 1.4, min(sf.x, 1.0 - sf.x)),
      1.0 - smoothstep(0.014, 0.014 + sPx.y * 1.4, min(sf.y, 1.0 - sf.y))
    ) * close;
    paint *= 0.94 + 0.12 * noise3(vPos * 0.16) + (hash21(floor(su)) - 0.5) * 0.08 * close;
    paint *= 1.0 - joint * 0.24;
  } else if (k == 5) {
    // Deep architectural glass with leaded mullions & sky Fresnel
    vec3 refl = reflect(-eye, n);
    float fres = pow(1.0 - max(dot(n, eye), 0.0), 3.4);
    vec3 skyR = mix(uHorizon * 0.62, skyColor(refl), smoothstep(-0.08, 0.35, refl.y));
    paint = mix(vec3(0.055, 0.095, 0.14), skyR, 0.14 + 0.48 * fres);
    float gNear = 1.0 - smoothstep(18.0, 80.0, vDist);
    float gX = at.x * 1.4, gY = at.y * 0.95;
    vec2 gPx = max(fwidth(vec2(gX, gY)), vec2(0.002));
    float mul = max(band(gX, 0.46, 0.54, gPx.x), band(gY, 0.46, 0.52, gPx.y)) * gNear;
    paint = mix(paint, vec3(0.16, 0.15, 0.14), mul * 0.72);
    shine = 0.55;
    lamp = uEmitNight * (1.0 - mul * 0.8);
  } else if (k == 6) {
    // Patina copper / gold / iron
    shine = 0.52;
    metal = 0.82;
    paint *= 0.92 + 0.16 * noise3(vPos * 1.2);
  } else {
    // Emissive lamps / memorial tiles / candles
    lamp = 1.0;
  }

  float open = reached(vPos, n);
  float sun = max(dot(n, uSun), 0.0) * (1.0 - uStorm * 0.75) * open;
  vec3 ambient = uShade * mix(vec3(0.54, 0.58, 0.66), vec3(0.74, 0.78, 0.84), 0.5 + 0.5 * n.y);
  vec3 lit = paint * (ambient + uBeam * sun * 0.78);

  if (shine > 0.0) {
    vec3 r = reflect(-eye, n);
    vec3 seen = r.y > 0.0 ? skyColor(r) : mix(uHorizon, uGround * 0.35, smoothstep(0.0, 0.25, -r.y));
    float graze = pow(1.0 - max(dot(n, eye), 0.0), 3.6);
    lit = mix(lit, seen * mix(vec3(0.9), paint * 1.35, metal), clamp(shine * 0.45 + graze * 0.4, 0.0, 0.85));
    lit += uGlare * mix(vec3(1.0), paint, metal) * pow(max(dot(r, normalize(uDisc)), 0.0), 32.0) * step(0.001, sun) * shine * (1.0 - uStorm);
  }

  if (k == 7) {
    lit = mix(paint * 1.05, mix(paint, vec3(1.0, 0.84, 0.52), 0.45) * 1.35, max(0.35, uNight));
  } else if (lamp > 0.01 && uNight > 0.01) {
    lit += vec3(1.0, 0.72, 0.34) * lamp * uNight * 1.1;
  }
  lit = mix(lit, 0.78 + 0.26 * (1.0 - exp(-(lit - 0.78) / 0.26)), step(vec3(0.78), lit));
  gl_FragColor = vec4(haze(lit, vDist), uOpacity);
}
`;

function setSrgbColor(hex: string | number): THREE.Color {
  const num = typeof hex === 'string' ? parseInt(hex.replace('#', ''), 16) : hex;
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return new THREE.Color().setRGB(r, g, b);
}

export function createNearMaterial(
  kind: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7,
  colorHex: string | number,
  uniforms: EngineUniforms,
  opts: {
    opacity?: number;
    doubleSide?: boolean;
    map?: THREE.Texture | null;
    emitNight?: number;
  } = {}
): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader: nearVertex,
    fragmentShader: nearFragment,
    transparent: opts.opacity !== undefined && opts.opacity < 0.99,
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: {
      ...uniforms,
      uColor: { value: setSrgbColor(colorHex) },
      uKind: { value: kind },
      uOpacity: { value: opts.opacity ?? 1.0 },
      uHasMap: { value: opts.map ? 1.0 : 0.0 },
      uMap: { value: opts.map ?? null },
      uEmitNight: { value: opts.emitNight ?? 0.0 },
    },
  });
  return mat;
}
