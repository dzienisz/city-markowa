import * as THREE from 'three';
import { TerrainSystem } from './terrain';

export interface FootprintHeights {
  minY: number;
  maxY: number;
  centerY: number;
  avgY: number;
  span: number;
}

/**
 * Samples a 3x3 rotated grid over a building/terrace footprint on the rendered terrain mesh.
 */
export function sampleFootprint(
  terrain: TerrainSystem,
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  rotY = 0
): FootprintHeights {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  let minY = Infinity;
  let maxY = -Infinity;
  let sum = 0;
  let count = 0;

  for (const fx of [-1, 0, 1]) {
    for (const fz of [-1, 0, 1]) {
      const lx = fx * halfW;
      const lz = fz * halfD;
      const wx = cx + lx * cos + lz * sin;
      const wz = cz - lx * sin + lz * cos;
      const h = terrain.getHeightAt(wx, wz);
      if (h < minY) minY = h;
      if (h > maxY) maxY = h;
      sum += h;
      count++;
    }
  }

  const centerY = terrain.getHeightAt(cx, cz);
  return {
    minY,
    maxY,
    centerY,
    avgY: sum / count,
    span: maxY - minY,
  };
}

/**
 * Creates a tailored architectural plinth / retaining terrace box from bottomLocalY up to topLocalY.
 */
export function createPlinthMesh(
  width: number,
  depth: number,
  topLocalY: number,
  bottomLocalY: number,
  mat: THREE.Material
): THREE.Mesh {
  const h = Math.max(0.3, topLocalY - bottomLocalY);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, h, depth), mat);
  mesh.position.y = bottomLocalY + h * 0.5;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export interface StairRampRegistration {
  terrain: TerrainSystem;
  originX: number;
  originY: number;
  originZ: number;
}

/**
 * Builds solid entrance stairs descending along (dirX, dirZ) from topLocalY down to groundLocalY.
 * Every tread block extends below groundLocalY so steps never float on steep slopes.
 * Optionally registers a linear WalkableRamp so characters climb flush on top of the treads.
 */
export function buildEntranceSteps(
  parent: THREE.Group,
  localX: number,
  localZ: number,
  width: number,
  topLocalY: number,
  groundLocalY: number,
  dirX: number,
  dirZ: number,
  mat: THREE.Material,
  cheekMat?: THREE.Material,
  rampReg?: StairRampRegistration
): void {
  const drop = topLocalY - groundLocalY;
  const dirLen = Math.hypot(dirX, dirZ) || 1;
  const nDirX = dirX / dirLen;
  const nDirZ = dirZ / dirLen;
  const yaw = Math.atan2(nDirX, nDirZ);

  const stairGroup = new THREE.Group();
  stairGroup.position.set(localX, 0, localZ);
  stairGroup.rotation.y = yaw;

  const buriedBase = groundLocalY - 0.45;

  if (drop <= 0.16) {
    const slabTop = topLocalY;
    const slabBottom = Math.min(slabTop - 0.22, groundLocalY - 0.3);
    const h = slabTop - slabBottom;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(width, h, 0.9), mat);
    slab.position.set(0, slabBottom + h * 0.5, 0.45);
    slab.castShadow = true;
    slab.receiveShadow = true;
    stairGroup.add(slab);
    parent.add(stairGroup);
    return;
  }

  const steps = Math.max(2, Math.min(14, Math.ceil(drop / 0.24)));
  const stepH = drop / steps;
  const treadD = 0.42;
  const totalRun = steps * treadD;

  for (let i = 0; i < steps; i++) {
    const stepTop = topLocalY - (i + 1) * stepH;
    // Last step sits slightly above groundLocalY while its body reaches buriedBase
    const actualTop = Math.max(stepTop, groundLocalY - 0.04);
    const h = Math.max(0.22, actualTop - buriedBase);
    const stepWidth = i === steps - 1 ? width + 0.2 : width;
    const step = new THREE.Mesh(new THREE.BoxGeometry(stepWidth, h, treadD + 0.04), mat);
    step.position.set(0, buriedBase + h * 0.5, (i + 0.5) * treadD);
    step.castShadow = true;
    step.receiveShadow = true;
    stairGroup.add(step);
  }

  if (cheekMat && width >= 4.0 && steps >= 3) {
    const cheekW = 0.24;
    const topFront = topLocalY + 0.16;
    const topBack = groundLocalY + 0.26;
    const zEnd = totalRun + 0.08;
    const shape = new THREE.Shape();
    shape.moveTo(0, buriedBase);
    shape.lineTo(zEnd, buriedBase);
    shape.lineTo(zEnd, topBack);
    shape.lineTo(0, topFront);
    shape.closePath();
    const cheekGeom = new THREE.ExtrudeGeometry(shape, {
      depth: cheekW,
      bevelEnabled: false,
    });
    // ExtrudeGeometry builds in XY plane along +Z; rotate so X->+Z, Y->+Y, Z->-X
    cheekGeom.rotateY(-Math.PI / 2);
    cheekGeom.translate(cheekW * 0.5, 0, 0);
    for (const side of [-1, 1]) {
      const cMesh = new THREE.Mesh(cheekGeom, cheekMat);
      cMesh.position.set(side * (width * 0.5 + cheekW * 0.5 - 0.01), 0, 0);
      cMesh.castShadow = true;
      cMesh.receiveShadow = true;
      stairGroup.add(cMesh);
    }
  }

  if (rampReg) {
    rampReg.terrain.registerWalkableRamp({
      startX: rampReg.originX + localX,
      startZ: rampReg.originZ + localZ,
      dirX: nDirX,
      dirZ: nDirZ,
      halfW: width * 0.5 + 0.15,
      run: totalRun,
      topY: rampReg.originY + topLocalY + 0.02,
      bottomY: rampReg.originY + groundLocalY,
    });
  }

  parent.add(stairGroup);
}

function pushQuad(
  pos: number[],
  uv: number[],
  idx: number[],
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  u0: number,
  v0: number,
  u1: number,
  v1: number
): void {
  const base = pos.length / 3;
  pos.push(...p0, ...p1, ...p2, ...p3);
  uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
  idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/**
 * Builds a 3D terrain-conforming path ribbon in local coordinates relative to (originX, originZ)
 * with vertical side curbs and end caps extending skirtDepth below the terrain.
 */
export function buildTerrainConformingPath(
  terrain: TerrainSystem,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  width: number,
  mat: THREE.Material,
  lift = 0.09,
  skirtDepth = 0.55,
  segLen = 2.0,
  originX = 0,
  originZ = 0
): THREE.Mesh {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz) || 1;
  const nx = -dz / len;
  const nz = dx / len;
  const hw = width * 0.5;
  const segs = Math.max(2, Math.ceil(len / segLen));

  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const wx0 = ax + dx * t0;
    const wz0 = az + dz * t0;
    const wx1 = ax + dx * t1;
    const wz1 = az + dz * t1;

    const l0x = wx0 - nx * hw;
    const l0z = wz0 - nz * hw;
    const r0x = wx0 + nx * hw;
    const r0z = wz0 + nz * hw;
    const l1x = wx1 - nx * hw;
    const l1z = wz1 - nz * hw;
    const r1x = wx1 + nx * hw;
    const r1z = wz1 + nz * hw;

    const tl0 = terrain.getHeightAt(l0x, l0z) + lift;
    const tr0 = terrain.getHeightAt(r0x, r0z) + lift;
    const tl1 = terrain.getHeightAt(l1x, l1z) + lift;
    const tr1 = terrain.getHeightAt(r1x, r1z) + lift;

    const bl0 = tl0 - lift - skirtDepth;
    const br0 = tr0 - lift - skirtDepth;
    const bl1 = tl1 - lift - skirtDepth;
    const br1 = tr1 - lift - skirtDepth;

    const v0 = (t0 * len) / 3.0;
    const v1 = (t1 * len) / 3.0;
    const uW = width / 3.0;

    // Local coordinates
    const L0: [number, number, number] = [l0x - originX, tl0, l0z - originZ];
    const R0: [number, number, number] = [r0x - originX, tr0, r0z - originZ];
    const L1: [number, number, number] = [l1x - originX, tl1, l1z - originZ];
    const R1: [number, number, number] = [r1x - originX, tr1, r1z - originZ];

    const BL0: [number, number, number] = [l0x - originX, bl0, l0z - originZ];
    const BR0: [number, number, number] = [r0x - originX, br0, r0z - originZ];
    const BL1: [number, number, number] = [l1x - originX, bl1, l1z - originZ];
    const BR1: [number, number, number] = [r1x - originX, br1, r1z - originZ];

    // Top face (normal +Y)
    pushQuad(pos, uv, idx, L0, R0, R1, L1, 0, v0, uW, v1);
    // Left curb (normal -n)
    pushQuad(pos, uv, idx, BL0, L0, L1, BL1, 0, v0, uW * 0.2, v1);
    // Right curb (normal +n)
    pushQuad(pos, uv, idx, BR1, R1, R0, BR0, 0, v1, uW * 0.2, v0);

    // Start cap (normal -dir)
    if (i === 0) {
      pushQuad(pos, uv, idx, BL0, BR0, R0, L0, 0, 0, uW, 0.2);
    }
    // End cap (normal +dir)
    if (i === segs - 1) {
      pushQuad(pos, uv, idx, BR1, BL1, L1, R1, 0, 0, uW, 0.2);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geom.setIndex(idx);
  geom.computeVertexNormals();

  const mesh = new THREE.Mesh(geom, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds a terrain-conforming solid masonry/ochre wall following the hillside via skewed prisms.
 * Coordinates are emitted relative to (originX, originZ) so the group fits cleanly inside a landmark group at (x, 0, z).
 */
export function buildTerrainConformingWall(
  terrain: TerrainSystem,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  height: number,
  thickness: number,
  mat: THREE.Material,
  segLen = 2.4,
  sink = 0.75,
  originX = 0,
  originZ = 0
): THREE.Group {
  const group = new THREE.Group();
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz) || 1;
  const nx = -dz / len;
  const nz = dx / len;
  const ht = thickness * 0.5;
  const segs = Math.max(1, Math.ceil(len / segLen));

  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const x0 = ax + dx * t0;
    const z0 = az + dz * t0;
    const x1 = ax + dx * t1;
    const z1 = az + dz * t1;
    const h0 = terrain.getHeightAt(x0, z0);
    const h1 = terrain.getHeightAt(x1, z1);

    const p0L = [x0 - nx * ht - originX, z0 - nz * ht - originZ] as const;
    const p0R = [x0 + nx * ht - originX, z0 + nz * ht - originZ] as const;
    const p1L = [x1 - nx * ht - originX, z1 - nz * ht - originZ] as const;
    const p1R = [x1 + nx * ht - originX, z1 + nz * ht - originZ] as const;

    const tl0: [number, number, number] = [p0L[0], h0 + height, p0L[1]];
    const tr0: [number, number, number] = [p0R[0], h0 + height, p0R[1]];
    const tl1: [number, number, number] = [p1L[0], h1 + height, p1L[1]];
    const tr1: [number, number, number] = [p1R[0], h1 + height, p1R[1]];

    const bl0: [number, number, number] = [p0L[0], h0 - sink, p0L[1]];
    const br0: [number, number, number] = [p0R[0], h0 - sink, p0R[1]];
    const bl1: [number, number, number] = [p1L[0], h1 - sink, p1L[1]];
    const br1: [number, number, number] = [p1R[0], h1 - sink, p1R[1]];

    const u0 = (t0 * len) / 3.0;
    const u1 = (t1 * len) / 3.0;
    const vH = (height + sink) / 2.2;

    // Top face (normal +Y)
    pushQuad(pos, uv, idx, tl0, tr0, tr1, tl1, u0, 0, u1, 0.25);
    // Left face (normal -n)
    pushQuad(pos, uv, idx, bl0, tl0, tl1, bl1, u0, 0, u1, vH);
    // Right face (normal +n)
    pushQuad(pos, uv, idx, br1, tr1, tr0, br0, u1, 0, u0, vH);
    if (i === 0) {
      pushQuad(pos, uv, idx, bl0, br0, tr0, tl0, 0, 0, 0.3, vH);
    }
    if (i === segs - 1) {
      pushQuad(pos, uv, idx, br1, bl1, tl1, tr1, 0, 0, 0.3, vH);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geom.setIndex(idx);
  geom.computeVertexNormals();

  const mesh = new THREE.Mesh(geom, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

/**
 * Builds a rustic timber fence with posts snapped to terrain and sloped wooden rails connecting consecutive posts.
 */
export function buildTerrainConformingRailFence(
  terrain: TerrainSystem,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  postHeight: number,
  postSpacing: number,
  railHeights: number[],
  mat: THREE.Material,
  originX = 0,
  originZ = 0
): THREE.Group {
  const group = new THREE.Group();
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz) || 1;
  const segs = Math.max(1, Math.round(len / postSpacing));
  const sink = 0.5;

  const postPts: THREE.Vector3[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const wx = ax + dx * t;
    const wz = az + dz * t;
    const wy = terrain.getHeightAt(wx, wz);
    postPts.push(new THREE.Vector3(wx - originX, wy, wz - originZ));

    const totalH = postHeight + sink;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, totalH, 6), mat);
    post.position.set(wx - originX, wy - sink + totalH * 0.5, wz - originZ);
    post.castShadow = true;
    group.add(post);
  }

  const railGeoBase = new THREE.BoxGeometry(0.11, 0.11, 1);
  for (let i = 0; i < postPts.length - 1; i++) {
    const p0 = postPts[i];
    const p1 = postPts[i + 1];
    for (const rh of railHeights) {
      const a = new THREE.Vector3(p0.x, p0.y + rh, p0.z);
      const b = new THREE.Vector3(p1.x, p1.y + rh, p1.z);
      const segVec = new THREE.Vector3().subVectors(b, a);
      const segLen = segVec.length();
      if (segLen < 0.05) continue;
      const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
      const rail = new THREE.Mesh(railGeoBase, mat);
      rail.position.copy(mid);
      rail.scale.set(1, 1, segLen + 0.04);
      rail.lookAt(b);
      rail.castShadow = true;
      group.add(rail);
    }
  }

  return group;
}
