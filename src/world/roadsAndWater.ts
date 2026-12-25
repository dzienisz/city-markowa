import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MarkowaData, RoadKind } from '../types';
import { TerrainSystem } from './terrain';
import { createStoneWallPBR, loadAsphaltPBRMaps, loadSidewalkPBR } from './textures';
import {
  ATMO_NOISE_GLSL,
  ATMO_ORTHO_GLSL,
  ATMO_SUNMAP_GLSL,
  bindSharedUniforms,
  SharedAtmosphereUniforms,
} from './atmosphere';

export interface CrosswalkAnchor {
  x: number;
  z: number;
  angle: number;
  roadWidth: number;
  label: string;
}

function buildAsphaltTexture(dashedCenter: boolean, warmBase: string): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;

  const drawMarkings = () => {
    if (!dashedCenter) return;
    // Polish P-7b edge lines
    ctx.fillStyle = 'rgba(242, 242, 234, 0.78)';
    ctx.fillRect(18, 0, 8, S);
    ctx.fillRect(S - 26, 0, 8, S);

    // Polish P-1a dashed centerline
    ctx.fillStyle = 'rgba(248, 248, 240, 0.88)';
    for (let y = 24; y < S; y += 128) {
      ctx.fillRect(S * 0.5 - 4, y, 8, 68);
    }
  };

  ctx.fillStyle = warmBase;
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 3600; i++) {
    const x = (i * 73) % S;
    const y = (i * 139) % S;
    const v = 38 + ((i * 29) % 38);
    ctx.fillStyle = `rgba(${v}, ${v + 2}, ${v + 4}, 0.25)`;
    ctx.fillRect(x, y, 2, 2);
  }
  drawMarkings();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;

  const img = new Image();
  img.onload = () => {
    ctx.save();
    ctx.drawImage(img, 0, 0, S, S);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = warmBase === '#393e45' ? '#92979e' : '#a8a298';
    ctx.fillRect(0, 0, S, S);
    ctx.restore();
    drawMarkings();
    tex.needsUpdate = true;
  };
  img.src = '/textures/road_asphalt_diff.webp';

  return tex;
}

function buildWaterTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = 256;
  b.height = 256;
  const bctx = b.getContext('2d')!;

  ctx.fillStyle = '#235e80';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 160; i++) {
    const x = (i * 59) % 256;
    const y = (i * 83) % 256;
    const w = 18 + (i % 26);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(135, 208, 242, 0.22)' : 'rgba(16, 48, 70, 0.22)';
    ctx.fillRect(x, y, w, 3);
    bctx.fillStyle = i % 2 === 0 ? '#bcbcbc' : '#4a4a4a';
    bctx.fillRect(x, y, w, 3);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap };
}

interface ExcludeBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function computeMiterNormal(pts: [number, number][], i: number): [number, number] {
  const curr = pts[i];
  let tx = 0;
  let tz = 0;
  if (i > 0) {
    const dx = curr[0] - pts[i - 1][0];
    const dz = curr[1] - pts[i - 1][1];
    const len = Math.hypot(dx, dz);
    if (len > 1e-4) {
      tx += dx / len;
      tz += dz / len;
    }
  }
  if (i < pts.length - 1) {
    const dx = pts[i + 1][0] - curr[0];
    const dz = pts[i + 1][1] - curr[1];
    const len = Math.hypot(dx, dz);
    if (len > 1e-4) {
      tx += dx / len;
      tz += dz / len;
    }
  }
  const tLen = Math.hypot(tx, tz) || 1;
  return [-tz / tLen, tx / tLen];
}

function clipPolylineOutsideBoxes(
  rawPts: [number, number][],
  boxes: ExcludeBox[],
  step = 2.5
): [number, number][][] {
  if (boxes.length === 0 || rawPts.length < 2) return [rawPts];
  const pts = resamplePolyline(rawPts, step);
  const chunks: [number, number][][] = [];
  let curr: [number, number][] = [];
  for (const pt of pts) {
    const inside = boxes.some(
      (b) => pt[0] >= b.minX && pt[0] <= b.maxX && pt[1] >= b.minZ && pt[1] <= b.maxZ
    );
    if (!inside) {
      curr.push(pt);
    } else if (curr.length >= 2) {
      chunks.push(curr);
      curr = [];
    } else {
      curr = [];
    }
  }
  if (curr.length >= 2) chunks.push(curr);
  return chunks;
}

function buildRibbonGeometry(
  polylines: { p: [number, number][]; w: number }[],
  terrain: TerrainSystem,
  yOffset: number,
  maxSegLen = 8,
  uvScaleV = 12,
  uvScaleU = 1,
  withSkirts = true,
  threeLaneDeck = false
): THREE.BufferGeometry | null {
  const geoms: THREE.BufferGeometry[] = [];

  for (const line of polylines) {
    if (line.p.length < 2) continue;
    const pts = resamplePolyline(line.p, maxSegLen);
    const halfW = line.w * 0.5;
    const pos: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    let distAcc = 0;

    const vertsPerRow = !withSkirts ? 2 : threeLaneDeck ? 5 : 4;
    const skirtExtra = threeLaneDeck ? 0.28 : 0.2;
    const skirtDrop = threeLaneDeck ? 0.25 : 0.22;

    for (let i = 0; i < pts.length; i++) {
      const [px, pz] = pts[i];
      if (i > 0) {
        distAcc += Math.hypot(px - pts[i - 1][0], pz - pts[i - 1][1]);
      }
      const [nx, nz] = computeMiterNormal(pts, i);
      const lx = px - nx * halfW;
      const lz = pz - nz * halfW;
      const rx = px + nx * halfW;
      const rz = pz + nz * halfW;

      const hL = terrain.getHeightAt(lx, lz);
      const hR = terrain.getHeightAt(rx, rz);
      const vUv = distAcc / uvScaleV;

      if (!withSkirts) {
        pos.push(lx, hL + yOffset, lz);
        pos.push(rx, hR + yOffset, rz);
        uvs.push(0, vUv, uvScaleU, vUv);
      } else if (threeLaneDeck) {
        const hC = terrain.getHeightAt(px, pz);
        const yC = Math.max(hC, (hL + hR) * 0.5) + yOffset + 0.015;
        const lSkX = px - nx * (halfW + skirtExtra);
        const lSkZ = pz - nz * (halfW + skirtExtra);
        const rSkX = px + nx * (halfW + skirtExtra);
        const rSkZ = pz + nz * (halfW + skirtExtra);
        pos.push(
          lSkX, hL - skirtDrop, lSkZ,
          lx, hL + yOffset, lz,
          px, yC, pz,
          rx, hR + yOffset, rz,
          rSkX, hR - skirtDrop, rSkZ
        );
        uvs.push(0, vUv, 0, vUv, uvScaleU * 0.5, vUv, uvScaleU, vUv, uvScaleU, vUv);
      } else {
        const lSkX = px - nx * (halfW + skirtExtra);
        const lSkZ = pz - nz * (halfW + skirtExtra);
        const rSkX = px + nx * (halfW + skirtExtra);
        const rSkZ = pz + nz * (halfW + skirtExtra);
        pos.push(
          lSkX, hL - skirtDrop, lSkZ,
          lx, hL + yOffset, lz,
          rx, hR + yOffset, rz,
          rSkX, hR - skirtDrop, rSkZ
        );
        uvs.push(0, vUv, 0, vUv, uvScaleU, vUv, uvScaleU, vUv);
      }

      if (i < pts.length - 1) {
        const b = i * vertsPerRow;
        const nb = (i + 1) * vertsPerRow;
        for (let k = 0; k < vertsPerRow - 1; k++) {
          idx.push(b + k, b + k + 1, nb + k);
          idx.push(b + k + 1, nb + k + 1, nb + k);
        }
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    geoms.push(g);
  }

  if (geoms.length === 0) return null;
  const merged = mergeGeometries(geoms, false);
  geoms.forEach((g) => g.dispose());
  return merged;
}

function resamplePolyline(pts: [number, number][], maxStep = 4.0): [number, number][] {
  if (pts.length < 2) return pts;
  const out: [number, number][] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const d = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(d / maxStep));
    for (let s = 1; s <= n; s++) {
      const t = s / n;
      out.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
  }
  return out;
}

function closestPointOnSegmentSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): { x: number; z: number; distSq: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) {
    return { x: ax, z: az, distSq: (px - ax) ** 2 + (pz - az) ** 2 };
  }
  let t = ((px - ax) * dx + (pz - az) * dz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + t * dx;
  const cz = az + t * dz;
  return { x: cx, z: cz, distSq: (px - cx) ** 2 + (pz - cz) ** 2 };
}

function offsetPolyline(
  rawPts: [number, number][],
  offsetMeters: number,
  terrain: TerrainSystem,
  maxRadiusFromCenter: number,
  junctionCutouts: [number, number][] = [],
  cutoutRadius = 6.2
): [number, number][][] {
  const pts = junctionCutouts.length > 0 ? resamplePolyline(rawPts, 4.0) : rawPts;
  const cutR2 = cutoutRadius * cutoutRadius;
  const chunks: [number, number][][] = [];
  let curr: [number, number][] = [];

  for (let i = 0; i < pts.length; i++) {
    const [px, pz] = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const ox = px + nx * offsetMeters;
    const oz = pz + nz * offsetMeters;

    let nearJunction = false;
    if (junctionCutouts.length > 0) {
      for (let j = 0; j < junctionCutouts.length; j++) {
        const [jx, jz] = junctionCutouts[j];
        if ((ox - jx) ** 2 + (oz - jz) ** 2 < cutR2) {
          nearJunction = true;
          break;
        }
      }
    }

    if (
      !nearJunction &&
      Math.hypot(ox, oz) <= maxRadiusFromCenter &&
      terrain.isInsideMarkowa(ox, oz)
    ) {
      curr.push([ox, oz]);
    } else if (curr.length >= 2) {
      chunks.push(curr);
      curr = [];
    } else {
      curr = [];
    }
  }
  if (curr.length >= 2) chunks.push(curr);
  return chunks;
}

function buildExtrudedSidewalkParts(
  polylines: { p: [number, number][]; w: number }[],
  terrain: TerrainSystem,
  withCurbs: boolean
): {
  pavers: THREE.BufferGeometry | null;
  curbs: THREE.BufferGeometry | null;
} {
  const paverGeoms: THREE.BufferGeometry[] = [];
  const curbGeoms: THREE.BufferGeometry[] = [];

  for (const line of polylines) {
    if (line.p.length < 2) continue;

    const pts = resamplePolyline(line.p, 4.0);
    const halfW = line.w * 0.5;
    const pPos: number[] = [];
    const pUv: number[] = [];
    const pIdx: number[] = [];

    const cPos: number[] = [];
    const cUv: number[] = [];
    const cIdx: number[] = [];

    let distAcc = 0;
    const topY = 0.22;
    const curbTopY = 0.24;

    for (let i = 0; i < pts.length; i++) {
      const [px, pz] = pts[i];
      if (i > 0) distAcc += Math.hypot(px - pts[i - 1][0], pz - pts[i - 1][1]);
      const [nx, nz] = computeMiterNormal(pts, i);

      const lx = px - nx * halfW;
      const lz = pz - nz * halfW;
      const rx = px + nx * halfW;
      const rz = pz + nz * halfW;
      const hL = terrain.getHeightAt(lx, lz);
      const hR = terrain.getHeightAt(rx, rz);
      const baseL = hL - 0.35;
      const baseR = hR - 0.35;
      const vUv = distAcc / 2.6;

      // Top paver deck with independent left/right heights + deep ground-sunk skirts
      pPos.push(
        lx, hL + topY, lz,
        rx, hR + topY, rz,
        px + nx * (halfW + 0.08), baseR, pz + nz * (halfW + 0.08),
        px - nx * (halfW + 0.08), baseL, pz - nz * (halfW + 0.08)
      );
      pUv.push(0, vUv, 1, vUv, 1.05, vUv, -0.05, vUv);

      if (i < pts.length - 1) {
        const b = i * 4;
        const nb = (i + 1) * 4;
        // Top surface
        pIdx.push(b, b + 1, nb, b + 1, nb + 1, nb);
        // Right side skirt
        pIdx.push(b + 1, b + 2, nb + 1, b + 2, nb + 2, nb + 1);
        // Left side skirt
        pIdx.push(b + 3, b, nb + 3, b, nb, nb + 3);
      }

      // Solid start & end caps so driveway cutouts look like finished concrete ends
      if (i === 0) {
        pIdx.push(0, 3, 2, 0, 2, 1);
      }
      if (i === pts.length - 1) {
        const b = i * 4;
        pIdx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }

      if (withCurbs) {
        // Raised concrete curb along inner edge (-halfW) and outer edging (+halfW)
        const cIn0 = -halfW - 0.16;
        const cIn1 = -halfW;
        cPos.push(
          px + nx * cIn0, baseL, pz + nz * cIn0,
          px + nx * cIn0, hL + curbTopY, pz + nz * cIn0,
          px + nx * cIn1, hL + curbTopY, pz + nz * cIn1,
          px + nx * halfW, hR + curbTopY, pz + nz * halfW,
          px + nx * (halfW + 0.1), hR + curbTopY, pz + nz * (halfW + 0.1),
          px + nx * (halfW + 0.12), baseR, pz + nz * (halfW + 0.12)
        );
        cUv.push(0, vUv, 0.3, vUv, 0.6, vUv, 0, vUv, 0.3, vUv, 0.5, vUv);
        if (i < pts.length - 1) {
          const b = i * 6;
          const nb = (i + 1) * 6;
          // Inner curb vertical face & top
          cIdx.push(b, b + 1, nb, b + 1, nb + 1, nb);
          cIdx.push(b + 1, b + 2, nb + 1, b + 2, nb + 2, nb + 1);
          // Outer edging top & vertical face
          cIdx.push(b + 3, b + 4, nb + 3, b + 4, nb + 4, nb + 3);
          cIdx.push(b + 4, b + 5, nb + 4, b + 5, nb + 5, nb + 4);
        }
      }
    }

    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pPos, 3));
    pg.setAttribute('uv', new THREE.Float32BufferAttribute(pUv, 2));
    pg.setIndex(pIdx);
    pg.computeVertexNormals();
    paverGeoms.push(pg);

    if (withCurbs && cPos.length > 0) {
      const cg = new THREE.BufferGeometry();
      cg.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
      cg.setAttribute('uv', new THREE.Float32BufferAttribute(cUv, 2));
      cg.setIndex(cIdx);
      cg.computeVertexNormals();
      curbGeoms.push(cg);
    }
  }

  const pavers = paverGeoms.length > 0 ? mergeGeometries(paverGeoms, false) : null;
  paverGeoms.forEach((g) => g.dispose());
  const curbs = curbGeoms.length > 0 ? mergeGeometries(curbGeoms, false) : null;
  curbGeoms.forEach((g) => g.dispose());
  return { pavers, curbs };
}

function segmentIntersect2D(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number
): [number, number] | null {
  const rX = bx - ax;
  const rZ = bz - az;
  const sX = dx - cx;
  const sZ = dz - cz;
  const denom = rX * sZ - rZ * sX;
  if (Math.abs(denom) < 1e-6) return null;
  const qpx = cx - ax;
  const qpz = cz - az;
  const t = (qpx * sZ - qpz * sX) / denom;
  const u = (qpx * rZ - qpz * rX) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return [ax + t * rX, az + t * rZ];
  }
  return null;
}

interface SurfaceSeg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  halfW: number;
  lift: number;
}

interface BridgeDeck {
  x: number;
  z: number;
  radius: number;
  lift: number;
}

export class RoadsAndWaterSystem {
  public readonly group = new THREE.Group();
  public readonly crosswalks: CrosswalkAnchor[] = [];
  private readonly waterMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly roadMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly roadBaseRoughness: number[] = [];
  private readonly surfaceCell = 28;
  private readonly surfaceGrid = new Map<string, SurfaceSeg[]>();
  private readonly bridgesList: BridgeDeck[] = [];
  private readonly excludeBoxes: ExcludeBox[] = [];
  private readonly atmo?: SharedAtmosphereUniforms;
  private lampMat: THREE.MeshStandardMaterial | null = null;
  private lampLights: THREE.PointLight[] = [];

  private addSurfacePolyline(pts: [number, number][], halfW: number, lift: number): void {
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1];
      const [bx, bz] = pts[i];
      const seg: SurfaceSeg = { ax, az, bx, bz, halfW, lift };
      const pad = halfW + 1.0;
      const x0 = Math.floor((Math.min(ax, bx) - pad) / this.surfaceCell);
      const x1 = Math.floor((Math.max(ax, bx) + pad) / this.surfaceCell);
      const z0 = Math.floor((Math.min(az, bz) - pad) / this.surfaceCell);
      const z1 = Math.floor((Math.max(az, bz) + pad) / this.surfaceCell);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gz = z0; gz <= z1; gz++) {
          const key = `${gx},${gz}`;
          let arr = this.surfaceGrid.get(key);
          if (!arr) {
            arr = [];
            this.surfaceGrid.set(key, arr);
          }
          arr.push(seg);
        }
      }
    }
  }

  public getSurfaceLiftAt(x: number, z: number): number {
    let best = 0;
    for (let i = 0; i < this.bridgesList.length; i++) {
      const br = this.bridgesList[i];
      const dx = x - br.x;
      const dz = z - br.z;
      if (dx * dx + dz * dz <= br.radius * br.radius && br.lift > best) {
        best = br.lift;
      }
    }
    const gx = Math.floor(x / this.surfaceCell);
    const gz = Math.floor(z / this.surfaceCell);
    for (let ix = gx - 1; ix <= gx + 1; ix++) {
      for (let iz = gz - 1; iz <= gz + 1; iz++) {
        const list = this.surfaceGrid.get(`${ix},${iz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const s = list[i];
          if (s.lift <= best) continue;
          const res = closestPointOnSegmentSq(x, z, s.ax, s.az, s.bx, s.bz);
          if (res.distSq <= s.halfW * s.halfW) {
            best = s.lift;
          }
        }
      }
    }
    return best;
  }

  constructor(
    data: MarkowaData,
    terrain: TerrainSystem,
    atmo?: SharedAtmosphereUniforms
  ) {
    this.atmo = atmo;
    // Exclude landmark terraces so OSM paths & park walkways stop cleanly at plaza edges
    const mus = data.landmarks.find((l) => l.id === 'muzeum-ulmow');
    if (mus) {
      this.excludeBoxes.push({
        minX: mus.x - 20.5,
        maxX: mus.x + 24.5,
        minZ: mus.z - 15.0,
        maxZ: mus.z + 21.0,
      });
    }
    const ch = data.landmarks.find((l) => l.id === 'kosciol-sw-doroty');
    if (ch) {
      this.excludeBoxes.push({
        minX: ch.x - 10.8,
        maxX: ch.x + 10.8,
        minZ: ch.z - 18.0,
        maxZ: ch.z + 18.2,
      });
    }

    this.buildRoads(data, terrain);
    this.buildSidewalks(data, terrain);
    this.buildCrosswalks(data, terrain);
    this.buildWaterways(data, terrain);
    this.buildBridges(data, terrain);
    this.buildStreetlamps(data, terrain);
    this.buildUtilityPoles(data, terrain);
  }

  private buildRoads(data: MarkowaData, terrain: TerrainSystem): void {
    const groups: Record<RoadKind, { p: [number, number][]; w: number }[]> = {
      main: [],
      local: [],
      service: [],
      path: [],
    };
    for (const r of data.roads) {
      if (r.k === 'path') {
        const clipped = clipPolylineOutsideBoxes(r.p, this.excludeBoxes, 2.5);
        for (const ch of clipped) {
          groups.path.push({ p: ch, w: r.w });
        }
      } else {
        groups[r.k].push({ p: r.p, w: r.w });
      }
    }

    const asphaltMaps = loadAsphaltPBRMaps();

    const specs: {
      kind: RoadKind;
      yOffset: number;
      dashed: boolean;
      color: string;
      roughness: number;
      polyOffset: number;
      usePbr: boolean;
      maxSegLen: number;
      threeLane: boolean;
    }[] = [
      { kind: 'path', yOffset: 0.06, dashed: false, color: '#9c9689', roughness: 0.94, polyOffset: -1, usePbr: false, maxSegLen: 5.0, threeLane: false },
      { kind: 'service', yOffset: 0.1, dashed: false, color: '#7e7b72', roughness: 0.92, polyOffset: -2, usePbr: true, maxSegLen: 5.0, threeLane: false },
      { kind: 'local', yOffset: 0.14, dashed: false, color: '#5c6066', roughness: 0.88, polyOffset: -3, usePbr: true, maxSegLen: 4.0, threeLane: true },
      { kind: 'main', yOffset: 0.17, dashed: true, color: '#393e45', roughness: 0.84, polyOffset: -4, usePbr: true, maxSegLen: 4.0, threeLane: true },
    ];

    for (const s of specs) {
      const lift = s.yOffset + 0.01;
      for (const r of groups[s.kind]) {
        this.addSurfacePolyline(r.p, r.w * 0.5, lift);
      }
      const geom = buildRibbonGeometry(
        groups[s.kind],
        terrain,
        s.yOffset,
        s.maxSegLen,
        10,
        1,
        true,
        s.threeLane
      );
      if (!geom) continue;
      const tex = buildAsphaltTexture(s.dashed, s.color);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        normalMap: s.usePbr ? asphaltMaps.normalMap : null,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: s.usePbr ? asphaltMaps.roughnessMap : null,
        roughness: s.roughness,
        metalness: 0.04,
        polygonOffset: true,
        polygonOffsetFactor: s.polyOffset,
        polygonOffsetUnits: s.polyOffset,
      });

      if (this.atmo) {
        const atmoRef = this.atmo;
        const isPath = s.kind === 'path';
        const isMain = s.kind === 'main';
        mat.customProgramCacheKey = () =>
          isPath ? 'oc-road-path-v1' : 'oc-road-asphalt-v1';
        mat.onBeforeCompile = (shader) => {
          bindSharedUniforms(shader.uniforms, atmoRef, {
            sunMap: true,
            ortho: true,
          });
          if (!isPath) {
            shader.uniforms.uRoadIsMain = { value: isMain ? 1.0 : 0.0 };
            shader.uniforms.uRoadEdgeBlend = {
              value: s.kind === 'service' ? 0.58 : s.kind === 'local' ? 0.24 : 0.0,
            };
            shader.uniforms.uRoadLift = {
              value: s.kind === 'service' ? 1.48 : s.kind === 'local' ? 1.18 : 1.0,
            };
          }
          shader.vertexShader = shader.vertexShader
            .replace(
              '#include <common>',
              `#include <common>
varying vec3 vAtmoWorldPos;
varying vec3 vAtmoWorldNorm;
varying vec2 vRoadUv;`
            )
            .replace(
              '#include <worldpos_vertex>',
              `#include <worldpos_vertex>
vAtmoWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vAtmoWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
vRoadUv = uv;`
            );

          if (isPath) {
            shader.fragmentShader = shader.fragmentShader
              .replace(
                '#include <common>',
                `#include <common>
uniform float uWetness;
varying vec3 vAtmoWorldPos;
varying vec3 vAtmoWorldNorm;
varying vec2 vRoadUv;
${ATMO_NOISE_GLSL}
${ATMO_ORTHO_GLSL}
${ATMO_SUNMAP_GLSL}`
              )
              .replace(
                '#include <map_fragment>',
                `#include <map_fragment>
float camDP = length(vAtmoWorldPos - cameraPosition);
float closeP = 1.0 - smoothstep(20.0, 95.0, camDP);
float pebble = (atmoNoise2(vAtmoWorldPos.xz * 7.5) - 0.5) * 0.16 * closeP;
float patchN = (atmoNoise2(vAtmoWorldPos.xz * 0.35) - 0.5) * 0.12;
vec3 gravel = vec3(0.64, 0.62, 0.57) * (1.0 + pebble + patchN);
// Softly blend outer 16% edges of park walkways into the real ground ortho!
vec3 groundCol = sampleAerialOrtho(vAtmoWorldPos.xz);
float edgeBlend = smoothstep(0.34, 0.50, abs(vRoadUv.x - 0.5));
diffuseColor.rgb = mix(gravel, groundCol * 1.02, edgeBlend * 0.72);
float vShadP = sampleVillageShadowFactor(vAtmoWorldPos, normalize(vAtmoWorldNorm));
diffuseColor.rgb *= mix(vec3(0.72, 0.76, 0.84), vec3(1.0), vShadP);`
              );
          } else {
            shader.fragmentShader = shader.fragmentShader
              .replace(
                '#include <common>',
                `#include <common>
uniform float uNight;
uniform float uWetness;
uniform float uRoadIsMain;
uniform float uRoadEdgeBlend;
uniform float uRoadLift;
varying vec3 vAtmoWorldPos;
varying vec3 vAtmoWorldNorm;
varying vec2 vRoadUv;
${ATMO_NOISE_GLSL}
${ATMO_ORTHO_GLSL}
${ATMO_SUNMAP_GLSL}`
              )
              .replace(
                '#include <map_fragment>',
                `#include <map_fragment>
float camDR = length(vAtmoWorldPos - cameraPosition);
float closeR = 1.0 - smoothstep(22.0, 90.0, camDR);
// Two-scale mineral asphalt grain (OpenCities streetFragment)
float grainR = (atmoNoise2(vAtmoWorldPos.xz * 8.5) - 0.5) * 0.12 * closeR + (atmoNoise2(vAtmoWorldPos.xz * 0.4) - 0.5) * 0.10;
diffuseColor.rgb *= (1.0 + grainR) * uRoadLift;
// Gutter / curb edge darkening on main road only
float edgeOff = abs(vRoadUv.x - 0.5);
if (uRoadIsMain > 0.5) {
  diffuseColor.rgb *= 1.0 - 0.24 * smoothstep(0.36, 0.495, edgeOff);
  float track = exp(-pow((edgeOff - 0.21) * 9.0, 2.0));
  diffuseColor.rgb *= 1.0 - 0.09 * track;
}
// Slight wear on painted white markings so lines feel lived-in
float rLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
if (rLum > 0.52 && uRoadIsMain > 0.5) {
  float wear = 0.78 + 0.22 * atmoNoise2(vAtmoWorldPos.xz * 2.6);
  diffuseColor.rgb *= wear;
}
// Softly blend outer edges of service driveways & local roads into underlying aerial ortho
if (uRoadEdgeBlend > 0.01) {
  vec3 roadGround = sampleAerialOrtho(vAtmoWorldPos.xz);
  float edgeMask = smoothstep(0.30, 0.50, edgeOff);
  diffuseColor.rgb = mix(diffuseColor.rgb, roadGround * 1.02, edgeMask * uRoadEdgeBlend);
}
// Warm pools of streetlamp light along DW 881 at night
if (uRoadIsMain > 0.5 && uNight > 0.01) {
  diffuseColor.rgb += diffuseColor.rgb * uNight * vec3(0.65, 0.42, 0.18) * (0.52 + 0.48 * cos(vRoadUv.y * 1.32));
}
float vShadR = sampleVillageShadowFactor(vAtmoWorldPos, normalize(vAtmoWorldNorm));
diffuseColor.rgb *= mix(vec3(0.68, 0.72, 0.80), vec3(1.0), vShadR);`
              )
              .replace(
                '#include <roughnessmap_fragment>',
                `#include <roughnessmap_fragment>
if (uWetness > 0.05) {
  float puddle = smoothstep(0.42, 0.68, atmoNoise2(vAtmoWorldPos.xz * 0.28));
  roughnessFactor = mix(roughnessFactor, 0.14, puddle * uWetness);
}`
              );
          }
        };
      }

      this.roadMaterials.push(mat);
      this.roadBaseRoughness.push(s.roughness);
      const mesh = new THREE.Mesh(geom, mat);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  private buildSidewalks(data: MarkowaData, terrain: TerrainSystem): void {
    const roadSidewalks: { p: [number, number][]; w: number }[] = [];
    const independentPaths: { p: [number, number][]; w: number }[] = [];

    // 1. Official GUGiK BDOT10k + OSM pedestrian paths clipped outside landmark terraces
    if (data.sidewalks) {
      for (const sw of data.sidewalks) {
        if (sw.p.length >= 2) {
          const clipped = clipPolylineOutsideBoxes(sw.p, this.excludeBoxes, 2.5);
          for (const ch of clipped) {
            independentPaths.push({ p: ch, w: sw.w || 2.0 });
          }
        }
      }
    }

    // 2. Collect local/service road junctions & crossings within 14 m of DW 881
    //    so sidewalks & curbs break cleanly at driveways and side streets.
    const mainRoads = data.roads.filter((r) => r.k === 'main' && r.p.length >= 2);
    const sideRoads = data.roads.filter(
      (r) => (r.k === 'local' || r.k === 'service') && r.p.length >= 2
    );
    const junctionPts: [number, number][] = [];
    const pushJunction = (jx: number, jz: number) => {
      for (const [ex, ez] of junctionPts) {
        if ((ex - jx) ** 2 + (ez - jz) ** 2 < 25) return;
      }
      junctionPts.push([jx, jz]);
    };

    const nearThreshSq = 14 * 14;
    for (const sr of sideRoads) {
      const endpoints: [number, number][] = [sr.p[0], sr.p[sr.p.length - 1]];
      for (const [epx, epz] of endpoints) {
        if (Math.hypot(epx, epz) > 1800) continue;
        for (const mr of mainRoads) {
          for (let i = 1; i < mr.p.length; i++) {
            const [ax, az] = mr.p[i - 1];
            const [bx, bz] = mr.p[i];
            const c = closestPointOnSegmentSq(epx, epz, ax, az, bx, bz);
            if (c.distSq <= nearThreshSq) {
              pushJunction(epx, epz);
              break;
            }
          }
        }
      }
      for (let j = 1; j < sr.p.length; j++) {
        const [cx, cz] = sr.p[j - 1];
        const [dx, dz] = sr.p[j];
        if (Math.hypot(cx, cz) > 1800 && Math.hypot(dx, dz) > 1800) continue;
        for (const mr of mainRoads) {
          for (let i = 1; i < mr.p.length; i++) {
            const [ax, az] = mr.p[i - 1];
            const [bx, bz] = mr.p[i];
            const hit = segmentIntersect2D(ax, az, bx, bz, cx, cz, dx, dz);
            if (hit) pushJunction(hit[0], hit[1]);
          }
        }
      }
    }

    // 3. Prominent 3D raised cobblestone sidewalks with vertical concrete curbs along DW 881
    for (const r of mainRoads) {
      const halfRoad = r.w * 0.5;
      // Right-hand sidewalk + curb up to 1750m; both sides through dense Centrum (< 950m)
      const rightSidewalks = offsetPolyline(r.p, halfRoad + 1.18, terrain, 1750, junctionPts, 6.2);
      for (const ch of rightSidewalks) {
        roadSidewalks.push({ p: ch, w: 2.0 });
      }
      const leftSidewalks = offsetPolyline(r.p, -(halfRoad + 1.18), terrain, 950, junctionPts, 6.2);
      for (const ch of leftSidewalks) {
        // Flip vertex order so inner curb always faces the road edge
        roadSidewalks.push({ p: [...ch].reverse(), w: 1.9 });
      }
    }

    for (const sw of roadSidewalks) {
      this.addSurfacePolyline(sw.p, sw.w * 0.5 + 0.16, 0.23);
    }
    for (const sw of independentPaths) {
      this.addSurfacePolyline(sw.p, sw.w * 0.5 + 0.1, 0.08);
    }

    const mainBuilt = buildExtrudedSidewalkParts(roadSidewalks, terrain, true);
    // Render OSM park/pedestrian footpaths as flush terrain-hugging ribbons (no 30cm walls!)
    const indepRibbon = buildRibbonGeometry(
      independentPaths,
      terrain,
      0.07,
      4.0,
      2.6,
      1,
      true,
      false
    );

    const paverPbr = loadSidewalkPBR();
    if (mainBuilt.pavers) {
      const paverMat = new THREE.MeshStandardMaterial({
        map: paverPbr.map,
        color: new THREE.Color(0xbcb7ae),
        normalMap: paverPbr.normalMap || null,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: paverPbr.roughnessMap || null,
        roughness: 0.88,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -5,
        polygonOffsetUnits: -5,
      });
      if (this.atmo) {
        const atmoRef = this.atmo;
        paverMat.customProgramCacheKey = () => 'oc-sidewalk-main';
        paverMat.onBeforeCompile = (shader) => {
          bindSharedUniforms(shader.uniforms, atmoRef, { sunMap: true, ortho: false });
          shader.vertexShader = shader.vertexShader
            .replace(
              '#include <common>',
              `#include <common>
varying vec3 vAtmoWorldPos;
varying vec3 vAtmoWorldNorm;
varying vec2 vRoadUv;`
            )
            .replace(
              '#include <worldpos_vertex>',
              `#include <worldpos_vertex>
vAtmoWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vAtmoWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
vRoadUv = uv;`
            );
          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <common>',
              `#include <common>
varying vec3 vAtmoWorldPos;
varying vec3 vAtmoWorldNorm;
varying vec2 vRoadUv;
${ATMO_NOISE_GLSL}
${ATMO_SUNMAP_GLSL}`
            )
            .replace(
              '#include <map_fragment>',
              `#include <map_fragment>
float camDS = length(vAtmoWorldPos - cameraPosition);
float closeS = 1.0 - smoothstep(20.0, 88.0, camDS);
vec2 slab = vRoadUv * vec2(2.0, 1.5);
vec2 sf = fract(slab);
float sVar = (atmoHash21(floor(slab)) - 0.5) * 0.08 * closeS;
vec2 sPx = max(fwidth(slab), vec2(0.002));
float jx = 1.0 - smoothstep(0.02, 0.02 + sPx.x * 1.3, min(sf.x, 1.0 - sf.x));
float jy = 1.0 - smoothstep(0.02, 0.02 + sPx.y * 1.3, min(sf.y, 1.0 - sf.y));
diffuseColor.rgb *= 1.0 + sVar - max(jx, jy) * 0.16 * closeS;
float curbStrip = smoothstep(0.12, 0.02, vRoadUv.x);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.64, 0.63, 0.60), curbStrip * 0.28);
float vShadS = sampleVillageShadowFactor(vAtmoWorldPos, normalize(vAtmoWorldNorm));
diffuseColor.rgb *= mix(vec3(0.70, 0.74, 0.82), vec3(1.0), vShadS);`
            );
        };
      }
      this.roadMaterials.push(paverMat);
      this.roadBaseRoughness.push(0.85);
      const paverMesh = new THREE.Mesh(mainBuilt.pavers, paverMat);
      paverMesh.receiveShadow = true;
      paverMesh.castShadow = true;
      this.group.add(paverMesh);
    }

    if (indepRibbon) {
      // Softly blended natural mineral gravel / granite park walkways (no harsh brown ribbons!)
      const parkPathMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xc9c4b8),
        roughness: 0.94,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
      if (this.atmo) {
        const atmoRef = this.atmo;
        parkPathMat.customProgramCacheKey = () => 'oc-park-path';
        parkPathMat.onBeforeCompile = (shader) => {
          bindSharedUniforms(shader.uniforms, atmoRef, { sunMap: true, ortho: true });
          shader.vertexShader = shader.vertexShader
            .replace(
              '#include <common>',
              `#include <common>
varying vec3 vAtmoWorldPos;
varying vec3 vAtmoWorldNorm;
varying vec2 vRoadUv;`
            )
            .replace(
              '#include <worldpos_vertex>',
              `#include <worldpos_vertex>
vAtmoWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vAtmoWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
vRoadUv = uv;`
            );
          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <common>',
              `#include <common>
varying vec3 vAtmoWorldPos;
varying vec3 vAtmoWorldNorm;
varying vec2 vRoadUv;
${ATMO_NOISE_GLSL}
${ATMO_ORTHO_GLSL}
${ATMO_SUNMAP_GLSL}`
            )
            .replace(
              '#include <map_fragment>',
              `#include <map_fragment>
float camDP = length(vAtmoWorldPos - cameraPosition);
float closeP = 1.0 - smoothstep(18.0, 88.0, camDP);
float pebble = (atmoNoise2(vAtmoWorldPos.xz * 7.2) - 0.5) * 0.14 * closeP;
float patchN = (atmoNoise2(vAtmoWorldPos.xz * 0.30) - 0.5) * 0.10;
vec3 mineral = vec3(0.67, 0.65, 0.60) * (1.0 + pebble + patchN);
// Subtle flagstone/paver hint on Museum & park walkways
vec2 stoneUv = vAtmoWorldPos.xz / 1.4;
vec2 sf = fract(stoneUv);
vec2 px = max(fwidth(stoneUv), vec2(0.002));
float joint = max(
  1.0 - smoothstep(0.02, 0.02 + px.x, min(sf.x, 1.0 - sf.x)),
  1.0 - smoothstep(0.02, 0.02 + px.y, min(sf.y, 1.0 - sf.y))
) * closeP;
mineral *= 1.0 - joint * 0.11;
// Softly blend outer 14% of width into real underlying grass/ortho
vec3 groundCol = sampleAerialOrtho(vAtmoWorldPos.xz);
float edgeBlend = smoothstep(0.36, 0.50, abs(vRoadUv.x - 0.5));
diffuseColor.rgb = mix(mineral, groundCol * 1.01, edgeBlend * 0.68);
float vShadP = sampleVillageShadowFactor(vAtmoWorldPos, normalize(vAtmoWorldNorm));
diffuseColor.rgb *= mix(vec3(0.72, 0.76, 0.84), vec3(1.0), vShadP);`
            );
        };
      }
      this.roadMaterials.push(parkPathMat);
      this.roadBaseRoughness.push(0.94);
      const indepMesh = new THREE.Mesh(indepRibbon, parkPathMat);
      indepMesh.receiveShadow = true;
      this.group.add(indepMesh);
    }

    if (mainBuilt.curbs) {
      const curbMat = new THREE.MeshStandardMaterial({
        color: 0xd0d5dc,
        roughness: 0.86,
        metalness: 0.03,
        polygonOffset: true,
        polygonOffsetFactor: -6,
        polygonOffsetUnits: -6,
      });
      const curbMesh = new THREE.Mesh(mainBuilt.curbs, curbMat);
      curbMesh.receiveShadow = true;
      curbMesh.castShadow = true;
      this.group.add(curbMesh);
    }
  }

  private buildCrosswalks(data: MarkowaData, terrain: TerrainSystem): void {
    // Place zebra crosswalks ONLY where real OpenStreetMap highway=crossing nodes exist
    const realCrossings = data.crossings || [];
    const targetRoads = data.roads.filter(
      (r) => (r.k === 'main' || r.k === 'local') && r.p.length >= 2
    );
    if (realCrossings.length === 0 || targetRoads.length === 0) return;

    const cw = document.createElement('canvas');
    cw.width = 256;
    cw.height = 128;
    const ctx = cw.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 128);
    ctx.fillStyle = 'rgba(248, 248, 244, 0.94)';
    const stripes = 6;
    const stride = 256 / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillRect(i * stride + 6, 8, stride - 14, 112);
    }
    const cwTex = new THREE.CanvasTexture(cw);
    cwTex.colorSpace = THREE.SRGBColorSpace;
    const cwMat = new THREE.MeshStandardMaterial({
      map: cwTex,
      transparent: true,
      roughness: 0.7,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -7,
      polygonOffsetUnits: -7,
    });

    for (const cr of realCrossings) {
      let bestDistSq = 18 * 18;
      let bestPt: [number, number] | null = null;
      let bestAngle = 0;
      let bestWidth = 7.4;

      for (const r of targetRoads) {
        for (let i = 1; i < r.p.length; i++) {
          const [ax, az] = r.p[i - 1];
          const [bx, bz] = r.p[i];
          const dx = bx - ax;
          const dz = bz - az;
          const lenSq = dx * dx + dz * dz;
          if (lenSq < 1) continue;
          let t = ((cr.x - ax) * dx + (cr.z - az) * dz) / lenSq;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
          const px = ax + t * dx;
          const pz = az + t * dz;
          const dSq = (cr.x - px) ** 2 + (cr.z - pz) ** 2;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestPt = [px, pz];
            bestAngle = Math.atan2(dx, dz);
            bestWidth = r.w;
          }
        }
      }

      if (!bestPt) continue;
      const tooClose = this.crosswalks.some(
        (c) => Math.hypot(c.x - bestPt![0], c.z - bestPt![1]) < 14
      );
      if (tooClose) continue;

      const [cx, cz] = bestPt;
      const cwGeom = new THREE.PlaneGeometry(bestWidth - 0.5, 3.5, 4, 3);
      cwGeom.rotateX(-Math.PI / 2);
      cwGeom.rotateY(bestAngle);
      cwGeom.translate(cx, 0, cz);
      const cwPos = cwGeom.attributes.position as THREE.BufferAttribute;
      for (let vi = 0; vi < cwPos.count; vi++) {
        cwPos.setY(vi, terrain.getHeightAt(cwPos.getX(vi), cwPos.getZ(vi)) + 0.2);
      }
      cwGeom.computeVertexNormals();
      const cwMesh = new THREE.Mesh(cwGeom, cwMat);
      cwMesh.receiveShadow = true;
      this.group.add(cwMesh);

      this.crosswalks.push({
        x: cx,
        z: cz,
        angle: bestAngle,
        roadWidth: bestWidth,
        label: 'Przejście dla pieszych (OSM)',
      });
    }
  }

  private buildWaterways(data: MarkowaData, terrain: TerrainSystem): void {
    const waterGeom = buildRibbonGeometry(data.waterways, terrain, 0.07, 5, 12, 1, false, false);
    const { map, bumpMap } = buildWaterTextures();

    const waterMat = new THREE.MeshStandardMaterial({
      map,
      bumpMap,
      bumpScale: 0.08,
      color: new THREE.Color(0x3a647a),
      roughness: 0.14,
      metalness: 0.34,
      transparent: true,
      opacity: 0.92,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    if (this.atmo) {
      const atmoRef = this.atmo;
      waterMat.customProgramCacheKey = () => 'oc-water-v1';
      waterMat.onBeforeCompile = (shader) => {
        bindSharedUniforms(shader.uniforms, atmoRef, { sunMap: false, ortho: false });
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>\nvarying vec3 vAtmoWorldPos;`
          )
          .replace(
            '#include <worldpos_vertex>',
            `#include <worldpos_vertex>\nvAtmoWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uTime;
uniform float uStorm;
varying vec3 vAtmoWorldPos;`
          )
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
vec3 eyeW = normalize(cameraPosition - vAtmoWorldPos);
float lowAngle = 1.0 - clamp(eyeW.y, 0.0, 1.0);
float waveW = sin(vAtmoWorldPos.x * 0.14 + uTime * 0.8) * sin(vAtmoWorldPos.z * 0.22 - uTime * 1.1);
vec3 baseWater = mix(diffuseColor.rgb, vec3(0.18, 0.33, 0.42), 0.55);
baseWater += vec3(0.18, 0.21, 0.22) * smoothstep(0.55, 1.0, waveW) * 0.22;
float fresW = pow(lowAngle, 3.0);
baseWater = mix(baseWater, uHorizon * 0.96, clamp(0.15 + fresW * 0.62, 0.0, 0.72));
float glintW = pow(max(dot(reflect(-eyeW, vec3(0.0, 1.0, 0.0)), normalize(uSunDir)), 0.0), 48.0);
diffuseColor.rgb = baseWater + uSunColor * glintW * 0.45 * (1.0 - uStorm * 0.8);`
          );
      };
    }
    this.waterMaterials.push(waterMat);

    if (waterGeom) {
      const streamMesh = new THREE.Mesh(waterGeom, waterMat);
      streamMesh.receiveShadow = true;
      this.group.add(streamMesh);
    }

    const pondGeoms: THREE.BufferGeometry[] = [];
    for (const lu of data.landuses) {
      if (lu.k !== 'water' || lu.p.length < 3) continue;
      const shape = new THREE.Shape();
      lu.p.forEach(([px, pz], i) => {
        if (i === 0) shape.moveTo(px, -pz);
        else shape.lineTo(px, -pz);
      });
      shape.closePath();
      const sg = new THREE.ShapeGeometry(shape);
      sg.rotateX(-Math.PI / 2);
      const avgY =
        lu.p.reduce((acc, [px, pz]) => acc + terrain.getHeightAt(px, pz), 0) /
          lu.p.length +
        0.1;
      sg.translate(0, avgY, 0);
      pondGeoms.push(sg);
    }
    if (pondGeoms.length > 0) {
      const mergedPonds = mergeGeometries(pondGeoms, false);
      pondGeoms.forEach((g) => g.dispose());
      if (mergedPonds) {
        const pondMesh = new THREE.Mesh(mergedPonds, waterMat);
        pondMesh.receiveShadow = true;
        this.group.add(pondMesh);
      }
    }
  }

  private buildBridges(data: MarkowaData, terrain: TerrainSystem): void {
    const crossings: { x: number; z: number; angle: number; width: number }[] = [];
    const streams = data.waterways.filter((w) => w.w >= 2.5);

    for (const r of data.roads) {
      if (r.k !== 'main' && r.k !== 'local') continue;
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1];
        const [bx, bz] = r.p[i];
        const rAngle = Math.atan2(bx - ax, bz - az);

        for (const st of streams) {
          for (let j = 1; j < st.p.length; j++) {
            const [cx, cz] = st.p[j - 1];
            const [dx, dz] = st.p[j];
            const hit = segmentIntersect2D(ax, az, bx, bz, cx, cz, dx, dz);
            if (!hit) continue;
            const duplicate = crossings.some(
              (c) => Math.hypot(c.x - hit[0], c.z - hit[1]) < 38
            );
            if (!duplicate) {
              crossings.push({
                x: hit[0],
                z: hit[1],
                angle: rAngle,
                width: r.w + 0.8,
              });
            }
          }
        }
      }
    }

    if (crossings.length === 0) return;

    const stonePbr = createStoneWallPBR();
    const stoneMat = new THREE.MeshStandardMaterial({
      map: stonePbr.map,
      bumpMap: stonePbr.bumpMap || null,
      bumpScale: 0.14,
      roughness: 0.88,
    });
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x52575e,
      roughness: 0.84,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xd0d4d8,
      roughness: 0.65,
    });

    for (const br of crossings) {
      this.bridgesList.push({ x: br.x, z: br.z, radius: Math.max(5.5, br.width * 0.65), lift: 0.54 });
      const sinA = Math.sin(br.angle);
      const cosA = Math.cos(br.angle);
      const span = 8.4;
      const hStart = terrain.getHeightAt(br.x - sinA * (span * 0.5), br.z - cosA * (span * 0.5));
      const hEnd = terrain.getHeightAt(br.x + sinA * (span * 0.5), br.z + cosA * (span * 0.5));
      const y = Math.max(terrain.getHeightAt(br.x, br.z), (hStart + hEnd) * 0.5) + 0.08;
      const bg = new THREE.Group();
      bg.position.set(br.x, y, br.z);
      bg.rotation.order = 'YXZ';
      bg.rotation.y = br.angle;
      bg.rotation.x = -Math.atan2(hEnd - hStart, span);

      const deck = new THREE.Mesh(new THREE.BoxGeometry(br.width, 0.45, span), deckMat);
      deck.position.y = 0.24;
      deck.castShadow = true;
      deck.receiveShadow = true;
      bg.add(deck);

      for (const zSide of [-1, 1]) {
        const abutment = new THREE.Mesh(
          new THREE.BoxGeometry(br.width + 0.6, 2.6, 1.1),
          stoneMat
        );
        abutment.position.set(0, -0.8, zSide * (span * 0.5 - 0.35));
        abutment.castShadow = true;
        bg.add(abutment);
      }

      for (const xSide of [-1, 1]) {
        const rx = xSide * (br.width * 0.5 - 0.15);
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, span), railMat);
        topRail.position.set(rx, 1.32, 0);
        topRail.castShadow = true;
        bg.add(topRail);

        for (let pz = -span * 0.45; pz <= span * 0.45; pz += span * 0.3) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.95, 0.22), railMat);
          post.position.set(rx, 0.87, pz);
          post.castShadow = true;
          bg.add(post);
        }
      }

      this.group.add(bg);
    }
  }

  private buildStreetlamps(data: MarkowaData, terrain: TerrainSystem): void {
    const spots: { x: number; y: number; z: number }[] = [];
    for (const r of data.roads) {
      if (r.k !== 'main') continue;
      let distAcc = 0;
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1];
        const [bx, bz] = r.p[i];
        const segLen = Math.hypot(bx - ax, bz - az);
        if (segLen < 1) continue;
        const nx = -(bz - az) / segLen;
        const nz = (bx - ax) / segLen;
        let d = 0;
        while (d < segLen) {
          if (distAcc >= 48) {
            distAcc = 0;
            const t = d / segLen;
            const px = ax + (bx - ax) * t + nx * 4.4;
            const pz = az + (bz - az) * t + nz * 4.4;
            if (Math.hypot(px, pz) < 1350 && terrain.isInsideMarkowa(px, pz)) {
              spots.push({ x: px, y: terrain.getHeightAt(px, pz), z: pz });
            }
          }
          const step = Math.min(12, segLen - d);
          d += step;
          distAcc += step;
        }
      }
    }

    if (spots.length === 0) return;

    const poleGeom = new THREE.CylinderGeometry(0.08, 0.11, 5.65, 8);
    poleGeom.translate(0, 2.375, 0);
    const bulbGeom = new THREE.SphereGeometry(0.24, 10, 8);
    bulbGeom.translate(0, 5.25, 0);

    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x2f353b,
      roughness: 0.6,
      metalness: 0.5,
    });
    this.lampMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xffb74d,
      emissiveIntensity: 0.15,
      roughness: 0.3,
    });

    const poleInst = new THREE.InstancedMesh(poleGeom, poleMat, spots.length);
    const bulbInst = new THREE.InstancedMesh(bulbGeom, this.lampMat, spots.length);
    poleInst.castShadow = true;

    const dummy = new THREE.Object3D();
    spots.forEach((s, idx) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.updateMatrix();
      poleInst.setMatrixAt(idx, dummy.matrix);
      bulbInst.setMatrixAt(idx, dummy.matrix);
    });

    this.group.add(poleInst, bulbInst);

    const centralSpots = spots
      .filter((s) => Math.hypot(s.x, s.z) < 420)
      .slice(0, 6);
    for (const cs of centralSpots) {
      const pl = new THREE.PointLight(0xffb454, 0, 26, 1.8);
      pl.position.set(cs.x, cs.y + 5.1, cs.z);
      this.lampLights.push(pl);
      this.group.add(pl);
    }
  }

  private buildUtilityPoles(data: MarkowaData, terrain: TerrainSystem): void {
    interface PoleNode {
      x: number;
      y: number;
      z: number;
      yaw: number;
      roadIdx: number;
    }
    const poles: PoleNode[] = [];
    const mainRoads = data.roads.filter((r) => r.k === 'main' && r.p.length >= 2);
    const poleSpacing = 58;
    const poleHeight = 8.4;

    mainRoads.forEach((r, roadIdx) => {
      const sideOffset = -(r.w * 0.5 + 3.2);
      let distAcc = 24; // offset from streetlamps
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1];
        const [bx, bz] = r.p[i];
        const segLen = Math.hypot(bx - ax, bz - az);
        if (segLen < 1) continue;
        const dirX = (bx - ax) / segLen;
        const dirZ = (bz - az) / segLen;
        const nx = -dirZ;
        const nz = dirX;
        const yaw = Math.atan2(dirX, dirZ);

        let d = 0;
        while (d < segLen) {
          if (distAcc >= poleSpacing) {
            distAcc = 0;
            const px = ax + dirX * d + nx * sideOffset;
            const pz = az + dirZ * d + nz * sideOffset;
            if (Math.hypot(px, pz) < 1650 && terrain.isInsideMarkowa(px, pz)) {
              const tooClose = poles.some(
                (p) => Math.hypot(p.x - px, p.z - pz) < 26
              );
              if (!tooClose) {
                poles.push({
                  x: px,
                  y: terrain.getHeightAt(px, pz),
                  z: pz,
                  yaw,
                  roadIdx,
                });
              }
            }
          }
          const step = Math.min(8, segLen - d);
          d += step;
          distAcc += step;
        }
      }
    });

    if (poles.length === 0) return;

    const concreteParts: THREE.BufferGeometry[] = [];
    const shaft = new THREE.CylinderGeometry(0.11, 0.17, poleHeight + 0.5, 7);
    shaft.translate(0, (poleHeight - 0.5) * 0.5, 0);
    concreteParts.push(shaft);
    const crossarm = new THREE.BoxGeometry(1.9, 0.14, 0.14);
    crossarm.translate(0, poleHeight - 0.55, 0);
    concreteParts.push(crossarm);
    const braceL = new THREE.BoxGeometry(0.08, 0.65, 0.08);
    braceL.rotateZ(0.68);
    braceL.translate(-0.34, poleHeight - 0.85, 0);
    concreteParts.push(braceL);
    const braceR = new THREE.BoxGeometry(0.08, 0.65, 0.08);
    braceR.rotateZ(-0.68);
    braceR.translate(0.34, poleHeight - 0.85, 0);
    concreteParts.push(braceR);

    const poleGeom = mergeGeometries(concreteParts, false)!;
    concreteParts.forEach((g) => g.dispose());

    const insParts: THREE.BufferGeometry[] = [];
    const wireOffsets = [-0.78, 0, 0.78];
    for (const wx of wireOffsets) {
      const ins = new THREE.CylinderGeometry(0.06, 0.08, 0.22, 6);
      ins.translate(wx, poleHeight - 0.37, 0);
      insParts.push(ins);
    }
    const insGeom = mergeGeometries(insParts, false)!;
    insParts.forEach((g) => g.dispose());

    const poleMat = new THREE.MeshStandardMaterial({
      color: 0xaab0b5,
      roughness: 0.9,
      metalness: 0.05,
    });
    const insMat = new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      roughness: 0.35,
      metalness: 0.2,
    });

    const poleInst = new THREE.InstancedMesh(poleGeom, poleMat, poles.length);
    const insInst = new THREE.InstancedMesh(insGeom, insMat, poles.length);
    poleInst.castShadow = true;
    poleInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    poles.forEach((p, idx) => {
      dummy.position.set(p.x, p.y - 0.15, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.updateMatrix();
      poleInst.setMatrixAt(idx, dummy.matrix);
      insInst.setMatrixAt(idx, dummy.matrix);
    });
    this.group.add(poleInst, insInst);

    // Connect adjacent poles along the same road polyline with sagging overhead lines
    const lineVerts: number[] = [];
    const segments = 6;
    for (let i = 1; i < poles.length; i++) {
      const a = poles[i - 1];
      const b = poles[i];
      if (a.roadIdx !== b.roadIdx) continue;
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      if (dist > 85 || dist < 8) continue;

      const cosA = Math.cos(a.yaw);
      const sinA = Math.sin(a.yaw);
      const cosB = Math.cos(b.yaw);
      const sinB = Math.sin(b.yaw);
      const sag = Math.min(0.85, dist * 0.011);

      for (const wx of wireOffsets) {
        const ax = a.x + wx * cosA;
        const az = a.z - wx * sinA;
        const ay = a.y + poleHeight - 0.42;
        const bx = b.x + wx * cosB;
        const bz = b.z - wx * sinB;
        const by = b.y + poleHeight - 0.42;

        for (let s = 0; s < segments; s++) {
          const t0 = s / segments;
          const t1 = (s + 1) / segments;
          const sag0 = 4 * t0 * (1 - t0) * sag;
          const sag1 = 4 * t1 * (1 - t1) * sag;
          lineVerts.push(
            THREE.MathUtils.lerp(ax, bx, t0),
            THREE.MathUtils.lerp(ay, by, t0) - sag0,
            THREE.MathUtils.lerp(az, bz, t0),
            THREE.MathUtils.lerp(ax, bx, t1),
            THREE.MathUtils.lerp(ay, by, t1) - sag1,
            THREE.MathUtils.lerp(az, bz, t1)
          );
        }
      }
    }

    if (lineVerts.length > 0) {
      const wireGeom = new THREE.BufferGeometry();
      wireGeom.setAttribute('position', new THREE.Float32BufferAttribute(lineVerts, 3));
      const wireMat = new THREE.LineBasicMaterial({
        color: 0x262b30,
        transparent: true,
        opacity: 0.72,
      });
      this.group.add(new THREE.LineSegments(wireGeom, wireMat));
    }
  }

  public setNightGlow(intensity: number): void {
    if (this.lampMat) {
      this.lampMat.emissiveIntensity = 0.15 + intensity * 2.2;
    }
    for (const pl of this.lampLights) {
      pl.intensity = intensity * 8.0;
    }
  }

  public setWeatherWetness(wetness: number): void {
    this.roadMaterials.forEach((m, i) => {
      m.roughness = THREE.MathUtils.lerp(this.roadBaseRoughness[i], 0.24, wetness);
    });
  }

  public update(dt: number): void {
    for (const mat of this.waterMaterials) {
      if (mat.map) mat.map.offset.y -= dt * 0.28;
      if (mat.bumpMap) mat.bumpMap.offset.y -= dt * 0.36;
    }
  }
}
