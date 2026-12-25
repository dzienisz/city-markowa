import * as THREE from 'three';

export interface SharedAtmosphereUniforms {
  uSunDir: { value: THREE.Vector3 };
  uSkyTop: { value: THREE.Color };
  uSkyMid: { value: THREE.Color };
  uHorizon: { value: THREE.Color };
  uSunColor: { value: THREE.Color };
  uNight: { value: number };
  uStorm: { value: number };
  uWetness: { value: number };
  uTime: { value: number };
  uSunMap: { value: THREE.Texture | null };
  uSunView: { value: THREE.Matrix4 };
  uSunMapReady: { value: number };
  uSunMapDark: { value: number };
  uCsmMaxFar: { value: number };
  uOrthoBase: { value: THREE.Texture | null };
  uOrthoBounds: { value: THREE.Vector4 };
  uHdOrtho: { value: THREE.Texture | null };
  uHdBounds: { value: THREE.Vector4 };
  uHdReady: { value: number };
}

export function createSharedAtmosphereUniforms(
  csmMaxFar: number
): SharedAtmosphereUniforms {
  return {
    uSunDir: { value: new THREE.Vector3(-0.62, 0.56, 0.50).normalize() },
    uSkyTop: { value: new THREE.Color('#4a80b4') },
    uSkyMid: { value: new THREE.Color('#9dbfd6') },
    uHorizon: { value: new THREE.Color('#ecdcc6') },
    uSunColor: { value: new THREE.Color('#ffe8c2') },
    uNight: { value: 0.0 },
    uStorm: { value: 0.0 },
    uWetness: { value: 0.0 },
    uTime: { value: 0.0 },
    uSunMap: { value: null },
    uSunView: { value: new THREE.Matrix4() },
    uSunMapReady: { value: 0.0 },
    uSunMapDark: { value: 0.36 },
    uCsmMaxFar: { value: csmMaxFar },
    uOrthoBase: { value: null },
    uOrthoBounds: { value: new THREE.Vector4(-2500, -1800, 5000, 3600) },
    uHdOrtho: { value: null },
    uHdBounds: { value: new THREE.Vector4(0, 0, 1, 1) },
    uHdReady: { value: 0.0 },
  };
}

export const ATMO_NOISE_GLSL = /* glsl */ `
float atmoHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float atmoHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float atmoNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(atmoHash21(i), atmoHash21(i + vec2(1.0, 0.0)), f.x),
    mix(atmoHash21(i + vec2(0.0, 1.0)), atmoHash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float atmoNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = atmoHash31(i);
  float n100 = atmoHash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = atmoHash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = atmoHash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = atmoHash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = atmoHash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = atmoHash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = atmoHash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);
  return mix(nxy0, nxy1, f.z);
}
float atmoFbm2(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * atmoNoise2(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}
float atmoUpTo(float x, float a, float b) {
  return floor(x) * (b - a) + clamp(fract(x) - a, 0.0, b - a);
}
float atmoBand(float x, float a, float b, float w) {
  w = max(w, 0.001);
  return (atmoUpTo(x + w * 0.5, a, b) - atmoUpTo(x - w * 0.5, a, b)) / w;
}
`;

export const ATMO_ORTHO_GLSL = /* glsl */ `
uniform sampler2D uOrthoBase;
uniform vec4 uOrthoBounds;
uniform sampler2D uHdOrtho;
uniform vec4 uHdBounds;
uniform float uHdReady;

vec3 sampleAerialOrtho(vec2 worldXZ) {
  vec2 baseUv = (worldXZ - uOrthoBounds.xy) / max(uOrthoBounds.zw, vec2(1.0));
  vec2 baseUvClamped = clamp(baseUv, vec2(0.001), vec2(0.999));
  vec3 col = texture2D(uOrthoBase, vec2(baseUvClamped.x, 1.0 - baseUvClamped.y)).rgb;
  if (uHdReady > 0.5) {
    vec2 hdUv = (worldXZ - uHdBounds.xy) / max(uHdBounds.zw, vec2(1.0));
    float edgeDist = min(min(hdUv.x, 1.0 - hdUv.x), min(hdUv.y, 1.0 - hdUv.y));
    float hdMask = smoothstep(0.0, 0.08, edgeDist) * step(0.0, edgeDist);
    if (hdMask > 0.001) {
      vec3 hdCol = texture2D(uHdOrtho, vec2(hdUv.x, 1.0 - hdUv.y)).rgb;
      col = mix(col, hdCol, hdMask);
    }
  }
  return col;
}
`;

export const ATMO_SUNMAP_GLSL = /* glsl */ `
uniform sampler2D uSunMap;
uniform mat4 uSunView;
uniform float uSunMapReady;
uniform float uSunMapDark;
uniform float uCsmMaxFar;
uniform float uStorm;

float sampleVillageShadowFactor(vec3 worldPos, vec3 worldNorm) {
  if (uSunMapReady < 0.5) return 1.0;
  float camDist = length(worldPos - cameraPosition);
  float farWeight = smoothstep(uCsmMaxFar * 0.58, uCsmMaxFar * 0.94, camDist);
  if (farWeight <= 0.002) return 1.0;

  vec3 nSafe = length(worldNorm) > 0.001 ? normalize(worldNorm) : vec3(0.0, 1.0, 0.0);
  vec3 proj = (uSunView * vec4(worldPos + nSafe * 1.4, 1.0)).xyz * 0.5 + 0.5;
  if (proj.x < 0.004 || proj.x > 0.996 || proj.y < 0.004 || proj.y > 0.996 || proj.z > 0.999) {
    return 1.0;
  }

  vec2 texSize = vec2(textureSize(uSunMap, 0));
  vec2 texel = (1.0 / max(texSize, vec2(1.0))) * 0.75;
  float bias = 0.00055;
  float open = 0.0;
  open += step(proj.z - bias, texture2D(uSunMap, proj.xy + vec2(-texel.x, -texel.y)).r);
  open += step(proj.z - bias, texture2D(uSunMap, proj.xy + vec2( texel.x, -texel.y)).r);
  open += step(proj.z - bias, texture2D(uSunMap, proj.xy + vec2(-texel.x,  texel.y)).r);
  open += step(proj.z - bias, texture2D(uSunMap, proj.xy + vec2( texel.x,  texel.y)).r);
  open *= 0.25;
  float shadowAmt = uSunMapDark * (1.0 - uStorm * 0.78);
  return mix(1.0, mix(1.0 - shadowAmt, 1.0, open), farWeight);
}
`;

export function bindSharedUniforms(
  shaderUniforms: Record<string, THREE.IUniform>,
  atmo: SharedAtmosphereUniforms,
  options: { ortho?: boolean; sunMap?: boolean } = {}
): void {
  shaderUniforms.uSunDir = atmo.uSunDir;
  shaderUniforms.uSkyTop = atmo.uSkyTop;
  shaderUniforms.uSkyMid = atmo.uSkyMid;
  shaderUniforms.uHorizon = atmo.uHorizon;
  shaderUniforms.uSunColor = atmo.uSunColor;
  shaderUniforms.uNight = atmo.uNight;
  shaderUniforms.uStorm = atmo.uStorm;
  shaderUniforms.uWetness = atmo.uWetness;
  shaderUniforms.uTime = atmo.uTime;
  if (options.sunMap) {
    shaderUniforms.uSunMap = atmo.uSunMap;
    shaderUniforms.uSunView = atmo.uSunView;
    shaderUniforms.uSunMapReady = atmo.uSunMapReady;
    shaderUniforms.uSunMapDark = atmo.uSunMapDark;
    shaderUniforms.uCsmMaxFar = atmo.uCsmMaxFar;
  }
  if (options.ortho) {
    shaderUniforms.uOrthoBase = atmo.uOrthoBase;
    shaderUniforms.uOrthoBounds = atmo.uOrthoBounds;
    shaderUniforms.uHdOrtho = atmo.uHdOrtho;
    shaderUniforms.uHdBounds = atmo.uHdBounds;
    shaderUniforms.uHdReady = atmo.uHdReady;
  }
}

export type LandmarkMaterialKind =
  | 'corten'
  | 'brick'
  | 'timber'
  | 'plaster'
  | 'glass'
  | 'plaza';

const _defaultCompile = THREE.Material.prototype.onBeforeCompile;
const _defaultCacheKey = THREE.Material.prototype.customProgramCacheKey;

export function enhanceLandmarkMaterial(
  mat: THREE.MeshStandardMaterial,
  kind: LandmarkMaterialKind,
  atmo: SharedAtmosphereUniforms,
  _cacheTag: string
): void {
  const prev = mat.onBeforeCompile;
  const hasPrev = Boolean(prev && prev !== _defaultCompile);
  const prevKeyFn =
    mat.customProgramCacheKey && mat.customProgramCacheKey !== _defaultCacheKey
      ? mat.customProgramCacheKey.bind(mat)
      : null;

  mat.customProgramCacheKey = () =>
    `oc-lm-${kind}-${prevKeyFn ? prevKeyFn() : '0'}`;

  mat.onBeforeCompile = function (shader, renderer) {
    if (hasPrev) prev.call(this, shader, renderer);
    bindSharedUniforms(shader.uniforms, atmo, { sunMap: true, ortho: false });

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vAtmoWorldPos;
varying vec3 vAtmoWorldNorm;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 atmoWp4 = vec4(transformed, 1.0);
vec3 atmoWn3 = objectNormal;
#ifdef USE_INSTANCING
  atmoWp4 = instanceMatrix * atmoWp4;
  atmoWn3 = mat3(instanceMatrix) * atmoWn3;
#endif
vAtmoWorldPos = (modelMatrix * atmoWp4).xyz;
vAtmoWorldNorm = normalize(mat3(modelMatrix) * atmoWn3);`
      );

    let kindSnippet = '';
    if (kind === 'corten') {
      kindSnippet = /* glsl */ `
        float camD = length(vAtmoWorldPos - cameraPosition);
        float fineFade = 1.0 - smoothstep(14.0, 62.0, camD);
        float patina = atmoNoise3(vAtmoWorldPos * 0.22) * 0.60 + atmoNoise3(vAtmoWorldPos * 0.85) * 0.40;
        float streak = atmoNoise3(vAtmoWorldPos * vec3(1.4, 0.12, 1.4));
        vec3 rustWarm = vec3(0.45, 0.19, 0.09);
        vec3 rustMid  = vec3(0.32, 0.13, 0.065);
        vec3 rustDark = vec3(0.20, 0.085, 0.045);
        vec3 cortenCol = mix(rustDark, rustWarm, patina);
        cortenCol = mix(cortenCol, rustMid, 0.28);
        // Subtle architectural standing-seam Corten steel panels (0.95m spacing, smooth no blocky tiles!)
        float seamCoord = (abs(nAtmo.x) > abs(nAtmo.z) ? vAtmoWorldPos.z : vAtmoWorldPos.x) / 0.95;
        float seamPx = max(fwidth(seamCoord), 0.002);
        float seamLine = 1.0 - smoothstep(0.025, 0.025 + seamPx * 1.4, min(fract(seamCoord), 1.0 - fract(seamCoord)));
        cortenCol *= 1.0 - seamLine * 0.22 * (1.0 - smoothstep(25.0, 120.0, camD));
        // Override harsh square grid in base texture while retaining subtle surface grain
        diffuseColor.rgb = mix(cortenCol, diffuseColor.rgb * cortenCol * 2.1, 0.16);
        if (abs(nAtmo.y) < 0.6) {
          diffuseColor.rgb *= 1.0 - 0.16 * smoothstep(0.52, 0.86, streak);
        }
        diffuseColor.rgb *= 1.0 + (atmoNoise3(vAtmoWorldPos * 7.5) - 0.5) * 0.10 * fineFade;
        vec3 viewD = normalize(cameraPosition - vAtmoWorldPos);
        float fres = pow(1.0 - max(dot(nAtmo, viewD), 0.0), 4.0);
        vec3 envRefl = mix(uHorizon * 0.85, uSkyMid, clamp(nAtmo.y * 0.5 + 0.5, 0.0, 1.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, envRefl * diffuseColor.rgb * 1.25, fres * 0.20);
      `;
    } else if (kind === 'brick') {
      kindSnippet = /* glsl */ `
        float camD = length(vAtmoWorldPos - cameraPosition);
        float fineFade = 1.0 - smoothstep(16.0, 70.0, camD);
        float broad = atmoNoise3(vAtmoWorldPos * 0.19) * 0.6 + atmoNoise3(vAtmoWorldPos * 0.72) * 0.4;
        float streak = atmoNoise3(vAtmoWorldPos * vec3(1.1, 0.14, 1.1));
        diffuseColor.rgb *= 0.88 + 0.22 * broad;
        if (abs(nAtmo.y) < 0.55) {
          diffuseColor.rgb *= 1.0 - 0.14 * smoothstep(0.54, 0.84, streak);
        }
        diffuseColor.rgb *= 1.0 + (atmoNoise3(vAtmoWorldPos * 9.0) - 0.5) * 0.12 * fineFade;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))), 0.10);
      `;
    } else if (kind === 'timber') {
      kindSnippet = /* glsl */ `
        float camD = length(vAtmoWorldPos - cameraPosition);
        float fineFade = 1.0 - smoothstep(14.0, 58.0, camD);
        float grain = atmoNoise3(vAtmoWorldPos * vec3(0.45, 3.2, 0.45));
        float weather = atmoNoise3(vAtmoWorldPos * 0.22);
        diffuseColor.rgb *= 0.88 + 0.18 * weather;
        diffuseColor.rgb *= 0.92 + 0.16 * grain * fineFade;
        if (abs(nAtmo.y) < 0.55) {
          diffuseColor.rgb *= mix(0.84, 1.0, smoothstep(-0.3, 0.45, nAtmo.y + 0.35));
        }
      `;
    } else if (kind === 'plaster') {
      kindSnippet = /* glsl */ `
        float camD = length(vAtmoWorldPos - cameraPosition);
        float fineFade = 1.0 - smoothstep(16.0, 68.0, camD);
        float broad = atmoNoise3(vAtmoWorldPos * 0.18) * 0.6 + atmoNoise3(vAtmoWorldPos * 0.78) * 0.4;
        float streak = atmoNoise3(vAtmoWorldPos * vec3(1.0, 0.12, 1.0));
        diffuseColor.rgb *= 0.94 + 0.12 * broad;
        if (abs(nAtmo.y) < 0.55) {
          diffuseColor.rgb *= 1.0 - 0.10 * smoothstep(0.56, 0.86, streak);
        }
        diffuseColor.rgb *= 1.0 + (atmoNoise3(vAtmoWorldPos * 10.5) - 0.5) * 0.08 * fineFade;
        // Soft highlight roll-off so sunlit cream/ochre walls keep relief instead of blowing out
        vec3 rolled = 0.70 + 0.30 * (1.0 - exp(-(max(diffuseColor.rgb, vec3(0.0)) - 0.70) / 0.30));
        diffuseColor.rgb = mix(diffuseColor.rgb, rolled, step(vec3(0.70), diffuseColor.rgb));
      `;
    } else if (kind === 'glass') {
      kindSnippet = /* glsl */ `
        vec3 viewD = normalize(cameraPosition - vAtmoWorldPos);
        float ndotv = max(dot(nAtmo, viewD), 0.0);
        float fres = pow(1.0 - ndotv, 3.5);
        vec3 reflDir = reflect(-viewD, nAtmo);
        vec3 skyRefl = mix(uHorizon * 0.62, uSkyMid * 0.88, smoothstep(-0.08, 0.36, reflDir.y));
        skyRefl = mix(skyRefl, uSkyTop * 0.92, smoothstep(0.28, 0.82, reflDir.y) * (1.0 - uStorm));
        skyRefl = mix(skyRefl, uHorizon * 0.72, uStorm * 0.55);
        float sunGlint = pow(max(dot(reflDir, normalize(uSunDir)), 0.0), 28.0) * 0.45 * (1.0 - uStorm);
        vec3 baseTint = vec3(0.055, 0.09, 0.135);
        vec3 glassOut = mix(baseTint, skyRefl, 0.14 + 0.44 * fres) + uSunColor * sunGlint;
        // Subtle vertical leaded mullions / stained-glass grid for close-up architectural depth
        float gCam = length(vAtmoWorldPos - cameraPosition);
        float gNear = 1.0 - smoothstep(18.0, 75.0, gCam);
        float gX = (abs(nAtmo.x) > abs(nAtmo.z) ? vAtmoWorldPos.z : vAtmoWorldPos.x) * 1.45;
        float gY = vAtmoWorldPos.y * 0.95;
        vec2 gPx = max(fwidth(vec2(gX, gY)), vec2(0.002));
        float mullion = max(
          atmoBand(gX, 0.46, 0.54, gPx.x),
          atmoBand(gY, 0.46, 0.52, gPx.y)
        ) * gNear;
        glassOut = mix(glassOut, vec3(0.18, 0.17, 0.16), mullion * 0.72);
        diffuseColor.rgb = glassOut;
      `;
    } else if (kind === 'plaza') {
      kindSnippet = /* glsl */ `
        float camD = length(vAtmoWorldPos - cameraPosition);
        float close = 1.0 - smoothstep(22.0, 105.0, camD);
        vec2 slabUv = vAtmoWorldPos.xz / 1.8;
        vec2 cell = floor(slabUv);
        vec2 f = fract(slabUv);
        float tileVar = (atmoHash21(cell) - 0.5) * 0.09;
        vec2 px = max(fwidth(slabUv), vec2(0.002));
        float gx = 1.0 - smoothstep(0.015, 0.015 + px.x * 1.4, min(f.x, 1.0 - f.x));
        float gz = 1.0 - smoothstep(0.015, 0.015 + px.y * 1.4, min(f.y, 1.0 - f.y));
        float joint = max(gx, gz) * close;
        float broad = atmoNoise2(vAtmoWorldPos.xz * 0.14);
        float stoneGrain = (atmoNoise2(vAtmoWorldPos.xz * 6.5) - 0.5) * 0.08 * close;
        diffuseColor.rgb *= (0.93 + 0.14 * broad + tileVar * close + stoneGrain);
        diffuseColor.rgb *= 1.0 - joint * 0.24;
      `;
    }

    const emissiveGlassHook =
      kind === 'glass'
        ? /* glsl */ `
        vec3 roomCell = floor(vAtmoWorldPos * vec3(0.35, 0.30, 0.35));
        float roomLit = step(0.45, atmoHash31(roomCell));
        totalEmissiveRadiance += vec3(1.0, 0.76, 0.42) * uNight * (0.28 + 0.55 * roomLit);
      `
        : '';

    const roughnessHook =
      kind === 'glass'
        ? `roughnessFactor = 0.08;`
        : kind === 'corten'
          ? `roughnessFactor = mix(0.68, 0.42, clamp(uWetness, 0.0, 1.0));`
          : kind === 'plaza'
            ? `roughnessFactor = mix(0.84, 0.38, clamp(uWetness, 0.0, 1.0));`
            : '';

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uSunDir;
uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform float uNight;
uniform float uWetness;
varying vec3 vAtmoWorldPos;
varying vec3 vAtmoWorldNorm;
${ATMO_NOISE_GLSL}
${ATMO_SUNMAP_GLSL}`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec3 nAtmo = normalize(vAtmoWorldNorm);
        ${kindSnippet}
        float vShadLm = sampleVillageShadowFactor(vAtmoWorldPos, nAtmo);
        diffuseColor.rgb *= mix(vec3(0.72, 0.76, 0.84), vec3(1.0), vShadLm);`
      );

    if (roughnessHook) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>\n${roughnessHook}`
      );
    }
    if (emissiveGlassHook) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\n${emissiveGlassHook}`
      );
    }
  };
  mat.needsUpdate = true;
}
