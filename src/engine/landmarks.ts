import * as THREE from 'three';
import { MarkowaData } from '../types';
import { CollisionGrid } from './buildings';
import { EngineUniforms } from './light';
import { createNearMaterial } from './shaders';
import { TerrainEngine } from './terrain';

interface FootprintSample {
  minY: number;
  maxY: number;
  avgY: number;
  centerY: number;
}

interface CandleFlame {
  mesh: THREE.Mesh;
  baseY: number;
  phase: number;
  baseScale: number;
}

function sampleFootprint(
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

function createCanvasTex(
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
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function addBox(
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

function makeTriGeom(verts: number[], uvs?: number[]): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  if (uvs) {
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  } else {
    const empty = new Float32Array((verts.length / 3) * 2);
    geom.setAttribute('uv', new THREE.BufferAttribute(empty, 2));
  }
  geom.computeVertexNormals();
  return geom;
}

function pushQuadVerts(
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
function addGableRoof(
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
  // Left slope (-X -> ridge)
  pushQuadVerts(v, [-hw, ey, -hl], [-hw, ey, hl], [0, ry, hl], [0, ry, -hl]);
  // Right slope (+X -> ridge)
  pushQuadVerts(v, [hw, ey, hl], [hw, ey, -hl], [0, ry, -hl], [0, ry, hl]);
  // If closed soffit thickness is wanted, add underside & eaves fascia
  if (thickness > 0.001) {
    const t = thickness;
    pushQuadVerts(v, [-hw, ey - t, hl], [-hw, ey - t, -hl], [0, ry - t, -hl], [0, ry - t, hl]);
    pushQuadVerts(v, [hw, ey - t, -hl], [hw, ey - t, hl], [0, ry - t, hl], [0, ry - t, -hl]);
    // Fascia strips
    pushQuadVerts(v, [-hw, ey - t, -hl], [-hw, ey - t, hl], [-hw, ey, hl], [-hw, ey, -hl]);
    pushQuadVerts(v, [hw, ey - t, hl], [hw, ey - t, -hl], [hw, ey, -hl], [hw, ey, hl]);
    // Front/back bargeboards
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

/** Triangular gable wall facing +Z or -Z (ridge along Z). */
function addGableWallZ(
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

/** Shed (lean-to) roof sloping between lowX/lowY and highX/highY along Z length. */
function addShedRoofZ(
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

/** Terrain-conforming stone wall segment between two local points (with optional coping). */
function addWallSegment(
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
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    const yA = terrain.getHeightAt(originX + ax, originZ + az);
    const yB = terrain.getHeightAt(originX + bx, originZ + bz);
    const topY = Math.max(yA, yB) + height;
    const botY = Math.min(yA, yB) - 0.85;
    const totalH = topY - botY;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(thickness, totalH, sLen), matWall);
    mesh.position.set(originX + mx, botY + totalH * 0.5, originZ + mz);
    mesh.rotation.y = yaw;
    parent.add(mesh);

    if (matCap) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(thickness + 0.12, 0.12, sLen + 0.04), matCap);
      cap.position.set(originX + mx, topY + 0.06, originZ + mz);
      cap.rotation.y = yaw;
      parent.add(cap);
    }
  }
}

/** Terrain-conforming rustic timber rail fence or wrought-iron fence atop wall. */
function addFenceSegment(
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

export class LandmarksEngine {
  public readonly group = new THREE.Group();
  private windmillSails: THREE.Group | null = null;
  private candleFlames: CandleFlame[] = [];
  private waypointGroup = new THREE.Group();
  private waypointCore: THREE.Mesh | null = null;
  private waypointOuter: THREE.Mesh | null = null;
  private waypointRings: THREE.Mesh[] = [];

  constructor(
    data: MarkowaData,
    terrain: TerrainEngine,
    collision: CollisionGrid,
    uniforms: EngineUniforms
  ) {
    const byId = new Map(data.landmarks.map((l) => [l.id, l]));

    const church = byId.get('kosciol-sw-doroty');
    if (church) this.buildChurch(church.x, church.z, terrain, collision, uniforms);

    const museum = byId.get('muzeum-ulmow');
    if (museum) this.buildUlmaMuseum(museum.x, museum.z, terrain, collision, uniforms);

    const skansen = byId.get('skansen-markowa');
    if (skansen) this.buildSkansen(skansen.x, skansen.z, terrain, collision, uniforms);

    const sad = byId.get('sad-pamieci');
    if (sad) this.buildSadPamieci(sad.x, sad.z, terrain, collision, uniforms);

    const cmentarz = byId.get('cmentarz-parafialny');
    if (cmentarz) this.buildCmentarz(cmentarz.x, cmentarz.z, terrain, collision, uniforms);

    const school = data.places?.find((p) => p.id === 'szkola-glowna');
    if (school) this.buildOrlikPitch(school.x, school.z, terrain, uniforms);

    this.buildWaypointBeam(uniforms);
  }

  public setWaypointCoords(x: number | null, z: number | null, terrain: TerrainEngine): void {
    if (x === null || z === null || !Number.isFinite(x) || !Number.isFinite(z)) {
      this.waypointGroup.visible = false;
      return;
    }
    const y = terrain.getWalkableHeightAt(x, z);
    this.waypointGroup.position.set(x, y, z);
    this.waypointGroup.visible = true;
  }

  public update(dt: number, elapsed: number): void {
    if (this.windmillSails) {
      this.windmillSails.rotation.z -= dt * 0.48;
    }
    for (const f of this.candleFlames) {
      const flick =
        0.9 +
        0.16 * Math.sin(elapsed * 7.8 + f.phase) +
        0.09 * Math.sin(elapsed * 13.4 + f.phase * 1.9);
      f.mesh.scale.set(f.baseScale * (0.94 + 0.08 * flick), f.baseScale * flick, f.baseScale * (0.94 + 0.08 * flick));
      f.mesh.position.y = f.baseY + (flick - 1.0) * 0.03;
    }
    if (this.waypointGroup.visible) {
      if (this.waypointOuter) this.waypointOuter.rotation.y = elapsed * 0.35;
      if (this.waypointCore) {
        const s = 0.92 + 0.1 * Math.sin(elapsed * 2.2);
        this.waypointCore.scale.set(s, 1, s);
      }
      this.waypointRings.forEach((ring, i) => {
        const pulse = 1 + 0.08 * Math.sin(elapsed * 2.4 + i * 1.6);
        ring.scale.set(pulse, 1, pulse);
      });
    }
  }

  /* -------------------------------------------------------------------------- */
  /* 1. Kościół pw. św. Doroty (Neo-Gothic brick basilica)                      */
  /* -------------------------------------------------------------------------- */
  private buildChurch(
    lx: number,
    lz: number,
    terrain: TerrainEngine,
    collision: CollisionGrid,
    uniforms: EngineUniforms
  ): void {
    const g = new THREE.Group();
    g.position.set(lx, 0, lz);
    this.group.add(g);

    const fp = sampleFootprint(terrain, lx, lz - 1.5, 13.5, 22.0, 5);
    const floorY = Math.max(fp.centerY + 0.72, fp.maxY + 0.28);
    const deepBot = fp.minY - 1.8;

    const matBrick = createNearMaterial(1, 0x9c4936, uniforms, { doubleSide: true });
    const matBrickDark = createNearMaterial(1, 0x7d392a, uniforms);
    const matTrim = createNearMaterial(0, 0xd8d1c2, uniforms);
    const matStone = createNearMaterial(4, 0x76736c, uniforms);
    const matStoneDark = createNearMaterial(4, 0x56544f, uniforms);
    const matRoof = createNearMaterial(6, 0x5c2a30, uniforms, { doubleSide: true });
    const matCopper = createNearMaterial(6, 0x4b7465, uniforms, { doubleSide: true });
    const matGold = createNearMaterial(6, 0xdab042, uniforms);
    const matIron = createNearMaterial(6, 0x22252a, uniforms);
    const matWood = createNearMaterial(3, 0x3b271b, uniforms);
    const matGlass = createNearMaterial(5, 0x283645, uniforms, { emitNight: 1.0 });
    const matLamp = createNearMaterial(7, 0xf5d493, uniforms);

    const addPlinth = (cx: number, cz: number, w: number, d: number, topOffset = 0.0) => {
      const top = floorY + topOffset;
      const h = top - deepBot;
      addBox(g, w, h, d, matStone, cx, deepBot + h * 0.5, cz);
      addBox(g, w + 0.24, 0.22, d + 0.24, matTrim, cx, top + 0.05, cz);
    };

    // High nave: 11.8 × 12.2 × 27.5 m (z: -15.25 .. +12.25)
    const naveW = 11.8;
    const naveH = 12.2;
    const naveL = 27.5;
    const naveCZ = -1.5;
    addPlinth(0, naveCZ, naveW + 0.7, naveL + 0.7, 0.85);
    addBox(g, naveW, naveH, naveL, matBrick, 0, floorY + naveH * 0.5, naveCZ);
    // White Neo-Gothic cornice band along nave eaves
    addBox(g, naveW + 0.48, 0.42, naveL + 0.48, matTrim, 0, floorY + naveH - 0.1, naveCZ);
    addGableRoof(g, naveW, naveL, 6.2, 0.55, 0.45, matRoof, 0, floorY + naveH, naveCZ, 0.24);
    // Nave gable walls
    addGableWallZ(g, naveW, 6.2, 0.55, matBrick, 0, floorY + naveH, naveCZ + naveL * 0.5 - 0.25);
    addGableWallZ(g, naveW, 6.2, 0.55, matBrick, 0, floorY + naveH, naveCZ - naveL * 0.5 + 0.25);
    // Clerestory Gothic lancet windows
    for (const wz of [-12.2, -8.5, -1.8, 2.2, 6.2, 9.6]) {
      for (const side of [-1, 1]) {
        addBox(g, 0.18, 2.75, 1.35, matTrim, side * (naveW * 0.5 + 0.04), floorY + 9.5, wz);
        addBox(g, 0.22, 2.35, 0.98, matGlass, side * (naveW * 0.5 + 0.08), floorY + 9.5, wz);
      }
    }

    // Side aisles with burgundy lean-to roofs (hugging nave along ±X)
    const aisleW = 4.6;
    const aisleL = 19.6;
    const aisleH = 5.9;
    const aisleCZ = 0.8;
    for (const side of [-1, 1]) {
      const acx = side * (naveW * 0.5 + aisleW * 0.5);
      addPlinth(acx, aisleCZ, aisleW + 0.5, aisleL + 0.6, 0.68);
      addBox(g, aisleW, aisleH, aisleL, matBrick, acx, floorY + aisleH * 0.5, aisleCZ);
      addBox(g, aisleW + 0.3, 0.28, aisleL + 0.35, matTrim, acx, floorY + aisleH - 0.08, aisleCZ);
      if (side < 0) {
        addShedRoofZ(g, -(naveW * 0.5 + aisleW + 0.45), -naveW * 0.5 + 0.1, floorY + aisleH - 0.1, floorY + 8.35, aisleL + 0.65, matRoof, aisleCZ);
      } else {
        addShedRoofZ(g, naveW * 0.5 - 0.1, naveW * 0.5 + aisleW + 0.45, floorY + 8.35, floorY + aisleH - 0.1, aisleL + 0.65, matRoof, aisleCZ);
      }
      // Buttresses & Gothic stained glass windows along aisles
      for (const bz of [-8.0, -3.5, 1.0, 5.5, 9.8]) {
        const bx = side * (naveW * 0.5 + aisleW + 0.22);
        addBox(g, 0.62, aisleH + 0.25, 0.72, matBrickDark, bx, floorY + (aisleH + 0.25) * 0.5, bz);
        addBox(g, 0.72, 0.24, 0.82, matTrim, bx, floorY + aisleH + 0.22, bz);
      }
      for (const wz of [-5.75, -1.25, 3.25, 7.65]) {
        addBox(g, 0.16, 3.2, 1.55, matTrim, side * (naveW * 0.5 + aisleW + 0.03), floorY + 3.15, wz);
        addBox(g, 0.22, 2.8, 1.16, matGlass, side * (naveW * 0.5 + aisleW + 0.07), floorY + 3.15, wz);
      }
    }

    // Transept: 24 × 10.6 × 8.6 m
    const trW = 24.0;
    const trH = 10.6;
    const trD = 8.6;
    const trCZ = -6.2;
    addPlinth(0, trCZ, trW + 0.7, trD + 0.7, 0.82);
    addBox(g, trW, trH, trD, matBrick, 0, floorY + trH * 0.5, trCZ);
    addBox(g, trW + 0.42, 0.36, trD + 0.42, matTrim, 0, floorY + trH - 0.1, trCZ);
    // Cross-gable roof rotated 90° around Y so ridge runs along X
    const trRoof = new THREE.Group();
    trRoof.position.set(0, floorY + trH, trCZ);
    trRoof.rotation.y = Math.PI * 0.5;
    addGableRoof(trRoof, trD, trW, 5.4, 0.5, 0.45, matRoof, 0, 0, 0, 0.22);
    addGableWallZ(trRoof, trD, 5.4, 0.55, matBrick, 0, 0, trW * 0.5 - 0.24);
    addGableWallZ(trRoof, trD, 5.4, 0.55, matBrick, 0, 0, -trW * 0.5 + 0.24);
    g.add(trRoof);
    // Brick-banded gables, rose windows, tall lancets & pinnacles on transept arms
    for (const side of [-1, 1]) {
      const gx = side * (trW * 0.5 + 0.06);
      // Cream plaster horizontal gable bands
      addBox(g, 0.14, 0.26, trD - 0.4, matTrim, gx, floorY + trH + 0.4, trCZ);
      addBox(g, 0.14, 0.22, trD * 0.65, matTrim, gx, floorY + trH + 2.0, trCZ);
      // Tall twin lancet windows
      for (const dz of [-1.45, 1.45]) {
        addBox(g, 0.18, 5.2, 1.65, matTrim, gx, floorY + 4.9, trCZ + dz);
        addBox(g, 0.24, 4.75, 1.24, matGlass, gx + side * 0.04, floorY + 4.9, trCZ + dz);
      }
      // Circular rose window
      const roseTrim = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.42, 0.24, 18), matTrim);
      roseTrim.rotation.z = Math.PI * 0.5;
      roseTrim.position.set(gx, floorY + 9.2, trCZ);
      g.add(roseTrim);
      const roseGlass = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.12, 0.3, 18), matGlass);
      roseGlass.rotation.z = Math.PI * 0.5;
      roseGlass.position.set(gx + side * 0.03, floorY + 9.2, trCZ);
      g.add(roseGlass);
      // Corner buttresses + finials
      for (const dz of [-trD * 0.5, trD * 0.5]) {
        addBox(g, 0.85, trH + 0.8, 0.85, matBrickDark, gx, floorY + (trH + 0.8) * 0.5, trCZ + dz);
        const pin = new THREE.Mesh(new THREE.ConeGeometry(0.42, 2.2, 4), matTrim);
        pin.rotation.y = Math.PI * 0.25;
        pin.position.set(gx, floorY + trH + 1.9, trCZ + dz);
        g.add(pin);
      }
      // Cross on transept gable peak
      addBox(g, 0.12, 1.4, 0.12, matGold, gx, floorY + trH + 6.0, trCZ);
      addBox(g, 0.12, 0.12, 0.82, matGold, gx, floorY + trH + 6.3, trCZ);
    }

    // Crossing sygnaturka (small copper flèche spirelet)
    const flY = floorY + naveH + 5.6;
    const flBase = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 2.4, 8), matCopper);
    flBase.position.set(0, flY + 1.2, trCZ);
    g.add(flBase);
    const flSpire = new THREE.Mesh(new THREE.ConeGeometry(0.92, 6.2, 8), matCopper);
    flSpire.position.set(0, flY + 5.5, trCZ);
    g.add(flSpire);
    addBox(g, 0.1, 1.35, 0.1, matGold, 0, flY + 9.1, trCZ);
    addBox(g, 0.72, 0.1, 0.1, matGold, 0, flY + 9.35, trCZ);

    // Polygonal apse / chancel at rear (z: -15.25 .. -22.2)
    const apseR = 5.1;
    const apseH = 10.6;
    const apseCZ = -16.8;
    const apsePlinthH = floorY + 0.82 - deepBot;
    const apsePlinth = new THREE.Mesh(new THREE.CylinderGeometry(apseR + 0.35, apseR + 0.45, apsePlinthH, 6), matStone);
    apsePlinth.position.set(0, deepBot + apsePlinthH * 0.5, apseCZ);
    g.add(apsePlinth);
    const apseBody = new THREE.Mesh(new THREE.CylinderGeometry(apseR, apseR, apseH, 6), matBrick);
    apseBody.position.set(0, floorY + apseH * 0.5, apseCZ);
    g.add(apseBody);
    const apseCornice = new THREE.Mesh(new THREE.CylinderGeometry(apseR + 0.3, apseR + 0.25, 0.36, 6), matTrim);
    apseCornice.position.set(0, floorY + apseH - 0.12, apseCZ);
    g.add(apseCornice);
    const apseRoof = new THREE.Mesh(new THREE.ConeGeometry(apseR + 0.55, 5.2, 6), matRoof);
    apseRoof.position.set(0, floorY + apseH + 2.6, apseCZ);
    g.add(apseRoof);
    for (const aDeg of [150, 180, 210, 240, 120]) {
      const a = THREE.MathUtils.degToRad(aDeg);
      const wx = Math.sin(a) * (apseR - 0.18);
      const wz = apseCZ + Math.cos(a) * (apseR - 0.18);
      const wMesh = new THREE.Mesh(new THREE.BoxGeometry(1.18, 4.9, 0.24), matGlass);
      wMesh.position.set(wx, floorY + 5.7, wz);
      wMesh.rotation.y = a;
      g.add(wMesh);
    }

    // Tall square clock tower centered at z = +15.2
    const tW = 6.6;
    const tCZ = 15.2;
    const tBaseH = 26.8;
    addPlinth(0, tCZ, tW + 0.85, tW + 0.85, 0.95);
    addBox(g, tW, tBaseH, tW, matBrick, 0, floorY + tBaseH * 0.5, tCZ);
    // Corner stepped buttresses
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(g, 1.05, 19.5, 1.05, matBrickDark, sx * (tW * 0.5 + 0.18), floorY + 9.75, tCZ + sz * (tW * 0.5 + 0.18));
        addBox(g, 1.18, 0.3, 1.18, matTrim, sx * (tW * 0.5 + 0.18), floorY + 19.6, tCZ + sz * (tW * 0.5 + 0.18));
      }
    }
    // Horizontal stone string courses
    for (const sy of [7.5, 14.2, 20.4, tBaseH - 0.15]) {
      addBox(g, tW + 0.5, 0.34, tW + 0.5, matTrim, 0, floorY + sy, tCZ);
    }
    // Belfry louvered Gothic openings
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2;
      const dist = tW * 0.5 + 0.04;
      const bx = Math.sin(ang) * dist;
      const bz = tCZ + Math.cos(ang) * dist;
      const louver = new THREE.Mesh(new THREE.BoxGeometry(1.9, 4.1, 0.22), matWood);
      louver.position.set(bx, floorY + 17.5, bz);
      louver.rotation.y = ang;
      g.add(louver);
      const archTrim = new THREE.Mesh(new THREE.BoxGeometry(2.3, 4.5, 0.14), matTrim);
      archTrim.position.set(bx * 0.99, floorY + 17.5, tCZ + (bz - tCZ) * 0.99);
      archTrim.rotation.y = ang;
      g.add(archTrim);
    }

    // Clock dial CanvasTexture on all 4 sides of tower
    const clockTex = createCanvasTex(256, 256, (ctx, w, h) => {
      const cx = w / 2, cy = h / 2, r = w * 0.46;
      ctx.fillStyle = '#1f232a';
      ctx.fillRect(0, 0, w, h);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#f2ede1';
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#c89e3c';
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#25262a';
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.88, 0, Math.PI * 2);
      ctx.stroke();
      // Roman-style hour ticks
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(a);
        ctx.fillStyle = i % 3 === 0 ? '#1b1d21' : '#3a3d42';
        ctx.fillRect(r * 0.68, -4.5, r * 0.17, 9);
        ctx.restore();
      }
      // Hands set to 10:10
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#16181c';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx - r * 0.42, cy - r * 0.28);
      ctx.stroke();
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + r * 0.56, cy - r * 0.34);
      ctx.stroke();
      ctx.fillStyle = '#c89e3c';
      ctx.beginPath();
      ctx.arc(cx, cy, 10, 0, Math.PI * 2);
      ctx.fill();
    });
    const matClock = createNearMaterial(0, 0xffffff, uniforms, { map: clockTex });
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2;
      const dist = tW * 0.5 + 0.12;
      const dial = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 2.65), matClock);
      dial.position.set(Math.sin(ang) * dist, floorY + 23.6, tCZ + Math.cos(ang) * dist);
      dial.rotation.y = ang;
      g.add(dial);
    }

    // Corner pinnacles + steep octagonal copper/burgundy spire + golden orb & cross
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = sx * (tW * 0.5 - 0.15);
        const pz = tCZ + sz * (tW * 0.5 - 0.15);
        addBox(g, 0.95, 2.8, 0.95, matBrick, px, floorY + tBaseH + 1.4, pz);
        const fin = new THREE.Mesh(new THREE.ConeGeometry(0.62, 3.6, 4), matTrim);
        fin.rotation.y = Math.PI * 0.25;
        fin.position.set(px, floorY + tBaseH + 4.6, pz);
        g.add(fin);
      }
    }
    const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.3, 2.2, 8), matRoof);
    spireBase.position.set(0, floorY + tBaseH + 1.1, tCZ);
    g.add(spireBase);
    const spireH = 16.5;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(2.9, spireH, 8), matCopper);
    spire.position.set(0, floorY + tBaseH + 2.1 + spireH * 0.5, tCZ);
    g.add(spire);
    const crossBaseY = floorY + tBaseH + 2.1 + spireH;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), matGold);
    orb.position.set(0, crossBaseY + 0.15, tCZ);
    g.add(orb);
    addBox(g, 0.16, 2.9, 0.16, matGold, 0, crossBaseY + 1.75, tCZ);
    addBox(g, 1.55, 0.16, 0.16, matGold, 0, crossBaseY + 2.35, tCZ);

    // Front Neo-Gothic portal & wooden double doors at tower front (z = +18.5)
    addBox(g, 3.8, 4.9, 0.65, matTrim, 0, floorY + 2.45, tCZ + tW * 0.5 + 0.2);
    addBox(g, 2.6, 3.7, 0.45, matWood, 0, floorY + 1.85, tCZ + tW * 0.5 + 0.36);
    addBox(g, 1.6, 2.1, 0.3, matGlass, 0, floorY + 9.4, tCZ + tW * 0.5 + 0.08);
    // Warm portal lantern above doorway
    addBox(g, 0.35, 0.48, 0.35, matLamp, 0, floorY + 4.35, tCZ + tW * 0.5 + 0.58);

    // Front entrance stairs: 6.0m wide outside tower at z = 18.55
    const stairZStart = 18.55;
    const frontGroundY = terrain.getHeightAt(lx, lz + 21.8);
    const stairDrop = Math.max(0.45, floorY - frontGroundY);
    const steps = 6;
    const run = 2.6;
    const landD = 1.05;
    const landTop = floorY;
    const landH = landTop - deepBot;
    addBox(g, 6.0, landH, landD, matStone, 0, deepBot + landH * 0.5, stairZStart + landD * 0.5);
    for (let i = 0; i < steps; i++) {
      const top = floorY - ((i + 1) / steps) * stairDrop;
      const sh = top - deepBot;
      const sz = stairZStart + landD + (i + 0.5) * (run / steps);
      addBox(g, 6.0, sh, run / steps + 0.06, matStone, 0, deepBot + sh * 0.5, sz);
    }
    // Wrought-iron stair handrails
    for (const sx of [-2.85, 2.85]) {
      const railLen = Math.hypot(run, stairDrop);
      const slope = Math.atan2(stairDrop, run);
      addBox(g, 0.07, 0.07, railLen, matIron, sx, floorY - stairDrop * 0.5 + 0.92, stairZStart + landD + run * 0.5, slope);
      addBox(g, 0.08, 0.96, 0.08, matIron, sx, floorY + 0.48, stairZStart + landD);
      addBox(g, 0.08, 0.96, 0.08, matIron, sx, frontGroundY + 0.48, stairZStart + landD + run);
    }

    terrain.registerWalkablePad({
      cx: lx,
      cz: lz + stairZStart + landD * 0.5,
      halfW: 3.0,
      halfD: landD * 0.5,
      topY: floorY,
      rampMargin: 0.3,
    });
    terrain.registerWalkableRamp({
      startX: lx,
      startZ: lz + stairZStart + landD,
      dirX: 0,
      dirZ: 1,
      halfW: 3.0,
      run,
      topY: floorY,
      bottomY: frontGroundY,
    });

    // Churchyard low stone perimeter wall with wrought-iron fence & open front gate
    const wallPts: [number, number, number, number][] = [
      [-16.5, 24.5, -3.2, 24.5],
      [3.2, 24.5, 16.5, 24.5],
      [16.5, 24.5, 16.5, -26.5],
      [16.5, -26.5, -16.5, -26.5],
      [-16.5, -26.5, -16.5, 24.5],
    ];
    for (const [x0, z0, x1, z1] of wallPts) {
      addWallSegment(this.group, terrain, lx, lz, x0, z0, x1, z1, 0.72, 0.48, matStone, matStoneDark, 5.0);
      addFenceSegment(this.group, terrain, lx, lz, x0, z0, x1, z1, 0.84, 0.95, matIron, matIron, 2.8, [0.18, 0.82], true);
    }
    // Front gate piers + open wrought-iron gate leaves + warm lanterns
    for (const sx of [-3.2, 3.2]) {
      const py = terrain.getHeightAt(lx + sx, lz + 24.5);
      addBox(g, 0.88, 2.55, 0.88, matStone, sx, py + 0.9, 24.5);
      addBox(g, 1.06, 0.22, 1.06, matTrim, sx, py + 2.25, 24.5);
      addBox(g, 0.34, 0.46, 0.34, matLamp, sx, py + 2.6, 24.5);
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.55, 0.08), matIron);
      leaf.position.set(sx + (sx < 0 ? 0.5 : -0.5), py + 0.9, 23.4);
      leaf.rotation.y = sx < 0 ? 1.2 : -1.2;
      g.add(leaf);
    }

    // Collision footprints for church body (tower + nave + transept)
    collision.addRect(lx, lz + naveCZ, naveW * 0.5 + 0.3, naveL * 0.5 + 0.3);
    collision.addRect(lx, lz + trCZ, trW * 0.5 + 0.3, trD * 0.5 + 0.3);
    collision.addRect(lx, lz + tCZ, tW * 0.5 + 0.4, tW * 0.5 + 0.4);
    collision.addRect(lx, lz + apseCZ, apseR * 0.95, apseR * 0.95);
  }

  /* -------------------------------------------------------------------------- */
  /* 2. Muzeum Polaków Ratujących Żydów im. Rodziny Ulmów (Nizio Design)         */
  /* -------------------------------------------------------------------------- */
  private buildUlmaMuseum(
    lx: number,
    lz: number,
    terrain: TerrainEngine,
    collision: CollisionGrid,
    uniforms: EngineUniforms
  ): void {
    const g = new THREE.Group();
    g.position.set(lx, 0, lz);
    this.group.add(g);

    // Full 44 × 34 m light-grey concrete Memory Plaza centered at (2.0, 3.0)
    const pCX = 2.0;
    const pCZ = 3.0;
    const pW = 44.0;
    const pD = 34.0;
    const fp = sampleFootprint(terrain, lx + pCX, lz + pCZ, pW * 0.5, pD * 0.5, 5);
    const plazaTopY = Math.max(fp.centerY + 0.92, fp.maxY + 0.3);
    const skirtBot = fp.minY - 4.0;
    const plazaH = plazaTopY - skirtBot;

    const matPlaza = createNearMaterial(4, 0xbbbcb8, uniforms);
    const matTerrace = createNearMaterial(4, 0x8b8d88, uniforms);
    const matCoping = createNearMaterial(6, 0x4c5056, uniforms);
    const matCorten = createNearMaterial(2, 0x8b3c22, uniforms, { doubleSide: true });
    const matGraniteDark = createNearMaterial(4, 0x464a50, uniforms);
    const matSteel = createNearMaterial(6, 0x212428, uniforms);
    const matGlass = createNearMaterial(5, 0x24313d, uniforms, { opacity: 0.42, emitNight: 0.85 });
    const matPlaqueWhite = createNearMaterial(4, 0xdcd7cc, uniforms);
    const matBermGrass = createNearMaterial(0, 0x5c6e46, uniforms, { doubleSide: true });

    // Terrace slab + retaining skirt
    addBox(g, pW, plazaH, pD, matTerrace, pCX, skirtBot + plazaH * 0.5, pCZ);
    addBox(g, pW - 0.12, 0.16, pD - 0.12, matPlaza, pCX, plazaTopY - 0.08, pCZ);
    // Subtle dark steel coping along outer perimeter
    const copingT = 0.22;
    addBox(g, pW + 0.1, 0.14, copingT, matCoping, pCX, plazaTopY + 0.02, pCZ - pD * 0.5);
    addBox(g, copingT, 0.14, pD + 0.1, matCoping, pCX - pW * 0.5, plazaTopY + 0.02, pCZ);
    addBox(g, copingT, 0.14, pD + 0.1, matCoping, pCX + pW * 0.5, plazaTopY + 0.02, pCZ);
    // Front coping split around 8.4m stair opening centered at x = pCX (z = +20.0)
    const stairW = 8.4;
    const stairZ = pCZ + pD * 0.5; // +20.0
    const leftCopW = pW * 0.5 - stairW * 0.5;
    addBox(g, leftCopW, 0.14, copingT, matCoping, pCX - pW * 0.5 + leftCopW * 0.5, plazaTopY + 0.02, stairZ);
    addBox(g, leftCopW, 0.14, copingT, matCoping, pCX + pW * 0.5 - leftCopW * 0.5, plazaTopY + 0.02, stairZ);

    terrain.registerWalkablePad({
      cx: lx + pCX,
      cz: lz + pCZ,
      halfW: pW * 0.5,
      halfD: pD * 0.5,
      topY: plazaTopY,
      rampMargin: 0.45,
    });

    // Front stairs: 8.4m wide at z = 20.0
    const frontY = terrain.getHeightAt(lx + pCX, lz + stairZ + 3.2);
    const stairDrop = Math.max(0.42, plazaTopY - frontY);
    const sRun = Math.max(2.8, stairDrop * 2.4);
    const sSteps = 7;
    for (let i = 0; i < sSteps; i++) {
      const top = plazaTopY - ((i + 1) / sSteps) * stairDrop;
      const sh = top - skirtBot;
      const sz = stairZ + (i + 0.5) * (sRun / sSteps);
      addBox(g, stairW, sh, sRun / sSteps + 0.06, matPlaza, pCX, skirtBot + sh * 0.5, sz);
    }
    // Cheek walls & dark steel handrails
    for (const sx of [pCX - stairW * 0.5 - 0.18, pCX + stairW * 0.5 + 0.18]) {
      const cwH = plazaTopY - skirtBot + 0.25;
      addBox(g, 0.36, cwH, sRun + 0.3, matTerrace, sx, skirtBot + cwH * 0.5, stairZ + sRun * 0.5);
      const railSlope = Math.atan2(stairDrop, sRun);
      addBox(g, 0.06, 0.06, Math.hypot(sRun, stairDrop), matSteel, sx, plazaTopY - stairDrop * 0.5 + 0.96, stairZ + sRun * 0.5, railSlope);
    }
    terrain.registerWalkableRamp({
      startX: lx + pCX,
      startZ: lz + stairZ,
      dirX: 0,
      dirZ: 1,
      halfW: stairW * 0.5,
      run: sRun,
      topY: plazaTopY,
      bottomY: frontY,
    });

    // 12 flush illuminated white memorial plaques on the Memory Plaza
    const plaqueCoords: [number, number][] = [
      [-14.5, 10.5], [-10.5, 10.5], [-6.5, 10.5], [-2.5, 10.5],
      [1.5, 10.5], [5.5, 10.5],
      [-14.5, 14.2], [-10.5, 14.2], [-6.5, 14.2], [-2.5, 14.2],
      [1.5, 14.2], [5.5, 14.2],
    ];
    for (const [qx, qz] of plaqueCoords) {
      addBox(g, 2.3, 0.03, 1.32, matSteel, qx, plazaTopY + 0.015, qz);
      addBox(g, 2.14, 0.04, 1.16, matPlaqueWhite, qx, plazaTopY + 0.025, qz);
    }

    // Archetypal Corten steel house (NO eaves!), x: -11..+4.2, z: -17.8..+6.2
    const hMinX = -11.0;
    const hMaxX = 4.2;
    const hW = hMaxX - hMinX; // 15.2
    const hCX = (hMinX + hMaxX) * 0.5; // -3.4
    const hMinZ = -17.8;
    const hMaxZ = 6.2;
    const hL = hMaxZ - hMinZ; // 24.0
    const hCZ = (hMinZ + hMaxZ) * 0.5; // -5.8
    const eaveH = 4.6;
    const ridgeH = 10.6;
    const rise = ridgeH - eaveH; // 6.0

    // Deep monolithic base behind the plaza
    const houseBaseH = plazaTopY - skirtBot;
    addBox(g, hW, houseBaseH, hL, matTerrace, hCX, skirtBot + houseBaseH * 0.5, hCZ);
    // Main Corten volume
    addBox(g, hW, eaveH, hL, matCorten, hCX, plazaTopY + eaveH * 0.5, hCZ);
    // Flush Corten roof slopes (NO overhang!)
    addGableRoof(g, hW, hL, rise, 0.0, 0.0, matCorten, hCX, plazaTopY + eaveH, hCZ, 0.14);
    // Rear Corten gable wall
    addGableWallZ(g, hW, rise, 0.45, matCorten, hCX, plazaTopY + eaveH, hMinZ + 0.22);
    // Front Corten gable wall framing the glazed "Brama" portal
    addGableWallZ(g, hW, rise, 0.45, matCorten, hCX, plazaTopY + eaveH, hMaxZ - 0.22);

    // Glazed "Brama" portal recessed on front facade (+Z at hMaxZ = +6.2)
    const bramaW = 9.4;
    const bramaH = 4.4;
    const bramaZ = hMaxZ + 0.05;
    // Deep dark steel portal frame
    addBox(g, bramaW + 0.5, 0.34, 0.9, matSteel, hCX, plazaTopY + bramaH + 0.1, bramaZ - 0.15);
    addBox(g, 0.36, bramaH + 0.2, 0.9, matSteel, hCX - bramaW * 0.5 - 0.1, plazaTopY + bramaH * 0.5, bramaZ - 0.15);
    addBox(g, 0.36, bramaH + 0.2, 0.9, matSteel, hCX + bramaW * 0.5 + 0.1, plazaTopY + bramaH * 0.5, bramaZ - 0.15);

    // Archival silhouette family photo CanvasTexture inside glazed portal
    const familyTex = createCanvasTex(512, 256, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#cfc3ae');
      grad.addColorStop(0.55, '#9d8f79');
      grad.addColorStop(1, '#584e42');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      // Soft glowing halo behind the family group
      const glow = ctx.createRadialGradient(w * 0.5, h * 0.42, 18, w * 0.5, h * 0.48, w * 0.44);
      glow.addColorStop(0, 'rgba(248,238,215,0.85)');
      glow.addColorStop(1, 'rgba(70,60,48,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      // Subtle dignified silhouettes of Józef, Wiktoria & children
      ctx.fillStyle = '#2c2520';
      const drawPerson = (px: number, topY: number, bodyW: number, headR: number) => {
        ctx.beginPath();
        ctx.arc(px, topY + headR, headR, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(px - bodyW * 0.5, h);
        ctx.lineTo(px - bodyW * 0.38, topY + headR * 2.15);
        ctx.quadraticCurveTo(px, topY + headR * 1.65, px + bodyW * 0.38, topY + headR * 2.15);
        ctx.lineTo(px + bodyW * 0.5, h);
        ctx.closePath();
        ctx.fill();
      };
      drawPerson(w * 0.24, 118, 34, 13);
      drawPerson(w * 0.34, 102, 38, 14);
      drawPerson(w * 0.44, 52, 54, 18); // Józef
      drawPerson(w * 0.56, 62, 52, 17); // Wiktoria
      drawPerson(w * 0.66, 98, 38, 14);
      drawPerson(w * 0.75, 122, 32, 12);
      drawPerson(w * 0.50, 124, 34, 13);
    });
    const matFamilyPhoto = createNearMaterial(0, 0xffffff, uniforms, { map: familyTex });
    const photoPane = new THREE.Mesh(new THREE.PlaneGeometry(bramaW - 0.16, bramaH - 0.12), matFamilyPhoto);
    photoPane.position.set(hCX, plazaTopY + bramaH * 0.5, bramaZ - 0.16);
    g.add(photoPane);

    // Architectural glass pane slightly proud of the archival photo
    const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(bramaW, bramaH), matGlass);
    glassPane.position.set(hCX, plazaTopY + bramaH * 0.5, bramaZ + 0.08);
    g.add(glassPane);
    // Vertical & horizontal dark steel mullions
    for (let i = -2; i <= 2; i++) {
      addBox(g, 0.09, bramaH, 0.18, matSteel, hCX + i * 1.82, plazaTopY + bramaH * 0.5, bramaZ + 0.09);
    }
    addBox(g, bramaW, 0.09, 0.18, matSteel, hCX, plazaTopY + 2.45, bramaZ + 0.09);

    // Ascending wedge Ściana Pamięci (Memory Wall) on east side of plaza
    const wFaceX = 12.6;
    const wBackX = 18.8;
    const wFrontZ = 14.5;
    const wBackZ = -11.5;
    const wLowH = 0.55;
    const wHighH = 5.6;
    const wVerts: number[] = [];
    // West dark granite vertical wedge face
    wVerts.push(
      wFaceX, 0, wFrontZ, wFaceX, wLowH, wFrontZ, wFaceX, wHighH, wBackZ,
      wFaceX, 0, wFrontZ, wFaceX, wHighH, wBackZ, wFaceX, 0, wBackZ
    );
    // Sloped top granite deck
    pushQuadVerts(
      wVerts,
      [wFaceX, wLowH, wFrontZ],
      [wBackX, wLowH, wFrontZ],
      [wBackX, wHighH, wBackZ],
      [wFaceX, wHighH, wBackZ]
    );
    // Back vertical face
    pushQuadVerts(
      wVerts,
      [wBackX, 0, wBackZ],
      [wBackX, wHighH, wBackZ],
      [wFaceX, wHighH, wBackZ],
      [wFaceX, 0, wBackZ]
    );
    const wedge = new THREE.Mesh(makeTriGeom(wVerts), matGraniteDark);
    wedge.position.set(0, plazaTopY, 0);
    g.add(wedge);

    // Concrete side stairs ascending beside the wedge wall
    const wsSteps = 12;
    const wsRun = wFrontZ - wBackZ;
    for (let i = 0; i < wsSteps; i++) {
      const t = (i + 0.5) / wsSteps;
      const sh = wLowH + (wHighH - wLowH) * t * 0.42;
      const sz = wFrontZ - wsRun * t;
      addBox(g, 1.55, sh, wsRun / wsSteps + 0.08, matPlaza, wFaceX - 0.85, plazaTopY + sh * 0.5, sz);
    }

    // Subtle white plaques on dark granite face of Ściana Pamięci (kept cleanly above side stairs)
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 7; col++) {
        const t = (col + 0.6) / 7.8;
        const pz = wFrontZ + (wBackZ - wFrontZ) * t;
        const maxHHere = wLowH + (wHighH - wLowH) * t;
        const stairHHere = wLowH + (wHighH - wLowH) * t * 0.42;
        const py = stairHHere + 0.52 + row * 0.78;
        if (py + 0.26 > maxHHere) continue;
        addBox(g, 0.1, 0.26, 1.32, matPlaqueWhite, wFaceX - 0.04, plazaTopY + py, pz);
      }
    }

    // Natural olive-green grass slope berm cradling outer east slope of wedge wall
    const bOuterX = 23.4;
    const bVerts: number[] = [];
    pushQuadVerts(
      bVerts,
      [wBackX, wLowH, wFrontZ],
      [bOuterX, 0, wFrontZ],
      [bOuterX, 0, wBackZ],
      [wBackX, wHighH, wBackZ]
    );
    // Back triangular cap
    bVerts.push(wBackX, 0, wBackZ, bOuterX, 0, wBackZ, wBackX, wHighH, wBackZ);
    const berm = new THREE.Mesh(makeTriGeom(bVerts), matBermGrass);
    berm.position.set(0, plazaTopY, 0);
    g.add(berm);

    // Concrete signage plaque ("MUZEUM RODZINY ULMÓW") near front stairs
    const signTex = createCanvasTex(512, 192, (ctx, w, h) => {
      ctx.fillStyle = '#c5c6c1';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#3a3d42';
      ctx.lineWidth = 4;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.fillStyle = '#24272b';
      ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('MUZEUM RODZINY ULMÓW', w / 2, 86);
      ctx.fillStyle = '#5c3120';
      ctx.font = '600 18px system-ui, -apple-system, sans-serif';
      ctx.fillText('POLAKÓW RATUJĄCYCH ŻYDÓW • MARKOWA', w / 2, 130);
    });
    const matSign = createNearMaterial(0, 0xffffff, uniforms, { map: signTex });
    addBox(g, 4.4, 1.55, 0.36, matPlaza, -8.2, plazaTopY + 0.78, 17.6);
    const signPlane = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 1.32), matSign);
    signPlane.position.set(-8.2, plazaTopY + 0.78, 17.79);
    g.add(signPlane);

    // Subtle bollard lanterns framing the front stairs
    for (const bx of [pCX - stairW * 0.5 - 1.1, pCX + stairW * 0.5 + 1.1]) {
      addBox(g, 0.16, 0.92, 0.16, matSteel, bx, plazaTopY + 0.46, 18.8);
      addBox(g, 0.18, 0.14, 0.18, matPlaqueWhite, bx, plazaTopY + 0.85, 18.8);
    }

    collision.addRect(lx + hCX, lz + hCZ, hW * 0.5, hL * 0.5);
    collision.addRect(lx + (wFaceX + bOuterX) * 0.5, lz + (wFrontZ + wBackZ) * 0.5, (bOuterX - wFaceX) * 0.5, (wFrontZ - wBackZ) * 0.5);
  }

  /* -------------------------------------------------------------------------- */
  /* 3. Skansen — Zagroda-Muzeum Wsi Markowa                                    */
  /* -------------------------------------------------------------------------- */
  private buildSkansen(
    lx: number,
    lz: number,
    terrain: TerrainEngine,
    collision: CollisionGrid,
    uniforms: EngineUniforms
  ): void {
    const g = new THREE.Group();
    g.position.set(lx, 0, lz);
    this.group.add(g);

    const matTimber = createNearMaterial(3, 0x7c583c, uniforms);
    const matTimberDark = createNearMaterial(3, 0x5d412c, uniforms);
    const matPlaster = createNearMaterial(0, 0xddd6c9, uniforms);
    const matThatch = createNearMaterial(3, 0xb59556, uniforms, { doubleSide: true });
    const matStone = createNearMaterial(4, 0x6f6a61, uniforms);
    const matBrick = createNearMaterial(1, 0x8c4232, uniforms);
    const matIron = createNearMaterial(6, 0x2b2e33, uniforms);
    const matGlass = createNearMaterial(5, 0x22303c, uniforms, { emitNight: 0.9 });
    const matSail = createNearMaterial(0, 0xd8cdb8, uniforms, { doubleSide: true });
    const matEmber = createNearMaterial(7, 0xd96824, uniforms);
    const matWhiteBird = createNearMaterial(0, 0xeae7df, uniforms);
    const matRedBird = createNearMaterial(0, 0xb0412d, uniforms);

    // Helper: cottage/barn ground anchor
    const anchorY = (x: number, z: number, hw: number, hd: number) =>
      sampleFootprint(terrain, lx + x, lz + z, hw, hd, 3);

    // A. Chałupa Kmieca (1874) — long whitewashed/timber peasant cottage
    {
      const cx = -9.2, cz = -1.8, w = 6.8, l = 14.2, h = 2.95;
      const fp = anchorY(cx, cz, l * 0.5, w * 0.5);
      const fy = fp.centerY + 0.34;
      const cot = new THREE.Group();
      cot.position.set(cx, 0, cz);
      cot.rotation.y = Math.PI * 0.5;
      g.add(cot);
      // Stone plinth deep into terrain
      const pH = fy - (fp.minY - 1.5);
      addBox(cot, w + 0.35, pH, l + 0.35, matStone, 0, fp.minY - 1.5 + pH * 0.5, 0);
      // Half whitewashed living section + half weathered timber logs
      addBox(cot, w, h, l * 0.54, matPlaster, 0, fy + h * 0.5, -l * 0.23);
      addBox(cot, w, h, l * 0.46, matTimber, 0, fy + h * 0.5, l * 0.27);
      // Steep thatched gable roof
      addGableRoof(cot, w, l, 4.1, 0.85, 0.75, matThatch, 0, fy + h - 0.08, 0, 0.35);
      addGableWallZ(cot, w, 4.1, 0.3, matTimberDark, 0, fy + h, l * 0.5 - 0.15);
      addGableWallZ(cot, w, 4.1, 0.3, matTimberDark, 0, fy + h, -l * 0.5 + 0.15);
      // Wooden porch posts & front plank door
      for (const pz of [-5.8, -2.5, 0.8]) {
        addBox(cot, 0.2, h - 0.15, 0.2, matTimberDark, w * 0.5 + 0.65, fy + (h - 0.15) * 0.5, pz);
      }
      addBox(cot, 0.16, 2.05, 1.15, matTimberDark, w * 0.5 + 0.04, fy + 1.02, -0.8);
      // Small recessed windows with warm night glow
      for (const wz of [-5.0, -3.1, 2.8, 4.8]) {
        addBox(cot, 0.18, 0.92, 0.88, matTimberDark, w * 0.5 + 0.04, fy + 1.55, wz);
        addBox(cot, 0.22, 0.74, 0.7, matGlass, w * 0.5 + 0.07, fy + 1.55, wz);
        addBox(cot, 0.22, 0.74, 0.7, matGlass, -w * 0.5 - 0.07, fy + 1.55, wz);
      }
      // Brick chimney
      addBox(cot, 0.85, 2.8, 0.85, matBrick, 0.25, fy + h + 3.6, -1.8);
      collision.addRect(lx + cx, lz + cz, l * 0.5, w * 0.5);
    }

    // B. Wiatrak Koźlak (1946) — iconic post windmill with rotating lattice sails!
    {
      const wx = 1.6, wz = -13.2;
      const fp = anchorY(wx, wz, 3.8, 3.8);
      const fy = fp.centerY + 0.35;
      const mill = new THREE.Group();
      mill.position.set(wx, 0, wz);
      g.add(mill);
      // Stone pad
      const pH = fy - (fp.minY - 1.6);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.9, pH, 8), matStone);
      pad.position.y = fp.minY - 1.6 + pH * 0.5;
      mill.add(pad);
      // Crossed pivot trestle base (kozioł)
      addBox(mill, 3.4, 0.48, 0.48, matTimberDark, 0, fy + 0.24, 0);
      addBox(mill, 0.48, 0.48, 3.4, matTimberDark, 0, fy + 0.24, 0);
      const kingPost = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 3.6, 8), matTimberDark);
      kingPost.position.y = fy + 1.8;
      mill.add(kingPost);
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI * 0.25;
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.6, 0.28), matTimberDark);
        brace.position.set(Math.sin(a) * 0.85, fy + 1.15, Math.cos(a) * 0.85);
        brace.rotation.order = 'YXZ';
        brace.rotation.y = a;
        brace.rotation.x = -0.58;
        mill.add(brace);
      }
      // Elevated vertical timber body
      const bY = fy + 2.8;
      const bW = 3.8, bH = 5.1, bD = 4.4;
      addBox(mill, bW, bH, bD, matTimber, 0, bY + bH * 0.5, 0);
      addGableRoof(mill, bW, bD, 1.9, 0.35, 0.4, matTimberDark, 0, bY + bH - 0.05, 0, 0.16);
      addGableWallZ(mill, bW, 1.9, 0.25, matTimber, 0, bY + bH, bD * 0.5 - 0.1);
      addGableWallZ(mill, bW, 1.9, 0.25, matTimber, 0, bY + bH, -bD * 0.5 + 0.1);
      // Loft window
      addBox(mill, 0.72, 0.86, 0.18, matGlass, bW * 0.5 + 0.02, bY + 3.2, 0.2);
      // Rear wooden balcony & descending stairs
      addBox(mill, 2.6, 0.18, 1.45, matTimberDark, 0, bY + 0.25, -bD * 0.5 - 0.72);
      addBox(mill, 2.6, 0.08, 0.08, matTimberDark, 0, bY + 1.15, -bD * 0.5 - 1.4);
      addBox(mill, 0.1, 0.98, 0.1, matTimberDark, -1.2, bY + 0.72, -bD * 0.5 - 1.4);
      addBox(mill, 0.1, 0.98, 0.1, matTimberDark, 1.2, bY + 0.72, -bD * 0.5 - 1.4);
      const stairLen = Math.hypot(3.8, 3.05);
      addBox(mill, 1.05, 0.14, stairLen, matTimberDark, 0, fy + 1.55, -bD * 0.5 - 2.95, 0.68);
      // Long tail pole (dyszel)
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 6.8), matTimberDark);
      tail.position.set(1.25, fy + 1.55, -bD * 0.5 - 3.3);
      tail.rotation.x = 0.28;
      mill.add(tail);

      // Rotating lattice sails on front (+Z) face!
      const sails = new THREE.Group();
      sails.position.set(0, bY + bH - 0.65, bD * 0.5 + 0.52);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 1.0, 10), matTimberDark);
      hub.rotation.x = Math.PI * 0.5;
      sails.add(hub);
      for (let i = 0; i < 4; i++) {
        const arm = new THREE.Group();
        arm.rotation.z = (i * Math.PI) / 2 + 0.42;
        addBox(arm, 0.2, 5.8, 0.2, matTimberDark, 0, 2.9, 0);
        // Lattice frame rungs + linen sail panel
        const sailMatMesh = new THREE.Mesh(new THREE.BoxGeometry(0.95, 4.35, 0.04), matSail);
        sailMatMesh.position.set(0.55, 3.45, 0.06);
        sailMatMesh.rotation.y = 0.14;
        arm.add(sailMatMesh);
        for (let r = 0; r < 6; r++) {
          addBox(arm, 1.08, 0.07, 0.08, matTimber, 0.52, 1.5 + r * 0.78, 0.04);
        }
        sails.add(arm);
      }
      mill.add(sails);
      this.windmillSails = sails;
      collision.addRect(lx + wx, lz + wz, 2.6, 2.8);
    }

    // C. Stodoła (Barn) with double doors
    {
      const cx = 11.4, cz = -6.8, w = 7.4, l = 12.6, h = 3.4;
      const fp = anchorY(cx, cz, w * 0.5, l * 0.5);
      const fy = fp.centerY + 0.22;
      const barn = new THREE.Group();
      barn.position.set(cx, 0, cz);
      g.add(barn);
      const pH = fy - (fp.minY - 1.5);
      addBox(barn, w + 0.3, pH, l + 0.3, matStone, 0, fp.minY - 1.5 + pH * 0.5, 0);
      addBox(barn, w, h, l, matTimber, 0, fy + h * 0.5, 0);
      addGableRoof(barn, w, l, 4.4, 0.72, 0.65, matThatch, 0, fy + h - 0.08, 0, 0.32);
      addGableWallZ(barn, w, 4.4, 0.3, matTimberDark, 0, fy + h, l * 0.5 - 0.15);
      addGableWallZ(barn, w, 4.4, 0.3, matTimberDark, 0, fy + h, -l * 0.5 + 0.15);
      // Tall wide double doors facing courtyard (-X)
      addBox(barn, 0.16, 2.95, 3.6, matTimberDark, -w * 0.5 - 0.05, fy + 1.48, 0);
      addBox(barn, 0.2, 0.1, 1.5, matIron, -w * 0.5 - 0.07, fy + 2.45, -1.0);
      addBox(barn, 0.2, 0.1, 1.5, matIron, -w * 0.5 - 0.07, fy + 0.65, 1.0);
      collision.addRect(lx + cx, lz + cz, w * 0.5, l * 0.5);
    }

    // D. Kuźnia (Forge) with chimney & anvil
    {
      const cx = 10.6, cz = 8.4, w = 5.2, l = 6.6, h = 2.7;
      const fp = anchorY(cx, cz, w * 0.5, l * 0.5);
      const fy = fp.centerY + 0.18;
      const forge = new THREE.Group();
      forge.position.set(cx, 0, cz);
      g.add(forge);
      const pH = fy - (fp.minY - 1.4);
      addBox(forge, w + 0.25, pH, l + 0.25, matStone, 0, fp.minY - 1.4 + pH * 0.5, 0);
      addBox(forge, w, h, l * 0.72, matTimber, 0, fy + h * 0.5, 0.85);
      addGableRoof(forge, w, l, 2.8, 0.55, 0.55, matThatch, 0, fy + h - 0.06, 0, 0.26);
      // Awning posts on open forge end
      addBox(forge, 0.2, h, 0.2, matTimberDark, -w * 0.45, fy + h * 0.5, -l * 0.45);
      addBox(forge, 0.2, h, 0.2, matTimberDark, w * 0.45, fy + h * 0.5, -l * 0.45);
      // Brick chimney + subtle hearth ember glow
      addBox(forge, 1.05, 4.9, 1.05, matBrick, 0.8, fy + 2.45, 0.9);
      addBox(forge, 0.5, 0.35, 0.2, matEmber, -0.1, fy + 1.0, -1.56);
      // Iron anvil on stump
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.62, 8), matTimberDark);
      stump.position.set(-1.3, fy + 0.31, -2.1);
      forge.add(stump);
      addBox(forge, 0.24, 0.22, 0.68, matIron, -1.3, fy + 0.72, -2.1);
      collision.addRect(lx + cx, lz + cz, w * 0.5, l * 0.5);
    }

    // E. Spichlerz (Granary) elevated on corner stones
    {
      const cx = -11.8, cz = 8.0, w = 4.2, l = 5.2, h = 2.6;
      const fp = anchorY(cx, cz, w * 0.5, l * 0.5);
      const fy = fp.centerY + 0.42;
      const gran = new THREE.Group();
      gran.position.set(cx, 0, cz);
      g.add(gran);
      for (const sx of [-1.7, 1.7]) {
        for (const sz of [-2.2, 2.2]) {
          addBox(gran, 0.68, fy - (fp.minY - 0.8), 0.68, matStone, sx, (fy + fp.minY - 0.8) * 0.5, sz);
        }
      }
      addBox(gran, w, h, l, matTimber, 0, fy + h * 0.5, 0);
      addGableRoof(gran, w, l, 2.6, 0.55, 0.5, matThatch, 0, fy + h - 0.06, 0, 0.25);
      addBox(gran, 0.14, 1.75, 0.92, matTimberDark, w * 0.5 + 0.03, fy + 0.88, 0);
      addBox(gran, 0.9, 0.16, 0.9, matTimberDark, w * 0.5 + 0.48, fy - 0.12, 0);
      collision.addRect(lx + cx, lz + cz, w * 0.5, l * 0.5);
    }

    // F. Studnia z żurawiem (Well with sweep)
    {
      const wx = 0.6, wz = 4.6;
      const fy = terrain.getHeightAt(lx + wx, lz + wz);
      const well = new THREE.Group();
      well.position.set(wx, fy, wz);
      g.add(well);
      addBox(well, 1.65, 1.05, 1.65, matStone, 0, 0.32, 0);
      addBox(well, 1.2, 1.1, 1.2, matTimberDark, 0, 0.36, 0);
      // Forked tall upright post
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 4.9, 7), matTimberDark);
      post.position.set(2.4, 2.15, 0);
      well.add(post);
      // Balanced long sweep pole (żuraw)
      const sweep = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.13, 8.2, 7), matTimber);
      sweep.position.set(1.6, 4.45, 0);
      sweep.rotation.z = Math.PI * 0.5 - 0.34;
      well.add(sweep);
      // Hanging bucket rod + wooden bucket
      addBox(well, 0.04, 2.9, 0.04, matTimberDark, -1.8, 4.15, 0);
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.38, 8), matTimberDark);
      bucket.position.set(-1.8, 2.55, 0);
      well.add(bucket);
      // Counterweight stone
      addBox(well, 0.42, 0.46, 0.42, matStone, 5.1, 2.95, 0);
      collision.addRect(lx + wx, lz + wz, 0.9, 0.9);
    }

    // G. Wooden ladder cart (wóz drabiniasty)
    {
      const cx = 5.4, cz = -2.2;
      const fy = terrain.getHeightAt(lx + cx, lz + cz);
      const cart = new THREE.Group();
      cart.position.set(cx, fy, cz);
      cart.rotation.y = 0.52;
      g.add(cart);
      for (const sx of [-0.88, 0.88]) {
        for (const sz of [-1.25, 1.25]) {
          const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.065, 6, 14), matTimberDark);
          wheel.position.set(sx, 0.58, sz);
          wheel.rotation.y = Math.PI * 0.5;
          cart.add(wheel);
        }
      }
      addBox(cart, 1.5, 0.12, 3.2, matTimber, 0, 0.72, 0);
      addBox(cart, 0.08, 0.78, 3.3, matTimberDark, -0.78, 1.12, 0, 0, 0, 0.22);
      addBox(cart, 0.08, 0.78, 3.3, matTimberDark, 0.78, 1.12, 0, 0, 0, -0.22);
    }

    // H. Stork nest on pole
    {
      const sx = -15.4, sz = -10.8;
      const fy = terrain.getHeightAt(lx + sx, lz + sz);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 9.6, 8), matTimberDark);
      pole.position.set(sx, fy + 4.4, sz);
      g.add(pole);
      const nest = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.72, 0.58, 10), matTimber);
      nest.position.set(sx, fy + 9.4, sz);
      g.add(nest);
      // Quiet stylized stork silhouette
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), matWhiteBird);
      body.scale.set(0.85, 0.85, 1.4);
      body.position.set(sx + 0.1, fy + 10.05, sz);
      g.add(body);
      addBox(g, 0.04, 0.42, 0.04, matRedBird, sx + 0.02, fy + 9.75, sz);
      addBox(g, 0.04, 0.42, 0.04, matRedBird, sx + 0.18, fy + 9.75, sz);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.42, 6), matWhiteBird);
      neck.position.set(sx + 0.1, fy + 10.35, sz + 0.24);
      g.add(neck);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.26, 6), matRedBird);
      beak.rotation.x = Math.PI * 0.5;
      beak.position.set(sx + 0.1, fy + 10.52, sz + 0.42);
      g.add(beak);
    }

    // I. Entrance gate with sign & rustic timber rail fence conforming to terrain
    const gateZ = 16.5;
    const gateGY = terrain.getHeightAt(lx, lz + gateZ);
    for (const gx of [-2.4, 2.4]) {
      const py = terrain.getHeightAt(lx + gx, lz + gateZ);
      addBox(g, 0.34, 3.6, 0.34, matTimberDark, gx, py + 1.55, gateZ);
    }
    addBox(g, 5.4, 0.36, 0.48, matTimberDark, 0, gateGY + 3.2, gateZ);
    addGableRoof(g, 1.85, 5.8, 0.9, 0.3, 0.3, matThatch, 0, gateGY + 3.3, gateZ, 0.16);
    const gateSignTex = createCanvasTex(512, 128, (ctx, w, h) => {
      ctx.fillStyle = '#473324';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#c4a97c';
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#f2e8d4';
      ctx.font = 'bold 28px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('SKANSEN • ZAGRODA WSI MARKOWA', w / 2, 58);
      ctx.font = '500 18px system-ui, sans-serif';
      ctx.fillStyle = '#d9c5a0';
      ctx.fillText('MUZEUM BUDOWNICTWA LUDOWEGO', w / 2, 96);
    });
    const gateSign = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 0.92),
      createNearMaterial(0, 0xffffff, uniforms, { map: gateSignTex, doubleSide: true })
    );
    gateSign.position.set(0, gateGY + 3.15, gateZ + 0.28);
    g.add(gateSign);

    const fenceRuns: [number, number, number, number][] = [
      [-19.5, gateZ, -2.55, gateZ],
      [2.55, gateZ, 19.5, gateZ],
      [19.5, gateZ, 19.5, -20.5],
      [19.5, -20.5, -19.5, -20.5],
      [-19.5, -20.5, -19.5, gateZ],
    ];
    for (const [x0, z0, x1, z1] of fenceRuns) {
      addFenceSegment(this.group, terrain, lx, lz, x0, z0, x1, z1, 0, 1.15, matTimberDark, matTimber, 2.7, [0.36, 0.78], false);
    }
  }

  /* -------------------------------------------------------------------------- */
  /* 4. Sad Pamięci (Orchard of Memory)                                         */
  /* -------------------------------------------------------------------------- */
  private buildSadPamieci(
    lx: number,
    lz: number,
    terrain: TerrainEngine,
    collision: CollisionGrid,
    uniforms: EngineUniforms
  ): void {
    const g = new THREE.Group();
    g.position.set(lx, 0, lz);
    this.group.add(g);

    const fp = sampleFootprint(terrain, lx, lz, 7.0, 7.0, 4);
    const baseTop = Math.max(fp.centerY + 0.35, fp.maxY + 0.14);
    const deepBot = fp.minY - 1.8;

    const matGranite = createNearMaterial(4, 0x626468, uniforms);
    const matGraniteDark = createNearMaterial(4, 0x3b3e42, uniforms);
    const matPath = createNearMaterial(4, 0x9b9992, uniforms);
    const matBronze = createNearMaterial(6, 0x8a643b, uniforms);
    const matLamp = createNearMaterial(7, 0xf2dfb8, uniforms);

    // Stepped 3-tier granite plinth
    const h1 = baseTop - deepBot;
    addBox(g, 11.4, h1, 11.4, matGranite, 0, deepBot + h1 * 0.5, 0);
    addBox(g, 9.0, 0.28, 9.0, matGraniteDark, 0, baseTop + 0.14, 0);
    const platY = baseTop + 0.56;
    addBox(g, 6.8, 0.28, 6.8, matGranite, 0, baseTop + 0.42, 0);

    terrain.registerWalkablePad({
      cx: lx,
      cz: lz,
      halfW: 5.7,
      halfD: 5.7,
      topY: baseTop,
      rampMargin: 0.7,
    });

    // Central tapered granite obelisk
    addBox(g, 2.2, 1.35, 2.2, matGraniteDark, 0, platY + 0.68, 0);
    addBox(g, 2.42, 0.16, 2.42, matBronze, 0, platY + 1.38, 0);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.92, 5.8, 4), matGraniteDark);
    shaft.rotation.y = Math.PI * 0.25;
    shaft.position.set(0, platY + 4.3, 0);
    g.add(shaft);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.95, 4), matGraniteDark);
    cap.rotation.y = Math.PI * 0.25;
    cap.position.set(0, platY + 7.67, 0);
    g.add(cap);

    // Engraved plaque: RODZINIE ULMÓW
    const plaqueTex = createCanvasTex(512, 256, (ctx, w, h) => {
      ctx.fillStyle = '#26292d';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#9a764a';
      ctx.lineWidth = 8;
      ctx.strokeRect(14, 14, w - 28, h - 28);
      ctx.fillStyle = '#e7d5b5';
      ctx.font = 'bold 44px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('RODZINIE ULMÓW', w / 2, 108);
      ctx.font = '500 24px Georgia, serif';
      ctx.fillStyle = '#c4ae88';
      ctx.fillText('24 III 1944', w / 2, 162);
      ctx.font = '400 18px system-ui, sans-serif';
      ctx.fillText('MARKOWA • SAD PAMIĘCI', w / 2, 206);
    });
    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 0.88),
      createNearMaterial(0, 0xffffff, uniforms, { map: plaqueTex })
    );
    plaque.position.set(0, platY + 0.72, 1.12);
    g.add(plaque);

    // 9 bronze urns arranged in a respectful arc around the obelisk
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * 0.16 + (i / 8) * Math.PI * 1.68;
      const r = 3.9;
      const ux = Math.sin(a) * r;
      const uz = -Math.cos(a) * r;
      addBox(g, 0.56, 0.62, 0.56, matGraniteDark, ux, baseTop + 0.58, uz);
      const urnBody = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.12, 0.42, 10), matBronze);
      urnBody.position.set(ux, baseTop + 1.1, uz);
      g.add(urnBody);
      const urnRim = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), matBronze);
      urnRim.scale.set(1, 0.55, 1);
      urnRim.position.set(ux, baseTop + 1.32, uz);
      g.add(urnRim);
    }

    // Subtle stone memorial path extending south (+Z)
    for (let s = 0; s < 10; s++) {
      const pz = 6.6 + s * 1.7;
      const py = terrain.getHeightAt(lx, lz + pz);
      addBox(g, 2.8, 0.18, 1.48, matPath, 0, py + 0.04, pz);
    }
    // Two gentle memorial bollard lamps
    for (const bx of [-2.0, 2.0]) {
      const py = terrain.getHeightAt(lx + bx, lz + 6.4);
      addBox(g, 0.18, 0.85, 0.18, matGraniteDark, bx, py + 0.42, 6.4);
      addBox(g, 0.2, 0.14, 0.2, matLamp, bx, py + 0.82, 6.4);
    }

    collision.addRect(lx, lz, 1.35, 1.35);
  }

  /* -------------------------------------------------------------------------- */
  /* 5. Cmentarz Parafialny                                                     */
  /* -------------------------------------------------------------------------- */
  private buildCmentarz(
    lx: number,
    lz: number,
    terrain: TerrainEngine,
    collision: CollisionGrid,
    uniforms: EngineUniforms
  ): void {
    const g = new THREE.Group();
    g.position.set(lx, 0, lz);
    this.group.add(g);

    const matStone = createNearMaterial(4, 0x7a7770, uniforms);
    const matStoneDark = createNearMaterial(4, 0x54524d, uniforms);
    const matBlackMarble = createNearMaterial(4, 0x262a2f, uniforms);
    const matIron = createNearMaterial(6, 0x222529, uniforms);
    const matBronze = createNearMaterial(6, 0x8d6840, uniforms);
    const matCandleGlass = createNearMaterial(5, 0x5c3420, uniforms, { opacity: 0.72, emitNight: 1.0 });
    const matFlame = createNearMaterial(7, 0xffb347, uniforms);

    // Subtle 4-sided stone perimeter wall conforming to terrain with 2 open gates (south & east)
    const wallRuns: [number, number, number, number][] = [
      [-15.5, 17.5, -2.4, 17.5],
      [2.4, 17.5, 15.5, 17.5],
      [15.5, 17.5, 15.5, 2.2],
      [15.5, -2.2, 15.5, -17.5],
      [15.5, -17.5, -15.5, -17.5],
      [-15.5, -17.5, -15.5, 17.5],
    ];
    for (const [x0, z0, x1, z1] of wallRuns) {
      addWallSegment(this.group, terrain, lx, lz, x0, z0, x1, z1, 1.05, 0.52, matStone, matStoneDark, 4.5);
    }
    // Stone gate pillars + open wrought-iron gate leaves at both gates
    const pillars: [number, number, number][] = [
      [-2.4, 17.5, 1.05], [2.4, 17.5, -1.05],
      [15.5, -2.2, 0.45], [15.5, 2.2, -0.45],
    ];
    for (const [px, pz, leafYaw] of pillars) {
      const py = terrain.getHeightAt(lx + px, lz + pz);
      addBox(g, 0.85, 2.4, 0.85, matStone, px, py + 0.85, pz);
      addBox(g, 1.02, 0.2, 1.02, matStoneDark, px, py + 2.1, pz);
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.35, 0.07), matIron);
      leaf.position.set(px + (Math.abs(px) < 5 ? 0 : -0.65), py + 0.8, pz + (Math.abs(px) < 5 ? -0.65 : 0));
      leaf.rotation.y = leafYaw;
      g.add(leaf);
    }

    // Central stone axis path
    for (let z = -12; z <= 16; z += 2.2) {
      const py = terrain.getHeightAt(lx, lz + z);
      addBox(g, 2.2, 0.14, 2.05, matStone, 0, py + 0.02, z);
    }

    // Central stone cross
    {
      const cy = terrain.getHeightAt(lx, lz - 3.0);
      addBox(g, 2.4, 0.42, 2.4, matStoneDark, 0, cy + 0.12, -3.0);
      addBox(g, 1.5, 0.42, 1.5, matStone, 0, cy + 0.54, -3.0);
      addBox(g, 0.46, 4.7, 0.46, matStone, 0, cy + 3.05, -3.0);
      addBox(g, 2.3, 0.42, 0.42, matStone, 0, cy + 4.0, -3.0);
      collision.addRect(lx, lz - 3.0, 1.2, 1.2);
    }

    // Ulma Family black marble tomb (#262a2f) with 3 flickering candles
    {
      const tx = -4.2, tz = 6.2;
      const ty = terrain.getHeightAt(lx + tx, lz + tz);
      const tomb = new THREE.Group();
      tomb.position.set(tx, ty, tz);
      g.add(tomb);
      // Granite base apron + black marble ledger slab + upright engraved stele
      addBox(tomb, 3.0, 0.36, 3.8, matStoneDark, 0, 0.08, 0);
      addBox(tomb, 2.2, 0.42, 2.9, matBlackMarble, 0, 0.42, 0.1);
      addBox(tomb, 2.0, 1.55, 0.34, matBlackMarble, 0, 1.25, -1.25);
      // Engraved plaque on black marble headstone
      const tombTex = createCanvasTex(384, 256, (ctx, w, h) => {
        ctx.fillStyle = '#1f2328';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#9b8356';
        ctx.lineWidth = 4;
        ctx.strokeRect(12, 12, w - 24, h - 24);
        ctx.fillStyle = '#dfd0b3';
        ctx.font = 'bold 34px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText('†', w / 2, 62);
        ctx.fillText('RODZINA ULMÓW', w / 2, 118);
        ctx.font = '500 22px Georgia, serif';
        ctx.fillStyle = '#bfb094';
        ctx.fillText('1944 • MARKOWA', w / 2, 166);
      });
      const tPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(1.75, 1.15),
        createNearMaterial(0, 0xffffff, uniforms, { map: tombTex })
      );
      tPlane.position.set(0, 1.28, -1.07);
      tomb.add(tPlane);

      // 3 flickering candles (znicze)
      const cPos: [number, number, number][] = [
        [-0.58, 0.65, 1.12],
        [0.0, 0.65, 1.22],
        [0.58, 0.65, 1.08],
      ];
      cPos.forEach(([cx, cy, cz], idx) => {
        const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.24, 8), matCandleGlass);
        glass.position.set(cx, cy + 0.12, cz);
        tomb.add(glass);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 8), matBronze);
        cap.position.set(cx, cy + 0.25, cz);
        tomb.add(cap);
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.14, 7), matFlame);
        const baseY = cy + 0.14;
        flame.position.set(cx, baseY, cz);
        tomb.add(flame);
        this.candleFlames.push({ mesh: flame, baseY, phase: idx * 2.1, baseScale: 1.0 });
      });
      collision.addRect(lx + tx, lz + tz, 1.5, 1.9);
    }

    // Quiet rows of weathered parish headstones
    const graves: [number, number, number][] = [
      [4.5, 9.5, 0], [8.5, 9.5, 1], [4.5, 4.5, 2], [8.5, 4.5, 0],
      [4.5, -0.5, 1], [8.5, -0.5, 2], [4.5, -6.5, 0], [8.5, -6.5, 1],
      [-8.8, 9.5, 1], [-8.8, 4.5, 0], [-4.5, -0.5, 2], [-8.8, -0.5, 1],
      [-4.5, -6.5, 0], [-8.8, -6.5, 2],
    ];
    for (const [gx, gz, variant] of graves) {
      const gy = terrain.getHeightAt(lx + gx, lz + gz);
      const m = variant === 1 ? matStoneDark : variant === 2 ? matBlackMarble : matStone;
      addBox(g, 1.15, 0.22, 2.05, matStoneDark, gx, gy + 0.06, gz);
      addBox(g, 0.85, variant === 0 ? 1.1 : 0.88, 0.22, m, gx, gy + 0.62, gz - 0.82);
    }
  }

  /* -------------------------------------------------------------------------- */
  /* 6. Subtle Orlik sports pitch markings near szkola-glowna                   */
  /* -------------------------------------------------------------------------- */
  private buildOrlikPitch(
    sx: number,
    sz: number,
    terrain: TerrainEngine,
    uniforms: EngineUniforms
  ): void {
    // Positioned cleanly in the open schoolyard south-west of szkola-glowna
    const px = sx - 12.0;
    const pz = sz + 26.0;
    const pitchW = 28.0;
    const pitchD = 18.0;

    const pitchTex = createCanvasTex(512, 320, (ctx, w, h) => {
      // Muted authentic artificial turf greens (NOT bright cartoon!)
      ctx.fillStyle = '#3f6342';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 10; i++) {
        if (i % 2 === 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.035)';
          ctx.fillRect((i * w) / 10, 0, w / 10, h);
        }
      }
      ctx.strokeStyle = 'rgba(236, 238, 232, 0.88)';
      ctx.lineWidth = 4;
      const m = 18;
      ctx.strokeRect(m, m, w - m * 2, h - m * 2);
      // Center line & circle
      ctx.beginPath();
      ctx.moveTo(w / 2, m);
      ctx.lineTo(w / 2, h - m);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 42, 0, Math.PI * 2);
      ctx.stroke();
      // Penalty boxes
      ctx.strokeRect(m, h / 2 - 58, 66, 116);
      ctx.strokeRect(w - m - 66, h / 2 - 58, 66, 116);
    });

    const geom = new THREE.PlaneGeometry(pitchW, pitchD, 12, 8);
    geom.rotateX(-Math.PI * 0.5);
    const pos = geom.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const vx = px + pos.getX(i);
      const vz = pz + pos.getZ(i);
      pos.setXYZ(i, vx, terrain.getHeightAt(vx, vz) + 0.08, vz);
    }
    geom.computeVertexNormals();
    const pitch = new THREE.Mesh(
      geom,
      createNearMaterial(0, 0xffffff, uniforms, { map: pitchTex })
    );
    this.group.add(pitch);

    // Subtle galvanized football goals at both ends
    const matGoal = createNearMaterial(6, 0xd8dad6, uniforms);
    for (const side of [-1, 1]) {
      const gx = px + side * (pitchW * 0.5 - 0.85);
      const gy = terrain.getHeightAt(gx, pz) + 0.08;
      addBox(this.group, 0.09, 2.0, 0.09, matGoal, gx, gy + 1.0, pz - 1.75);
      addBox(this.group, 0.09, 2.0, 0.09, matGoal, gx, gy + 1.0, pz + 1.75);
      addBox(this.group, 0.09, 0.09, 3.6, matGoal, gx, gy + 2.0, pz);
    }
  }

  /* -------------------------------------------------------------------------- */
  /* 7. Subtle translucent golden waypoint sky beam                             */
  /* -------------------------------------------------------------------------- */
  private buildWaypointBeam(uniforms: EngineUniforms): void {
    this.waypointGroup.visible = false;

    const outerMat = createNearMaterial(7, 0xe8b948, uniforms, { opacity: 0.16, doubleSide: true });
    outerMat.depthWrite = false;
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.62, 130, 16, 1, true), outerMat);
    outer.position.y = 65;
    this.waypointGroup.add(outer);
    this.waypointOuter = outer;

    const coreMat = createNearMaterial(7, 0xf6d475, uniforms, { opacity: 0.34, doubleSide: true });
    coreMat.depthWrite = false;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 120, 12, 1, true), coreMat);
    core.position.y = 60;
    this.waypointGroup.add(core);
    this.waypointCore = core;

    const ringMat = createNearMaterial(7, 0xf0c251, uniforms, { opacity: 0.52, doubleSide: true });
    ringMat.depthWrite = false;
    for (const [inner, rOut, y] of [[1.05, 1.38, 0.18], [1.95, 2.18, 0.16]] as [number, number, number][]) {
      const ringGeom = new THREE.RingGeometry(inner, rOut, 28);
      ringGeom.rotateX(-Math.PI * 0.5);
      const ring = new THREE.Mesh(ringGeom, ringMat);
      ring.position.y = y;
      this.waypointGroup.add(ring);
      this.waypointRings.push(ring);
    }

    this.group.add(this.waypointGroup);
  }
}
