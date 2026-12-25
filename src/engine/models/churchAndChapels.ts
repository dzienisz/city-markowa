import * as THREE from 'three';
import { createNearMaterial } from '../shaders';
import {
  addArchedWindow,
  addBox,
  addFenceSegment,
  addFramedWindow,
  addGableRoof,
  addGableWallZ,
  addHippedRoof,
  addShedRoofZ,
  addSignBoard,
  addStoneWall,
  createCanvasTex,
  makeTriGeom,
  ModelBuildResult,
  ModelContext,
  ModelExclusion,
  pushQuadVerts,
  sampleFootprint,
} from './shared';

/* -------------------------------------------------------------------------- */
/* Helpers local to Sacred & Heritage Architect                               */
/* -------------------------------------------------------------------------- */

function addInstancedBoxes(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  matrices: THREE.Matrix4[]
): THREE.InstancedMesh | null {
  if (matrices.length === 0) return null;
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(w, h, d), mat, matrices.length);
  for (let i = 0; i < matrices.length; i++) {
    mesh.setMatrixAt(i, matrices[i]);
  }
  mesh.instanceMatrix.needsUpdate = true;
  parent.add(mesh);
  return mesh;
}

/** Add a raised stone/plaster pointed-arch Gothic hood molding (gablet frame) facing +Z. */
function addGothicPointedHood(
  parent: THREE.Object3D,
  width: number,
  height: number,
  depth: number,
  thickness: number,
  mat: THREE.Material,
  x: number,
  baseY: number,
  z: number,
  rotY = 0
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, baseY, z);
  g.rotation.y = rotY;
  const hw = width * 0.5;
  const slopeLen = Math.hypot(hw + thickness * 0.5, height);
  const slopeAng = Math.atan2(height, hw);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, thickness, depth), mat);
    leg.position.set(s * hw * 0.5, height * 0.5, 0);
    leg.rotation.z = -s * slopeAng;
    g.add(leg);
  }
  parent.add(g);
  return g;
}

/** Adds an ornate neo-Gothic pinnacle turret (brick pedestal + cream colonnettes + spirelet + gold finial). */
function addNeoGothicPinnacle(
  parent: THREE.Object3D,
  baseW: number,
  baseH: number,
  spireH: number,
  matBrick: THREE.Material,
  matTrim: THREE.Material,
  matGold: THREE.Material,
  x: number,
  baseY: number,
  z: number
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, baseY, z);
  addBox(g, baseW, baseH, baseW, matBrick, 0, baseH * 0.5, 0);
  addBox(g, baseW + 0.18, 0.22, baseW + 0.18, matTrim, 0, baseH + 0.08, 0);
  // Subtle recessed cream corner shaft tier
  addBox(g, baseW * 0.78, baseH * 0.42, baseW * 0.78, matTrim, 0, baseH + 0.18 + baseH * 0.21, 0);
  const spireBaseY = baseH + 0.18 + baseH * 0.42;
  const spire = new THREE.Mesh(new THREE.ConeGeometry(baseW * 0.58, spireH, 4), matTrim);
  spire.rotation.y = Math.PI * 0.25;
  spire.position.set(0, spireBaseY + spireH * 0.5, 0);
  g.add(spire);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(baseW * 0.14, 8, 6), matGold);
  orb.position.set(0, spireBaseY + spireH + baseW * 0.12, 0);
  g.add(orb);
  addBox(g, baseW * 0.06, baseW * 0.55, baseW * 0.06, matGold, 0, spireBaseY + spireH + baseW * 0.36, 0);
  parent.add(g);
  return g;
}

/** Add a rose window with cream stone surround, 8 radial tracery spokes, and warm amber glass center. */
function addRoseWindow(
  parent: THREE.Object3D,
  radius: number,
  matTrim: THREE.Material,
  matGlassOuter: THREE.Material,
  matGlassInner: THREE.Material,
  x: number,
  y: number,
  z: number,
  rotY = 0
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  // Stone surround ring (recessed drum + torus-like rim)
  const surround = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.24, radius * 1.24, 0.26, 20), matTrim);
  surround.rotation.x = Math.PI * 0.5;
  surround.position.z = 0.0;
  g.add(surround);
  const outerGlass = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.30, 20), matGlassOuter);
  outerGlass.rotation.x = Math.PI * 0.5;
  outerGlass.position.z = 0.02;
  g.add(outerGlass);
  const innerGlass = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.42, radius * 0.42, 0.33, 16), matGlassInner);
  innerGlass.rotation.x = Math.PI * 0.5;
  innerGlass.position.z = 0.03;
  g.add(innerGlass);
  // Radial stone mullions (4 diameters = 8 spokes)
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.10, radius * 2.04, 0.34), matTrim);
    spoke.rotation.z = (i * Math.PI) / 4;
    spoke.position.z = 0.04;
    g.add(spoke);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.20, radius * 0.20, 0.36, 12), matTrim);
  hub.rotation.x = Math.PI * 0.5;
  hub.position.z = 0.04;
  g.add(hub);
  parent.add(g);
  return g;
}

/** Period wrought-iron churchyard lamp post with glowing lantern head. */
function addHeritageLampPost(
  parent: THREE.Object3D,
  matIron: THREE.Material,
  matLamp: THREE.Material,
  x: number,
  baseY: number,
  z: number,
  height = 3.2
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, baseY, z);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.55, 6), matIron);
  foot.position.y = 0.275;
  g.add(foot);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.08, height - 0.5, 6), matIron);
  pole.position.y = 0.5 + (height - 0.5) * 0.5;
  g.add(pole);
  // Decorative bracket collar
  addBox(g, 0.24, 0.06, 0.24, matIron, 0, height - 0.08, 0);
  // Lantern glass core + pyramid iron hood
  addBox(g, 0.26, 0.36, 0.26, matLamp, 0, height + 0.14, 0);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.20, 4), matIron);
  cap.rotation.y = Math.PI * 0.25;
  cap.position.y = height + 0.41;
  g.add(cap);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), matIron);
  tip.position.y = height + 0.53;
  g.add(tip);
  parent.add(g);
  return g;
}

/** Flared bell-cast pyramidal chapel roof (two-slope skirt matching Markowa kapliczka HB1). */
function addBellCastPyramidRoof(
  parent: THREE.Object3D,
  baseHalf: number,
  midHalf: number,
  midH: number,
  topH: number,
  mat: THREE.Material,
  baseY: number
): THREE.Mesh {
  const v: number[] = [];
  const b0: [number, number, number] = [-baseHalf, 0, baseHalf];
  const b1: [number, number, number] = [baseHalf, 0, baseHalf];
  const b2: [number, number, number] = [baseHalf, 0, -baseHalf];
  const b3: [number, number, number] = [-baseHalf, 0, -baseHalf];
  const m0: [number, number, number] = [-midHalf, midH, midHalf];
  const m1: [number, number, number] = [midHalf, midH, midHalf];
  const m2: [number, number, number] = [midHalf, midH, -midHalf];
  const m3: [number, number, number] = [-midHalf, midH, -midHalf];
  const apex: [number, number, number] = [0, topH, 0];

  // Lower flared skirt (4 trapezoids)
  pushQuadVerts(v, b0, b1, m1, m0);
  pushQuadVerts(v, b1, b2, m2, m1);
  pushQuadVerts(v, b2, b3, m3, m2);
  pushQuadVerts(v, b3, b0, m0, m3);
  // Soffit underside
  pushQuadVerts(v, b3, b2, b1, b0);
  // Upper steep pyramid (4 triangles)
  v.push(
    m0[0], m0[1], m0[2], m1[0], m1[1], m1[2], apex[0], apex[1], apex[2],
    m1[0], m1[1], m1[2], m2[0], m2[1], m2[2], apex[0], apex[1], apex[2],
    m2[0], m2[1], m2[2], m3[0], m3[1], m3[2], apex[0], apex[1], apex[2],
    m3[0], m3[1], m3[2], m0[0], m0[1], m0[2], apex[0], apex[1], apex[2]
  );

  const mesh = new THREE.Mesh(makeTriGeom(v), mat);
  mesh.position.y = baseY;
  parent.add(mesh);
  return mesh;
}

/** Rotate a 2D point around origin by yaw (matching Three.js Object3D.rotation.y). */
function rotXZ(x: number, z: number, ry: number): [number, number] {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return [x * c + z * s, -x * s + z * c];
}

/* -------------------------------------------------------------------------- */
/* Main exported builder                                                      */
/* -------------------------------------------------------------------------- */

export function buildChurchAndChapels(ctx: ModelContext): ModelBuildResult {
  const { terrain, collision, uniforms } = ctx;
  const group = new THREE.Group();
  const exclusions: ModelExclusion[] = [];

  // Shared materials (strictly createNearMaterial, true sRGB hex)
  const matBrick = createNearMaterial(1, 0x9c4936, uniforms, { doubleSide: true });
  const matBrickDark = createNearMaterial(1, 0x7d392a, uniforms);
  const matTrim = createNearMaterial(0, 0xded8ca, uniforms);
  const matPlasterCream = createNearMaterial(0, 0xe3dccb, uniforms);
  const matPlasterWhite = createNearMaterial(0, 0xece8de, uniforms);
  const matStone = createNearMaterial(4, 0x78746c, uniforms);
  const matStoneDark = createNearMaterial(4, 0x57544e, uniforms);
  const matRoof = createNearMaterial(6, 0x5c2a30, uniforms, { doubleSide: true });
  const matSlate = createNearMaterial(6, 0x3b3d42, uniforms, { doubleSide: true });
  const matCopper = createNearMaterial(6, 0x4b7465, uniforms, { doubleSide: true });
  const matGold = createNearMaterial(6, 0xdab042, uniforms);
  const matIron = createNearMaterial(6, 0x22252a, uniforms);
  const matWood = createNearMaterial(3, 0x3b2619, uniforms);
  const matWoodTrim = createNearMaterial(3, 0x5a2b2a, uniforms);
  const matGlass = createNearMaterial(5, 0x263544, uniforms, { emitNight: 1.0 });
  const matStainedWarm = createNearMaterial(5, 0x61442c, uniforms, { emitNight: 1.35 });
  const matGlassNiche = createNearMaterial(5, 0xbcd0de, uniforms, { opacity: 0.30, doubleSide: true });
  const matLamp = createNearMaterial(7, 0xffe0a0, uniforms);
  const matNicheSky = createNearMaterial(0, 0x7a9ec2, uniforms);
  const matStatueRobe = createNearMaterial(0, 0xede9e0, uniforms);
  const matStatueCloak = createNearMaterial(0, 0x4a6c94, uniforms);
  const matFlowerRed = createNearMaterial(0, 0xb8434a, uniforms);
  const matFlowerPink = createNearMaterial(0, 0xd48592, uniforms);
  const matLeaf = createNearMaterial(0, 0x3e623a, uniforms);

  /* ======================================================================== */
  /* 1. Kościół pw. św. Doroty (1904–1910) at (5.6, 117.8)                    */
  /* ======================================================================== */
  {
    const churchLm = ctx.data.landmarks.find((l) => l.id === 'kosciol-sw-doroty');
    const lx = churchLm ? churchLm.x : 5.6;
    const lz = churchLm ? churchLm.z : 117.8;

    const g = new THREE.Group();
    g.position.set(lx, 0, lz);
    group.add(g);

    const fp = sampleFootprint(terrain, lx, lz - 1.0, 15.5, 25.0, 6);
    const floorY = Math.max(fp.centerY + 0.78, fp.maxY + 0.30);
    const deepBot = fp.minY - 3.5;

    const addPlinth = (cx: number, cz: number, w: number, d: number, topOffset = 0.0) => {
      const top = floorY + topOffset;
      const h = top - deepBot;
      addBox(g, w, h, d, matStone, cx, deepBot + h * 0.5, cz);
      addBox(g, w + 0.24, 0.22, d + 0.24, matTrim, cx, top + 0.05, cz);
      addBox(g, w + 0.14, 0.14, d + 0.14, matBrickDark, cx, top + 0.22, cz);
    };

    const dentilMatrices: THREE.Matrix4[] = [];
    const seamMatrices: THREE.Matrix4[] = [];
    const tmpQ = new THREE.Quaternion();
    const tmpE = new THREE.Euler();
    const tmpP = new THREE.Vector3();
    const tmpS = new THREE.Vector3();

    const pushDentil = (x: number, y: number, z: number, ry = 0) => {
      tmpE.set(0, ry, 0);
      tmpQ.setFromEuler(tmpE);
      tmpP.set(x, y, z);
      tmpS.set(1, 1, 1);
      dentilMatrices.push(new THREE.Matrix4().compose(tmpP, tmpQ, tmpS));
    };

    const pushRoofSeam = (
      x0: number,
      y0: number,
      z0: number,
      x1: number,
      y1: number,
      z1: number,
      thick = 0.055,
      height = 0.065
    ) => {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dy, dz);
      const mid = new THREE.Vector3((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
      const dir = new THREE.Vector3(dx, dy, dz).normalize();
      tmpQ.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      tmpS.set(thick, height, len);
      seamMatrices.push(new THREE.Matrix4().compose(mid, tmpQ, tmpS));
    };

    // High Nave: 11.8 × 12.2 × 27.5 m (z: -15.25 .. +12.25)
    const naveW = 11.8;
    const naveH = 12.2;
    const naveL = 27.5;
    const naveCZ = -1.5;
    const naveRise = 6.2;
    addPlinth(0, naveCZ, naveW + 0.72, naveL + 0.72, 0.85);
    addBox(g, naveW, naveH, naveL, matBrick, 0, floorY + naveH * 0.5, naveCZ);
    // Horizontal cream string course below clerestory
    addBox(g, naveW + 0.30, 0.24, naveL + 0.30, matTrim, 0, floorY + 7.75, naveCZ);
    // Eaves cornice band + dentil frieze (matching Markowa side photos!)
    addBox(g, naveW + 0.50, 0.40, naveL + 0.50, matTrim, 0, floorY + naveH - 0.10, naveCZ);
    for (const side of [-1, 1]) {
      for (let dz = naveCZ - naveL * 0.5 + 0.6; dz <= naveCZ + naveL * 0.5 - 0.5; dz += 0.72) {
        pushDentil(side * (naveW * 0.5 + 0.14), floorY + naveH - 0.42, dz, 0);
      }
    }
    addGableRoof(g, naveW, naveL, naveRise, 0.58, 0.46, matRoof, 0, floorY + naveH, naveCZ, 0.24);
    addBox(g, 0.26, 0.24, naveL + 0.94, matRoof, 0, floorY + naveH + naveRise + 0.06, naveCZ);
    // Standing seams along nave roof
    for (const side of [-1, 1]) {
      for (let dz = naveCZ - naveL * 0.5 + 0.2; dz <= naveCZ + naveL * 0.5 - 0.2; dz += 1.65) {
        pushRoofSeam(
          side * (naveW * 0.5 + 0.45),
          floorY + naveH - 0.44,
          dz,
          0,
          floorY + naveH + naveRise + 0.04,
          dz
        );
      }
    }
    // Nave gable walls
    addGableWallZ(g, naveW, naveRise, 0.58, matBrick, 0, floorY + naveH, naveCZ + naveL * 0.5 - 0.26);
    addGableWallZ(g, naveW, naveRise, 0.58, matBrick, 0, floorY + naveH, naveCZ - naveL * 0.5 + 0.26);
    // Rear nave gable finial turret (clearly visible in Markowa-kosciol2.jpg!)
    addNeoGothicPinnacle(
      g,
      0.86,
      1.65,
      1.65,
      matBrick,
      matTrim,
      matGold,
      0,
      floorY + naveH + naveRise - 0.45,
      naveCZ - naveL * 0.5 + 0.26
    );
    // Clerestory Gothic arched lancet windows + shallow brick bay pilasters
    const clerestoryZs = [-12.2, -8.5, -1.8, 2.2, 6.2, 9.6];
    for (const wz of clerestoryZs) {
      for (const side of [-1, 1]) {
        const rx = side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
        addArchedWindow(g, 1.05, 2.85, 0.22, matGlass, matTrim, side * (naveW * 0.5 + 0.04), floorY + 9.65, wz, rx);
        addGothicPointedHood(g, 1.48, 0.58, 0.20, 0.14, matTrim, side * (naveW * 0.5 + 0.14), floorY + 10.65, wz, rx);
      }
    }
    for (const pz of [-10.35, 0.2, 4.2, 7.9, 11.4]) {
      for (const side of [-1, 1]) {
        addBox(g, 0.36, 4.2, 0.52, matBrickDark, side * (naveW * 0.5 + 0.14), floorY + 9.9, pz);
      }
    }

    // Side Aisles with burgundy lean-to roofs & 2-tier stepped brick buttresses
    const aisleW = 4.6;
    const aisleL = 19.6;
    const aisleH = 5.95;
    const aisleCZ = 0.8;
    for (const side of [-1, 1]) {
      const acx = side * (naveW * 0.5 + aisleW * 0.5);
      const rx = side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      addPlinth(acx, aisleCZ, aisleW + 0.56, aisleL + 0.64, 0.68);
      addBox(g, aisleW, aisleH, aisleL, matBrick, acx, floorY + aisleH * 0.5, aisleCZ);
      addBox(g, aisleW + 0.32, 0.28, aisleL + 0.36, matTrim, acx, floorY + aisleH - 0.08, aisleCZ);
      // Aisle dentil frieze
      for (let dz = aisleCZ - aisleL * 0.5 + 0.6; dz <= aisleCZ + aisleL * 0.5 - 0.5; dz += 0.72) {
        pushDentil(side * (naveW * 0.5 + aisleW + 0.12), floorY + aisleH - 0.38, dz, 0);
      }
      if (side < 0) {
        addShedRoofZ(
          g,
          -(naveW * 0.5 + aisleW + 0.48),
          -naveW * 0.5 + 0.12,
          floorY + aisleH - 0.10,
          floorY + 8.38,
          aisleL + 0.68,
          matRoof,
          aisleCZ
        );
      } else {
        addShedRoofZ(
          g,
          naveW * 0.5 - 0.12,
          naveW * 0.5 + aisleW + 0.48,
          floorY + 8.38,
          floorY + aisleH - 0.10,
          aisleL + 0.68,
          matRoof,
          aisleCZ
        );
      }
      // Aisle standing seams
      for (let dz = aisleCZ - aisleL * 0.5 + 0.2; dz <= aisleCZ + aisleL * 0.5 - 0.2; dz += 1.65) {
        pushRoofSeam(
          side * (naveW * 0.5 + aisleW + 0.40),
          floorY + aisleH - 0.04,
          dz,
          side * (naveW * 0.5),
          floorY + 8.34,
          dz
        );
      }
      // Two-tier stepped brick buttresses with burgundy sloped weatherings
      for (const bz of [-8.0, -3.5, 1.0, 5.5, 9.8]) {
        const bx = side * (naveW * 0.5 + aisleW);
        // Lower thick buttress pier extending to deepBot
        const lbH = floorY + 3.4 - deepBot;
        addBox(g, 0.92, lbH, 0.82, matBrickDark, bx + side * 0.40, deepBot + lbH * 0.5, bz);
        addBox(g, 1.02, 0.22, 0.94, matTrim, bx + side * 0.40, floorY + 3.45, bz);
        // Sloped burgundy flashing cap on lower step
        const cap1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 0.88), matRoof);
        cap1.position.set(bx + side * 0.44, floorY + 3.60, bz);
        cap1.rotation.z = -side * 0.42;
        g.add(cap1);
        // Upper stepped buttress tier
        addBox(g, 0.58, 2.55, 0.72, matBrickDark, bx + side * 0.24, floorY + 4.82, bz);
        addBox(g, 0.68, 0.22, 0.84, matTrim, bx + side * 0.24, floorY + 6.18, bz);
      }
      // Tall arched lancet stained-glass windows along aisles
      for (const wz of [-5.75, -1.25, 3.25, 7.65]) {
        addArchedWindow(g, 1.24, 3.35, 0.22, matGlass, matTrim, side * (naveW * 0.5 + aisleW + 0.04), floorY + 3.15, wz, rx);
        addGothicPointedHood(g, 1.66, 0.62, 0.22, 0.14, matTrim, side * (naveW * 0.5 + aisleW + 0.14), floorY + 4.38, wz, rx);
      }
      // Front-facing twin narrow lancets high on aisle west wall (from Markowa-kosciol1.jpg!)
      const afz = aisleCZ + aisleL * 0.5;
      for (const dx of [-0.62, 0.62]) {
        addArchedWindow(g, 0.52, 1.65, 0.20, matGlass, matTrim, acx + dx, floorY + 4.25, afz + 0.04, 0);
      }
      // Stepped front aisle buttress cap flashing
      addBox(g, 0.82, aisleH + 0.5, 0.85, matBrickDark, side * (naveW * 0.5 + aisleW + 0.18), floorY + (aisleH + 0.5) * 0.5, afz + 0.18);
      addBox(g, 0.94, 0.24, 0.98, matTrim, side * (naveW * 0.5 + aisleW + 0.18), floorY + aisleH + 0.52, afz + 0.18);
    }

    // Transept: 24.4 × 10.6 × 8.8 m centered at z = -6.2
    const trW = 24.4;
    const trH = 10.6;
    const trD = 8.8;
    const trCZ = -6.2;
    const trRise = 5.6;
    addPlinth(0, trCZ, trW + 0.72, trD + 0.72, 0.82);
    addBox(g, trW, trH, trD, matBrick, 0, floorY + trH * 0.5, trCZ);
    addBox(g, trW + 0.44, 0.36, trD + 0.44, matTrim, 0, floorY + trH - 0.10, trCZ);

    const trRoof = new THREE.Group();
    trRoof.position.set(0, floorY + trH, trCZ);
    trRoof.rotation.y = Math.PI * 0.5;
    addGableRoof(trRoof, trD, trW, trRise, 0.52, 0.46, matRoof, 0, 0, 0, 0.22);
    addGableWallZ(trRoof, trD, trRise, 0.58, matBrick, 0, 0, trW * 0.5 - 0.25);
    addGableWallZ(trRoof, trD, trRise, 0.58, matBrick, 0, 0, -trW * 0.5 + 0.25);
    g.add(trRoof);
    // Transept roof standing seams
    for (const side of [-1, 1]) {
      for (let dx = -trW * 0.5 + 0.6; dx <= trW * 0.5 - 0.6; dx += 1.65) {
        if (Math.abs(dx) < naveW * 0.48) continue;
        pushRoofSeam(
          dx,
          floorY + trH - 0.47,
          trCZ + side * (trD * 0.5 + 0.40),
          dx,
          floorY + trH + trRise + 0.04,
          trCZ
        );
      }
    }

    // Transept end facades: rose window, tall central lancet, twin gable lancets, stepped blind-arcade dentils & pinnacles
    for (const side of [-1, 1]) {
      const gx = side * (trW * 0.5 + 0.06);
      const ry = side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      // Cream horizontal frieze bands
      addBox(g, 0.16, 0.26, trD - 0.2, matTrim, gx, floorY + trH + 0.32, trCZ);
      // Raking stepped blind-arcade dentils climbing both gable slopes!
      for (let s = 0; s <= 5; s++) {
        const frac = s / 5;
        const dy = floorY + trH + 0.18 + frac * (trRise - 0.55);
        const spanZ = (1.0 - frac * 0.92) * (trD * 0.5 - 0.42);
        pushDentil(gx + side * 0.12, dy, trCZ - spanZ, Math.PI * 0.5);
        pushDentil(gx + side * 0.12, dy, trCZ + spanZ, Math.PI * 0.5);
      }
      // Tall central stained-glass lancet (like real photo!)
      addArchedWindow(g, 1.85, 5.45, 0.24, matStainedWarm, matTrim, gx, floorY + 4.45, trCZ, ry);
      addGothicPointedHood(g, 2.35, 0.85, 0.24, 0.16, matTrim, gx + side * 0.12, floorY + 6.42, trCZ, ry);
      // Twin narrow lancet windows high in the transept gable
      for (const dz of [-0.62, 0.62]) {
        addArchedWindow(g, 0.56, 1.95, 0.20, matGlass, matTrim, gx, floorY + trH + 2.55, trCZ + dz, ry);
      }
      // Ornate Rose Window above the main lancet
      addRoseWindow(g, 1.28, matTrim, matGlass, matStainedWarm, gx + side * 0.04, floorY + 8.75, trCZ, ry);
      // Corner stepped buttresses + Neo-Gothic pinnacles
      for (const dz of [-trD * 0.5, trD * 0.5]) {
        const bz = trCZ + dz;
        const lowH = floorY + 5.8 - deepBot;
        addBox(g, 1.15, lowH, 1.15, matBrickDark, gx + side * 0.16, deepBot + lowH * 0.5, bz);
        addBox(g, 1.28, 0.24, 1.28, matTrim, gx + side * 0.16, floorY + 5.85, bz);
        addNeoGothicPinnacle(g, 0.88, 5.2, 2.35, matBrickDark, matTrim, matGold, gx + side * 0.05, floorY + 5.98, bz);
      }
      // Transept gable-peak finial turret & cross
      addBox(g, 0.65, 0.85, 0.65, matTrim, gx - side * 0.06, floorY + trH + trRise + 0.15, trCZ);
      addBox(g, 0.12, 1.45, 0.12, matGold, gx - side * 0.06, floorY + trH + trRise + 1.15, trCZ);
      addBox(g, 0.12, 0.12, 0.82, matGold, gx - side * 0.06, floorY + trH + trRise + 1.45, trCZ);
    }

    // Crossing Sygnaturka (patinated verdigris green-copper flèche spirelet from Markowa photos!)
    {
      const flY = floorY + naveH + naveRise - 0.55;
      const flSkirt = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.75, 2.6, 8), matCopper);
      flSkirt.position.set(0, flY + 1.3, trCZ);
      g.add(flSkirt);
      // Molded cornice collar
      const flCollar1 = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.12, 0.28, 8), matCopper);
      flCollar1.position.set(0, flY + 2.68, trCZ);
      g.add(flCollar1);
      // Open octagonal lantern drum with dark recessed bell core + 8 slender colonnettes
      const flCore = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 2.15, 8), matIron);
      flCore.position.set(0, flY + 3.85, trCZ);
      g.add(flCore);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.25, 6), matCopper);
        post.position.set(Math.sin(a) * 0.92, flY + 3.85, trCZ + Math.cos(a) * 0.92);
        g.add(post);
      }
      const flCollar2 = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.05, 0.32, 8), matCopper);
      flCollar2.position.set(0, flY + 5.05, trCZ);
      g.add(flCollar2);
      // Tall needle-steep green-copper spire
      const flSpire = new THREE.Mesh(new THREE.ConeGeometry(1.02, 6.8, 8), matCopper);
      flSpire.position.set(0, flY + 8.55, trCZ);
      g.add(flSpire);
      // Orb + slender gold finial cross
      const flOrb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), matGold);
      flOrb.position.set(0, flY + 12.02, trCZ);
      g.add(flOrb);
      addBox(g, 0.08, 1.75, 0.08, matGold, 0, flY + 12.95, trCZ);
      addBox(g, 0.82, 0.08, 0.08, matGold, 0, flY + 13.30, trCZ);
    }

    // Polygonal Apse / Chancel (rear z = -16.8) + Lower Sacristy Wing
    const apseR = 5.15;
    const apseH = 10.6;
    const apseCZ = -16.8;
    const apsePlinthH = floorY + 0.84 - deepBot;
    const apsePlinth = new THREE.Mesh(new THREE.CylinderGeometry(apseR + 0.38, apseR + 0.48, apsePlinthH, 6), matStone);
    apsePlinth.position.set(0, deepBot + apsePlinthH * 0.5, apseCZ);
    g.add(apsePlinth);
    const apseBody = new THREE.Mesh(new THREE.CylinderGeometry(apseR, apseR, apseH, 6), matBrick);
    apseBody.position.set(0, floorY + apseH * 0.5, apseCZ);
    g.add(apseBody);
    const apseCornice = new THREE.Mesh(new THREE.CylinderGeometry(apseR + 0.32, apseR + 0.25, 0.38, 6), matTrim);
    apseCornice.position.set(0, floorY + apseH - 0.10, apseCZ);
    g.add(apseCornice);
    const apseRoof = new THREE.Mesh(new THREE.ConeGeometry(apseR + 0.58, 5.4, 6), matRoof);
    apseRoof.position.set(0, floorY + apseH + 2.7, apseCZ);
    g.add(apseRoof);
    // Corner buttresses around the apse vertices
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      if (Math.cos(a) > 0.65) continue; // skip nave junction
      const bx = Math.sin(a) * (apseR + 0.15);
      const bz = apseCZ + Math.cos(a) * (apseR + 0.15);
      const butH = floorY + 8.6 - deepBot;
      const but = new THREE.Mesh(new THREE.BoxGeometry(0.66, butH, 0.78), matBrickDark);
      but.position.set(bx, deepBot + butH * 0.5, bz);
      but.rotation.y = a;
      g.add(but);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.24, 0.90), matTrim);
      cap.position.set(bx, floorY + 8.65, bz);
      cap.rotation.y = a;
      g.add(cap);
    }
    // Tall arched stained-glass chancel lancets
    for (const aDeg of [120, 150, 180, 210, 240]) {
      const a = THREE.MathUtils.degToRad(aDeg);
      const wx = Math.sin(a) * (apseR - 0.38);
      const wz = apseCZ + Math.cos(a) * (apseR - 0.38);
      addArchedWindow(g, 1.15, 4.9, 0.22, matStainedWarm, matTrim, wx, floorY + 5.75, wz, a);
    }
    // Sacristy wing on left-rear corner (matching Markowa-kosciol2.jpg!)
    {
      const sacW = 5.4;
      const sacH = 5.2;
      const sacD = 6.2;
      const sacX = 6.6;
      const sacZ = -15.6;
      addPlinth(sacX, sacZ, sacW + 0.45, sacD + 0.45, 0.62);
      addBox(g, sacW, sacH, sacD, matBrick, sacX, floorY + sacH * 0.5, sacZ);
      addBox(g, sacW + 0.32, 0.26, sacD + 0.32, matTrim, sacX, floorY + sacH - 0.08, sacZ);
      const sacRoof = new THREE.Group();
      sacRoof.position.set(sacX, floorY + sacH, sacZ);
      sacRoof.rotation.y = Math.PI * 0.5;
      addGableRoof(sacRoof, sacD, sacW, 2.8, 0.4, 0.38, matRoof, 0, 0, 0, 0.16);
      addGableWallZ(sacRoof, sacD, 2.8, 0.36, matBrick, 0, 0, sacW * 0.5 - 0.18);
      g.add(sacRoof);
      addArchedWindow(g, 1.05, 2.25, 0.20, matGlass, matTrim, sacX + sacW * 0.5 + 0.04, floorY + 2.55, sacZ, Math.PI * 0.5);
      addBox(g, 1.15, 2.25, 0.22, matWood, sacX, floorY + 1.12, sacZ - sacD * 0.5 - 0.04);
    }

    // Hero West Clock Tower centered at z = +15.2
    const tW = 6.8;
    const tCZ = 15.2;
    const tBaseH = 27.6;
    addPlinth(0, tCZ, tW + 0.90, tW + 0.90, 0.96);
    addBox(g, tW, tBaseH, tW, matBrick, 0, floorY + tBaseH * 0.5, tCZ);

    // 3-tier stepped corner buttresses with sloped weatherings
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const bx = sx * (tW * 0.5 + 0.26);
        const bz = tCZ + sz * (tW * 0.5 + 0.26);
        // Tier 1 (grounded deep)
        const b1H = floorY + 8.6 - deepBot;
        addBox(g, 1.28, b1H, 1.28, matBrickDark, bx, deepBot + b1H * 0.5, bz);
        addBox(g, 1.40, 0.28, 1.40, matTrim, bx, floorY + 8.65, bz);
        // Tier 2
        addBox(g, 1.06, 6.2, 1.06, matBrickDark, sx * (tW * 0.5 + 0.16), floorY + 11.85, tCZ + sz * (tW * 0.5 + 0.16));
        addBox(g, 1.18, 0.26, 1.18, matTrim, sx * (tW * 0.5 + 0.16), floorY + 15.05, tCZ + sz * (tW * 0.5 + 0.16));
        // Tier 3
        addBox(g, 0.84, 5.4, 0.84, matBrickDark, sx * (tW * 0.5 + 0.08), floorY + 17.85, tCZ + sz * (tW * 0.5 + 0.08));
        addBox(g, 0.98, 0.26, 0.98, matTrim, sx * (tW * 0.5 + 0.08), floorY + 20.65, tCZ + sz * (tW * 0.5 + 0.08));
      }
    }

    // Horizontal cream string courses marking tower stages
    for (const sy of [7.6, 14.4, 20.9, tBaseH - 0.15]) {
      addBox(g, tW + 0.52, 0.34, tW + 0.52, matTrim, 0, floorY + sy, tCZ);
    }

    // Intermediate front arched gallery window + decorative gable pediment
    addArchedWindow(g, 1.95, 3.85, 0.24, matGlass, matTrim, 0, floorY + 11.25, tCZ + tW * 0.5 + 0.06, 0);
    addGothicPointedHood(g, 2.55, 0.95, 0.24, 0.16, matTrim, 0, floorY + 12.6, tCZ + tW * 0.5 + 0.16, 0);

    // Belfry louvered Gothic arched openings on all 4 faces
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2;
      const dist = tW * 0.5 + 0.05;
      const bx = Math.sin(ang) * dist;
      const bz = tCZ + Math.cos(ang) * dist;
      addArchedWindow(g, 1.85, 4.35, 0.22, matWood, matTrim, bx, floorY + 17.85, bz, ang);
      addGothicPointedHood(g, 2.42, 0.90, 0.22, 0.16, matTrim, Math.sin(ang) * (dist + 0.10), floorY + 19.35, tCZ + Math.cos(ang) * (dist + 0.10), ang);
      // Horizontal louver slat accent lines
      for (let s = -1.3; s <= 1.1; s += 0.48) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.09, 0.26), matWoodTrim);
        slat.position.set(Math.sin(ang) * (dist + 0.04), floorY + 17.6 + s, tCZ + Math.cos(ang) * (dist + 0.04));
        slat.rotation.y = ang;
        g.add(slat);
      }
    }

    // Clock stage: 4 tall triangular gables framing 4 illuminated NoColorSpace clock dials!
    const clockTex = createCanvasTex(512, 512, (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2;
      const r = w * 0.46;
      ctx.fillStyle = '#20242c';
      ctx.fillRect(0, 0, w, h);
      // Outer gilded rim
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#f5f0e3';
      ctx.fill();
      ctx.lineWidth = 18;
      ctx.strokeStyle = '#d4aa40';
      ctx.stroke();
      // Inner chapter ring
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#22242a';
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.86, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.64, 0, Math.PI * 2);
      ctx.stroke();
      // Minute ticks
      for (let m = 0; m < 60; m++) {
        const a = (m / 60) * Math.PI * 2 - Math.PI / 2;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(a);
        ctx.fillStyle = m % 5 === 0 ? '#181a1f' : '#4a4d54';
        if (m % 5 === 0) ctx.fillRect(r * 0.68, -7, r * 0.16, 14);
        else ctx.fillRect(r * 0.79, -2.5, r * 0.06, 5);
        ctx.restore();
      }
      // Subtle Roman numerals at 12, 3, 6, 9
      ctx.fillStyle = '#181a1f';
      ctx.font = '700 40px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('XII', cx, cy - r * 0.50);
      ctx.fillText('III', cx + r * 0.50, cy);
      ctx.fillText('VI', cx, cy + r * 0.50);
      ctx.fillText('IX', cx - r * 0.50, cy);
      // Hands set to 10:10
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#14161a';
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx - r * 0.36, cy - r * 0.24);
      ctx.stroke();
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + r * 0.54, cy - r * 0.32);
      ctx.stroke();
      // Center gold boss
      ctx.fillStyle = '#d4aa40';
      ctx.beginPath();
      ctx.arc(cx, cy, 18, 0, Math.PI * 2);
      ctx.fill();
    });
    const matClock = createNearMaterial(7, 0xf2ede0, uniforms, { map: clockTex });

    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2;
      const faceDist = tW * 0.5;
      const gx = Math.sin(ang) * faceDist;
      const gz = tCZ + Math.cos(ang) * faceDist;
      // Tall pointed clock gable rising from the tower top edge
      const clockGable = new THREE.Group();
      clockGable.position.set(gx, floorY + tBaseH - 0.12, gz);
      clockGable.rotation.y = ang;
      addGableWallZ(clockGable, tW * 0.84, 3.85, 0.44, matBrick, 0, 0, -0.18);
      addGothicPointedHood(clockGable, tW * 0.90, 4.05, 0.56, 0.28, matTrim, 0, 0.0, -0.10, 0);
      addBox(clockGable, 0.38, 0.65, 0.38, matTrim, 0, 4.15, -0.12);
      g.add(clockGable);
      // Circular gilded bezel + crisp illuminated clock dial
      const bezel = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.42, 0.18, 24), matGold);
      bezel.rotation.x = Math.PI * 0.5;
      bezel.position.set(Math.sin(ang) * (faceDist + 0.12), floorY + 24.4, tCZ + Math.cos(ang) * (faceDist + 0.12));
      bezel.rotation.z = 0;
      bezel.rotation.order = 'YXZ';
      bezel.rotation.y = ang;
      g.add(bezel);
      const dial = new THREE.Mesh(new THREE.CircleGeometry(1.30, 24), matClock);
      dial.position.set(Math.sin(ang) * (faceDist + 0.23), floorY + 24.4, tCZ + Math.cos(ang) * (faceDist + 0.23));
      dial.rotation.y = ang;
      g.add(dial);
    }

    // 4 Corner Pinnacles around spire base
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addNeoGothicPinnacle(
          g,
          1.02,
          3.0,
          3.85,
          matBrick,
          matTrim,
          matGold,
          sx * (tW * 0.5 - 0.12),
          floorY + tBaseH - 0.05,
          tCZ + sz * (tW * 0.5 - 0.12)
        );
      }
    }

    // Steep octagonal patinated green-copper spire + 4 tiny gabled lucarnes + gold orb & cross
    const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 3.45, 2.35, 8), matCopper);
    spireBase.position.set(0, floorY + tBaseH + 1.15, tCZ);
    g.add(spireBase);
    const spireCollar = new THREE.Mesh(new THREE.CylinderGeometry(3.05, 3.05, 0.28, 8), matTrim);
    spireCollar.position.set(0, floorY + tBaseH + 2.32, tCZ);
    g.add(spireCollar);
    const spireH = 17.2;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(2.96, spireH, 8), matCopper);
    spire.position.set(0, floorY + tBaseH + 2.42 + spireH * 0.5, tCZ);
    g.add(spire);
    // 4 delicate spire dormer lucarnes halfway up
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2;
      const luc = new THREE.Group();
      luc.position.set(Math.sin(ang) * 1.98, floorY + tBaseH + 7.2, tCZ + Math.cos(ang) * 1.98);
      luc.rotation.y = ang;
      addBox(luc, 0.68, 1.15, 0.72, matCopper, 0, 0.55, 0);
      addGableRoof(luc, 0.68, 0.72, 0.58, 0.12, 0.14, matCopper, 0, 1.12, 0, 0.08);
      addBox(luc, 0.34, 0.66, 0.14, matIron, 0, 0.52, 0.36);
      g.add(luc);
    }
    const crossBaseY = floorY + tBaseH + 2.42 + spireH;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), matGold);
    orb.position.set(0, crossBaseY + 0.16, tCZ);
    g.add(orb);
    addBox(g, 0.16, 3.15, 0.16, matGold, 0, crossBaseY + 1.88, tCZ);
    addBox(g, 1.68, 0.16, 0.16, matGold, 0, crossBaseY + 2.52, tCZ);

    // Recessed Neo-Gothic Front Portal Porch & Ornate Double Doors (z = +18.6)
    {
      const pz = tCZ + tW * 0.5;
      // Projecting gabled portal surround
      addBox(g, 4.65, 5.4, 1.15, matBrickDark, 0, floorY + 2.7, pz + 0.42);
      addBox(g, 4.88, 0.24, 1.28, matTrim, 0, floorY + 5.4, pz + 0.42);
      addGableWallZ(g, 4.65, 2.25, 1.12, matBrick, 0, floorY + 5.48, pz + 0.42);
      addGothicPointedHood(g, 4.95, 2.45, 1.26, 0.26, matTrim, 0, floorY + 5.45, pz + 0.42, 0);
      // Recessed stone relief cross in portal pediment
      addBox(g, 0.14, 0.85, 0.12, matTrim, 0, floorY + 6.55, pz + 1.02);
      addBox(g, 0.55, 0.14, 0.12, matTrim, 0, floorY + 6.72, pz + 1.02);
      // Recessed stepped stone archway frame
      addBox(g, 3.55, 4.6, 0.42, matTrim, 0, floorY + 2.3, pz + 0.88);
      addGothicPointedHood(g, 3.85, 1.15, 0.34, 0.22, matTrim, 0, floorY + 3.85, pz + 0.96, 0);
      // Heavy oak double doors with recessed molding & iron hinges
      addBox(g, 2.65, 3.55, 0.28, matWood, 0, floorY + 1.78, pz + 0.78);
      addBox(g, 0.10, 3.55, 0.32, matIron, 0, floorY + 1.78, pz + 0.80);
      for (const sx of [-0.66, 0.66]) {
        addBox(g, 0.95, 1.15, 0.08, matWoodTrim, sx, floorY + 1.05, pz + 0.93);
        addBox(g, 0.95, 1.15, 0.08, matWoodTrim, sx, floorY + 2.48, pz + 0.93);
        addBox(g, 0.72, 0.08, 0.08, matIron, sx, floorY + 0.75, pz + 0.96);
        addBox(g, 0.72, 0.08, 0.08, matIron, sx, floorY + 2.05, pz + 0.96);
      }
      // Decorative wrought-iron fanlight tympanum arch above door
      const fanArch = new THREE.Mesh(
        new THREE.CylinderGeometry(1.32, 1.32, 0.18, 16, 1, false, 0, Math.PI),
        matPlasterWhite
      );
      fanArch.rotation.set(Math.PI * 0.5, Math.PI * 0.5, 0);
      fanArch.position.set(0, floorY + 3.56, pz + 0.94);
      g.add(fanArch);
      const fanGlass = new THREE.Mesh(
        new THREE.CylinderGeometry(1.12, 1.12, 0.22, 16, 1, false, 0, Math.PI),
        matStainedWarm
      );
      fanGlass.rotation.set(Math.PI * 0.5, Math.PI * 0.5, 0);
      fanGlass.position.set(0, floorY + 3.56, pz + 0.95);
      g.add(fanGlass);
      // Flanking warm portal lanterns
      for (const sx of [-1.95, 1.95]) {
        addBox(g, 0.10, 0.10, 0.36, matIron, sx, floorY + 3.45, pz + 1.10);
        addBox(g, 0.28, 0.42, 0.28, matLamp, sx, floorY + 3.22, pz + 1.24);
        const lCap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.18, 4), matIron);
        lCap.rotation.y = Math.PI * 0.25;
        lCap.position.set(sx, floorY + 3.50, pz + 1.24);
        g.add(lCap);
      }
      // Tall pointed lancet window above the portal canopy + white stone crucifix on sill (from Markowa-kosciol1.jpg!)
      addArchedWindow(g, 1.52, 2.85, 0.22, matStainedWarm, matTrim, 0, floorY + 8.35, pz + 0.06, 0);
      addBox(g, 0.10, 0.98, 0.10, matPlasterWhite, 0, floorY + 7.45, pz + 0.42);
      addBox(g, 0.58, 0.10, 0.10, matPlasterWhite, 0, floorY + 7.72, pz + 0.42);
    }

    // Grand Front Entrance Stairs (6.2 m wide outside portal at z = 19.1) + walkable pad & ramp
    const stairZStart = 18.6;
    const frontGroundY = terrain.getHeightAt(lx, lz + 22.3);
    const stairDrop = Math.max(0.45, floorY - frontGroundY);
    const steps = 6;
    const run = 2.65;
    const landD = 1.45;
    const landTop = floorY;
    const landH = landTop - deepBot;
    addBox(g, 6.2, landH, landD, matStone, 0, deepBot + landH * 0.5, stairZStart + landD * 0.5);
    for (let i = 0; i < steps; i++) {
      const top = floorY - ((i + 1) / steps) * stairDrop;
      const sh = top - deepBot;
      const sz = stairZStart + landD + (i + 0.5) * (run / steps);
      addBox(g, 6.2, sh, run / steps + 0.06, matStone, 0, deepBot + sh * 0.5, sz);
      // Crisp darker stair nosing lip
      addBox(g, 6.26, 0.05, 0.10, matStoneDark, 0, top - 0.02, sz + run / (steps * 2));
    }
    // Stone cheek walls + wrought-iron stair handrails
    for (const sx of [-3.05, 3.05]) {
      const cheekH = floorY + 0.55 - deepBot;
      addBox(g, 0.34, cheekH, landD + run + 0.15, matStoneDark, sx * 1.04, deepBot + cheekH * 0.5, stairZStart + (landD + run) * 0.5);
      const railLen = Math.hypot(run, stairDrop);
      const slope = Math.atan2(stairDrop, run);
      addBox(g, 0.07, 0.07, railLen, matIron, sx * 0.94, floorY - stairDrop * 0.5 + 0.94, stairZStart + landD + run * 0.5, slope);
      addBox(g, 0.08, 0.98, 0.08, matIron, sx * 0.94, floorY + 0.49, stairZStart + landD);
      addBox(g, 0.08, 0.98, 0.08, matIron, sx * 0.94, frontGroundY + 0.49, stairZStart + landD + run);
    }

    terrain.registerWalkablePad({
      cx: lx,
      cz: lz + stairZStart + landD * 0.5,
      halfW: 3.1,
      halfD: landD * 0.5,
      topY: floorY,
      rampMargin: 0.3,
    });
    terrain.registerWalkableRamp({
      startX: lx,
      startZ: lz + stairZStart + landD,
      dirX: 0,
      dirZ: 1,
      halfW: 3.1,
      run,
      topY: floorY,
      bottomY: frontGroundY,
    });

    // Paved stone approach walkway from front gate (z = 24.5) to stairs (z = 22.7)
    {
      const walkSteps = 3;
      for (let i = 0; i < walkSteps; i++) {
        const zA = 22.65 + (i / walkSteps) * 2.2;
        const zB = 22.65 + ((i + 1) / walkSteps) * 2.2;
        const zM = (zA + zB) * 0.5;
        const gy = terrain.getHeightAt(lx, lz + zM) + 0.04;
        const h = gy - deepBot;
        addBox(g, 5.4, h, zB - zA + 0.1, matStone, 0, deepBot + h * 0.5, zM);
      }
    }

    // Flush instanced dentils & standing seams
    addInstancedBoxes(g, 0.22, 0.26, 0.22, matTrim, dentilMatrices);
    addInstancedBoxes(g, 1.0, 1.0, 1.0, matRoof, seamMatrices);

    // Churchyard stone retaining wall + wrought-iron fence with InstancedMesh pickets
    const wallPts: [number, number, number, number][] = [
      [-16.5, 24.5, -3.2, 24.5],
      [3.2, 24.5, 16.5, 24.5],
      [16.5, 24.5, 16.5, -26.5],
      [16.5, -26.5, -16.5, -26.5],
      [-16.5, -26.5, -16.5, 24.5],
    ];
    for (const [x0, z0, x1, z1] of wallPts) {
      addStoneWall(group, terrain, lx, lz, x0, z0, x1, z1, 0.78, 0.50, matStone, matStoneDark, 4.5);
      addFenceSegment(group, terrain, lx, lz, x0, z0, x1, z1, 0.90, 0.98, matIron, matIron, 2.8, [0.18, 0.84], true);
    }

    // Front gate piers + open wrought-iron leaves + warm lanterns
    for (const sx of [-3.2, 3.2]) {
      const py = terrain.getHeightAt(lx + sx, lz + 24.5);
      const pBot = py - 2.2;
      const pH = py + 2.15 - pBot;
      addBox(g, 0.92, pH, 0.92, matStone, sx, pBot + pH * 0.5, 24.5);
      addBox(g, 1.10, 0.24, 1.10, matTrim, sx, py + 2.24, 24.5);
      addBox(g, 0.36, 0.48, 0.36, matLamp, sx, py + 2.60, 24.5);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.24, 4), matIron);
      cap.rotation.y = Math.PI * 0.25;
      cap.position.set(sx, py + 2.94, 24.5);
      g.add(cap);
      // Open ornate gate leaf
      const leaf = new THREE.Group();
      leaf.position.set(sx + (sx < 0 ? 0.42 : -0.42), py + 0.12, 24.45);
      leaf.rotation.y = sx < 0 ? 1.22 : -1.22;
      const leafSign = sx < 0 ? 1 : -1;
      addBox(leaf, 2.45, 0.08, 0.07, matIron, leafSign * 1.22, 0.18, 0);
      addBox(leaf, 2.45, 0.08, 0.07, matIron, leafSign * 1.22, 1.48, 0);
      for (let p = 0; p <= 8; p++) {
        addBox(leaf, 0.04, 1.55, 0.04, matIron, leafSign * (0.1 + p * 0.28), 0.85, 0);
      }
      g.add(leaf);
    }

    // Discreet Heritage Plaque beside right gate pier
    {
      const plX = 5.4;
      const plZ = 25.35;
      const py = terrain.getHeightAt(lx + plX, lz + plZ);
      const postH = py + 1.58 - (py - 1.5);
      addBox(g, 0.08, postH, 0.08, matIron, plX - 1.05, py - 1.5 + postH * 0.5, plZ);
      addBox(g, 0.08, postH, 0.08, matIron, plX + 1.05, py - 1.5 + postH * 0.5, plZ);
      addBox(g, 2.42, 0.72, 0.12, matIron, plX, py + 1.46, plZ - 0.02);
      addSignBoard(
        g,
        'KOŚCIÓŁ PW. ŚW. DOROTY',
        '1904–1910 • MARKOWA',
        '#2b1f1c',
        '#eadcb9',
        2.30,
        0.60,
        uniforms,
        plX,
        py + 1.46,
        plZ + 0.02,
        0,
        false
      );
    }

    // 4 period churchyard lamp posts flanking entrance path
    for (const [lxOff, lzOff] of [
      [-4.6, 20.6],
      [4.6, 20.6],
      [-5.2, 23.4],
      [5.2, 23.4],
    ]) {
      const py = terrain.getHeightAt(lx + lxOff, lz + lzOff);
      addHeritageLampPost(g, matIron, matLamp, lxOff, py - 0.1, lzOff, 3.35);
    }

    // Collision rects for church body
    collision.addRect(lx, lz + naveCZ, naveW * 0.5 + 0.35, naveL * 0.5 + 0.35);
    collision.addRect(lx, lz + trCZ, trW * 0.5 + 0.35, trD * 0.5 + 0.35);
    collision.addRect(lx, lz + tCZ, tW * 0.5 + 0.45, tW * 0.5 + 0.45);
    collision.addRect(lx, lz + apseCZ, apseR * 0.95, apseR * 0.95);
    exclusions.push({ cx: lx, cz: lz, radius: 27.5 });
  }

  /* ======================================================================== */
  /* 2. Plebania (Rectory) — aligned to real OSM presbytery footprint         */
  /*    Main body center (-12.8, 70.55), rotY = 0.1904 rad (~10.9° CCW)       */
  /*    Clear of DW 881 (`main`); nearest local road ~14.4 m from bay porch.  */
  /* ======================================================================== */
  {
    const px = -12.8;
    const pz = 70.55;
    const rotY = Math.atan2(4.2, 21.8); // matches OSM edge [-24.9,66.3] -> [-3.1,62.1]
    const g = new THREE.Group();
    g.position.set(px, 0, pz);
    g.rotation.y = rotY;
    group.add(g);

    const pW = 21.6;
    const pD = 12.6;
    const pH = 5.4; // dignified parish house + habitable attic under steep hipped roof
    const pRise = 4.9;
    const fp = sampleFootprint(terrain, px, pz, 12.5, 8.2, 5);
    const floorY = Math.max(fp.centerY + 0.52, fp.maxY + 0.16);
    const deepBot = fp.minY - 3.5;

    // Stone plinth & base molding
    const plH = floorY + 0.55 - deepBot;
    addBox(g, pW + 0.55, plH, pD + 0.55, matStone, 0, deepBot + plH * 0.5, 0);
    addBox(g, pW + 0.70, 0.18, pD + 0.70, matTrim, 0, floorY + 0.58, 0);

    // Cream plaster main body
    addBox(g, pW, pH, pD, matPlasterCream, 0, floorY + pH * 0.5, 0);

    // Classical corner pilasters
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(g, 0.58, pH, 0.58, matPlasterWhite, sx * (pW * 0.5 - 0.12), floorY + pH * 0.5, sz * (pD * 0.5 - 0.12));
      }
    }

    // Classical cornice & stepped frieze band wrapping all 4 facades
    addBox(g, pW + 0.34, 0.24, pD + 0.34, matPlasterWhite, 0, floorY + pH - 0.42, 0);
    addBox(g, pW + 0.62, 0.28, pD + 0.62, matTrim, 0, floorY + pH - 0.08, 0);

    // Steep burgundy-red hipped roof (matches Markowa-kosciol2.jpg!)
    addHippedRoof(g, pW, pD, pRise, 0.62, matRoof, 0, floorY + pH + 0.02, 0);

    // Instanced subtle standing seams along hipped roof long slopes
    const pSeams: THREE.Matrix4[] = [];
    const sQ = new THREE.Quaternion();
    const sS = new THREE.Vector3();
    for (const sz of [-1, 1]) {
      for (let x = -pW * 0.28; x <= pW * 0.28; x += 1.6) {
        const p0 = new THREE.Vector3(x, floorY + pH + 0.10, sz * (pD * 0.5 + 0.52));
        const p1 = new THREE.Vector3(x, floorY + pH + pRise + 0.02, 0);
        const dir = p1.clone().sub(p0);
        const len = dir.length();
        dir.normalize();
        sQ.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
        sS.set(0.045, 0.055, len);
        pSeams.push(new THREE.Matrix4().compose(p0.addScaledVector(dir, len * 0.5), sQ, sS));
      }
    }
    addInstancedBoxes(g, 1, 1, 1, matRoof, pSeams);

    // Two discreet attic gable dormers (lukarny) on the front (+Z) & rear (-Z) slopes
    for (const sz of [-1, 1]) {
      const dm = new THREE.Group();
      dm.position.set(sz > 0 ? -3.4 : 3.4, floorY + pH + 0.85, sz * 3.85);
      dm.rotation.y = sz > 0 ? 0 : Math.PI;
      addBox(dm, 2.1, 1.55, 2.4, matPlasterCream, 0, 0.78, 0);
      addGableWallZ(dm, 2.1, 0.85, 0.24, matPlasterCream, 0, 1.55, 1.1);
      addGableRoof(dm, 2.1, 2.4, 0.85, 0.20, 0.26, matRoof, 0, 1.55, 0, 0.12);
      addFramedWindow(dm, 1.05, 0.96, 0.14, matGlass, matWood, 0, 0.80, 1.21, 0);
      g.add(dm);
    }

    // Classical framed windows with projecting stone lintel hoods (south & north facades)
    for (const sz of [-1, 1]) {
      const wz = sz * (pD * 0.5 + 0.04);
      const ry = sz > 0 ? 0 : Math.PI;
      for (const wx of [-7.4, -2.5, 2.5, 7.4]) {
        addFramedWindow(g, 1.38, 1.98, 0.18, matGlass, matWood, wx, floorY + 2.45, wz, ry);
        // White classical window casing + projecting flat lintel cornice hood
        addBox(g, 1.80, 0.16, 0.26, matPlasterWhite, wx, floorY + 3.62, wz + sz * 0.05);
        addBox(g, 1.68, 0.12, 0.18, matPlasterWhite, wx, floorY + 3.48, wz + sz * 0.03);
      }
    }
    // West gable-end windows
    for (const wz of [-3.0, 3.0]) {
      addFramedWindow(g, 1.35, 1.95, 0.18, matGlass, matWood, -pW * 0.5 - 0.04, floorY + 2.45, wz, -Math.PI * 0.5);
      addBox(g, 0.24, 0.16, 1.76, matPlasterWhite, -pW * 0.5 - 0.08, floorY + 3.62, wz);
    }

    // Glassed-in East Bay Porch / Weranda (matching exact real photo & OSM polygon protrusion!)
    {
      const vx = pW * 0.5 + 1.18;
      const vz = -1.6;
      const vW = 2.65;
      const vD = 4.4;
      const vH = 3.65;
      const vbH = floorY + 0.65 - deepBot;
      addBox(g, vW, vbH, vD, matStone, vx, deepBot + vbH * 0.5, vz);
      addBox(g, vW, vH, vD, matPlasterCream, vx, floorY + vH * 0.5, vz);
      addBox(g, vW + 0.28, 0.22, vD + 0.28, matPlasterWhite, vx, floorY + vH + 0.02, vz);
      addHippedRoof(g, vW, vD, 1.15, 0.35, matRoof, vx, floorY + vH + 0.12, vz);
      // Tall mullioned weranda windows on all 3 outer sides
      addFramedWindow(g, 1.05, 1.85, 0.14, matGlass, matWood, vx + vW * 0.5 + 0.03, floorY + 2.15, vz - 0.92, Math.PI * 0.5);
      addFramedWindow(g, 1.05, 1.85, 0.14, matGlass, matWood, vx + vW * 0.5 + 0.03, floorY + 2.15, vz + 0.92, Math.PI * 0.5);
      addFramedWindow(g, 1.25, 1.85, 0.14, matGlass, matWood, vx + 0.1, floorY + 2.15, vz + vD * 0.5 + 0.03, 0);
      addFramedWindow(g, 1.25, 1.85, 0.14, matGlass, matWood, vx + 0.1, floorY + 2.15, vz - vD * 0.5 - 0.03, Math.PI);
      // Stone steps with white classical balustrade leading from weranda toward church (+Z)
      const stepBase = terrain.getHeightAt(px + vx, pz + vz + 4.0);
      for (let i = 0; i < 4; i++) {
        const sTop = floorY + 0.45 - i * 0.18;
        const sh = Math.max(0.2, sTop - deepBot);
        addBox(g, 1.65, sh, 0.42, matStone, vx + 0.2, deepBot + sh * 0.5, vz + vD * 0.5 + 0.24 + i * 0.38);
      }
      addBox(g, 0.18, 0.92, 1.55, matPlasterWhite, vx - 0.65, Math.max(stepBase, floorY) + 0.45, vz + vD * 0.5 + 0.95);
    }

    // Covered Side Entry Canopy Porch on the south-east side (+X/+Z corner)
    {
      const ex = pW * 0.5 - 3.6;
      const ez = pD * 0.5 + 1.05;
      addBox(g, 2.8, 0.65, 2.0, matStone, ex, floorY - 0.1, ez);
      addBox(g, 1.35, 2.55, 0.18, matWood, ex, floorY + 1.28, pD * 0.5 + 0.06);
      addHippedRoof(g, 3.2, 2.15, 0.92, 0.28, matRoof, ex, floorY + 2.95, ez);
      for (const sx of [-1.25, 1.25]) {
        addBox(g, 0.16, 2.7, 0.16, matWood, ex + sx, floorY + 1.65, ez + 0.72);
      }
      addBox(g, 0.24, 0.34, 0.24, matLamp, ex + 0.95, floorY + 2.15, pD * 0.5 + 0.22);
    }

    // Two plastered brick chimneys rising cleanly from the hipped roof
    for (const [cx, cz] of [
      [-6.8, -1.8],
      [6.4, 1.5],
    ]) {
      addBox(g, 0.96, 2.35, 0.96, matPlasterCream, cx, floorY + pH + pRise - 0.55, cz);
      addBox(g, 1.16, 0.20, 1.16, matTrim, cx, floorY + pH + pRise + 0.72, cz);
      addBox(g, 0.42, 0.24, 0.42, matBrickDark, cx, floorY + pH + pRise + 0.92, cz);
    }

    // Rotated collision footprint hugging the actual plebania walls tightly
    const rectPts: [number, number][] = [
      [-pW * 0.5 - 0.3, -pD * 0.5 - 0.3],
      [pW * 0.5 + 2.5, -pD * 0.5 - 0.3],
      [pW * 0.5 + 2.5, pD * 0.5 + 0.3],
      [-pW * 0.5 - 0.3, pD * 0.5 + 0.3],
    ].map(([rx, rz]) => {
      const [wx, wz] = rotXZ(rx, rz, rotY);
      return [px + wx, pz + wz];
    });
    collision.addPolygon(rectPts);
    exclusions.push({ cx: px, cz: pz, radius: 16.0 });
  }

  /* ======================================================================== */
  /* 3. Three Authentic Podkarpackie Wayside Chapels (kapliczki przydrożne)   */
  /*    Directly modeled after File:Markowa, kapliczka (HB1).jpg              */
  /* ======================================================================== */
  const buildKapliczka = (
    wx: number,
    wz: number,
    rotY: number,
    variant: 'whitewash' | 'cream-brick' | 'stone-classic'
  ) => {
    const cg = new THREE.Group();
    cg.position.set(wx, 0, wz);
    cg.rotation.y = rotY;
    group.add(cg);

    const fp = sampleFootprint(terrain, wx, wz, 2.0, 2.0, 3);
    const groundY = Math.max(fp.centerY + 0.08, fp.maxY + 0.02);
    const deepBot = fp.minY - 3.5;

    const matShaft =
      variant === 'cream-brick'
        ? matPlasterCream
        : variant === 'stone-classic'
        ? matTrim
        : matPlasterWhite;
    const matCol = matPlasterWhite;
    const matCap = variant === 'cream-brick' ? matRoof : matSlate;

    // 3-tier stepped concrete/stone plinth (extends deep into terrain!)
    const t1Top = groundY + 0.24;
    addBox(cg, 2.38, t1Top - deepBot, 2.38, matStone, 0, deepBot + (t1Top - deepBot) * 0.5, 0);
    addBox(cg, 2.04, 0.20, 2.04, matStoneDark, 0, t1Top + 0.10, 0);
    addBox(cg, 1.72, 0.18, 1.72, matStone, 0, t1Top + 0.29, 0);
    const plinthTop = t1Top + 0.38;

    // Lower molded pedestal panel
    addBox(cg, 1.24, 0.72, 1.24, matShaft, 0, plinthTop + 0.36, 0);
    addBox(cg, 1.38, 0.10, 1.38, variant === 'cream-brick' ? matBrickDark : matTrim, 0, plinthTop + 0.74, 0);
    // Recessed decorative front pedestal panel frame
    addBox(cg, 0.86, 0.44, 0.06, matTrim, 0, plinthTop + 0.36, 0.62);

    // Central chapel shrine shaft (2.1 m tall)
    const shaftBase = plinthTop + 0.79;
    const shaftH = 2.02;
    addBox(cg, 1.12, shaftH, 1.12, matShaft, 0, shaftBase + shaftH * 0.5, 0);
    // Molded top entablature & cornice
    addBox(cg, 1.68, 0.16, 1.68, matCol, 0, shaftBase + shaftH + 0.08, 0);
    addBox(cg, 1.88, 0.14, 1.88, matTrim, 0, shaftBase + shaftH + 0.22, 0);

    // Four freestanding classical corner columns (hallmark of Markowa kapliczka HB1!)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cx = sx * 0.70;
        const cz = sz * 0.70;
        // Square column base
        addBox(cg, 0.32, 0.16, 0.32, matCol, cx, plinthTop + 0.08, cz);
        addBox(cg, 0.26, 0.10, 0.26, matCol, cx, plinthTop + 0.21, cz);
        // Slightly tapered fluted column shaft
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 2.38, 12), matCol);
        col.position.set(cx, plinthTop + 0.26 + 1.19, cz);
        cg.add(col);
        // Bold Tuscan square capital
        addBox(cg, 0.28, 0.10, 0.28, matCol, cx, shaftBase + shaftH - 0.10, cz);
        addBox(cg, 0.34, 0.12, 0.34, matCol, cx, shaftBase + shaftH, cz);
      }
    }

    // Pointed-arch glazed statue niche facing +Z
    {
      const nz = 0.57;
      const ny = shaftBase + 0.96;
      // Dark burgundy wood Gothic surround trim
      addBox(cg, 0.72, 0.96, 0.10, matWoodTrim, 0, ny - 0.12, nz - 0.01);
      addGothicPointedHood(cg, 0.76, 0.44, 0.12, 0.07, matWoodTrim, 0, ny + 0.34, nz + 0.01, 0);
      // Soft sky-blue painted interior backing
      addBox(cg, 0.58, 0.86, 0.08, matNicheSky, 0, ny - 0.12, nz + 0.01);
      // Marian / saint statue silhouette inside niche
      const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.10, 0.44, 8), matStatueRobe);
      robe.position.set(0, ny - 0.26, nz + 0.065);
      cg.add(robe);
      const cloak = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.115, 0.28, 8, 1, false, Math.PI * 0.5, Math.PI), matStatueCloak);
      cloak.position.set(0, ny - 0.18, nz + 0.065);
      cg.add(cloak);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), matStatueRobe);
      head.position.set(0, ny + 0.02, nz + 0.065);
      cg.add(head);
      const halo = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 12), matGold);
      halo.rotation.x = Math.PI * 0.5;
      halo.position.set(0, ny + 0.02, nz + 0.052);
      cg.add(halo);
      // Floral bouquet accents
      addBox(cg, 0.11, 0.08, 0.06, matLeaf, -0.18, ny - 0.45, nz + 0.062);
      addBox(cg, 0.065, 0.055, 0.05, matFlowerRed, -0.19, ny - 0.40, nz + 0.072);
      addBox(cg, 0.065, 0.055, 0.05, matFlowerPink, -0.14, ny - 0.41, nz + 0.072);
      // Warm glowing vigil candle / sanctuary lamp (kind=7!)
      addBox(cg, 0.08, 0.14, 0.06, matLamp, 0.18, ny - 0.40, nz + 0.068);
      // Subtle protective niche glass pane
      addBox(cg, 0.60, 0.88, 0.02, matGlassNiche, 0, ny - 0.12, nz + 0.115);
    }

    // Flared bell-cast pyramidal dark slate/metal roof (matching HB1 silhouette!)
    const roofBaseY = shaftBase + shaftH + 0.28;
    addBellCastPyramidRoof(cg, 1.06, 0.82, 0.44, 1.18, matCap, roofBaseY);

    // Delicate wrought-iron patriarchal cross on apex
    const cY = roofBaseY + 1.18;
    const crossOrb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), matIron);
    crossOrb.position.set(0, cY + 0.03, 0);
    cg.add(crossOrb);
    addBox(cg, 0.04, 0.78, 0.04, matIron, 0, cY + 0.42, 0);
    addBox(cg, 0.40, 0.038, 0.038, matIron, 0, cY + 0.54, 0);
    // Subtle angled crossbar characteristic of Podkarpackie forged crosses
    const lowBar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.032, 0.032), matIron);
    lowBar.position.set(0, cY + 0.36, 0);
    lowBar.rotation.z = 0.28;
    cg.add(lowBar);

    // Low wrought-iron spear-picket fence enclosure (InstancedMesh via addFenceSegment!)
    const fHalf = 1.95;
    const fenceSegs: [number, number, number, number][] = [
      [-fHalf, -fHalf, fHalf, -fHalf],
      [fHalf, -fHalf, fHalf, fHalf],
      [-fHalf, fHalf, -fHalf, -fHalf],
      [-fHalf, fHalf, -0.58, fHalf],
      [0.58, fHalf, fHalf, fHalf],
    ];
    for (const [ax, az, bx, bz] of fenceSegs) {
      const [wax, waz] = rotXZ(ax, az, rotY);
      const [wbx, wbz] = rotXZ(bx, bz, rotY);
      addFenceSegment(group, terrain, wx, wz, wax, waz, wbx, wbz, 0.04, 0.96, matIron, matIron, 1.9, [0.16, 0.80], true);
    }

    collision.addRect(wx, wz, 1.35, 1.35);
    exclusions.push({ cx: wx, cz: wz, radius: 3.5 });
  };

  // Chapel 1: West of church entrance gate along DW 881 shoulder, facing south toward road
  buildKapliczka(-4.8, 145.6, 0.08, 'whitewash');
  // Chapel 2: Scenic west approach road shoulder toward Muzeum Rodziny Ulmów, facing east
  buildKapliczka(214.0, 22.0, Math.PI * 0.5, 'cream-brick');
  // Chapel 3: Western village edge shoulder near footpath & DW 881, facing south-southwest
  buildKapliczka(-110.0, 88.0, -0.35, 'stone-classic');

  return { group, exclusions };
}
