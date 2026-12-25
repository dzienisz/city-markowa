import * as THREE from 'three';
import { MarkowaData } from '../../types';
import { CollisionGrid } from '../buildings';
import { EngineUniforms } from '../light';
import { createNearMaterial } from '../shaders';
import { TerrainEngine } from '../terrain';

export interface ModelExclusion {
  cx: number;
  cz: number;
  radius: number;
}

export interface ModelContext {
  data: MarkowaData;
  terrain: TerrainEngine;
  collision: CollisionGrid;
  uniforms: EngineUniforms;
}

export interface ModelBuildResult {
  group: THREE.Group;
  exclusions: ModelExclusion[];
  update?: (dt: number, elapsed: number) => void;
}

export interface FootprintSample {
  minY: number;
  maxY: number;
  avgY: number;
  centerY: number;
}

export function isInsideExclusions(x: number, z: number, exclusions: ModelExclusion[]): boolean {
  for (let i = 0; i < exclusions.length; i++) {
    const e = exclusions[i];
    const dx = x - e.cx;
    const dz = z - e.cz;
    if (dx * dx + dz * dz <= e.radius * e.radius) return true;
  }
  return false;
}

export function sampleFootprint(
  terrain: TerrainEngine,
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  steps = 4
): FootprintSample {
  let minY = Infinity;
  let maxY = -Infinity;
  let sum = 0;
  let count = 0;
  for (let ix = 0; ix <= steps; ix++) {
    const tx = steps > 0 ? ix / steps : 0.5;
    const x = cx + (tx * 2 - 1) * halfW;
    for (let iz = 0; iz <= steps; iz++) {
      const tz = steps > 0 ? iz / steps : 0.5;
      const z = cz + (tz * 2 - 1) * halfD;
      const y = terrain.getHeightAt(x, z);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      sum += y;
      count++;
    }
  }
  const centerY = terrain.getHeightAt(cx, cz);
  return {
    minY: Number.isFinite(minY) ? minY : centerY,
    maxY: Number.isFinite(maxY) ? maxY : centerY,
    avgY: count > 0 ? sum / count : centerY,
    centerY,
  };
}

export function createCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
  parent.add(mesh);
  return mesh;
}

export function makeTriGeom(verts: number[], uvs?: number[]): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  if (uvs) {
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  } else {
    geom.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((verts.length / 3) * 2), 2));
  }
  geom.computeVertexNormals();
  return geom;
}

export function pushQuadVerts(
  out: number[],
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
  d: [number, number, number]
): void {
  out.push(
    a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2],
    a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]
  );
}

/** Gable roof with ridge along local Z axis. */
export function addGableRoof(
  parent: THREE.Object3D,
  width: number,
  length: number,
  rise: number,
  overhangX: number,
  overhangZ: number,
  mat: THREE.Material,
  x: number,
  eaveY: number,
  z: number,
  thickness = 0.0
): THREE.Mesh {
  const hw = width * 0.5 + overhangX;
  const hl = length * 0.5 + overhangZ;
  const slopeDrop = overhangX > 0 ? (rise / (width * 0.5)) * overhangX : 0;
  const ey = -slopeDrop;
  const ry = rise;
  const v: number[] = [];
  pushQuadVerts(v, [-hw, ey, -hl], [-hw, ey, hl], [0, ry, hl], [0, ry, -hl]);
  pushQuadVerts(v, [hw, ey, hl], [hw, ey, -hl], [0, ry, -hl], [0, ry, hl]);
  if (thickness > 0.001) {
    const t = thickness;
    pushQuadVerts(v, [-hw, ey - t, hl], [-hw, ey - t, -hl], [0, ry - t, -hl], [0, ry - t, hl]);
    pushQuadVerts(v, [hw, ey - t, -hl], [hw, ey - t, hl], [0, ry - t, hl], [0, ry - t, -hl]);
    pushQuadVerts(v, [-hw, ey - t, -hl], [-hw, ey - t, hl], [-hw, ey, hl], [-hw, ey, -hl]);
    pushQuadVerts(v, [hw, ey - t, hl], [hw, ey - t, -hl], [hw, ey, -hl], [hw, ey, hl]);
    v.push(-hw, ey, hl, 0, ry, hl, 0, ry - t, hl, -hw, ey, hl, 0, ry - t, hl, -hw, ey - t, hl);
    v.push(0, ry, hl, hw, ey, hl, hw, ey - t, hl, 0, ry, hl, hw, ey - t, hl, 0, ry - t, hl);
    v.push(0, ry, -hl, -hw, ey, -hl, -hw, ey - t, -hl, 0, ry, -hl, -hw, ey - t, -hl, 0, ry - t, -hl);
    v.push(hw, ey, -hl, 0, ry, -hl, 0, ry - t, -hl, hw, ey, -hl, 0, ry - t, -hl, hw, ey - t, -hl);
  }
  const mesh = new THREE.Mesh(makeTriGeom(v), mat);
  mesh.position.set(x, eaveY, z);
  parent.add(mesh);
  return mesh;
}

/** Hipped roof (kopertowy) with ridge along the longer horizontal axis. */
export function addHippedRoof(
  parent: THREE.Object3D,
  width: number,
  length: number,
  rise: number,
  overhang: number,
  mat: THREE.Material,
  x: number,
  eaveY: number,
  z: number
): THREE.Mesh {
  const hw = width * 0.5 + overhang;
  const hl = length * 0.5 + overhang;
  const v: number[] = [];
  if (length >= width) {
    const ridgeHalf = Math.max(0.2, hl - hw * 0.92);
    pushQuadVerts(v, [-hw, 0, -hl], [-hw, 0, hl], [0, rise, ridgeHalf], [0, rise, -ridgeHalf]);
    pushQuadVerts(v, [hw, 0, hl], [hw, 0, -hl], [0, rise, -ridgeHalf], [0, rise, ridgeHalf]);
    v.push(-hw, 0, hl, hw, 0, hl, 0, rise, ridgeHalf);
    v.push(hw, 0, -hl, -hw, 0, -hl, 0, rise, -ridgeHalf);
  } else {
    const ridgeHalf = Math.max(0.2, hw - hl * 0.92);
    pushQuadVerts(v, [-hw, 0, hl], [hw, 0, hl], [ridgeHalf, rise, 0], [-ridgeHalf, rise, 0]);
    pushQuadVerts(v, [hw, 0, -hl], [-hw, 0, -hl], [-ridgeHalf, rise, 0], [ridgeHalf, rise, 0]);
    v.push(-hw, 0, -hl, -hw, 0, hl, -ridgeHalf, rise, 0);
    v.push(hw, 0, hl, hw, 0, -hl, ridgeHalf, rise, 0);
  }
  const mesh = new THREE.Mesh(makeTriGeom(v), mat);
  mesh.position.set(x, eaveY, z);
  parent.add(mesh);
  return mesh;
}

/** Triangular gable wall facing +Z or -Z (ridge along Z). */
export function addGableWallZ(
  parent: THREE.Object3D,
  width: number,
  rise: number,
  depth: number,
  mat: THREE.Material,
  x: number,
  eaveY: number,
  z: number
): THREE.Mesh {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const v: number[] = [];
  v.push(-hw, 0, hd, hw, 0, hd, 0, rise, hd);
  v.push(hw, 0, -hd, -hw, 0, -hd, 0, rise, -hd);
  pushQuadVerts(v, [-hw, 0, -hd], [-hw, 0, hd], [0, rise, hd], [0, rise, -hd]);
  pushQuadVerts(v, [hw, 0, hd], [hw, 0, -hd], [0, rise, -hd], [0, rise, hd]);
  const mesh = new THREE.Mesh(makeTriGeom(v), mat);
  mesh.position.set(x, eaveY, z);
  parent.add(mesh);
  return mesh;
}

/** Triangular gable wall facing +X or -X (ridge along X). */
export function addGableWallX(
  parent: THREE.Object3D,
  length: number,
  rise: number,
  thickness: number,
  mat: THREE.Material,
  x: number,
  eaveY: number,
  z: number
): THREE.Mesh {
  const mesh = addGableWallZ(parent, length, rise, thickness, mat, x, eaveY, z);
  mesh.rotation.y = Math.PI * 0.5;
  return mesh;
}

/** Shed (lean-to) roof sloping between lowX/lowY and highX/highY along Z length. */
export function addShedRoofZ(
  parent: THREE.Object3D,
  xLow: number,
  xHigh: number,
  yLow: number,
  yHigh: number,
  length: number,
  mat: THREE.Material,
  zCenter: number,
  thickness = 0.22
): THREE.Mesh {
  const hl = length * 0.5;
  const t = thickness;
  const v: number[] = [];
  pushQuadVerts(v, [xLow, yLow, -hl], [xLow, yLow, hl], [xHigh, yHigh, hl], [xHigh, yHigh, -hl]);
  pushQuadVerts(v, [xLow, yLow - t, hl], [xLow, yLow - t, -hl], [xHigh, yHigh - t, -hl], [xHigh, yHigh - t, hl]);
  pushQuadVerts(v, [xLow, yLow - t, -hl], [xLow, yLow - t, hl], [xLow, yLow, hl], [xLow, yLow, -hl]);
  pushQuadVerts(v, [xLow, yLow - t, hl], [xHigh, yHigh - t, hl], [xHigh, yHigh, hl], [xLow, yLow, hl]);
  pushQuadVerts(v, [xHigh, yHigh - t, -hl], [xLow, yLow - t, -hl], [xLow, yLow, -hl], [xHigh, yHigh, -hl]);
  const mesh = new THREE.Mesh(makeTriGeom(v), mat);
  mesh.position.set(0, 0, zCenter);
  parent.add(mesh);
  return mesh;
}

/** Framed Polish window with outer casing, sill, and mullion cross. */
export function addFramedWindow(
  parent: THREE.Object3D,
  w: number,
  h: number,
  depth: number,
  matGlass: THREE.Material,
  matFrame: THREE.Material,
  x: number,
  y: number,
  z: number,
  rotY = 0
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  addBox(g, w + 0.18, h + 0.16, depth * 0.65, matFrame, 0, 0, -depth * 0.15);
  addBox(g, w, h, depth, matGlass, 0, 0, 0.02);
  addBox(g, w + 0.28, 0.1, depth + 0.14, matFrame, 0, -h * 0.5 - 0.05, 0.05);
  if (w > 0.75) addBox(g, 0.06, h, depth + 0.04, matFrame, 0, 0, 0.04);
  if (h > 1.1) addBox(g, w, 0.06, depth + 0.04, matFrame, 0, h * 0.12, 0.04);
  parent.add(g);
  return g;
}

/** Arched lancet/classical window with semicircular crown and stone sill. */
export function addArchedWindow(
  parent: THREE.Object3D,
  w: number,
  h: number,
  depth: number,
  matGlass: THREE.Material,
  matFrame: THREE.Material,
  x: number,
  y: number,
  z: number,
  rotY = 0
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  const r = w * 0.5;
  const rectH = Math.max(0.2, h - r);
  addBox(g, w + 0.24, rectH + 0.12, depth * 0.7, matFrame, 0, -r * 0.5, -depth * 0.12);
  addBox(g, w, rectH, depth, matGlass, 0, -r * 0.5, 0.02);
  const archFrame = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.12, r + 0.12, depth * 0.7, 12, 1, false, 0, Math.PI), matFrame);
  archFrame.rotation.set(Math.PI * 0.5, Math.PI * 0.5, 0);
  archFrame.position.set(0, rectH * 0.5 - r * 0.5, -depth * 0.12);
  g.add(archFrame);
  const archGlass = new THREE.Mesh(new THREE.CylinderGeometry(r, r, depth, 12, 1, false, 0, Math.PI), matGlass);
  archGlass.rotation.set(Math.PI * 0.5, Math.PI * 0.5, 0);
  archGlass.position.set(0, rectH * 0.5 - r * 0.5, 0.02);
  g.add(archGlass);
  addBox(g, w + 0.34, 0.12, depth + 0.16, matFrame, 0, -h * 0.5 - 0.04, 0.05);
  parent.add(g);
  return g;
}

/** Roof dormer (lukarna) protruding along local +Z. */
export function addDormer(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  matWall: THREE.Material,
  matRoof: THREE.Material,
  matGlass: THREE.Material,
  matFrame: THREE.Material,
  x: number,
  y: number,
  z: number,
  rotY = 0
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  addBox(g, w, h, d, matWall, 0, h * 0.5, 0);
  addGableWallZ(g, w, w * 0.45, 0.2, matWall, 0, h, d * 0.5 - 0.1);
  addGableRoof(g, w, d, w * 0.45, 0.22, 0.28, matRoof, 0, h, 0, 0.12);
  addFramedWindow(g, w * 0.56, h * 0.62, 0.14, matGlass, matFrame, 0, h * 0.48, d * 0.5 + 0.02);
  parent.add(g);
  return g;
}

/** Masonry chimney stack with flared cap. */
export function addChimney(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  matBrick: THREE.Material,
  matCap: THREE.Material,
  x: number,
  baseY: number,
  z: number
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, baseY, z);
  addBox(g, w, h, d, matBrick, 0, h * 0.5, 0);
  addBox(g, w + 0.18, 0.16, d + 0.18, matCap, 0, h + 0.06, 0);
  parent.add(g);
  return g;
}

/** Crisp architectural signboard using NoColorSpace canvas texture inside createNearMaterial. */
export function addSignBoard(
  parent: THREE.Object3D,
  text: string,
  subtext: string | null,
  bgHex: string,
  fgHex: string,
  w: number,
  h: number,
  uniforms: EngineUniforms,
  x: number,
  y: number,
  z: number,
  rotY = 0,
  emissive = false
): THREE.Mesh {
  const texW = 512;
  const texH = Math.max(128, Math.round(512 * (h / w)));
  const tex = createCanvasTex(texW, texH, (ctx, cw, ch) => {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = fgHex;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = Math.max(4, Math.round(ch * 0.05));
    ctx.strokeRect(8, 8, cw - 16, ch - 16);
    ctx.globalAlpha = 1;
    ctx.fillStyle = fgHex;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const mainSize = Math.round(ch * (subtext ? 0.34 : 0.44));
    ctx.font = `700 ${Math.min(72, mainSize)}px "Plus Jakarta Sans", Arial, sans-serif`;
    ctx.fillText(text, cw * 0.5, subtext ? ch * 0.39 : ch * 0.5, cw - 36);
    if (subtext) {
      ctx.globalAlpha = 0.85;
      ctx.font = `600 ${Math.max(18, Math.round(ch * 0.19))}px "Plus Jakarta Sans", Arial, sans-serif`;
      ctx.fillText(subtext, cw * 0.5, ch * 0.72, cw - 36);
    }
  });
  const mat = createNearMaterial(emissive ? 7 : 0, 0xffffff, uniforms, { map: tex });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.14), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotY;
  parent.add(mesh);
  return mesh;
}

/** Terrain-conforming stone wall segment between two local points (with optional coping). */
export function addStoneWall(
  parent: THREE.Object3D,
  terrain: TerrainEngine,
  originX: number,
  originZ: number,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  height: number,
  thickness: number,
  matWall: THREE.Material,
  matCap?: THREE.Material,
  stepLen = 4.0
): void {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const segs = Math.max(1, Math.ceil(len / stepLen));
  const yaw = Math.atan2(x1 - x0, z1 - z0);
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const ax = x0 + (x1 - x0) * t0;
    const az = z0 + (z1 - z0) * t0;
    const bx = x0 + (x1 - x0) * t1;
    const bz = z0 + (z1 - z0) * t1;
    const sLen = Math.hypot(bx - ax, bz - az) + 0.08;
    const ya = terrain.getHeightAt(originX + ax, originZ + az);
    const yb = terrain.getHeightAt(originX + bx, originZ + bz);
    const yMin = Math.min(ya, yb) - 1.2;
    const yTop = Math.max(ya, yb) + height;
    const totalH = yTop - yMin;
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(thickness, totalH, sLen), matWall);
    mesh.position.set(originX + mx, yMin + totalH * 0.5, originZ + mz);
    mesh.rotation.y = yaw;
    parent.add(mesh);
    if (matCap) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(thickness + 0.12, 0.12, sLen + 0.04), matCap);
      cap.position.set(originX + mx, yTop + 0.04, originZ + mz);
      cap.rotation.y = yaw;
      parent.add(cap);
    }
  }
}

/** Terrain-conforming rustic timber rail fence or wrought-iron fence with InstancedMesh pickets. */
export function addFenceSegment(
  parent: THREE.Object3D,
  terrain: TerrainEngine,
  originX: number,
  originZ: number,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  yOffset: number,
  height: number,
  matPost: THREE.Material,
  matRail: THREE.Material,
  postSpacing = 2.6,
  rails: number[] = [0.32, 0.72],
  withPickets = false
): void {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const spans = Math.max(1, Math.ceil(len / postSpacing));
  const yaw = Math.atan2(x1 - x0, z1 - z0);
  const picketMatrices: THREE.Matrix4[] = [];

  for (let i = 0; i <= spans; i++) {
    const t = i / spans;
    const px = x0 + (x1 - x0) * t;
    const pz = z0 + (z1 - z0) * t;
    const gy = terrain.getHeightAt(originX + px, originZ + pz) + yOffset;
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(withPickets ? 0.08 : 0.14, height + 0.35, withPickets ? 0.08 : 0.14),
      matPost
    );
    post.position.set(originX + px, gy + height * 0.5 - 0.12, originZ + pz);
    post.rotation.y = yaw;
    parent.add(post);
  }
  for (let i = 0; i < spans; i++) {
    const t0 = i / spans;
    const t1 = (i + 1) / spans;
    const ax = x0 + (x1 - x0) * t0;
    const az = z0 + (z1 - z0) * t0;
    const bx = x0 + (x1 - x0) * t1;
    const bz = z0 + (z1 - z0) * t1;
    const sLen = Math.hypot(bx - ax, bz - az);
    const ya = terrain.getHeightAt(originX + ax, originZ + az) + yOffset;
    const yb = terrain.getHeightAt(originX + bx, originZ + bz) + yOffset;
    const dy = yb - ya;
    const slope = Math.atan2(dy, sLen);
    const actualLen = Math.hypot(sLen, dy) + 0.02;
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    const my = (ya + yb) * 0.5;
    for (const frac of rails) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(withPickets ? 0.045 : 0.07, withPickets ? 0.045 : 0.1, actualLen),
        matRail
      );
      rail.position.set(originX + mx, my + height * frac, originZ + mz);
      rail.rotation.order = 'YXZ';
      rail.rotation.y = yaw;
      rail.rotation.x = -slope;
      parent.add(rail);
    }
    if (withPickets) {
      const pCount = Math.max(3, Math.floor(sLen / 0.24));
      for (let p = 1; p < pCount; p++) {
        const pt = p / pCount;
        picketMatrices.push(
          new THREE.Matrix4().makeTranslation(
            originX + ax + (bx - ax) * pt,
            ya + dy * pt + height * 0.45,
            originZ + az + (bz - az) * pt
          )
        );
      }
    }
  }
  if (withPickets && picketMatrices.length > 0) {
    const picketGeom = new THREE.BoxGeometry(0.025, height * 0.88, 0.025);
    const picketInst = new THREE.InstancedMesh(picketGeom, matRail, picketMatrices.length);
    for (let i = 0; i < picketMatrices.length; i++) {
      picketInst.setMatrixAt(i, picketMatrices[i]);
    }
    picketInst.instanceMatrix.needsUpdate = true;
    parent.add(picketInst);
  }
}

/** Polish flagpole with white-red flag. */
export function addFlagpole(
  parent: THREE.Object3D,
  height: number,
  uniforms: EngineUniforms,
  x: number,
  baseY: number,
  z: number
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, baseY, z);
  const matPole = createNearMaterial(6, 0xc8ccd0, uniforms);
  const matWhite = createNearMaterial(0, 0xf2f0ec, uniforms, { doubleSide: true });
  const matRed = createNearMaterial(0, 0xc82b34, uniforms, { doubleSide: true });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, height, 6), matPole);
  pole.position.y = height * 0.5;
  g.add(pole);
  const fW = 1.65;
  const fH = 0.96;
  addBox(g, fW, fH * 0.5, 0.03, matWhite, fW * 0.5 + 0.04, height - fH * 0.35, 0);
  addBox(g, fW, fH * 0.5, 0.03, matRed, fW * 0.5 + 0.04, height - fH * 0.85, 0);
  parent.add(g);
  return g;
}

/** Pure ShaderMaterial parked vehicle (car / delivery van / Polish fire truck). */
export function addParkedVehicle(
  parent: THREE.Object3D,
  bodyHex: number,
  uniforms: EngineUniforms,
  x: number,
  baseY: number,
  z: number,
  rotY: number,
  kind: 'car' | 'van' | 'firetruck' = 'car'
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, baseY, z);
  g.rotation.y = rotY;
  const matBody = createNearMaterial(6, bodyHex, uniforms);
  const matGlass = createNearMaterial(5, 0x243442, uniforms);
  const matTire = createNearMaterial(0, 0x26282c, uniforms);
  const matTrim = createNearMaterial(0, 0xe8e8e6, uniforms);
  const matLight = createNearMaterial(7, 0xfff0c8, uniforms);
  const matTail = createNearMaterial(7, 0xd83232, uniforms);

  const addWheel = (wx: number, wz: number, r: number, ww: number) => {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(r, r, ww, 8), matTire);
    wheel.rotation.z = Math.PI * 0.5;
    wheel.position.set(wx, r, wz);
    g.add(wheel);
  };

  if (kind === 'firetruck') {
    const matBlue = createNearMaterial(7, 0x2c8cff, uniforms);
    const matShutter = createNearMaterial(6, 0xbec4ca, uniforms);
    addBox(g, 2.45, 0.9, 6.8, matBody, 0, 1.0, 0);
    addBox(g, 2.42, 1.75, 2.35, matBody, 0, 1.95, 2.15);
    addBox(g, 2.28, 0.72, 0.14, matGlass, 0, 2.2, 3.31);
    addBox(g, 2.48, 0.24, 6.86, matTrim, 0, 1.05, 0);
    addBox(g, 2.44, 1.65, 4.1, matBody, 0, 1.9, -1.2);
    addBox(g, 2.48, 1.25, 1.4, matShutter, 0, 1.6, -0.35);
    addBox(g, 2.48, 1.25, 1.4, matShutter, 0, 1.6, -2.05);
    addBox(g, 1.45, 0.16, 0.28, matBlue, 0, 2.9, 2.6);
    addBox(g, 0.42, 0.18, 0.12, matLight, -0.82, 0.85, 3.42);
    addBox(g, 0.42, 0.18, 0.12, matLight, 0.82, 0.85, 3.42);
    addBox(g, 0.36, 0.22, 0.1, matTail, -0.9, 0.9, -3.41);
    addBox(g, 0.36, 0.22, 0.1, matTail, 0.9, 0.9, -3.41);
    addWheel(-1.12, 2.1, 0.52, 0.34);
    addWheel(1.12, 2.1, 0.52, 0.34);
    addWheel(-1.12, -1.8, 0.52, 0.38);
    addWheel(1.12, -1.8, 0.52, 0.38);
  } else if (kind === 'van') {
    addBox(g, 1.96, 1.5, 4.9, matBody, 0, 1.12, -0.1);
    addBox(g, 1.9, 0.72, 1.15, matBody, 0, 0.78, 2.05);
    addBox(g, 1.76, 0.58, 0.12, matGlass, 0, 1.48, 2.34);
    addBox(g, 0.32, 0.16, 0.1, matLight, -0.68, 0.72, 2.62);
    addBox(g, 0.32, 0.16, 0.1, matLight, 0.68, 0.72, 2.62);
    addWheel(-0.9, 1.55, 0.36, 0.24);
    addWheel(0.9, 1.55, 0.36, 0.24);
    addWheel(-0.9, -1.55, 0.36, 0.24);
    addWheel(0.9, -1.55, 0.36, 0.24);
  } else {
    addBox(g, 1.78, 0.58, 4.1, matBody, 0, 0.62, 0);
    addBox(g, 1.56, 0.54, 2.15, matBody, 0, 1.16, -0.15);
    addBox(g, 1.48, 0.42, 2.2, matGlass, 0, 1.16, -0.15);
    addBox(g, 0.28, 0.14, 0.08, matLight, -0.62, 0.66, 2.06);
    addBox(g, 0.28, 0.14, 0.08, matLight, 0.62, 0.66, 2.06);
    addBox(g, 0.28, 0.12, 0.08, matTail, -0.62, 0.66, -2.06);
    addBox(g, 0.28, 0.12, 0.08, matTail, 0.62, 0.66, -2.06);
    addWheel(-0.82, 1.25, 0.32, 0.2);
    addWheel(0.82, 1.25, 0.32, 0.2);
    addWheel(-0.82, -1.25, 0.32, 0.2);
    addWheel(0.82, -1.25, 0.32, 0.2);
  }
  parent.add(g);
  return g;
}
