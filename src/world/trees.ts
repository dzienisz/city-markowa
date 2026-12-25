import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { QualityProfile } from '../config/quality';
import { MarkowaData } from '../types';
import { TerrainSystem } from './terrain';
import {
  ATMO_NOISE_GLSL,
  ATMO_SUNMAP_GLSL,
  bindSharedUniforms,
  SharedAtmosphereUniforms,
} from './atmosphere';

function buildBirchBarkTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ece9e1';
  ctx.fillRect(0, 0, 64, 128);
  for (let i = 0; i < 42; i++) {
    const x = (i * 19) % 52;
    const y = (i * 23) % 124;
    ctx.fillStyle = i % 3 === 0 ? '#2b2926' : '#5e5a54';
    ctx.fillRect(x, y, 8 + (i % 10), 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildWoodBarkTexture(baseHex = '#523b29', darkHex = '#2e1f14'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 90; i++) {
    const x = (i * 17) % 128;
    const y = (i * 31) % 128;
    const w = 2 + (i % 4);
    const h = 18 + (i % 34);
    ctx.fillStyle = i % 3 === 0 ? darkHex : 'rgba(135, 102, 72, 0.35)';
    ctx.fillRect(x, y, w, h);
    if (y + h > 128) ctx.fillRect(x, y - 128, w, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildConiferBoughTexture(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);

  ctx.strokeStyle = 'rgba(108, 86, 66, 0.96)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(S * 0.5, S * 0.94);
  ctx.quadraticCurveTo(S * 0.49, S * 0.52, S * 0.5, S * 0.14);
  ctx.stroke();

  const rng = (n: number) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };

  for (let b = 0; b < 18; b++) {
    const t = b / 17;
    const baseY = S * (0.9 - t * 0.72);
    const spread = (1.0 - t * 0.65) * S * 0.44 + 14;
    for (const side of [-1, 1]) {
      const tipX = S * 0.5 + side * spread * (0.8 + rng(b * 3 + side) * 0.25);
      const tipY = baseY - 12 - rng(b * 7 + side) * 18;
      ctx.strokeStyle = 'rgba(128, 122, 108, 0.92)';
      ctx.lineWidth = 2.6 * (1 - t * 0.4);
      ctx.beginPath();
      ctx.moveTo(S * 0.5, baseY);
      ctx.quadraticCurveTo((S * 0.5 + tipX) * 0.5, baseY + 6, tipX, tipY);
      ctx.stroke();

      const needleCount = 26;
      for (let n = 0; n < needleCount; n++) {
        const nt = n / (needleCount - 1);
        const nx = THREE.MathUtils.lerp(S * 0.5, tipX, nt);
        const ny = THREE.MathUtils.lerp(baseY, tipY, nt) + Math.sin(nt * Math.PI) * 3;
        const nLen = 10 + (1 - Math.abs(nt - 0.55)) * 12 + rng(b * 31 + n * 5 + side) * 8;
        const shade = Math.round(145 + nt * 82 + rng(b * 13 + n) * 24);
        const gShift = Math.min(255, shade + 14);
        const bShift = Math.max(0, shade - 14);
        ctx.strokeStyle = `rgb(${shade}, ${gShift}, ${bShift})`;
        ctx.lineWidth = 3.2;
        for (const ns of [-1, 1]) {
          const ang = Math.atan2(tipY - baseY, tipX - S * 0.5) + ns * (0.58 + rng(n + b) * 0.45);
          ctx.beginPath();
          ctx.moveTo(nx, ny);
          ctx.lineTo(nx + Math.cos(ang) * nLen, ny + Math.sin(ang) * nLen);
          ctx.stroke();
        }
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildBroadleafClusterTexture(
  variant: 'oak' | 'birch' | 'orchard' | 'shrub'
): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);

  const rng = (n: number) => {
    const s = Math.sin(n * 91.7 + variant.charCodeAt(0) * 19.3) * 43758.5453;
    return s - Math.floor(s);
  };

  ctx.strokeStyle = variant === 'birch' ? '#b8a895' : '#8a725a';
  ctx.lineCap = 'round';
  const twigCount = variant === 'shrub' ? 7 : 6;
  for (let i = 0; i < twigCount; i++) {
    const ang = -Math.PI * 0.5 + (rng(i * 11) - 0.5) * 1.9;
    const len = S * (0.3 + rng(i * 17) * 0.22);
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(S * 0.5, S * (variant === 'shrub' ? 0.88 : 0.62));
    ctx.lineTo(S * 0.5 + Math.cos(ang) * len, S * 0.55 + Math.sin(ang) * len);
    ctx.stroke();
  }

  const leafCount = variant === 'oak' ? 96 : variant === 'birch' ? 82 : variant === 'orchard' ? 88 : 90;
  const cxBase = S * 0.5;
  const cyBase = variant === 'shrub' ? S * 0.54 : S * 0.5;

  for (let i = 0; i < leafCount; i++) {
    const r = Math.sqrt(rng(i * 3.1)) * S * (variant === 'shrub' ? 0.42 : 0.44);
    const theta = rng(i * 5.7) * Math.PI * 2;
    const lx = cxBase + Math.cos(theta) * r;
    const ly = cyBase + Math.sin(theta) * r * (variant === 'shrub' ? 0.85 : 0.92);
    const edgeFactor = THREE.MathUtils.clamp(r / (S * 0.44), 0, 1);

    const rot = rng(i * 7.3) * Math.PI * 2;
    const rx =
      variant === 'birch'
        ? 11 + rng(i * 13) * 8
        : variant === 'oak'
          ? 14 + rng(i * 13) * 10
          : 12 + rng(i * 13) * 9;
    const ry = rx * (variant === 'birch' ? 0.62 : 0.72);

    const v = Math.round(148 + edgeFactor * 74 + rng(i * 19) * 32);
    const rCol = Math.min(255, v - 4);
    const gCol = Math.min(255, v + 10);
    const bCol = Math.max(0, v - 14);

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);
    ctx.fillStyle = `rgb(${rCol}, ${gCol}, ${bCol})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(255, 255, 240, 0.24)`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-rx * 0.65, 0);
    ctx.lineTo(rx * 0.65, 0);
    ctx.stroke();
    ctx.restore();
  }

  if (variant === 'orchard') {
    for (let i = 0; i < 8; i++) {
      const bx = cxBase + (rng(i * 41) - 0.5) * S * 0.62;
      const by = cyBase + (rng(i * 53) - 0.5) * S * 0.56;
      ctx.fillStyle = 'rgba(255, 248, 244, 0.92)';
      ctx.beginPath();
      ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Flat 2-triangle card (4x faster than 2x2 subdivided cards while keeping crisp foliage silhouettes)
function makeFlatLeafCard(w: number, h: number): THREE.BufferGeometry {
  return new THREE.PlaneGeometry(w, h, 1, 1);
}

export class TreesSystem {
  public readonly group = new THREE.Group();
  private readonly windUniform = { value: 0 };
  private readonly profile: QualityProfile;
  private readonly atmo?: SharedAtmosphereUniforms;
  private broadleafInst: THREE.InstancedMesh | null = null;
  private birchInst: THREE.InstancedMesh | null = null;
  private orchardInst: THREE.InstancedMesh | null = null;
  private shrubInst: THREE.InstancedMesh | null = null;
  private broadleafCount = 0;
  private birchCount = 0;
  private orchardCount = 0;
  private shrubCount = 0;

  constructor(
    data: MarkowaData,
    terrain: TerrainSystem,
    profile: QualityProfile,
    atmo?: SharedAtmosphereUniforms
  ) {
    this.profile = profile;
    this.atmo = atmo;

    // On low/mobile tier, keep the trees closest to village center / DW 881
    let sourceTrees = data.trees;
    if (sourceTrees.length > profile.maxTrees) {
      sourceTrees = [...sourceTrees]
        .sort((a, b) => a[0] * a[0] + a[1] * a[1] - (b[0] * b[0] + b[1] * b[1]))
        .slice(0, profile.maxTrees);
    }

    const bySpecies: [number, number, number][][] = [[], [], [], []];
    for (const [x, z, species, scale] of sourceTrees) {
      const s = Math.min(3, Math.max(0, species | 0));
      bySpecies[s].push([x, z, scale]);
    }

    this.buildConifers(bySpecies[0], terrain);
    this.buildBroadleaf(bySpecies[1], terrain);
    this.buildBirches(bySpecies[2], terrain);
    this.buildOrchardTrees(bySpecies[3], terrain);
    this.buildTreeContactShadows(sourceTrees, terrain);
    this.buildShrubsAndBushes(sourceTrees, terrain);
    this.buildMeadowGrass(data, sourceTrees, terrain);
  }

  private buildTreeContactShadows(
    sourceTrees: [number, number, number, number][],
    terrain: TerrainSystem
  ): void {
    const cap = Math.min(sourceTrees.length, 2500);
    if (cap === 0) return;

    const S = 128;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.06, S * 0.5, S * 0.5, S * 0.48);
    grad.addColorStop(0.0, 'rgba(15, 22, 18, 0.36)');
    grad.addColorStop(0.55, 'rgba(15, 22, 18, 0.16)');
    grad.addColorStop(1.0, 'rgba(15, 22, 18, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, S, S);
    const tex = new THREE.CanvasTexture(c);

    const discGeom = new THREE.PlaneGeometry(5.6, 5.6);
    discGeom.rotateX(-Math.PI / 2);
    const discMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });

    const sorted =
      sourceTrees.length > cap
        ? [...sourceTrees]
            .sort((a, b) => a[0] * a[0] + a[1] * a[1] - (b[0] * b[0] + b[1] * b[1]))
            .slice(0, cap)
        : sourceTrees;

    const inst = new THREE.InstancedMesh(discGeom, discMat, sorted.length);
    const dummy = new THREE.Object3D();
    sorted.forEach(([x, z, _sp, sc], idx) => {
      dummy.position.set(x, terrain.getHeightAt(x, z) + 0.05, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(sc * 0.92);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
    });
    this.group.add(inst);
  }

  private applyWindSway(
    mat: THREE.MeshStandardMaterial,
    swayStrength = 0.05,
    _cacheKey = 'tree-wind',
    cullFar = 0
  ): void {
    const cullNear = cullFar > 0 ? Math.round(cullFar * 0.7) : 0;
    const atmoRef = this.atmo;
    mat.customProgramCacheKey = () => 'oc-tree-foliage-v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = this.windUniform;
      shader.uniforms.uSwayStrength = { value: swayStrength };
      shader.uniforms.uCullRange = { value: new THREE.Vector2(cullNear, cullFar) };
      if (atmoRef) {
        bindSharedUniforms(shader.uniforms, atmoRef, { sunMap: true, ortho: false });
      }
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uWindTime;
uniform float uSwayStrength;
uniform vec2 uCullRange;
varying float vTreeUp;
varying vec3 vTreeWorldPos;
varying vec3 vAtmoWorldNorm;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           if (uCullRange.y > 0.5) {
             float instDist = 0.0;
             #ifdef USE_INSTANCING
               vec3 instOrg = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
               instDist = length(instOrg.xz - cameraPosition.xz);
             #endif
             float instFade = 1.0 - smoothstep(uCullRange.x, uCullRange.y, instDist);
             transformed *= instFade;
           }
           vTreeUp = clamp(transformed.y / 6.5, 0.0, 1.0);
           float treePhase = 0.0;
           #ifdef USE_INSTANCING
             treePhase = instanceMatrix[3][0] * 0.13 + instanceMatrix[3][2] * 0.11;
           #endif
           float swayH = max(0.0, transformed.y - 1.2);
           float swayX = sin(uWindTime * 1.45 + treePhase) * swayH * uSwayStrength;
           float swayZ = cos(uWindTime * 1.15 + treePhase * 1.3) * swayH * (uSwayStrength * 0.65);
           transformed.x += swayX;
           transformed.z += swayZ;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
vec4 twp = vec4(transformed, 1.0);
vec3 twn = objectNormal;
#ifdef USE_INSTANCING
  twp = instanceMatrix * twp;
  twn = mat3(instanceMatrix) * twn;
#endif
vTreeWorldPos = (modelMatrix * twp).xyz;
vAtmoWorldNorm = normalize(mat3(modelMatrix) * twn);`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform vec3 uSunDir;
uniform vec3 uSunColor;
varying float vTreeUp;
varying vec3 vTreeWorldPos;
varying vec3 vAtmoWorldNorm;
${ATMO_NOISE_GLSL}
${ATMO_SUNMAP_GLSL}`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
// OpenCities organic foliage shading: darker underside, sunlit crown top & 3D clump variation
float clump = atmoNoise3(vTreeWorldPos * 1.35);
diffuseColor.rgb *= mix(0.62, 1.10, smoothstep(0.18, 0.85, vTreeUp));
diffuseColor.rgb *= 0.86 + 0.28 * clump;
// Subtle warm backlit translucency when looking toward the afternoon sun
vec3 viewT = normalize(cameraPosition - vTreeWorldPos);
float backlit = pow(max(dot(viewT, -normalize(uSunDir)), 0.0), 4.0) * 0.20 * (1.0 - uStorm);
diffuseColor.rgb += uSunColor * diffuseColor.rgb * backlit;
float vShadTr = sampleVillageShadowFactor(vTreeWorldPos, normalize(vAtmoWorldNorm));
diffuseColor.rgb *= mix(vec3(0.70, 0.74, 0.82), vec3(1.0), vShadTr);`
        );
    };
  }

  private buildConifers(list: [number, number, number][], terrain: TerrainSystem): void {
    if (list.length === 0) return;

    const trunkGeom = new THREE.CylinderGeometry(0.09, 0.27, 7.6, 6);
    trunkGeom.translate(0, 3.8, 0);

    // 6 overlapping tiers × 2 crossed angled flat cards = 12 cards (24 tris/tree vs 208 before!)
    const cards: THREE.BufferGeometry[] = [];
    const tierCount = 6;
    for (let t = 0; t < tierCount; t++) {
      const f = t / (tierCount - 1);
      const y = 2.0 + f * 5.9;
      const cardW = THREE.MathUtils.lerp(3.25, 1.05, f);
      const cardH = THREE.MathUtils.lerp(3.05, 1.35, f);
      const baseRot = t * 0.56;
      for (let a = 0; a < 2; a++) {
        const ang = baseRot + a * (Math.PI * 0.5);
        const c = makeFlatLeafCard(cardW, cardH);
        c.rotateX(-Math.PI * 0.34 + f * 0.1);
        c.rotateY(ang);
        c.translate(0, y, 0);
        cards.push(c);
      }
    }
    const crownGeom = mergeGeometries(cards, false)!;
    cards.forEach((g) => g.dispose());

    const trunkMat = new THREE.MeshStandardMaterial({
      map: buildWoodBarkTexture('#4d3523', '#2c1c11'),
      roughness: 0.94,
    });
    const crownMat = new THREE.MeshStandardMaterial({
      map: buildConiferBoughTexture(),
      color: 0xffffff,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.84,
      metalness: 0.0,
    });
    this.applyWindSway(crownMat, 0.036, 'conifer-cards-opt');

    const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, list.length);
    const crownInst = new THREE.InstancedMesh(crownGeom, crownMat, list.length);
    // Avoid millions of alpha-tested shadow triangles per frame; trunks still ground trees
    trunkInst.castShadow = this.profile.tier !== 'low';
    trunkInst.receiveShadow = true;
    crownInst.castShadow = false;
    crownInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    list.forEach(([x, z, sc], idx) => {
      const y = terrain.getHeightAt(x, z);
      dummy.position.set(x, y - 0.15, z);
      dummy.rotation.y = ((idx * 1.618) % 1) * Math.PI * 2;
      dummy.scale.set(sc, sc * (0.95 + ((idx * 31) % 10) * 0.015), sc);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);
      crownInst.setMatrixAt(idx, dummy.matrix);

      const hueShift = ((idx * 17) % 10) * 0.008;
      color.setHSL(0.32 + hueShift, 0.30, 0.22 + ((idx * 7) % 5) * 0.018);
      crownInst.setColorAt(idx, color);
    });

    crownInst.instanceColor!.needsUpdate = true;
    this.group.add(trunkInst, crownInst);
  }

  private buildBroadleaf(list: [number, number, number][], terrain: TerrainSystem): void {
    if (list.length === 0) return;

    const trunkParts: THREE.BufferGeometry[] = [];
    const mainTrunk = new THREE.CylinderGeometry(0.13, 0.3, 3.2, 6);
    mainTrunk.translate(0, 1.6, 0);
    trunkParts.push(mainTrunk);
    for (let i = 0; i < 2; i++) {
      const br = new THREE.CylinderGeometry(0.05, 0.11, 2.0, 5);
      br.translate(0, 1.0, 0);
      br.rotateZ(0.46 * (i === 0 ? 1 : -1));
      br.rotateY(i * 1.9);
      br.translate(0, 2.35, 0);
      trunkParts.push(br);
    }
    const trunkGeom = mergeGeometries(trunkParts, false)!;
    trunkParts.forEach((g) => g.dispose());

    // 8 lush angled flat leaf cards = 16 tris/tree (down from 128!)
    const cardParts: THREE.BufferGeometry[] = [];
    const cardSpecs = [
      { x: 0, y: 4.55, z: 0, rx: 0.22, ry: 0.0, s: 3.65 },
      { x: 0, y: 4.5, z: 0, rx: -0.2, ry: 1.57, s: 3.55 },
      { x: 0, y: 5.5, z: 0, rx: -1.18, ry: 0.4, s: 3.3 },
      { x: 0.92, y: 4.15, z: 0.68, rx: 0.36, ry: 0.72, s: 2.95 },
      { x: -0.92, y: 4.1, z: 0.62, rx: -0.35, ry: 2.35, s: 2.95 },
      { x: 0.88, y: 4.2, z: -0.72, rx: 0.3, ry: -0.82, s: 2.9 },
      { x: -0.86, y: 4.18, z: -0.7, rx: -0.3, ry: -2.25, s: 2.9 },
      { x: 0.04, y: 4.95, z: 0.04, rx: -0.72, ry: 2.0, s: 3.0 },
    ];
    for (const sp of cardSpecs) {
      const c = makeFlatLeafCard(sp.s, sp.s * 0.92);
      c.rotateX(sp.rx);
      c.rotateY(sp.ry);
      c.translate(sp.x, sp.y, sp.z);
      cardParts.push(c);
    }
    const crownGeom = mergeGeometries(cardParts, false)!;
    cardParts.forEach((g) => g.dispose());

    const trunkMat = new THREE.MeshStandardMaterial({
      map: buildWoodBarkTexture('#58412f', '#312318'),
      roughness: 0.92,
    });
    const crownMat = new THREE.MeshStandardMaterial({
      map: buildBroadleafClusterTexture('oak'),
      color: 0xffffff,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.82,
    });
    this.applyWindSway(crownMat, 0.042, 'broadleaf-cards-opt');

    const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, list.length);
    const crownInst = new THREE.InstancedMesh(crownGeom, crownMat, list.length);
    trunkInst.castShadow = this.profile.tier !== 'low';
    trunkInst.receiveShadow = true;
    crownInst.castShadow = false;
    crownInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    list.forEach(([x, z, sc], idx) => {
      const y = terrain.getHeightAt(x, z);
      dummy.position.set(x, y - 0.15, z);
      dummy.rotation.y = ((idx * 2.31) % 1) * Math.PI * 2;
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);
      crownInst.setMatrixAt(idx, dummy.matrix);

      color.setHSL(0.26 + ((idx * 13) % 7) * 0.011, 0.33, 0.36 + ((idx * 9) % 6) * 0.024);
      crownInst.setColorAt(idx, color);
    });

    crownInst.instanceColor!.needsUpdate = true;
    this.broadleafInst = crownInst;
    this.broadleafCount = list.length;
    this.group.add(trunkInst, crownInst);
  }

  private buildBirches(list: [number, number, number][], terrain: TerrainSystem): void {
    if (list.length === 0) return;

    const trunkGeom = new THREE.CylinderGeometry(0.07, 0.16, 4.4, 6);
    trunkGeom.translate(0, 2.2, 0);

    // 6 light airy flat leaf cards = 12 tris/tree (down from 96!)
    const cardParts: THREE.BufferGeometry[] = [];
    const specs = [
      { x: 0, y: 4.85, z: 0, rx: 0.18, ry: 0.0, s: 2.9 },
      { x: 0, y: 4.9, z: 0, rx: -0.18, ry: 1.57, s: 2.85 },
      { x: 0.62, y: 4.4, z: 0.42, rx: 0.35, ry: 0.72, s: 2.45 },
      { x: -0.58, y: 4.45, z: -0.38, rx: -0.32, ry: 2.32, s: 2.45 },
      { x: 0.08, y: 5.75, z: 0.05, rx: -1.05, ry: 0.85, s: 2.45 },
      { x: 0.0, y: 4.1, z: 0.65, rx: 0.5, ry: 0.1, s: 2.25 },
    ];
    for (const sp of specs) {
      const c = makeFlatLeafCard(sp.s, sp.s * 1.1);
      c.rotateX(sp.rx);
      c.rotateY(sp.ry);
      c.translate(sp.x, sp.y, sp.z);
      cardParts.push(c);
    }
    const crownGeom = mergeGeometries(cardParts, false)!;
    cardParts.forEach((g) => g.dispose());

    const trunkMat = new THREE.MeshStandardMaterial({
      map: buildBirchBarkTexture(),
      roughness: 0.78,
    });
    const crownMat = new THREE.MeshStandardMaterial({
      map: buildBroadleafClusterTexture('birch'),
      color: 0xffffff,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.78,
    });
    this.applyWindSway(crownMat, 0.055, 'birch-cards-opt');

    const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, list.length);
    const crownInst = new THREE.InstancedMesh(crownGeom, crownMat, list.length);
    trunkInst.castShadow = this.profile.tier !== 'low';
    crownInst.castShadow = false;
    crownInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    list.forEach(([x, z, sc], idx) => {
      const y = terrain.getHeightAt(x, z);
      dummy.position.set(x, y - 0.12, z);
      dummy.rotation.y = ((idx * 1.93) % 1) * Math.PI * 2;
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);
      crownInst.setMatrixAt(idx, dummy.matrix);

      color.setHSL(0.24 + ((idx * 5) % 5) * 0.01, 0.36, 0.42 + ((idx * 7) % 4) * 0.025);
      crownInst.setColorAt(idx, color);
    });

    crownInst.instanceColor!.needsUpdate = true;
    this.birchInst = crownInst;
    this.birchCount = list.length;
    this.group.add(trunkInst, crownInst);
  }

  private buildOrchardTrees(list: [number, number, number][], terrain: TerrainSystem): void {
    if (list.length === 0) return;

    const trunkGeom = new THREE.CylinderGeometry(0.1, 0.19, 1.85, 6);
    trunkGeom.translate(0, 0.92, 0);

    // 6 wide-spreading flat orchard leaf cards = 12 tris/tree (down from 80!)
    const cardParts: THREE.BufferGeometry[] = [];
    const specs = [
      { x: 0, y: 2.65, z: 0, rx: 0.24, ry: 0.0, s: 2.95 },
      { x: 0, y: 2.68, z: 0, rx: -0.22, ry: 1.57, s: 2.9 },
      { x: 0.68, y: 2.48, z: 0.45, rx: 0.38, ry: 0.72, s: 2.45 },
      { x: -0.66, y: 2.48, z: -0.42, rx: -0.36, ry: 2.35, s: 2.45 },
      { x: 0.12, y: 3.18, z: 0.08, rx: -0.95, ry: 0.5, s: 2.55 },
      { x: 0.0, y: 2.38, z: -0.78, rx: -0.58, ry: 3.14, s: 2.25 },
    ];
    for (const sp of specs) {
      const c = makeFlatLeafCard(sp.s, sp.s * 0.88);
      c.rotateX(sp.rx);
      c.rotateY(sp.ry);
      c.translate(sp.x, sp.y, sp.z);
      cardParts.push(c);
    }
    const crownGeom = mergeGeometries(cardParts, false)!;
    cardParts.forEach((g) => g.dispose());

    const trunkMat = new THREE.MeshStandardMaterial({
      map: buildWoodBarkTexture('#5e442e', '#352417'),
      roughness: 0.9,
    });
    const crownMat = new THREE.MeshStandardMaterial({
      map: buildBroadleafClusterTexture('orchard'),
      color: 0xffffff,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.82,
    });
    this.applyWindSway(crownMat, 0.038, 'orchard-cards-opt');

    const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, list.length);
    const crownInst = new THREE.InstancedMesh(crownGeom, crownMat, list.length);
    trunkInst.castShadow = this.profile.tier !== 'low';
    crownInst.castShadow = false;
    crownInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    list.forEach(([x, z, sc], idx) => {
      const y = terrain.getHeightAt(x, z);
      dummy.position.set(x, y - 0.1, z);
      dummy.rotation.y = ((idx * 2.71) % 1) * Math.PI * 2;
      dummy.scale.setScalar(sc * 0.92);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);
      crownInst.setMatrixAt(idx, dummy.matrix);

      if (idx % 7 === 0) {
        color.setHSL(0.95, 0.24, 0.78);
      } else {
        color.setHSL(0.25 + ((idx * 11) % 5) * 0.012, 0.34, 0.40);
      }
      crownInst.setColorAt(idx, color);
    });

    crownInst.instanceColor!.needsUpdate = true;
    this.orchardInst = crownInst;
    this.orchardCount = list.length;
    this.group.add(trunkInst, crownInst);
  }

  private buildShrubsAndBushes(
    sourceTrees: [number, number, number, number][],
    terrain: TerrainSystem
  ): void {
    // 3 crossed flat shrub cards = 6 tris/bush (down from 48!) + GPU distance fade
    const cards: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 3; i++) {
      const ang = (i * Math.PI) / 3;
      const c = makeFlatLeafCard(1.68, 1.28);
      c.rotateX(i % 2 === 0 ? 0.2 : -0.18);
      c.rotateY(ang);
      c.translate(0, 0.56, 0);
      cards.push(c);
    }
    const bushGeom = mergeGeometries(cards, false)!;
    cards.forEach((g) => g.dispose());

    const bushMat = new THREE.MeshStandardMaterial({
      map: buildBroadleafClusterTexture('shrub'),
      color: 0xffffff,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.88,
    });
    this.applyWindSway(bushMat, 0.028, 'shrub-cards-opt', 260);

    const spots: [number, number, number][] = [];
    for (let i = 0; i < sourceTrees.length && spots.length < this.profile.maxShrubs; i += 3) {
      const [tx, tz] = sourceTrees[i];
      if (Math.hypot(tx, tz) > 1800) continue;
      const ang = (i * 1.97) % (Math.PI * 2);
      const rad = 2.6 + (i % 7) * 0.45;
      const bx = tx + Math.cos(ang) * rad;
      const bz = tz + Math.sin(ang) * rad;
      if (terrain.isInsideMarkowa(bx, bz)) {
        spots.push([bx, bz, 0.85 + (i % 5) * 0.15]);
      }
    }
    if (spots.length === 0) return;

    const bushInst = new THREE.InstancedMesh(bushGeom, bushMat, spots.length);
    bushInst.castShadow = false;
    bushInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    spots.forEach(([bx, bz, sc], idx) => {
      dummy.position.set(bx, terrain.getHeightAt(bx, bz) - 0.06, bz);
      dummy.rotation.y = (idx * 1.7) % (Math.PI * 2);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      bushInst.setMatrixAt(idx, dummy.matrix);
      color.setHSL(0.27 + (idx % 6) * 0.012, 0.33, 0.34 + (idx % 4) * 0.03);
      bushInst.setColorAt(idx, color);
    });
    bushInst.instanceColor!.needsUpdate = true;
    this.shrubInst = bushInst;
    this.shrubCount = spots.length;
    this.group.add(bushInst);
  }

  private buildMeadowGrass(
    data: MarkowaData,
    sourceTrees: [number, number, number, number][],
    terrain: TerrainSystem
  ): void {
    const blades: THREE.BufferGeometry[] = [];
    for (const ang of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
      const b = new THREE.PlaneGeometry(0.76, 0.58);
      b.rotateY(ang);
      b.translate(0, 0.29, 0);
      blades.push(b);
    }
    const tuftGeom = mergeGeometries(blades, false)!;
    blades.forEach((g) => g.dispose());

    const makeTuftTex = (withFlowers: boolean): THREE.CanvasTexture => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, 128, 128);
      for (let i = 0; i < 20; i++) {
        const bx = 6 + i * 6.0;
        const topX = bx + ((i % 5) - 2) * 5;
        ctx.strokeStyle =
          i % 3 === 0 ? '#44762d' : i % 3 === 1 ? '#5d923c' : '#79ac4e';
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx, 128);
        ctx.quadraticCurveTo(bx + ((i % 3) - 1) * 3, 70, topX, 20 + (i % 5) * 9);
        ctx.stroke();

        if (withFlowers && i % 4 === 1) {
          const fy = 24 + (i % 5) * 9;
          ctx.fillStyle = i % 8 === 1 ? '#f8f4e3' : '#f2c94c';
          ctx.beginPath();
          ctx.arc(topX, fy, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#d98c1a';
          ctx.beginPath();
          ctx.arc(topX, fy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };

    const makeGrassMat = (tex: THREE.CanvasTexture, key: string): THREE.MeshStandardMaterial => {
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
        roughness: 0.88,
      });
      mat.customProgramCacheKey = () => key;
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uWindTime = this.windUniform;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>\nuniform float uWindTime;`)
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
             float gPhase = 0.0;
             float gDist = 0.0;
             #ifdef USE_INSTANCING
               gPhase = instanceMatrix[3][0] * 0.25 + instanceMatrix[3][2] * 0.25;
               vec3 instOrigin = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
               gDist = length(instOrigin.xz - cameraPosition.xz);
             #endif
             float gFade = 1.0 - smoothstep(52.0, 82.0, gDist);
             transformed *= gFade;
             float tip = max(0.0, transformed.y);
             transformed.x += sin(uWindTime * 2.1 + gPhase) * tip * 0.22;`
          );
      };
      return mat;
    };

    const grassMat = makeGrassMat(makeTuftTex(false), 'meadow-grass-cull-opt');
    const flowerMat = makeGrassMat(makeTuftTex(true), 'meadow-flower-cull-opt');

    const ROAD_CELL = 24;
    const roadGrid = new Map<string, [number, number][]>();
    for (const r of data.roads) {
      if (r.k === 'path') continue;
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1];
        const [bx, bz] = r.p[i];
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 7));
        for (let s = 0; s <= steps; s++) {
          const px = ax + ((bx - ax) * s) / steps;
          const pz = az + ((bz - az) * s) / steps;
          const key = `${Math.floor(px / ROAD_CELL)},${Math.floor(pz / ROAD_CELL)}`;
          let list = roadGrid.get(key);
          if (!list) {
            list = [];
            roadGrid.set(key, list);
          }
          list.push([px, pz]);
        }
      }
    }
    const isNearRoad = (x: number, z: number, minDist = 7.2): boolean => {
      const gx = Math.floor(x / ROAD_CELL);
      const gz = Math.floor(z / ROAD_CELL);
      const minD2 = minDist * minDist;
      for (let ix = gx - 1; ix <= gx + 1; ix++) {
        for (let iz = gz - 1; iz <= gz + 1; iz++) {
          const pts = roadGrid.get(`${ix},${iz}`);
          if (!pts) continue;
          for (const [rx, rz] of pts) {
            if ((rx - x) ** 2 + (rz - z) ** 2 < minD2) return true;
          }
        }
      }
      return false;
    };

    const maxTotal = this.profile.maxGrass;
    const maxFlowers = Math.floor(maxTotal * 0.22);
    const maxGrass = maxTotal - maxFlowers;
    const grassSpots: [number, number, number][] = [];
    const flowerSpots: [number, number, number][] = [];

    const pushSpot = (gx: number, gz: number, sc: number, seed: number) => {
      if (!terrain.isInsideMarkowa(gx, gz) || isNearRoad(gx, gz, 7.2)) return;
      if (seed % 5 === 0 && flowerSpots.length < maxFlowers) {
        flowerSpots.push([gx, gz, sc]);
      } else if (grassSpots.length < maxGrass) {
        grassSpots.push([gx, gz, sc]);
      }
    };

    const treeCap = Math.floor(maxTotal * 0.6);
    for (let i = 0; i < sourceTrees.length && grassSpots.length + flowerSpots.length < treeCap; i++) {
      const [tx, tz] = sourceTrees[i];
      if (Math.hypot(tx, tz) > 1800) continue;
      for (let k = 0; k < 3; k++) {
        const ang = (i * 2.3 + k * 2.1) % (Math.PI * 2);
        const rad = 1.6 + ((i * 7 + k * 13) % 52) * 0.12;
        pushSpot(
          tx + Math.cos(ang) * rad,
          tz + Math.sin(ang) * rad,
          0.88 + ((i + k) % 5) * 0.12,
          i + k
        );
      }
    }

    const roadCap = Math.floor(maxTotal * 0.9);
    for (const r of data.roads) {
      if (r.k !== 'main' && r.k !== 'local') continue;
      for (let i = 1; i < r.p.length && grassSpots.length + flowerSpots.length < roadCap; i++) {
        const [ax, az] = r.p[i - 1];
        const [bx, bz] = r.p[i];
        const segLen = Math.hypot(bx - ax, bz - az);
        if (segLen < 2) continue;
        const nx = -(bz - az) / segLen;
        const nz = (bx - ax) / segLen;
        const stride = r.k === 'main' ? 4.5 : 8.5;
        const count = Math.floor(segLen / stride);
        for (let s = 0; s < count; s++) {
          const t = (s + 0.5) / count;
          const mx = ax + (bx - ax) * t;
          const mz = az + (bz - az) * t;
          if (Math.hypot(mx, mz) > 1700) continue;
          const side = s % 2 === 0 ? 1 : -1;
          const off = 7.4 + ((i * 11 + s * 7) % 24) * 0.2;
          pushSpot(mx + nx * off * side, mz + nz * off * side, 0.92 + (s % 4) * 0.1, i * 13 + s);
        }
      }
    }

    for (let i = 0; i < data.buildings.length && grassSpots.length + flowerSpots.length < maxTotal; i++) {
      const b = data.buildings[i];
      if (b.p.length < 3) continue;
      const cx = b.p.reduce((acc, p) => acc + p[0], 0) / b.p.length;
      const cz = b.p.reduce((acc, p) => acc + p[1], 0) / b.p.length;
      if (Math.hypot(cx, cz) > 1400) continue;
      const ang = (i * 1.618) % (Math.PI * 2);
      pushSpot(cx + Math.cos(ang) * 9.5, cz + Math.sin(ang) * 9.5, 0.95, i * 7);
    }

    const spawnInst = (spots: [number, number, number][], mat: THREE.MeshStandardMaterial) => {
      if (spots.length === 0) return;
      const inst = new THREE.InstancedMesh(tuftGeom, mat, spots.length);
      inst.castShadow = false;
      inst.receiveShadow = true;
      const dummy = new THREE.Object3D();
      spots.forEach(([gx, gz, sc], idx) => {
        dummy.position.set(gx, terrain.getHeightAt(gx, gz) - 0.02, gz);
        dummy.rotation.y = (idx * 1.17) % Math.PI;
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      });
      this.group.add(inst);
    };

    spawnInst(grassSpots, grassMat);
    spawnInst(flowerSpots, flowerMat);
  }

  public setSeason(isAutumn: boolean): void {
    const color = new THREE.Color();
    if (this.broadleafInst) {
      for (let i = 0; i < this.broadleafCount; i++) {
        if (isAutumn) {
          color.setHSL(0.06 + ((i * 13) % 7) * 0.013, 0.58, 0.46 + ((i * 7) % 5) * 0.025);
        } else {
          color.setHSL(0.26 + ((i * 13) % 7) * 0.011, 0.33, 0.36 + ((i * 9) % 6) * 0.024);
        }
        this.broadleafInst.setColorAt(i, color);
      }
      this.broadleafInst.instanceColor!.needsUpdate = true;
    }
    if (this.birchInst) {
      for (let i = 0; i < this.birchCount; i++) {
        if (isAutumn) {
          color.setHSL(0.11 + ((i * 5) % 5) * 0.008, 0.64, 0.52 + ((i * 7) % 4) * 0.025);
        } else {
          color.setHSL(0.24 + ((i * 5) % 5) * 0.01, 0.36, 0.42 + ((i * 7) % 4) * 0.025);
        }
        this.birchInst.setColorAt(i, color);
      }
      this.birchInst.instanceColor!.needsUpdate = true;
    }
    if (this.orchardInst) {
      for (let i = 0; i < this.orchardCount; i++) {
        if (isAutumn) {
          color.setHSL(0.09 + ((i * 11) % 5) * 0.015, 0.54, 0.45);
        } else if (i % 7 === 0) {
          color.setHSL(0.95, 0.24, 0.78);
        } else {
          color.setHSL(0.25 + ((i * 11) % 5) * 0.012, 0.34, 0.40);
        }
        this.orchardInst.setColorAt(i, color);
      }
      this.orchardInst.instanceColor!.needsUpdate = true;
    }
    if (this.shrubInst) {
      for (let i = 0; i < this.shrubCount; i++) {
        if (isAutumn) {
          color.setHSL(0.08 + (i % 6) * 0.014, 0.50, 0.40);
        } else {
          color.setHSL(0.27 + (i % 6) * 0.012, 0.33, 0.34 + (i % 4) * 0.03);
        }
        this.shrubInst.setColorAt(i, color);
      }
      this.shrubInst.instanceColor!.needsUpdate = true;
    }
  }

  public update(elapsed: number): void {
    this.windUniform.value = elapsed;
  }
}
