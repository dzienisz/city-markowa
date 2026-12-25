import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BuildingData, MarkowaData, RoofShape } from '../types';
import { TerrainSystem } from './terrain';
import { createBrickPBR, createRoofTilePBR, createStuccoPBR } from './textures';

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
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity;
    for (const [x, z] of poly) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const box: CollisionBox = { minX, maxX, minZ, maxZ, poly };
    const cx0 = Math.floor(minX / this.cellSize);
    const cx1 = Math.floor(maxX / this.cellSize);
    const cz0 = Math.floor(minZ / this.cellSize);
    const cz1 = Math.floor(maxZ / this.cellSize);
    for (let gx = cx0; gx <= cx1; gx++) {
      for (let gz = cz0; gz <= cz1; gz++) {
        const key = `${gx},${gz}`;
        let list = this.grid.get(key);
        if (!list) {
          list = [];
          this.grid.set(key, list);
        }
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

  public resolveCircle(
    x: number,
    z: number,
    radius: number
  ): { x: number; z: number } {
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    const checked = new Set<CollisionBox>();
    let rx = x;
    let rz = z;

    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gz = cz - 1; gz <= cz + 1; gz++) {
        const boxes = this.grid.get(`${gx},${gz}`);
        if (!boxes) continue;
        for (const box of boxes) {
          if (checked.has(box)) continue;
          checked.add(box);
          if (
            rx + radius < box.minX ||
            rx - radius > box.maxX ||
            rz + radius < box.minZ ||
            rz - radius > box.maxZ
          ) {
            continue;
          }
          const poly = box.poly;
          let bestDistSq = Infinity;
          let bestX = rx;
          let bestZ = rz;
          let inside = false;
          for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
            const ax = poly[j][0];
            const az = poly[j][1];
            const bx = poly[i][0];
            const bz = poly[i][1];
            if (
              az > rz !== bz > rz &&
              rx < ((bx - ax) * (rz - az)) / (bz - az + 1e-12) + ax
            ) {
              inside = !inside;
            }
            const dx = bx - ax;
            const dz = bz - az;
            const lenSq = dx * dx + dz * dz;
            let t = lenSq > 1e-6 ? ((rx - ax) * dx + (rz - az) * dz) / lenSq : 0;
            if (t < 0) t = 0;
            else if (t > 1) t = 1;
            const px = ax + t * dx;
            const pz = az + t * dz;
            const dSq = (rx - px) * (rx - px) + (rz - pz) * (rz - pz);
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestX = px;
              bestZ = pz;
            }
          }

          if (inside) {
            const d = Math.sqrt(bestDistSq) || 0.01;
            const nx = (bestX - rx) / d;
            const nz = (bestZ - rz) / d;
            rx = bestX + nx * radius;
            rz = bestZ + nz * radius;
          } else if (bestDistSq < radius * radius) {
            const d = Math.sqrt(bestDistSq) || 0.01;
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

function buildChimneyGeometry(
  cx: number,
  cz: number,
  baseY: number,
  topY: number
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(0.76, topY - baseY, 0.76);
  g.translate(cx, (baseY + topY) * 0.5, cz);
  return g;
}

function pushQuad(
  pos: number[],
  uv: number[],
  idx: number[],
  base: number,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  uRep: number,
  vRep: number
): number {
  pos.push(...p0, ...p1, ...p2, ...p3);
  uv.push(0, 0, uRep, 0, uRep, vRep, 0, vRep);
  idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  return base + 4;
}

function buildBuildingGeometry(
  b: BuildingData,
  groundY: number,
  idx: number
): {
  walls: THREE.BufferGeometry;
  roof: THREE.BufferGeometry;
  ridge: THREE.BufferGeometry | null;
  chimney: THREE.BufferGeometry | null;
  levels: number;
  isFlat: boolean;
} {
  const poly = b.p;
  const eaveY = groundY + b.h;
  const baseY = groundY - 3.6;
  const levels = Math.max(1, Math.min(3, b.lv ?? (b.h >= 6.2 ? 2 : 1)));

  // Ensure consistent CCW winding
  let signedArea = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    signedArea += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  }
  const ordered = signedArea < 0 ? [...poly].reverse() : poly;
  const area = Math.abs(signedArea) * 0.5;

  // Oriented bounding box along longest edge
  let bestLenSq = 0;
  let uX = 1;
  let uZ = 0;
  for (let i = 0; i < ordered.length; i++) {
    const [ax, az] = ordered[i];
    const [bx, bz] = ordered[(i + 1) % ordered.length];
    const dx = bx - ax;
    const dz = bz - az;
    const lSq = dx * dx + dz * dz;
    if (lSq > bestLenSq) {
      bestLenSq = lSq;
      const len = Math.sqrt(lSq) || 1;
      uX = dx / len;
      uZ = dz / len;
    }
  }
  const vX = -uZ;
  const vZ = uX;

  let minU = Infinity,
    maxU = -Infinity,
    minV = Infinity,
    maxV = -Infinity;
  for (const [px, pz] of ordered) {
    const pu = px * uX + pz * uZ;
    const pv = px * vX + pz * vZ;
    if (pu < minU) minU = pu;
    if (pu > maxU) maxU = pu;
    if (pv < minV) minV = pv;
    if (pv > maxV) maxV = pv;
  }

  const spanU = maxU - minU;
  const spanV = maxV - minV;
  const rectArea = spanU * spanV;
  const fillRatio = rectArea > 1 ? area / rectArea : 0;

  let rUX = uX,
    rUZ = uZ,
    rVX = vX,
    rVZ = vZ;
  let rMinU = minU,
    rMaxU = maxU,
    rMinV = minV,
    rMaxV = maxV;
  if (spanV > spanU) {
    rUX = vX;
    rUZ = vZ;
    rVX = uX;
    rVZ = uZ;
    rMinU = minV;
    rMaxU = maxV;
    rMinV = minU;
    rMaxV = maxU;
  }
  const longSpan = rMaxU - rMinU;
  const shortSpan = rMaxV - rMinV;
  const midV = (rMinV + rMaxV) * 0.5;
  const toWorld = (u: number, v: number): [number, number] => [
    u * rUX + v * rVX,
    u * rUZ + v * rVZ,
  ];

  let roofShape: RoofShape = b.rf || (fillRatio >= 0.74 ? 'gable' : 'hipped');
  if (roofShape !== 'flat' && roofShape !== 'pyramidal' && fillRatio < 0.68) {
    roofShape = 'hipped';
  }
  const defaultRise = Math.min(3.8, Math.max(1.4, shortSpan * 0.34));
  const roofRise =
    roofShape === 'flat'
      ? 0
      : b.rh !== undefined
        ? Math.max(0.7, Math.min(6.2, b.rh))
        : defaultRise;

  // Base wall quads — vScale = 1 maps cleanly across `levels` window rows
  const wallPos: number[] = [];
  const wallUv: number[] = [];
  const wallIdx: number[] = [];
  let vBase = 0;

  const isFlat = roofShape === 'flat';
  const wallTopY = isFlat ? eaveY + 0.42 : eaveY;

  for (let i = 0; i < ordered.length; i++) {
    const [ax, az] = ordered[i];
    const [bx, bz] = ordered[(i + 1) % ordered.length];
    const segLen = Math.hypot(bx - ax, bz - az);
    const uScale = Math.max(0.5, segLen / 8.5);
    const vScale = 1.0;

    // Lower buried foundation skirt (uses stone plinth band v=0..0.08 so windows never stretch!)
    wallPos.push(
      ax, baseY, az,
      bx, baseY, bz,
      bx, groundY, bz,
      ax, groundY, az
    );
    wallUv.push(0, 0, uScale, 0, uScale, 0.08, 0, 0.08);
    wallIdx.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
    vBase += 4;

    // Main facade walls cleanly above downhill ground
    wallPos.push(
      ax, groundY, az,
      bx, groundY, bz,
      bx, wallTopY, bz,
      ax, wallTopY, az
    );
    wallUv.push(0, 0, uScale, 0, uScale, vScale, 0, vScale);
    wallIdx.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
    vBase += 4;
  }

  const roofPos: number[] = [];
  const roofUv: number[] = [];
  const roofIdx: number[] = [];
  let rBase = 0;
  let ridge: THREE.BufferGeometry | null = null;
  let chimney: THREE.BufferGeometry | null = null;

  if (roofShape === 'flat') {
    // Flat roof recessed slightly inside the 0.42m parapet wall (attyka)
    const shape = new THREE.Shape();
    ordered.forEach(([px, pz], i) => {
      if (i === 0) shape.moveTo(px, -pz);
      else shape.lineTo(px, -pz);
    });
    shape.closePath();
    const sg = new THREE.ShapeGeometry(shape);
    sg.rotateX(-Math.PI / 2);
    sg.translate(0, eaveY + 0.12, 0);
    const sgPos = sg.attributes.position as THREE.BufferAttribute;
    const sgUv = sg.attributes.uv as THREE.BufferAttribute;
    const sgIdx = sg.index!;
    for (let i = 0; i < sgPos.count; i++) {
      roofPos.push(sgPos.getX(i), sgPos.getY(i), sgPos.getZ(i));
      roofUv.push(sgUv.getX(i) * 0.2, sgUv.getY(i) * 0.2);
    }
    for (let i = 0; i < sgIdx.count; i++) {
      roofIdx.push(rBase + sgIdx.getX(i));
    }
    rBase += sgPos.count;
    sg.dispose();
  } else if (roofShape === 'shed' && fillRatio >= 0.72 && longSpan > 2.4 && shortSpan > 2.4) {
    // Single-sloped monopitch roof (dach jednospadowy)
    const highY = eaveY + roofRise;
    const [g1L_x, g1L_z] = toWorld(rMinU, rMinV);
    const [g1R_x, g1R_z] = toWorld(rMinU, rMaxV);
    wallPos.push(g1L_x, eaveY, g1L_z, g1R_x, eaveY, g1R_z, g1R_x, highY, g1R_z);
    wallUv.push(0, 0, shortSpan / 8.5, 0, shortSpan / 8.5, 0.3);
    wallIdx.push(vBase, vBase + 1, vBase + 2);
    vBase += 3;

    const [g2L_x, g2L_z] = toWorld(rMaxU, rMaxV);
    const [g2R_x, g2R_z] = toWorld(rMaxU, rMinV);
    wallPos.push(g2L_x, eaveY, g2L_z, g2R_x, eaveY, g2R_z, g2L_x, highY, g2L_z);
    wallUv.push(0, 0, shortSpan / 8.5, 0, 0, 0.3);
    wallIdx.push(vBase, vBase + 1, vBase + 2);
    vBase += 3;

    // Back elevated wall along rMaxV
    vBase = pushQuad(
      wallPos,
      wallUv,
      wallIdx,
      vBase,
      [g1R_x, eaveY, g1R_z],
      [g2L_x, eaveY, g2L_z],
      [g2L_x, highY, g2L_z],
      [g1R_x, highY, g1R_z],
      longSpan / 8.5,
      0.32
    );

    const overhang = 0.42;
    const [p00x, p00z] = toWorld(rMinU - overhang, rMinV - overhang);
    const [p10x, p10z] = toWorld(rMaxU + overhang, rMinV - overhang);
    const [p11x, p11z] = toWorld(rMaxU + overhang, rMaxV + overhang);
    const [p01x, p01z] = toWorld(rMinU - overhang, rMaxV + overhang);
    const slopeLen = Math.hypot(shortSpan + overhang * 2, roofRise);
    rBase = pushQuad(
      roofPos,
      roofUv,
      roofIdx,
      rBase,
      [p00x, eaveY - 0.1, p00z],
      [p10x, eaveY - 0.1, p10z],
      [p11x, highY + 0.08, p11z],
      [p01x, highY + 0.08, p01z],
      (longSpan + overhang * 2) / 3.8,
      slopeLen / 3.4
    );
  } else if (roofShape === 'gable' && fillRatio >= 0.72 && longSpan > 2.6 && shortSpan > 2.6) {
    // True pitched gable roof (dach dwuspadowy)
    const overhang = 0.46;
    const ridgeY = eaveY + roofRise;

    const [g1L_x, g1L_z] = toWorld(rMinU, rMinV);
    const [g1R_x, g1R_z] = toWorld(rMinU, rMaxV);
    const [g1T_x, g1T_z] = toWorld(rMinU, midV);
    wallPos.push(
      g1L_x, eaveY, g1L_z,
      g1R_x, eaveY, g1R_z,
      g1T_x, ridgeY, g1T_z
    );
    wallUv.push(0, 0, shortSpan / 8.5, 0, (shortSpan * 0.5) / 8.5, roofRise / 5.5);
    wallIdx.push(vBase, vBase + 1, vBase + 2);
    vBase += 3;

    const [g2L_x, g2L_z] = toWorld(rMaxU, rMaxV);
    const [g2R_x, g2R_z] = toWorld(rMaxU, rMinV);
    const [g2T_x, g2T_z] = toWorld(rMaxU, midV);
    wallPos.push(
      g2L_x, eaveY, g2L_z,
      g2R_x, eaveY, g2R_z,
      g2T_x, ridgeY, g2T_z
    );
    wallUv.push(0, 0, shortSpan / 8.5, 0, (shortSpan * 0.5) / 8.5, roofRise / 5.5);
    wallIdx.push(vBase, vBase + 1, vBase + 2);
    vBase += 3;

    const u0 = rMinU - overhang;
    const u1 = rMaxU + overhang;
    const v0 = rMinV - overhang;
    const v1 = rMaxV + overhang;

    const [p00x, p00z] = toWorld(u0, v0);
    const [p10x, p10z] = toWorld(u1, v0);
    const [p1mx, p1mz] = toWorld(u1, midV);
    const [p0mx, p0mz] = toWorld(u0, midV);
    const [p11x, p11z] = toWorld(u1, v1);
    const [p01x, p01z] = toWorld(u0, v1);

    const slopeLen = Math.hypot(shortSpan * 0.5 + overhang, roofRise);
    const uRep = (longSpan + overhang * 2) / 3.8;
    const vRep = slopeLen / 3.4;

    rBase = pushQuad(
      roofPos,
      roofUv,
      roofIdx,
      rBase,
      [p00x, eaveY - 0.12, p00z],
      [p10x, eaveY - 0.12, p10z],
      [p1mx, ridgeY, p1mz],
      [p0mx, ridgeY, p0mz],
      uRep,
      vRep
    );
    rBase = pushQuad(
      roofPos,
      roofUv,
      roofIdx,
      rBase,
      [p11x, eaveY - 0.12, p11z],
      [p01x, eaveY - 0.12, p01z],
      [p0mx, ridgeY, p0mz],
      [p1mx, ridgeY, p1mz],
      uRep,
      vRep
    );

    // Architectural ridge cap (kalenica)
    const ridgeGeom = new THREE.BoxGeometry(longSpan + overhang * 2 + 0.08, 0.16, 0.24);
    const [rcx, rcz] = toWorld((u0 + u1) * 0.5, midV);
    ridgeGeom.rotateY(Math.atan2(-rUZ, rUX));
    ridgeGeom.translate(rcx, ridgeY + 0.03, rcz);
    ridge = ridgeGeom;
  } else if (roofShape === 'hipped' && fillRatio >= 0.72 && longSpan > 3.2 && shortSpan > 2.6) {
    // True 4-slope hipped roof (dach czterospadowy) with shortened ridge
    const overhang = 0.44;
    const ridgeY = eaveY + roofRise;
    const ridgeInset = Math.min(longSpan * 0.36, shortSpan * 0.42);
    const ru0 = rMinU + ridgeInset;
    const ru1 = rMaxU - ridgeInset;

    const u0 = rMinU - overhang;
    const u1 = rMaxU + overhang;
    const v0 = rMinV - overhang;
    const v1 = rMaxV + overhang;

    const [p00x, p00z] = toWorld(u0, v0);
    const [p10x, p10z] = toWorld(u1, v0);
    const [p11x, p11z] = toWorld(u1, v1);
    const [p01x, p01z] = toWorld(u0, v1);
    const [rm0x, rm0z] = toWorld(ru0, midV);
    const [rm1x, rm1z] = toWorld(ru1, midV);

    const slopeLen = Math.hypot(shortSpan * 0.5 + overhang, roofRise);
    const uRep = (longSpan + overhang * 2) / 3.8;
    const vRep = slopeLen / 3.4;

    // Two trapezoidal side slopes
    rBase = pushQuad(
      roofPos,
      roofUv,
      roofIdx,
      rBase,
      [p00x, eaveY - 0.12, p00z],
      [p10x, eaveY - 0.12, p10z],
      [rm1x, ridgeY, rm1z],
      [rm0x, ridgeY, rm0z],
      uRep,
      vRep
    );
    rBase = pushQuad(
      roofPos,
      roofUv,
      roofIdx,
      rBase,
      [p11x, eaveY - 0.12, p11z],
      [p01x, eaveY - 0.12, p01z],
      [rm0x, ridgeY, rm0z],
      [rm1x, ridgeY, rm1z],
      uRep,
      vRep
    );
    // Two triangular hipped ends
    roofPos.push(p01x, eaveY - 0.12, p01z, p00x, eaveY - 0.12, p00z, rm0x, ridgeY, rm0z);
    roofUv.push(0, 0, shortSpan / 3.8, 0, (shortSpan * 0.5) / 3.8, vRep);
    roofIdx.push(rBase, rBase + 1, rBase + 2);
    rBase += 3;

    roofPos.push(p10x, eaveY - 0.12, p10z, p11x, eaveY - 0.12, p11z, rm1x, ridgeY, rm1z);
    roofUv.push(0, 0, shortSpan / 3.8, 0, (shortSpan * 0.5) / 3.8, vRep);
    roofIdx.push(rBase, rBase + 1, rBase + 2);
    rBase += 3;

    const ridgeLen = Math.max(0.4, ru1 - ru0);
    const ridgeGeom = new THREE.BoxGeometry(ridgeLen + 0.15, 0.16, 0.24);
    const [rcx, rcz] = toWorld((ru0 + ru1) * 0.5, midV);
    ridgeGeom.rotateY(Math.atan2(-rUZ, rUX));
    ridgeGeom.translate(rcx, ridgeY + 0.03, rcz);
    ridge = ridgeGeom;
  } else {
    // Pyramidal / radial hipped roof for irregular, L-shaped, or square footprints
    let cx = 0,
      cz = 0;
    for (const [vx, vz] of ordered) {
      cx += vx;
      cz += vz;
    }
    cx /= ordered.length;
    cz /= ordered.length;

    const apexY = eaveY + Math.max(1.2, roofRise);
    const expanded: [number, number][] = ordered.map(([vx, vz]) => {
      const dx = vx - cx;
      const dz = vz - cz;
      const d = Math.hypot(dx, dz) || 1;
      return [vx + (dx / d) * 0.38, vz + (dz / d) * 0.38];
    });

    for (let i = 0; i < expanded.length; i++) {
      const [ax, az] = expanded[i];
      const [bx, bz] = expanded[(i + 1) % expanded.length];
      const edgeLen = Math.hypot(bx - ax, bz - az);
      const slopeLen = Math.hypot((ax + bx) * 0.5 - cx, (az + bz) * 0.5 - cz);
      roofPos.push(
        ax, eaveY - 0.1, az,
        bx, eaveY - 0.1, bz,
        cx, apexY, cz
      );
      roofUv.push(0, 0, edgeLen / 3.8, 0, (edgeLen * 0.5) / 3.8, slopeLen / 3.4);
      roofIdx.push(rBase, rBase + 1, rBase + 2);
      rBase += 3;
    }
  }

  // Brick chimney for residential buildings (pitched or flat)
  const isResidential =
    b.t === 'house' ||
    b.t === 'detached' ||
    b.t === 'presbytery' ||
    (b.t === 'yes' && area >= 55);
  if (isResidential) {
    const chU = rMinU + longSpan * (idx % 2 === 0 ? 0.34 : 0.66);
    const chV = midV + (idx % 3 === 0 ? 0.55 : -0.55);
    const [chX, chZ] = toWorld(chU, chV);
    chimney = buildChimneyGeometry(chX, chZ, eaveY + 0.1, eaveY + roofRise + 1.05);
  }

  const walls = new THREE.BufferGeometry();
  walls.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
  walls.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));
  walls.setIndex(wallIdx);
  walls.computeVertexNormals();

  const roof = new THREE.BufferGeometry();
  roof.setAttribute('position', new THREE.Float32BufferAttribute(roofPos, 3));
  roof.setAttribute('uv', new THREE.Float32BufferAttribute(roofUv, 2));
  roof.setIndex(roofIdx);
  roof.computeVertexNormals();

  return { walls, roof, ridge, chimney, levels, isFlat };
}

export class BuildingsSystem {
  public readonly group = new THREE.Group();
  public readonly collision = new CollisionGrid();
  private readonly wallMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly roofMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly roofBaseRoughness: number[] = [];

  constructor(
    data: MarkowaData,
    terrain: TerrainSystem,
    lod2Buffer?: ArrayBuffer | null
  ) {
    const wallPalettes = [
      { color: '#efe5d4', timber: false },
      { color: '#e6d3b3', timber: false },
      { color: '#f2f0ea', timber: false },
      { color: '#e4c3ad', timber: false },
      { color: '#d5d8dc', timber: false },
      { color: '#6b4c35', timber: true },
    ];

    const roofPalettes: { color: string; style: 'tile' | 'slate' | 'metal' | 'thatch' }[] = [
      { color: '#a8472e', style: 'tile' },   // 0: terracotta red tile
      { color: '#383d46', style: 'slate' },  // 1: dark anthracite / slate
      { color: '#5c3b2a', style: 'metal' },  // 2: warm dark brown metal
      { color: '#354f3a', style: 'metal' },  // 3: dark forest green metal
      { color: '#8d949c', style: 'metal' },  // 4: galvanized silver-grey steel / eternit
      { color: '#6e272c', style: 'metal' },  // 5: deep burgundy metal
      { color: '#8b734b', style: 'thatch' }, // 6: weathered thatch / straw
    ];

    // Wall buckets keyed by `${paletteIdx}:${levels}:${withWindows ? 1 : 0}`
    const wallBuckets = new Map<
      string,
      { paletteIdx: number; levels: number; withWindows: boolean; geoms: THREE.BufferGeometry[] }
    >();
    const roofBuckets: THREE.BufferGeometry[][] = roofPalettes.map(() => []);
    const flatRoofGeoms: THREE.BufferGeometry[] = [];
    const ridgeGeoms: THREE.BufferGeometry[] = [];
    const chimneyGeoms: THREE.BufferGeometry[] = [];

    // Parse optional real 3D triangulated GUGiK LoD2 RoofSurface + WallSurface binary
    let hasLod2Mesh = false;
    if (lod2Buffer && lod2Buffer.byteLength >= 8) {
      const view = new DataView(lod2Buffer);
      const magic =
        String.fromCharCode(view.getUint8(0)) +
        String.fromCharCode(view.getUint8(1)) +
        String.fromCharCode(view.getUint8(2)) +
        String.fromCharCode(view.getUint8(3));
      if (magic === 'LOD2') {
        hasLod2Mesh = true;
        const numGroups = view.getUint32(4, true);
        let offset = 8;
        for (let g = 0; g < numGroups && offset + 8 <= lod2Buffer.byteLength; g++) {
          const kind = view.getUint8(offset);
          const palIdx = view.getUint8(offset + 1);
          const levels = view.getUint8(offset + 2);
          const withWin = view.getUint8(offset + 3) === 1;
          const vertCount = view.getUint32(offset + 4, true);
          offset += 8;
          const byteLen = vertCount * 5 * 4;
          if (offset + byteLen > lod2Buffer.byteLength || vertCount < 3) break;

          const floats = new Float32Array(lod2Buffer, offset, vertCount * 5);
          offset += byteLen;

          const pos = new Float32Array(vertCount * 3);
          const uv = new Float32Array(vertCount * 2);
          const idx = new Uint32Array(vertCount);
          for (let v = 0; v < vertCount; v++) {
            pos[v * 3] = floats[v * 5];
            pos[v * 3 + 1] = floats[v * 5 + 1];
            pos[v * 3 + 2] = floats[v * 5 + 2];
            uv[v * 2] = floats[v * 5 + 3];
            uv[v * 2 + 1] = floats[v * 5 + 4];
            idx[v] = v;
          }

          const geom = new THREE.BufferGeometry();
          geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
          geom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
          geom.setIndex(new THREE.BufferAttribute(idx, 1));
          geom.computeVertexNormals();

          if (kind === 0) {
            const pClamped = Math.min(wallPalettes.length - 1, palIdx);
            const fClamped = Math.max(1, Math.min(3, levels));
            const bucketKey = `${pClamped}:${fClamped}:${withWin ? 1 : 0}`;
            let bucket = wallBuckets.get(bucketKey);
            if (!bucket) {
              bucket = {
                paletteIdx: pClamped,
                levels: fClamped,
                withWindows: withWin,
                geoms: [],
              };
              wallBuckets.set(bucketKey, bucket);
            }
            bucket.geoms.push(geom);
          } else if (kind === 1) {
            const rClamped = Math.min(roofBuckets.length - 1, palIdx);
            roofBuckets[rClamped].push(geom);
          } else if (kind === 2) {
            flatRoofGeoms.push(geom);
          } else {
            geom.dispose();
          }
        }
      }
    }

    data.buildings.forEach((b, idx) => {
      if (b.p.length < 3) return;
      this.collision.addPolygon(b.p);

      let minGroundY = Infinity;
      let cx = 0;
      let cz = 0;
      for (const [vx, vz] of b.p) {
        const y = terrain.getHeightAt(vx, vz);
        if (y < minGroundY) minGroundY = y;
        cx += vx;
        cz += vz;
      }
      cx /= b.p.length;
      cz /= b.p.length;

      // Skip procedural walls/roof when real triangulated LoD2 mesh is loaded for this building
      if (hasLod2Mesh && b.lod2 === 1) {
        const isResidential =
          b.t === 'house' || b.t === 'detached' || b.t === 'presbytery';
        if (isResidential) {
          const eaveTop = minGroundY + b.h;
          chimneyGeoms.push(
            buildChimneyGeometry(cx + (idx % 2 === 0 ? 1.1 : -1.1), cz, eaveTop + 0.1, eaveTop + (b.rh ?? 1.8) + 1.05)
          );
        }
        return;
      }

      const { walls, roof, ridge, chimney, levels, isFlat } = buildBuildingGeometry(b, minGroundY, idx);

      const isOutbuilding =
        b.t === 'outbuilding' ||
        b.t === 'stable' ||
        b.t === 'farm_auxiliary' ||
        b.t === 'garage' ||
        b.t === 'shed' ||
        b.t === 'roof' ||
        b.h < 3.4;

      const wallIdx = isOutbuilding
        ? idx % 3 === 0
          ? 5
          : idx % 5
        : idx % 5;

      const winFloors = isOutbuilding ? 1 : levels;
      const withWindows = !isOutbuilding;
      const bucketKey = `${wallIdx}:${winFloors}:${withWindows ? 1 : 0}`;
      let bucket = wallBuckets.get(bucketKey);
      if (!bucket) {
        bucket = { paletteIdx: wallIdx, levels: winFloors, withWindows, geoms: [] };
        wallBuckets.set(bucketKey, bucket);
      }
      bucket.geoms.push(walls);

      if (isFlat) {
        flatRoofGeoms.push(roof);
      } else {
        let roofIdx =
          b.rc !== undefined
            ? Math.max(0, Math.min(roofPalettes.length - 1, b.rc))
            : isOutbuilding && idx % 6 === 0
              ? 6
              : idx % 4;
        roofBuckets[roofIdx].push(roof);
      }

      if (ridge) ridgeGeoms.push(ridge);
      if (chimney) chimneyGeoms.push(chimney);
    });

    for (const bucket of wallBuckets.values()) {
      if (bucket.geoms.length === 0) continue;
      const merged = mergeGeometries(bucket.geoms, false);
      bucket.geoms.forEach((g) => g.dispose());
      if (!merged) continue;

      const pal = wallPalettes[bucket.paletteIdx];
      const pbr = createStuccoPBR(pal.color, pal.timber, bucket.withWindows, bucket.levels);
      const mat = new THREE.MeshStandardMaterial({
        map: pbr.map,
        bumpMap: pbr.bumpMap || null,
        bumpScale: 0.08,
        normalMap: pbr.normalMap || null,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: pbr.roughnessMap || null,
        emissive: new THREE.Color(0xffd28a),
        emissiveMap: pbr.emissiveMap || null,
        emissiveIntensity: 0,
        roughness: pal.timber ? 0.9 : 0.85,
        metalness: 0.03,
        side: THREE.DoubleSide,
      });
      this.wallMaterials.push(mat);

      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }

    roofBuckets.forEach((geoms, i) => {
      if (geoms.length === 0) return;
      const merged = mergeGeometries(geoms, false);
      geoms.forEach((g) => g.dispose());
      if (!merged) return;

      const pbr = createRoofTilePBR(roofPalettes[i].color, roofPalettes[i].style);
      const baseRough = roofPalettes[i].style === 'metal' ? 0.45 : 0.78;
      const mat = new THREE.MeshStandardMaterial({
        map: pbr.map,
        bumpMap: pbr.bumpMap || null,
        bumpScale: 0.14,
        normalMap: pbr.normalMap || null,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: pbr.roughnessMap || null,
        roughness: baseRough,
        metalness: roofPalettes[i].style === 'metal' ? 0.34 : 0.06,
        side: THREE.DoubleSide,
      });
      this.roofMaterials.push(mat);
      this.roofBaseRoughness.push(baseRough);

      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    });

    if (flatRoofGeoms.length > 0) {
      const mergedFlat = mergeGeometries(flatRoofGeoms, false);
      flatRoofGeoms.forEach((g) => g.dispose());
      if (mergedFlat) {
        const flatMat = new THREE.MeshStandardMaterial({
          color: 0x3b3e42,
          roughness: 0.92,
          metalness: 0.05,
          side: THREE.DoubleSide,
        });
        this.roofMaterials.push(flatMat);
        this.roofBaseRoughness.push(0.92);
        const flatMesh = new THREE.Mesh(mergedFlat, flatMat);
        flatMesh.receiveShadow = true;
        this.group.add(flatMesh);
      }
    }

    if (ridgeGeoms.length > 0) {
      const mergedRidges = mergeGeometries(ridgeGeoms, false);
      ridgeGeoms.forEach((g) => g.dispose());
      if (mergedRidges) {
        const ridgeMat = new THREE.MeshStandardMaterial({
          color: 0x2e2b29,
          roughness: 0.62,
          metalness: 0.2,
        });
        const ridgeMesh = new THREE.Mesh(mergedRidges, ridgeMat);
        ridgeMesh.castShadow = true;
        this.group.add(ridgeMesh);
      }
    }

    if (chimneyGeoms.length > 0) {
      const mergedChimneys = mergeGeometries(chimneyGeoms, false);
      chimneyGeoms.forEach((g) => g.dispose());
      if (mergedChimneys) {
        const brick = createBrickPBR('#8f3f31');
        const chimneyMat = new THREE.MeshStandardMaterial({
          map: brick.map,
          normalMap: brick.normalMap || null,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: brick.roughnessMap || null,
          roughness: 0.86,
        });
        const chimneyMesh = new THREE.Mesh(mergedChimneys, chimneyMat);
        chimneyMesh.castShadow = true;
        chimneyMesh.receiveShadow = true;
        this.group.add(chimneyMesh);
      }
    }
  }

  public setNightWarmth(intensity: number): void {
    for (const m of this.wallMaterials) {
      m.emissiveIntensity = intensity * 1.45;
    }
  }

  public setWeatherWetness(wetness: number): void {
    this.roofMaterials.forEach((m, i) => {
      m.roughness = THREE.MathUtils.lerp(this.roofBaseRoughness[i], 0.22, wetness);
    });
  }
}
