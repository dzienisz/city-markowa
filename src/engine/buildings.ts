import * as THREE from 'three';
import { BuildingData, MarkowaData, RoofShape } from '../types';
import { EngineUniforms } from './light';
import { buildingFragment, buildingVertex } from './shaders';
import { TerrainEngine } from './terrain';
import { isInsideExclusions, ModelExclusion } from './models/shared';

export interface CollisionBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  poly: [number, number][];
}

export class CollisionGrid {
  private readonly cellSize = 24;
  private readonly grid = new Map<string, CollisionBox[]>();

  public addPolygon(poly: [number, number][]): void {
    if (poly.length < 3) return;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of poly) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const box: CollisionBox = { minX, maxX, minZ, maxZ, poly };
    for (let gx = Math.floor(minX / this.cellSize); gx <= Math.floor(maxX / this.cellSize); gx++) {
      for (let gz = Math.floor(minZ / this.cellSize); gz <= Math.floor(maxZ / this.cellSize); gz++) {
        const key = `${gx},${gz}`;
        let list = this.grid.get(key);
        if (!list) { list = []; this.grid.set(key, list); }
        list.push(box);
      }
    }
  }

  public addRect(cx: number, cz: number, halfW: number, halfD: number): void {
    this.addPolygon([
      [cx - halfW, cz - halfD],
      [cx + halfW, cz - halfD],
      [cx + halfW, cz + halfD],
      [cx - halfW, cz + halfD],
    ]);
  }

  public resolveCircle(x: number, z: number, radius: number): { x: number; z: number } {
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    const seen = new Set<CollisionBox>();
    let rx = x, rz = z;
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gz = cz - 1; gz <= cz + 1; gz++) {
        const boxes = this.grid.get(`${gx},${gz}`);
        if (!boxes) continue;
        for (const box of boxes) {
          if (seen.has(box)) continue;
          seen.add(box);
          if (rx + radius < box.minX || rx - radius > box.maxX || rz + radius < box.minZ || rz - radius > box.maxZ) continue;
          const poly = box.poly;
          let bestD2 = Infinity, bestX = rx, bestZ = rz, inside = false;
          for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
            const ax = poly[j][0], az = poly[j][1], bx = poly[i][0], bz = poly[i][1];
            if (az > rz !== bz > rz && rx < ((bx - ax) * (rz - az)) / (bz - az + 1e-12) + ax) inside = !inside;
            const dx = bx - ax, dz = bz - az, lsq = dx * dx + dz * dz;
            const t = lsq > 1e-6 ? Math.max(0, Math.min(1, ((rx - ax) * dx + (rz - az) * dz) / lsq)) : 0;
            const px = ax + t * dx, pz = az + t * dz;
            const d2 = (rx - px) ** 2 + (rz - pz) ** 2;
            if (d2 < bestD2) { bestD2 = d2; bestX = px; bestZ = pz; }
          }
          if (inside) {
            const d = Math.sqrt(bestD2) || 0.01;
            rx = bestX + ((bestX - rx) / d) * radius;
            rz = bestZ + ((bestZ - rz) / d) * radius;
          } else if (bestD2 < radius * radius) {
            const d = Math.sqrt(bestD2) || 0.01;
            const push = radius - d;
            rx += ((rx - bestX) / d) * push;
            rz += ((rz - bestZ) / d) * push;
          }
        }
      }
    }
    return { x: rx, z: rz };
  }
}

interface GeomBuilder {
  pos: number[];
  wall: number[];
  meta: number[];
}

function pushTri(
  b: GeomBuilder,
  x0: number, y0: number, z0: number, u0: number, v0: number,
  x1: number, y1: number, z1: number, u1: number, v1: number,
  x2: number, y2: number, z2: number, u2: number, v2: number,
  pal: number, levels: number, withWin: number, seed: number
): void {
  b.pos.push(x0, y0, z0, x1, y1, z1, x2, y2, z2);
  b.wall.push(u0, v0, u1, v1, u2, v2);
  b.meta.push(
    pal, levels, withWin, seed,
    pal, levels, withWin, seed,
    pal, levels, withWin, seed
  );
}

function pushQuad(
  b: GeomBuilder,
  p0: [number, number, number], p1: [number, number, number],
  p2: [number, number, number], p3: [number, number, number],
  u0: number, v0: number, u1: number, v1: number,
  pal: number, levels: number, withWin: number, seed: number
): void {
  pushTri(b, p0[0], p0[1], p0[2], u0, v0, p1[0], p1[1], p1[2], u1, v0, p2[0], p2[1], p2[2], u1, v1, pal, levels, withWin, seed);
  pushTri(b, p0[0], p0[1], p0[2], u0, v0, p2[0], p2[1], p2[2], u1, v1, p3[0], p3[1], p3[2], u0, v1, pal, levels, withWin, seed);
}

function appendProceduralBuilding(
  b: BuildingData,
  groundY: number,
  idx: number,
  out: GeomBuilder
): void {
  const poly = b.p;
  let signedArea = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    signedArea += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  }
  const ordered = signedArea < 0 ? [...poly].reverse() : poly;
  const area = Math.abs(signedArea) * 0.5;
  const eaveY = groundY + b.h;
  const baseY = groundY - 3.6;

  const isOut =
    b.t === 'outbuilding' || b.t === 'stable' || b.t === 'farm_auxiliary' ||
    b.t === 'garage' || b.t === 'shed' || b.t === 'roof' || b.h < 3.4;
  const wallPal = isOut ? (idx % 3 === 0 ? 5 : idx % 5) : idx % 5;
  const roofPal =
    b.rc !== undefined
      ? Math.max(0, Math.min(6, b.rc))
      : isOut && idx % 6 === 0 ? 6 : idx % 4;
  const levels = isOut ? 1 : Math.max(1, Math.min(3, b.lv ?? (b.h >= 6.2 ? 2 : 1)));
  const withWin = isOut ? 0 : 1;
  const seed = ((idx * 17.31) % 97) / 97;

  // Oriented bounding box along longest edge
  let bestL2 = 0, uX = 1, uZ = 0;
  for (let i = 0; i < ordered.length; i++) {
    const [ax, az] = ordered[i];
    const [bx, bz] = ordered[(i + 1) % ordered.length];
    const l2 = (bx - ax) ** 2 + (bz - az) ** 2;
    if (l2 > bestL2) { bestL2 = l2; const l = Math.sqrt(l2) || 1; uX = (bx - ax) / l; uZ = (bz - az) / l; }
  }
  const vX = -uZ, vZ = uX;
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [px, pz] of ordered) {
    const pu = px * uX + pz * uZ, pv = px * vX + pz * vZ;
    if (pu < minU) minU = pu; if (pu > maxU) maxU = pu;
    if (pv < minV) minV = pv; if (pv > maxV) maxV = pv;
  }
  const spanU = maxU - minU, spanV = maxV - minV;
  const fillRatio = spanU * spanV > 1 ? area / (spanU * spanV) : 0;
  let rUX = uX, rUZ = uZ, rVX = vX, rVZ = vZ;
  let rMinU = minU, rMaxU = maxU, rMinV = minV, rMaxV = maxV;
  if (spanV > spanU) {
    rUX = vX; rUZ = vZ; rVX = uX; rVZ = uZ;
    rMinU = minV; rMaxU = maxV; rMinV = minU; rMaxV = maxU;
  }
  const longSpan = rMaxU - rMinU, shortSpan = rMaxV - rMinV, midV = (rMinV + rMaxV) * 0.5;
  const toW = (u: number, v: number): [number, number] => [u * rUX + v * rVX, u * rUZ + v * rVZ];

  let shape: RoofShape = b.rf || (fillRatio >= 0.74 ? 'gable' : 'hipped');
  if (shape !== 'flat' && shape !== 'pyramidal' && fillRatio < 0.68) shape = 'hipped';
  const rise = shape === 'flat' ? 0 : b.rh !== undefined ? Math.max(0.7, Math.min(6.0, b.rh)) : Math.min(3.8, Math.max(1.4, shortSpan * 0.34));
  const wallTopY = shape === 'flat' ? eaveY + 0.42 : eaveY;

  for (let i = 0; i < ordered.length; i++) {
    const [ax, az] = ordered[i];
    const [bx, bz] = ordered[(i + 1) % ordered.length];
    const uScale = Math.max(0.4, Math.hypot(bx - ax, bz - az) / 8.5);
    pushQuad(out, [ax, baseY, az], [bx, baseY, bz], [bx, groundY, bz], [ax, groundY, az], 0, 0, uScale, 0.08, wallPal, levels, 0, seed);
    pushQuad(out, [ax, groundY, az], [bx, groundY, bz], [bx, wallTopY, bz], [ax, wallTopY, az], 0, 0, uScale, 1.0, wallPal, levels, withWin, seed);
  }

  if (shape === 'flat') {
    const ring = ordered.map(([x, z]) => new THREE.Vector2(x, z));
    const tris = THREE.ShapeUtils.triangulateShape(ring, []);
    for (const [i0, i1, i2] of tris) {
      pushTri(out, ordered[i0][0], eaveY + 0.14, ordered[i0][1], 0, -1, ordered[i1][0], eaveY + 0.14, ordered[i1][1], 0, -1, ordered[i2][0], eaveY + 0.14, ordered[i2][1], 0, -1, roofPal, 1, 0, seed);
    }
  } else {
    const ov = 0.42;
    const ridgeY = eaveY + rise;
    const [p00x, p00z] = toW(rMinU - ov, rMinV - ov);
    const [p10x, p10z] = toW(rMaxU + ov, rMinV - ov);
    const [p11x, p11z] = toW(rMaxU + ov, rMaxV + ov);
    const [p01x, p01z] = toW(rMinU - ov, rMaxV + ov);
    if (shape === 'hipped' && longSpan > shortSpan * 1.15) {
      const inset = Math.min(shortSpan * 0.48, longSpan * 0.3);
      const [r0x, r0z] = toW(rMinU + inset, midV);
      const [r1x, r1z] = toW(rMaxU - inset, midV);
      pushQuad(out, [p00x, eaveY - 0.08, p00z], [p10x, eaveY - 0.08, p10z], [r1x, ridgeY, r1z], [r0x, ridgeY, r0z], 0, -1, longSpan / 4, -1, roofPal, 1, 0, seed);
      pushQuad(out, [p11x, eaveY - 0.08, p11z], [p01x, eaveY - 0.08, p01z], [r0x, ridgeY, r0z], [r1x, ridgeY, r1z], 0, -1, longSpan / 4, -1, roofPal, 1, 0, seed);
      pushTri(out, p01x, eaveY - 0.08, p01z, 0, -1, p00x, eaveY - 0.08, p00z, shortSpan / 4, -1, r0x, ridgeY, r0z, shortSpan / 8, -1, roofPal, 1, 0, seed);
      pushTri(out, p10x, eaveY - 0.08, p10z, 0, -1, p11x, eaveY - 0.08, p11z, shortSpan / 4, -1, r1x, ridgeY, r1z, shortSpan / 8, -1, roofPal, 1, 0, seed);
    } else if (shape === 'pyramidal') {
      const [cx, cz] = toW((rMinU + rMaxU) * 0.5, midV);
      pushTri(out, p00x, eaveY - 0.08, p00z, 0, -1, p10x, eaveY - 0.08, p10z, 1, -1, cx, ridgeY, cz, 0.5, -1, roofPal, 1, 0, seed);
      pushTri(out, p10x, eaveY - 0.08, p10z, 0, -1, p11x, eaveY - 0.08, p11z, 1, -1, cx, ridgeY, cz, 0.5, -1, roofPal, 1, 0, seed);
      pushTri(out, p11x, eaveY - 0.08, p11z, 0, -1, p01x, eaveY - 0.08, p01z, 1, -1, cx, ridgeY, cz, 0.5, -1, roofPal, 1, 0, seed);
      pushTri(out, p01x, eaveY - 0.08, p01z, 0, -1, p00x, eaveY - 0.08, p00z, 1, -1, cx, ridgeY, cz, 0.5, -1, roofPal, 1, 0, seed);
    } else {
      // Gable roof + triangular gable walls
      const [g1L_x, g1L_z] = toW(rMinU, rMinV);
      const [g1R_x, g1R_z] = toW(rMinU, rMaxV);
      const [g1T_x, g1T_z] = toW(rMinU, midV);
      const [g2L_x, g2L_z] = toW(rMaxU, rMaxV);
      const [g2R_x, g2R_z] = toW(rMaxU, rMinV);
      const [g2T_x, g2T_z] = toW(rMaxU, midV);
      pushTri(out, g1L_x, eaveY, g1L_z, 0, 0.85, g1R_x, eaveY, g1R_z, shortSpan / 8.5, 0.85, g1T_x, ridgeY, g1T_z, shortSpan / 17, 1.0, wallPal, levels, 0, seed);
      pushTri(out, g2L_x, eaveY, g2L_z, 0, 0.85, g2R_x, eaveY, g2R_z, shortSpan / 8.5, 0.85, g2T_x, ridgeY, g2T_z, shortSpan / 17, 1.0, wallPal, levels, 0, seed);
      const [r0x, r0z] = toW(rMinU - ov, midV);
      const [r1x, r1z] = toW(rMaxU + ov, midV);
      pushQuad(out, [p00x, eaveY - 0.08, p00z], [p10x, eaveY - 0.08, p10z], [r1x, ridgeY, r1z], [r0x, ridgeY, r0z], 0, -1, longSpan / 3.8, -1, roofPal, 1, 0, seed);
      pushQuad(out, [p11x, eaveY - 0.08, p11z], [p01x, eaveY - 0.08, p01z], [r0x, ridgeY, r0z], [r1x, ridgeY, r1z], 0, -1, longSpan / 3.8, -1, roofPal, 1, 0, seed);
    }
  }
}

export class BuildingsEngine {
  public readonly group = new THREE.Group();
  public readonly collision: CollisionGrid;
  public readonly mesh: THREE.Mesh;

  constructor(
    data: MarkowaData,
    terrain: TerrainEngine,
    uniforms: EngineUniforms,
    lod2Buffer?: ArrayBuffer | null,
    exclusions: ModelExclusion[] = [],
    sharedCollision?: CollisionGrid
  ) {
    this.collision = sharedCollision ?? new CollisionGrid();
    const out: GeomBuilder = { pos: [], wall: [], meta: [] };
    let hasLod2 = false;

    if (lod2Buffer && lod2Buffer.byteLength >= 8) {
      const view = new DataView(lod2Buffer);
      const magic =
        String.fromCharCode(view.getUint8(0)) +
        String.fromCharCode(view.getUint8(1)) +
        String.fromCharCode(view.getUint8(2)) +
        String.fromCharCode(view.getUint8(3));
      if (magic === 'LOD2') {
        hasLod2 = true;
        const numGroups = view.getUint32(4, true);
        let offset = 8;
        for (let g = 0; g < numGroups && offset + 8 <= lod2Buffer.byteLength; g++) {
          const kind = view.getUint8(offset);
          const palIdx = view.getUint8(offset + 1);
          const levels = Math.max(1, view.getUint8(offset + 2));
          const withWin = view.getUint8(offset + 3) === 1 ? 1.0 : 0.0;
          const vertCount = view.getUint32(offset + 4, true);
          offset += 8;
          const byteLen = vertCount * 5 * 4;
          if (offset + byteLen > lod2Buffer.byteLength || vertCount < 3) break;
          const floats = new Float32Array(lod2Buffer, offset, vertCount * 5);
          offset += byteLen;

          const isRoof = kind === 1 || kind === 2;
          const pal = kind === 2 ? 4 : palIdx;
          for (let v = 0; v < vertCount; v += 3) {
            const x0 = floats[v * 5], y0 = floats[v * 5 + 1], z0 = floats[v * 5 + 2], u0 = floats[v * 5 + 3], v0 = floats[v * 5 + 4];
            const x1 = floats[(v + 1) * 5], y1 = floats[(v + 1) * 5 + 1], z1 = floats[(v + 1) * 5 + 2], u1 = floats[(v + 1) * 5 + 3], v1 = floats[(v + 1) * 5 + 4];
            const x2 = floats[(v + 2) * 5], y2 = floats[(v + 2) * 5 + 1], z2 = floats[(v + 2) * 5 + 2], u2 = floats[(v + 2) * 5 + 3], v2 = floats[(v + 2) * 5 + 4];
            const cx = (x0 + x1 + x2) * 0.3333;
            const cz = (z0 + z1 + z2) * 0.3333;
            if (exclusions.length > 0 && isInsideExclusions(cx, cz, exclusions)) continue;
            const hx = Math.floor(cx / 10.5);
            const hz = Math.floor(cz / 10.5);
            const seed = Math.abs(Math.sin(hx * 12.9898 + hz * 78.233) * 43758.5453) % 1;
            pushTri(
              out,
              x0, y0, z0, u0, isRoof ? -1.0 : v0,
              x1, y1, z1, u1, isRoof ? -1.0 : v1,
              x2, y2, z2, u2, isRoof ? -1.0 : v2,
              pal, levels, isRoof ? 0 : withWin, seed
            );
          }
        }
      }
    }

    data.buildings.forEach((b, idx) => {
      if (b.p.length < 3) return;
      let bcx = 0;
      let bcz = 0;
      for (const [vx, vz] of b.p) {
        bcx += vx;
        bcz += vz;
      }
      bcx /= b.p.length;
      bcz /= b.p.length;
      if (exclusions.length > 0 && isInsideExclusions(bcx, bcz, exclusions)) return;
      this.collision.addPolygon(b.p);
      if (hasLod2 && b.lod2 === 1) return;
      let minY = Infinity;
      for (const [vx, vz] of b.p) {
        const y = terrain.getHeightAt(vx, vz);
        if (y < minY) minY = y;
      }
      appendProceduralBuilding(b, minY, idx, out);
    });

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
    geom.setAttribute('aWall', new THREE.Float32BufferAttribute(out.wall, 2));
    geom.setAttribute('aMeta', new THREE.Float32BufferAttribute(out.meta, 4));
    geom.computeVertexNormals();

    const mat = new THREE.ShaderMaterial({
      vertexShader: buildingVertex,
      fragmentShader: buildingFragment,
      uniforms: uniforms,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geom, mat);
    this.group.add(this.mesh);
  }
}
