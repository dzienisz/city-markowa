import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MarkowaData } from '../types';
import { TerrainSystem } from './terrain';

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

// High-value neutral-tinted RGBA conifer bough card for instanceColor tinting
function buildConiferBoughTexture(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);

  // Subtle woody center twig running upward
  ctx.strokeStyle = 'rgba(108, 86, 66, 0.96)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(S * 0.5, S * 0.94);
  ctx.quadraticCurveTo(S * 0.49, S * 0.52, S * 0.5, S * 0.14);
  ctx.stroke();

  // Radiating spruce needle sprays (brighter toward outer tips for natural baked AO)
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
      // Lateral branchlet
      ctx.strokeStyle = 'rgba(128, 122, 108, 0.92)';
      ctx.lineWidth = 2.6 * (1 - t * 0.4);
      ctx.beginPath();
      ctx.moveTo(S * 0.5, baseY);
      ctx.quadraticCurveTo((S * 0.5 + tipX) * 0.5, baseY + 6, tipX, tipY);
      ctx.stroke();

      // Dense needles along each branchlet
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

// High-value neutral-tinted RGBA leaf cluster card (variant: 'oak' | 'birch' | 'orchard' | 'shrub')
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

  // Internal fine twigs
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

  const leafCount = variant === 'oak' ? 92 : variant === 'birch' ? 78 : variant === 'orchard' ? 84 : 88;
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

    // High-value grayscale-green leaf tones for clean multiplication with instanceColor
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

    // Subtle sunlit leaf vein highlight
    ctx.strokeStyle = `rgba(255, 255, 240, 0.24)`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-rx * 0.65, 0);
    ctx.lineTo(rx * 0.65, 0);
    ctx.stroke();
    ctx.restore();
  }

  // Faint white blossom accents on orchard leaf cards (tinted delicately by instanceColor)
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

function makeCurvedLeafCard(
  w: number,
  h: number,
  bend = 0.22
): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h, 2, 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / (w * 0.5 || 1);
    const y = pos.getY(i) / (h * 0.5 || 1);
    pos.setZ(i, -(x * x + y * y) * bend);
  }
  g.computeVertexNormals();
  return g;
}

export class TreesSystem {
  public readonly group = new THREE.Group();
  private readonly windUniform = { value: 0 };
  private broadleafInst: THREE.InstancedMesh | null = null;
  private birchInst: THREE.InstancedMesh | null = null;
  private orchardInst: THREE.InstancedMesh | null = null;
  private shrubInst: THREE.InstancedMesh | null = null;
  private broadleafCount = 0;
  private birchCount = 0;
  private orchardCount = 0;
  private shrubCount = 0;

  constructor(data: MarkowaData, terrain: TerrainSystem) {
    const bySpecies: [number, number, number][][] = [[], [], [], []];
    for (const [x, z, species, scale] of data.trees) {
      const s = Math.min(3, Math.max(0, species | 0));
      bySpecies[s].push([x, z, scale]);
    }

    this.buildConifers(bySpecies[0], terrain);
    this.buildBroadleaf(bySpecies[1], terrain);
    this.buildBirches(bySpecies[2], terrain);
    this.buildOrchardTrees(bySpecies[3], terrain);
    this.buildShrubsAndBushes(data, terrain);
    this.buildMeadowGrass(data, terrain);
  }

  private applyWindSway(
    mat: THREE.MeshStandardMaterial,
    swayStrength = 0.05,
    cacheKey = 'tree-wind'
  ): void {
    mat.customProgramCacheKey = () => `${cacheKey}-${swayStrength.toFixed(3)}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = this.windUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uWindTime;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float treePhase = 0.0;
           #ifdef USE_INSTANCING
             treePhase = instanceMatrix[3][0] * 0.13 + instanceMatrix[3][2] * 0.11;
           #endif
           float swayH = max(0.0, transformed.y - 1.2);
           float swayX = sin(uWindTime * 1.45 + treePhase) * swayH * ${swayStrength.toFixed(4)};
           float swayZ = cos(uWindTime * 1.15 + treePhase * 1.3) * swayH * ${(swayStrength * 0.65).toFixed(4)};
           transformed.x += swayX;
           transformed.z += swayZ;`
        );
    };
  }

  private buildConifers(list: [number, number, number][], terrain: TerrainSystem): void {
    if (list.length === 0) return;

    const trunkGeom = new THREE.CylinderGeometry(0.09, 0.27, 7.6, 7);
    trunkGeom.translate(0, 3.8, 0);

    // 8 overlapping drooping star tiers of textured bough cards
    const cards: THREE.BufferGeometry[] = [];
    const tierCount = 8;
    for (let t = 0; t < tierCount; t++) {
      const f = t / (tierCount - 1);
      const y = 2.0 + f * 6.0;
      const cardW = THREE.MathUtils.lerp(2.75, 0.85, f);
      const cardH = THREE.MathUtils.lerp(2.65, 1.1, f);
      const arms = t < tierCount - 2 ? 3 : 2;
      const baseRot = t * 0.72;
      for (let a = 0; a < arms; a++) {
        const ang = baseRot + (a * Math.PI * 2) / arms;
        const c = makeCurvedLeafCard(cardW, cardH, 0.34);
        // Lay almost flat and droop slightly outward
        c.rotateX(-Math.PI * 0.41 + f * 0.08);
        c.rotateY(ang);
        c.translate(Math.sin(ang) * cardW * 0.14, y, Math.cos(ang) * cardW * 0.14);
        cards.push(c);
      }
      // Subtle vertical cross-card on lower tiers for fuller side silhouettes
      if (t % 2 === 0 && t < tierCount - 1) {
        const v = makeCurvedLeafCard(cardW * 0.92, cardH * 0.78, 0.2);
        v.rotateY(baseRot + Math.PI * 0.25);
        v.translate(0, y + 0.15, 0);
        cards.push(v);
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
    this.applyWindSway(crownMat, 0.036, 'conifer-cards');

    const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, list.length);
    const crownInst = new THREE.InstancedMesh(crownGeom, crownMat, list.length);
    trunkInst.castShadow = true;
    trunkInst.receiveShadow = true;
    crownInst.castShadow = true;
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
      color.setHSL(0.33 + hueShift, 0.46, 0.21 + ((idx * 7) % 5) * 0.018);
      crownInst.setColorAt(idx, color);
    });

    crownInst.instanceColor!.needsUpdate = true;
    this.group.add(trunkInst, crownInst);
  }

  private buildBroadleaf(list: [number, number, number][], terrain: TerrainSystem): void {
    if (list.length === 0) return;

    // Trunk + 3 spreading main branches for visible interior structure through leaf cards
    const trunkParts: THREE.BufferGeometry[] = [];
    const mainTrunk = new THREE.CylinderGeometry(0.13, 0.3, 3.2, 7);
    mainTrunk.translate(0, 1.6, 0);
    trunkParts.push(mainTrunk);
    for (let i = 0; i < 3; i++) {
      const ang = (i * Math.PI * 2) / 3 + 0.4;
      const br = new THREE.CylinderGeometry(0.05, 0.11, 2.1, 5);
      br.translate(0, 1.05, 0);
      br.rotateZ(0.48);
      br.rotateY(ang);
      br.translate(0, 2.35, 0);
      trunkParts.push(br);
    }
    const trunkGeom = mergeGeometries(trunkParts, false)!;
    trunkParts.forEach((g) => g.dispose());

    // 16 angled curved leaf cards forming airy natural canopy
    const cardParts: THREE.BufferGeometry[] = [];
    const cardSpecs = [
      { x: 0, y: 4.55, z: 0, rx: 0.25, ry: 0.0, s: 3.1 },
      { x: 0, y: 4.45, z: 0, rx: -0.22, ry: 1.57, s: 3.0 },
      { x: 0, y: 5.45, z: 0, rx: -1.15, ry: 0.4, s: 2.85 },
      { x: 0.95, y: 4.1, z: 0.65, rx: 0.35, ry: 0.6, s: 2.55 },
      { x: -0.95, y: 4.05, z: 0.6, rx: -0.35, ry: 2.4, s: 2.55 },
      { x: 0.9, y: 4.2, z: -0.7, rx: 0.28, ry: -0.8, s: 2.5 },
      { x: -0.88, y: 4.15, z: -0.72, rx: -0.28, ry: -2.2, s: 2.5 },
      { x: 0.25, y: 3.7, z: 1.25, rx: 0.55, ry: 0.15, s: 2.3 },
      { x: -0.25, y: 3.75, z: -1.2, rx: -0.5, ry: 3.0, s: 2.3 },
      { x: 1.32, y: 3.8, z: 0.05, rx: 0.18, ry: 1.45, s: 2.25 },
      { x: -1.28, y: 3.82, z: -0.05, rx: -0.18, ry: 1.65, s: 2.25 },
      { x: 0.72, y: 5.1, z: 0.52, rx: -0.68, ry: 0.9, s: 2.35 },
      { x: -0.7, y: 5.05, z: 0.48, rx: -0.68, ry: 2.2, s: 2.35 },
      { x: 0.66, y: 5.12, z: -0.55, rx: -0.62, ry: -0.9, s: 2.3 },
      { x: -0.66, y: 5.08, z: -0.52, rx: -0.62, ry: -2.3, s: 2.3 },
      { x: 0.05, y: 5.85, z: 0.05, rx: -1.35, ry: 1.9, s: 2.2 },
    ];
    for (const sp of cardSpecs) {
      const c = makeCurvedLeafCard(sp.s, sp.s * 0.92, 0.28);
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
    this.applyWindSway(crownMat, 0.042, 'broadleaf-cards');

    const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, list.length);
    const crownInst = new THREE.InstancedMesh(crownGeom, crownMat, list.length);
    trunkInst.castShadow = true;
    trunkInst.receiveShadow = true;
    crownInst.castShadow = true;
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

      color.setHSL(0.27 + ((idx * 13) % 7) * 0.011, 0.5, 0.4 + ((idx * 9) % 6) * 0.025);
      crownInst.setColorAt(idx, color);
    });

    crownInst.instanceColor!.needsUpdate = true;
    this.broadleafInst = crownInst;
    this.broadleafCount = list.length;
    this.group.add(trunkInst, crownInst);
  }

  private buildBirches(list: [number, number, number][], terrain: TerrainSystem): void {
    if (list.length === 0) return;

    const trunkParts: THREE.BufferGeometry[] = [];
    const t0 = new THREE.CylinderGeometry(0.07, 0.16, 4.4, 7);
    t0.translate(0, 2.2, 0);
    trunkParts.push(t0);
    for (let i = 0; i < 2; i++) {
      const br = new THREE.CylinderGeometry(0.03, 0.06, 1.8, 5);
      br.translate(0, 0.9, 0);
      br.rotateZ(0.38 * (i === 0 ? 1 : -1));
      br.rotateY(i * 1.4);
      br.translate(0, 3.2, 0);
      trunkParts.push(br);
    }
    const trunkGeom = mergeGeometries(trunkParts, false)!;
    trunkParts.forEach((g) => g.dispose());

    // 12 light airy leaf cards for graceful silver birch silhouette
    const cardParts: THREE.BufferGeometry[] = [];
    const specs = [
      { x: 0, y: 4.85, z: 0, rx: 0.15, ry: 0.0, s: 2.45 },
      { x: 0, y: 4.9, z: 0, rx: -0.15, ry: 1.57, s: 2.45 },
      { x: 0.65, y: 4.35, z: 0.4, rx: 0.35, ry: 0.7, s: 2.1 },
      { x: -0.6, y: 4.45, z: -0.35, rx: -0.3, ry: 2.3, s: 2.1 },
      { x: 0.55, y: 4.5, z: -0.5, rx: 0.25, ry: -0.7, s: 2.0 },
      { x: -0.58, y: 4.2, z: 0.52, rx: -0.25, ry: -2.2, s: 2.0 },
      { x: 0.35, y: 5.55, z: 0.2, rx: -0.65, ry: 0.4, s: 2.05 },
      { x: -0.35, y: 5.6, z: -0.2, rx: -0.65, ry: 2.7, s: 2.05 },
      { x: 0.05, y: 6.15, z: 0.05, rx: -1.1, ry: 1.1, s: 1.85 },
      { x: 0.0, y: 3.9, z: 0.72, rx: 0.55, ry: 0.1, s: 1.85 },
      { x: 0.0, y: 3.95, z: -0.72, rx: -0.55, ry: 3.05, s: 1.85 },
      { x: 0.75, y: 5.0, z: -0.1, rx: -0.35, ry: 1.45, s: 1.8 },
    ];
    for (const sp of specs) {
      const c = makeCurvedLeafCard(sp.s, sp.s * 1.12, 0.24);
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
    this.applyWindSway(crownMat, 0.055, 'birch-cards');

    const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, list.length);
    const crownInst = new THREE.InstancedMesh(crownGeom, crownMat, list.length);
    trunkInst.castShadow = true;
    crownInst.castShadow = true;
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

      color.setHSL(0.24 + ((idx * 5) % 5) * 0.01, 0.56, 0.48 + ((idx * 7) % 4) * 0.03);
      crownInst.setColorAt(idx, color);
    });

    crownInst.instanceColor!.needsUpdate = true;
    this.birchInst = crownInst;
    this.birchCount = list.length;
    this.group.add(trunkInst, crownInst);
  }

  private buildOrchardTrees(list: [number, number, number][], terrain: TerrainSystem): void {
    if (list.length === 0) return;

    const trunkGeom = new THREE.CylinderGeometry(0.1, 0.19, 1.85, 7);
    trunkGeom.translate(0, 0.92, 0);

    // 10 dense wide-spreading orchard leaf cards
    const cardParts: THREE.BufferGeometry[] = [];
    const specs = [
      { x: 0, y: 2.65, z: 0, rx: 0.25, ry: 0.0, s: 2.55 },
      { x: 0, y: 2.68, z: 0, rx: -0.22, ry: 1.57, s: 2.5 },
      { x: 0.72, y: 2.45, z: 0.48, rx: 0.4, ry: 0.7, s: 2.1 },
      { x: -0.7, y: 2.45, z: -0.42, rx: -0.38, ry: 2.35, s: 2.1 },
      { x: 0.65, y: 2.5, z: -0.52, rx: 0.35, ry: -0.8, s: 2.05 },
      { x: -0.68, y: 2.48, z: 0.5, rx: -0.35, ry: -2.2, s: 2.05 },
      { x: 0.3, y: 3.15, z: 0.15, rx: -0.95, ry: 0.5, s: 2.15 },
      { x: -0.3, y: 3.18, z: -0.15, rx: -0.95, ry: 2.6, s: 2.15 },
      { x: 0.0, y: 2.35, z: 0.85, rx: 0.62, ry: 0.0, s: 1.9 },
      { x: 0.0, y: 2.38, z: -0.85, rx: -0.62, ry: 3.14, s: 1.9 },
    ];
    for (const sp of specs) {
      const c = makeCurvedLeafCard(sp.s, sp.s * 0.88, 0.26);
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
    this.applyWindSway(crownMat, 0.038, 'orchard-cards');

    const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, list.length);
    const crownInst = new THREE.InstancedMesh(crownGeom, crownMat, list.length);
    trunkInst.castShadow = true;
    crownInst.castShadow = true;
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
        color.setHSL(0.95, 0.38, 0.82);
      } else {
        color.setHSL(0.25 + ((idx * 11) % 5) * 0.012, 0.52, 0.45);
      }
      crownInst.setColorAt(idx, color);
    });

    crownInst.instanceColor!.needsUpdate = true;
    this.orchardInst = crownInst;
    this.orchardCount = list.length;
    this.group.add(trunkInst, crownInst);
  }

  private buildShrubsAndBushes(data: MarkowaData, terrain: TerrainSystem): void {
    // 6 intersecting curved shrub cards instead of smooth spheres
    const cards: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3;
      const c = makeCurvedLeafCard(1.48, 1.15, 0.22);
      c.rotateX(i % 2 === 0 ? 0.26 : -0.22);
      c.rotateY(ang);
      c.translate(Math.sin(ang) * 0.18, 0.52 + (i % 3) * 0.05, Math.cos(ang) * 0.18);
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
    this.applyWindSway(bushMat, 0.028, 'shrub-cards');

    const spots: [number, number, number][] = [];
    for (let i = 0; i < data.trees.length && spots.length < 2200; i += 3) {
      const [tx, tz] = data.trees[i];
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
    bushInst.castShadow = true;
    bushInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    spots.forEach(([bx, bz, sc], idx) => {
      dummy.position.set(bx, terrain.getHeightAt(bx, bz) - 0.06, bz);
      dummy.rotation.y = (idx * 1.7) % (Math.PI * 2);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      bushInst.setMatrixAt(idx, dummy.matrix);
      color.setHSL(0.28 + (idx % 6) * 0.012, 0.52, 0.36 + (idx % 4) * 0.035);
      bushInst.setColorAt(idx, color);
    });
    bushInst.instanceColor!.needsUpdate = true;
    this.shrubInst = bushInst;
    this.shrubCount = spots.length;
    this.group.add(bushInst);
  }

  private buildMeadowGrass(data: MarkowaData, terrain: TerrainSystem): void {
    // 3-plane star grass & wildflower tufts (0, 60, 120 deg) for full density from every angle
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
             float gFade = 1.0 - smoothstep(70.0, 105.0, gDist);
             transformed *= gFade;
             float tip = max(0.0, transformed.y);
             transformed.x += sin(uWindTime * 2.1 + gPhase) * tip * 0.22;`
          );
      };
      return mat;
    };

    const grassMat = makeGrassMat(makeTuftTex(false), 'meadow-grass-cull');
    const flowerMat = makeGrassMat(makeTuftTex(true), 'meadow-flower-cull');

    // Simple 2D road-avoidance spatial grid (keeps asphalt & 2m sidewalks clean)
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

    const grassSpots: [number, number, number][] = [];
    const flowerSpots: [number, number, number][] = [];

    const pushSpot = (gx: number, gz: number, sc: number, seed: number) => {
      if (!terrain.isInsideMarkowa(gx, gz) || isNearRoad(gx, gz, 7.2)) return;
      if (seed % 5 === 0 && flowerSpots.length < 3600) {
        flowerSpots.push([gx, gz, sc]);
      } else if (grassSpots.length < 12600) {
        grassSpots.push([gx, gz, sc]);
      }
    };

    // 1. Dense tufts near trees
    for (let i = 0; i < data.trees.length && grassSpots.length + flowerSpots.length < 9500; i++) {
      const [tx, tz] = data.trees[i];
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

    // 2. Lush grassy verges along main & local roads outside sidewalks
    for (const r of data.roads) {
      if (r.k !== 'main' && r.k !== 'local') continue;
      for (let i = 1; i < r.p.length && grassSpots.length + flowerSpots.length < 14800; i++) {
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

    // 3. Garden patches near buildings
    for (let i = 0; i < data.buildings.length && grassSpots.length + flowerSpots.length < 16200; i++) {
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
          color.setHSL(0.06 + ((i * 13) % 7) * 0.013, 0.72, 0.5 + ((i * 7) % 5) * 0.03);
        } else {
          color.setHSL(0.27 + ((i * 13) % 7) * 0.011, 0.5, 0.4 + ((i * 9) % 6) * 0.025);
        }
        this.broadleafInst.setColorAt(i, color);
      }
      this.broadleafInst.instanceColor!.needsUpdate = true;
    }
    if (this.birchInst) {
      for (let i = 0; i < this.birchCount; i++) {
        if (isAutumn) {
          color.setHSL(0.12 + ((i * 5) % 5) * 0.008, 0.82, 0.58 + ((i * 7) % 4) * 0.03);
        } else {
          color.setHSL(0.24 + ((i * 5) % 5) * 0.01, 0.56, 0.48 + ((i * 7) % 4) * 0.03);
        }
        this.birchInst.setColorAt(i, color);
      }
      this.birchInst.instanceColor!.needsUpdate = true;
    }
    if (this.orchardInst) {
      for (let i = 0; i < this.orchardCount; i++) {
        if (isAutumn) {
          color.setHSL(0.09 + ((i * 11) % 5) * 0.015, 0.68, 0.5);
        } else if (i % 7 === 0) {
          color.setHSL(0.95, 0.38, 0.82);
        } else {
          color.setHSL(0.25 + ((i * 11) % 5) * 0.012, 0.52, 0.45);
        }
        this.orchardInst.setColorAt(i, color);
      }
      this.orchardInst.instanceColor!.needsUpdate = true;
    }
    if (this.shrubInst) {
      for (let i = 0; i < this.shrubCount; i++) {
        if (isAutumn) {
          color.setHSL(0.08 + (i % 6) * 0.014, 0.65, 0.44);
        } else {
          color.setHSL(0.28 + (i % 6) * 0.012, 0.52, 0.36 + (i % 4) * 0.035);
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
