import * as THREE from 'three';
import { createNearMaterial } from '../shaders';
import {
  addBox,
  addChimney,
  addDormer,
  addFenceSegment,
  addFramedWindow,
  addGableRoof,
  addGableWallZ,
  addHippedRoof,
  addParkedVehicle,
  addShedRoofZ,
  addSignBoard,
  ModelBuildResult,
  ModelContext,
  ModelExclusion,
  sampleFootprint,
} from './shared';

const DEG = Math.PI / 180;

interface MaterialPalette {
  plinthStone: THREE.ShaderMaterial;
  darkStone: THREE.ShaderMaterial;
  stepGranite: THREE.ShaderMaterial;
  brickHistoric: THREE.ShaderMaterial;
  brickChimney: THREE.ShaderMaterial;
  brickTrim: THREE.ShaderMaterial;
  plasterCream: THREE.ShaderMaterial;
  plasterButter: THREE.ShaderMaterial;
  plasterIvory: THREE.ShaderMaterial;
  plasterWhitewash: THREE.ShaderMaterial;
  plasterOchre: THREE.ShaderMaterial;
  plasterLinen: THREE.ShaderMaterial;
  timberDark: THREE.ShaderMaterial;
  timberOak: THREE.ShaderMaterial;
  timberPorch: THREE.ShaderMaterial;
  timberFence: THREE.ShaderMaterial;
  shutterGreen: THREE.ShaderMaterial;
  shutterBlueGrey: THREE.ShaderMaterial;
  roofTerracotta: THREE.ShaderMaterial;
  roofTerracottaAlt: THREE.ShaderMaterial;
  roofBurgundy: THREE.ShaderMaterial;
  roofSlateDark: THREE.ShaderMaterial;
  roofSlateGrey: THREE.ShaderMaterial;
  frameWhite: THREE.ShaderMaterial;
  frameCream: THREE.ShaderMaterial;
  frameTimber: THREE.ShaderMaterial;
  glassHouse: THREE.ShaderMaterial;
  glassBakery: THREE.ShaderMaterial;
  ironDark: THREE.ShaderMaterial;
  garageMetal: THREE.ShaderMaterial;
  lampWarm: THREE.ShaderMaterial;
  planterGreen: THREE.ShaderMaterial;
  flowerRed: THREE.ShaderMaterial;
}

function makePalette(uniforms: ModelContext['uniforms']): MaterialPalette {
  return {
    plinthStone: createNearMaterial(4, 0x7a756d, uniforms),
    darkStone: createNearMaterial(4, 0x5c5852, uniforms),
    stepGranite: createNearMaterial(4, 0x8f8a80, uniforms),
    brickHistoric: createNearMaterial(1, 0x8d4736, uniforms),
    brickChimney: createNearMaterial(1, 0x7b3c2f, uniforms),
    brickTrim: createNearMaterial(1, 0x73382c, uniforms),
    plasterCream: createNearMaterial(0, 0xede1cc, uniforms),
    plasterButter: createNearMaterial(0, 0xf0dfba, uniforms),
    plasterIvory: createNearMaterial(0, 0xebe4d6, uniforms),
    plasterWhitewash: createNearMaterial(0, 0xedeae2, uniforms),
    plasterOchre: createNearMaterial(0, 0xdfba73, uniforms),
    plasterLinen: createNearMaterial(0, 0xe7ddd0, uniforms),
    timberDark: createNearMaterial(3, 0x4b3526, uniforms),
    timberOak: createNearMaterial(3, 0x5e412c, uniforms),
    timberPorch: createNearMaterial(3, 0x7a5436, uniforms),
    timberFence: createNearMaterial(3, 0x8b6745, uniforms),
    shutterGreen: createNearMaterial(3, 0x35583c, uniforms),
    shutterBlueGrey: createNearMaterial(3, 0x445866, uniforms),
    roofTerracotta: createNearMaterial(1, 0x9b452d, uniforms),
    roofTerracottaAlt: createNearMaterial(1, 0xa85032, uniforms),
    roofBurgundy: createNearMaterial(6, 0x6b282c, uniforms),
    roofSlateDark: createNearMaterial(4, 0x363b42, uniforms),
    roofSlateGrey: createNearMaterial(4, 0x494f58, uniforms),
    frameWhite: createNearMaterial(0, 0xf0ede6, uniforms),
    frameCream: createNearMaterial(0, 0xe6dcc8, uniforms),
    frameTimber: createNearMaterial(3, 0x4a3424, uniforms),
    glassHouse: createNearMaterial(5, 0x223442, uniforms, { emitNight: 0.72 }),
    glassBakery: createNearMaterial(5, 0x322820, uniforms, { emitNight: 1.0 }),
    ironDark: createNearMaterial(6, 0x2b2e33, uniforms),
    garageMetal: createNearMaterial(6, 0x9ca1a6, uniforms),
    lampWarm: createNearMaterial(7, 0xffd27a, uniforms),
    planterGreen: createNearMaterial(3, 0x466335, uniforms),
    flowerRed: createNearMaterial(0, 0xb8413a, uniforms),
  };
}

/** Framed Polish window flanked by hinged wooden shutters. */
function addShutteredWindow(
  parent: THREE.Object3D,
  w: number,
  h: number,
  depth: number,
  matGlass: THREE.Material,
  matFrame: THREE.Material,
  matShutter: THREE.Material,
  x: number,
  y: number,
  z: number,
  rotY = 0
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  addFramedWindow(g, w, h, depth, matGlass, matFrame, 0, 0, 0, 0);
  const sw = Math.min(0.42, w * 0.44);
  addBox(g, sw, h + 0.04, 0.07, matShutter, -(w * 0.5 + sw * 0.5 + 0.11), 0, 0.04);
  addBox(g, sw, h + 0.04, 0.07, matShutter, w * 0.5 + sw * 0.5 + 0.11, 0, 0.04);
  parent.add(g);
  return g;
}

/** Small warm lantern beside an entrance door. */
function addPorchLantern(
  parent: THREE.Object3D,
  matIron: THREE.Material,
  matLamp: THREE.Material,
  x: number,
  y: number,
  z: number
): void {
  addBox(parent, 0.08, 0.08, 0.22, matIron, x, y + 0.14, z);
  addBox(parent, 0.16, 0.22, 0.16, matLamp, x, y, z + 0.06);
  addBox(parent, 0.22, 0.06, 0.22, matIron, x, y + 0.12, z + 0.06);
  addBox(parent, 0.18, 0.04, 0.18, matIron, x, y - 0.12, z + 0.06);
}

/** Grounded masonry/plaster plinth extending down to minY - 3.5 in local coords. */
function addGroundedPlinth(
  parent: THREE.Object3D,
  w: number,
  d: number,
  plinthTop: number,
  baseY: number,
  minY: number,
  mat: THREE.Material,
  x = 0,
  z = 0
): void {
  const bottom = minY - 3.5 - baseY;
  const h = Math.max(0.5, plinthTop - bottom);
  addBox(parent, w, h, d, mat, x, bottom + h * 0.5, z);
}

/** Simple wrought-iron balcony with deck, posts, and top handrail protruding along +Z. */
function addBalcony(
  parent: THREE.Object3D,
  w: number,
  d: number,
  matDeck: THREE.Material,
  matRail: THREE.Material,
  x: number,
  deckY: number,
  z: number,
  rotY = 0
): void {
  const g = new THREE.Group();
  g.position.set(x, deckY, z);
  g.rotation.y = rotY;
  addBox(g, w, 0.18, d, matDeck, 0, -0.09, d * 0.5);
  // Brackets beneath slab
  const brCount = Math.max(2, Math.round(w / 1.8));
  for (let i = 0; i < brCount; i++) {
    const bx = brCount > 1 ? -w * 0.42 + (i / (brCount - 1)) * w * 0.84 : 0;
    addBox(g, 0.12, 0.34, d * 0.65, matDeck, bx, -0.32, d * 0.3);
  }
  const railH = 0.96;
  // Front & side top rails
  addBox(g, w, 0.06, 0.06, matRail, 0, railH, d - 0.06);
  addBox(g, 0.06, 0.06, d, matRail, -w * 0.5 + 0.04, railH, d * 0.5);
  addBox(g, 0.06, 0.06, d, matRail, w * 0.5 - 0.04, railH, d * 0.5);
  // Bottom bar
  addBox(g, w, 0.04, 0.04, matRail, 0, 0.16, d - 0.06);
  // Balusters
  const balusters = Math.max(4, Math.floor(w / 0.28));
  for (let i = 0; i <= balusters; i++) {
    const bx = -w * 0.5 + 0.06 + (i / balusters) * (w - 0.12);
    addBox(g, 0.035, railH, 0.035, matRail, bx, railH * 0.5, d - 0.06);
  }
  for (let i = 0; i <= 3; i++) {
    const bz = (i / 3) * (d - 0.06);
    addBox(g, 0.035, railH, 0.035, matRail, -w * 0.5 + 0.04, railH * 0.5, bz);
    addBox(g, 0.035, railH, 0.035, matRail, w * 0.5 - 0.04, railH * 0.5, bz);
  }
  parent.add(g);
}

/** Wooden flower box mounted under a window. */
function addFlowerBox(
  parent: THREE.Object3D,
  w: number,
  matBox: THREE.Material,
  matLeaf: THREE.Material,
  matFlower: THREE.Material,
  x: number,
  y: number,
  z: number,
  rotY = 0
): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  addBox(g, w, 0.2, 0.22, matBox, 0, 0, 0.11);
  const tufts = Math.max(3, Math.floor(w / 0.34));
  for (let i = 0; i < tufts; i++) {
    const tx = -w * 0.4 + (i / Math.max(1, tufts - 1)) * w * 0.8;
    addBox(g, 0.22, 0.14, 0.18, matLeaf, tx, 0.16, 0.11);
    if (i % 2 === 0) addBox(g, 0.11, 0.09, 0.11, matFlower, tx, 0.24, 0.13);
  }
  parent.add(g);
}

/** Grounded collision rectangle derived from rotated building footprint. */
function registerRotatedCollision(
  ctx: ModelContext,
  cx: number,
  cz: number,
  w: number,
  d: number,
  rotY: number
): void {
  const ca = Math.abs(Math.cos(rotY));
  const sa = Math.abs(Math.sin(rotY));
  const hw = w * 0.5;
  const hd = d * 0.5;
  ctx.collision.addRect(cx, cz, hw * ca + hd * sa, hw * sa + hd * ca);
}

/** 1. Piekarnia „W Starym Młynie” — Markowa 1041 (-2550.4, 121.3) */
function buildWStarymMlynie(
  root: THREE.Group,
  ctx: ModelContext,
  p: MaterialPalette
): ModelExclusion {
  const cx = -2550.4;
  const cz = 121.3;
  const rotY = 96.5 * DEG; // +Z faces the road 11.4m away
  const fp = sampleFootprint(ctx.terrain, cx, cz, 9.5, 9.5, 4);
  const baseY = Math.max(fp.centerY, fp.maxY - 0.15);

  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.rotation.y = rotY;
  root.add(g);

  const W = 10.6;
  const D = 14.0;
  const lowerH = 3.55;
  const upperH = 2.75;
  const eaveY = lowerH + upperH;
  const roofRise = 4.25;

  // Grounded stone plinth & forecourt pad
  addGroundedPlinth(g, W + 0.48, D + 0.48, 0.72, baseY, fp.minY, p.plinthStone);
  addGroundedPlinth(g, W + 2.8, 3.8, 0.08, baseY, fp.minY, p.stepGranite, 0, D * 0.5 + 1.9);

  // Lower historic red-brick floor
  addBox(g, W, lowerH, D, p.brickHistoric, 0, lowerH * 0.5, 0);
  // Brick corner pilasters
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(g, 0.54, lowerH + 0.06, 0.54, p.brickTrim, sx * (W * 0.5 - 0.12), lowerH * 0.5, sz * (D * 0.5 - 0.12));
    }
  }
  // Stone belt course dividing brick lower floor and cream/half-timbered upper floor
  addBox(g, W + 0.28, 0.24, D + 0.28, p.stepGranite, 0, lowerH + 0.04, 0);

  // Upper cream plaster & half-timbered mill floor
  addBox(g, W - 0.08, upperH, D - 0.08, p.plasterCream, 0, lowerH + upperH * 0.5, 0);
  // Vertical & horizontal dark oak framing around upper story
  for (const sz of [-1, 1]) {
    const fz = sz * (D * 0.5 - 0.02);
    addBox(g, W + 0.06, 0.18, 0.16, p.timberDark, 0, eaveY - 0.09, fz);
    addBox(g, W + 0.06, 0.16, 0.16, p.timberDark, 0, lowerH + 1.35, fz);
    for (let i = -2; i <= 2; i++) {
      addBox(g, 0.18, upperH, 0.16, p.timberDark, i * (W * 0.24), lowerH + upperH * 0.5, fz);
    }
    // Diagonal corner braces on facade
    for (const sx of [-1, 1]) {
      addBox(g, 0.14, 2.2, 0.14, p.timberDark, sx * (W * 0.36), lowerH + 1.35, fz, 0, 0, sx * 0.52);
    }
  }
  for (const sx of [-1, 1]) {
    const fx = sx * (W * 0.5 - 0.02);
    addBox(g, 0.16, 0.18, D + 0.06, p.timberDark, fx, eaveY - 0.09, 0);
    for (let i = -2; i <= 2; i++) {
      addBox(g, 0.16, upperH, 0.18, p.timberDark, fx, lowerH + upperH * 0.5, i * (D * 0.23));
    }
  }

  // Timber-framed gable walls & steep clay-tile gable roof
  addGableWallZ(g, W - 0.08, roofRise, 0.45, p.timberOak, 0, eaveY, D * 0.5 - 0.22);
  addGableWallZ(g, W - 0.08, roofRise, 0.45, p.timberOak, 0, eaveY, -D * 0.5 + 0.22);
  // Decorative gable cross-beams
  for (const sz of [-1, 1]) {
    addBox(g, W * 0.62, 0.16, 0.12, p.timberDark, 0, eaveY + 1.4, sz * (D * 0.5 + 0.01));
    addBox(g, 0.16, roofRise - 0.3, 0.12, p.timberDark, 0, eaveY + roofRise * 0.5, sz * (D * 0.5 + 0.01));
    // Loft loading door & hoist beam on front gable
    if (sz === 1) {
      addBox(g, 1.35, 1.85, 0.16, p.timberDark, 0, eaveY + 1.0, D * 0.5 + 0.04);
      addBox(g, 1.15, 1.65, 0.18, p.timberPorch, 0, eaveY + 1.0, D * 0.5 + 0.06);
      addBox(g, 0.18, 0.18, 1.4, p.timberDark, 0, eaveY + 2.65, D * 0.5 + 0.58);
      addBox(g, 0.1, 0.65, 0.1, p.ironDark, 0, eaveY + 2.3, D * 0.5 + 1.12);
    }
  }

  addGableRoof(g, W, D, roofRise, 0.55, 0.58, p.roofTerracotta, 0, eaveY, 0, 0.22);
  // Ridge cap bar
  addBox(g, 0.34, 0.22, D + 1.18, p.brickTrim, 0, eaveY + roofRise + 0.04, 0);

  // Loading dormers on both roof slopes
  addDormer(g, 2.2, 1.55, 2.1, p.timberOak, p.roofTerracottaAlt, p.glassHouse, p.frameTimber, 3.0, eaveY + 0.9, 2.4, Math.PI * 0.5);
  addDormer(g, 2.2, 1.55, 2.1, p.timberOak, p.roofTerracottaAlt, p.glassHouse, p.frameTimber, 3.0, eaveY + 0.9, -2.6, Math.PI * 0.5);
  addDormer(g, 2.0, 1.45, 1.9, p.timberOak, p.roofTerracottaAlt, p.glassHouse, p.frameTimber, -3.0, eaveY + 0.9, 2.2, -Math.PI * 0.5);

  // Tall clean masonry bakery chimney
  addChimney(g, 1.1, 4.9, 1.1, p.brickChimney, p.stepGranite, -3.3, eaveY + 1.1, -4.6);
  addBox(g, 0.36, 0.32, 0.36, p.brickTrim, -3.52, eaveY + 6.18, -4.6);
  addBox(g, 0.36, 0.32, 0.36, p.brickTrim, -3.08, eaveY + 6.18, -4.6);

  // Side lean-to flour/oven wing (-X side)
  const wingW = 3.1;
  const wingD = 8.4;
  addGroundedPlinth(g, wingW + 0.32, wingD + 0.32, 0.55, baseY, fp.minY, p.plinthStone, -W * 0.5 - wingW * 0.5 + 0.1, -0.8);
  addBox(g, wingW, 2.85, wingD, p.brickHistoric, -W * 0.5 - wingW * 0.5, 1.425, -0.8);
  addShedRoofZ(g, -W * 0.5 - wingW - 0.35, -W * 0.5 + 0.15, 2.75, 3.95, wingD + 0.7, p.roofTerracottaAlt, -0.8, 0.18);
  addBox(g, 1.25, 2.15, 0.16, p.timberDark, -W * 0.5 - wingW * 0.5, 1.15, -0.8 + wingD * 0.5 + 0.04);

  // Road-facing bakery storefront (+Z)
  addFramedWindow(g, 2.55, 1.95, 0.18, p.glassBakery, p.frameTimber, -2.9, 1.92, D * 0.5 + 0.05);
  addFramedWindow(g, 2.55, 1.95, 0.18, p.glassBakery, p.frameTimber, 2.9, 1.92, D * 0.5 + 0.05);
  addFlowerBox(g, 2.35, p.timberPorch, p.planterGreen, p.flowerRed, -2.9, 0.92, D * 0.5 + 0.08);
  addFlowerBox(g, 2.35, p.timberPorch, p.planterGreen, p.flowerRed, 2.9, 0.92, D * 0.5 + 0.08);

  // Upper floor shuttered windows (+Z)
  addShutteredWindow(g, 1.25, 1.45, 0.14, p.glassHouse, p.frameCream, p.shutterGreen, -3.1, lowerH + 1.48, D * 0.5 + 0.04);
  addShutteredWindow(g, 1.25, 1.45, 0.14, p.glassHouse, p.frameCream, p.shutterGreen, 0, lowerH + 1.48, D * 0.5 + 0.04);
  addShutteredWindow(g, 1.25, 1.45, 0.14, p.glassHouse, p.frameCream, p.shutterGreen, 3.1, lowerH + 1.48, D * 0.5 + 0.04);

  // Side windows (+X and -X)
  for (let i = -1; i <= 1; i++) {
    const wz = i * 4.1;
    addFramedWindow(g, 1.3, 1.45, 0.14, p.glassBakery, p.frameTimber, W * 0.5 + 0.04, 1.95, wz, Math.PI * 0.5);
    addShutteredWindow(g, 1.2, 1.38, 0.14, p.glassHouse, p.frameCream, p.shutterGreen, W * 0.5 + 0.04, lowerH + 1.48, wz, Math.PI * 0.5);
    addShutteredWindow(g, 1.2, 1.38, 0.14, p.glassHouse, p.frameCream, p.shutterGreen, -W * 0.5 - 0.04, lowerH + 1.48, wz, -Math.PI * 0.5);
  }
  // Rear windows (-Z)
  addFramedWindow(g, 1.4, 1.45, 0.14, p.glassHouse, p.frameTimber, -2.5, 1.95, -D * 0.5 - 0.04, Math.PI);
  addFramedWindow(g, 1.4, 1.45, 0.14, p.glassHouse, p.frameTimber, 2.5, 1.95, -D * 0.5 - 0.04, Math.PI);
  addShutteredWindow(g, 1.25, 1.4, 0.14, p.glassHouse, p.frameCream, p.shutterGreen, -2.5, lowerH + 1.48, -D * 0.5 - 0.04, Math.PI);
  addShutteredWindow(g, 1.25, 1.4, 0.14, p.glassHouse, p.frameCream, p.shutterGreen, 2.5, lowerH + 1.48, -D * 0.5 - 0.04, Math.PI);

  // Wooden entry porch (+Z center)
  const pW = 3.2;
  const pD = 2.05;
  const pZ = D * 0.5;
  addGroundedPlinth(g, pW + 0.3, pD + 0.25, 0.42, baseY, fp.minY, p.stepGranite, 0, pZ + pD * 0.5);
  addBox(g, pW + 0.4, 0.22, 0.72, p.stepGranite, 0, 0.14, pZ + pD + 0.28);
  // Porch posts & railing
  addBox(g, 0.18, 2.55, 0.18, p.timberDark, -pW * 0.5 + 0.16, 1.68, pZ + pD - 0.16);
  addBox(g, 0.18, 2.55, 0.18, p.timberDark, pW * 0.5 - 0.16, 1.68, pZ + pD - 0.16);
  addBox(g, pW, 0.18, 0.18, p.timberDark, 0, 2.95, pZ + pD - 0.16);
  addGableWallZ(g, pW, 1.15, 0.2, p.timberOak, 0, 3.04, pZ + pD - 0.18);
  addGableRoof(g, pW, pD + 0.2, 1.15, 0.28, 0.34, p.roofTerracottaAlt, 0, 3.04, pZ + pD * 0.5, 0.12);
  // Heavy paneled oak entry door
  addBox(g, 1.38, 2.38, 0.16, p.timberDark, 0, 1.56, pZ + 0.04);
  addBox(g, 1.16, 2.18, 0.18, p.timberPorch, 0, 1.54, pZ + 0.06);
  addBox(g, 0.55, 0.48, 0.2, p.glassBakery, 0, 2.1, pZ + 0.07);
  addPorchLantern(g, p.ironDark, p.lampWarm, -1.05, 2.25, pZ + 0.14);
  addPorchLantern(g, p.ironDark, p.lampWarm, 1.05, 2.25, pZ + 0.14);

  // Decorative carved stone millstone resting beside porch
  const millstone = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.28, 16), p.stepGranite);
  millstone.rotation.x = Math.PI * 0.5 - 0.18;
  millstone.position.set(2.45, 0.68, D * 0.5 + 0.72);
  g.add(millstone);
  const millHole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.32, 10), p.darkStone);
  millHole.rotation.x = Math.PI * 0.5 - 0.18;
  millHole.position.copy(millstone.position);
  g.add(millHole);

  // Rustic wooden signboard
  addSignBoard(
    g,
    'PIEKARNIA • W STARYM MŁYNIE',
    'MARKOWA 1041 • TRADYCYJNY WYPIEK',
    '#432a1d',
    '#f4e2bc',
    6.4,
    1.15,
    ctx.uniforms,
    0,
    lowerH + 0.35,
    D * 0.5 + 0.24,
    0,
    true
  );

  // Parked cream delivery van in front of the bakery (seated at exact local ground height)
  const vxLocal = -5.6;
  const vzLocal = D * 0.5 + 3.4;
  const vxW = cx + vxLocal * Math.cos(rotY) + vzLocal * Math.sin(rotY);
  const vzW = cz - vxLocal * Math.sin(rotY) + vzLocal * Math.cos(rotY);
  addParkedVehicle(
    root,
    0xf2e7ce,
    ctx.uniforms,
    vxW,
    ctx.terrain.getHeightAt(vxW, vzW),
    vzW,
    rotY + Math.PI * 0.5,
    'van'
  );

  registerRotatedCollision(ctx, cx, cz, W + wingW, D + 1.0, rotY);
  return { cx, cz, radius: 15 };
}

/** 2. Piekarnia „Jaworzanka” — Markowa 382 (187.4, 549.9) */
function buildJaworzanka(
  root: THREE.Group,
  ctx: ModelContext,
  p: MaterialPalette
): ModelExclusion {
  const cx = 187.4;
  const cz = 549.9;
  const rotY = -105.1 * DEG; // +Z faces road 12.8m away
  const fp = sampleFootprint(ctx.terrain, cx, cz, 9.0, 9.0, 4);
  const baseY = Math.max(fp.centerY, fp.maxY - 0.15);

  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.rotation.y = rotY;
  root.add(g);

  const W = 10.8;
  const D = 8.4;
  const wallH = 3.85;
  const roofRise = 3.25;

  // Stone plinth & front granite terrace
  addGroundedPlinth(g, W + 0.42, D + 0.42, 0.58, baseY, fp.minY, p.plinthStone);
  addGroundedPlinth(g, W + 2.4, 3.4, 0.18, baseY, fp.minY, p.stepGranite, 0, D * 0.5 + 1.65);

  // Main butter-cream village bakery body
  addBox(g, W, wallH, D, p.plasterButter, 0, wallH * 0.5, 0);
  // Subtle eave fascia & corner quoins
  addBox(g, W + 0.14, 0.18, D + 0.14, p.frameCream, 0, wallH - 0.08, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(g, 0.34, wallH, 0.34, p.frameCream, sx * (W * 0.5 - 0.08), wallH * 0.5, sz * (D * 0.5 - 0.08));
    }
  }

  // Burgundy pitched roof (ridge along X, achieved by rotating Z-aligned gable 90°)
  const mainRoofG = new THREE.Group();
  mainRoofG.rotation.y = Math.PI * 0.5;
  addGableWallZ(mainRoofG, D, roofRise, W, p.plasterButter, 0, wallH, 0);
  addGableRoof(mainRoofG, D, W, roofRise, 0.55, 0.55, p.roofBurgundy, 0, wallH, 0, 0.18);
  addBox(mainRoofG, 0.28, 0.18, W + 1.12, p.ironDark, 0, wallH + roofRise + 0.04, 0);
  g.add(mainRoofG);

  // Front roof dormer overlooking the terrace
  addDormer(g, 2.3, 1.45, 2.2, p.plasterButter, p.roofBurgundy, p.glassHouse, p.frameWhite, 0, wallH + 0.65, 2.2, 0);

  // Rear bakehouse wing
  const rwW = 6.2;
  const rwD = 4.2;
  const rwZ = -D * 0.5 - rwD * 0.5 + 0.1;
  addGroundedPlinth(g, rwW + 0.3, rwD + 0.3, 0.52, baseY, fp.minY, p.plinthStone, 1.2, rwZ);
  addBox(g, rwW, 3.25, rwD, p.plasterButter, 1.2, 1.625, rwZ);
  addGableWallZ(g, rwW, 2.1, rwD, p.plasterButter, 1.2, 3.25, rwZ);
  addGableRoof(g, rwW, rwD + 0.3, 2.1, 0.42, 0.45, p.roofBurgundy, 1.2, 3.25, rwZ, 0.16);

  // Brick chimney
  addChimney(g, 0.78, 3.4, 0.78, p.brickChimney, p.stepGranite, -3.2, wallH + 0.9, -1.8);

  // Front wooden awning over warm glowing bakery display windows
  const awnW = W - 0.6;
  const awnD = 2.05;
  const awnY = 2.85;
  const awnSlope = new THREE.Mesh(
    new THREE.BoxGeometry(awnW, 0.14, awnD),
    p.timberPorch
  );
  awnSlope.position.set(0, awnY, D * 0.5 + awnD * 0.44);
  awnSlope.rotation.x = 0.28;
  g.add(awnSlope);
  // Roof shingles cap on awning
  const awnCap = new THREE.Mesh(
    new THREE.BoxGeometry(awnW + 0.12, 0.08, awnD + 0.14),
    p.roofBurgundy
  );
  awnCap.position.set(0, awnY + 0.09, D * 0.5 + awnD * 0.44);
  awnCap.rotation.x = 0.28;
  g.add(awnCap);
  // Support posts at terrace front edge
  for (const bx of [-awnW * 0.46, -1.45, 1.45, awnW * 0.46]) {
    addBox(g, 0.14, 2.48, 0.14, p.timberDark, bx, 1.38, D * 0.5 + awnD * 0.82);
    // Diagonal wooden knee brace
    addBox(g, 0.09, 0.72, 0.09, p.timberDark, bx, 2.38, D * 0.5 + awnD * 0.66, 0.65, 0, 0);
  }

  // Glowing bakery display windows + entry door
  addFramedWindow(g, 2.85, 1.9, 0.16, p.glassBakery, p.frameWhite, -3.05, 1.65, D * 0.5 + 0.04);
  addFramedWindow(g, 2.85, 1.9, 0.16, p.glassBakery, p.frameWhite, 3.05, 1.65, D * 0.5 + 0.04);
  addFlowerBox(g, 2.55, p.timberPorch, p.planterGreen, p.flowerRed, -3.05, 0.66, D * 0.5 + 0.08);
  addFlowerBox(g, 2.55, p.timberPorch, p.planterGreen, p.flowerRed, 3.05, 0.66, D * 0.5 + 0.08);

  // Entry door & stone step
  addBox(g, 1.35, 2.25, 0.16, p.timberDark, 0, 1.3, D * 0.5 + 0.04);
  addBox(g, 1.15, 2.05, 0.18, p.timberPorch, 0, 1.3, D * 0.5 + 0.06);
  addBox(g, 0.6, 0.85, 0.2, p.glassBakery, 0, 1.68, D * 0.5 + 0.07);
  addPorchLantern(g, p.ironDark, p.lampWarm, -0.95, 2.05, D * 0.5 + 0.14);
  addPorchLantern(g, p.ironDark, p.lampWarm, 0.95, 2.05, D * 0.5 + 0.14);

  // Signboard above the awning
  addSignBoard(
    g,
    'PIEKARNIA JAWORZANKA',
    'MARKOWA 382 • CHLEB I WYPIEKI',
    '#602226',
    '#f6ebd2',
    5.8,
    1.02,
    ctx.uniforms,
    0,
    wallH - 0.18,
    D * 0.5 + 0.22,
    0,
    true
  );

  // Side & rear windows
  addShutteredWindow(g, 1.25, 1.3, 0.14, p.glassHouse, p.frameWhite, p.shutterGreen, -W * 0.5 - 0.04, 1.85, 0, -Math.PI * 0.5);
  addShutteredWindow(g, 1.25, 1.3, 0.14, p.glassHouse, p.frameWhite, p.shutterGreen, W * 0.5 + 0.04, 1.85, 0, Math.PI * 0.5);
  addFramedWindow(g, 1.2, 1.2, 0.14, p.glassHouse, p.frameWhite, -3.2, 1.85, -D * 0.5 - 0.04, Math.PI);

  // Small terrace wooden benches
  for (const bx of [-3.6, 3.6]) {
    const bz = D * 0.5 + 2.65;
    addBox(g, 1.6, 0.09, 0.45, p.timberPorch, bx, 0.58, bz);
    addBox(g, 1.6, 0.42, 0.08, p.timberPorch, bx, 0.88, bz + 0.2);
    addBox(g, 0.1, 0.42, 0.4, p.ironDark, bx - 0.65, 0.36, bz);
    addBox(g, 0.1, 0.42, 0.4, p.ironDark, bx + 0.65, 0.36, bz);
  }

  // Parked delivery van off to the side
  const vxLocal = 6.9;
  const vzLocal = D * 0.5 + 2.6;
  const vxW = cx + vxLocal * Math.cos(rotY) + vzLocal * Math.sin(rotY);
  const vzW = cz - vxLocal * Math.sin(rotY) + vzLocal * Math.cos(rotY);
  addParkedVehicle(
    root,
    0xf4eee0,
    ctx.uniforms,
    vxW,
    ctx.terrain.getHeightAt(vxW, vzW),
    vzW,
    rotY + Math.PI * 0.5,
    'van'
  );

  registerRotatedCollision(ctx, cx, cz, W + 0.6, D + rwD, rotY);
  return { cx, cz, radius: 14 };
}

/** 3a. bld#744 — Warm cream Polish house with front wooden gable porch (ganek) & green shutters */
function buildHouse744(root: THREE.Group, ctx: ModelContext, p: MaterialPalette): ModelExclusion {
  const cx = 90.9;
  const cz = 80.8;
  const rotY = 17.5 * DEG;
  const fp = sampleFootprint(ctx.terrain, cx, cz, 8.5, 8.5, 4);
  const baseY = Math.max(fp.centerY, fp.maxY - 0.15);

  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.rotation.y = rotY;
  root.add(g);

  const W = 10.0;
  const D = 12.8;
  const wallH = 5.4;
  const rise = 3.1;

  addGroundedPlinth(g, W + 0.36, D + 0.36, 0.65, baseY, fp.minY, p.plinthStone);
  addBox(g, W, wallH, D, p.plasterCream, 0, wallH * 0.5, 0);
  // Subtle string course between levels
  addBox(g, W + 0.14, 0.14, D + 0.14, p.frameWhite, 0, 2.95, 0);

  // Terracotta gable roof (ridge along Z)
  addGableWallZ(g, W, rise, D, p.plasterCream, 0, wallH, 0);
  addGableRoof(g, W, D, rise, 0.48, 0.5, p.roofTerracotta, 0, wallH, 0, 0.16);
  addBox(g, 0.26, 0.18, D + 1.02, p.brickTrim, 0, wallH + rise + 0.04, 0);

  // Twin dormers facing road (-X) and garden (+X)
  addDormer(g, 2.0, 1.4, 2.0, p.plasterCream, p.roofTerracottaAlt, p.glassHouse, p.frameWhite, -2.5, wallH + 0.5, 0, -Math.PI * 0.5);
  addDormer(g, 2.0, 1.4, 2.0, p.plasterCream, p.roofTerracottaAlt, p.glassHouse, p.frameWhite, 2.5, wallH + 0.5, 0, Math.PI * 0.5);

  // Brick chimney
  addChimney(g, 0.72, 2.9, 0.72, p.brickChimney, p.stepGranite, 1.8, wallH + 1.1, -2.6);

  // Traditional wooden gable porch (ganek) on road-facing -X side
  const pg = new THREE.Group();
  pg.position.set(-W * 0.5, 0, 0);
  pg.rotation.y = -Math.PI * 0.5;
  addGroundedPlinth(pg, 3.0, 2.1, 0.48, baseY, fp.minY, p.stepGranite, 0, 1.05);
  addBox(pg, 2.6, 0.2, 0.65, p.stepGranite, 0, 0.18, 2.3);
  addBox(pg, 0.16, 2.35, 0.16, p.timberPorch, -1.28, 1.65, 1.9);
  addBox(pg, 0.16, 2.35, 0.16, p.timberPorch, 1.28, 1.65, 1.9);
  // Split balustrade leaving clear central entry opening to front door
  addBox(pg, 0.68, 0.82, 0.1, p.timberPorch, -0.96, 0.9, 1.9);
  addBox(pg, 0.68, 0.82, 0.1, p.timberPorch, 0.96, 0.9, 1.9);
  addBox(pg, 0.1, 0.82, 1.82, p.timberPorch, -1.28, 0.9, 0.98);
  addBox(pg, 0.1, 0.82, 1.82, p.timberPorch, 1.28, 0.9, 0.98);
  addBox(pg, 0.74, 0.08, 0.16, p.timberDark, -0.96, 1.33, 1.9);
  addBox(pg, 0.74, 0.08, 0.16, p.timberDark, 0.96, 1.33, 1.9);
  addGableWallZ(pg, 2.95, 1.05, 0.2, p.timberPorch, 0, 2.82, 1.9);
  addGableRoof(pg, 2.95, 2.15, 1.05, 0.26, 0.28, p.roofTerracottaAlt, 0, 2.82, 1.0, 0.11);
  addBox(pg, 1.22, 2.2, 0.16, p.timberDark, 0, 1.56, 0.04);
  addPorchLantern(pg, p.ironDark, p.lampWarm, -0.88, 2.12, 0.14);
  g.add(pg);

  // Shuttered windows on all sides
  for (const wz of [-3.6, 3.6]) {
    addShutteredWindow(g, 1.25, 1.38, 0.14, p.glassHouse, p.frameWhite, p.shutterGreen, -W * 0.5 - 0.04, 1.85, wz, -Math.PI * 0.5);
    addShutteredWindow(g, 1.25, 1.32, 0.14, p.glassHouse, p.frameWhite, p.shutterGreen, -W * 0.5 - 0.04, 4.15, wz, -Math.PI * 0.5);
    addShutteredWindow(g, 1.25, 1.38, 0.14, p.glassHouse, p.frameWhite, p.shutterGreen, W * 0.5 + 0.04, 1.85, wz, Math.PI * 0.5);
    addShutteredWindow(g, 1.25, 1.32, 0.14, p.glassHouse, p.frameWhite, p.shutterGreen, W * 0.5 + 0.04, 4.15, wz, Math.PI * 0.5);
  }
  for (const wx of [-2.3, 2.3]) {
    addShutteredWindow(g, 1.22, 1.38, 0.14, p.glassHouse, p.frameWhite, p.shutterGreen, wx, 1.85, D * 0.5 + 0.04);
    addShutteredWindow(g, 1.22, 1.32, 0.14, p.glassHouse, p.frameWhite, p.shutterGreen, wx, 4.15, D * 0.5 + 0.04);
    addShutteredWindow(g, 1.22, 1.38, 0.14, p.glassHouse, p.frameWhite, p.shutterGreen, wx, 1.85, -D * 0.5 - 0.04, Math.PI);
    addShutteredWindow(g, 1.22, 1.32, 0.14, p.glassHouse, p.frameWhite, p.shutterGreen, wx, 4.15, -D * 0.5 - 0.04, Math.PI);
  }
  // Attic gable windows
  addFramedWindow(g, 1.0, 1.05, 0.14, p.glassHouse, p.frameWhite, 0, wallH + 1.25, D * 0.5 + 0.04);
  addFramedWindow(g, 1.0, 1.05, 0.14, p.glassHouse, p.frameWhite, 0, wallH + 1.25, -D * 0.5 - 0.04, Math.PI);

  registerRotatedCollision(ctx, cx, cz, W + 2.0, D, rotY);
  return { cx, cz, radius: 10.5 };
}

/** 3b. bld#745 — Brick-base rural L-shaped house with timber gable & burgundy roof */
function buildHouse745(root: THREE.Group, ctx: ModelContext, p: MaterialPalette): ModelExclusion {
  const cx = 105.4;
  const cz = 64.8;
  const rotY = 110.3 * DEG;
  const fp = sampleFootprint(ctx.terrain, cx, cz, 8.0, 8.0, 4);
  const baseY = Math.max(fp.centerY, fp.maxY - 0.15);

  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.rotation.y = rotY;
  root.add(g);

  const W = 7.8;
  const D = 11.4;
  const wallH = 3.6;
  const rise = 2.75;

  // Main brick-base wing
  addGroundedPlinth(g, W + 0.34, D + 0.34, 0.55, baseY, fp.minY, p.plinthStone);
  addBox(g, W, 2.0, D, p.brickHistoric, 0, 1.0, 0);
  addBox(g, W + 0.08, wallH - 2.0, D + 0.08, p.plasterCream, 0, 2.0 + (wallH - 2.0) * 0.5, 0);
  addBox(g, W + 0.18, 0.14, D + 0.18, p.stepGranite, 0, 2.02, 0);

  // Timber gable ends & burgundy roof
  addGableWallZ(g, W, rise, D, p.timberOak, 0, wallH, 0);
  addGableRoof(g, W, D, rise, 0.45, 0.46, p.roofBurgundy, 0, wallH, 0, 0.15);
  addBox(g, 0.24, 0.16, D + 0.96, p.ironDark, 0, wallH + rise + 0.03, 0);

  // Perpendicular L-extension matching the real footprint
  const eW = 4.0;
  const eD = 5.4;
  addGroundedPlinth(g, eW + 0.24, eD + 0.24, 0.5, baseY, fp.minY, p.plinthStone, -W * 0.5 - eW * 0.5 + 0.2, 1.4);
  addBox(g, eW, 2.0, eD, p.brickHistoric, -W * 0.5 - eW * 0.5 + 0.2, 1.0, 1.4);
  addBox(g, eW, wallH - 2.0, eD, p.plasterCream, -W * 0.5 - eW * 0.5 + 0.2, 2.8, 1.4);
  const extRoof = new THREE.Group();
  extRoof.position.set(-W * 0.5 - eW * 0.5 + 0.2, wallH, 1.4);
  extRoof.rotation.y = Math.PI * 0.5;
  addGableWallZ(extRoof, eD, 2.1, eW, p.timberOak, 0, 0, 0);
  addGableRoof(extRoof, eD, eW + 0.4, 2.1, 0.38, 0.4, p.roofBurgundy, 0, 0, 0, 0.14);
  g.add(extRoof);

  // Chimney
  addChimney(g, 0.68, 2.5, 0.68, p.brickChimney, p.stepGranite, 1.2, wallH + 0.95, -2.0);

  // Rustic wooden entry stoop facing road (-Z / +X side)
  addGroundedPlinth(g, 2.1, 1.5, 0.42, baseY, fp.minY, p.stepGranite, 0, -D * 0.5 - 0.7);
  addBox(g, 1.2, 2.15, 0.15, p.timberDark, 0, 1.42, -D * 0.5 - 0.04);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 1.5), p.roofBurgundy);
  hood.position.set(0, 2.65, -D * 0.5 - 0.62);
  hood.rotation.x = -0.26;
  g.add(hood);
  addPorchLantern(g, p.ironDark, p.lampWarm, 0.85, 2.0, -D * 0.5 - 0.15);

  // Windows with traditional blue-grey shutters
  for (const wz of [-3.2, 0, 3.2]) {
    addShutteredWindow(g, 1.15, 1.25, 0.14, p.glassHouse, p.frameWhite, p.shutterBlueGrey, W * 0.5 + 0.04, 2.0, wz, Math.PI * 0.5);
  }
  addShutteredWindow(g, 1.15, 1.25, 0.14, p.glassHouse, p.frameWhite, p.shutterBlueGrey, -2.0, 2.0, D * 0.5 + 0.04);
  addShutteredWindow(g, 1.15, 1.25, 0.14, p.glassHouse, p.frameWhite, p.shutterBlueGrey, 2.0, 2.0, D * 0.5 + 0.04);
  addFramedWindow(g, 0.95, 1.0, 0.14, p.glassHouse, p.frameWhite, 0, wallH + 1.15, D * 0.5 + 0.04);
  addFramedWindow(g, 0.95, 1.0, 0.14, p.glassHouse, p.frameWhite, 0, wallH + 1.15, -D * 0.5 - 0.04, Math.PI);

  registerRotatedCollision(ctx, cx, cz, W + eW, D, rotY);
  return { cx, cz, radius: 10.0 };
}

/** 3c. bld#750 — Warm ivory two-story kostka/dworek villa with hipped dark-slate roof & balcony */
function buildHouse750(root: THREE.Group, ctx: ModelContext, p: MaterialPalette): ModelExclusion {
  const cx = 137.3;
  const cz = 67.9;
  const rotY = 100.9 * DEG; // +Z faces road only 6.4m away!
  const fp = sampleFootprint(ctx.terrain, cx, cz, 8.0, 8.0, 4);
  const baseY = Math.max(fp.centerY, fp.maxY - 0.15);

  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.rotation.y = rotY;
  root.add(g);

  const W = 8.0;
  const D = 12.6;
  const wallH = 5.1;
  const rise = 2.6;

  addGroundedPlinth(g, W + 0.36, D + 0.36, 0.72, baseY, fp.minY, p.darkStone);
  addBox(g, W, wallH, D, p.plasterIvory, 0, wallH * 0.5, 0);
  // Crisp cornice & mid-level belt band
  addBox(g, W + 0.18, 0.16, D + 0.18, p.frameWhite, 0, 2.75, 0);
  addBox(g, W + 0.24, 0.2, D + 0.24, p.frameWhite, 0, wallH - 0.08, 0);

  // Hipped dark-slate roof (kopertowy)
  addHippedRoof(g, W, D, rise, 0.52, p.roofSlateDark, 0, wallH, 0);
  addChimney(g, 0.7, 2.4, 0.7, p.brickChimney, p.stepGranite, -1.6, wallH + 1.0, -2.1);

  // Road-facing (+Z) cantilevered balcony with wrought-iron railing
  addBalcony(g, 4.6, 1.35, p.stepGranite, p.ironDark, 0, 2.86, D * 0.5);
  addFramedWindow(g, 1.65, 2.05, 0.14, p.glassHouse, p.frameWhite, 0, 3.88, D * 0.5 + 0.04);
  // Main front door under balcony
  addGroundedPlinth(g, 2.4, 1.6, 0.38, baseY, fp.minY, p.stepGranite, 0, D * 0.5 + 0.7);
  addBox(g, 1.28, 2.22, 0.16, p.timberDark, 0, 1.48, D * 0.5 + 0.04);
  addPorchLantern(g, p.ironDark, p.lampWarm, 0.92, 2.08, D * 0.5 + 0.14);

  // Projecting bay window on garden side (-X)
  addGroundedPlinth(g, 1.25, 3.6, 0.65, baseY, fp.minY, p.darkStone, -W * 0.5 - 0.52, 0);
  addBox(g, 1.1, 4.4, 3.4, p.plasterIvory, -W * 0.5 - 0.5, 2.6, 0);
  addBox(g, 1.28, 0.18, 3.65, p.roofSlateDark, -W * 0.5 - 0.55, 4.86, 0);
  addFramedWindow(g, 1.85, 1.35, 0.14, p.glassHouse, p.frameWhite, -W * 0.5 - 1.06, 1.85, 0, -Math.PI * 0.5);
  addFramedWindow(g, 1.85, 1.3, 0.14, p.glassHouse, p.frameWhite, -W * 0.5 - 1.06, 3.92, 0, -Math.PI * 0.5);

  // Upper & lower windows
  for (const wx of [-2.4, 2.4]) {
    addFramedWindow(g, 1.35, 1.35, 0.14, p.glassHouse, p.frameWhite, wx, 1.85, D * 0.5 + 0.04);
    addFramedWindow(g, 1.35, 1.35, 0.14, p.glassHouse, p.frameWhite, wx, 1.85, -D * 0.5 - 0.04, Math.PI);
    addFramedWindow(g, 1.35, 1.28, 0.14, p.glassHouse, p.frameWhite, wx, 3.95, -D * 0.5 - 0.04, Math.PI);
  }
  for (const wz of [-3.6, 0, 3.6]) {
    addFramedWindow(g, 1.3, 1.35, 0.14, p.glassHouse, p.frameWhite, W * 0.5 + 0.04, 1.85, wz, Math.PI * 0.5);
    addFramedWindow(g, 1.3, 1.28, 0.14, p.glassHouse, p.frameWhite, W * 0.5 + 0.04, 3.95, wz, Math.PI * 0.5);
  }

  registerRotatedCollision(ctx, cx, cz, W + 1.0, D + 0.6, rotY);
  return { cx, cz, radius: 10.0 };
}

/** 3d. bld#758 — Timber-and-whitewash Podkarpackie cottage (przysłupowe spirit) with picket fence */
function buildHouse758(root: THREE.Group, ctx: ModelContext, p: MaterialPalette): ModelExclusion {
  const cx = 68.2;
  const cz = 96.8;
  const rotY = 117.9 * DEG; // +Z points toward the road approaching the church
  const fp = sampleFootprint(ctx.terrain, cx, cz, 9.0, 9.0, 4);
  const baseY = Math.max(fp.centerY, fp.maxY - 0.15);

  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.rotation.y = rotY;
  root.add(g);

  const W = 6.4;
  const D = 13.0;
  const wallH = 3.1;
  const rise = 2.85;

  addGroundedPlinth(g, W + 0.36, D + 0.36, 0.56, baseY, fp.minY, p.plinthStone);
  addBox(g, W, wallH, D, p.plasterWhitewash, 0, wallH * 0.5, 0);

  // Iconic Podkarpackie przysłup vertical timber framing posts along walls
  for (const sx of [-1, 1]) {
    addBox(g, 0.22, wallH + 0.06, 0.22, p.timberDark, sx * (W * 0.5 - 0.04), wallH * 0.5, -D * 0.5 + 0.08);
    addBox(g, 0.22, wallH + 0.06, 0.22, p.timberDark, sx * (W * 0.5 - 0.04), wallH * 0.5, D * 0.5 - 0.08);
    for (const wz of [-3.4, 0, 3.4]) {
      addBox(g, 0.2, wallH + 0.04, 0.2, p.timberDark, sx * (W * 0.5 + 0.02), wallH * 0.5, wz);
    }
    // Horizontal eave plate beam
    addBox(g, 0.24, 0.22, D + 0.2, p.timberDark, sx * (W * 0.5), wallH - 0.08, 0);
  }

  // Timber-boarded gables & terracotta gable roof with carved bargeboards
  addGableWallZ(g, W, rise, D, p.timberOak, 0, wallH, 0);
  addGableRoof(g, W, D, rise, 0.52, 0.55, p.roofTerracotta, 0, wallH, 0, 0.14);
  addBox(g, 0.22, 0.16, D + 1.12, p.brickTrim, 0, wallH + rise + 0.03, 0);

  // Small central brick chimney
  addChimney(g, 0.65, 2.3, 0.65, p.brickChimney, p.stepGranite, 0, wallH + 1.35, -0.4);

  // Tiny charming road-facing wooden porch (+Z)
  addGroundedPlinth(g, 2.4, 1.5, 0.36, baseY, fp.minY, p.stepGranite, 0, D * 0.5 + 0.7);
  addBox(g, 0.14, 2.15, 0.14, p.timberDark, -1.05, 1.4, D * 0.5 + 1.28);
  addBox(g, 0.14, 2.15, 0.14, p.timberDark, 1.05, 1.4, D * 0.5 + 1.28);
  addGableWallZ(g, 2.3, 0.85, 0.16, p.timberOak, 0, 2.48, D * 0.5 + 1.28);
  addGableRoof(g, 2.3, 1.55, 0.85, 0.24, 0.24, p.roofTerracottaAlt, 0, 2.48, D * 0.5 + 0.68, 0.1);
  addBox(g, 1.1, 2.05, 0.15, p.timberDark, 0, 1.38, D * 0.5 + 0.04);

  // Traditional small windows with forest-green shutters
  for (const wz of [-4.7, -1.6, 1.8, 4.7]) {
    addShutteredWindow(g, 0.96, 1.08, 0.14, p.glassHouse, p.frameWhite, p.shutterGreen, W * 0.5 + 0.04, 1.72, wz, Math.PI * 0.5);
    addShutteredWindow(g, 0.96, 1.08, 0.14, p.glassHouse, p.frameWhite, p.shutterGreen, -W * 0.5 - 0.04, 1.72, wz, -Math.PI * 0.5);
  }
  addFramedWindow(g, 0.82, 0.88, 0.14, p.glassHouse, p.frameWhite, 0, wallH + 1.15, D * 0.5 + 0.04);
  addFramedWindow(g, 0.82, 0.88, 0.14, p.glassHouse, p.frameWhite, 0, wallH + 1.15, -D * 0.5 - 0.04, Math.PI);

  // Terrain-conforming low wooden picket fence along the road-facing yard edge
  const toWorld = (lx: number, lz: number): [number, number] => [
    lx * Math.cos(rotY) + lz * Math.sin(rotY),
    -lx * Math.sin(rotY) + lz * Math.cos(rotY),
  ];
  const f0 = toWorld(-5.4, D * 0.5 + 3.0);
  const f1 = toWorld(-1.2, D * 0.5 + 3.0);
  const f2 = toWorld(1.2, D * 0.5 + 3.0);
  const f3 = toWorld(5.4, D * 0.5 + 3.0);
  const f4 = toWorld(5.4, D * 0.5 - 4.0);
  addFenceSegment(root, ctx.terrain, cx, cz, f0[0], f0[1], f1[0], f1[1], 0, 1.02, p.timberDark, p.timberFence, 2.2, [0.28, 0.72], true);
  addFenceSegment(root, ctx.terrain, cx, cz, f2[0], f2[1], f3[0], f3[1], 0, 1.02, p.timberDark, p.timberFence, 2.2, [0.28, 0.72], true);
  addFenceSegment(root, ctx.terrain, cx, cz, f3[0], f3[1], f4[0], f4[1], 0, 1.02, p.timberDark, p.timberFence, 2.4, [0.28, 0.72], true);

  registerRotatedCollision(ctx, cx, cz, W + 0.6, D + 1.2, rotY);
  return { cx, cz, radius: 10.0 };
}

/** 3e. bld#734 — Sunlit yellow-ochre two-story family home with twin dormers & terracotta roof */
function buildHouse734(root: THREE.Group, ctx: ModelContext, p: MaterialPalette): ModelExclusion {
  const cx = 167.6;
  const cz = 47.5;
  const rotY = 8.3 * DEG; // -X faces the road
  const fp = sampleFootprint(ctx.terrain, cx, cz, 7.8, 7.8, 4);
  const baseY = Math.max(fp.centerY, fp.maxY - 0.15);

  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.rotation.y = rotY;
  root.add(g);

  const W = 9.5;
  const D = 10.4;
  const wallH = 6.0;
  const rise = 3.6;

  addGroundedPlinth(g, W + 0.36, D + 0.36, 0.72, baseY, fp.minY, p.plinthStone);
  addBox(g, W, wallH, D, p.plasterOchre, 0, wallH * 0.5, 0);
  addBox(g, W + 0.16, 0.16, D + 0.16, p.frameCream, 0, 3.1, 0);
  addBox(g, W + 0.22, 0.18, D + 0.22, p.frameCream, 0, wallH - 0.08, 0);

  // Terracotta gable roof (ridge along Z)
  addGableWallZ(g, W, rise, D, p.plasterOchre, 0, wallH, 0);
  addGableRoof(g, W, D, rise, 0.48, 0.48, p.roofTerracottaAlt, 0, wallH, 0, 0.16);
  addBox(g, 0.26, 0.18, D + 1.0, p.brickTrim, 0, wallH + rise + 0.04, 0);

  // Twin symmetric dormers on both slopes
  addDormer(g, 1.9, 1.38, 2.0, p.plasterOchre, p.roofTerracotta, p.glassHouse, p.frameWhite, -2.5, wallH + 0.55, -2.1, -Math.PI * 0.5);
  addDormer(g, 1.9, 1.38, 2.0, p.plasterOchre, p.roofTerracotta, p.glassHouse, p.frameWhite, -2.5, wallH + 0.55, 2.1, -Math.PI * 0.5);
  addDormer(g, 1.9, 1.38, 2.0, p.plasterOchre, p.roofTerracotta, p.glassHouse, p.frameWhite, 2.5, wallH + 0.55, 0, Math.PI * 0.5);

  // Brick chimney
  addChimney(g, 0.72, 3.1, 0.72, p.brickChimney, p.stepGranite, 1.9, wallH + 1.25, -2.4);

  // Covered front porch (-X road-facing side)
  addGroundedPlinth(g, 2.0, 3.4, 0.46, baseY, fp.minY, p.stepGranite, -W * 0.5 - 0.95, 0);
  addBox(g, 0.36, 2.4, 0.36, p.plasterCream, -W * 0.5 - 1.68, 1.65, -1.4);
  addBox(g, 0.36, 2.4, 0.36, p.plasterCream, -W * 0.5 - 1.68, 1.65, 1.4);
  addShedRoofZ(g, -W * 0.5 - 2.05, -W * 0.5 + 0.1, 2.75, 3.45, 3.7, p.roofTerracotta, 0, 0.16);
  addBox(g, 0.16, 2.25, 1.25, p.timberDark, -W * 0.5 - 0.04, 1.56, 0);
  addPorchLantern(g, p.ironDark, p.lampWarm, -W * 0.5 - 0.16, 2.15, 0.95);

  // Windows
  for (const wz of [-3.0, 3.0]) {
    addFramedWindow(g, 1.28, 1.4, 0.14, p.glassHouse, p.frameWhite, -W * 0.5 - 0.04, 1.9, wz, -Math.PI * 0.5);
    addFramedWindow(g, 1.28, 1.32, 0.14, p.glassHouse, p.frameWhite, -W * 0.5 - 0.04, 4.45, wz, -Math.PI * 0.5);
    addFramedWindow(g, 1.28, 1.4, 0.14, p.glassHouse, p.frameWhite, W * 0.5 + 0.04, 1.9, wz, Math.PI * 0.5);
    addFramedWindow(g, 1.28, 1.32, 0.14, p.glassHouse, p.frameWhite, W * 0.5 + 0.04, 4.45, wz, Math.PI * 0.5);
  }
  for (const wx of [-2.2, 2.2]) {
    addFramedWindow(g, 1.28, 1.4, 0.14, p.glassHouse, p.frameWhite, wx, 1.9, D * 0.5 + 0.04);
    addFramedWindow(g, 1.28, 1.32, 0.14, p.glassHouse, p.frameWhite, wx, 4.45, D * 0.5 + 0.04);
    addFramedWindow(g, 1.28, 1.4, 0.14, p.glassHouse, p.frameWhite, wx, 1.9, -D * 0.5 - 0.04, Math.PI);
    addFramedWindow(g, 1.28, 1.32, 0.14, p.glassHouse, p.frameWhite, wx, 4.45, -D * 0.5 - 0.04, Math.PI);
  }
  addFramedWindow(g, 1.0, 1.05, 0.14, p.glassHouse, p.frameWhite, 0, wallH + 1.4, D * 0.5 + 0.04);
  addFramedWindow(g, 1.0, 1.05, 0.14, p.glassHouse, p.frameWhite, 0, wallH + 1.4, -D * 0.5 - 0.04, Math.PI);

  registerRotatedCollision(ctx, cx, cz, W + 1.8, D, rotY);
  return { cx, cz, radius: 9.5 };
}

/** 3f. bld#2156 — Brick-accented family house with balcony railing, hipped grey-slate roof & attached garage */
function buildHouse2156(root: THREE.Group, ctx: ModelContext, p: MaterialPalette): ModelExclusion {
  const cx = 162.8;
  const cz = 120.4;
  const rotY = -64.8 * DEG; // +Z faces road 11.9m away
  const fp = sampleFootprint(ctx.terrain, cx, cz, 8.8, 8.8, 4);
  const baseY = Math.max(fp.centerY, fp.maxY - 0.15);

  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.rotation.y = rotY;
  root.add(g);

  const W = 9.0;
  const D = 8.6;
  const wallH = 6.2;
  const rise = 2.65;

  // Main house offset slightly -X so attached garage sits neatly inside footprint
  const mx = -1.1;
  addGroundedPlinth(g, W + 0.36, D + 0.36, 0.68, baseY, fp.minY, p.darkStone, mx, 0);
  // Brick ground-floor accent band + cream linen upper story
  addBox(g, W, 1.95, D, p.brickHistoric, mx, 0.975, 0);
  addBox(g, W + 0.14, 0.14, D + 0.14, p.stepGranite, mx, 1.96, 0);
  addBox(g, W, wallH - 1.95, D, p.plasterLinen, mx, 1.95 + (wallH - 1.95) * 0.5, 0);
  // Brick corner quoins on upper floor
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(g, 0.38, wallH - 1.95, 0.38, p.brickTrim, mx + sx * (W * 0.5 - 0.08), 1.95 + (wallH - 1.95) * 0.5, sz * (D * 0.5 - 0.08));
    }
  }
  addBox(g, W + 0.24, 0.2, D + 0.24, p.frameWhite, mx, wallH - 0.08, 0);

  // Hipped grey-slate roof
  addHippedRoof(g, W, D, rise, 0.52, p.roofSlateGrey, mx, wallH, 0);
  addChimney(g, 0.72, 2.75, 0.72, p.brickChimney, p.stepGranite, mx - 2.0, wallH + 1.05, -1.6);

  // Road-facing (+Z) balcony railing above covered entrance
  addBalcony(g, 4.8, 1.4, p.stepGranite, p.ironDark, mx, 3.25, D * 0.5);
  addFramedWindow(g, 1.75, 2.1, 0.14, p.glassHouse, p.frameWhite, mx, 4.3, D * 0.5 + 0.04);
  addGroundedPlinth(g, 2.8, 1.7, 0.38, baseY, fp.minY, p.stepGranite, mx, D * 0.5 + 0.75);
  addBox(g, 1.28, 2.22, 0.16, p.timberDark, mx, 1.48, D * 0.5 + 0.04);
  addPorchLantern(g, p.ironDark, p.lampWarm, mx - 0.95, 2.1, D * 0.5 + 0.14);
  addPorchLantern(g, p.ironDark, p.lampWarm, mx + 0.95, 2.1, D * 0.5 + 0.14);

  // Attached single-bay garage on +X side
  const gW = 3.9;
  const gD = 6.2;
  const gx = mx + W * 0.5 + gW * 0.5 - 0.1;
  const gz = 0.2;
  addGroundedPlinth(g, gW + 0.24, gD + 0.24, 0.45, baseY, fp.minY, p.darkStone, gx, gz);
  addGroundedPlinth(g, gW + 0.6, 2.2, 0.06, baseY, fp.minY, p.stepGranite, gx, gz + gD * 0.5 + 1.0);
  addBox(g, gW, 3.05, gD, p.plasterLinen, gx, 1.525, gz);
  addBox(g, gW + 0.08, 1.15, gD + 0.08, p.brickHistoric, gx, 0.575, gz);
  addHippedRoof(g, gW + 0.1, gD, 1.55, 0.38, p.roofSlateGrey, gx, 3.05, gz);
  // Ribbed steel overhead garage door (+Z)
  addBox(g, 2.85, 2.25, 0.14, p.garageMetal, gx, 1.18, gz + gD * 0.5 + 0.04);
  for (let r = 0; r < 4; r++) {
    addBox(g, 2.88, 0.04, 0.16, p.ironDark, gx, 0.58 + r * 0.48, gz + gD * 0.5 + 0.05);
  }

  // Main house windows
  for (const wx of [-2.8, 2.8]) {
    addFramedWindow(g, 1.25, 1.38, 0.14, p.glassHouse, p.frameWhite, mx + wx, 4.6, D * 0.5 + 0.04);
    addFramedWindow(g, 1.25, 1.38, 0.14, p.glassHouse, p.frameWhite, mx + wx, 1.75, -D * 0.5 - 0.04, Math.PI);
    addFramedWindow(g, 1.25, 1.38, 0.14, p.glassHouse, p.frameWhite, mx + wx, 4.6, -D * 0.5 - 0.04, Math.PI);
  }
  addFramedWindow(g, 1.25, 1.38, 0.14, p.glassHouse, p.frameWhite, mx - 2.8, 1.75, D * 0.5 + 0.04);
  addFramedWindow(g, 1.25, 1.38, 0.14, p.glassHouse, p.frameWhite, mx - W * 0.5 - 0.04, 1.75, -1.6, -Math.PI * 0.5);
  addFramedWindow(g, 1.25, 1.38, 0.14, p.glassHouse, p.frameWhite, mx - W * 0.5 - 0.04, 4.6, -1.6, -Math.PI * 0.5);
  addFramedWindow(g, 1.25, 1.38, 0.14, p.glassHouse, p.frameWhite, mx - W * 0.5 - 0.04, 4.6, 1.8, -Math.PI * 0.5);

  registerRotatedCollision(ctx, cx, cz, W + gW, D + 1.0, rotY);
  return { cx, cz, radius: 10.5 };
}

export function buildBakeriesAndHeritage(ctx: ModelContext): ModelBuildResult {
  const group = new THREE.Group();
  group.name = 'bakeries_and_heritage';
  const palette = makePalette(ctx.uniforms);

  const exclusions: ModelExclusion[] = [
    buildWStarymMlynie(group, ctx, palette),
    buildJaworzanka(group, ctx, palette),
    buildHouse744(group, ctx, palette),
    buildHouse745(group, ctx, palette),
    buildHouse750(group, ctx, palette),
    buildHouse758(group, ctx, palette),
    buildHouse734(group, ctx, palette),
    buildHouse2156(group, ctx, palette),
  ];

  return { group, exclusions };
}
