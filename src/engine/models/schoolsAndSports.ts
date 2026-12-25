import * as THREE from 'three';
import { createNearMaterial } from '../shaders';
import {
  ModelBuildResult,
  ModelContext,
  ModelExclusion,
  addBox,
  addChimney,
  addDormer,
  addFlagpole,
  addFramedWindow,
  addGableRoof,
  addGableWallX,
  addGableWallZ,
  addHippedRoof,
  createCanvasTex,
  makeTriGeom,
  pushQuadVerts,
  sampleFootprint,
} from './shared';

interface BoxTransform {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rx?: number;
  ry?: number;
  rz?: number;
}

function addInstancedBoxes(
  parent: THREE.Object3D,
  mat: THREE.Material,
  items: BoxTransform[]
): THREE.InstancedMesh | null {
  if (items.length === 0) return null;
  const geom = new THREE.BoxGeometry(1, 1, 1);
  const inst = new THREE.InstancedMesh(geom, mat, items.length);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    dummy.position.set(it.x, it.y, it.z);
    dummy.rotation.set(it.rx ?? 0, it.ry ?? 0, it.rz ?? 0);
    dummy.scale.set(it.sx, it.sy, it.sz);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  parent.add(inst);
  return inst;
}

/** Grounded slab whose top sits at topY with a solid retaining skirt down to bottomY. */
function addGroundedSlab(
  parent: THREE.Object3D,
  w: number,
  d: number,
  topY: number,
  bottomY: number,
  matTop: THREE.Material,
  matSkirt: THREE.Material,
  x: number,
  z: number,
  capThickness = 0.14
): void {
  const h = Math.max(0.25, topY - bottomY);
  addBox(parent, w + 0.12, h - capThickness * 0.5, d + 0.12, matSkirt, x, bottomY + (h - capThickness * 0.5) * 0.5, z);
  addBox(parent, w, capThickness, d, matTop, x, topY - capThickness * 0.5, z);
}

/** Smooth barrel-vault roof (ridge along local Z) with closed end tympanum walls. */
function addBarrelVaultRoof(
  parent: THREE.Object3D,
  width: number,
  length: number,
  rise: number,
  overhangX: number,
  overhangZ: number,
  matRoof: THREE.Material,
  matEnd: THREE.Material,
  x: number,
  eaveY: number,
  z: number,
  segs = 14
): void {
  const hw = width * 0.5 + overhangX;
  const hl = length * 0.5 + overhangZ;
  const roofVerts: number[] = [];
  const endVerts: number[] = [];
  const wallHW = width * 0.5;
  const wallHL = length * 0.5;

  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const a0 = Math.PI * t0;
    const a1 = Math.PI * t1;
    const x0 = -Math.cos(a0) * hw;
    const y0 = Math.sin(a0) * rise;
    const x1 = -Math.cos(a1) * hw;
    const y1 = Math.sin(a1) * rise;
    // Slight overhang drop at outer edges
    pushQuadVerts(roofVerts, [x0, y0, -hl], [x0, y0, hl], [x1, y1, hl], [x1, y1, -hl]);
    // Fascia thickness rim under edge
    const t = 0.24;
    pushQuadVerts(roofVerts, [x0, y0 - t, hl], [x0, y0 - t, -hl], [x1, y1 - t, -hl], [x1, y1 - t, hl]);
    if (i === 0) {
      pushQuadVerts(roofVerts, [x0, y0 - t, -hl], [x0, y0 - t, hl], [x0, y0, hl], [x0, y0, -hl]);
    }
    if (i === segs - 1) {
      pushQuadVerts(roofVerts, [x1, y1 - t, hl], [x1, y1 - t, -hl], [x1, y1, -hl], [x1, y1, hl]);
    }
    // End tympanum triangles
    const wx0 = -Math.cos(a0) * wallHW;
    const wy0 = Math.sin(a0) * (rise - 0.16);
    const wx1 = -Math.cos(a1) * wallHW;
    const wy1 = Math.sin(a1) * (rise - 0.16);
    endVerts.push(0, 0, wallHL, wx1, wy1, wallHL, wx0, wy0, wallHL);
    endVerts.push(0, 0, -wallHL, wx0, wy0, -wallHL, wx1, wy1, -wallHL);
  }

  const roofMesh = new THREE.Mesh(makeTriGeom(roofVerts), matRoof);
  roofMesh.position.set(x, eaveY, z);
  parent.add(roofMesh);

  const endMesh = new THREE.Mesh(makeTriGeom(endVerts), matEnd);
  endMesh.position.set(x, eaveY, z);
  parent.add(endMesh);
}

/** Instanced perimeter ball-stop fence around a sports court, leaving an optional gate opening. */
function addOrlikFence(
  parent: THREE.Object3D,
  cx: number,
  cz: number,
  w: number,
  d: number,
  baseY: number,
  bottomY: number,
  sideH: number,
  endH: number,
  matPost: THREE.Material,
  matRail: THREE.Material,
  matNet: THREE.Material,
  gateSide: 'north' | 'east' | 'south' | 'west' | null = null,
  gateWidth = 2.6
): void {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const postItems: BoxTransform[] = [];
  const railItems: BoxTransform[] = [];
  const netItems: BoxTransform[] = [];

  const postDepth = baseY - bottomY;
  const spacing = 3.0;

  const buildRun = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    h: number,
    hasGate: boolean
  ) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const yaw = Math.atan2(x1 - x0, z1 - z0);
    const spans = Math.max(1, Math.round(len / spacing));
    const gateStart = len * 0.5 - gateWidth * 0.5;
    const gateEnd = len * 0.5 + gateWidth * 0.5;

    for (let i = 0; i <= spans; i++) {
      const dist = (i / spans) * len;
      if (hasGate && dist > gateStart + 0.15 && dist < gateEnd - 0.15) continue;
      const t = i / spans;
      const px = x0 + (x1 - x0) * t;
      const pz = z0 + (z1 - z0) * t;
      const totalH = h + Math.min(3.5, Math.max(0.4, postDepth));
      const postCenterY = baseY + h - totalH * 0.5;
      postItems.push({ x: px, y: postCenterY, z: pz, sx: 0.11, sy: totalH, sz: 0.11, ry: yaw });
    }

    const railFracs = h >= 3.8 ? [0.18, 0.52, 0.82, 0.99] : [0.22, 0.62, 0.98];
    const addSegment = (s0: number, s1: number) => {
      const segLen = s1 - s0;
      if (segLen < 0.25) return;
      const tm = (s0 + s1) * 0.5 / len;
      const mx = x0 + (x1 - x0) * tm;
      const mz = z0 + (z1 - z0) * tm;
      for (const frac of railFracs) {
        railItems.push({ x: mx, y: baseY + h * frac, z: mz, sx: 0.06, sy: 0.06, sz: segLen, ry: yaw });
      }
      netItems.push({ x: mx, y: baseY + h * 0.5, z: mz, sx: 0.025, sy: h - 0.08, sz: segLen, ry: yaw });
    };

    if (hasGate) {
      addSegment(0, gateStart);
      addSegment(gateEnd, len);
      // Gate top lintel
      const mx = (x0 + x1) * 0.5;
      const mz = (z0 + z1) * 0.5;
      railItems.push({ x: mx, y: baseY + 2.3, z: mz, sx: 0.08, sy: 0.09, sz: gateWidth, ry: yaw });
    } else {
      addSegment(0, len);
    }
  };

  // West & East goal ends (higher ball-stop)
  buildRun(cx - hw, cz - hd, cx - hw, cz + hd, endH, gateSide === 'west');
  buildRun(cx + hw, cz - hd, cx + hw, cz + hd, endH, gateSide === 'east');
  // North & South sidelines
  buildRun(cx - hw, cz - hd, cx + hw, cz - hd, sideH, gateSide === 'north');
  buildRun(cx - hw, cz + hd, cx + hw, cz + hd, sideH, gateSide === 'south');

  addInstancedBoxes(parent, matPost, postItems);
  addInstancedBoxes(parent, matRail, railItems);
  addInstancedBoxes(parent, matNet, netItems);
}

function addFloodlightMast(
  parent: THREE.Object3D,
  x: number,
  baseY: number,
  bottomY: number,
  z: number,
  aimYaw: number,
  height: number,
  matPole: THREE.Material,
  matDark: THREE.Material,
  matLed: THREE.Material
): void {
  const g = new THREE.Group();
  g.position.set(x, baseY, z);
  g.rotation.y = aimYaw;

  const anchorH = Math.max(0.5, baseY - bottomY);
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, anchorH + 0.35, 8), matDark);
  plinth.position.y = -anchorH * 0.5 + 0.17;
  g.add(plinth);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.165, height, 8), matPole);
  pole.position.y = height * 0.5;
  g.add(pole);

  // T-crossarm + angled LED fixture hood
  addBox(g, 1.55, 0.12, 0.14, matDark, 0, height - 0.1, 0.12);
  addBox(g, 1.48, 0.42, 0.28, matDark, 0, height - 0.28, 0.26, 0.48, 0, 0);
  // 2 glowing LED banks
  addBox(g, 0.62, 0.3, 0.08, matLed, -0.36, height - 0.31, 0.38, 0.48, 0, 0);
  addBox(g, 0.62, 0.3, 0.08, matLed, 0.36, height - 0.31, 0.38, 0.48, 0, 0);

  parent.add(g);
}

function addFootballGoal(
  parent: THREE.Object3D,
  x: number,
  baseY: number,
  z: number,
  rotY: number,
  matPost: THREE.Material,
  matNet: THREE.Material
): void {
  const g = new THREE.Group();
  g.position.set(x, baseY, z);
  g.rotation.y = rotY;
  const gW = 3.8;
  const gH = 2.05;
  const gD = 1.25;
  const r = 0.06;

  // Front goal posts & crossbar (local +Z opens toward field)
  addBox(g, r * 2, gH, r * 2, matPost, -gW * 0.5, gH * 0.5, 0);
  addBox(g, r * 2, gH, r * 2, matPost, gW * 0.5, gH * 0.5, 0);
  addBox(g, gW + r * 2, r * 2, r * 2, matPost, 0, gH, 0);

  // Rear frame & ground bar
  addBox(g, r * 1.4, r * 1.4, gD, matPost, -gW * 0.5, 0.05, -gD * 0.5);
  addBox(g, r * 1.4, r * 1.4, gD, matPost, gW * 0.5, 0.05, -gD * 0.5);
  addBox(g, gW, r * 1.4, r * 1.4, matPost, 0, 0.05, -gD);
  // Sloped rear stays
  const stayLen = Math.hypot(gH, gD * 0.8);
  const stayPitch = Math.atan2(gD * 0.8, gH);
  addBox(g, r * 1.2, stayLen, r * 1.2, matPost, -gW * 0.5, gH * 0.5, -gD * 0.5, -stayPitch, 0, 0);
  addBox(g, r * 1.2, stayLen, r * 1.2, matPost, gW * 0.5, gH * 0.5, -gD * 0.5, -stayPitch, 0, 0);

  // Translucent net back, top & sides
  addBox(g, gW - 0.08, gH - 0.08, 0.03, matNet, 0, gH * 0.5, -gD * 0.92, -0.18, 0, 0);
  addBox(g, gW - 0.08, 0.03, gD * 0.8, matNet, 0, gH - 0.04, -gD * 0.4);
  addBox(g, 0.03, gH - 0.08, gD * 0.88, matNet, -gW * 0.5, gH * 0.5, -gD * 0.44);
  addBox(g, 0.03, gH - 0.08, gD * 0.88, matNet, gW * 0.5, gH * 0.5, -gD * 0.44);

  parent.add(g);
}

function addBasketballHoop(
  parent: THREE.Object3D,
  x: number,
  baseY: number,
  z: number,
  rotY: number,
  matPole: THREE.Material,
  matBackboard: THREE.Material,
  matRim: THREE.Material,
  matNet: THREE.Material
): void {
  const g = new THREE.Group();
  g.position.set(x, baseY, z);
  g.rotation.y = rotY;
  // Pole (faces local +Z toward court)
  addBox(g, 0.16, 3.65, 0.16, matPole, 0, 1.825, -0.65);
  // Arm projecting forward
  addBox(g, 0.13, 0.13, 0.95, matPole, 0, 3.15, -0.2);
  addBox(g, 0.09, 0.09, 0.72, matPole, 0, 2.86, -0.35, -0.62, 0, 0);
  // Backboard
  addBox(g, 1.68, 1.05, 0.08, matBackboard, 0, 3.35, 0.3);
  // Rim
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.025, 6, 14), matRim);
  rim.rotation.x = Math.PI * 0.5;
  rim.position.set(0, 3.05, 0.58);
  g.add(rim);
  // Net cone
  const net = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.13, 0.42, 10, 1, true), matNet);
  net.position.set(0, 2.84, 0.58);
  g.add(net);
  parent.add(g);
}

function addBench(
  parent: THREE.Object3D,
  x: number,
  baseY: number,
  z: number,
  rotY: number,
  matWood: THREE.Material,
  matIron: THREE.Material
): void {
  const g = new THREE.Group();
  g.position.set(x, baseY, z);
  g.rotation.y = rotY;
  addBox(g, 2.0, 0.08, 0.44, matWood, 0, 0.46, 0);
  addBox(g, 2.0, 0.34, 0.06, matWood, 0, 0.76, -0.2);
  addBox(g, 0.08, 0.46, 0.4, matIron, -0.78, 0.23, 0);
  addBox(g, 0.08, 0.46, 0.4, matIron, 0.78, 0.23, 0);
  addBox(g, 0.06, 0.42, 0.06, matIron, -0.78, 0.65, -0.2);
  addBox(g, 0.06, 0.42, 0.06, matIron, 0.78, 0.65, -0.2);
  parent.add(g);
}

function addCourtyardLamp(
  parent: THREE.Object3D,
  x: number,
  baseY: number,
  z: number,
  matPole: THREE.Material,
  matGlobe: THREE.Material
): void {
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 3.6, 8), matPole);
  pole.position.set(x, baseY + 1.8, z);
  parent.add(pole);
  addBox(parent, 0.34, 0.08, 0.34, matPole, x, baseY + 3.64, z);
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), matGlobe);
  globe.position.set(x, baseY + 3.85, z);
  parent.add(globe);
}

function addHedgePlanter(
  parent: THREE.Object3D,
  x: number,
  baseY: number,
  z: number,
  w: number,
  d: number,
  matCurb: THREE.Material,
  matSoil: THREE.Material,
  matHedge: THREE.Material
): void {
  addBox(parent, w, 0.42, d, matCurb, x, baseY + 0.21, z);
  addBox(parent, w - 0.24, 0.08, d - 0.24, matSoil, x, baseY + 0.42, z);
  addBox(parent, w - 0.46, 0.62, d - 0.46, matHedge, x, baseY + 0.72, z);
}

function addBicycleRackShelter(
  parent: THREE.Object3D,
  x: number,
  baseY: number,
  z: number,
  rotY: number,
  matFrame: THREE.Material,
  matRoof: THREE.Material,
  matHoop: THREE.Material
): void {
  const g = new THREE.Group();
  g.position.set(x, baseY, z);
  g.rotation.y = rotY;
  const sW = 5.4;
  const sD = 2.4;
  // 4 corner posts
  for (const px of [-sW * 0.46, sW * 0.46]) {
    for (const pz of [-sD * 0.44, sD * 0.44]) {
      const h = pz < 0 ? 2.15 : 2.38;
      addBox(g, 0.09, h, 0.09, matFrame, px, h * 0.5, pz);
    }
  }
  // Roof beams & polycarbonate canopy
  addBox(g, sW, 0.1, 0.1, matFrame, 0, 2.15, -sD * 0.44);
  addBox(g, sW, 0.1, 0.1, matFrame, 0, 2.38, sD * 0.44);
  addBox(g, sW + 0.3, 0.06, sD + 0.3, matRoof, 0, 2.32, 0, -0.095, 0, 0);

  // Instanced inverted U bike rack hoops
  const hoopItems: BoxTransform[] = [];
  const count = 6;
  for (let i = 0; i < count; i++) {
    const hx = -sW * 0.36 + (i / (count - 1)) * sW * 0.72;
    hoopItems.push({ x: hx, y: 0.4, z: -0.35, sx: 0.055, sy: 0.8, sz: 0.055 });
    hoopItems.push({ x: hx, y: 0.4, z: 0.35, sx: 0.055, sy: 0.8, sz: 0.055 });
    hoopItems.push({ x: hx, y: 0.79, z: 0, sx: 0.055, sy: 0.055, sz: 0.75 });
  }
  addInstancedBoxes(g, matHoop, hoopItems);
  parent.add(g);
}

/** Main entry: builds all 3 Markowa schools + full Orlik 2012 sports complex. */
export function buildSchoolsAndSports(ctx: ModelContext): ModelBuildResult {
  const { terrain, collision, uniforms } = ctx;
  const group = new THREE.Group();
  group.name = 'schools-and-sports';
  const exclusions: ModelExclusion[] = [];

  // Shared materials (pure createNearMaterial shader materials)
  const matCream = createNearMaterial(0, 0xebe3d2, uniforms);
  const matWarmBeige = createNearMaterial(0, 0xe4d7bf, uniforms);
  const matTerracotta = createNearMaterial(0, 0xb86240, uniforms);
  const matRoofTerra = createNearMaterial(0, 0x914632, uniforms);
  const matRoofBurgundy = createNearMaterial(0, 0x6f2b32, uniforms);
  const matRoofZinc = createNearMaterial(6, 0x525c64, uniforms);
  const matBrick = createNearMaterial(1, 0x8e4c38, uniforms);
  const matPlinth = createNearMaterial(4, 0x8c867c, uniforms);
  const matPaving = createNearMaterial(4, 0xc7c2b7, uniforms);
  const matPavingWarm = createNearMaterial(4, 0xbfb5a6, uniforms);
  const matTrimWhite = createNearMaterial(0, 0xf2eee6, uniforms);
  const matGlass = createNearMaterial(5, 0x2a3f52, uniforms, { emitNight: 0.36 });
  const matGlassGym = createNearMaterial(5, 0x334b60, uniforms, { emitNight: 0.55 });
  const matGlassCanopy = createNearMaterial(5, 0x7ea2b8, uniforms, { opacity: 0.52, doubleSide: true });
  const matDoorWood = createNearMaterial(3, 0x5c3c28, uniforms);
  const matWood = createNearMaterial(3, 0x7f5838, uniforms);
  const matSteel = createNearMaterial(6, 0xbfc5ca, uniforms);
  const matDarkMetal = createNearMaterial(6, 0x30363b, uniforms);
  const matFenceGreen = createNearMaterial(6, 0x24462c, uniforms);
  const matNetGreen = createNearMaterial(0, 0x1e3c25, uniforms, { opacity: 0.24, doubleSide: true });
  const matGoalWhite = createNearMaterial(6, 0xe9ece8, uniforms);
  const matNetWhite = createNearMaterial(0, 0xe8eae4, uniforms, { opacity: 0.28, doubleSide: true });
  const matOrlikGreen = createNearMaterial(0, 0x285636, uniforms);
  const matLed = createNearMaterial(7, 0xfff6dc, uniforms);
  const matLampGlobe = createNearMaterial(7, 0xffe4ad, uniforms);
  const matHedge = createNearMaterial(0, 0x3d5f34, uniforms);
  const matSoil = createNearMaterial(0, 0x4b3b2c, uniforms);
  const matRimOrange = createNearMaterial(6, 0xd85722, uniforms);
  const matBackboard = createNearMaterial(
    0,
    0xffffff,
    uniforms,
    {
      map: createCanvasTex(256, 160, (c, w, h) => {
        c.fillStyle = '#f2f2ef';
        c.fillRect(0, 0, w, h);
        c.strokeStyle = '#384046';
        c.lineWidth = 8;
        c.strokeRect(4, 4, w - 8, h - 8);
        c.strokeStyle = '#c93c28';
        c.lineWidth = 7;
        c.strokeRect(w * 0.5 - 38, h * 0.52 - 12, 76, 56);
      }),
    }
  );

  /* ======================================================================== */
  /* 1. SZKOŁA PODSTAWOWA / ZESPÓŁ SZKÓŁ IM. BŁ. RODZINY ULMÓW (GŁÓWNA)        */
  /*    Centered around (-400, 68), open north plaza to DW 881 & south yard   */
  /* ======================================================================== */
  {
    const cx = -400.0;
    const cz = 68.0;
    const fp = sampleFootprint(terrain, cx, cz, 30, 18, 5);
    const padY = fp.avgY + 0.16;
    const skirtBottom = fp.minY - 3.5;

    // Grounded school courtyard paving (north & south of buildings)
    addGroundedSlab(group, 64, 38, padY - 0.06, skirtBottom, matPaving, matPlinth, -396, 67, 0.16);
    // Front walkway approaching DW 881
    addGroundedSlab(group, 8.5, 14, padY - 0.08, skirtBottom, matPavingWarm, matPlinth, -400, 42, 0.14);

    // Main 2-story academic wing (-400, 68), 26m x 12m
    const mainW = 26.0;
    const mainD = 12.0;
    const mainH = 7.4;
    const plinthTop = padY + 0.85;
    addGroundedSlab(group, mainW + 0.35, mainD + 0.35, plinthTop, skirtBottom, matPlinth, matPlinth, cx, cz, 0.25);
    addBox(group, mainW, mainH, mainD, matCream, cx, plinthTop + mainH * 0.5, cz);

    // Terracotta accent pilasters, mid-floor belt course & eave cornice
    addBox(group, mainW + 0.22, 0.28, mainD + 0.22, matTerracotta, cx, plinthTop + 3.65, cz);
    addBox(group, mainW + 0.3, 0.38, mainD + 0.3, matTerracotta, cx, plinthTop + mainH - 0.1, cz);
    const mainPilasters: BoxTransform[] = [];
    for (const px of [-12.85, -8.6, -4.3, 4.3, 8.6, 12.85]) {
      for (const sideZ of [-mainD * 0.5 - 0.08, mainD * 0.5 + 0.08]) {
        mainPilasters.push({ x: cx + px, y: plinthTop + mainH * 0.5, z: cz + sideZ, sx: 0.42, sy: mainH, sz: 0.22 });
      }
    }
    addInstancedBoxes(group, matTerracotta, mainPilasters);

    // Hipped terracotta roof + 3 chimneys + dormers
    const mainEaveY = plinthTop + mainH;
    addHippedRoof(group, mainW, mainD, 3.3, 0.72, matRoofTerra, cx, mainEaveY, cz);
    addChimney(group, 0.9, 2.2, 0.7, matBrick, matPlinth, cx - 7.5, mainEaveY + 1.5, cz - 2.0);
    addChimney(group, 0.9, 2.2, 0.7, matBrick, matPlinth, cx + 6.8, mainEaveY + 1.5, cz + 1.8);
    addDormer(group, 2.2, 1.55, 1.8, matCream, matRoofTerra, matGlass, matTrimWhite, cx - 6.4, mainEaveY + 0.65, cz - 3.6, Math.PI);
    addDormer(group, 2.2, 1.55, 1.8, matCream, matRoofTerra, matGlass, matTrimWhite, cx + 6.4, mainEaveY + 0.65, cz - 3.6, Math.PI);
    addDormer(group, 2.2, 1.55, 1.8, matCream, matRoofTerra, matGlass, matTrimWhite, cx, mainEaveY + 0.65, cz + 3.6, 0);

    // Rhythmic tall framed classroom windows (north & south facades, 2 stories)
    const winX = [-10.7, -6.45, 6.45, 10.7];
    const upperWinX = [-10.7, -6.45, -2.15, 2.15, 6.45, 10.7];
    for (const wx of winX) {
      addFramedWindow(group, 1.85, 2.1, 0.16, matGlass, matTrimWhite, cx + wx, plinthTop + 1.9, cz - mainD * 0.5 - 0.04, Math.PI);
      addFramedWindow(group, 1.85, 2.1, 0.16, matGlass, matTrimWhite, cx + wx, plinthTop + 1.9, cz + mainD * 0.5 + 0.04, 0);
    }
    for (const wx of upperWinX) {
      addFramedWindow(group, 1.85, 2.0, 0.16, matGlass, matTrimWhite, cx + wx, plinthTop + 5.35, cz - mainD * 0.5 - 0.04, Math.PI);
      addFramedWindow(group, 1.85, 2.0, 0.16, matGlass, matTrimWhite, cx + wx, plinthTop + 5.35, cz + mainD * 0.5 + 0.04, 0);
    }

    // Covered Front Entry Portico (North face facing DW 881 & spawn)
    const entryZ = cz - mainD * 0.5;
    addBox(group, 7.6, 0.85, 3.6, matPlinth, cx, padY + 0.425, entryZ - 1.8);
    // Wide granite entrance steps
    addBox(group, 5.4, 0.22, 0.48, matPavingWarm, cx, padY + 0.11, entryZ - 4.35);
    addBox(group, 5.4, 0.44, 0.48, matPavingWarm, cx, padY + 0.22, entryZ - 3.9);
    addBox(group, 5.4, 0.66, 0.48, matPavingWarm, cx, padY + 0.33, entryZ - 3.45);
    // Portico columns + canopy roof + recessed glass-and-wood entrance doors
    for (const colX of [-3.35, -1.65, 1.65, 3.35]) {
      addBox(group, 0.42, 3.65, 0.42, matTerracotta, cx + colX, plinthTop + 1.825, entryZ - 3.25);
    }
    addBox(group, 8.2, 0.55, 4.1, matTerracotta, cx, plinthTop + 3.85, entryZ - 1.9);
    addBox(group, 7.6, 0.16, 3.5, matCream, cx, plinthTop + 3.54, entryZ - 1.8);
    addBox(group, 2.9, 2.55, 0.18, matGlass, cx, plinthTop + 1.28, entryZ - 0.06);
    addBox(group, 0.16, 2.55, 0.24, matDoorWood, cx, plinthTop + 1.28, entryZ - 0.1);
    addBox(group, 3.2, 0.22, 0.28, matDoorWood, cx, plinthTop + 2.6, entryZ - 0.1);
    // Warm recessed soffit entry lamp
    addBox(group, 1.4, 0.08, 0.35, matLed, cx, plinthTop + 3.46, entryZ - 1.7);

    // Main architectural signboard
    const signBoard = createCanvasTex(768, 160, (c, w, h) => {
      c.fillStyle = '#22382c';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#d7c296';
      c.lineWidth = 6;
      c.strokeRect(10, 10, w - 20, h - 20);
      c.fillStyle = '#f4eee0';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = '700 42px "Plus Jakarta Sans", Arial, sans-serif';
      c.fillText('SZKOŁA PODSTAWOWA IM. BŁ. RODZINY ULMÓW', w * 0.5, 62, w - 48);
      c.fillStyle = '#dfd0ac';
      c.font = '600 26px "Plus Jakarta Sans", Arial, sans-serif';
      c.fillText('W MARKOWEJ  •  MARKOWA 1351', w * 0.5, 114, w - 48);
    });
    const signMesh = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 1.15, 0.16),
      createNearMaterial(0, 0xffffff, uniforms, { map: signBoard })
    );
    signMesh.position.set(cx, plinthTop + 4.7, entryZ - 3.92);
    signMesh.rotation.y = Math.PI;
    group.add(signMesh);

    // Two authentic commemorative plaques beside the north entrance (from Commons photo!)
    const plaqueData = [
      { x: cx + 2.65, line1: 'SZKOŁA PODSTAWOWA', line2: 'w MARKOWEJ', sub: 'im. Sług Bożych RODZINY ULMÓW' },
      { x: cx - 2.65, line1: 'GIMNAZJUM', line2: 'w MARKOWEJ', sub: 'im. Sług Bożych RODZINY ULMÓW' },
    ];
    for (const p of plaqueData) {
      const pTex = createCanvasTex(320, 220, (c, w, h) => {
        c.fillStyle = '#1b2b23';
        c.fillRect(0, 0, w, h);
        c.strokeStyle = '#9aa39c';
        c.lineWidth = 4;
        c.strokeRect(8, 8, w - 16, h - 16);
        c.fillStyle = '#e6e8e2';
        c.textAlign = 'center';
        c.font = '700 23px Georgia, serif';
        c.fillText(p.line1, w * 0.5, 86, w - 28);
        c.font = '600 21px Georgia, serif';
        c.fillText(p.line2, w * 0.5, 118, w - 28);
        c.font = 'italic 16px Georgia, serif';
        c.fillText(p.sub, w * 0.5, 152, w - 24);
        c.font = '400 13px Georgia, serif';
        c.fillText('MARKOWA, 24 marca 2006 r.', w * 0.5, 186);
      });
      const pm = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.78, 0.06),
        createNearMaterial(6, 0xffffff, uniforms, { map: pTex })
      );
      pm.position.set(p.x, plinthTop + 1.85, entryZ - 0.08);
      pm.rotation.y = Math.PI;
      group.add(pm);
    }

    // Rear courtyard portico (South face facing Orlik & spawn)
    const southZ = cz + mainD * 0.5;
    addBox(group, 5.4, 0.85, 2.2, matPlinth, cx, padY + 0.425, southZ + 1.1);
    addBox(group, 4.4, 0.25, 0.45, matPavingWarm, cx, padY + 0.125, southZ + 2.45);
    addBox(group, 4.4, 0.5, 0.45, matPavingWarm, cx, padY + 0.25, southZ + 2.0);
    addBox(group, 5.8, 0.34, 2.6, matTerracotta, cx, plinthTop + 3.1, southZ + 1.3);
    addBox(group, 0.28, 3.0, 0.28, matTerracotta, cx - 2.35, plinthTop + 1.5, southZ + 2.15);
    addBox(group, 0.28, 3.0, 0.28, matTerracotta, cx + 2.35, plinthTop + 1.5, southZ + 2.15);
    addBox(group, 2.2, 2.35, 0.16, matDoorWood, cx, plinthTop + 1.18, southZ + 0.05);

    // West Wing (Przedszkole / Biblioteka), 11m x 16m centered at (-418.5, 69)
    const wx0 = -418.5;
    const wz0 = 69.0;
    const wingW = 11.0;
    const wingD = 16.0;
    const wingH = 6.7;
    addGroundedSlab(group, wingW + 0.3, wingD + 0.3, plinthTop, skirtBottom, matPlinth, matPlinth, wx0, wz0, 0.25);
    addBox(group, wingW, wingH, wingD, matWarmBeige, wx0, plinthTop + wingH * 0.5, wz0);
    addBox(group, wingW + 0.22, 0.26, wingD + 0.22, matTerracotta, wx0, plinthTop + 3.35, wz0);
    addBox(group, wingW + 0.26, 0.32, wingD + 0.26, matTerracotta, wx0, plinthTop + wingH - 0.1, wz0);
    const wingEaveY = plinthTop + wingH;
    addGableWallZ(group, wingW, 2.9, wingD, matWarmBeige, wx0, wingEaveY, wz0);
    addGableRoof(group, wingW, wingD, 2.9, 0.6, 0.65, matRoofTerra, wx0, wingEaveY, wz0, 0.18);
    addDormer(group, 1.9, 1.35, 1.6, matWarmBeige, matRoofTerra, matGlass, matTrimWhite, wx0 - 3.0, wingEaveY + 0.5, wz0, -Math.PI * 0.5);
    addChimney(group, 0.8, 2.0, 0.7, matBrick, matPlinth, wx0 + 2.2, wingEaveY + 1.8, wz0 - 4.0);
    // West wing windows
    for (const lz of [-5.2, -1.7, 1.7, 5.2]) {
      addFramedWindow(group, 1.65, 1.85, 0.16, matGlass, matTrimWhite, wx0 - wingW * 0.5 - 0.04, plinthTop + 1.75, wz0 + lz, -Math.PI * 0.5);
      addFramedWindow(group, 1.65, 1.75, 0.16, matGlass, matTrimWhite, wx0 - wingW * 0.5 - 0.04, plinthTop + 4.95, wz0 + lz, -Math.PI * 0.5);
    }
    for (const lx of [-2.8, 2.8]) {
      addFramedWindow(group, 1.6, 1.85, 0.16, matGlass, matTrimWhite, wx0 + lx, plinthTop + 1.75, wz0 - wingD * 0.5 - 0.04, Math.PI);
      addFramedWindow(group, 1.6, 1.75, 0.16, matGlass, matTrimWhite, wx0 + lx, plinthTop + 4.95, wz0 - wingD * 0.5 - 0.04, Math.PI);
      addFramedWindow(group, 1.6, 1.85, 0.16, matGlass, matTrimWhite, wx0 + lx, plinthTop + 1.75, wz0 + wingD * 0.5 + 0.04, 0);
      addFramedWindow(group, 1.6, 1.75, 0.16, matGlass, matTrimWhite, wx0 + lx, plinthTop + 4.95, wz0 + wingD * 0.5 + 0.04, 0);
    }

    // East Glazed Connector Corridor (-384, 68.5)
    const connX = -384.0;
    const connZ = 68.5;
    addGroundedSlab(group, 6.2, 7.2, plinthTop, skirtBottom, matPlinth, matPlinth, connX, connZ, 0.2);
    addBox(group, 6.0, 4.4, 6.8, matGlass, connX, plinthTop + 2.2, connZ);
    addBox(group, 6.2, 0.45, 7.2, matTerracotta, connX, plinthTop + 4.55, connZ);

    // Attached Gymnasium (Hala Sportowa), 14.8m x 22.0m centered at (-373.5, 66)
    const gx0 = -373.5;
    const gz0 = 66.0;
    const gymW = 14.8;
    const gymD = 22.0;
    const gymH = 7.9;
    addGroundedSlab(group, gymW + 0.4, gymD + 0.4, plinthTop, skirtBottom, matPlinth, matPlinth, gx0, gz0, 0.25);
    addBox(group, gymW, gymH, gymD, matCream, gx0, plinthTop + gymH * 0.5, gz0);
    // Horizontal terracotta accent stripe
    addBox(group, gymW + 0.26, 0.55, gymD + 0.26, matTerracotta, gx0, plinthTop + 2.8, gz0);
    // Instanced structural pilasters along east & west sides of gym
    const gymPilasters: BoxTransform[] = [];
    for (let i = -2; i <= 2; i++) {
      const pz = gz0 + i * 4.6;
      gymPilasters.push({ x: gx0 + gymW * 0.5 + 0.14, y: plinthTop + gymH * 0.5, z: pz, sx: 0.34, sy: gymH, sz: 0.46 });
      gymPilasters.push({ x: gx0 - gymW * 0.5 - 0.14, y: plinthTop + gymH * 0.5, z: pz, sx: 0.34, sy: gymH, sz: 0.46 });
    }
    addInstancedBoxes(group, matTerracotta, gymPilasters);

    // Tall continuous clerestory window bands on east & west facades
    addBox(group, 0.2, 2.15, gymD - 2.6, matGlassGym, gx0 + gymW * 0.5 + 0.06, plinthTop + 6.05, gz0);
    addBox(group, 0.2, 2.15, gymD - 2.6, matGlassGym, gx0 - gymW * 0.5 - 0.06, plinthTop + 6.05, gz0);
    // Barrel-vault arched zinc roof
    const gymEaveY = plinthTop + gymH;
    addBarrelVaultRoof(group, gymW, gymD, 2.55, 0.72, 0.65, matRoofZinc, matCream, gx0, gymEaveY, gz0, 14);
    // North face gym sign & accent arch band
    const gymSignTex = createCanvasTex(512, 112, (c, w, h) => {
      c.fillStyle = '#9d4f34';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#f2e8d4';
      c.lineWidth = 5;
      c.strokeRect(8, 8, w - 16, h - 16);
      c.fillStyle = '#f7f1e5';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = '700 44px "Plus Jakarta Sans", Arial, sans-serif';
      c.fillText('HALA SPORTOWA', w * 0.5, h * 0.52, w - 40);
    });
    const gymSign = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 1.15, 0.14),
      createNearMaterial(0, 0xffffff, uniforms, { map: gymSignTex })
    );
    gymSign.position.set(gx0, plinthTop + 6.3, gz0 - gymD * 0.5 - 0.09);
    gymSign.rotation.y = Math.PI;
    group.add(gymSign);
    // South gym emergency exit doors + canopy
    addBox(group, 2.2, 2.3, 0.18, matDarkMetal, gx0, plinthTop + 1.15, gz0 + gymD * 0.5 + 0.06);
    addBox(group, 3.0, 0.18, 1.4, matRoofZinc, gx0, plinthTop + 2.55, gz0 + gymD * 0.5 + 0.7);

    // Schoolyard Props: Flagpole, bike rack shelter, benches, planters, lamps
    addFlagpole(group, 9.6, uniforms, cx, padY - 0.06, 54.0);
    addBicycleRackShelter(group, -416.5, padY - 0.06, 54.5, 0, matDarkMetal, matGlassCanopy, matSteel);
    addHedgePlanter(group, cx - 7.8, padY - 0.06, 58.2, 5.2, 1.8, matPlinth, matSoil, matHedge);
    addHedgePlanter(group, cx + 7.8, padY - 0.06, 58.2, 5.2, 1.8, matPlinth, matSoil, matHedge);
    addBench(group, cx - 8.2, padY - 0.06, 54.5, Math.PI, matWood, matDarkMetal);
    addBench(group, cx + 8.2, padY - 0.06, 54.5, Math.PI, matWood, matDarkMetal);
    addBench(group, -406.0, padY - 0.06, 79.5, 0, matWood, matDarkMetal);
    addBench(group, -394.0, padY - 0.06, 79.5, 0, matWood, matDarkMetal);

    const schoolLamps: [number, number][] = [
      [-406.2, 51.2], [-393.8, 51.2], [-422.5, 52.0],
      [-378.0, 50.5], [-408.0, 81.5], [-392.0, 81.5],
    ];
    for (const [lx, lz] of schoolLamps) {
      addCourtyardLamp(group, lx, padY - 0.06, lz, matDarkMetal, matLampGlobe);
    }

    // Collision rects for solid school buildings
    collision.addRect(cx, cz, mainW * 0.5 + 0.3, mainD * 0.5 + 0.3);
    collision.addRect(wx0, wz0, wingW * 0.5 + 0.3, wingD * 0.5 + 0.3);
    collision.addRect(connX, connZ, 3.2, 3.6);
    collision.addRect(gx0, gz0, gymW * 0.5 + 0.3, gymD * 0.5 + 0.3);

    exclusions.push({ cx: -396.0, cz: 66.0, radius: 33.0 });
  }

  /* ======================================================================== */
  /* 2. ORLIK 2012 SPORTS COMPLEX (just south of Main School)                 */
  /*    Football pitch (-422, 114) + Tartan court (-391, 114) + Pavilion      */
  /* ======================================================================== */
  {
    const oFp = sampleFootprint(terrain, -395.5, 112, 32, 18, 5);
    const courtY = oFp.avgY + 0.15;
    const oSkirt = oFp.minY - 3.5;

    // Walkway apron linking main schoolyard south to Orlik
    addGroundedSlab(group, 10.0, 14.0, courtY - 0.08, oSkirt, matPaving, matPlinth, -388.5, 95.0, 0.14);

    // 2a. Synthetic turf football pitch: 34m x 20m enclosure centered at (-408.5, 114) (east of Markówka stream)
    const fx = -408.5;
    const fz = 114.0;
    const fW = 34.0;
    const fD = 20.0;
    const turfTex = createCanvasTex(1024, 608, (c, w, h) => {
      c.fillStyle = '#3b623f';
      c.fillRect(0, 0, w, h);
      // Authentic alternating mowed turf bands
      const stripes = 12;
      for (let i = 0; i < stripes; i++) {
        if (i % 2 === 0) {
          c.fillStyle = 'rgba(255,255,255,0.048)';
          c.fillRect((i * w) / stripes, 0, w / stripes, h);
        }
      }
      const m = 42;
      const pw = w - m * 2;
      const ph = h - m * 2;
      c.strokeStyle = 'rgba(240, 244, 236, 0.92)';
      c.lineWidth = 6;
      c.strokeRect(m, m, pw, ph);
      // Halfway line & center circle
      c.beginPath();
      c.moveTo(w * 0.5, m);
      c.lineTo(w * 0.5, h - m);
      c.stroke();
      c.beginPath();
      c.arc(w * 0.5, h * 0.5, 76, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = '#f0f4ec';
      c.beginPath();
      c.arc(w * 0.5, h * 0.5, 8, 0, Math.PI * 2);
      c.fill();
      // Penalty boxes & goal areas
      c.strokeRect(m, h * 0.5 - 125, 132, 250);
      c.strokeRect(w - m - 132, h * 0.5 - 125, 132, 250);
      c.strokeRect(m, h * 0.5 - 64, 54, 128);
      c.strokeRect(w - m - 54, h * 0.5 - 64, 54, 128);
      // Penalty spots
      c.beginPath();
      c.arc(m + 96, h * 0.5, 6, 0, Math.PI * 2);
      c.arc(w - m - 96, h * 0.5, 6, 0, Math.PI * 2);
      c.fill();
      // Corner arcs
      for (const [ax, ay, a0, a1] of [
        [m, m, 0, Math.PI * 0.5],
        [w - m, m, Math.PI * 0.5, Math.PI],
        [w - m, h - m, Math.PI, Math.PI * 1.5],
        [m, h - m, Math.PI * 1.5, Math.PI * 2],
      ]) {
        c.beginPath();
        c.arc(ax, ay, 22, a0, a1);
        c.stroke();
      }
    });
    const matTurf = createNearMaterial(0, 0xffffff, uniforms, { map: turfTex });
    addGroundedSlab(group, fW, fD, courtY, oSkirt, matTurf, matPlinth, fx, fz, 0.16);

    // Football goals at west & east ends
    addFootballGoal(group, fx - fW * 0.5 + 1.5, courtY, fz, Math.PI * 0.5, matGoalWhite, matNetWhite);
    addFootballGoal(group, fx + fW * 0.5 - 1.5, courtY, fz, -Math.PI * 0.5, matGoalWhite, matNetWhite);

    // High dark-green ball-stop fence (4.2m behind goals, 3.2m sidelines, gate on north)
    addOrlikFence(group, fx, fz, fW, fD, courtY, oSkirt, 3.2, 4.2, matFenceGreen, matFenceGreen, matNetGreen, 'north', 2.8);

    // 4 tall floodlight masts around football pitch
    addFloodlightMast(group, fx - fW * 0.5 - 0.8, courtY - 0.05, oSkirt, fz - fD * 0.5 - 0.8, Math.PI * 0.25, 10.8, matSteel, matDarkMetal, matLed);
    addFloodlightMast(group, fx + fW * 0.5 + 0.8, courtY - 0.05, oSkirt, fz - fD * 0.5 - 0.8, -Math.PI * 0.25, 10.8, matSteel, matDarkMetal, matLed);
    addFloodlightMast(group, fx - fW * 0.5 - 0.8, courtY - 0.05, oSkirt, fz + fD * 0.5 + 0.8, Math.PI * 0.75, 10.8, matSteel, matDarkMetal, matLed);
    addFloodlightMast(group, fx + fW * 0.5 + 0.8, courtY - 0.05, oSkirt, fz + fD * 0.5 + 0.8, -Math.PI * 0.75, 10.8, matSteel, matDarkMetal, matLed);

    // Players' dugout/bench shelter along north sideline
    const dx = fx - 6.0;
    const dz = fz - fD * 0.5 - 1.7;
    addGroundedSlab(group, 5.8, 2.0, courtY - 0.06, oSkirt, matPaving, matPlinth, dx, dz, 0.14);
    addBox(group, 5.2, 0.1, 0.45, matWood, dx, courtY + 0.42, dz - 0.2);
    addBox(group, 0.09, 2.05, 0.09, matDarkMetal, dx - 2.6, courtY + 1.0, dz - 0.75);
    addBox(group, 0.09, 2.05, 0.09, matDarkMetal, dx + 2.6, courtY + 1.0, dz - 0.75);
    addBox(group, 5.4, 2.0, 0.06, matGlassCanopy, dx, courtY + 1.0, dz - 0.78);
    addBox(group, 5.5, 0.07, 1.85, matGlassCanopy, dx, courtY + 2.08, dz - 0.05, 0.16, 0, 0);

    // 2b. Adjacent Tartan Basketball / Volleyball Court: 19m x 13m centered at (-377.5, 114)
    const bx = -377.5;
    const bz = 114.0;
    const bW = 19.0;
    const bD = 13.0;
    const tartanTex = createCanvasTex(768, 520, (c, w, h) => {
      // Muted green runoff border + brick-red polyurethane basketball court
      c.fillStyle = '#3f5f42';
      c.fillRect(0, 0, w, h);
      const m = 42;
      c.fillStyle = '#9f4f3b';
      c.fillRect(m, m, w - m * 2, h - m * 2);
      // White basketball lines
      c.strokeStyle = 'rgba(244, 244, 238, 0.94)';
      c.lineWidth = 6;
      c.strokeRect(m, m, w - m * 2, h - m * 2);
      c.beginPath();
      c.moveTo(w * 0.5, m);
      c.lineTo(w * 0.5, h - m);
      c.stroke();
      c.beginPath();
      c.arc(w * 0.5, h * 0.5, 58, 0, Math.PI * 2);
      c.stroke();
      // Paint keys & free-throw semicircles
      c.fillStyle = 'rgba(255,255,255,0.08)';
      c.fillRect(m, h * 0.5 - 64, 128, 128);
      c.fillRect(w - m - 128, h * 0.5 - 64, 128, 128);
      c.strokeRect(m, h * 0.5 - 64, 128, 128);
      c.strokeRect(w - m - 128, h * 0.5 - 64, 128, 128);
      c.beginPath();
      c.arc(m + 128, h * 0.5, 54, -Math.PI * 0.5, Math.PI * 0.5);
      c.stroke();
      c.beginPath();
      c.arc(w - m - 128, h * 0.5, 54, Math.PI * 0.5, Math.PI * 1.5);
      c.stroke();
      // 3-point arcs
      c.beginPath();
      c.arc(m + 24, h * 0.5, 168, -Math.PI * 0.42, Math.PI * 0.42);
      c.stroke();
      c.beginPath();
      c.arc(w - m - 24, h * 0.5, 168, Math.PI * 0.58, Math.PI * 1.42);
      c.stroke();
      // Subtle yellow inner volleyball lines
      c.strokeStyle = 'rgba(232, 206, 98, 0.78)';
      c.lineWidth = 4;
      c.strokeRect(m + 86, m + 56, w - (m + 86) * 2, h - (m + 56) * 2);
    });
    const matTartan = createNearMaterial(0, 0xffffff, uniforms, { map: tartanTex });
    addGroundedSlab(group, bW, bD, courtY, oSkirt, matTartan, matPlinth, bx, bz, 0.16);

    // 2 basketball hoops at west & east baselines
    addBasketballHoop(group, bx - bW * 0.5 + 1.0, courtY, bz, Math.PI * 0.5, matDarkMetal, matBackboard, matRimOrange, matNetWhite);
    addBasketballHoop(group, bx + bW * 0.5 - 1.0, courtY, bz, -Math.PI * 0.5, matDarkMetal, matBackboard, matRimOrange, matNetWhite);

    // Surrounding mesh fence + 2 extra floodlight masts on eastern corners
    addOrlikFence(group, bx, bz, bW, bD, courtY, oSkirt, 3.2, 3.6, matFenceGreen, matFenceGreen, matNetGreen, 'north', 2.4);
    addFloodlightMast(group, bx + bW * 0.5 + 0.8, courtY - 0.05, oSkirt, bz - bD * 0.5 - 0.8, -Math.PI * 0.25, 10.2, matSteel, matDarkMetal, matLed);
    addFloodlightMast(group, bx + bW * 0.5 + 0.8, courtY - 0.05, oSkirt, bz + bD * 0.5 + 0.8, -Math.PI * 0.75, 10.2, matSteel, matDarkMetal, matLed);

    // 2c. Orlik Changing & Equipment Pavilion (Zaplecze Szatniowe) at (-379.5, 98.5)
    const px = -379.5;
    const pz = 98.5;
    const pW = 10.2;
    const pD = 4.6;
    const pH = 3.2;
    addGroundedSlab(group, pW + 1.6, pD + 2.2, courtY + 0.08, oSkirt, matPaving, matPlinth, px, pz + 0.3, 0.18);
    addBox(group, pW, pH, pD, matCream, px, courtY + 0.08 + pH * 0.5, pz);
    addBox(group, pW + 0.55, 0.44, pD + 0.9, matOrlikGreen, px, courtY + 0.08 + pH + 0.18, pz + 0.2);
    // Doors & frosted windows facing the courts (+Z)
    addBox(group, 1.1, 2.15, 0.12, matOrlikGreen, px - 2.3, courtY + 1.15, pz + pD * 0.5 + 0.04);
    addBox(group, 1.1, 2.15, 0.12, matOrlikGreen, px + 2.3, courtY + 1.15, pz + pD * 0.5 + 0.04);
    addFramedWindow(group, 1.4, 1.0, 0.12, matGlass, matTrimWhite, px, courtY + 2.0, pz + pD * 0.5 + 0.05, 0);
    const orlikSign = createCanvasTex(512, 112, (c, w, h) => {
      c.fillStyle = '#244e32';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#f2f4ec';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = '700 44px "Plus Jakarta Sans", Arial, sans-serif';
      c.fillText('ORLIK 2012  •  MARKOWA', w * 0.5, h * 0.52, w - 36);
    });
    const orlikSignMesh = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 0.92, 0.14),
      createNearMaterial(0, 0xffffff, uniforms, { map: orlikSign })
    );
    orlikSignMesh.position.set(px, courtY + 3.45, pz + pD * 0.5 + 0.7);
    group.add(orlikSignMesh);
    addBench(group, px, courtY + 0.08, pz + pD * 0.5 + 0.85, 0, matWood, matDarkMetal);
    collision.addRect(px, pz, pW * 0.5 + 0.3, pD * 0.5 + 0.3);

    exclusions.push({ cx: -396.5, cz: 113.0, radius: 31.0 });
  }

  /* ======================================================================== */
  /* 3. SZKOŁA FILIALNA NR 1 (1398.9, -267.2) — Markowa 1685, Krzyżówka       */
  /* ======================================================================== */
  {
    const fx = 1398.9;
    const fz = -267.2;
    const fp = sampleFootprint(terrain, fx, fz, 13, 13, 4);
    const padY = fp.avgY + 0.14;
    const skirtBottom = fp.minY - 3.5;

    // Paved schoolyard
    addGroundedSlab(group, 22.0, 22.0, padY - 0.04, skirtBottom, matPaving, matPlinth, fx, fz + 2.5, 0.16);

    // Two-story village brick-and-cream schoolhouse (14.5m x 9.6m, facing +Z)
    const sW = 14.5;
    const sD = 9.6;
    const plinthTop = padY + 0.58;
    addGroundedSlab(group, sW + 0.3, sD + 0.3, plinthTop, skirtBottom, matPlinth, matPlinth, fx, fz - 1.5, 0.22);
    // Brick ground floor & cream upper story
    addBox(group, sW, 3.25, sD, matBrick, fx, plinthTop + 1.625, fz - 1.5);
    addBox(group, sW + 0.18, 0.24, sD + 0.18, matTrimWhite, fx, plinthTop + 3.25, fz - 1.5);
    addBox(group, sW, 3.15, sD, matCream, fx, plinthTop + 4.825, fz - 1.5);
    // Corner brick quoins on upper story
    const quoins: BoxTransform[] = [];
    for (const qx of [-sW * 0.5 - 0.03, sW * 0.5 + 0.03]) {
      for (const qz of [-sD * 0.5 - 0.03, sD * 0.5 + 0.03]) {
        quoins.push({ x: fx + qx, y: plinthTop + 4.825, z: fz - 1.5 + qz, sx: 0.44, sy: 3.1, sz: 0.44 });
      }
    }
    addInstancedBoxes(group, matBrick, quoins);

    // Hipped terracotta roof + chimneys
    const eaveY = plinthTop + 6.4;
    addHippedRoof(group, sW, sD, 3.2, 0.65, matRoofTerra, fx, eaveY, fz - 1.5);
    addChimney(group, 0.85, 2.0, 0.72, matBrick, matPlinth, fx - 4.0, eaveY + 1.4, fz - 2.6);
    addChimney(group, 0.85, 2.0, 0.72, matBrick, matPlinth, fx + 4.2, eaveY + 1.4, fz - 0.4);

    // Front gable porch facing +Z
    const porchZ = fz - 1.5 + sD * 0.5 + 1.1;
    addBox(group, 4.4, 0.58, 2.4, matPlinth, fx, padY + 0.29, porchZ);
    addBox(group, 3.6, 0.24, 0.45, matPavingWarm, fx, padY + 0.12, porchZ + 1.42);
    addBox(group, 4.2, 3.3, 2.2, matCream, fx, plinthTop + 1.65, porchZ - 0.1);
    addGableWallZ(group, 4.2, 1.45, 2.2, matCream, fx, plinthTop + 3.3, porchZ - 0.1);
    addGableRoof(group, 4.2, 2.2, 1.45, 0.35, 0.4, matRoofTerra, fx, plinthTop + 3.3, porchZ - 0.1, 0.14);
    addBox(group, 1.7, 2.25, 0.16, matDoorWood, fx, plinthTop + 1.12, porchZ + 1.02);
    const f1Sign = createCanvasTex(512, 112, (c, w, h) => {
      c.fillStyle = '#25392c';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#e0d3b5';
      c.lineWidth = 4;
      c.strokeRect(8, 8, w - 16, h - 16);
      c.fillStyle = '#f5f0e3';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = '700 32px "Plus Jakarta Sans", Arial, sans-serif';
      c.fillText('SZKOŁA FILIALNA NR 1', w * 0.5, 44, w - 32);
      c.font = '600 22px "Plus Jakarta Sans", Arial, sans-serif';
      c.fillText('MARKOWA 1685', w * 0.5, 82, w - 32);
    });
    const f1SignMesh = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.72, 0.12),
      createNearMaterial(0, 0xffffff, uniforms, { map: f1Sign })
    );
    f1SignMesh.position.set(fx, plinthTop + 2.8, porchZ + 1.08);
    group.add(f1SignMesh);

    // Windows on all 4 facades
    for (const wx of [-4.6, 4.6]) {
      addFramedWindow(group, 1.5, 1.75, 0.14, matGlass, matTrimWhite, fx + wx, plinthTop + 1.65, fz - 1.5 + sD * 0.5 + 0.04, 0);
      addFramedWindow(group, 1.5, 1.7, 0.14, matGlass, matTrimWhite, fx + wx, plinthTop + 4.85, fz - 1.5 + sD * 0.5 + 0.04, 0);
    }
    for (const wx of [-4.6, 0, 4.6]) {
      addFramedWindow(group, 1.5, 1.75, 0.14, matGlass, matTrimWhite, fx + wx, plinthTop + 1.65, fz - 1.5 - sD * 0.5 - 0.04, Math.PI);
      addFramedWindow(group, 1.5, 1.7, 0.14, matGlass, matTrimWhite, fx + wx, plinthTop + 4.85, fz - 1.5 - sD * 0.5 - 0.04, Math.PI);
    }
    for (const wz of [-2.2, 2.2]) {
      addFramedWindow(group, 1.4, 1.75, 0.14, matGlass, matTrimWhite, fx - sW * 0.5 - 0.04, plinthTop + 1.65, fz - 1.5 + wz, -Math.PI * 0.5);
      addFramedWindow(group, 1.4, 1.7, 0.14, matGlass, matTrimWhite, fx - sW * 0.5 - 0.04, plinthTop + 4.85, fz - 1.5 + wz, -Math.PI * 0.5);
      addFramedWindow(group, 1.4, 1.75, 0.14, matGlass, matTrimWhite, fx + sW * 0.5 + 0.04, plinthTop + 1.65, fz - 1.5 + wz, Math.PI * 0.5);
      addFramedWindow(group, 1.4, 1.7, 0.14, matGlass, matTrimWhite, fx + sW * 0.5 + 0.04, plinthTop + 4.85, fz - 1.5 + wz, Math.PI * 0.5);
    }

    // Mini play-court (11.5m x 7.2m) in south courtyard with 1 basketball hoop
    const mcTex = createCanvasTex(512, 320, (c, w, h) => {
      c.fillStyle = '#9a4f3c';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(242, 242, 236, 0.9)';
      c.lineWidth = 6;
      c.strokeRect(20, 20, w - 40, h - 40);
      c.beginPath();
      c.arc(w - 20, h * 0.5, 118, Math.PI * 0.5, Math.PI * 1.5);
      c.stroke();
      c.strokeRect(w - 138, h * 0.5 - 56, 118, 112);
    });
    const mcY = padY + 0.09;
    addGroundedSlab(
      group,
      11.5,
      7.2,
      mcY,
      skirtBottom,
      createNearMaterial(0, 0xffffff, uniforms, { map: mcTex }),
      matPlinth,
      fx + 2.2,
      fz + 9.2,
      0.14
    );
    addBasketballHoop(group, fx + 7.2, mcY, fz + 9.2, -Math.PI * 0.5, matDarkMetal, matBackboard, matRimOrange, matNetWhite);

    addFlagpole(group, 8.2, uniforms, fx - 7.8, padY - 0.04, fz + 6.8);
    addBench(group, fx - 6.5, padY - 0.04, fz + 10.2, Math.PI * 0.5, matWood, matDarkMetal);
    addCourtyardLamp(group, fx - 5.2, padY - 0.04, fz + 4.8, matDarkMetal, matLampGlobe);

    collision.addRect(fx, fz - 1.5, sW * 0.5 + 0.3, sD * 0.5 + 0.3);
    exclusions.push({ cx: 1398.9, cz: -267.2, radius: 18.0 });
  }

  /* ======================================================================== */
  /* 4. SZKOŁA FILIALNA NR 2 (-1921, 43.5) — Markowa 1127, Nizina             */
  /*    Shifted 3.5m west of landmark pin so it clears neighbor barn corner!  */
  /* ======================================================================== */
  {
    const bx = -1921.0;
    const bz = 43.5;
    const fp = sampleFootprint(terrain, bx, bz, 12, 11, 4);
    const padY = fp.avgY + 0.16;
    const skirtBottom = fp.minY - 3.5;

    // Grounded paved courtyard (extra-deep retaining skirt handles 1.74m terrain slope)
    addGroundedSlab(group, 19.5, 17.5, padY - 0.04, skirtBottom, matPaving, matPlinth, bx, bz - 0.5, 0.16);

    // Western village schoolhouse (13.5m x 9.0m, facing -Z toward spawn)
    const sW = 13.5;
    const sD = 9.0;
    const wallH = 5.1;
    const plinthTop = padY + 0.72;
    addGroundedSlab(group, sW + 0.35, sD + 0.35, plinthTop, skirtBottom, matPlinth, matPlinth, bx, bz + 1.0, 0.24);
    addBox(group, sW, wallH, sD, matCream, bx, plinthTop + wallH * 0.5, bz + 1.0);
    // Subtle burgundy base trim & eave fascia
    addBox(group, sW + 0.2, 0.22, sD + 0.2, matRoofBurgundy, bx, plinthTop + 0.16, bz + 1.0);
    addBox(group, sW + 0.26, 0.26, sD + 0.26, matRoofBurgundy, bx, plinthTop + wallH - 0.12, bz + 1.0);

    // Pitched burgundy roof (ridge along X) + gable end walls
    const eaveY = plinthTop + wallH;
    addGableWallX(group, sD, 3.1, sW, matCream, bx, eaveY, bz + 1.0);
    const roofObj = addGableRoof(group, sD, sW, 3.1, 0.62, 0.62, matRoofBurgundy, bx, eaveY, bz + 1.0, 0.16);
    roofObj.rotation.y = Math.PI * 0.5;

    // Roof dormers (lukarny) on BOTH north (-Z) and south (+Z) roof slopes
    addDormer(group, 1.9, 1.4, 1.65, matCream, matRoofBurgundy, matGlass, matTrimWhite, bx - 3.6, eaveY + 0.55, bz - 1.5, Math.PI);
    addDormer(group, 1.9, 1.4, 1.65, matCream, matRoofBurgundy, matGlass, matTrimWhite, bx + 3.6, eaveY + 0.55, bz - 1.5, Math.PI);
    addDormer(group, 1.9, 1.4, 1.65, matCream, matRoofBurgundy, matGlass, matTrimWhite, bx - 3.6, eaveY + 0.55, bz + 3.5, 0);
    addDormer(group, 1.9, 1.4, 1.65, matCream, matRoofBurgundy, matGlass, matTrimWhite, bx + 3.6, eaveY + 0.55, bz + 3.5, 0);

    // Two brick chimneys
    addChimney(group, 0.8, 2.2, 0.68, matBrick, matPlinth, bx - 4.2, eaveY + 1.5, bz + 1.0);
    addChimney(group, 0.8, 2.2, 0.68, matBrick, matPlinth, bx + 4.2, eaveY + 1.5, bz + 1.0);

    // Projecting front gable entry porch facing -Z (toward spawn (-1917.5, 23.2))
    const pZ = bz + 1.0 - sD * 0.5 - 1.0;
    addBox(group, 4.2, 0.72, 2.2, matPlinth, bx, padY + 0.36, pZ);
    addBox(group, 3.6, 0.24, 0.45, matPavingWarm, bx, padY + 0.12, pZ - 1.75);
    addBox(group, 3.6, 0.48, 0.45, matPavingWarm, bx, padY + 0.24, pZ - 1.3);
    addBox(group, 3.8, 3.0, 2.0, matCream, bx, plinthTop + 1.5, pZ + 0.05);
    addGableWallZ(group, 3.8, 1.35, 2.0, matCream, bx, plinthTop + 3.0, pZ + 0.05);
    addGableRoof(group, 3.8, 2.0, 1.35, 0.32, 0.38, matRoofBurgundy, bx, plinthTop + 3.0, pZ + 0.05, 0.14);
    addBox(group, 1.65, 2.2, 0.16, matDoorWood, bx, plinthTop + 1.1, pZ - 0.96);

    const f2Sign = createCanvasTex(512, 112, (c, w, h) => {
      c.fillStyle = '#5f252b';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#efe6d6';
      c.lineWidth = 4;
      c.strokeRect(8, 8, w - 16, h - 16);
      c.fillStyle = '#f8f2e8';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = '700 32px "Plus Jakarta Sans", Arial, sans-serif';
      c.fillText('SZKOŁA FILIALNA NR 2', w * 0.5, 44, w - 32);
      c.font = '600 22px "Plus Jakarta Sans", Arial, sans-serif';
      c.fillText('MARKOWA 1127', w * 0.5, 82, w - 32);
    });
    const f2SignMesh = new THREE.Mesh(
      new THREE.BoxGeometry(3.3, 0.7, 0.12),
      createNearMaterial(0, 0xffffff, uniforms, { map: f2Sign })
    );
    f2SignMesh.position.set(bx, plinthTop + 2.62, pZ - 1.02);
    f2SignMesh.rotation.y = Math.PI;
    group.add(f2SignMesh);

    // Classroom windows all around
    for (const wx of [-4.2, 4.2]) {
      addFramedWindow(group, 1.6, 2.0, 0.14, matGlass, matTrimWhite, bx + wx, plinthTop + 2.55, bz + 1.0 - sD * 0.5 - 0.04, Math.PI);
    }
    for (const wx of [-4.2, 0, 4.2]) {
      addFramedWindow(group, 1.6, 2.0, 0.14, matGlass, matTrimWhite, bx + wx, plinthTop + 2.55, bz + 1.0 + sD * 0.5 + 0.04, 0);
    }
    for (const wz of [-2.0, 2.0]) {
      addFramedWindow(group, 1.4, 1.9, 0.14, matGlass, matTrimWhite, bx - sW * 0.5 - 0.04, plinthTop + 2.55, bz + 1.0 + wz, -Math.PI * 0.5);
      addFramedWindow(group, 1.4, 1.9, 0.14, matGlass, matTrimWhite, bx + sW * 0.5 + 0.04, plinthTop + 2.55, bz + 1.0 + wz, Math.PI * 0.5);
    }

    // Courtyard details: flagpole, benches, hedge planters, lamp
    addFlagpole(group, 8.0, uniforms, bx + 6.8, padY - 0.04, bz - 6.8);
    addHedgePlanter(group, bx - 5.4, padY - 0.04, bz - 6.8, 3.8, 1.3, matPlinth, matSoil, matHedge);
    addBench(group, bx + 4.4, padY - 0.04, bz - 7.0, Math.PI, matWood, matDarkMetal);
    addCourtyardLamp(group, bx - 4.2, padY - 0.04, bz - 4.6, matDarkMetal, matLampGlobe);
    addCourtyardLamp(group, bx + 4.2, padY - 0.04, bz - 4.6, matDarkMetal, matLampGlobe);

    collision.addRect(bx, bz + 1.0, sW * 0.5 + 0.3, sD * 0.5 + 0.3);
    exclusions.push({ cx: -1921.0, cz: 43.5, radius: 18.0 });
  }

  return { group, exclusions };
}
