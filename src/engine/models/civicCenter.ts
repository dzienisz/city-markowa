import * as THREE from 'three';
import { createNearMaterial } from '../shaders';
import {
  addArchedWindow,
  addBox,
  addChimney,
  addDormer,
  addFlagpole,
  addFramedWindow,
  addGableRoof,
  addGableWallX,
  addHippedRoof,
  addParkedVehicle,
  addSignBoard,
  createCanvasTex,
  ModelBuildResult,
  ModelContext,
  ModelExclusion,
  sampleFootprint,
} from './shared';

const DEG2RAD = Math.PI / 180;

interface CivicMaterials {
  creamPlaster: THREE.ShaderMaterial;
  ochrePlaster: THREE.ShaderMaterial;
  clinicalCream: THREE.ShaderMaterial;
  ivoryPlaster: THREE.ShaderMaterial;
  modernPlaster: THREE.ShaderMaterial;
  trimWhite: THREE.ShaderMaterial;
  graniteSlab: THREE.ShaderMaterial;
  graniteDark: THREE.ShaderMaterial;
  asphaltLot: THREE.ShaderMaterial;
  paintWhite: THREE.ShaderMaterial;
  brickBase: THREE.ShaderMaterial;
  brickChimney: THREE.ShaderMaterial;
  roofBurgundy: THREE.ShaderMaterial;
  roofTerracotta: THREE.ShaderMaterial;
  roofSlate: THREE.ShaderMaterial;
  roofGreenSlate: THREE.ShaderMaterial;
  pocztaRed: THREE.ShaderMaterial;
  pocztaYellow: THREE.ShaderMaterial;
  clinicTeal: THREE.ShaderMaterial;
  clinicSage: THREE.ShaderMaterial;
  bankGreen: THREE.ShaderMaterial;
  timberWarm: THREE.ShaderMaterial;
  timberDark: THREE.ShaderMaterial;
  glassWarm: THREE.ShaderMaterial;
  glassModern: THREE.ShaderMaterial;
  glassElevator: THREE.ShaderMaterial;
  darkSteel: THREE.ShaderMaterial;
  brushedSteel: THREE.ShaderMaterial;
  lampWarm: THREE.ShaderMaterial;
  pharmacyGreen: THREE.ShaderMaterial;
  atmGlow: THREE.ShaderMaterial;
  hedgeGreen: THREE.ShaderMaterial;
  solarPanel: THREE.ShaderMaterial;
}

function makeCivicMaterials(ctx: ModelContext): CivicMaterials {
  const u = ctx.uniforms;
  return {
    creamPlaster: createNearMaterial(0, 0xe6dcc8, u),
    ochrePlaster: createNearMaterial(0, 0xe8d7b2, u),
    clinicalCream: createNearMaterial(0, 0xedebe3, u),
    ivoryPlaster: createNearMaterial(0, 0xede6d8, u),
    modernPlaster: createNearMaterial(0, 0xebeaeb, u),
    trimWhite: createNearMaterial(0, 0xf2efe8, u),
    graniteSlab: createNearMaterial(4, 0xbab6ae, u),
    graniteDark: createNearMaterial(4, 0x8f8a80, u),
    asphaltLot: createNearMaterial(4, 0x5d6066, u),
    paintWhite: createNearMaterial(0, 0xe8e8e2, u),
    brickBase: createNearMaterial(1, 0x8b604d, u),
    brickChimney: createNearMaterial(1, 0x8a4838, u),
    roofBurgundy: createNearMaterial(1, 0x5a2f34, u),
    roofTerracotta: createNearMaterial(1, 0xa24a34, u),
    roofSlate: createNearMaterial(1, 0x3e4752, u),
    roofGreenSlate: createNearMaterial(1, 0x2e453b, u),
    pocztaRed: createNearMaterial(0, 0xd4302a, u),
    pocztaYellow: createNearMaterial(0, 0xf4c020, u),
    clinicTeal: createNearMaterial(0, 0x479492, u),
    clinicSage: createNearMaterial(0, 0x4f8a80, u),
    bankGreen: createNearMaterial(0, 0x1b5e36, u),
    timberWarm: createNearMaterial(3, 0x9b7048, u),
    timberDark: createNearMaterial(3, 0x583c26, u),
    glassWarm: createNearMaterial(5, 0x2c4252, u, { emitNight: 0.55 }),
    glassModern: createNearMaterial(5, 0x2a4558, u, { emitNight: 0.65 }),
    glassElevator: createNearMaterial(5, 0x4f738c, u, { opacity: 0.72, doubleSide: true, emitNight: 0.78 }),
    darkSteel: createNearMaterial(6, 0x363c42, u),
    brushedSteel: createNearMaterial(6, 0xc2c8ce, u),
    lampWarm: createNearMaterial(7, 0xffe4aa, u),
    pharmacyGreen: createNearMaterial(7, 0x22d166, u),
    atmGlow: createNearMaterial(7, 0xa4ebff, u),
    hedgeGreen: createNearMaterial(0, 0x4a6b3b, u),
    solarPanel: createNearMaterial(6, 0x22344d, u),
  };
}

/** Add a grounded solid slab whose bottom always reaches localBottomY. */
function addGroundedSlab(
  parent: THREE.Object3D,
  w: number,
  d: number,
  topY: number,
  localBottomY: number,
  mat: THREE.Material,
  x: number,
  z: number
): THREE.Mesh {
  const h = Math.max(0.4, topY - localBottomY);
  return addBox(parent, w, h, d, mat, x, localBottomY + h * 0.5, z);
}

/** Add wide entrance steps descending from deckY down to targetY, grounded to localBottomY. */
function addStepsZ(
  parent: THREE.Object3D,
  width: number,
  stepCount: number,
  deckY: number,
  groundY: number,
  localBottomY: number,
  treadDepth: number,
  mat: THREE.Material,
  x: number,
  startZ: number
): void {
  const rise = Math.max(0.12, (deckY - groundY) / stepCount);
  for (let i = 0; i < stepCount; i++) {
    const topY = deckY - i * rise;
    const z = startZ + (i + 0.5) * treadDepth;
    addGroundedSlab(parent, width, treadDepth + 0.04, topY, localBottomY, mat, x, z);
  }
}

/** Classic wrought/concrete balustrade along a horizontal line in local XZ. */
function addBalustrade(
  parent: THREE.Object3D,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  baseY: number,
  height: number,
  matRail: THREE.Material,
  matPost: THREE.Material,
  spacing = 0.42
): void {
  const len = Math.hypot(x1 - x0, z1 - z0);
  if (len < 0.2) return;
  const yaw = Math.atan2(x1 - x0, z1 - z0);
  const mx = (x0 + x1) * 0.5;
  const mz = (z0 + z1) * 0.5;
  addBox(parent, 0.16, 0.12, len + 0.1, matRail, mx, baseY + height, mz, 0, yaw, 0);
  addBox(parent, 0.18, 0.12, len + 0.1, matRail, mx, baseY + 0.06, mz, 0, yaw, 0);
  const count = Math.max(2, Math.floor(len / spacing));
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const px = x0 + (x1 - x0) * t;
    const pz = z0 + (z1 - z0) * t;
    const endPost = i === 0 || i === count;
    const s = endPost ? 0.18 : 0.08;
    addBox(parent, s, height, s, endPost ? matPost : matRail, px, baseY + height * 0.5, pz);
  }
}

/** Simple civic lamp post with warm emissive globe. */
function addLampPost(
  parent: THREE.Object3D,
  mats: CivicMaterials,
  x: number,
  baseY: number,
  z: number,
  height = 3.8
): void {
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.09, height, 6), mats.darkSteel);
  pole.position.set(x, baseY + height * 0.5, z);
  parent.add(pole);
  addBox(parent, 0.26, 0.32, 0.26, mats.darkSteel, x, baseY + 0.16, z);
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), mats.lampWarm);
  globe.position.set(x, baseY + height + 0.14, z);
  parent.add(globe);
  addBox(parent, 0.38, 0.06, 0.38, mats.darkSteel, x, baseY + height + 0.31, z);
}

/** Modern low illuminated bollard light. */
function addBollard(parent: THREE.Object3D, mats: CivicMaterials, x: number, baseY: number, z: number): void {
  addBox(parent, 0.16, 0.72, 0.16, mats.darkSteel, x, baseY + 0.36, z);
  addBox(parent, 0.14, 0.18, 0.14, mats.lampWarm, x, baseY + 0.78, z);
  addBox(parent, 0.18, 0.06, 0.18, mats.darkSteel, x, baseY + 0.9, z);
}

/** Bench with timber slats and steel legs. */
function addBench(
  parent: THREE.Object3D,
  mats: CivicMaterials,
  x: number,
  baseY: number,
  z: number,
  rotY = 0
): void {
  const g = new THREE.Group();
  g.position.set(x, baseY, z);
  g.rotation.y = rotY;
  addBox(g, 1.8, 0.07, 0.48, mats.timberWarm, 0, 0.44, 0);
  addBox(g, 1.8, 0.3, 0.06, mats.timberWarm, 0, 0.7, -0.2);
  addBox(g, 0.08, 0.44, 0.42, mats.darkSteel, -0.74, 0.22, 0);
  addBox(g, 0.08, 0.44, 0.42, mats.darkSteel, 0.74, 0.22, 0);
  parent.add(g);
}

/** Projecting illuminated green Polish pharmacy cross (Apteka). */
function addPharmacyCross(
  parent: THREE.Object3D,
  mats: CivicMaterials,
  x: number,
  y: number,
  z: number,
  rotY = 0
): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  // Bracket arms connecting to building wall at local z = -0.35
  addBox(g, 0.08, 0.08, 0.42, mats.darkSteel, 0, 0.24, -0.21);
  addBox(g, 0.08, 0.08, 0.42, mats.darkSteel, 0, -0.24, -0.21);
  // Dark housing frame
  addBox(g, 0.14, 0.94, 0.34, mats.darkSteel, 0, 0, 0.18);
  addBox(g, 0.14, 0.34, 0.94, mats.darkSteel, 0, 0, 0.18);
  // Glowing green cross on both visible faces
  addBox(g, 0.17, 0.82, 0.22, mats.pharmacyGreen, 0, 0, 0.18);
  addBox(g, 0.17, 0.22, 0.82, mats.pharmacyGreen, 0, 0, 0.18);
  parent.add(g);
}

/** Low trimmed ornamental planter box with greenery. */
function addPlanter(
  parent: THREE.Object3D,
  mats: CivicMaterials,
  x: number,
  baseY: number,
  z: number,
  w = 1.6,
  d = 0.8
): void {
  addBox(parent, w, 0.48, d, mats.graniteDark, x, baseY + 0.24, z);
  addBox(parent, w + 0.08, 0.08, d + 0.08, mats.graniteSlab, x, baseY + 0.49, z);
  addBox(parent, w - 0.18, 0.42, d - 0.18, mats.hedgeGreen, x, baseY + 0.68, z);
}

/** Subtle Gmina Markowa Coat of Arms plaque (blue shield, white pattee cross, red escutcheon, stump & axe). */
function addMarkowaCoaPlaque(
  parent: THREE.Object3D,
  ctx: ModelContext,
  x: number,
  y: number,
  z: number,
  w = 0.95,
  h = 1.1
): void {
  const tex = createCanvasTex(256, 300, (c, cw, ch) => {
    c.clearRect(0, 0, cw, ch);
    // Blue shield background
    c.fillStyle = '#3c7dd9';
    c.beginPath();
    c.moveTo(16, 16);
    c.lineTo(cw - 16, 16);
    c.lineTo(cw - 16, ch * 0.56);
    c.quadraticCurveTo(cw - 16, ch - 26, cw * 0.5, ch - 14);
    c.quadraticCurveTo(16, ch - 26, 16, ch * 0.56);
    c.closePath();
    c.fill();
    c.strokeStyle = '#e8e8e6';
    c.lineWidth = 6;
    c.stroke();

    // White pattee cross
    c.fillStyle = '#f2f2ef';
    const mx = cw * 0.5;
    const my = ch * 0.47;
    const arms: [number, number][][] = [
      [[mx - 42, 34], [mx + 42, 34], [mx + 18, my - 10], [mx - 18, my - 10]],
      [[mx - 42, ch - 44], [mx + 42, ch - 44], [mx + 18, my + 10], [mx - 18, my + 10]],
      [[34, my - 42], [34, my + 42], [mx - 10, my + 18], [mx - 10, my - 18]],
      [[cw - 34, my - 42], [cw - 34, my + 42], [mx + 10, my + 18], [mx + 10, my - 18]],
    ];
    for (const poly of arms) {
      c.beginPath();
      c.moveTo(poly[0][0], poly[0][1]);
      for (let i = 1; i < poly.length; i++) c.lineTo(poly[i][0], poly[i][1]);
      c.closePath();
      c.fill();
    }

    // Inner red shield
    c.fillStyle = '#b9442d';
    c.beginPath();
    c.moveTo(mx - 52, my - 56);
    c.lineTo(mx + 52, my - 56);
    c.lineTo(mx + 52, my + 12);
    c.quadraticCurveTo(mx + 52, my + 62, mx, my + 74);
    c.quadraticCurveTo(mx - 52, my + 62, mx - 52, my + 12);
    c.closePath();
    c.fill();
    c.strokeStyle = '#1f2326';
    c.lineWidth = 3;
    c.stroke();

    // Winged halo motif
    c.fillStyle = '#e7edf2';
    c.beginPath();
    c.ellipse(mx - 24, my - 22, 20, 10, -0.35, 0, Math.PI * 2);
    c.ellipse(mx + 24, my - 22, 20, 10, 0.35, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ebd252';
    c.beginPath();
    c.arc(mx, my - 26, 9, 0, Math.PI * 2);
    c.fill();

    // Tree stump & axe
    c.fillStyle = '#252620';
    c.fillRect(mx - 20, my + 24, 40, 26);
    c.fillStyle = '#f1d43a';
    c.beginPath();
    c.ellipse(mx, my + 24, 20, 7, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#332318';
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(mx - 20, my + 8);
    c.lineTo(mx + 14, my - 4);
    c.stroke();
    c.fillStyle = '#e6ebef';
    c.fillRect(mx + 6, my - 8, 12, 16);
  });
  const mat = createNearMaterial(0, 0xffffff, ctx.uniforms, { map: tex });
  const shield = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), mat);
  shield.position.set(x, y, z);
  parent.add(shield);
}

/** 1. Urząd Gminy Markowa + Poczta Polska at (-150.0, 79.4). */
function buildUrzadGminy(ctx: ModelContext, mats: CivicMaterials): { group: THREE.Group; excl: ModelExclusion } {
  const cx = -148.5;
  const cz = 79.0;
  const exclCx = -150.0;
  const exclCz = 79.4;
  // Local +X runs parallel to DW 881 / real OSM footprint; +Z faces DW 881 directly
  const rotY = -24.6 * DEG2RAD;
  const fp = sampleFootprint(ctx.terrain, cx, cz, 14.0, 10.0);
  const baseY = fp.maxY + 0.12;
  const bottomLocal = (fp.minY - 3.5) - baseY;

  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.rotation.y = rotY;

  // Paved civic forecourt plaza & main granite plinth
  addGroundedSlab(g, 29.0, 17.5, 0.0, bottomLocal, mats.graniteSlab, 0.4, 2.7);
  // Dedicated parking bay on east (Poczta) side, clear of main portico steps
  addGroundedSlab(g, 10.6, 5.2, 0.03, bottomLocal, mats.asphaltLot, 8.1, 8.8);
  // Subtle white parking bay stripes
  addBox(g, 0.12, 0.05, 4.2, mats.paintWhite, 4.4, 0.04, 8.8);
  addBox(g, 0.12, 0.05, 4.2, mats.paintWhite, 7.6, 0.04, 8.8);
  addBox(g, 0.12, 0.05, 4.2, mats.paintWhite, 10.8, 0.04, 8.8);

  // --- Main two-story Urząd Gminy hall ---
  const mW = 18.2;
  const mD = 11.4;
  const mCx = -2.6;
  const plinthH = 0.85;
  const wallH = 7.4; // floor-to-eave above plinth
  const eaveY = plinthH + wallH;

  addGroundedSlab(g, mW + 0.36, mD + 0.36, plinthH, bottomLocal, mats.graniteDark, mCx, 0);
  addBox(g, mW + 0.48, 0.14, mD + 0.48, mats.graniteSlab, mCx, plinthH + 0.05, 0);
  addBox(g, mW, wallH, mD, mats.creamPlaster, mCx, plinthH + wallH * 0.5, 0);

  // Corner pilasters & horizontal stringcourses
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(g, 0.55, wallH, 0.55, mats.trimWhite, mCx + sx * (mW * 0.5 - 0.1), plinthH + wallH * 0.5, sz * (mD * 0.5 - 0.1));
    }
  }
  addBox(g, mW + 0.28, 0.2, mD + 0.28, mats.trimWhite, mCx, plinthH + 3.7, 0);
  addBox(g, mW + 0.44, 0.32, mD + 0.44, mats.trimWhite, mCx, eaveY - 0.1, 0);

  // Burgundy-slate hipped roof with dormers and brick chimneys
  addHippedRoof(g, mW, mD, 3.9, 0.62, mats.roofBurgundy, mCx, eaveY, 0);
  for (const dx of [-5.2, 0, 5.2]) {
    addDormer(g, 2.0, 1.45, 2.1, mats.creamPlaster, mats.roofBurgundy, mats.glassWarm, mats.trimWhite, mCx + dx, eaveY + 0.72, 3.7, 0);
  }
  for (const dx of [-4.2, 4.2]) {
    addDormer(g, 1.9, 1.4, 2.0, mats.creamPlaster, mats.roofBurgundy, mats.glassWarm, mats.trimWhite, mCx + dx, eaveY + 0.72, -3.7, Math.PI);
  }
  addChimney(g, 0.9, 2.2, 0.9, mats.brickChimney, mats.graniteSlab, mCx - 4.4, eaveY + 2.5, -1.6);
  addChimney(g, 0.9, 2.1, 0.9, mats.brickChimney, mats.graniteSlab, mCx + 4.4, eaveY + 2.5, 1.6);

  // Front & rear window rhythm
  const frontCols = [-6.8, -4.1, 4.1, 6.8];
  for (const ox of frontCols) {
    addFramedWindow(g, 1.45, 1.9, 0.14, mats.glassWarm, mats.trimWhite, mCx + ox, plinthH + 1.95, mD * 0.5 + 0.02, 0);
    addFramedWindow(g, 1.45, 1.8, 0.14, mats.glassWarm, mats.trimWhite, mCx + ox, plinthH + 5.45, mD * 0.5 + 0.02, 0);
  }
  // Upper center windows flanking balcony door
  addFramedWindow(g, 1.25, 1.75, 0.14, mats.glassWarm, mats.trimWhite, mCx - 1.75, plinthH + 5.45, mD * 0.5 + 0.02, 0);
  addFramedWindow(g, 1.25, 1.75, 0.14, mats.glassWarm, mats.trimWhite, mCx + 1.75, plinthH + 5.45, mD * 0.5 + 0.02, 0);

  for (const ox of [-6.8, -4.1, -1.35, 1.35, 4.1, 6.8]) {
    addFramedWindow(g, 1.4, 1.85, 0.14, mats.glassWarm, mats.trimWhite, mCx + ox, plinthH + 1.95, -mD * 0.5 - 0.02, Math.PI);
    addFramedWindow(g, 1.4, 1.75, 0.14, mats.glassWarm, mats.trimWhite, mCx + ox, plinthH + 5.45, -mD * 0.5 - 0.02, Math.PI);
  }
  // West gable-side windows
  for (const oz of [-3.0, 0, 3.0]) {
    addFramedWindow(g, 1.35, 1.8, 0.14, mats.glassWarm, mats.trimWhite, mCx - mW * 0.5 - 0.02, plinthH + 1.95, oz, -Math.PI * 0.5);
    addFramedWindow(g, 1.35, 1.75, 0.14, mats.glassWarm, mats.trimWhite, mCx - mW * 0.5 - 0.02, plinthH + 5.45, oz, -Math.PI * 0.5);
  }

  // Classical entry portico with 4 columns, balcony & balustrade
  const portW = 6.2;
  const portD = 2.6;
  const portZ = mD * 0.5;
  addGroundedSlab(g, portW + 0.4, portD + 0.2, plinthH, bottomLocal, mats.graniteDark, mCx, portZ + portD * 0.5);
  addStepsZ(g, 4.4, 4, plinthH, 0.0, bottomLocal, 0.36, mats.graniteSlab, mCx, portZ + portD + 0.08);
  const colXs = [-2.5, -0.95, 0.95, 2.5];
  for (const ox of colXs) {
    addBox(g, 0.54, 0.26, 0.54, mats.trimWhite, mCx + ox, plinthH + 0.13, portZ + portD - 0.32);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.25, 10), mats.trimWhite);
    col.position.set(mCx + ox, plinthH + 1.86, portZ + portD - 0.32);
    g.add(col);
    addBox(g, 0.52, 0.22, 0.52, mats.trimWhite, mCx + ox, plinthH + 3.52, portZ + portD - 0.32);
  }
  // Portico slab & upper balcony balustrade
  addBox(g, portW + 0.36, 0.36, portD + 0.3, mats.trimWhite, mCx, plinthH + 3.74, portZ + portD * 0.5);
  addBalustrade(g, mCx - portW * 0.5, portZ + portD, mCx + portW * 0.5, portZ + portD, plinthH + 3.92, 0.95, mats.trimWhite, mats.trimWhite);
  addBalustrade(g, mCx - portW * 0.5, portZ + 0.15, mCx - portW * 0.5, portZ + portD, plinthH + 3.92, 0.95, mats.trimWhite, mats.trimWhite);
  addBalustrade(g, mCx + portW * 0.5, portZ + 0.15, mCx + portW * 0.5, portZ + portD, plinthH + 3.92, 0.95, mats.trimWhite, mats.trimWhite);

  // Entrance glazed double doors & balcony door
  addBox(g, 2.2, 2.65, 0.18, mats.darkSteel, mCx, plinthH + 1.32, portZ + 0.04);
  addBox(g, 1.9, 2.4, 0.22, mats.glassWarm, mCx, plinthH + 1.34, portZ + 0.06);
  addBox(g, 0.08, 2.4, 0.26, mats.darkSteel, mCx, plinthH + 1.34, portZ + 0.08);
  addBox(g, 1.35, 2.45, 0.16, mats.trimWhite, mCx, plinthH + 5.15, portZ + 0.04);
  addBox(g, 1.1, 2.25, 0.2, mats.glassWarm, mCx, plinthH + 5.15, portZ + 0.06);
  // Warm entry sconces
  addBox(g, 0.18, 0.34, 0.18, mats.lampWarm, mCx - 1.4, plinthH + 2.1, portZ + 0.18);
  addBox(g, 0.18, 0.34, 0.18, mats.lampWarm, mCx + 1.4, plinthH + 2.1, portZ + 0.18);

  // Coat of Arms + Main Civic Signboard on portico fascia (balanced, zero overlap)
  addMarkowaCoaPlaque(g, ctx, mCx - 2.38, plinthH + 3.74, portZ + portD + 0.22, 0.78, 0.9);
  addSignBoard(
    g,
    'URZĄD GMINY MARKOWA',
    'MARKOWA 1399',
    '#28364a',
    '#f2ede2',
    4.5,
    0.92,
    ctx.uniforms,
    mCx + 0.48,
    plinthH + 3.74,
    portZ + portD + 0.22,
    0,
    false
  );

  // --- Attached Poczta Polska wing (East / +X side) ---
  const pW = 7.4;
  const pD = 9.8;
  const pCx = mCx + mW * 0.5 + pW * 0.5 - 0.1; // 10.1
  const pWallH = 5.4;
  const pEaveY = plinthH + pWallH;

  addGroundedSlab(g, pW + 0.25, pD + 0.25, plinthH, bottomLocal, mats.graniteDark, pCx, -0.3);
  addBox(g, pW, pWallH, pD, mats.creamPlaster, pCx, plinthH + pWallH * 0.5, -0.3);
  addHippedRoof(g, pW, pD, 2.35, 0.48, mats.roofBurgundy, pCx, pEaveY, -0.3);
  // Subtle Poczta Polska red-yellow fascia band
  addBox(g, pW + 0.18, 0.58, 0.22, mats.pocztaRed, pCx, plinthH + 3.18, -0.3 + pD * 0.5 + 0.08);
  addBox(g, pW + 0.18, 0.16, 0.24, mats.pocztaYellow, pCx, plinthH + 2.82, -0.3 + pD * 0.5 + 0.09);
  addBox(g, 0.22, 0.58, pD + 0.16, mats.pocztaRed, pCx + pW * 0.5 + 0.08, plinthH + 3.18, -0.3);
  addBox(g, 0.24, 0.16, pD + 0.16, mats.pocztaYellow, pCx + pW * 0.5 + 0.09, plinthH + 2.82, -0.3);

  addSignBoard(
    g,
    'POCZTA POLSKA',
    'URZĄD POCZTOWY',
    '#d4302a',
    '#f4d032',
    4.6,
    0.88,
    ctx.uniforms,
    pCx,
    plinthH + 3.45,
    -0.3 + pD * 0.5 + 0.22,
    0,
    true
  );

  // Post office entry, canopy, windows, red mailbox
  addBox(g, 1.5, 2.35, 0.16, mats.darkSteel, pCx - 1.3, plinthH + 1.18, -0.3 + pD * 0.5 + 0.03);
  addBox(g, 1.26, 2.15, 0.2, mats.glassWarm, pCx - 1.3, plinthH + 1.2, -0.3 + pD * 0.5 + 0.05);
  addBox(g, 3.0, 0.16, 1.5, mats.pocztaRed, pCx - 1.3, plinthH + 2.52, -0.3 + pD * 0.5 + 0.72);
  addStepsZ(g, 2.6, 3, plinthH, 0.0, bottomLocal, 0.34, mats.graniteSlab, pCx - 1.3, -0.3 + pD * 0.5 + 0.08);
  addFramedWindow(g, 1.85, 1.65, 0.14, mats.glassWarm, mats.trimWhite, pCx + 1.55, plinthH + 1.65, -0.3 + pD * 0.5 + 0.03, 0);
  addFramedWindow(g, 1.45, 1.25, 0.14, mats.glassWarm, mats.trimWhite, pCx - 1.3, plinthH + 4.35, -0.3 + pD * 0.5 + 0.03, 0);
  addFramedWindow(g, 1.45, 1.25, 0.14, mats.glassWarm, mats.trimWhite, pCx + 1.55, plinthH + 4.35, -0.3 + pD * 0.5 + 0.03, 0);
  addFramedWindow(g, 1.5, 1.6, 0.14, mats.glassWarm, mats.trimWhite, pCx + pW * 0.5 + 0.02, plinthH + 1.65, -0.3, Math.PI * 0.5);
  // Classic red Polish wall mailbox
  addBox(g, 0.44, 0.58, 0.24, mats.pocztaRed, pCx + 0.15, plinthH + 1.35, -0.3 + pD * 0.5 + 0.18);
  addBox(g, 0.32, 0.05, 0.04, mats.darkSteel, pCx + 0.15, plinthH + 1.52, -0.3 + pD * 0.5 + 0.31);

  // Forecourt details: flagpole, benches, planters, lamps, 2 parked cars
  addFlagpole(g, 8.6, ctx.uniforms, mCx - 7.4, 0.02, portZ + portD + 1.1);
  addPlanter(g, mats, mCx - 4.4, 0.02, portZ + portD + 0.55);
  addPlanter(g, mats, mCx + 4.4, 0.02, portZ + portD + 0.55);
  addBench(g, mats, mCx - 7.2, 0.02, portZ + 2.4, 0);
  addLampPost(g, mats, mCx - 10.6, 0.02, portZ + portD + 1.6);
  addLampPost(g, mats, pCx + 3.4, 0.02, -0.3 + pD * 0.5 + 2.0);
  addParkedVehicle(g, 0x3b4d63, ctx.uniforms, 6.0, 0.03, 8.8, 0, 'car');
  addParkedVehicle(g, 0xc8ccd0, ctx.uniforms, 9.2, 0.03, 8.8, 0, 'car');

  ctx.collision.addRect(cx, cz, 12.8, 6.4);
  return { group: g, excl: { cx: exclCx, cz: exclCz, radius: 22 } };
}

/** 2. Dom Ludowy im. Wincentego Witosa / Centrum Kultury Gminy Markowa (CKGM). */
function buildDomLudowy(ctx: ModelContext, mats: CivicMaterials): { group: THREE.Group; excl: ModelExclusion } {
  // Open meadow in Markowa Centrum: 38.6m from nearest road, 31.7m from nearest building
  const cx = -78.0;
  const cz = 70.0;
  const rotY = -27.0 * DEG2RAD;
  const fp = sampleFootprint(ctx.terrain, cx, cz, 16.0, 10.5);
  const baseY = fp.maxY + 0.14;
  const bottomLocal = (fp.minY - 3.5) - baseY;

  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.rotation.y = rotY;

  // Paved cultural courtyard & entrance walkway
  addGroundedSlab(g, 33.5, 16.8, 0.0, bottomLocal, mats.graniteSlab, 0.8, 2.2);
  addGroundedSlab(g, 11.0, 4.0, 0.03, bottomLocal, mats.asphaltLot, 11.2, 8.0);

  // --- Historic Dom Ludowy hall (19th-c. estate stable converted 1931) ---
  const hW = 18.0;
  const hD = 11.2;
  const hCx = -4.5;
  const plinthH = 0.78;
  const wallH = 6.3;
  const eaveY = plinthH + wallH;
  const roofRise = 4.6;

  addGroundedSlab(g, hW + 0.36, hD + 0.36, plinthH, bottomLocal, mats.brickBase, hCx, 0);
  addBox(g, hW, wallH, hD, mats.ochrePlaster, hCx, plinthH + wallH * 0.5, 0);
  addBox(g, hW + 0.32, 0.24, hD + 0.32, mats.trimWhite, hCx, eaveY - 0.1, 0);
  addBox(g, hW + 0.22, 0.16, hD + 0.22, mats.trimWhite, hCx, plinthH + 3.25, 0);

  // Steep terracotta gable roof with ridge along X (rotate gable roof 90°)
  const roofG = new THREE.Group();
  roofG.position.set(hCx, eaveY, 0);
  roofG.rotation.y = Math.PI * 0.5;
  addGableRoof(roofG, hD, hW, roofRise, 0.68, 0.62, mats.roofTerracotta, 0, 0, 0, 0.18);
  g.add(roofG);
  // Gable walls on west (-X) and east (+X) ends with subtle attic roundels
  addGableWallX(g, hD, roofRise, 0.38, mats.ochrePlaster, hCx - hW * 0.5 + 0.18, eaveY, 0);
  addGableWallX(g, hD, roofRise, 0.38, mats.ochrePlaster, hCx + hW * 0.5 - 0.18, eaveY, 0);
  addBox(g, 0.22, 0.9, 0.9, mats.trimWhite, hCx - hW * 0.5 - 0.04, eaveY + 1.85, 0);
  addBox(g, 0.26, 0.72, 0.72, mats.glassWarm, hCx - hW * 0.5 - 0.05, eaveY + 1.85, 0);
  // Historic brick chimneys
  addChimney(g, 0.85, 2.5, 0.85, mats.brickChimney, mats.graniteSlab, hCx - 5.2, eaveY + 2.4, -2.1);
  addChimney(g, 0.85, 2.3, 0.85, mats.brickChimney, mats.graniteSlab, hCx + 3.6, eaveY + 2.4, -2.1);

  // Corner pilasters
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(g, 0.46, wallH, 0.46, mats.trimWhite, hCx + sx * (hW * 0.5 - 0.08), plinthH + wallH * 0.5, sz * (hD * 0.5 - 0.08));
    }
  }

  // Arched auditorium windows along front, rear, and west facade
  for (const ox of [-6.6, -4.6, 4.6, 6.6]) {
    addArchedWindow(g, 1.35, 2.25, 0.14, mats.glassWarm, mats.trimWhite, hCx + ox, plinthH + 1.9, hD * 0.5 + 0.03, 0);
    addArchedWindow(g, 1.25, 1.95, 0.14, mats.glassWarm, mats.trimWhite, hCx + ox, plinthH + 4.95, hD * 0.5 + 0.03, 0);
  }
  for (const ox of [-6.4, -3.2, 0, 3.2, 6.4]) {
    addArchedWindow(g, 1.35, 2.25, 0.14, mats.glassWarm, mats.trimWhite, hCx + ox, plinthH + 1.9, -hD * 0.5 - 0.03, Math.PI);
    addArchedWindow(g, 1.25, 1.95, 0.14, mats.glassWarm, mats.trimWhite, hCx + ox, plinthH + 4.95, -hD * 0.5 - 0.03, Math.PI);
  }
  for (const oz of [-2.8, 0, 2.8]) {
    addArchedWindow(g, 1.3, 2.15, 0.14, mats.glassWarm, mats.trimWhite, hCx - hW * 0.5 - 0.03, plinthH + 1.9, oz, -Math.PI * 0.5);
  }

  // Iconic post-war front colonnade porch & upper terrace balustrade (+Z facade)
  const pW = 8.4;
  const pD = 3.4;
  const pZ = hD * 0.5;
  addGroundedSlab(g, pW + 0.32, pD + 0.2, plinthH, bottomLocal, mats.brickBase, hCx, pZ + pD * 0.5);
  addBox(g, pW + 0.42, 0.12, pD + 0.3, mats.graniteSlab, hCx, plinthH + 0.02, pZ + pD * 0.5);
  addStepsZ(g, 5.4, 4, plinthH, 0.0, bottomLocal, 0.36, mats.graniteSlab, hCx, pZ + pD + 0.1);

  for (const ox of [-3.5, -1.25, 1.25, 3.5]) {
    addBox(g, 0.52, 0.26, 0.52, mats.trimWhite, hCx + ox, plinthH + 0.16, pZ + pD - 0.36);
    addBox(g, 0.38, 2.95, 0.38, mats.trimWhite, hCx + ox, plinthH + 1.72, pZ + pD - 0.36);
    addBox(g, 0.54, 0.22, 0.54, mats.trimWhite, hCx + ox, plinthH + 3.24, pZ + pD - 0.36);
  }
  // Upper terrace slab + white balustrade
  addBox(g, pW + 0.36, 0.32, pD + 0.26, mats.trimWhite, hCx, plinthH + 3.48, pZ + pD * 0.5);
  addBalustrade(g, hCx - pW * 0.5, pZ + pD, hCx + pW * 0.5, pZ + pD, plinthH + 3.64, 0.96, mats.trimWhite, mats.trimWhite, 0.4);
  addBalustrade(g, hCx - pW * 0.5, pZ + 0.15, hCx - pW * 0.5, pZ + pD, plinthH + 3.64, 0.96, mats.trimWhite, mats.trimWhite, 0.4);
  addBalustrade(g, hCx + pW * 0.5, pZ + 0.15, hCx + pW * 0.5, pZ + pD, plinthH + 3.64, 0.96, mats.trimWhite, mats.trimWhite, 0.4);

  // Historic timber double doors under porch + upper terrace French doors
  addBox(g, 2.25, 2.55, 0.18, mats.timberDark, hCx, plinthH + 1.28, pZ + 0.04);
  addBox(g, 1.85, 2.15, 0.22, mats.glassWarm, hCx, plinthH + 1.4, pZ + 0.06);
  addBox(g, 1.65, 2.35, 0.16, mats.trimWhite, hCx, plinthH + 4.82, pZ + 0.04);
  addBox(g, 1.38, 2.1, 0.2, mats.glassWarm, hCx, plinthH + 4.82, pZ + 0.06);
  // Warm porch pendant lamps
  addBox(g, 0.22, 0.28, 0.22, mats.lampWarm, hCx - 2.2, plinthH + 3.0, pZ + 1.8);
  addBox(g, 0.22, 0.28, 0.22, mats.lampWarm, hCx + 2.2, plinthH + 3.0, pZ + 1.8);

  // Authentic forest-green enamel plaque inspired by Commons photo "Dom Ludowy w Markowej - tablica.jpg"
  addSignBoard(
    g,
    'DOM LUDOWY',
    'IM. W. WITOSA W MARKOWEJ',
    '#1c4f28',
    '#f2efe6',
    2.1,
    0.72,
    ctx.uniforms,
    hCx - 5.6,
    plinthH + 3.5,
    pZ + 0.14,
    0,
    false
  );
  // Main terrace fascia signboard
  addSignBoard(
    g,
    'DOM LUDOWY • CKGM',
    'CENTRUM KULTURY GMINY MARKOWA',
    '#1c4f28',
    '#f6f1e6',
    6.4,
    0.96,
    ctx.uniforms,
    hCx,
    plinthH + 3.48,
    pZ + pD + 0.2,
    0,
    false
  );

  // --- Modern Glass Elevator Link (connects historic Dom Ludowy & CKGM wing) ---
  const lW = 3.6;
  const lD = 7.2;
  const lCx = hCx + hW * 0.5 + lW * 0.5; // 6.3
  const lH = 9.0;
  addGroundedSlab(g, lW + 0.2, lD + 0.2, plinthH, bottomLocal, mats.graniteDark, lCx, 0.4);
  // Interior elevator shaft core + floor slab for realism behind transparent glass
  addBox(g, 1.85, lH - 0.6, 1.9, mats.modernPlaster, lCx, plinthH + (lH - 0.6) * 0.5, -0.4);
  addBox(g, lW - 0.2, 0.24, lD - 0.2, mats.graniteDark, lCx, plinthH + 3.8, 0.4);
  // Glass curtain-wall elevator enclosure
  addBox(g, lW, lH, lD, mats.glassElevator, lCx, plinthH + lH * 0.5, 0.4);
  // Dark anthracite steel structural mullions & flat cap
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(g, 0.18, lH + 0.2, 0.18, mats.darkSteel, lCx + sx * (lW * 0.5), plinthH + lH * 0.5, 0.4 + sz * (lD * 0.5));
    }
  }
  addBox(g, lW + 0.36, 0.34, lD + 0.36, mats.darkSteel, lCx, plinthH + lH + 0.14, 0.4);
  addBox(g, lW + 0.12, 0.14, lD + 0.12, mats.darkSteel, lCx, plinthH + 3.82, 0.4);
  addBox(g, lW + 0.12, 0.14, lD + 0.12, mats.darkSteel, lCx, plinthH + 6.9, 0.4);

  // --- Contemporary CKGM Exhibition Wing ---
  const cW = 8.4;
  const cD = 10.2;
  const cCx = lCx + lW * 0.5 + cW * 0.5; // 12.3
  const cH = 7.6;
  addGroundedSlab(g, cW + 0.25, cD + 0.25, plinthH, bottomLocal, mats.graniteDark, cCx, 0);
  addBox(g, cW, cH, cD, mats.modernPlaster, cCx, plinthH + cH * 0.5, 0);
  // Sleek dark overhanging parapet roof + rooftop solar array
  addBox(g, cW + 0.9, 0.48, cD + 0.9, mats.darkSteel, cCx, plinthH + cH + 0.2, 0);
  for (const sx of [-2.2, 0, 2.2]) {
    addBox(g, 1.85, 0.08, 3.1, mats.solarPanel, cCx + sx, plinthH + cH + 0.72, -1.6, 0.28, 0, 0);
    addBox(g, 1.85, 0.08, 3.1, mats.solarPanel, cCx + sx, plinthH + cH + 0.72, 2.0, 0.28, 0, 0);
  }
  // Modern curtain walls & timber vertical louvers
  addBox(g, cW - 1.2, 2.75, 0.16, mats.glassModern, cCx, plinthH + 1.5, cD * 0.5 + 0.03);
  addBox(g, cW - 1.4, 2.35, 0.16, mats.glassModern, cCx, plinthH + 5.2, cD * 0.5 + 0.03);
  addBox(g, 0.16, 2.75, cD - 1.6, mats.glassModern, cCx + cW * 0.5 + 0.03, plinthH + 1.5, 0);
  addBox(g, 0.16, 2.35, cD - 2.0, mats.glassModern, cCx + cW * 0.5 + 0.03, plinthH + 5.2, 0);
  addBox(g, cW - 1.8, 2.2, 0.16, mats.glassModern, cCx, plinthH + 5.2, -cD * 0.5 - 0.03);
  for (let i = 0; i < 6; i++) {
    addBox(g, 0.14, cH - 0.8, 0.26, mats.timberWarm, cCx - 3.6 + i * 0.42, plinthH + cH * 0.5, cD * 0.5 + 0.16);
  }
  addBox(g, 5.2, 0.18, 1.6, mats.darkSteel, cCx + 0.9, plinthH + 3.05, cD * 0.5 + 0.8);
  addStepsZ(g, 3.8, 3, plinthH, 0.0, bottomLocal, 0.34, mats.graniteSlab, cCx + 0.9, cD * 0.5 + 0.1);
  addSignBoard(
    g,
    'CKGM',
    'GALERIA • SALA',
    '#2e343a',
    '#f4efe4',
    2.8,
    0.92,
    ctx.uniforms,
    cCx + 1.5,
    plinthH + 6.9,
    cD * 0.5 + 0.2,
    0,
    true
  );

  // Courtyard furniture, lighting, planters, flagpole & car
  addFlagpole(g, 8.2, ctx.uniforms, hCx - 7.8, 0.02, pZ + pD + 1.0);
  addBench(g, mats, hCx - 6.0, 0.02, pZ + 2.5, 0);
  addBench(g, mats, hCx + 5.6, 0.02, pZ + 2.5, 0);
  addPlanter(g, mats, hCx + 5.4, 0.02, pZ + pD + 0.7, 2.0, 0.9);
  addBollard(g, mats, cCx - 2.2, 0.02, cD * 0.5 + 1.8);
  addBollard(g, mats, cCx + 3.2, 0.02, cD * 0.5 + 1.8);
  addLampPost(g, mats, hCx - 9.0, 0.02, pZ + pD + 1.9);
  addLampPost(g, mats, cCx + 3.9, 0.02, cD * 0.5 + 2.8);
  addParkedVehicle(g, 0x723131, ctx.uniforms, 11.4, 0.03, 8.1, Math.PI * 0.5, 'car');

  ctx.collision.addRect(cx, cz, 15.5, 6.8);
  return { group: g, excl: { cx, cz, radius: 24 } };
}

/** 3. Ośrodek Zdrowia i Apteka at (-339.7, 54.5). */
function buildOsrodekZdrowia(ctx: ModelContext, mats: CivicMaterials): { group: THREE.Group; excl: ModelExclusion } {
  const exclCx = -339.7;
  const exclCz = 54.5;
  // Offset slightly back from DW 881 so building & forecourt stay >4m clear of asphalt
  const cx = -338.4;
  const cz = 57.5;
  const rotY = 156.7 * DEG2RAD; // +Z faces DW 881 directly
  const fp = sampleFootprint(ctx.terrain, cx, cz, 10.0, 7.5);
  const baseY = fp.maxY + 0.1;
  const bottomLocal = (fp.minY - 3.5) - baseY;

  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.rotation.y = rotY;

  // Paved clinic apron
  addGroundedSlab(g, 19.2, 13.8, 0.0, bottomLocal, mats.graniteSlab, 0, 1.4);

  const w = 16.0;
  const d = 9.0;
  const plinthH = 0.65;
  const wallH = 6.4;
  const eaveY = plinthH + wallH;

  addGroundedSlab(g, w + 0.3, d + 0.3, plinthH, bottomLocal, mats.graniteDark, 0, 0);
  addBox(g, w, wallH, d, mats.clinicalCream, 0, plinthH + wallH * 0.5, 0);
  // Soft-teal clinical bands & vertical entrance frame
  addBox(g, w + 0.18, 0.42, d + 0.18, mats.clinicTeal, 0, plinthH + 3.15, 0);
  addBox(g, w + 0.24, 0.28, d + 0.24, mats.trimWhite, 0, eaveY - 0.12, 0);
  addBox(g, 4.2, wallH - 0.1, 0.16, mats.clinicTeal, -1.6, plinthH + wallH * 0.5, d * 0.5 + 0.04);

  addHippedRoof(g, w, d, 2.55, 0.55, mats.roofSlate, 0, eaveY, 0);
  addChimney(g, 0.72, 1.85, 0.72, mats.graniteDark, mats.graniteSlab, 4.8, eaveY + 1.3, -1.8);

  // Regular clinical window grid
  const winXs = [-6.0, -4.1, 2.2, 4.2, 6.1];
  for (const ox of winXs) {
    addFramedWindow(g, 1.32, 1.55, 0.14, mats.glassModern, mats.trimWhite, ox, plinthH + 1.75, d * 0.5 + 0.02, 0);
    addFramedWindow(g, 1.32, 1.5, 0.14, mats.glassModern, mats.trimWhite, ox, plinthH + 4.75, d * 0.5 + 0.02, 0);
    addFramedWindow(g, 1.32, 1.5, 0.14, mats.glassModern, mats.trimWhite, ox, plinthH + 1.75, -d * 0.5 - 0.02, Math.PI);
    addFramedWindow(g, 1.32, 1.5, 0.14, mats.glassModern, mats.trimWhite, ox, plinthH + 4.75, -d * 0.5 - 0.02, Math.PI);
  }
  addFramedWindow(g, 2.1, 1.45, 0.14, mats.glassModern, mats.trimWhite, -1.6, plinthH + 4.75, d * 0.5 + 0.12, 0);
  // Pharmacy showcase window on east (+X) wing corner
  addFramedWindow(g, 2.1, 1.9, 0.14, mats.glassModern, mats.trimWhite, w * 0.5 + 0.02, plinthH + 1.65, 1.5, Math.PI * 0.5);

  // Glass sliding entrance + canopy + steps
  addBox(g, 2.3, 2.45, 0.18, mats.darkSteel, -1.6, plinthH + 1.22, d * 0.5 + 0.12);
  addBox(g, 1.95, 2.2, 0.22, mats.glassModern, -1.6, plinthH + 1.24, d * 0.5 + 0.14);
  addBox(g, 4.4, 0.18, 2.1, mats.clinicTeal, -1.6, plinthH + 2.68, d * 0.5 + 1.05);
  addBox(g, 0.14, 2.65, 0.14, mats.brushedSteel, -3.55, plinthH + 1.32, d * 0.5 + 1.9);
  addBox(g, 0.14, 2.65, 0.14, mats.brushedSteel, 0.35, plinthH + 1.32, d * 0.5 + 1.9);
  addStepsZ(g, 3.2, 3, plinthH, 0.0, bottomLocal, 0.34, mats.graniteSlab, -1.6, d * 0.5 + 0.18);

  // Accessible wheelchair ramp with double brushed-steel handrails
  const rampLen = 4.6;
  const rampRise = plinthH;
  const rampSlope = Math.atan2(rampRise, rampLen);
  const rampX0 = 0.0;
  const rampZ = d * 0.5 + 1.15;
  addGroundedSlab(g, 1.3, 1.5, plinthH, bottomLocal, mats.graniteSlab, 0.65, rampZ);
  // Sloped concrete ramp wedge
  const rampMesh = addBox(g, Math.hypot(rampLen, rampRise), 0.22, 1.26, mats.graniteSlab, rampX0 + 1.3 + rampLen * 0.5, plinthH * 0.5 - 0.08, rampZ, 0, 0, -rampSlope);
  rampMesh.castShadow = false;
  // Support beneath ramp down to ground
  addGroundedSlab(g, rampLen - 0.3, 1.1, plinthH * 0.45, bottomLocal, mats.graniteDark, rampX0 + 1.3 + rampLen * 0.42, rampZ);
  // Handrails on front and rear edges
  for (const rz of [rampZ - 0.56, rampZ + 0.56]) {
    addBox(g, Math.hypot(rampLen, rampRise), 0.06, 0.06, mats.brushedSteel, rampX0 + 1.3 + rampLen * 0.5, plinthH * 0.5 + 0.88, rz, 0, 0, -rampSlope);
    for (let i = 0; i <= 3; i++) {
      const f = i / 3;
      const px = rampX0 + 1.3 + rampLen * f;
      const py = plinthH * (1 - f);
      addBox(g, 0.06, 0.92, 0.06, mats.brushedSteel, px, py + 0.46, rz);
    }
  }

  // Glowing green pharmacy cross + clinical signboard
  addPharmacyCross(g, mats, 6.2, plinthH + 3.25, d * 0.5 + 0.42, 0);
  addSignBoard(
    g,
    'OŚRODEK ZDROWIA • APTEKA',
    'MARKOWA 1362',
    '#2f6f6d',
    '#f4f6f5',
    5.8,
    0.92,
    ctx.uniforms,
    -1.6,
    plinthH + 3.2,
    d * 0.5 + 0.24,
    0,
    true
  );

  // Exterior lamps & parked car (safely off DW 881 and clear of bollards)
  addBollard(g, mats, -8.4, 0.02, d * 0.5 + 2.3);
  addBollard(g, mats, 6.8, 0.02, d * 0.5 + 2.3);
  addParkedVehicle(g, 0xe8e9ec, ctx.uniforms, -5.6, 0.03, 7.1, Math.PI * 0.5, 'car');

  ctx.collision.addRect(cx, cz, 8.2, 5.2);
  return { group: g, excl: { cx: exclCx, cz: exclCz, radius: 16 } };
}

/** 4. Przychodnia i Apteka (Krzyżówka, Markowa 1679) near (1289.5, -496.5). */
function buildPrzychodniaKrzyzowka(ctx: ModelContext, mats: CivicMaterials): { group: THREE.Group; excl: ModelExclusion } {
  const exclCx = 1289.5;
  const exclCz = -496.5;
  // Nestled neatly inside the Krzyżówka service road loop (4.0m clear of every road edge)
  const cx = 1292.5;
  const cz = -507.5;
  const rotY = -16.0 * DEG2RAD;
  const fp = sampleFootprint(ctx.terrain, cx, cz, 9.0, 6.8);
  const baseY = fp.maxY + 0.1;
  const bottomLocal = (fp.minY - 3.5) - baseY;

  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.rotation.y = rotY;

  // Courtyard paving + painted parking bays
  addGroundedSlab(g, 18.0, 14.0, 0.0, bottomLocal, mats.graniteSlab, 0, 1.4);
  addGroundedSlab(g, 9.2, 3.8, 0.03, bottomLocal, mats.asphaltLot, 2.2, 6.8);
  addBox(g, 0.12, 0.05, 3.4, mats.paintWhite, -0.4, 0.04, 6.8);
  addBox(g, 0.12, 0.05, 3.4, mats.paintWhite, 2.5, 0.04, 6.8);
  addBox(g, 0.12, 0.05, 3.4, mats.paintWhite, 5.4, 0.04, 6.8);

  const w = 14.4;
  const d = 8.8;
  const plinthH = 0.58;
  const wallH = 5.4;
  const eaveY = plinthH + wallH;

  addGroundedSlab(g, w + 0.28, d + 0.28, plinthH, bottomLocal, mats.graniteDark, 0, 0);
  addBox(g, w, wallH, d, mats.ivoryPlaster, 0, plinthH + wallH * 0.5, 0);
  addBox(g, w + 0.18, 0.34, d + 0.18, mats.clinicSage, 0, plinthH + 2.95, 0);
  addBox(g, w + 0.26, 0.22, d + 0.26, mats.trimWhite, 0, eaveY - 0.1, 0);

  addHippedRoof(g, w, d, 2.6, 0.54, mats.roofTerracotta, 0, eaveY, 0);
  addDormer(g, 2.2, 1.25, 1.9, mats.ivoryPlaster, mats.roofTerracotta, mats.glassModern, mats.trimWhite, -1.6, eaveY + 0.58, 2.6, 0);
  addChimney(g, 0.68, 1.8, 0.68, mats.brickChimney, mats.graniteSlab, 4.2, eaveY + 1.4, -1.4);

  for (const ox of [-5.2, -3.4, 2.8, 4.8]) {
    addFramedWindow(g, 1.3, 1.5, 0.14, mats.glassModern, mats.trimWhite, ox, plinthH + 1.65, d * 0.5 + 0.02, 0);
    addFramedWindow(g, 1.3, 1.25, 0.14, mats.glassModern, mats.trimWhite, ox, plinthH + 4.25, d * 0.5 + 0.02, 0);
  }
  for (const ox of [-4.6, 0, 4.6]) {
    addFramedWindow(g, 1.35, 1.5, 0.14, mats.glassModern, mats.trimWhite, ox, plinthH + 1.65, -d * 0.5 - 0.02, Math.PI);
  }

  // Entry vestibule + canopy + steps
  addBox(g, 3.0, 2.65, 1.2, mats.ivoryPlaster, -0.6, plinthH + 1.32, d * 0.5 + 0.55);
  addBox(g, 1.9, 2.25, 0.18, mats.glassModern, -0.6, plinthH + 1.15, d * 0.5 + 1.12);
  addBox(g, 3.6, 0.18, 1.75, mats.clinicSage, -0.6, plinthH + 2.75, d * 0.5 + 0.85);
  addStepsZ(g, 2.8, 3, plinthH, 0.0, bottomLocal, 0.34, mats.graniteSlab, -0.6, d * 0.5 + 1.2);

  addPharmacyCross(g, mats, 5.8, plinthH + 2.95, d * 0.5 + 0.42, 0);
  addSignBoard(
    g,
    'PRZYCHODNIA • APTEKA',
    'MARKOWA 1679 • KRZYŻÓWKA',
    '#346b5c',
    '#f4f5f2',
    5.4,
    0.88,
    ctx.uniforms,
    -0.6,
    plinthH + 3.25,
    d * 0.5 + 0.22,
    0,
    true
  );

  addBollard(g, mats, -4.6, 0.02, d * 0.5 + 2.2);
  addParkedVehicle(g, 0x4b6a7a, ctx.uniforms, 1.05, 0.03, 6.8, 0, 'car');

  ctx.collision.addRect(cx, cz, 7.6, 5.0);
  return { group: g, excl: { cx: exclCx, cz: exclCz, radius: 17 } };
}

/** 5. Bank Spółdzielczy w Markowej (Nizina / Cierpisz) near (-1306.0, -52.3). */
function buildBankSpoldzielczy(ctx: ModelContext, mats: CivicMaterials): { group: THREE.Group; excl: ModelExclusion } {
  const exclCx = -1306.0;
  const exclCz = -52.3;
  // Slightly nudged east for comfortable clearance from the west service road
  const cx = -1303.5;
  const cz = -52.3;
  const rotY = 175.0 * DEG2RAD; // +Z faces NORTH toward DW 881
  const fp = sampleFootprint(ctx.terrain, cx, cz, 8.5, 6.8);
  const baseY = fp.maxY + 0.1;
  const bottomLocal = (fp.minY - 3.5) - baseY;

  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.rotation.y = rotY;

  // Granite bank forecourt
  addGroundedSlab(g, 16.5, 13.0, 0.0, bottomLocal, mats.graniteSlab, 0, 1.5);

  const w = 13.0;
  const d = 9.0;
  const plinthH = 0.65;
  const wallH = 6.2;
  const eaveY = plinthH + wallH;

  addGroundedSlab(g, w + 0.3, d + 0.3, plinthH, bottomLocal, mats.graniteDark, 0, 0);
  addBox(g, w, wallH, d, mats.creamPlaster, 0, plinthH + wallH * 0.5, 0);
  // Signature forest-green Bank Spółdzielczy fascia band & cornice
  addBox(g, w + 0.2, 0.92, d + 0.2, mats.bankGreen, 0, plinthH + 3.05, 0);
  addBox(g, w + 0.28, 0.24, d + 0.28, mats.trimWhite, 0, eaveY - 0.1, 0);

  // Dark green-slate hipped roof with small dormers & chimney
  addHippedRoof(g, w, d, 2.8, 0.54, mats.roofGreenSlate, 0, eaveY, 0);
  addDormer(g, 1.8, 1.2, 1.8, mats.creamPlaster, mats.roofGreenSlate, mats.glassWarm, mats.trimWhite, -2.6, eaveY + 0.6, 2.7, 0);
  addDormer(g, 1.8, 1.2, 1.8, mats.creamPlaster, mats.roofGreenSlate, mats.glassWarm, mats.trimWhite, 2.6, eaveY + 0.6, 2.7, 0);
  addChimney(g, 0.72, 1.85, 0.72, mats.brickChimney, mats.graniteSlab, -4.0, eaveY + 1.4, -1.6);

  // Front & rear windows
  for (const ox of [-4.4, -2.2, 2.4, 4.4]) {
    addFramedWindow(g, 1.35, 1.48, 0.14, mats.glassWarm, mats.trimWhite, ox, plinthH + 4.75, d * 0.5 + 0.02, 0);
    addFramedWindow(g, 1.35, 1.48, 0.14, mats.glassWarm, mats.trimWhite, ox, plinthH + 4.75, -d * 0.5 - 0.02, Math.PI);
  }
  addFramedWindow(g, 1.65, 1.8, 0.14, mats.glassWarm, mats.trimWhite, -4.1, plinthH + 1.6, d * 0.5 + 0.02, 0);
  addFramedWindow(g, 1.5, 1.65, 0.14, mats.glassWarm, mats.trimWhite, -4.1, plinthH + 1.6, -d * 0.5 - 0.02, Math.PI);
  addFramedWindow(g, 1.5, 1.65, 0.14, mats.glassWarm, mats.trimWhite, 4.1, plinthH + 1.6, -d * 0.5 - 0.02, Math.PI);

  // Recessed front bank entrance & canopy
  addBox(g, 2.25, 2.48, 0.22, mats.bankGreen, -0.7, plinthH + 1.24, d * 0.5 + 0.04);
  addBox(g, 1.82, 2.2, 0.26, mats.glassWarm, -0.7, plinthH + 1.24, d * 0.5 + 0.06);
  addBox(g, 3.2, 0.18, 1.5, mats.bankGreen, -0.7, plinthH + 2.6, d * 0.5 + 0.72);
  addStepsZ(g, 2.8, 3, plinthH, 0.0, bottomLocal, 0.34, mats.graniteSlab, -0.7, d * 0.5 + 0.1);

  // Glowing ATM alcove (Bankomat 24h) on right side of front facade
  addBox(g, 1.55, 2.25, 0.24, mats.darkSteel, 3.35, plinthH + 1.28, d * 0.5 + 0.08);
  addBox(g, 0.96, 0.72, 0.28, mats.atmGlow, 3.35, plinthH + 1.48, d * 0.5 + 0.1);
  addBox(g, 0.88, 0.26, 0.28, mats.brushedSteel, 3.35, plinthH + 0.9, d * 0.5 + 0.14);
  addSignBoard(
    g,
    'BANKOMAT',
    '24H',
    '#1b5e36',
    '#e8f7ee',
    1.55,
    0.46,
    ctx.uniforms,
    3.35,
    plinthH + 2.65,
    d * 0.5 + 0.18,
    0,
    true
  );

  addSignBoard(
    g,
    'BANK SPÓŁDZIELCZY',
    'W MARKOWEJ',
    '#1b5e36',
    '#f4f5ee',
    5.4,
    0.9,
    ctx.uniforms,
    -0.5,
    plinthH + 3.05,
    d * 0.5 + 0.2,
    0,
    true
  );

  addBollard(g, mats, -6.6, 0.02, d * 0.5 + 1.9);
  addBollard(g, mats, 4.9, 0.02, d * 0.5 + 1.9);
  addParkedVehicle(g, 0x2f4e3c, ctx.uniforms, -3.8, 0.03, 6.7, Math.PI * 0.5, 'car');

  ctx.collision.addRect(cx, cz, 7.0, 5.0);
  return { group: g, excl: { cx: exclCx, cz: exclCz, radius: 14 } };
}

export function buildCivicCenter(ctx: ModelContext): ModelBuildResult {
  const group = new THREE.Group();
  group.name = 'CivicCenterAndDomLudowy';
  const exclusions: ModelExclusion[] = [];
  const mats = makeCivicMaterials(ctx);

  const urzad = buildUrzadGminy(ctx, mats);
  group.add(urzad.group);
  exclusions.push(urzad.excl);

  const dom = buildDomLudowy(ctx, mats);
  group.add(dom.group);
  exclusions.push(dom.excl);

  const osrodek = buildOsrodekZdrowia(ctx, mats);
  group.add(osrodek.group);
  exclusions.push(osrodek.excl);

  const przychodnia = buildPrzychodniaKrzyzowka(ctx, mats);
  group.add(przychodnia.group);
  exclusions.push(przychodnia.excl);

  const bank = buildBankSpoldzielczy(ctx, mats);
  group.add(bank.group);
  exclusions.push(bank.excl);

  return { group, exclusions };
}
