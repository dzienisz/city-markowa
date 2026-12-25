import * as THREE from 'three';
import { QualityProfile } from '../config/quality';
import { MarkowaData } from '../types';
import { loadGrassPBRMaps } from './textures';
import {
  ATMO_NOISE_GLSL,
  ATMO_SUNMAP_GLSL,
  bindSharedUniforms,
  SharedAtmosphereUniforms,
} from './atmosphere';

export function pointInPolygon(x: number, z: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    const intersect =
      zi > z !== zj > z &&
      x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distSqPointToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) {
    return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  }
  let t = ((px - ax) * dx + (pz - az) * dz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + t * dx;
  const cz = az + t * dz;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

export interface WalkablePad {
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  topY: number;
  rampMargin?: number; // default 2.2m smooth ramp transition to surrounding terrain
}

export interface WalkableRamp {
  startX: number;
  startZ: number;
  dirX: number;
  dirZ: number;
  halfW: number;
  run: number;
  topY: number;
  bottomY: number;
}

export class TerrainSystem {
  public readonly group = new THREE.Group();
  private readonly data: MarkowaData;
  private readonly minX: number;
  private readonly maxX: number;
  private readonly minZ: number;
  private readonly maxZ: number;
  private readonly bMinX: number;
  private readonly bMaxX: number;
  private readonly bMinZ: number;
  private readonly bMaxZ: number;
  private readonly demHeights: Float32Array | null = null;
  private readonly demCols: number;
  private readonly demRows: number;
  private readonly profile: QualityProfile;
  private readonly atmo?: SharedAtmosphereUniforms;
  private meshHeights: Float32Array | null = null;
  private meshSegs = 0;
  private surfaceLiftFn: ((x: number, z: number) => number) | null = null;
  private walkablePads: WalkablePad[] = [];
  private walkableRamps: WalkableRamp[] = [];
  private terrainMat: THREE.MeshStandardMaterial | null = null;
  private hdCanvas: HTMLCanvasElement | null = null;
  private hdCtx: CanvasRenderingContext2D | null = null;
  private hdTex: THREE.CanvasTexture | null = null;
  private hdUniforms: {
    uHdOrtho: { value: THREE.Texture | null };
    uHdBounds: { value: THREE.Vector4 };
    uHdReady: { value: number };
  } = {
    uHdOrtho: { value: null },
    uHdBounds: { value: new THREE.Vector4(0, 0, 1, 1) },
    uHdReady: { value: 0 },
  };
  private hdTileCache = new Map<string, HTMLImageElement | 'loading' | 'err'>();
  private currentHdAnchor = '';
  private hdPendingAnchor = '';

  constructor(
    data: MarkowaData,
    maxAnisotropy: number,
    profile: QualityProfile,
    demBuffer?: ArrayBuffer | null,
    atmo?: SharedAtmosphereUniforms
  ) {
    this.data = data;
    this.profile = profile;
    this.atmo = atmo;
    this.minX = data.elevation.minX;
    this.maxX = data.elevation.maxX;
    this.minZ = data.elevation.minZ;
    this.maxZ = data.elevation.maxZ;
    this.bMinX = data.meta.minX;
    this.bMaxX = data.meta.maxX;
    this.bMinZ = data.meta.minZ;
    this.bMaxZ = data.meta.maxZ;

    const e = data.elevation;
    if (
      demBuffer &&
      e.demCols &&
      e.demRows &&
      e.demScale &&
      demBuffer.byteLength === e.demCols * e.demRows * 2
    ) {
      const q = new Uint16Array(demBuffer);
      this.demHeights = new Float32Array(q.length);
      const inv = 1 / e.demScale;
      for (let i = 0; i < q.length; i++) {
        this.demHeights[i] = q[i] * inv;
      }
      this.demCols = e.demCols;
      this.demRows = e.demRows;
    } else {
      this.demCols = e.cols;
      this.demRows = e.rows;
    }

    this.buildTerrainMesh(maxAnisotropy);
    this.buildBoundaryRibbon();
  }

  public setSurfaceLiftProvider(fn: (x: number, z: number) => number): void {
    this.surfaceLiftFn = fn;
  }

  public registerWalkablePad(pad: WalkablePad): void {
    this.walkablePads.push(pad);
  }

  public registerWalkableRamp(ramp: WalkableRamp): void {
    this.walkableRamps.push(ramp);
  }

  public getWalkableHeightAt(x: number, z: number): number {
    let y = this.getHeightAt(x, z) + (this.surfaceLiftFn ? this.surfaceLiftFn(x, z) : 0);
    for (let i = 0; i < this.walkablePads.length; i++) {
      const pad = this.walkablePads[i];
      const margin = pad.rampMargin ?? 2.2;
      const dx = Math.max(0, Math.abs(x - pad.cx) - pad.halfW);
      const dz = Math.max(0, Math.abs(z - pad.cz) - pad.halfD);
      if (dx === 0 && dz === 0) {
        if (pad.topY > y) y = pad.topY;
      } else if (dx < margin && dz < margin) {
        const dist = Math.hypot(dx, dz);
        if (dist < margin) {
          const t = 1 - dist / margin;
          const s = t * t * (3 - 2 * t);
          const ramped = y + (pad.topY - y) * s;
          if (ramped > y) y = ramped;
        }
      }
    }
    for (let i = 0; i < this.walkableRamps.length; i++) {
      const r = this.walkableRamps[i];
      const relX = x - r.startX;
      const relZ = z - r.startZ;
      const along = relX * r.dirX + relZ * r.dirZ;
      if (along < -0.45 || along > r.run + 0.45) continue;
      const side = Math.abs(relX * -r.dirZ + relZ * r.dirX);
      if (side > r.halfW) continue;
      const t = THREE.MathUtils.clamp(along / r.run, 0, 1);
      const rh = r.topY + (r.bottomY - r.topY) * t;
      if (rh > y) y = rh;
    }
    return y;
  }

  public getHeightAt(x: number, z: number): number {
    const { minX, maxX, minZ, maxZ, values } = this.data.elevation;
    const u = THREE.MathUtils.clamp((x - minX) / (maxX - minX), 0, 1);
    const v = THREE.MathUtils.clamp((z - minZ) / (maxZ - minZ), 0, 1);

    // Exact barycentric interpolation matching rendered PlaneGeometry rotated -PI/2
    // (triangle diagonal from (c+1, r) to (c, r+1), indices [0, 2, 1, 2, 3, 1])
    if (this.meshHeights && this.meshSegs > 0) {
      const segs = this.meshSegs;
      const fx = u * segs;
      const fz = v * segs;
      const c0 = Math.min(segs - 1, Math.floor(fx));
      const r0 = Math.min(segs - 1, Math.floor(fz));
      const tx = fx - c0;
      const tz = fz - r0;
      const stride = segs + 1;
      const mh = this.meshHeights;
      const h00 = mh[r0 * stride + c0];
      const h10 = mh[r0 * stride + c0 + 1];
      const h01 = mh[(r0 + 1) * stride + c0];
      const h11 = mh[(r0 + 1) * stride + c0 + 1];
      if (tx + tz <= 1) {
        return h00 + (h10 - h00) * tx + (h01 - h00) * tz;
      }
      return h11 + (h01 - h11) * (1 - tx) + (h10 - h11) * (1 - tz);
    }

    const cols = this.demHeights ? this.demCols : this.data.elevation.cols;
    const rows = this.demHeights ? this.demRows : this.data.elevation.rows;
    const src = this.demHeights ?? values;

    const fx = u * (cols - 1);
    const fz = v * (rows - 1);
    const c0 = Math.floor(fx);
    const r0 = Math.floor(fz);
    const c1 = Math.min(c0 + 1, cols - 1);
    const r1 = Math.min(r0 + 1, rows - 1);
    const tx = fx - c0;
    const tz = fz - r0;

    const h00 = src[r0 * cols + c0];
    const h10 = src[r0 * cols + c1];
    const h01 = src[r1 * cols + c0];
    const h11 = src[r1 * cols + c1];

    const h0 = h00 + (h10 - h00) * tx;
    const h1 = h01 + (h11 - h01) * tx;
    return h0 + (h1 - h0) * tz;
  }

  public getAltitudeMeters(x: number, z: number): number {
    return this.data.meta.minElev + this.getHeightAt(x, z);
  }

  public isInsideMarkowa(x: number, z: number): boolean {
    if (x < this.bMinX || x > this.bMaxX || z < this.bMinZ || z > this.bMaxZ) {
      return false;
    }
    return pointInPolygon(x, z, this.data.boundary);
  }

  public clampToMarkowa(
    x: number,
    z: number,
    margin = 4.0
  ): { x: number; z: number; hitBoundary: boolean } {
    const poly = this.data.boundary;
    const inside = this.isInsideMarkowa(x, z);

    let bestDistSq = Infinity;
    let bestCx = x;
    let bestCz = z;
    let bestNx = 0;
    let bestNz = 0;

    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const ax = poly[j][0];
      const az = poly[j][1];
      const bx = poly[i][0];
      const bz = poly[i][1];
      const dx = bx - ax;
      const dz = bz - az;
      const lenSq = dx * dx + dz * dz;
      let t = lenSq > 1e-6 ? ((x - ax) * dx + (z - az) * dz) / lenSq : 0;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const cx = ax + t * dx;
      const cz = az + t * dz;
      const ex = x - cx;
      const ez = z - cz;
      const dSq = ex * ex + ez * ez;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestCx = cx;
        bestCz = cz;
        const len = Math.sqrt(lenSq) || 1;
        bestNx = -dz / len;
        bestNz = dx / len;
      }
    }

    const dist = Math.sqrt(bestDistSq);
    if (inside && dist >= margin) {
      return { x, z, hitBoundary: false };
    }

    const testX = bestCx + bestNx * 2.0;
    const testZ = bestCz + bestNz * 2.0;
    if (!pointInPolygon(testX, testZ, poly)) {
      bestNx = -bestNx;
      bestNz = -bestNz;
    }

    const clampedX = bestCx + bestNx * (margin + 0.5);
    const clampedZ = bestCz + bestNz * (margin + 0.5);
    if (pointInPolygon(clampedX, clampedZ, poly)) {
      return { x: clampedX, z: clampedZ, hitBoundary: true };
    }
    const len = Math.hypot(bestCx, bestCz) || 1;
    return {
      x: bestCx - (bestCx / len) * (margin + 2),
      z: bestCz - (bestCz / len) * (margin + 2),
      hitBoundary: true,
    };
  }

  private drawBoundaryMask(
    ctx: CanvasRenderingContext2D,
    size: number,
    toPxX: (x: number) => number,
    toPxY: (z: number) => number
  ): void {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, size, size);
    this.data.boundary.forEach(([px, pz], i) => {
      const cx = toPxX(px);
      const cy = toPxY(pz);
      if (i === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(16, 22, 18, 0.82)';
    ctx.fill('evenodd');
    ctx.restore();
  }

  private buildTerrainTexture(maxAnisotropy: number): THREE.CanvasTexture {
    const size = this.profile.terrainTexSize;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    // Instant procedural fallback base
    ctx.fillStyle = '#738e4c';
    ctx.fillRect(0, 0, size, size);

    const w = this.maxX - this.minX;
    const h = this.maxZ - this.minZ;
    const toPxX = (x: number) => ((x - this.minX) / w) * size;
    const toPxY = (z: number) => ((z - this.minZ) / h) * size;

    const palette: Record<string, string[]> = {
      farmland: ['#929c57', '#869451', '#a19f5e', '#7c8f4f'],
      meadow: ['#6b9647', '#739d4b'],
      grass: ['#6ea14c'],
      residential: ['#80955a', '#7c9256'],
      commercial: ['#8e907e'],
      orchard: ['#5e8d44'],
      forest: ['#395b31', '#32522b'],
      cemetery: ['#68785d'],
      water: ['#366e8d'],
    };

    this.data.landuses.forEach((lu, idx) => {
      if (lu.p.length < 3) return;
      const colors = palette[lu.k] || ['#74914c'];
      ctx.fillStyle = colors[idx % colors.length];
      ctx.beginPath();
      lu.p.forEach(([px, pz], i) => {
        const cx = toPxX(px);
        const cy = toPxY(pz);
        if (i === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.closePath();
      ctx.fill();
    });

    this.drawBoundaryMask(ctx, size, toPxX, toPxY);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(16, maxAnisotropy);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;

    // Async load real 4K Polish GUGiK Geoportal orthophoto tiles & composite inside boundary
    const half = size / 2;
    const tileDefs = [
      { url: '/data/ortho_0_0.webp', dx: 0, dy: 0 },
      { url: '/data/ortho_1_0.webp', dx: half, dy: 0 },
      { url: '/data/ortho_0_1.webp', dx: 0, dy: half },
      { url: '/data/ortho_1_1.webp', dx: half, dy: half },
    ];

    Promise.all(
      tileDefs.map(
        (td) =>
          new Promise<{ img: HTMLImageElement; dx: number; dy: number }>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve({ img, dx: td.dx, dy: td.dy });
            img.onerror = () => reject(new Error(`Failed to load ${td.url}`));
            img.src = td.url;
          })
      )
    )
      .then((loaded) => {
        ctx.save();
        ctx.filter = 'saturate(1.04) contrast(1.03)';
        for (const t of loaded) {
          ctx.drawImage(t.img, t.dx, t.dy, half, half);
        }
        ctx.restore();
        this.drawBoundaryMask(ctx, size, toPxX, toPxY);
        tex.needsUpdate = true;
      })
      .catch((err) => {
        console.warn('Ortofotomapa niedostępna, pozostawiam mapę proceduralną:', err);
      });

    return tex;
  }

  private buildTerrainMesh(maxAnisotropy: number): void {
    const width = this.maxX - this.minX;
    const depth = this.maxZ - this.minZ;
    const segs = this.profile.terrainSegs;

    const geom = new THREE.PlaneGeometry(width, depth, segs, segs);
    geom.rotateX(-Math.PI / 2);
    const cx = (this.minX + this.maxX) * 0.5;
    const cz = (this.minZ + this.maxZ) * 0.5;
    geom.translate(cx, 0, cz);

    const pos = geom.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    // Spatial hash for major Markówka stream segments to carve slight channel banks
    const CELL = 40;
    const streamGrid = new Map<string, [number, number, number, number][]>();
    for (const ww of this.data.waterways) {
      if (ww.w < 2.5) continue;
      for (let i = 1; i < ww.p.length; i++) {
        const [ax, az] = ww.p[i - 1];
        const [bx, bz] = ww.p[i];
        const x0 = Math.floor((Math.min(ax, bx) - 10) / CELL);
        const x1 = Math.floor((Math.max(ax, bx) + 10) / CELL);
        const z0 = Math.floor((Math.min(az, bz) - 10) / CELL);
        const z1 = Math.floor((Math.max(az, bz) + 10) / CELL);
        for (let gx = x0; gx <= x1; gx++) {
          for (let gz = z0; gz <= z1; gz++) {
            const key = `${gx},${gz}`;
            let list = streamGrid.get(key);
            if (!list) {
              list = [];
              streamGrid.set(key, list);
            }
            list.push([ax, az, bx, bz]);
          }
        }
      }
    }

    // Build smooth grading pads for isolated major landmark & place compounds
    // (all verified outerR < min(nearest LoD2, nearest DW 881) so LoD2 buildings & main roads stay untouched)
    const gradingDefs: { id: string; isPlace?: boolean; innerR: number; outerR: number }[] = [
      { id: 'kosciol-sw-doroty', innerR: 20, outerR: 34 },
      { id: 'muzeum-ulmow', innerR: 26, outerR: 58 },
      { id: 'sad-pamieci', innerR: 16, outerR: 42 },
      { id: 'skansen-markowa', innerR: 22, outerR: 44 },
      { id: 'cmentarz-parafialny', innerR: 16, outerR: 38 },
      { id: 'szkola-glowna', isPlace: true, innerR: 26, outerR: 40 },
      { id: 'szkola-filialna-2', isPlace: true, innerR: 18, outerR: 32 },
      { id: 'biedronka', isPlace: true, innerR: 18, outerR: 42 },
      { id: 'pasaz-rossmann-pepco', isPlace: true, innerR: 16, outerR: 26 },
      { id: 'stacja-paliw-ewa', isPlace: true, innerR: 15, outerR: 34 },
    ];
    const gradingPads: { cx: number; cz: number; innerR: number; outerR: number; targetY: number }[] = [];
    for (const def of gradingDefs) {
      const entity = def.isPlace
        ? (this.data.places || []).find((p) => p.id === def.id)
        : this.data.landmarks.find((l) => l.id === def.id);
      if (!entity) continue;
      gradingPads.push({
        cx: entity.x,
        cz: entity.z,
        innerR: def.innerR,
        outerR: def.outerR,
        targetY: this.getHeightAt(entity.x, entity.z),
      });
    }

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      let vy = this.getHeightAt(vx, vz);
      const inside = this.isInsideMarkowa(vx, vz);
      if (!inside) {
        vy -= 14;
        colors[i * 3] = 0.25;
        colors[i * 3 + 1] = 0.28;
        colors[i * 3 + 2] = 0.26;
      } else {
        // Gentle visual bank carve under Markówka stream
        const list = streamGrid.get(`${Math.floor(vx / CELL)},${Math.floor(vz / CELL)}`);
        if (list) {
          let minDSq = 100;
          for (const [ax, az, bx, bz] of list) {
            const dSq = distSqPointToSegment(vx, vz, ax, az, bx, bz);
            if (dSq < minDSq) minDSq = dSq;
          }
          if (minDSq < 36) {
            const t = 1 - Math.sqrt(minDSq) / 6;
            vy -= t * 0.42;
          }
        }
        // Smoothstep blend onto isolated flat landmark/place terraces
        let wSum = 0;
        let ySum = 0;
        let maxW = 0;
        for (let pIdx = 0; pIdx < gradingPads.length; pIdx++) {
          const pad = gradingPads[pIdx];
          const dx = vx - pad.cx;
          const dz = vz - pad.cz;
          const dist = Math.hypot(dx, dz);
          if (dist < pad.outerR) {
            const t = THREE.MathUtils.clamp((pad.outerR - dist) / (pad.outerR - pad.innerR), 0, 1);
            const w = t * t * (3 - 2 * t);
            wSum += w;
            ySum += w * pad.targetY;
            if (w > maxW) maxW = w;
          }
        }
        if (wSum > 0) {
          vy = vy * (1 - maxW) + (ySum / wSum) * maxW;
        }
        colors[i * 3] = 1.0;
        colors[i * 3 + 1] = 1.0;
        colors[i * 3 + 2] = 1.0;
      }
      pos.setY(i, vy);
    }

    // Store exact rendered triangle heights so characters/vehicles never sink between DEM vertices
    this.meshHeights = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      this.meshHeights[i] = pos.getY(i);
    }
    this.meshSegs = segs;

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();

    const tex = this.buildTerrainTexture(maxAnisotropy);
    const grassMaps = loadGrassPBRMaps();

    // Streaming HD 2x2 aerial tile canvas (2048px desktop, 1024px mobile -> 0.375 m/px!)
    const hdSize = this.profile.tier === 'low' ? 1024 : 2048;
    this.hdCanvas = document.createElement('canvas');
    this.hdCanvas.width = hdSize;
    this.hdCanvas.height = hdSize;
    this.hdCtx = this.hdCanvas.getContext('2d')!;
    this.hdTex = new THREE.CanvasTexture(this.hdCanvas);
    this.hdTex.colorSpace = THREE.SRGBColorSpace;
    this.hdTex.anisotropy = Math.min(16, maxAnisotropy);
    this.hdTex.wrapS = THREE.ClampToEdgeWrapping;
    this.hdTex.wrapT = THREE.ClampToEdgeWrapping;
    this.hdUniforms.uHdOrtho.value = this.hdTex;

    // Publish ortho textures & bounds into shared atmosphere uniforms so roofs & paths can sample them
    if (this.atmo) {
      this.atmo.uOrthoBase.value = tex;
      this.atmo.uOrthoBounds.value.set(
        this.minX,
        this.minZ,
        this.maxX - this.minX,
        this.maxZ - this.minZ
      );
      this.atmo.uHdOrtho.value = this.hdTex;
    }

    this.terrainMat = new THREE.MeshStandardMaterial({
      map: tex,
      normalMap: grassMaps.normalMap,
      normalScale: new THREE.Vector2(0.82, 0.82),
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
    });
    const hdUniforms = this.hdUniforms;
    const atmoRef = this.atmo;
    this.terrainMat.customProgramCacheKey = () => 'oc-terrain-v2';
    this.terrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uDetailMap = { value: grassMaps.detailMap };
      shader.uniforms.uHdOrtho = hdUniforms.uHdOrtho;
      shader.uniforms.uHdBounds = hdUniforms.uHdBounds;
      shader.uniforms.uHdReady = hdUniforms.uHdReady;
      if (atmoRef) {
        bindSharedUniforms(shader.uniforms, atmoRef, { sunMap: true, ortho: false });
      }
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vTerrainWorldPos;
varying vec3 vAtmoWorldNorm;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vAtmoWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform sampler2D uDetailMap;
uniform sampler2D uHdOrtho;
uniform vec4 uHdBounds;
uniform float uHdReady;
varying vec3 vTerrainWorldPos;
varying vec3 vAtmoWorldNorm;
${ATMO_NOISE_GLSL}
${ATMO_SUNMAP_GLSL}`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
vec2 hdUv = (vTerrainWorldPos.xz - uHdBounds.xy) / uHdBounds.zw;
float edgeDist = min(min(hdUv.x, 1.0 - hdUv.x), min(hdUv.y, 1.0 - hdUv.y));
float hdMask = uHdReady * smoothstep(0.0, 0.08, edgeDist) * step(0.0, edgeDist);
if (hdMask > 0.001) {
  vec3 hdCol = texture2D(uHdOrtho, vec2(hdUv.x, 1.0 - hdUv.y)).rgb;
  diffuseColor.rgb = mix(diffuseColor.rgb, hdCol, hdMask);
}
float distCam = length(vTerrainWorldPos - cameraPosition);
float detailFade = 1.0 - smoothstep(22.0, 110.0, distCam);
vec3 detailNear = texture2D(uDetailMap, vTerrainWorldPos.xz * 0.22).rgb;
vec3 detailMacro = texture2D(uDetailMap, vTerrainWorldPos.xz * 0.045).rgb;
vec3 mixedDetail = mix(detailMacro, detailNear, 0.65);
float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
float chroma = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
float grassMask = smoothstep(0.08, 0.26, lum) * (1.0 - smoothstep(0.55, 0.78, lum)) * smoothstep(0.015, 0.12, chroma + max(0.0, diffuseColor.g - diffuseColor.r));
// Calm natural Podkarpackie summer greens (OpenCities palette)
vec3 lushGreen = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.90, 1.06, 0.86), 0.20 * grassMask);
// Multi-scale organic grass & soil grain fading smoothly with distance
float microGrass = (atmoNoise2(vTerrainWorldPos.xz * 2.8) - 0.5) * 0.22 + (atmoNoise2(vTerrainWorldPos.xz * 0.65) - 0.5) * 0.16;
lushGreen *= 1.0 + grassMask * microGrass * detailFade;
diffuseColor.rgb = mix(lushGreen, lushGreen * (mixedDetail * 1.18 + vec3(0.32)), detailFade * 0.22);
// Global village sun map shadow beyond CSM range with subtle cool sky shadow tint
float vShadT = sampleVillageShadowFactor(vTerrainWorldPos, normalize(vAtmoWorldNorm));
diffuseColor.rgb *= mix(vec3(0.68, 0.72, 0.80), vec3(1.0), vShadT);`
        );
    };

    const mesh = new THREE.Mesh(geom, this.terrainMat);
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private buildBoundaryRibbon(): void {
    const poly = this.data.boundary;
    if (poly.length < 3) return;

    const pts: [number, number][] = [];
    for (let i = 0; i < poly.length; i++) {
      const [ax, az] = poly[i];
      const [bx, bz] = poly[(i + 1) % poly.length];
      const dist = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(1, Math.ceil(dist / 22));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        pts.push([ax + (bx - ax) * t, az + (bz - az) * t]);
      }
    }

    const halfW = 1.6;
    const positions: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= pts.length; i++) {
      const p = pts[i % pts.length];
      const pNext = pts[(i + 1) % pts.length];
      const pPrev = pts[(i - 1 + pts.length) % pts.length];
      const dx = pNext[0] - pPrev[0];
      const dz = pNext[1] - pPrev[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      const y = this.getHeightAt(p[0], p[1]) + 0.45;

      positions.push(p[0] - nx * halfW, y, p[1] - nz * halfW);
      positions.push(p[0] + nx * halfW, y, p[1] + nz * halfW);

      if (i < pts.length) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2);
        indices.push(base + 1, base + 3, base + 2);
      }
    }

    const ribbonGeom = new THREE.BufferGeometry();
    ribbonGeom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    ribbonGeom.setIndex(indices);
    ribbonGeom.computeVertexNormals();

    const ribbonMat = new THREE.MeshBasicMaterial({
      color: 0xe9b44c,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const ribbon = new THREE.Mesh(ribbonGeom, ribbonMat);
    this.group.add(ribbon);

    const postGeom = new THREE.CylinderGeometry(0.14, 0.18, 2.1, 6);
    const capGeom = new THREE.ConeGeometry(0.24, 0.45, 6);
    postGeom.translate(0, 1.05, 0);
    capGeom.translate(0, 2.25, 0);

    const postPositions: [number, number, number][] = [];
    let accDist = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const pNext = pts[(i + 1) % pts.length];
      accDist += Math.hypot(pNext[0] - p[0], pNext[1] - p[1]);
      if (accDist >= 180) {
        accDist = 0;
        postPositions.push([p[0], this.getHeightAt(p[0], p[1]), p[1]]);
      }
    }

    if (postPositions.length > 0) {
      const postMat = new THREE.MeshStandardMaterial({ color: 0x5d442f, roughness: 0.85 });
      const capMat = new THREE.MeshStandardMaterial({
        color: 0xe9b44c,
        emissive: 0x553908,
        roughness: 0.4,
      });
      const postInst = new THREE.InstancedMesh(postGeom, postMat, postPositions.length);
      const capInst = new THREE.InstancedMesh(capGeom, capMat, postPositions.length);
      const dummy = new THREE.Object3D();
      postPositions.forEach(([x, y, z], idx) => {
        dummy.position.set(x, y, z);
        dummy.updateMatrix();
        postInst.setMatrixAt(idx, dummy.matrix);
        capInst.setMatrixAt(idx, dummy.matrix);
      });
      this.group.add(postInst, capInst);
    }
  }

  public updateHdOrtho(worldX: number, worldZ: number): void {
    const cfg = this.data.hdOrtho;
    if (!cfg || !this.hdCanvas || !this.hdCtx || !this.hdTex) return;

    const c0 = Math.max(0, Math.min(cfg.cols - 2, Math.floor((worldX - cfg.minX) / cfg.tileSize - 0.5)));
    const r0 = Math.max(0, Math.min(cfg.rows - 2, Math.floor((worldZ - cfg.minZ) / cfg.tileSize - 0.5)));
    const key = `${c0},${r0}`;
    if (key === this.currentHdAnchor || key === this.hdPendingAnchor) return;

    this.hdPendingAnchor = key;
    const needed: [number, number][] = [
      [c0, r0],
      [c0 + 1, r0],
      [c0, r0 + 1],
      [c0 + 1, r0 + 1],
    ];

    const loadOne = (c: number, r: number): Promise<HTMLImageElement | null> => {
      const tk = `${c}_${r}`;
      const cached = this.hdTileCache.get(tk);
      if (cached instanceof HTMLImageElement) return Promise.resolve(cached);
      if (cached === 'err') return Promise.resolve(null);
      return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          this.hdTileCache.set(tk, img);
          resolve(img);
        };
        img.onerror = () => {
          this.hdTileCache.set(tk, 'err');
          resolve(null);
        };
        img.src = `/data/ortho_hd/hd_${tk}.webp`;
      });
    };

    Promise.all(needed.map(([c, r]) => loadOne(c, r))).then((imgs) => {
      if (this.hdPendingAnchor !== key || !this.hdCanvas || !this.hdCtx || !this.hdTex) return;
      if (imgs.some((im) => im === null)) {
        this.hdPendingAnchor = '';
        return;
      }
      const half = this.hdCanvas.width * 0.5;
      this.hdCtx.clearRect(0, 0, this.hdCanvas.width, this.hdCanvas.height);
      this.hdCtx.drawImage(imgs[0]!, 0, 0, half, half);
      this.hdCtx.drawImage(imgs[1]!, half, 0, half, half);
      this.hdCtx.drawImage(imgs[2]!, 0, half, half, half);
      this.hdCtx.drawImage(imgs[3]!, half, half, half, half);
      this.hdTex.needsUpdate = true;
      this.hdUniforms.uHdBounds.value.set(
        cfg.minX + c0 * cfg.tileSize,
        cfg.minZ + r0 * cfg.tileSize,
        cfg.tileSize * 2,
        cfg.tileSize * 2
      );
      this.hdUniforms.uHdReady.value = 1.0;
      if (this.atmo) {
        this.atmo.uHdBounds.value.copy(this.hdUniforms.uHdBounds.value);
        this.atmo.uHdReady.value = 1.0;
      }
      this.currentHdAnchor = key;
      this.hdPendingAnchor = '';
    });
  }

  public setWeatherWetness(wetness: number): void {
    if (this.terrainMat) {
      this.terrainMat.roughness = THREE.MathUtils.lerp(0.94, 0.46, wetness);
    }
  }
}
