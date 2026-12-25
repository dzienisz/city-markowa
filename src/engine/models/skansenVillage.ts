import * as THREE from 'three';
import { createNearMaterial } from '../shaders';
import {
  ModelBuildResult,
  ModelContext,
  addBox,
  addChimney,
  addFenceSegment,
  addGableRoof,
  addGableWallZ,
  addHippedRoof,
  addSignBoard,
  createCanvasTex,
  makeTriGeom,
  pushQuadVerts,
  sampleFootprint,
} from './shared';

/** Shared warm Subcarpathian folk palette (true sRGB hex for createNearMaterial). */
const COL = {
  timber: 0x835e40,
  timberDark: 0x5e422d,
  timberWeathered: 0x4c3626,
  timberLight: 0x9b7754,
  thatch: 0xbfa05c,
  thatchLight: 0xcfb26f,
  thatchDark: 0x9e8145,
  shingle: 0x5a4635,
  whitewash: 0xe2dbce,
  whitewashTrim: 0xd5cdbd,
  brick: 0x964c38,
  pantile: 0x9f4f36,
  stone: 0x767066,
  stonePale: 0x989184,
  iron: 0x2f3237,
  glass: 0x22303c,
  ember: 0xe66d20,
  dirt: 0x927c5e,
  dirtEdge: 0x816d52,
  wattle: 0x7b6344,
  shutterGreen: 0x3f5b43,
  shutterBlue: 0x466378,
  foliage: 0x5b7c3c,
  foliageLight: 0x6f9147,
  flowerRed: 0xc4483a,
  flowerYellow: 0xdfb23e,
  storkWhite: 0xefede6,
  storkBlack: 0x232528,
  storkRed: 0xb83c28,
};

interface SkansenMats {
  timber: THREE.ShaderMaterial;
  timberDark: THREE.ShaderMaterial;
  timberWeathered: THREE.ShaderMaterial;
  timberLight: THREE.ShaderMaterial;
  thatch: THREE.ShaderMaterial;
  thatchLight: THREE.ShaderMaterial;
  thatchDark: THREE.ShaderMaterial;
  shingle: THREE.ShaderMaterial;
  whitewash: THREE.ShaderMaterial;
  whitewashTrim: THREE.ShaderMaterial;
  brick: THREE.ShaderMaterial;
  pantile: THREE.ShaderMaterial;
  stone: THREE.ShaderMaterial;
  stonePale: THREE.ShaderMaterial;
  iron: THREE.ShaderMaterial;
  glass: THREE.ShaderMaterial;
  water: THREE.ShaderMaterial;
  ember: THREE.ShaderMaterial;
  dirt: THREE.ShaderMaterial;
  dirtEdge: THREE.ShaderMaterial;
  wattle: THREE.ShaderMaterial;
  shutterGreen: THREE.ShaderMaterial;
  shutterBlue: THREE.ShaderMaterial;
  foliage: THREE.ShaderMaterial;
  foliageLight: THREE.ShaderMaterial;
  flowerRed: THREE.ShaderMaterial;
  flowerYellow: THREE.ShaderMaterial;
  storkWhite: THREE.ShaderMaterial;
  storkBlack: THREE.ShaderMaterial;
  storkRed: THREE.ShaderMaterial;
}

function createMaterials(uniforms: ModelContext['uniforms']): SkansenMats {
  return {
    timber: createNearMaterial(3, COL.timber, uniforms),
    timberDark: createNearMaterial(3, COL.timberDark, uniforms),
    timberWeathered: createNearMaterial(3, COL.timberWeathered, uniforms),
    timberLight: createNearMaterial(3, COL.timberLight, uniforms),
    thatch: createNearMaterial(3, COL.thatch, uniforms, { doubleSide: true }),
    thatchLight: createNearMaterial(3, COL.thatchLight, uniforms, { doubleSide: true }),
    thatchDark: createNearMaterial(3, COL.thatchDark, uniforms, { doubleSide: true }),
    shingle: createNearMaterial(3, COL.shingle, uniforms, { doubleSide: true }),
    whitewash: createNearMaterial(0, COL.whitewash, uniforms),
    whitewashTrim: createNearMaterial(0, COL.whitewashTrim, uniforms),
    brick: createNearMaterial(1, COL.brick, uniforms),
    pantile: createNearMaterial(1, COL.pantile, uniforms, { doubleSide: true }),
    stone: createNearMaterial(4, COL.stone, uniforms),
    stonePale: createNearMaterial(4, COL.stonePale, uniforms),
    iron: createNearMaterial(6, COL.iron, uniforms),
    glass: createNearMaterial(5, COL.glass, uniforms, { emitNight: 0.9 }),
    water: createNearMaterial(5, 0x1c3a4a, uniforms, { emitNight: 0.0 }),
    ember: createNearMaterial(7, COL.ember, uniforms),
    dirt: createNearMaterial(0, COL.dirt, uniforms),
    dirtEdge: createNearMaterial(0, COL.dirtEdge, uniforms),
    wattle: createNearMaterial(3, COL.wattle, uniforms),
    shutterGreen: createNearMaterial(3, COL.shutterGreen, uniforms),
    shutterBlue: createNearMaterial(3, COL.shutterBlue, uniforms),
    foliage: createNearMaterial(0, COL.foliage, uniforms),
    foliageLight: createNearMaterial(0, COL.foliageLight, uniforms),
    flowerRed: createNearMaterial(0, COL.flowerRed, uniforms),
    flowerYellow: createNearMaterial(0, COL.flowerYellow, uniforms),
    storkWhite: createNearMaterial(0, COL.storkWhite, uniforms),
    storkBlack: createNearMaterial(0, COL.storkBlack, uniforms),
    storkRed: createNearMaterial(0, COL.storkRed, uniforms),
  };
}

/**
 * Adds a terrain-hugging courtyard dirt mesh patch inside local group coordinates.
 */
function addCourtyardPatch(
  parent: THREE.Object3D,
  terrain: ModelContext['terrain'],
  originX: number,
  originZ: number,
  cx: number,
  cz: number,
  width: number,
  depth: number,
  mat: THREE.Material,
  lift = 0.055,
  segX = 8,
  segZ = 8
): void {
  const verts: number[] = [];
  const uvs: number[] = [];
  const hw = width * 0.5;
  const hd = depth * 0.5;

  const hAt = (lx: number, lz: number) =>
    terrain.getHeightAt(originX + cx + lx, originZ + cz + lz) + lift;

  for (let ix = 0; ix < segX; ix++) {
    const u0 = ix / segX;
    const u1 = (ix + 1) / segX;
    const x0 = -hw + width * u0;
    const x1 = -hw + width * u1;
    for (let iz = 0; iz < segZ; iz++) {
      const v0 = iz / segZ;
      const v1 = (iz + 1) / segZ;
      const z0 = -hd + depth * v0;
      const z1 = -hd + depth * v1;
      const p00: [number, number, number] = [cx + x0, hAt(x0, z0), cz + z0];
      const p01: [number, number, number] = [cx + x0, hAt(x0, z1), cz + z1];
      const p11: [number, number, number] = [cx + x1, hAt(x1, z1), cz + z1];
      const p10: [number, number, number] = [cx + x1, hAt(x1, z0), cz + z0];
      pushQuadVerts(verts, p00, p01, p11, p10);
      uvs.push(u0, v0, u0, v1, u1, v1, u0, v0, u1, v1, u1, v0);
    }
  }
  const mesh = new THREE.Mesh(makeTriGeom(verts, uvs), mat);
  parent.add(mesh);
}

/**
 * Adds stepped Markowa golden straw thatch hipped / half-hipped roof (naczółkowy/kopertowy)
 * with horizontal straw tiers (schody) and crossed wooden ridge pins (kalenica).
 */
function addSteppedThatchRoof(
  parent: THREE.Object3D,
  width: number,
  length: number,
  rise: number,
  overhangX: number,
  overhangZ: number,
  eaveY: number,
  mats: SkansenMats,
  halfHipped = true,
  tierCount = 5
): void {
  const hw = width * 0.5 + overhangX;
  const hl = length * 0.5 + overhangZ;
  const ridgeHalf = halfHipped
    ? Math.max(0.6, hl - hw * 0.72)
    : Math.max(0.35, hl - hw * 0.92);

  // Core sloped thatch shell
  const v: number[] = [];
  // West & East long slopes
  pushQuadVerts(v, [-hw, 0, -hl], [-hw, 0, hl], [0, rise, ridgeHalf], [0, rise, -ridgeHalf]);
  pushQuadVerts(v, [hw, 0, hl], [hw, 0, -hl], [0, rise, -ridgeHalf], [0, rise, ridgeHalf]);
  // South & North hip slopes
  v.push(-hw, 0, hl, hw, 0, hl, 0, rise, ridgeHalf);
  v.push(hw, 0, -hl, -hw, 0, -hl, 0, rise, -ridgeHalf);
  // Thick eave underside so upward views look solid
  const thick = 0.24;
  pushQuadVerts(v, [-hw, -thick, hl], [-hw, -thick, -hl], [0, rise - thick, -ridgeHalf], [0, rise - thick, ridgeHalf]);
  pushQuadVerts(v, [hw, -thick, -hl], [hw, -thick, hl], [0, rise - thick, ridgeHalf], [0, rise - thick, -ridgeHalf]);
  v.push(hw, -thick, hl, -hw, -thick, hl, 0, rise - thick, ridgeHalf);
  v.push(-hw, -thick, -hl, hw, -thick, -hl, 0, rise - thick, -ridgeHalf);
  // Eave fascia lips
  pushQuadVerts(v, [-hw, -thick, -hl], [-hw, -thick, hl], [-hw, 0, hl], [-hw, 0, -hl]);
  pushQuadVerts(v, [hw, -thick, hl], [hw, -thick, -hl], [hw, 0, -hl], [hw, 0, hl]);
  pushQuadVerts(v, [-hw, -thick, hl], [hw, -thick, hl], [hw, 0, hl], [-hw, 0, hl]);
  pushQuadVerts(v, [hw, -thick, -hl], [-hw, -thick, -hl], [-hw, 0, -hl], [hw, 0, -hl]);

  const core = new THREE.Mesh(makeTriGeom(v), mats.thatch);
  core.position.y = eaveY;
  parent.add(core);

  // Characteristic stepped horizontal straw bundles (schody) on all four slopes
  const slopeAngleX = Math.atan2(rise, hw);
  for (let i = 1; i < tierCount; i++) {
    const t = i / tierCount;
    const tierY = eaveY + t * rise;
    const tierW = hw * (1 - t);
    const tierL = hl * (1 - t) + ridgeHalf * t;
    const tierMat = i % 2 === 0 ? mats.thatchLight : mats.thatchDark;
    const bandH = 0.14;
    const bandD = 0.22;

    // West & East stepped ledges
    addBox(parent, bandD, bandH, tierL * 2 + 0.08, tierMat, -tierW - 0.04, tierY, 0, 0, 0, -slopeAngleX * 0.16);
    addBox(parent, bandD, bandH, tierL * 2 + 0.08, tierMat, tierW + 0.04, tierY, 0, 0, 0, slopeAngleX * 0.16);
    // North & South hip ledges
    addBox(parent, tierW * 2 + 0.08, bandH, bandD, tierMat, 0, tierY, tierL + 0.04);
    addBox(parent, tierW * 2 + 0.08, bandH, bandD, tierMat, 0, tierY, -tierL - 0.04);
  }

  // Straw ridge cap (kalenica) + crossed wooden ridge pins (kołki/krzyżaki)
  const ridgeLen = ridgeHalf * 2 + 0.35;
  addBox(parent, 0.56, 0.28, ridgeLen, mats.thatchLight, 0, eaveY + rise + 0.06, 0);
  const pinCount = Math.max(4, Math.floor(ridgeLen / 0.52));
  for (let p = 0; p < pinCount; p++) {
    const pz = -ridgeHalf + (ridgeHalf * 2 * p) / Math.max(1, pinCount - 1);
    addBox(parent, 0.07, 0.72, 0.07, mats.timberDark, -0.1, eaveY + rise + 0.22, pz, 0, 0, 0.58);
    addBox(parent, 0.07, 0.72, 0.07, mats.timberDark, 0.1, eaveY + rise + 0.22, pz, 0, 0, -0.58);
  }
}

/**
 * Adds alternating protruding notched log corners (węgły) on all four vertical edges.
 */
function addNotchedCorners(
  parent: THREE.Object3D,
  width: number,
  length: number,
  wallH: number,
  baseY: number,
  mat: THREE.Material,
  courses = 7,
  protrude = 0.28
): void {
  const hw = width * 0.5;
  const hl = length * 0.5;
  const stepH = wallH / courses;
  const logH = stepH * 0.74;
  for (let i = 0; i < courses; i++) {
    const cy = baseY + (i + 0.5) * stepH;
    const alongX = i % 2 === 0;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        if (alongX) {
          addBox(parent, protrude * 1.45, logH, 0.24, mat, sx * (hw + protrude * 0.35), cy, sz * (hl - 0.18));
        } else {
          addBox(parent, 0.24, logH, protrude * 1.45, mat, sx * (hw - 0.18), cy, sz * (hl + protrude * 0.35));
        }
      }
    }
  }
}

/**
 * Adds a recessed Polish folk cottage window with 4-pane mullions, sill, and optional shutters.
 */
function addFolkWindow(
  parent: THREE.Object3D,
  w: number,
  h: number,
  matGlass: THREE.Material,
  matFrame: THREE.Material,
  x: number,
  y: number,
  z: number,
  rotY = 0,
  matShutter?: THREE.Material
): void {
  const wg = new THREE.Group();
  wg.position.set(x, y, z);
  wg.rotation.y = rotY;
  // Outer casing & recessed glass
  addBox(wg, w + 0.18, h + 0.18, 0.12, matFrame, 0, 0, 0.02);
  addBox(wg, w, h, 0.1, matGlass, 0, 0, 0.06);
  // Crisp cross mullions (4 panes)
  addBox(wg, 0.055, h + 0.02, 0.06, matFrame, 0, 0, 0.11);
  addBox(wg, w + 0.02, 0.055, 0.06, matFrame, 0, 0.06, 0.11);
  // Sill & lintel
  addBox(wg, w + 0.28, 0.08, 0.18, matFrame, 0, -h * 0.5 - 0.06, 0.08);
  addBox(wg, w + 0.24, 0.08, 0.14, matFrame, 0, h * 0.5 + 0.07, 0.06);
  if (matShutter) {
    const sw = w * 0.48;
    addBox(wg, sw, h + 0.04, 0.05, matShutter, -w * 0.5 - sw * 0.5 - 0.08, 0, 0.08, 0, -0.18, 0);
    addBox(wg, sw, h + 0.04, 0.05, matShutter, w * 0.5 + sw * 0.5 + 0.08, 0, 0.08, 0, 0.18, 0);
  }
  parent.add(wg);
}

/** Split half-log bench supported on two tree-stump cylinders (as in skansen.webp). */
function addBenchOnStumps(
  parent: THREE.Object3D,
  length: number,
  x: number,
  baseY: number,
  z: number,
  rotY: number,
  mats: SkansenMats
): void {
  const bg = new THREE.Group();
  bg.position.set(x, baseY, z);
  bg.rotation.y = rotY;
  for (const offset of [-length * 0.34, length * 0.34]) {
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 0.44, 8), mats.timberWeathered);
    stump.position.set(offset, 0.22, 0);
    bg.add(stump);
  }
  addBox(bg, length, 0.11, 0.38, mats.timberLight, 0, 0.46, 0);
  addBox(bg, length - 0.08, 0.08, 0.34, mats.timberDark, 0, 0.41, 0);
  parent.add(bg);
}

/** Spoked wooden cart/wagon wheel. */
function addWoodenWheel(
  parent: THREE.Object3D,
  radius: number,
  tube: number,
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
  mats: SkansenMats,
  spokes = 8
): THREE.Group {
  const wg = new THREE.Group();
  wg.position.set(x, y, z);
  wg.rotation.set(rx, ry, rz);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 6, 16), mats.timberWeathered);
  wg.add(rim);
  const tire = new THREE.Mesh(new THREE.TorusGeometry(radius + tube * 0.55, tube * 0.28, 5, 16), mats.iron);
  wg.add(tire);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(tube * 1.9, tube * 2.1, tube * 3.8, 8), mats.timberDark);
  hub.rotation.x = Math.PI * 0.5;
  wg.add(hub);
  for (let i = 0; i < spokes; i++) {
    const ang = (i * Math.PI * 2) / spokes;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(tube * 0.72, radius * 1.92, tube * 0.55), mats.timber);
    spoke.rotation.z = ang;
    wg.add(spoke);
  }
  parent.add(wg);
  return wg;
}

/** Giant wooden mill/kierat cogwheel leaning against the barn wall (as in Markowa photos). */
function addGiantCogwheel(
  parent: THREE.Object3D,
  x: number,
  baseY: number,
  z: number,
  rotY: number,
  mats: SkansenMats
): void {
  const cg = new THREE.Group();
  cg.position.set(x, baseY + 1.55, z);
  cg.rotation.order = 'YXZ';
  cg.rotation.y = rotY;
  cg.rotation.x = -0.14;
  const r = 1.52;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.14, 7, 24), mats.timberWeathered);
  cg.add(ring);
  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(r - 0.18, 0.08, 6, 20), mats.timberDark);
  cg.add(innerRing);
  const toothCount = 24;
  for (let i = 0; i < toothCount; i++) {
    const a = (i * Math.PI * 2) / toothCount;
    const tx = Math.cos(a) * (r + 0.16);
    const ty = Math.sin(a) * (r + 0.16);
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.11), mats.timberLight);
    tooth.position.set(tx, ty, 0.04);
    tooth.rotation.z = a;
    cg.add(tooth);
  }
  for (let i = 0; i < 4; i++) {
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.14, r * 1.9, 0.1), mats.timberDark);
    cross.rotation.z = (i * Math.PI) / 4;
    cg.add(cross);
  }
  parent.add(cg);
}

/** Low woven willow-branch wattle fence (płot pleciony) for the cottage herb garden. */
function addWattleFence(
  parent: THREE.Object3D,
  terrain: ModelContext['terrain'],
  originX: number,
  originZ: number,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  height: number,
  mats: SkansenMats
): void {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const yaw = Math.atan2(x1 - x0, z1 - z0);
  const stakes = Math.max(2, Math.ceil(len / 0.65));
  for (let i = 0; i <= stakes; i++) {
    const t = i / stakes;
    const px = x0 + (x1 - x0) * t;
    const pz = z0 + (z1 - z0) * t;
    const gy = terrain.getHeightAt(originX + px, originZ + pz);
    const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.04, height + 0.18, 5), mats.timberDark);
    stake.position.set(px, gy + (height + 0.08) * 0.5 - 0.06, pz);
    parent.add(stake);
  }
  const ya = terrain.getHeightAt(originX + x0, originZ + z0);
  const yb = terrain.getHeightAt(originX + x1, originZ + z1);
  const mx = (x0 + x1) * 0.5;
  const mz = (z0 + z1) * 0.5;
  const my = (ya + yb) * 0.5;
  const slope = Math.atan2(yb - ya, len);
  const span = Math.hypot(len, yb - ya);
  const panel = new THREE.Group();
  panel.position.set(mx, my, mz);
  panel.rotation.order = 'YXZ';
  panel.rotation.y = yaw;
  panel.rotation.x = -slope;
  const rows = 5;
  for (let r = 0; r < rows; r++) {
    const ry = 0.12 + (r / Math.max(1, rows - 1)) * (height - 0.16);
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.075, span),
      r % 2 === 0 ? mats.wattle : mats.timber
    );
    rail.position.set(0, ry, 0);
    panel.add(rail);
  }
  parent.add(panel);
}

/** Small traditional Polish fruit tree with lime-whitewashed lower trunk (seen in skansen.webp). */
function addWhitewashedTree(
  parent: THREE.Object3D,
  x: number,
  baseY: number,
  z: number,
  scale: number,
  mats: SkansenMats
): void {
  const tg = new THREE.Group();
  tg.position.set(x, baseY, z);
  tg.scale.setScalar(scale);
  // Whitewashed lower trunk
  const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.21, 1.35, 8), mats.whitewash);
  lower.position.y = 0.65;
  tg.add(lower);
  // Bark upper trunk + fork
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 1.25, 7), mats.timberWeathered);
  upper.position.y = 1.9;
  tg.add(upper);
  // Layered orchard crown puffs
  const crowns: [number, number, number, number, THREE.Material][] = [
    [0, 3.25, 0, 1.22, mats.foliage],
    [-0.65, 2.95, 0.35, 0.85, mats.foliageLight],
    [0.72, 3.05, -0.25, 0.88, mats.foliage],
    [0.12, 3.9, 0.22, 0.78, mats.foliageLight],
  ];
  for (const [cx, cy, cz, r, mat] of crowns) {
    const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), mat);
    puff.position.set(cx, cy, cz);
    puff.scale.set(1.12, 0.84, 1.05);
    tg.add(puff);
  }
  parent.add(tg);
}

/** Wooden barrel prop. */
function addBarrel(
  parent: THREE.Object3D,
  x: number,
  baseY: number,
  z: number,
  mats: SkansenMats
): void {
  const bg = new THREE.Group();
  bg.position.set(x, baseY, z);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.76, 10), mats.timber);
  body.position.y = 0.38;
  bg.add(body);
  for (const hy of [0.18, 0.58]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.275, 0.018, 5, 12), mats.iron);
    hoop.rotation.x = Math.PI * 0.5;
    hoop.position.y = hy;
    bg.add(hoop);
  }
  parent.add(bg);
}

/** Small stacked firewood pile under cottage eaves. */
function addFirewoodStack(
  parent: THREE.Object3D,
  x: number,
  baseY: number,
  z: number,
  rotY: number,
  mats: SkansenMats
): void {
  const fg = new THREE.Group();
  fg.position.set(x, baseY, z);
  fg.rotation.y = rotY;
  for (let row = 0; row < 4; row++) {
    const count = 6 - Math.floor(row * 0.5);
    for (let i = 0; i < count; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.58, 6), row % 2 === 0 ? mats.timberLight : mats.timberDark);
      log.rotation.x = Math.PI * 0.5;
      log.position.set((i - (count - 1) * 0.5) * 0.19, 0.09 + row * 0.16, 0);
      fg.add(log);
    }
  }
  parent.add(fg);
}

/** Wooden farm cart (wóz drabiniasty) or open-yard wagon. */
function addLadderCart(
  parent: THREE.Object3D,
  x: number,
  baseY: number,
  z: number,
  rotY: number,
  mats: SkansenMats
): void {
  const cart = new THREE.Group();
  cart.position.set(x, baseY, z);
  cart.rotation.y = rotY;
  // Four spoked wheels
  addWoodenWheel(cart, 0.56, 0.055, -0.88, 0.58, -1.2, 0, Math.PI * 0.5, 0, mats);
  addWoodenWheel(cart, 0.56, 0.055, 0.88, 0.58, -1.2, 0, Math.PI * 0.5, 0, mats);
  addWoodenWheel(cart, 0.48, 0.052, -0.86, 0.5, 1.18, 0, Math.PI * 0.5, 0, mats);
  addWoodenWheel(cart, 0.48, 0.052, 0.86, 0.5, 1.18, 0, Math.PI * 0.5, 0, mats);
  // Axles & undercarriage
  addBox(cart, 1.88, 0.12, 0.12, mats.timberDark, 0, 0.56, -1.2);
  addBox(cart, 1.84, 0.12, 0.12, mats.timberDark, 0, 0.5, 1.18);
  addBox(cart, 1.38, 0.11, 3.25, mats.timber, 0, 0.72, 0);
  // Tilted side ladder rails (drabiny)
  for (const sx of [-1, 1]) {
    const side = new THREE.Group();
    side.position.set(sx * 0.72, 0.75, 0);
    side.rotation.z = -sx * 0.34;
    addBox(side, 0.06, 0.07, 3.45, mats.timberDark, 0, 0.1, 0);
    addBox(side, 0.06, 0.07, 3.45, mats.timberDark, 0, 0.74, 0);
    for (let r = 0; r < 7; r++) {
      addBox(side, 0.045, 0.68, 0.045, mats.timberLight, 0, 0.42, -1.42 + r * 0.47);
    }
    cart.add(side);
  }
  // Long wagon tongue (dyszel) resting down slightly forward
  addBox(cart, 0.1, 0.1, 2.35, mats.timberWeathered, 0, 0.38, 2.25, 0.14, 0, 0);
  parent.add(cart);
}

/** Traditional wooden sleigh (sanie) seen in 02023_1038_skansen_in_markowa_jpg.jpg. */
function addWoodenSleigh(
  parent: THREE.Object3D,
  x: number,
  baseY: number,
  z: number,
  rotY: number,
  mats: SkansenMats
): void {
  const sg = new THREE.Group();
  sg.position.set(x, baseY, z);
  sg.rotation.y = rotY;
  // Curved wooden runners
  for (const sx of [-0.55, 0.55]) {
    addBox(sg, 0.1, 0.12, 2.35, mats.timberWeathered, sx, 0.06, 0);
    addBox(sg, 0.1, 0.1, 0.65, mats.timberWeathered, sx, 0.24, 1.32, -0.58, 0, 0);
    addBox(sg, 0.09, 0.38, 0.09, mats.timberDark, sx, 0.28, -0.78);
    addBox(sg, 0.09, 0.38, 0.09, mats.timberDark, sx, 0.28, 0.65);
  }
  // Plank sleigh box
  addBox(sg, 1.24, 0.1, 1.85, mats.timberLight, 0, 0.46, -0.05);
  addBox(sg, 0.08, 0.46, 1.85, mats.timber, -0.64, 0.68, -0.05, 0, 0, 0.22);
  addBox(sg, 0.08, 0.46, 1.85, mats.timber, 0.64, 0.68, -0.05, 0, 0, -0.22);
  addBox(sg, 1.26, 0.42, 0.08, mats.timber, 0, 0.66, -0.96);
  parent.add(sg);
}

/**
 * Builds the upgraded Markowa Open-Air Museum ("Zagroda-Muzeum Wsi Markowa").
 * Pure createNearMaterial only; animates the Wiatrak Koźlak (1946) lattice sails.
 */
export function buildSkansenVillage(ctx: ModelContext): ModelBuildResult {
  const { data, terrain, collision, uniforms } = ctx;
  const landmark = data.landmarks.find((l) => l.id === 'skansen-markowa');
  const lx = landmark ? landmark.x : 307.2;
  const lz = landmark ? landmark.z : -251.6;

  const root = new THREE.Group();
  root.name = 'skansen-markowa';

  const g = new THREE.Group();
  g.position.set(lx, 0, lz);
  root.add(g);

  const mats = createMaterials(uniforms);
  const anchorY = (x: number, z: number, hw: number, hd: number) =>
    sampleFootprint(terrain, lx + x, lz + z, hw, hd, 4);

  /* -------------------------------------------------------------------------- */
  /* Courtyard Packed-Earth Pads (terrain-hugging)                              */
  /* -------------------------------------------------------------------------- */
  addCourtyardPatch(g, terrain, lx, lz, 0.5, 1.5, 18.0, 26.0, mats.dirt, 0.05, 10, 14);
  addCourtyardPatch(g, terrain, lx, lz, 0.0, 16.5, 6.2, 8.8, mats.dirtEdge, 0.045, 5, 6);
  addCourtyardPatch(g, terrain, lx, lz, -7.2, 2.0, 7.6, 5.2, mats.dirtEdge, 0.048, 4, 4);
  addCourtyardPatch(g, terrain, lx, lz, 8.2, -5.5, 7.2, 9.4, mats.dirtEdge, 0.048, 4, 5);
  addCourtyardPatch(g, terrain, lx, lz, 8.0, 6.0, 6.8, 12.2, mats.dirtEdge, 0.048, 4, 6);

  /* -------------------------------------------------------------------------- */
  /* 1. Chałupa Kmieca przysłupowa (1874) — Hero whitewashed timber-post house  */
  /* -------------------------------------------------------------------------- */
  {
    const cx = -13.5;
    const cz = 2.0;
    const w = 6.4;
    const l = 13.4;
    const h = 2.75;
    const fp = anchorY(cx, cz, w * 0.5 + 0.8, l * 0.5 + 0.8);
    const fy = Math.max(fp.centerY + 0.28, fp.maxY + 0.08);
    const deepBot = fp.minY - 3.5;

    const cot = new THREE.Group();
    cot.position.set(cx, 0, cz);
    g.add(cot);

    // Stone plinth deep to minY - 3.5
    const pH = fy - deepBot;
    addBox(cot, w + 0.36, pH, l + 0.36, mats.stone, 0, deepBot + pH * 0.5, 0);
    // Low whitewashed horizontal log walls + protruding notched corner ends
    addBox(cot, w, h, l, mats.whitewash, 0, fy + h * 0.5, 0);
    addNotchedCorners(cot, w, l, h, fy, mats.whitewashTrim, 8, 0.24);
    // Subtle dark timber sill beam along base
    addBox(cot, w + 0.14, 0.22, l + 0.14, mats.timberDark, 0, fy + 0.11, 0);
    // Faint horizontal log course ribs on long walls for crisp sunlit shadow lines
    for (let i = 1; i <= 5; i++) {
      const ly = fy + 0.22 + i * 0.42;
      addBox(cot, 0.05, 0.06, l - 0.1, mats.whitewashTrim, w * 0.5 + 0.01, ly, 0);
      addBox(cot, 0.05, 0.06, l - 0.1, mats.whitewashTrim, -w * 0.5 - 0.01, ly, 0);
    }

    // Iconic external PRZYSŁUP vertical oak posts & diagonal knee braces (mieczyki)
    const postZs = [-6.1, -2.9, 0.2, 3.1, 6.1];
    for (const side of [-1, 1]) {
      const px = side * (w * 0.5 + 0.34);
      // Wall plate beam carried by przysłup posts
      addBox(cot, 0.26, 0.24, l + 0.85, mats.timberDark, px, fy + h - 0.08, 0);
      for (const pz of postZs) {
        addBox(cot, 0.24, h - 0.05, 0.24, mats.timberDark, px, fy + (h - 0.05) * 0.5, pz);
        // Stone pad under each external post
        addBox(cot, 0.34, 0.2, 0.34, mats.stonePale, px, fy + 0.08, pz);
        // Paired diagonal knee braces supporting the overhanging plate
        if (pz > -5.5) {
          addBox(cot, 0.14, 0.14, 0.95, mats.timberWeathered, px, fy + h - 0.42, pz - 0.38, 0.78, 0, 0);
        }
        if (pz < 5.5) {
          addBox(cot, 0.14, 0.14, 0.95, mats.timberWeathered, px, fy + h - 0.42, pz + 0.38, -0.78, 0, 0);
        }
      }
    }

    // Massive half-hipped stepped golden straw thatched roof with ridge pins
    addSteppedThatchRoof(cot, w, l, 4.35, 1.08, 0.95, fy + h - 0.08, mats, true, 6);

    // Classic brick chimney emerging cleanly off the ridge
    addChimney(cot, 0.92, 2.3, 0.92, mats.brick, mats.stonePale, -0.25, fy + h + 3.05, -0.9);

    // Recessed dark oak front plank door (between central przysłup posts facing courtyard +X)
    addBox(cot, 0.16, 2.08, 1.38, mats.timberDark, w * 0.5 + 0.04, fy + 1.04, -1.35);
    addBox(cot, 0.12, 1.92, 1.12, mats.timberWeathered, w * 0.5 + 0.08, fy + 0.98, -1.35);
    // Plank threshold & porch step
    addBox(cot, 0.78, 0.16, 1.55, mats.timberLight, w * 0.5 + 0.42, fy + 0.08, -1.35);

    // 4-pane folk windows with carved green shutters facing courtyard (+X) & back (-X)
    for (const wz of [-4.55, 1.65, 4.65]) {
      addFolkWindow(cot, 0.92, 1.0, mats.glass, mats.timberDark, w * 0.5 + 0.03, fy + 1.52, wz, Math.PI * 0.5, mats.shutterGreen);
    }
    for (const wz of [-4.3, -1.2, 2.8]) {
      addFolkWindow(cot, 0.88, 0.96, mats.glass, mats.timberDark, -w * 0.5 - 0.03, fy + 1.52, wz, -Math.PI * 0.5, mats.shutterGreen);
    }
    // South gable end windows
    addFolkWindow(cot, 0.88, 0.96, mats.glass, mats.timberDark, -1.2, fy + 1.52, l * 0.5 + 0.03, 0, mats.shutterGreen);
    addFolkWindow(cot, 0.88, 0.96, mats.glass, mats.timberDark, 1.2, fy + 1.52, l * 0.5 + 0.03, 0, mats.shutterGreen);

    // Long split-log bench on stumps along the front wall + firewood stack
    addBenchOnStumps(cot, 3.2, w * 0.5 + 0.72, fy, 3.1, Math.PI * 0.5, mats);
    addFirewoodStack(cot, w * 0.5 + 0.65, fy, -4.6, Math.PI * 0.5, mats);
    addBarrel(cot, w * 0.5 + 0.9, fy, 5.75, mats);

    // Charming woven wattle-fenced cottage herb garden in front (+X)
    const gfY = terrain.getHeightAt(lx + cx + 4.8, lz + cz + 2.8);
    const gardenRuns: [number, number, number, number][] = [
      [cx + 3.85, cz + 0.4, cx + 6.3, cz + 0.4],
      [cx + 6.3, cz + 0.4, cx + 6.3, cz + 5.8],
      [cx + 6.3, cz + 5.8, cx + 3.85, cz + 5.8],
    ];
    for (const [x0, z0, x1, z1] of gardenRuns) {
      addWattleFence(g, terrain, lx, lz, x0, z0, x1, z1, 0.82, mats);
    }
    // Low flower & herb tufts inside the wattle garden
    const flowers: [number, number, THREE.Material][] = [
      [4.55, 1.5, mats.flowerRed],
      [5.4, 2.1, mats.flowerYellow],
      [4.8, 3.4, mats.foliageLight],
      [5.6, 4.1, mats.flowerRed],
      [4.5, 4.7, mats.flowerYellow],
      [5.3, 5.0, mats.foliage],
    ];
    for (const [fx, fz, fm] of flowers) {
      const fgy = terrain.getHeightAt(lx + cx + fx, lz + cz + fz);
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), mats.foliage);
      bush.position.set(cx + fx, fgy + 0.22, cz + fz);
      bush.scale.set(1.2, 0.72, 1.2);
      g.add(bush);
      const bloom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 0), fm);
      bloom.position.set(cx + fx + 0.06, fgy + 0.42, cz + fz - 0.05);
      g.add(bloom);
    }
    void gfY;

    collision.addRect(lx + cx, lz + cz, w * 0.5 + 0.55, l * 0.5 + 0.45);
  }

  /* -------------------------------------------------------------------------- */
  /* 2. Chata Biedniacka — Smaller whitewashed log cottage (skansen.webp!)      */
  /* -------------------------------------------------------------------------- */
  {
    const cx = -13.8;
    const cz = -11.6;
    const w = 5.6;
    const l = 7.0;
    const h = 2.48;
    const fp = anchorY(cx, cz, w * 0.5 + 0.6, l * 0.5 + 0.6);
    const fy = Math.max(fp.centerY + 0.26, fp.maxY + 0.08);
    const deepBot = fp.minY - 3.5;

    const bied = new THREE.Group();
    bied.position.set(cx, 0, cz);
    g.add(bied);

    const pH = fy - deepBot;
    addBox(bied, w + 0.3, pH, l + 0.3, mats.stone, 0, deepBot + pH * 0.5, 0);
    // Whitewashed horizontal logs with chunky notched protruding corners (węgły)
    addBox(bied, w, h, l, mats.whitewash, 0, fy + h * 0.5, 0);
    addNotchedCorners(bied, w, l, h, fy, mats.whitewashTrim, 7, 0.32);
    // Steep hipped stepped golden thatched roof with ridge pins
    addSteppedThatchRoof(bied, w, l, 4.15, 0.95, 0.95, fy + h - 0.08, mats, false, 6);
    // Red brick chimney poking cleanly out of the steep thatch
    addChimney(bied, 0.84, 2.25, 0.84, mats.brick, mats.stonePale, -0.35, fy + h + 2.75, -0.35);

    // Front (+X) plank door + two dark brown 4-pane windows + split-log bench on stumps
    addBox(bied, 0.14, 1.88, 1.08, mats.timberDark, w * 0.5 + 0.03, fy + 0.94, -1.55);
    addFolkWindow(bied, 0.82, 0.88, mats.glass, mats.timberDark, w * 0.5 + 0.03, fy + 1.38, 0.55, Math.PI * 0.5);
    addFolkWindow(bied, 0.82, 0.88, mats.glass, mats.timberDark, w * 0.5 + 0.03, fy + 1.38, 2.2, Math.PI * 0.5);
    // End wall windows matching skansen.webp
    addFolkWindow(bied, 0.82, 0.88, mats.glass, mats.timberDark, -1.15, fy + 1.38, l * 0.5 + 0.03, 0);
    addFolkWindow(bied, 0.82, 0.88, mats.glass, mats.timberDark, 1.15, fy + 1.38, l * 0.5 + 0.03, 0);
    addBenchOnStumps(bied, 3.05, 0, fy, l * 0.5 + 0.58, 0, mats);

    // Two iconic whitewashed-trunk orchard trees flanking Chata Biedniacka
    addWhitewashedTree(g, cx + 3.6, terrain.getHeightAt(lx + cx + 3.6, lz + cz + 4.3), cz + 4.3, 0.95, mats);
    addWhitewashedTree(g, cx - 4.1, terrain.getHeightAt(lx + cx - 4.1, lz + cz + 3.6), cz + 3.6, 0.88, mats);

    collision.addRect(lx + cx, lz + cz, w * 0.5 + 0.4, l * 0.5 + 0.4);
  }

  /* -------------------------------------------------------------------------- */
  /* 3. Spichlerz (sołek) — Raised dark timber log granary on corner stones     */
  /* -------------------------------------------------------------------------- */
  {
    const cx = -9.5;
    const cz = -17.6;
    const w = 4.6;
    const l = 4.2;
    const h = 2.45;
    const fp = anchorY(cx, cz, w * 0.5 + 0.5, l * 0.5 + 0.5);
    const fy = Math.max(fp.centerY + 0.42, fp.maxY + 0.25);
    const deepBot = fp.minY - 3.5;

    const gran = new THREE.Group();
    gran.position.set(cx, 0, cz);
    g.add(gran);

    // Raised on 4 stout pale corner foundation boulders reaching minY - 3.5
    const stoneH = fy - deepBot;
    for (const sx of [-1.9, 1.9]) {
      for (const sz of [-1.7, 1.7]) {
        addBox(gran, 0.72, stoneH, 0.72, mats.stonePale, sx, deepBot + stoneH * 0.5, sz);
      }
    }
    // Sill log frame + dark weathered horizontal log body with projecting notched corners
    addBox(gran, w + 0.16, 0.22, l + 0.16, mats.timberWeathered, 0, fy + 0.11, 0);
    addBox(gran, w, h, l, mats.timberWeathered, 0, fy + h * 0.5, 0);
    addNotchedCorners(gran, w, l, h, fy, mats.timberDark, 8, 0.34);
    // Mushroom-like wide projecting hipped thatched roof (markowa_spichlerz_jpg.jpg!)
    addSteppedThatchRoof(gran, w, l, 3.35, 1.18, 1.15, fy + h - 0.06, mats, false, 5);

    // Front (+Z) doorway with wooden frame, plank porch & 2 steps
    addBox(gran, 1.24, 1.92, 0.18, mats.timberDark, 0, fy + 0.96, l * 0.5 + 0.04);
    addBox(gran, 0.96, 1.74, 0.12, mats.iron, 0, fy + 0.9, l * 0.5 + 0.09);
    addBox(gran, 1.55, 0.14, 0.76, mats.timberLight, 0, fy + 0.04, l * 0.5 + 0.42);
    addBox(gran, 1.22, 0.12, 0.34, mats.timber, 0, fy - 0.16, l * 0.5 + 0.88);
    addBox(gran, 1.22, 0.12, 0.34, mats.timber, 0, fy - 0.34, l * 0.5 + 1.14);

    collision.addRect(lx + cx, lz + cz, w * 0.5 + 0.3, l * 0.5 + 0.3);
  }

  /* -------------------------------------------------------------------------- */
  /* 4. Wiatrak Koźlak (1946) — Post windmill with rotating Markowa sails!      */
  /* -------------------------------------------------------------------------- */
  let windmillSails: THREE.Group | null = null;
  {
    const wx = 0.0;
    const wz = -13.6;
    const fp = anchorY(wx, wz, 3.8, 3.8);
    const fy = Math.max(fp.centerY + 0.32, fp.maxY + 0.14);
    const deepBot = fp.minY - 3.5;

    const mill = new THREE.Group();
    mill.position.set(wx, 0, wz);
    g.add(mill);

    // Stone base pad reaching down to minY - 3.5
    const pH = fy - deepBot;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.85, pH, 8), mats.stone);
    pad.position.y = deepBot + pH * 0.5;
    mill.add(pad);

    // Crossed pivot trestle base (kozioł) resting on pale corner stones
    addBox(mill, 3.5, 0.46, 0.46, mats.timberDark, 0, fy + 0.23, 0);
    addBox(mill, 0.46, 0.46, 3.5, mats.timberDark, 0, fy + 0.23, 0);
    for (const [sx, sz] of [[-1.65, 0], [1.65, 0], [0, -1.65], [0, 1.65]]) {
      addBox(mill, 0.56, 0.24, 0.56, mats.stonePale, sx, fy + 0.06, sz);
    }
    const kingPost = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.46, 3.8, 8), mats.timberWeathered);
    kingPost.position.y = fy + 1.9;
    mill.add(kingPost);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI * 0.25;
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.55, 0.28), mats.timberDark);
      brace.position.set(Math.sin(a) * 0.85, fy + 1.15, Math.cos(a) * 0.85);
      brace.rotation.order = 'YXZ';
      brace.rotation.y = a;
      brace.rotation.x = -0.58;
      mill.add(brace);
    }

    // Elevated dark vertical clapboard mill body
    const bY = fy + 2.65;
    const bW = 3.85;
    const bH = 5.25;
    const bD = 4.35;
    addBox(mill, bW, bH, bD, mats.timberWeathered, 0, bY + bH * 0.5, 0);
    // Vertical clapboard battens (szalunek pionowy) for crisp silhouette
    for (let bx = -1.6; bx <= 1.61; bx += 0.64) {
      addBox(mill, 0.08, bH, 0.06, mats.timberDark, bx, bY + bH * 0.5, bD * 0.5 + 0.02);
      addBox(mill, 0.08, bH, 0.06, mats.timberDark, bx, bY + bH * 0.5, -bD * 0.5 - 0.02);
    }
    // Wooden shingle gable roof (gont)
    addGableRoof(mill, bW, bD, 1.95, 0.36, 0.42, mats.shingle, 0, bY + bH - 0.05, 0, 0.16);
    addGableWallZ(mill, bW, 1.95, 0.26, mats.timberWeathered, 0, bY + bH, bD * 0.5 - 0.12);
    addGableWallZ(mill, bW, 1.95, 0.26, mats.timberWeathered, 0, bY + bH, -bD * 0.5 + 0.12);

    // Mill side loft window & entrance hatch
    addFolkWindow(mill, 0.68, 0.82, mats.glass, mats.timberDark, bW * 0.5 + 0.03, bY + 3.15, 0.2, Math.PI * 0.5);
    addBox(mill, 0.14, 1.75, 0.96, mats.timberDark, -bW * 0.5 - 0.04, bY + 1.15, -0.4);

    // Rear wooden balcony, handrail, descending stairs & tail pole (dyszel)
    addBox(mill, 2.7, 0.18, 1.4, mats.timberDark, 0, bY + 0.22, -bD * 0.5 - 0.7);
    addBox(mill, 2.7, 0.08, 0.08, mats.timber, 0, bY + 1.12, -bD * 0.5 - 1.36);
    for (const rx of [-1.25, 1.25]) {
      addBox(mill, 0.1, 0.96, 0.1, mats.timberDark, rx, bY + 0.68, -bD * 0.5 - 1.36);
    }
    const stairLen = Math.hypot(3.8, 2.95);
    addBox(mill, 1.08, 0.14, stairLen, mats.timberDark, 0, fy + 1.5, -bD * 0.5 - 2.85, -0.66);
    // Tail pole (dyszel) extending diagonally from back
    addBox(mill, 0.24, 0.24, 6.2, mats.timberWeathered, 1.22, fy + 1.48, -bD * 0.5 - 3.05, -0.28, 0.12, 0);

    // Rotating 4 lattice sails matching Markowa photos (inner solid wooden boards + outer open lattice!)
    const sails = new THREE.Group();
    sails.position.set(0, bY + bH - 0.55, bD * 0.5 + 0.48);
    // Heavy cast-iron / oak head hub (głowica)
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 1.05, 10), mats.timberWeathered);
    shaft.rotation.x = Math.PI * 0.5;
    sails.add(shaft);
    addBox(sails, 0.72, 0.72, 0.56, mats.iron, 0, 0, 0.15);

    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      arm.rotation.z = (i * Math.PI) / 2 + 0.38;
      // Slight pitch offset per arm along hub depth so stock beams clear each other
      const zOff = i % 2 === 0 ? 0.1 : -0.08;
      // Main heavy stock beam (ramię)
      addBox(arm, 0.2, 5.75, 0.2, mats.timberWeathered, 0, 2.88, zOff);

      // Symmetrical double-wing Markowa lattice frame angled slightly to catch wind
      const frame = new THREE.Group();
      frame.position.set(0, 0, zOff);
      frame.rotation.y = 0.14;
      // Outer side spars (slightly splayed outward)
      addBox(frame, 0.085, 4.45, 0.08, mats.timberLight, -0.68, 3.5, 0, 0, 0, 0.045);
      addBox(frame, 0.085, 4.45, 0.08, mats.timberLight, 0.68, 3.5, 0, 0, 0, -0.045);
      // 7 horizontal crossbars (szczebliny)
      for (let r = 0; r < 7; r++) {
        const ry = 1.32 + r * 0.72;
        const barW = 1.24 + r * 0.06;
        addBox(frame, barW, 0.07, 0.065, mats.timber, 0, ry, 0);
      }
      // Inner ~42% solid weathered wooden shutter boards (klepki) — signature Markowa detail!
      addBox(frame, 0.56, 1.82, 0.045, mats.timberDark, -0.36, 2.24, 0.03);
      addBox(frame, 0.56, 1.82, 0.045, mats.timberDark, 0.36, 2.24, 0.03);
      arm.add(frame);
      sails.add(arm);
    }
    mill.add(sails);
    windmillSails = sails;

    // A-frame log-sawing trestle (kobyłka) near windmill (markowa_wiatrak_jpg.jpg)
    {
      const tx = -5.6;
      const tz = -11.4;
      const ty = terrain.getHeightAt(lx + tx, lz + tz);
      const tr = new THREE.Group();
      tr.position.set(tx, ty, tz);
      tr.rotation.y = 0.28;
      for (const sx of [-1.25, 1.25]) {
        addBox(tr, 0.14, 1.65, 0.14, mats.timberWeathered, sx, 0.75, -0.36, 0.24, 0, 0);
        addBox(tr, 0.14, 1.65, 0.14, mats.timberWeathered, sx, 0.75, 0.36, -0.24, 0, 0);
      }
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 3.85, 8), mats.timberLight);
      log.rotation.z = Math.PI * 0.5;
      log.position.y = 1.56;
      tr.add(log);
      g.add(tr);
    }

    collision.addRect(lx + wx, lz + wz, 2.6, 2.8);
  }

  /* -------------------------------------------------------------------------- */
  /* 5. Stodoła (Barn) with red clay-tile lean-to shed & giant cogwheel!        */
  /* -------------------------------------------------------------------------- */
  {
    const cx = 12.8;
    const cz = -11.0;
    const w = 6.6;
    const l = 12.2;
    const h = 3.35;
    const fp = anchorY(cx, cz, w * 0.5 + 0.6, l * 0.5 + 1.8);
    const fy = Math.max(fp.centerY + 0.24, fp.maxY + 0.08);
    const deepBot = fp.minY - 3.5;

    const barn = new THREE.Group();
    barn.position.set(cx, 0, cz);
    g.add(barn);

    // Stone foundation plinth deep to minY - 3.5
    const pH = fy - deepBot;
    addBox(barn, w + 0.32, pH, l + 0.32, mats.stone, 0, deepBot + pH * 0.5, 0);
    // Rustic weathered dark oak barn body
    addBox(barn, w, h, l, mats.timberWeathered, 0, fy + h * 0.5, 0);
    addNotchedCorners(barn, w, l, h, fy, mats.timberDark, 8, 0.24);
    // Steep stepped half-hipped golden thatched roof with crossed ridge pins
    addSteppedThatchRoof(barn, w, l, 4.65, 0.92, 0.85, fy + h - 0.08, mats, true, 6);

    // Wide double plank barn doors facing courtyard (-X) with iron strap hinges
    addBox(barn, 0.16, 2.95, 3.65, mats.timberDark, -w * 0.5 - 0.04, fy + 1.48, 1.4);
    for (const [hz, hy] of [[-0.2, 2.35], [-0.2, 0.72], [3.0, 2.35], [3.0, 0.72]]) {
      addBox(barn, 0.22, 0.1, 1.05, mats.iron, -w * 0.5 - 0.08, fy + hy, hz);
    }

    // Iconic red clay-tile side lean-to shed (przybudówka) on South end (markowa_stodo_a_jpg.jpg!)
    const shedD = 3.25;
    const shedW = 5.4;
    const shedH = 2.15;
    const shedZ = l * 0.5 + shedD * 0.5;
    const shedX = -0.35;
    addBox(barn, shedW + 0.2, fy - deepBot, shedD + 0.2, mats.stone, shedX, deepBot + (fy - deepBot) * 0.5, shedZ);
    addBox(barn, shedW, shedH, shedD, mats.timber, shedX, fy + shedH * 0.5, shedZ);
    // Arched/chamfered dark timber doorway on West side of shed
    addBox(barn, 0.14, 1.85, 1.38, mats.timberDark, shedX - shedW * 0.5 - 0.04, fy + 0.92, shedZ - 0.35);
    addBox(barn, 0.18, 0.24, 1.56, mats.timberLight, shedX - shedW * 0.5 - 0.06, fy + 1.84, shedZ - 0.35);
    // Sloped terracotta pantile shed roof!
    const tileRoof = addBox(barn, shedW + 0.85, 0.18, shedD + 0.72, mats.pantile, shedX, fy + shedH + 0.42, shedZ - 0.05, 0.24, 0, 0);
    tileRoof.name = 'barn-shed-pantile';
    // Horizontal wooden ladder hanging on the south wall of the shed
    const ladZ = l * 0.5 + shedD + 0.08;
    addBox(barn, 3.6, 0.07, 0.07, mats.timberLight, shedX, fy + 1.05, ladZ);
    addBox(barn, 3.6, 0.07, 0.07, mats.timberLight, shedX, fy + 1.48, ladZ);
    for (let r = 0; r < 8; r++) {
      addBox(barn, 0.055, 0.48, 0.055, mats.timberDark, shedX - 1.55 + r * 0.44, fy + 1.26, ladZ);
    }

    // Giant wooden cogwheel (koło zębate kieratu) & spare cart wheels leaning against barn wall!
    addGiantCogwheel(barn, -w * 0.5 - 0.36, fy, -2.55, Math.PI * 0.5, mats);
    addWoodenWheel(barn, 0.62, 0.055, -w * 0.5 - 0.32, fy + 0.62, -4.45, 0.16, Math.PI * 0.5, 0, mats);
    // Small pale millstone leaning beside cogwheel
    const millstone = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.18, 12), mats.stonePale);
    millstone.rotation.z = Math.PI * 0.5 - 0.14;
    millstone.position.set(-w * 0.5 - 0.28, fy + 0.45, -1.15);
    barn.add(millstone);

    collision.addRect(lx + cx, lz + cz + 1.4, w * 0.5 + 0.3, l * 0.5 + 1.8);
  }

  /* -------------------------------------------------------------------------- */
  /* 6. Stajnia (Stable) — Matching Markowa, stajnia (630548).jpg               */
  /* -------------------------------------------------------------------------- */
  {
    const cx = 13.8;
    const cz = 4.4;
    const w = 5.4;
    const l = 8.2;
    const h = 2.65;
    const fp = anchorY(cx, cz, w * 0.5 + 0.5, l * 0.5 + 0.5);
    const fy = Math.max(fp.centerY + 0.24, fp.maxY + 0.08);
    const deepBot = fp.minY - 3.5;

    const stable = new THREE.Group();
    stable.position.set(cx, 0, cz);
    g.add(stable);

    const pH = fy - deepBot;
    addBox(stable, w + 0.28, pH, l + 0.28, mats.stone, 0, deepBot + pH * 0.5, 0);
    // Weathered dark horizontal log stable walls
    addBox(stable, w, h, l, mats.timber, 0, fy + h * 0.5, 0);
    addNotchedCorners(stable, w, l, h, fy, mats.timberWeathered, 7, 0.24);
    // Steep thatched gable/half-hipped roof overhanging the front feeding lane
    addSteppedThatchRoof(stable, w, l, 3.65, 0.92, 0.72, fy + h - 0.06, mats, true, 5);

    // Wide recessed Dutch-style stable doorway + small loft windows facing courtyard (-X)
    addBox(stable, 0.16, 2.02, 1.55, mats.timberDark, -w * 0.5 - 0.04, fy + 1.01, -1.2);
    addBox(stable, 0.2, 0.08, 1.58, mats.timberLight, -w * 0.5 - 0.08, fy + 1.08, -1.2);
    addFolkWindow(stable, 0.72, 0.62, mats.glass, mats.timberDark, -w * 0.5 - 0.03, fy + 1.62, 1.85, -Math.PI * 0.5);
    addFolkWindow(stable, 0.72, 0.62, mats.glass, mats.timberDark, w * 0.5 + 0.03, fy + 1.62, 0.0, Math.PI * 0.5);

    // Wooden horse water trough & spare cart wheel outside the stable
    addBox(stable, 0.65, 0.42, 1.95, mats.timberWeathered, -w * 0.5 - 0.78, fy + 0.34, 1.65);
    addBox(stable, 0.46, 0.08, 1.72, mats.water, -w * 0.5 - 0.78, fy + 0.54, 1.65);
    addWoodenWheel(stable, 0.52, 0.05, -w * 0.5 - 0.28, fy + 0.52, -2.95, 0.18, Math.PI * 0.5, 0, mats);

    collision.addRect(lx + cx, lz + cz, w * 0.5 + 0.3, l * 0.5 + 0.3);
  }

  /* -------------------------------------------------------------------------- */
  /* 7. Kuźnia (Smithy) + Open Timber Szopa (wagon & sleigh shelter!)           */
  /* -------------------------------------------------------------------------- */
  {
    const cx = 11.8;
    const cz = 13.8;
    const w = 5.0;
    const l = 6.4;
    const h = 2.6;
    const fp = anchorY(cx, cz, w * 0.5 + 0.5, l * 0.5 + 0.5);
    const fy = Math.max(fp.centerY + 0.2, fp.maxY + 0.08);
    const deepBot = fp.minY - 3.5;

    const forge = new THREE.Group();
    forge.position.set(cx, 0, cz);
    g.add(forge);

    const pH = fy - deepBot;
    addBox(forge, w + 0.28, pH, l + 0.28, mats.stone, 0, deepBot + pH * 0.5, 0);
    // Log forge chamber set toward back (+Z), open overhanging work porch on North (-Z)
    addBox(forge, w, h, l * 0.7, mats.timberWeathered, 0, fy + h * 0.5, 0.92);
    addNotchedCorners(forge, w, l * 0.7, h, fy, mats.timberDark, 7, 0.22);
    addSteppedThatchRoof(forge, w, l, 3.15, 0.85, 0.82, fy + h - 0.06, mats, true, 5);

    // Timber posts holding the open lean-to awning over the smithy hearth
    addBox(forge, 0.22, h, 0.22, mats.timberDark, -w * 0.44, fy + h * 0.5, -l * 0.44);
    addBox(forge, 0.22, h, 0.22, mats.timberDark, w * 0.44, fy + h * 0.5, -l * 0.44);
    // Brick forge chimney + glowing ember hearth (kind=7)!
    addChimney(forge, 1.08, 6.25, 1.08, mats.brick, mats.stonePale, 0.85, fy, 0.85);
    addBox(forge, 0.82, 0.9, 0.62, mats.brick, -0.15, fy + 0.45, -1.55);
    addBox(forge, 0.58, 0.36, 0.16, mats.ember, -0.15, fy + 1.02, -1.48);
    // Dark forge doorway
    addBox(forge, 0.14, 1.85, 1.05, mats.timberDark, -w * 0.5 - 0.03, fy + 0.92, 1.25);

    // Iron anvil resting on stout oak stump
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.62, 8), mats.timberDark);
    stump.position.set(-1.35, fy + 0.31, -2.05);
    forge.add(stump);
    addBox(forge, 0.24, 0.22, 0.72, mats.iron, -1.35, fy + 0.72, -2.05);
    addBox(forge, 0.16, 0.12, 0.26, mats.iron, -1.35, fy + 0.74, -2.48);

    collision.addRect(lx + cx, lz + cz, w * 0.5 + 0.3, l * 0.5 + 0.3);

    // Open timber shelter (szopa) beside Kuźnia housing a wooden wagon & sleigh! (02023_1038)
    const sx = 6.0;
    const sz = 14.2;
    const sW = 3.8;
    const sL = 4.4;
    const sfp = anchorY(sx, sz, sW * 0.5, sL * 0.5);
    const sfy = Math.max(sfp.centerY + 0.08, sfp.avgY + 0.06);
    const szopa = new THREE.Group();
    szopa.position.set(sx, 0, sz);
    g.add(szopa);
    const spH = sfy - (sfp.minY - 3.5);
    addBox(szopa, sW + 0.2, spH, sL + 0.2, mats.stone, 0, sfp.minY - 3.5 + spH * 0.5, 0);
    for (const px of [-sW * 0.44, sW * 0.44]) {
      for (const pz of [-sL * 0.44, sL * 0.44]) {
        addBox(szopa, 0.18, 2.35, 0.18, mats.timberDark, px, sfy + 1.15, pz);
      }
    }
    addHippedRoof(szopa, sW, sL, 1.35, 0.55, mats.shingle, 0, sfy + 2.25, 0);
    addWoodenSleigh(szopa, 0.0, sfy, 0.65, 0.08, mats);
    collision.addRect(lx + sx, lz + sz, sW * 0.5, sL * 0.5);
  }

  /* -------------------------------------------------------------------------- */
  /* 8. Stara Drewniana Szkoła Ludowa — Historic folk schoolhouse + bell turret */
  /* -------------------------------------------------------------------------- */
  {
    const cx = -11.2;
    const cz = 14.5;
    const w = 8.4; // ridge along X, main facade faces South (+Z) toward arriving visitors!
    const l = 5.4;
    const h = 2.85;
    const fp = anchorY(cx, cz, w * 0.5 + 0.5, l * 0.5 + 0.5);
    const fy = Math.max(fp.centerY + 0.26, fp.maxY + 0.08);
    const deepBot = fp.minY - 3.5;

    const school = new THREE.Group();
    school.position.set(cx, 0, cz);
    g.add(school);

    const pH = fy - deepBot;
    addBox(school, w + 0.3, pH, l + 0.3, mats.stone, 0, deepBot + pH * 0.5, 0);
    // Warm honey-brown timber walls with dark corner pilasters
    addBox(school, w, h, l, mats.timber, 0, fy + h * 0.5, 0);
    addNotchedCorners(school, w, l, h, fy, mats.timberDark, 8, 0.2);

    // Pitched wooden-shingle roof (ridge along X)
    const roofG = new THREE.Group();
    roofG.position.set(0, fy + h - 0.06, 0);
    roofG.rotation.y = Math.PI * 0.5;
    addGableRoof(roofG, l, w, 2.55, 0.55, 0.52, mats.shingle, 0, 0, 0, 0.16);
    addGableWallZ(roofG, l, 2.55, 0.26, mats.timberWeathered, 0, 0.06, w * 0.5 - 0.13);
    addGableWallZ(roofG, l, 2.55, 0.26, mats.timberWeathered, 0, 0.06, -w * 0.5 + 0.13);
    school.add(roofG);

    // Small wooden bell turret (sygnaturka) crowning the ridge!
    const tY = fy + h + 2.15;
    addBox(school, 0.92, 0.95, 0.92, mats.timberDark, 0, tY + 0.25, 0);
    for (const px of [-0.36, 0.36]) {
      for (const pz of [-0.36, 0.36]) {
        addBox(school, 0.09, 0.72, 0.09, mats.timberWeathered, px, tY + 1.05, pz);
      }
    }
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.28, 8), mats.iron);
    bell.position.set(0, tY + 1.02, 0);
    school.add(bell);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.15, 4), mats.shingle);
    spire.rotation.y = Math.PI * 0.25;
    spire.position.set(0, tY + 1.92, 0);
    school.add(spire);
    addBox(school, 0.05, 0.45, 0.05, mats.iron, 0, tY + 2.6, 0);

    // Covered front timber entrance porch (facing South +Z) + crisp "SZKOŁA LUDOWA" sign
    addBox(school, 2.4, 0.2, 1.35, mats.stonePale, 0, fy + 0.1, l * 0.5 + 0.62);
    addBox(school, 0.16, 2.35, 0.16, mats.timberDark, -0.95, fy + 1.25, l * 0.5 + 1.12);
    addBox(school, 0.16, 2.35, 0.16, mats.timberDark, 0.95, fy + 1.25, l * 0.5 + 1.12);
    addBox(school, 2.65, 0.16, 1.55, mats.shingle, 0, fy + 2.48, l * 0.5 + 0.72, 0.18, 0, 0);
    addBox(school, 1.18, 2.02, 0.14, mats.timberDark, 0, fy + 1.02, l * 0.5 + 0.04);

    // Crisp signboard above porch
    addSignBoard(
      school,
      'SZKOŁA LUDOWA',
      'MARKOWA • XIX w.',
      '#3c2a1d',
      '#f2e6cf',
      2.65,
      0.62,
      uniforms,
      0,
      fy + 2.75,
      l * 0.5 + 1.52,
      0
    );

    // Tall 4-pane schoolroom windows with blue shutters
    for (const wx of [-2.75, 2.75]) {
      addFolkWindow(school, 1.05, 1.28, mats.glass, mats.timberDark, wx, fy + 1.52, l * 0.5 + 0.03, 0, mats.shutterBlue);
      addFolkWindow(school, 1.05, 1.28, mats.glass, mats.timberDark, wx, fy + 1.52, -l * 0.5 - 0.03, Math.PI, mats.shutterBlue);
    }
    addFolkWindow(school, 0.95, 1.18, mats.glass, mats.timberDark, 0, fy + 1.52, -l * 0.5 - 0.03, Math.PI, mats.shutterBlue);

    // Brick chimney on East end
    addChimney(school, 0.74, 1.95, 0.74, mats.brick, mats.stonePale, 2.35, fy + h + 1.4, -0.75);

    collision.addRect(lx + cx, lz + cz, w * 0.5 + 0.3, l * 0.5 + 0.6);
  }

  /* -------------------------------------------------------------------------- */
  /* 9. Courtyard Details: Well Sweep, Cart, Stork Nest, Gate & Split-Rail Fence*/
  /* -------------------------------------------------------------------------- */

  // A. Studnia z żurawiem (iconic well sweep matching markowa_stodo_a_jpg.jpg!)
  {
    const wx = 3.6;
    const wz = 2.2;
    const fy = terrain.getHeightAt(lx + wx, lz + wz);
    const well = new THREE.Group();
    well.position.set(wx, fy, wz);
    well.rotation.y = -0.35;
    g.add(well);

    // Cribbed timber well curb (cembrowina) on low stone base
    addBox(well, 1.65, 0.45, 1.65, mats.stone, 0, 0.14, 0);
    addBox(well, 1.38, 0.95, 1.38, mats.timberWeathered, 0, 0.62, 0);
    addBox(well, 1.1, 0.06, 1.1, mats.water, 0, 1.06, 0);
    // Hinged plank well cover tilted open
    addBox(well, 1.32, 0.07, 0.68, mats.timberLight, 0, 1.36, -0.62, -0.68, 0, 0);
    // Forked tall upright post (socha)
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.19, 5.2, 8), mats.timberWeathered);
    post.position.set(2.55, 2.35, 0);
    well.add(post);
    // Long balanced sweep pole (żuraw)
    const sweep = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.14, 8.6, 8), mats.timber);
    sweep.position.set(1.65, 4.75, 0);
    sweep.rotation.z = Math.PI * 0.5 - 0.36;
    well.add(sweep);
    // Hanging vertical bucket pole & stave bucket
    addBox(well, 0.045, 3.35, 0.045, mats.timberDark, -2.05, 4.55, 0);
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.19, 0.42, 9), mats.timberDark);
    bucket.position.set(-2.05, 2.75, 0);
    well.add(bucket);
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.015, 5, 10), mats.iron);
    hoop.rotation.x = Math.PI * 0.5;
    hoop.position.set(-2.05, 2.86, 0);
    well.add(hoop);
    // Heavy counterweight boulder lashed to butt end
    addBox(well, 0.48, 0.52, 0.48, mats.stonePale, 5.4, 3.1, 0);

    collision.addRect(lx + wx, lz + wz, 0.95, 0.95);
  }

  // B. Wooden ladder farm cart (wóz drabiniasty) in the courtyard
  {
    const cx = -2.8;
    const cz = 4.6;
    addLadderCart(g, cx, terrain.getHeightAt(lx + cx, lz + cz), cz, 0.62, mats);
  }

  // C. Tall wooden pole with stork nest & perched stork silhouette (markowa_stodo_a_jpg.jpg!)
  {
    const sx = 5.8;
    const sz = -16.8;
    const fy = terrain.getHeightAt(lx + sx, lz + sz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.23, 10.2, 8), mats.timberWeathered);
    pole.position.set(sx, fy + 4.8, sz);
    g.add(pole);
    // Old cartwheel frame under woven stick nest
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.78, 0.62, 11), mats.wattle);
    base.position.set(sx, fy + 9.95, sz);
    g.add(base);
    // Stork silhouette
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6), mats.storkWhite);
    body.scale.set(0.85, 0.88, 1.42);
    body.position.set(sx + 0.08, fy + 10.65, sz);
    g.add(body);
    // Black wing tips
    addBox(g, 0.2, 0.16, 0.34, mats.storkBlack, sx - 0.12, fy + 10.66, sz - 0.2);
    addBox(g, 0.2, 0.16, 0.34, mats.storkBlack, sx + 0.28, fy + 10.66, sz - 0.2);
    // Long red legs
    addBox(g, 0.04, 0.48, 0.04, mats.storkRed, sx, fy + 10.35, sz);
    addBox(g, 0.04, 0.48, 0.04, mats.storkRed, sx + 0.16, fy + 10.35, sz);
    // Neck, head & pointed red beak
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.48, 6), mats.storkWhite);
    neck.position.set(sx + 0.08, fy + 11.0, sz + 0.25);
    g.add(neck);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.09, 7, 6), mats.storkWhite);
    head.position.set(sx + 0.08, fy + 11.24, sz + 0.28);
    g.add(head);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.3, 6), mats.storkRed);
    beak.rotation.x = Math.PI * 0.5;
    beak.position.set(sx + 0.08, fy + 11.22, sz + 0.48);
    g.add(beak);
  }

  // D. Museum wooden directional signpost inside courtyard
  {
    const px = 1.6;
    const pz = 9.6;
    const py = terrain.getHeightAt(lx + px, lz + pz);
    addBox(g, 0.16, 2.5, 0.16, mats.timberDark, px, py + 1.2, pz);
    addBox(g, 1.35, 0.24, 0.06, mats.timberLight, px - 0.48, py + 2.1, pz, 0, 0.25, 0);
    addBox(g, 1.35, 0.24, 0.06, mats.timberLight, px + 0.48, py + 1.78, pz, 0, -0.35, 0);
  }

  // E. Wooden entrance gate with thatched saddle roof & "ZAGRODA MUZEUM WSI MARKOWA" sign
  const gateZ = 19.6;
  const gateGY = terrain.getHeightAt(lx, lz + gateZ);
  for (const gx of [-2.55, 2.55]) {
    const py = terrain.getHeightAt(lx + gx, lz + gateZ);
    const postDeep = py - 2.0;
    const pH = py + 3.45 - postDeep;
    addBox(g, 0.38, pH, 0.38, mats.timberWeathered, gx, postDeep + pH * 0.5, gateZ);
    collision.addRect(lx + gx, lz + gateZ, 0.35, 0.35);
  }
  addBox(g, 5.75, 0.38, 0.52, mats.timberDark, 0, gateGY + 3.25, gateZ);
  // Diagonal braces inside gate frame
  addBox(g, 0.18, 0.95, 0.18, mats.timberDark, -2.18, gateGY + 2.86, gateZ, 0, 0, -0.78);
  addBox(g, 0.18, 0.95, 0.18, mats.timberDark, 2.18, gateGY + 2.86, gateZ, 0, 0, 0.78);
  // Thatched saddle roof over gate
  const gateRoof = new THREE.Group();
  gateRoof.position.set(0, gateGY + 3.38, gateZ);
  gateRoof.rotation.y = Math.PI * 0.5;
  addGableRoof(gateRoof, 2.05, 6.2, 1.05, 0.38, 0.36, mats.thatch, 0, 0, 0, 0.18);
  g.add(gateRoof);

  // Double wooden gate leaves swung welcomingly inward!
  for (const side of [-1, 1]) {
    const leaf = new THREE.Group();
    leaf.position.set(side * 2.35, gateGY, gateZ - 0.08);
    leaf.rotation.y = side * -0.95;
    addBox(leaf, 1.85, 1.32, 0.08, mats.timber, -side * 0.92, 0.85, 0);
    addBox(leaf, 1.88, 0.12, 0.12, mats.timberDark, -side * 0.92, 1.38, 0);
    addBox(leaf, 1.88, 0.12, 0.12, mats.timberDark, -side * 0.92, 0.36, 0);
    g.add(leaf);
  }

  // Crisp gate sign texture inside pure createNearMaterial
  const gateSignTex = createCanvasTex(768, 160, (ctx2d, sw, sh) => {
    ctx2d.fillStyle = '#3f2c1f';
    ctx2d.fillRect(0, 0, sw, sh);
    ctx2d.strokeStyle = '#d3b684';
    ctx2d.lineWidth = 6;
    ctx2d.strokeRect(10, 10, sw - 20, sh - 20);
    ctx2d.fillStyle = '#f6ecd7';
    ctx2d.font = 'bold 38px Georgia, serif';
    ctx2d.textAlign = 'center';
    ctx2d.textBaseline = 'middle';
    ctx2d.fillText('ZAGRODA MUZEUM WSI MARKOWA', sw * 0.5, 62);
    ctx2d.font = '600 22px system-ui, sans-serif';
    ctx2d.fillStyle = '#dec9a0';
    ctx2d.fillText('SKANSEN • SZLAK ARCHITEKTURY DREWNIANEJ • 1985', sw * 0.5, 114);
  });
  const gateSignMat = createNearMaterial(0, 0xffffff, uniforms, { map: gateSignTex });
  addBox(g, 4.98, 1.08, 0.14, mats.timberDark, 0, gateGY + 3.22, gateZ + 0.28);
  const gateSign = new THREE.Mesh(new THREE.PlaneGeometry(4.82, 0.96), gateSignMat);
  gateSign.position.set(0, gateGY + 3.22, gateZ + 0.36);
  g.add(gateSign);

  // F. Rustic terrain-conforming split-rail perimeter fence (enclosed within radius ~30m!)
  const fenceRuns: [number, number, number, number][] = [
    [-20.5, gateZ, -2.72, gateZ],
    [2.72, gateZ, 20.5, gateZ],
    [20.5, gateZ, 20.5, -21.8],
    [20.5, -21.8, -20.5, -21.8],
    [-20.5, -21.8, -20.5, gateZ],
  ];
  for (const [x0, z0, x1, z1] of fenceRuns) {
    addFenceSegment(
      root,
      terrain,
      lx,
      lz,
      x0,
      z0,
      x1,
      z1,
      0,
      1.22,
      mats.timberWeathered,
      mats.timber,
      2.6,
      [0.34, 0.76],
      false
    );
  }

  return {
    group: root,
    exclusions: [{ cx: lx, cz: lz, radius: 34 }],
    update(_dt: number, elapsed: number) {
      if (windmillSails) {
        windmillSails.rotation.z = -elapsed * 0.42;
      }
    },
  };
}
