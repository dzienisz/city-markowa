import * as THREE from 'three';
import { MarkowaData } from '../types';
import { EngineUniforms } from './light';
import { terrainFragment, terrainVertex } from './shaders';

export function pointInPolygon(x: number, z: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function distSqToSeg(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lsq = dx * dx + dz * dz;
  if (lsq < 1e-6) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lsq));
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
  rampMargin?: number;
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

export class TerrainEngine {
  public readonly group = new THREE.Group();
  public readonly mesh: THREE.Mesh;
  private readonly data: MarkowaData;
  private readonly uniforms: EngineUniforms;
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
  private meshHeights: Float32Array;
  private meshSegs: number;
  private pads: WalkablePad[] = [];
  private ramps: WalkableRamp[] = [];
  private hdCanvas: HTMLCanvasElement;
  private hdCtx: CanvasRenderingContext2D;
  private hdTex: THREE.CanvasTexture;
  private hdCache = new Map<string, HTMLImageElement | 'err'>();
  private currentHdKey = '';
  private pendingHdKey = '';

  constructor(
    data: MarkowaData,
    uniforms: EngineUniforms,
    maxAnisotropy: number,
    isMobile: boolean,
    demBuffer?: ArrayBuffer | null
  ) {
    this.data = data;
    this.uniforms = uniforms;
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
      for (let i = 0; i < q.length; i++) this.demHeights[i] = q[i] * inv;
      this.demCols = e.demCols;
      this.demRows = e.demRows;
    } else {
      this.demCols = e.cols;
      this.demRows = e.rows;
    }

    // Build global base orthophoto canvas (4K desktop, 2K mobile)
    const texSize = isMobile ? 2048 : 4096;
    const baseTex = this.buildBaseOrthoTexture(texSize, maxAnisotropy);
    uniforms.uOrthoBase.value = baseTex;
    uniforms.uOrthoBounds.value.set(
      this.minX,
      this.minZ,
      this.maxX - this.minX,
      this.maxZ - this.minZ
    );

    // Streaming 2x2 HD aerial composite (0.375 m/px!)
    const hdSize = isMobile ? 1024 : 2048;
    this.hdCanvas = document.createElement('canvas');
    this.hdCanvas.width = hdSize;
    this.hdCanvas.height = hdSize;
    this.hdCtx = this.hdCanvas.getContext('2d')!;
    this.hdTex = new THREE.CanvasTexture(this.hdCanvas);
    this.hdTex.colorSpace = THREE.NoColorSpace;
    this.hdTex.anisotropy = Math.min(16, maxAnisotropy);
    this.hdTex.wrapS = THREE.ClampToEdgeWrapping;
    this.hdTex.wrapT = THREE.ClampToEdgeWrapping;
    uniforms.uHdOrtho.value = this.hdTex;

    // Terrain mesh with stream carving & isolated flat landmark terraces
    const segs = isMobile ? 160 : 256;
    this.meshSegs = segs;
    const geom = new THREE.PlaneGeometry(this.maxX - this.minX, this.maxZ - this.minZ, segs, segs);
    geom.rotateX(-Math.PI / 2);
    geom.translate((this.minX + this.maxX) * 0.5, 0, (this.minZ + this.maxZ) * 0.5);

    const pos = geom.attributes.position as THREE.BufferAttribute;
    const insideArr = new Float32Array(pos.count);

    // Spatial hash for Markówka stream gentle bank carve
    const CELL = 40;
    const streamGrid = new Map<string, [number, number, number, number][]>();
    for (const ww of data.waterways) {
      if (ww.w < 2.4) continue;
      for (let i = 1; i < ww.p.length; i++) {
        const [ax, az] = ww.p[i - 1];
        const [bx, bz] = ww.p[i];
        for (let gx = Math.floor((Math.min(ax, bx) - 10) / CELL); gx <= Math.floor((Math.max(ax, bx) + 10) / CELL); gx++) {
          for (let gz = Math.floor((Math.min(az, bz) - 10) / CELL); gz <= Math.floor((Math.max(az, bz) + 10) / CELL); gz++) {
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

    const gradingDefs: { id: string; innerR: number; outerR: number }[] = [
      { id: 'kosciol-sw-doroty', innerR: 20, outerR: 34 },
      { id: 'muzeum-ulmow', innerR: 26, outerR: 56 },
      { id: 'sad-pamieci', innerR: 16, outerR: 40 },
      { id: 'skansen-markowa', innerR: 22, outerR: 44 },
      { id: 'cmentarz-parafialny', innerR: 16, outerR: 36 },
    ];
    const gradingPads = gradingDefs
      .map((def) => {
        const lm = data.landmarks.find((l) => l.id === def.id);
        return lm
          ? { cx: lm.x, cz: lm.z, innerR: def.innerR, outerR: def.outerR, targetY: this.rawHeightAt(lm.x, lm.z) }
          : null;
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);

    this.meshHeights = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      let vy = this.rawHeightAt(vx, vz);
      const inside = this.isInsideMarkowa(vx, vz);
      insideArr[i] = inside ? 1.0 : 0.0;
      if (!inside) {
        vy -= 6.0;
      } else {
        const list = streamGrid.get(`${Math.floor(vx / CELL)},${Math.floor(vz / CELL)}`);
        if (list) {
          let minDSq = 100;
          for (const [ax, az, bx, bz] of list) {
            const dSq = distSqToSeg(vx, vz, ax, az, bx, bz);
            if (dSq < minDSq) minDSq = dSq;
          }
          if (minDSq < 36) vy -= (1 - Math.sqrt(minDSq) / 6) * 0.42;
        }
        let wSum = 0;
        let ySum = 0;
        let maxW = 0;
        for (const pad of gradingPads) {
          const d = Math.hypot(vx - pad.cx, vz - pad.cz);
          if (d < pad.outerR) {
            const t = THREE.MathUtils.clamp((pad.outerR - d) / (pad.outerR - pad.innerR), 0, 1);
            const w = t * t * (3 - 2 * t);
            wSum += w;
            ySum += w * pad.targetY;
            if (w > maxW) maxW = w;
          }
        }
        if (wSum > 0) vy = vy * (1 - maxW) + (ySum / wSum) * maxW;
      }
      pos.setY(i, vy);
      this.meshHeights[i] = vy;
    }

    geom.setAttribute('aInside', new THREE.BufferAttribute(insideArr, 1));
    geom.computeVertexNormals();

    const mat = new THREE.ShaderMaterial({
      vertexShader: terrainVertex,
      fragmentShader: terrainFragment,
      uniforms: uniforms,
    });
    this.mesh = new THREE.Mesh(geom, mat);
    this.group.add(this.mesh);
    this.buildBoundaryLine();
  }

  private rawHeightAt(x: number, z: number): number {
    const u = THREE.MathUtils.clamp((x - this.minX) / (this.maxX - this.minX), 0, 1);
    const v = THREE.MathUtils.clamp((z - this.minZ) / (this.maxZ - this.minZ), 0, 1);
    const cols = this.demHeights ? this.demCols : this.data.elevation.cols;
    const rows = this.demHeights ? this.demRows : this.data.elevation.rows;
    const src = this.demHeights ?? this.data.elevation.values;
    const fx = u * (cols - 1);
    const fz = v * (rows - 1);
    const c0 = Math.floor(fx);
    const r0 = Math.floor(fz);
    const c1 = Math.min(c0 + 1, cols - 1);
    const r1 = Math.min(r0 + 1, rows - 1);
    const tx = fx - c0;
    const tz = fz - r0;
    const h0 = src[r0 * cols + c0] * (1 - tx) + src[r0 * cols + c1] * tx;
    const h1 = src[r1 * cols + c0] * (1 - tx) + src[r1 * cols + c1] * tx;
    return h0 * (1 - tz) + h1 * tz;
  }

  public getHeightAt(x: number, z: number): number {
    const u = THREE.MathUtils.clamp((x - this.minX) / (this.maxX - this.minX), 0, 1);
    const v = THREE.MathUtils.clamp((z - this.minZ) / (this.maxZ - this.minZ), 0, 1);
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
    if (tx + tz <= 1) return h00 + (h10 - h00) * tx + (h01 - h00) * tz;
    return h11 + (h01 - h11) * (1 - tx) + (h10 - h11) * (1 - tz);
  }

  public getSlopeAt(x: number, z: number): [number, number] {
    const eps = 1.5;
    const dx = (this.getHeightAt(x + eps, z) - this.getHeightAt(x - eps, z)) / (eps * 2);
    const dz = (this.getHeightAt(x, z + eps) - this.getHeightAt(x, z - eps)) / (eps * 2);
    return [dx, dz];
  }

  public registerWalkablePad(pad: WalkablePad): void {
    this.pads.push(pad);
  }

  public registerWalkableRamp(ramp: WalkableRamp): void {
    this.ramps.push(ramp);
  }

  public getWalkableHeightAt(x: number, z: number): number {
    let y = this.getHeightAt(x, z);
    for (const pad of this.pads) {
      const m = pad.rampMargin ?? 2.0;
      const dx = Math.max(0, Math.abs(x - pad.cx) - pad.halfW);
      const dz = Math.max(0, Math.abs(z - pad.cz) - pad.halfD);
      if (dx === 0 && dz === 0) {
        if (pad.topY > y) y = pad.topY;
      } else if (dx < m && dz < m) {
        const d = Math.hypot(dx, dz);
        if (d < m) {
          const t = 1 - d / m;
          const ry = y + (pad.topY - y) * (t * t * (3 - 2 * t));
          if (ry > y) y = ry;
        }
      }
    }
    for (const r of this.ramps) {
      const relX = x - r.startX;
      const relZ = z - r.startZ;
      const along = relX * r.dirX + relZ * r.dirZ;
      if (along < -0.45 || along > r.run + 0.45) continue;
      const side = Math.abs(relX * -r.dirZ + relZ * r.dirX);
      if (side > r.halfW) continue;
      const t = THREE.MathUtils.clamp(along / r.run, 0, 1);
      const ry = r.topY + (r.bottomY - r.topY) * t;
      if (ry > y) y = ry;
    }
    return y;
  }

  public getAltitudeMeters(x: number, z: number): number {
    return this.data.meta.minElev + this.getHeightAt(x, z);
  }

  public isInsideMarkowa(x: number, z: number): boolean {
    if (x < this.bMinX || x > this.bMaxX || z < this.bMinZ || z > this.bMaxZ) return false;
    return pointInPolygon(x, z, this.data.boundary);
  }

  public clampToMarkowa(x: number, z: number, margin = 5.0): { x: number; z: number; hitBoundary: boolean } {
    const poly = this.data.boundary;
    const inside = this.isInsideMarkowa(x, z);
    let bestD2 = Infinity;
    let bestX = x;
    let bestZ = z;
    let bestNx = 0;
    let bestNz = 0;

    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const ax = poly[j][0], az = poly[j][1];
      const bx = poly[i][0], bz = poly[i][1];
      const dx = bx - ax, dz = bz - az;
      const lsq = dx * dx + dz * dz;
      const t = lsq > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lsq)) : 0;
      const cx = ax + t * dx, cz = az + t * dz;
      const d2 = (x - cx) ** 2 + (z - cz) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestX = cx;
        bestZ = cz;
        const len = Math.sqrt(lsq) || 1;
        bestNx = -dz / len;
        bestNz = dx / len;
      }
    }

    if (inside && Math.sqrt(bestD2) >= margin) return { x, z, hitBoundary: false };
    if (!pointInPolygon(bestX + bestNx * 2, bestZ + bestNz * 2, poly)) {
      bestNx = -bestNx;
      bestNz = -bestNz;
    }
    const nx = bestX + bestNx * (margin + 0.5);
    const nz = bestZ + bestNz * (margin + 0.5);
    if (pointInPolygon(nx, nz, poly)) return { x: nx, z: nz, hitBoundary: true };
    const len = Math.hypot(bestX, bestZ) || 1;
    return { x: bestX - (bestX / len) * (margin + 2), z: bestZ - (bestZ / len) * (margin + 2), hitBoundary: true };
  }

  private buildBaseOrthoTexture(size: number, maxAnisotropy: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#6f8552';
    ctx.fillRect(0, 0, size, size);

    const w = this.maxX - this.minX;
    const h = this.maxZ - this.minZ;
    const toX = (x: number) => ((x - this.minX) / w) * size;
    const toY = (z: number) => ((z - this.minZ) / h) * size;
    const pal: Record<string, string> = {
      farmland: '#8b9358',
      meadow: '#6a8b4c',
      grass: '#6b914f',
      residential: '#7a8a5d',
      orchard: '#5d8144',
      forest: '#3d5836',
      water: '#36657c',
    };
    for (const lu of this.data.landuses) {
      if (lu.p.length < 3) continue;
      ctx.fillStyle = pal[lu.k] || '#738850';
      ctx.beginPath();
      lu.p.forEach(([px, pz], i) => (i === 0 ? ctx.moveTo(toX(px), toY(pz)) : ctx.lineTo(toX(px), toY(pz))));
      ctx.closePath();
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = Math.min(16, maxAnisotropy);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;

    const half = size / 2;
    const defs = [
      { url: '/data/ortho_0_0.webp', dx: 0, dy: 0 },
      { url: '/data/ortho_1_0.webp', dx: half, dy: 0 },
      { url: '/data/ortho_0_1.webp', dx: 0, dy: half },
      { url: '/data/ortho_1_1.webp', dx: half, dy: half },
    ];
    Promise.all(
      defs.map(
        (td) =>
          new Promise<{ img: HTMLImageElement; dx: number; dy: number }>((res, rej) => {
            const img = new Image();
            img.onload = () => res({ img, dx: td.dx, dy: td.dy });
            img.onerror = rej;
            img.src = td.url;
          })
      )
    )
      .then((tiles) => {
        ctx.save();
        ctx.filter = 'saturate(0.94) contrast(1.03)';
        for (const t of tiles) ctx.drawImage(t.img, t.dx, t.dy, half, half);
        ctx.restore();
        tex.needsUpdate = true;
      })
      .catch(() => {});

    return tex;
  }

  private buildBoundaryLine(): void {
    const poly = this.data.boundary;
    if (poly.length < 3) return;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < poly.length; i++) {
      const [ax, az] = poly[i];
      const [bx, bz] = poly[(i + 1) % poly.length];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 28));
      for (let s = 0; s < steps; s++) {
        const px = ax + ((bx - ax) * s) / steps;
        const pz = az + ((bz - az) * s) / steps;
        pts.push(new THREE.Vector3(px, this.getHeightAt(px, pz) + 0.55, pz));
      }
    }
    const geom = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: 0xe9b44c, transparent: true, opacity: 0.48 });
    this.group.add(new THREE.LineLoop(geom, mat));
  }

  public updateHdOrtho(worldX: number, worldZ: number): void {
    const cfg = this.data.hdOrtho;
    if (!cfg) return;
    const c0 = Math.max(0, Math.min(cfg.cols - 2, Math.floor((worldX - cfg.minX) / cfg.tileSize - 0.5)));
    const r0 = Math.max(0, Math.min(cfg.rows - 2, Math.floor((worldZ - cfg.minZ) / cfg.tileSize - 0.5)));
    const key = `${c0},${r0}`;
    if (key === this.currentHdKey || key === this.pendingHdKey) return;
    this.pendingHdKey = key;

    const needed: [number, number][] = [
      [c0, r0], [c0 + 1, r0], [c0, r0 + 1], [c0 + 1, r0 + 1],
    ];
    const load = (c: number, r: number): Promise<HTMLImageElement | null> => {
      const tk = `${c}_${r}`;
      const hit = this.hdCache.get(tk);
      if (hit instanceof HTMLImageElement) return Promise.resolve(hit);
      if (hit === 'err') return Promise.resolve(null);
      return new Promise((res) => {
        const img = new Image();
        img.onload = () => { this.hdCache.set(tk, img); res(img); };
        img.onerror = () => { this.hdCache.set(tk, 'err'); res(null); };
        img.src = `/data/ortho_hd/hd_${tk}.webp`;
      });
    };

    Promise.all(needed.map(([c, r]) => load(c, r))).then((imgs) => {
      if (this.pendingHdKey !== key) return;
      if (imgs.some((im) => im === null)) {
        this.pendingHdKey = '';
        return;
      }
      const half = this.hdCanvas.width * 0.5;
      this.hdCtx.clearRect(0, 0, this.hdCanvas.width, this.hdCanvas.height);
      this.hdCtx.drawImage(imgs[0]!, 0, 0, half, half);
      this.hdCtx.drawImage(imgs[1]!, half, 0, half, half);
      this.hdCtx.drawImage(imgs[2]!, 0, half, half, half);
      this.hdCtx.drawImage(imgs[3]!, half, half, half, half);
      this.hdTex.needsUpdate = true;
      this.uniforms.uHdBounds.value.set(
        cfg.minX + c0 * cfg.tileSize,
        cfg.minZ + r0 * cfg.tileSize,
        cfg.tileSize * 2,
        cfg.tileSize * 2
      );
      this.uniforms.uHdReady.value = 1.0;
      this.currentHdKey = key;
      this.pendingHdKey = '';
    });
  }
}
