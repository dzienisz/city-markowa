import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { QualityProfile } from '../config/quality';
import { MarkowaData } from '../types';
import { pointInPolygon, TerrainSystem } from './terrain';

type CropKind = 'wheat' | 'maize' | 'canola';

function buildWheatTexture(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);

  for (let i = 0; i < 20; i++) {
    const bx = 5 + i * 6.1;
    const topX = bx + ((i % 5) - 2) * 5.2;
    const topY = 16 + (i % 4) * 8;
    ctx.strokeStyle = i % 3 === 0 ? '#a8842e' : i % 3 === 1 ? '#c79a38' : '#7b8a33';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx, S);
    ctx.quadraticCurveTo(bx + ((i % 3) - 1) * 4, 68, topX, topY);
    ctx.stroke();

    // Golden grain head (kłos pszenicy)
    ctx.fillStyle = i % 2 === 0 ? '#e5be5c' : '#d4a642';
    for (let g = 0; g < 5; g++) {
      const gy = topY + g * 5.2;
      const gx = topX + ((g % 2 === 0 ? -1 : 1) * 2.2);
      ctx.beginPath();
      ctx.ellipse(gx, gy, 3.0, 4.6, g % 2 === 0 ? -0.35 : 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildMaizeTexture(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);

  for (let i = 0; i < 9; i++) {
    const bx = 10 + i * 13.5;
    const topX = bx + ((i % 3) - 1) * 6;
    const topY = 14 + (i % 3) * 8;
    // Tall stalk
    ctx.strokeStyle = i % 2 === 0 ? '#4e7d2e' : '#3d6923';
    ctx.lineWidth = 5.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx, S);
    ctx.lineTo(topX, topY);
    ctx.stroke();

    // Broad drooping maize leaves
    for (let l = 0; l < 4; l++) {
      const ly = 36 + l * 22;
      const side = (l + i) % 2 === 0 ? 1 : -1;
      ctx.fillStyle = l % 2 === 0 ? '#5c9135' : '#4a7a2b';
      ctx.beginPath();
      ctx.moveTo(bx, ly);
      ctx.quadraticCurveTo(bx + side * 20, ly - 10, bx + side * 28, ly + 12);
      ctx.quadraticCurveTo(bx + side * 12, ly + 2, bx, ly + 7);
      ctx.closePath();
      ctx.fill();
    }

    // Pale tassel at top
    ctx.strokeStyle = '#d6c67e';
    ctx.lineWidth = 2.0;
    for (const s of [-1, 0, 1]) {
      ctx.beginPath();
      ctx.moveTo(topX, topY + 6);
      ctx.lineTo(topX + s * 6, topY - 4);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCanolaTexture(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);

  for (let i = 0; i < 16; i++) {
    const bx = 6 + i * 7.6;
    const topX = bx + ((i % 5) - 2) * 5;
    const topY = 26 + (i % 4) * 9;
    ctx.strokeStyle = i % 2 === 0 ? '#4d7c30' : '#63943c';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx, S);
    ctx.quadraticCurveTo(bx + ((i % 3) - 1) * 4, 78, topX, topY);
    ctx.stroke();

    // Bright yellow canola flower cluster (rzepak)
    for (let f = 0; f < 6; f++) {
      const fx = topX + ((f % 3) - 1) * 6.5;
      const fy = topY - 6 + Math.floor(f / 3) * 8 + (i % 3) * 2;
      ctx.fillStyle = f % 2 === 0 ? '#f4d029' : '#e6b817';
      ctx.beginPath();
      ctx.arc(fx, fy, 5.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStarClusterGeom(w: number, h: number): THREE.BufferGeometry {
  const planes: THREE.BufferGeometry[] = [];
  for (const ang of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
    const p = new THREE.PlaneGeometry(w, h);
    p.rotateY(ang);
    p.translate(0, h * 0.5, 0);
    planes.push(p);
  }
  const merged = mergeGeometries(planes, false)!;
  planes.forEach((g) => g.dispose());
  return merged;
}

interface PolyBBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  p: [number, number][];
}

function toBBox(p: [number, number][]): PolyBBox {
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const [x, z] of p) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ, p };
}

function insideAnyPoly(x: number, z: number, list: PolyBBox[]): boolean {
  for (let i = 0; i < list.length; i++) {
    const pb = list[i];
    if (x < pb.minX || x > pb.maxX || z < pb.minZ || z > pb.maxZ) continue;
    if (pointInPolygon(x, z, pb.p)) return true;
  }
  return false;
}

export class CropsSystem {
  public readonly group = new THREE.Group();
  private readonly windUniform = { value: 0 };
  private wheatMat: THREE.MeshStandardMaterial | null = null;
  private maizeMat: THREE.MeshStandardMaterial | null = null;
  private canolaMat: THREE.MeshStandardMaterial | null = null;

  constructor(data: MarkowaData, terrain: TerrainSystem, profile: QualityProfile) {
    const farmlands = data.landuses
      .filter((l) => l.k === 'farmland' && l.p.length >= 3)
      .map((l) => toBBox(l.p));
    if (farmlands.length === 0) return;

    const exclusions = data.landuses
      .filter(
        (l) =>
          (l.k === 'forest' ||
            l.k === 'orchard' ||
            l.k === 'residential' ||
            l.k === 'commercial' ||
            l.k === 'cemetery' ||
            l.k === 'water') &&
          l.p.length >= 3
      )
      .map((l) => toBBox(l.p));

    // Spatial hash grids for road (>9m) and building (>7m) avoidance
    const CELL = 24;
    const roadGrid = new Map<string, [number, number][]>();
    const addPt = (grid: Map<string, [number, number][]>, x: number, z: number) => {
      const k = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
      let arr = grid.get(k);
      if (!arr) {
        arr = [];
        grid.set(k, arr);
      }
      arr.push([x, z]);
    };
    for (const r of data.roads) {
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1];
        const [bx, bz] = r.p[i];
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 8));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          addPt(roadGrid, ax + (bx - ax) * t, az + (bz - az) * t);
        }
      }
    }

    const bldGrid = new Map<string, [number, number][]>();
    for (const b of data.buildings) {
      if (b.p.length < 3) continue;
      let cx = 0,
        cz = 0;
      for (const [px, pz] of b.p) {
        cx += px;
        cz += pz;
        addPt(bldGrid, px, pz);
      }
      addPt(bldGrid, cx / b.p.length, cz / b.p.length);
    }

    const nearAny = (
      grid: Map<string, [number, number][]>,
      x: number,
      z: number,
      minDist: number
    ): boolean => {
      const gx = Math.floor(x / CELL);
      const gz = Math.floor(z / CELL);
      const d2 = minDist * minDist;
      for (let ix = gx - 1; ix <= gx + 1; ix++) {
        for (let iz = gz - 1; iz <= gz + 1; iz++) {
          const pts = grid.get(`${ix},${iz}`);
          if (!pts) continue;
          for (const [px, pz] of pts) {
            if ((px - x) ** 2 + (pz - z) ** 2 < d2) return true;
          }
        }
      }
      return false;
    };

    const spots: Record<CropKind, [number, number, number][]> = {
      wheat: [],
      maize: [],
      canola: [],
    };
    const MAX_TOTAL = profile.maxCrops;
    let total = 0;
    const maxR = 1750;

    // Deterministic stratified grid over Markowa farmland strips
    const stride = 11.5;
    for (let z = -maxR; z <= maxR && total < MAX_TOTAL; z += stride) {
      for (let x = -maxR; x <= maxR && total < MAX_TOTAL; x += stride) {
        if (Math.hypot(x, z) > maxR) continue;
        // Slight organic jitter inside each cell
        const hash = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
        const j1 = (hash - Math.floor(hash)) - 0.5;
        const hash2 = Math.sin(x * 39.346 + z * 11.135) * 24634.6345;
        const j2 = (hash2 - Math.floor(hash2)) - 0.5;
        const px = x + j1 * 6.5;
        const pz = z + j2 * 6.5;

        if (!terrain.isInsideMarkowa(px, pz)) continue;
        if (!insideAnyPoly(px, pz, farmlands)) continue;
        if (insideAnyPoly(px, pz, exclusions)) continue;
        if (nearAny(roadGrid, px, pz, 9.0)) continue;
        if (nearAny(bldGrid, px, pz, 7.0)) continue;

        // Authentic Podkarpackie narrow field strips (pasy pól)
        const strip = Math.abs(Math.floor((px * 0.7 + pz * 0.7) / 65)) % 3;
        const kind: CropKind = strip === 0 ? 'wheat' : strip === 1 ? 'maize' : 'canola';
        const sc = 0.88 + Math.abs(j1) * 0.42;
        spots[kind].push([px, pz, sc]);
        total++;
      }
    }

    const makeCropMat = (tex: THREE.CanvasTexture, key: string): THREE.MeshStandardMaterial => {
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        color: 0xffffff,
        alphaTest: 0.36,
        side: THREE.DoubleSide,
        roughness: 0.88,
        metalness: 0.0,
      });
      mat.customProgramCacheKey = () => key;
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uWindTime = this.windUniform;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>\nuniform float uWindTime;`)
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
             vec3 cOrigin = vec3(0.0);
             float cDist = 0.0;
             #ifdef USE_INSTANCING
               cOrigin = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
               cDist = length(cOrigin.xz - cameraPosition.xz);
             #endif
             float cFade = 1.0 - smoothstep(75.0, 120.0, cDist);
             transformed *= cFade;
             float cTip = max(0.0, transformed.y);
             float wave = sin(uWindTime * 1.9 + cOrigin.x * 0.075 + cOrigin.z * 0.055);
             transformed.x += wave * cTip * 0.34;
             transformed.z += cos(uWindTime * 1.4 + cOrigin.x * 0.05 - cOrigin.z * 0.06) * cTip * 0.16;`
          );
      };
      return mat;
    };

    const spawn = (
      kind: CropKind,
      w: number,
      h: number,
      tex: THREE.CanvasTexture
    ): THREE.MeshStandardMaterial | null => {
      const list = spots[kind];
      if (list.length === 0) return null;
      const geom = makeStarClusterGeom(w, h);
      const mat = makeCropMat(tex, `crop-wave-${kind}`);
      const inst = new THREE.InstancedMesh(geom, mat, list.length);
      inst.castShadow = false;
      inst.receiveShadow = true;
      const dummy = new THREE.Object3D();
      list.forEach(([cx, cz, sc], idx) => {
        dummy.position.set(cx, terrain.getHeightAt(cx, cz) - 0.04, cz);
        dummy.rotation.y = (idx * 1.37) % Math.PI;
        dummy.scale.set(sc, sc * (0.94 + (idx % 5) * 0.03), sc);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      });
      this.group.add(inst);
      return mat;
    };

    this.wheatMat = spawn('wheat', 1.35, 1.05, buildWheatTexture());
    this.maizeMat = spawn('maize', 1.45, 1.65, buildMaizeTexture());
    this.canolaMat = spawn('canola', 1.25, 0.95, buildCanolaTexture());
  }

  public setSeason(isAutumn: boolean): void {
    if (this.wheatMat) {
      this.wheatMat.color.setHex(isAutumn ? 0xe0b468 : 0xffffff);
    }
    if (this.maizeMat) {
      this.maizeMat.color.setHex(isAutumn ? 0xd9c27e : 0xffffff);
    }
    if (this.canolaMat) {
      this.canolaMat.color.setHex(isAutumn ? 0xc7a354 : 0xffffff);
    }
  }

  public update(elapsed: number): void {
    this.windUniform.value = elapsed;
  }
}
