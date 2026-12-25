import * as THREE from 'three';
import { createNearMaterial } from '../shaders';
import {
  ModelBuildResult,
  ModelContext,
  ModelExclusion,
  addBox,
  addChimney,
  addGableRoof,
  addGableWallX,
  addParkedVehicle,
  addSignBoard,
  createCanvasTex,
  sampleFootprint,
} from './shared';

interface MatrixCollector {
  stripes: THREE.Matrix4[];
  bollards: THREE.Matrix4[];
}

function localToWorldXZ(
  originX: number,
  originZ: number,
  rotY: number,
  lx: number,
  lz: number
): [number, number] {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return [originX + lx * c + lz * s, originZ - lx * s + lz * c];
}

function localToWorldMatrix(
  originX: number,
  originZ: number,
  rotY: number,
  lx: number,
  ly: number,
  lz: number,
  extraRotY = 0,
  sx = 1,
  sy = 1,
  sz = 1
): THREE.Matrix4 {
  const [wx, wz] = localToWorldXZ(originX, originZ, rotY, lx, lz);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY + extraRotY, 0));
  return new THREE.Matrix4().compose(new THREE.Vector3(wx, ly, wz), q, new THREE.Vector3(sx, sy, sz));
}

function addParkingStripesAndBollards(
  collector: MatrixCollector,
  originX: number,
  originZ: number,
  rotY: number,
  apronTopY: number,
  startX: number,
  bayWidth: number,
  bayCount: number,
  bayCenterZ: number,
  bayLength: number,
  bollardZ?: number,
  bollardOffsetsX?: number[]
): void {
  for (let i = 0; i <= bayCount; i++) {
    const lx = startX + i * bayWidth;
    collector.stripes.push(
      localToWorldMatrix(originX, originZ, rotY, lx, apronTopY + 0.025, bayCenterZ, 0, 0.14, 0.03, bayLength)
    );
  }
  if (bollardZ !== undefined && bollardOffsetsX) {
    for (const bx of bollardOffsetsX) {
      collector.bollards.push(
        localToWorldMatrix(originX, originZ, rotY, bx, apronTopY + 0.45, bollardZ, 0, 1, 1, 1)
      );
    }
  }
}

function addGroundedBox(
  parent: THREE.Object3D,
  w: number,
  topY: number,
  bottomY: number,
  d: number,
  mat: THREE.Material,
  x: number,
  z: number
): THREE.Mesh {
  const h = Math.max(0.2, topY - bottomY);
  return addBox(parent, w, h, d, mat, x, bottomY + h * 0.5, z);
}

function addBrandBanner(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  draw: (ctx: CanvasRenderingContext2D, cw: number, ch: number) => void,
  uniforms: ModelContext['uniforms'],
  x: number,
  y: number,
  z: number,
  rotY = 0,
  emissive = true
): THREE.Mesh {
  const texW = 512;
  const texH = Math.max(128, Math.round(512 * (h / w)));
  const tex = createCanvasTex(texW, texH, draw);
  const mat = createNearMaterial(emissive ? 7 : 0, 0xffffff, uniforms, { map: tex });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotY;
  parent.add(mesh);
  return mesh;
}

function addCarAtLocal(
  parent: THREE.Object3D,
  bodyHex: number,
  uniforms: ModelContext['uniforms'],
  lx: number,
  topY: number,
  lz: number,
  rotY: number,
  kind: 'car' | 'van' = 'car'
): void {
  addParkedVehicle(parent, bodyHex, uniforms, lx, topY, lz, rotY, kind);
}

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function buildShopsAndServices(ctx: ModelContext): ModelBuildResult {
  const group = new THREE.Group();
  group.name = 'shops-and-services';
  const exclusions: ModelExclusion[] = [];
  const collector: MatrixCollector = { stripes: [], bollards: [] };
  const u = ctx.uniforms;

  // Shared pure ShaderMaterials (createNearMaterial ONLY)
  const matAsphalt = createNearMaterial(4, 0x3b3e42, u);
  const matConcrete = createNearMaterial(4, 0xc4c0b8, u);
  const matPlinth = createNearMaterial(4, 0x8d8982, u);
  const matCurb = createNearMaterial(4, 0xa8a49c, u);
  const matGlass = createNearMaterial(5, 0x2a4052, u, { emitNight: 0.92 });
  const matGlassBright = createNearMaterial(5, 0x3b586e, u, { emitNight: 1.0 });
  const matSteelDark = createNearMaterial(6, 0x33383e, u);
  const matSteelGrey = createNearMaterial(6, 0x8f969e, u);
  const matSteelLight = createNearMaterial(6, 0xd4d8dc, u);
  const matWhite = createNearMaterial(0, 0xf0eeea, u);
  const matCream = createNearMaterial(0, 0xe8dfd0, u);
  const matGreyClad = createNearMaterial(0, 0xbec2c6, u);
  const matAnthracite = createNearMaterial(0, 0x383c42, u);
  const matRoofDark = createNearMaterial(0, 0x35393e, u);
  const matRoofGreen = createNearMaterial(0, 0x264b36, u);
  const matRoofBurgundy = createNearMaterial(0, 0x6f262c, u);
  const matWood = createNearMaterial(3, 0x9c6b43, u);
  const matWoodDark = createNearMaterial(3, 0x5c3d26, u);
  const matBrick = createNearMaterial(1, 0x9a4e3c, u);
  const matLampWarm = createNearMaterial(7, 0xfff0c6, u);
  const matLampWhite = createNearMaterial(7, 0xf4f8ff, u);
  const matSolar = createNearMaterial(5, 0x162844, u);

  // Brand accent colors
  const matBiedYellow = createNearMaterial(0, 0xe5b822, u);
  const matBiedRed = createNearMaterial(0, 0xc82a2e, u);
  const matDcGreen = createNearMaterial(0, 0x1b6b3a, u);
  const matDcRed = createNearMaterial(0, 0xc8262b, u);
  const matRossmannRed = createNearMaterial(0, 0xc41e3a, u);
  const matPepcoNavy = createNearMaterial(0, 0x004f9f, u);
  const matAljanAmber = createNearMaterial(0, 0xc97818, u);
  const matBlueCobalt = createNearMaterial(0, 0x1956a6, u);
  const matGsGreen = createNearMaterial(0, 0x246a3c, u);
  const matAgroGreen = createNearMaterial(0, 0x1f5b33, u);
  const matOgroOrange = createNearMaterial(0, 0xc86420, u);
  const matEwaBlue = createNearMaterial(0, 0x1656a0, u);
  const matEwaGlow = createNearMaterial(7, 0x3b9eff, u);

  const registerRect = (cx: number, cz: number, hw: number, hd: number) => {
    ctx.collision.addRect(cx, cz, hw, hd);
  };

  // =========================================================================
  // 1. BIEDRONKA — Markowa 164A @ (1288.8, -198.2), footprint 34.6×10.6m, ang -9.5°
  // Front facade faces -Z (toward main parking lot & pin at 1287.4,-163.6)
  // =========================================================================
  {
    const cx = 1288.8;
    const cz = -198.2;
    const rotY = degToRad(9.5); // aligns local +X with road/footprint dir -9.5°
    const fp = sampleFootprint(ctx.terrain, cx, cz, 19, 14, 5);
    const groundBot = fp.minY - 3.5;
    const apronY = fp.avgY + 0.08;
    const floorY = Math.max(fp.maxY + 0.08, apronY + 0.14);

    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;

    // Grounded asphalt parking apron + front sidewalk curb
    addGroundedBox(g, 41.0, apronY, groundBot, 27.5, matAsphalt, 0, -4.5);
    addGroundedBox(g, 37.0, apronY + 0.14, apronY - 0.1, 3.0, matConcrete, 0, -6.5);
    // Building plinth
    addGroundedBox(g, 34.8, floorY, groundBot, 10.8, matPlinth, 0, 0);

    // Main supermarket box (grey/anthracite insulated cladding)
    const wallH = 5.4;
    addBox(g, 34.6, wallH, 10.6, matGreyClad, 0, floorY + wallH * 0.5, 0);
    // Lower dark anthracite wainscot
    addBox(g, 34.72, 1.15, 10.72, matAnthracite, 0, floorY + 0.58, 0);
    // Corner pilasters
    addBox(g, 1.1, wallH + 0.1, 10.82, matAnthracite, -16.85, floorY + wallH * 0.5, 0);
    addBox(g, 1.1, wallH + 0.1, 10.82, matAnthracite, 16.85, floorY + wallH * 0.5, 0);

    // Iconic yellow + crimson fascia band wrapped around front & ends
    addBox(g, 34.85, 1.08, 0.24, matBiedYellow, 0, floorY + wallH - 0.52, -5.35);
    addBox(g, 34.88, 0.34, 0.28, matBiedRed, 0, floorY + wallH - 1.18, -5.37);
    addBox(g, 34.85, 0.85, 0.22, matBiedYellow, 0, floorY + wallH - 0.45, 5.34);
    addBox(g, 34.88, 0.28, 0.25, matBiedRed, 0, floorY + wallH - 1.0, 5.36);
    addBox(g, 0.24, 1.08, 10.82, matBiedYellow, -17.35, floorY + wallH - 0.52, 0);
    addBox(g, 0.24, 1.08, 10.82, matBiedYellow, 17.35, floorY + wallH - 0.52, 0);
    // Flat parapet cap
    addBox(g, 35.1, 0.36, 11.1, matAnthracite, 0, floorY + wallH + 0.18, 0);

    // Large glazed entrance vestibule projecting toward -Z
    addBox(g, 9.6, 3.6, 2.3, matAnthracite, -2.5, floorY + 1.8, -6.2);
    addBox(g, 8.8, 3.15, 0.18, matGlassBright, -2.5, floorY + 1.6, -7.32);
    // Vestibule sliding doors & yellow frame accent
    addBox(g, 0.18, 3.15, 0.24, matBiedYellow, -2.5, floorY + 1.6, -7.34);
    addBox(g, 9.9, 0.48, 2.75, matBiedYellow, -2.5, floorY + 3.82, -6.35);
    addBox(g, 9.94, 0.22, 2.78, matBiedRed, -2.5, floorY + 3.52, -6.36);
    // Under-canopy strip light
    addBox(g, 8.2, 0.08, 0.36, matLampWhite, -2.5, floorY + 3.42, -6.5);

    // Front storefront windows right of vestibule
    for (const wx of [5.4, 9.8, 13.8]) {
      addBox(g, 3.5, 2.45, 0.14, matGlass, wx, floorY + 2.05, -5.33);
      addBox(g, 3.7, 0.14, 0.22, matAnthracite, wx, floorY + 3.3, -5.35);
    }
    // Left display window near cart shelter
    addBox(g, 3.2, 2.45, 0.14, matGlass, -10.8, floorY + 2.05, -5.33);

    // Custom Biedronka illuminated main sign (front & rear)
    const drawBiedronka = (c2d: CanvasRenderingContext2D, cw: number, ch: number) => {
      c2d.fillStyle = '#e5b822';
      c2d.fillRect(0, 0, cw, ch);
      c2d.fillStyle = '#c82a2e';
      c2d.fillRect(0, ch * 0.78, cw, ch * 0.22);
      // Ladybug badge
      c2d.fillStyle = '#c82a2e';
      c2d.beginPath();
      c2d.arc(ch * 0.42, ch * 0.42, ch * 0.26, 0, Math.PI * 2);
      c2d.fill();
      c2d.fillStyle = '#1d1d1f';
      c2d.beginPath();
      c2d.arc(ch * 0.35, ch * 0.36, ch * 0.055, 0, Math.PI * 2);
      c2d.arc(ch * 0.48, ch * 0.48, ch * 0.055, 0, Math.PI * 2);
      c2d.fill();
      c2d.fillStyle = '#b91c22';
      c2d.textAlign = 'center';
      c2d.textBaseline = 'middle';
      c2d.font = `800 ${Math.round(ch * 0.42)}px "Plus Jakarta Sans", Arial, sans-serif`;
      c2d.fillText('BIEDRONKA', cw * 0.56, ch * 0.42, cw * 0.72);
      c2d.fillStyle = '#ffffff';
      c2d.font = `600 ${Math.round(ch * 0.13)}px "Plus Jakarta Sans", Arial, sans-serif`;
      c2d.fillText('CODZIENNIE NISKIE CENY', cw * 0.52, ch * 0.89);
    };
    addBrandBanner(g, 9.2, 1.85, 0.22, drawBiedronka, u, -2.5, floorY + wallH - 0.15, -5.52, Math.PI, true);
    addBrandBanner(g, 7.6, 1.45, 0.2, drawBiedronka, u, 0, floorY + wallH - 0.25, 5.48, 0, true);

    // Shopping-cart shelter on front-west sidewalk
    const csX = -11.4;
    const csZ = -7.2;
    addBox(g, 5.0, 0.12, 2.35, matGlass, csX, apronY + 2.25, csZ);
    addBox(g, 5.1, 0.12, 0.12, matSteelDark, csX, apronY + 2.28, csZ - 1.15);
    addBox(g, 5.1, 0.12, 0.12, matSteelDark, csX, apronY + 2.28, csZ + 1.15);
    for (const px of [-2.4, 0, 2.4]) {
      addBox(g, 0.1, 2.25, 0.1, matSteelDark, csX + px, apronY + 1.12, csZ + 1.05);
      addBox(g, 0.1, 2.25, 0.1, matSteelDark, csX + px, apronY + 1.12, csZ - 1.05);
    }
    // Cart racks inside shelter
    for (let i = 0; i < 4; i++) {
      addBox(g, 0.52, 0.72, 0.78, matSteelLight, csX - 1.5 + i * 0.9, apronY + 0.55, csZ);
      addBox(g, 0.54, 0.1, 0.1, matBiedRed, csX - 1.5 + i * 0.9, apronY + 0.92, csZ - 0.36);
    }

    // Modern rooftop solar PV arrays & HVAC units
    for (const sx of [-10.5, -2.5, 5.5, 12.0]) {
      const panel = addBox(g, 5.6, 0.08, 3.2, matSolar, sx, floorY + wallH + 0.72, 0.2, 0.22);
      panel.receiveShadow = false;
    }
    addBox(g, 2.0, 0.95, 1.3, matSteelGrey, -14.2, floorY + wallH + 0.75, 2.6);

    // Striped parking apron & bollards on north side (clear of central driving aisle around z=-11.3)
    addParkingStripesAndBollards(
      collector, cx, cz, rotY, apronY,
      -13.5, 2.8, 9, -15.6, 4.9,
      -8.0, [-14.2, -9.2, -6.2, 1.2, 6.2, 11.2, 15.2]
    );
    addCarAtLocal(g, 0xc8ccd0, u, -9.3, apronY, -15.5, 0, 'car');
    addCarAtLocal(g, 0x2c4e74, u, -0.9, apronY, -15.5, Math.PI, 'car');
    addCarAtLocal(g, 0x9b2d30, u, 7.5, apronY, -15.5, 0, 'car');

    group.add(g);
    registerRect(cx, cz, 17.5, 6.2);
    exclusions.push({ cx, cz, radius: 24 });
  }

  // =========================================================================
  // 2. DELIKATESY CENTRUM — Markowa 165 @ (1342.4, -164.8)
  // Front faces -Z (toward road[1006] at z=-179.4)
  // =========================================================================
  {
    const cx = 1342.4;
    const cz = -164.8;
    const rotY = degToRad(10.9);
    const fp = sampleFootprint(ctx.terrain, cx, cz, 12, 12, 4);
    const groundBot = fp.minY - 3.5;
    const apronY = fp.avgY + 0.08;
    const floorY = Math.max(fp.maxY + 0.06, apronY + 0.14);

    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;

    addGroundedBox(g, 22.5, apronY, groundBot, 21.0, matAsphalt, 0, -2.5);
    addGroundedBox(g, 18.8, apronY + 0.14, apronY - 0.1, 2.4, matConcrete, 0, -5.8);
    addGroundedBox(g, 18.2, floorY, groundBot, 10.2, matPlinth, 0, 0);

    const wallH = 4.2;
    addBox(g, 18.0, wallH, 10.0, matCream, 0, floorY + wallH * 0.5, 0);
    addBox(g, 18.1, 0.9, 10.1, matPlinth, 0, floorY + 0.45, 0);
    // Low-pitched dark green metal roof
    addGableRoof(g, 10.0, 18.2, 2.1, 0.55, 0.5, matRoofGreen, 0, floorY + wallH, 0, 0.16).rotation.y = Math.PI * 0.5;
    addGableWallX(g, 10.0, 2.1, 0.25, matCream, -9.0, floorY + wallH, 0);
    addGableWallX(g, 10.0, 2.1, 0.25, matCream, 9.0, floorY + wallH, 0);

    // Recognizable green + red fascia bands
    addBox(g, 18.3, 0.85, 0.22, matDcGreen, 0, floorY + wallH - 0.42, -5.06);
    addBox(g, 18.34, 0.26, 0.26, matDcRed, 0, floorY + wallH - 0.92, -5.08);
    addBox(g, 18.3, 0.72, 0.2, matDcGreen, 0, floorY + wallH - 0.36, 5.05);

    // Glass shopfront + cantilevered entry canopy
    addBox(g, 11.4, 2.55, 0.16, matGlassBright, -0.5, floorY + 1.65, -5.02);
    addBox(g, 0.18, 2.55, 0.22, matDcGreen, -0.5, floorY + 1.65, -5.05);
    addBox(g, 7.6, 0.26, 2.3, matAnthracite, -0.5, floorY + 3.05, -6.1);
    addBox(g, 7.68, 0.2, 0.22, matDcRed, -0.5, floorY + 3.06, -7.22);
    addBox(g, 6.2, 0.08, 0.3, matLampWarm, -0.5, floorY + 2.88, -6.1);
    // Steel canopy posts
    addBox(g, 0.14, 3.0, 0.14, matSteelDark, -3.9, floorY + 1.5, -7.0);
    addBox(g, 0.14, 3.0, 0.14, matSteelDark, 2.9, floorY + 1.5, -7.0);

    // Signs
    addSignBoard(g, 'DELIKATESY CENTRUM', 'Markowa 165', '#1b6b3a', '#ffffff', 7.8, 1.35, u, 0, floorY + wallH + 0.15, -5.22, Math.PI, true);
    addSignBoard(g, 'DELIKATESY CENTRUM', null, '#1b6b3a', '#ffffff', 5.8, 1.0, u, 0, floorY + wallH - 0.2, 5.18, 0, true);

    addParkingStripesAndBollards(
      collector, cx, cz, rotY, apronY,
      -7.5, 2.9, 5, -9.2, 4.4,
      -6.7, [-6.5, -3.5, 2.5, 6.5]
    );
    addCarAtLocal(g, 0xdedede, u, -3.15, apronY, -9.2, 0, 'car');
    addCarAtLocal(g, 0x3b6048, u, 5.55, apronY, -9.2, Math.PI, 'car');

    group.add(g);
    registerRect(cx, cz, 9.5, 5.6);
    exclusions.push({ cx, cz, radius: 15 });
  }

  // =========================================================================
  // 3. PASAŻ HANDLOWY: ROSSMANN • PEPCO • ALJAN — Markowa 1583A @ (915.5, -105.8)
  // Front faces -Z (toward main road[2] at 905.3,-132.4, dir -21.1°)
  // =========================================================================
  {
    const cx = 915.5;
    const cz = -105.8;
    const rotY = degToRad(21.1);
    const fp = sampleFootprint(ctx.terrain, cx, cz, 19, 15, 5);
    const groundBot = fp.minY - 3.5;
    const apronY = fp.avgY + 0.08;
    const floorY = Math.max(fp.maxY + 0.06, apronY + 0.16);

    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;

    // Wide paved parking lot & walkway
    addGroundedBox(g, 36.5, apronY, groundBot, 27.0, matAsphalt, 0, -5.8);
    addGroundedBox(g, 33.4, apronY + 0.16, apronY - 0.1, 3.0, matConcrete, 0, -7.1);
    addGroundedBox(g, 32.2, floorY, groundBot, 12.2, matPlinth, 0, 0);

    // Sleek modern 3-bay strip mall (32 × 12m)
    const wallH = 5.2;
    addBox(g, 32.0, wallH, 12.0, matWhite, 0, floorY + wallH * 0.5, 0);
    // Anthracite parapet & vertical bay dividers
    addBox(g, 32.5, 0.55, 12.5, matAnthracite, 0, floorY + wallH + 0.26, 0);
    for (const dx of [-16.0, -5.35, 5.35, 16.0]) {
      addBox(g, 0.52, wallH + 0.15, 12.28, matAnthracite, dx, floorY + wallH * 0.5, 0);
    }

    // Continuous cantilevered awning facing -Z
    addBox(g, 32.6, 0.34, 2.8, matAnthracite, 0, floorY + 3.45, -7.35);
    addBox(g, 30.0, 0.08, 0.42, matLampWhite, 0, floorY + 3.25, -7.35);
    for (const px of [-15.2, -5.35, 5.35, 15.2]) {
      addBox(g, 0.18, 3.35, 0.18, matSteelDark, px, floorY + 1.68, -8.5);
    }

    // 3 full-height shopfront glass bays (Rossmann left, Pepco center, Aljan right)
    const bays: Array<{
      x: number;
      title: string;
      sub: string;
      bg: string;
      fg: string;
      matBand: THREE.Material;
    }> = [
      { x: -10.65, title: 'ROSSMANN', sub: 'DROGERIA', bg: '#c41e3a', fg: '#ffffff', matBand: matRossmannRed },
      { x: 0, title: 'PEPCO', sub: 'ODZIEŻ • DOM', bg: '#004f9f', fg: '#ffffff', matBand: matPepcoNavy },
      { x: 10.65, title: 'ALJAN', sub: 'PASAŻ HANDLOWY', bg: '#c97818', fg: '#fff8ec', matBand: matAljanAmber },
    ];
    for (const bay of bays) {
      // Glazed bay
      addBox(g, 9.2, 3.1, 0.16, matGlassBright, bay.x, floorY + 1.65, -6.02);
      // Entrance door mullion
      addBox(g, 0.14, 3.1, 0.24, matSteelDark, bay.x, floorY + 1.65, -6.05);
      addBox(g, 2.2, 0.12, 0.24, matSteelDark, bay.x, floorY + 2.35, -6.05);
      // Distinct brand fascia band + illuminated sign
      addBox(g, 10.15, 1.5, 0.24, bay.matBand, bay.x, floorY + wallH - 0.78, -6.12);
      addSignBoard(g, bay.title, bay.sub, bay.bg, bay.fg, 8.8, 1.25, u, bay.x, floorY + wallH - 0.78, -6.28, Math.PI, true);
    }

    // Rear clean fascia & service doors
    addBox(g, 32.1, 0.7, 0.18, matAnthracite, 0, floorY + wallH - 0.35, 6.04);
    for (const rx of [-10.65, 0, 10.65]) {
      addBox(g, 1.8, 2.2, 0.14, matSteelGrey, rx, floorY + 1.1, 6.04);
    }
    // Rooftop HVAC units
    addBox(g, 2.4, 1.0, 1.8, matSteelGrey, -8.5, floorY + wallH + 1.0, 1.5);
    addBox(g, 2.4, 1.0, 1.8, matSteelGrey, 8.5, floorY + wallH + 1.0, 1.5);

    // Parking bay lines & bollards (InstancedMesh) + 3 parked cars
    addParkingStripesAndBollards(
      collector, cx, cz, rotY, apronY,
      -14.0, 2.8, 10, -12.6, 5.0,
      -8.3, [-13.5, -8.5, -3.5, 2.5, 7.5, 12.5]
    );
    addCarAtLocal(g, 0x26292e, u, -9.8, apronY, -12.5, 0, 'car');
    addCarAtLocal(g, 0xe8e4dc, u, -1.4, apronY, -12.5, Math.PI, 'car');
    addCarAtLocal(g, 0x385e8c, u, 9.8, apronY, -12.5, 0, 'car');

    group.add(g);
    registerRect(cx, cz, 16.5, 6.5);
    exclusions.push({ cx, cz, radius: 22 });
  }

  // =========================================================================
  // 4. DELIKATESY PREMIUM I BLUE DROGERIA @ (-352.6, 49.0)
  // Keep tight to avoid Ośrodek Zdrowia at (-339.7, 54.5) (14.0m away!)
  // Front faces -Z (toward main road[54] dir +23.4° → rotY -23.4°)
  // =========================================================================
  {
    const cx = -352.6;
    const cz = 49.0;
    const rotY = degToRad(-23.4);
    const fp = sampleFootprint(ctx.terrain, cx, cz, 9, 7, 4);
    const groundBot = fp.minY - 3.5;
    const apronY = fp.avgY + 0.08;
    const floorY = Math.max(fp.maxY + 0.06, apronY + 0.12);

    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;

    // Shifted slightly west (-1.0) inside lot so it gives generous clearance to Ośrodek Zdrowia
    const ox = -1.0;
    const oz = 0.8;
    addGroundedBox(g, 15.2, apronY, groundBot, 12.2, matConcrete, ox, oz - 1.2);
    addGroundedBox(g, 13.6, floorY, groundBot, 8.2, matPlinth, ox, oz);

    const wallH = 4.5;
    // Left bay: Delikatesy Premium (warm cream + burgundy fascia)
    addBox(g, 6.8, wallH, 8.0, matCream, ox - 3.4, floorY + wallH * 0.5, oz);
    addBox(g, 6.86, 0.9, 0.22, matRoofBurgundy, ox - 3.4, floorY + wallH - 0.5, oz - 4.08);
    addBox(g, 5.2, 2.45, 0.16, matGlassBright, ox - 3.4, floorY + 1.55, oz - 4.02);
    // Right bay: Blue Drogeria (crisp white + cobalt blue fascia)
    addBox(g, 6.8, wallH, 8.0, matWhite, ox + 3.4, floorY + wallH * 0.5, oz);
    addBox(g, 6.86, 0.9, 0.22, matBlueCobalt, ox + 3.4, floorY + wallH - 0.5, oz - 4.08);
    addBox(g, 5.2, 2.45, 0.16, matGlassBright, ox + 3.4, floorY + 1.55, oz - 4.02);

    // Flat parapet + shared front awning
    addBox(g, 14.0, 0.4, 8.4, matAnthracite, ox, floorY + wallH + 0.2, oz);
    addBox(g, 13.8, 0.22, 1.5, matAnthracite, ox, floorY + 3.05, oz - 4.75);
    addBox(g, 12.6, 0.06, 0.24, matLampWarm, ox, floorY + 2.9, oz - 4.75);

    // Main combined sign + unit accents
    addSignBoard(g, 'DELIKATESY • BLUE', 'PREMIUM & DROGERIA', '#1956a6', '#ffffff', 9.2, 1.05, u, ox, floorY + wallH + 0.72, oz - 4.18, Math.PI, true);
    addSignBoard(g, 'DELIKATESY', null, '#6f262c', '#f5ead6', 4.4, 0.68, u, ox - 3.4, floorY + wallH - 0.5, oz - 4.22, Math.PI, true);
    addSignBoard(g, 'BLUE', null, '#1956a6', '#ffffff', 4.4, 0.68, u, ox + 3.4, floorY + wallH - 0.5, oz - 4.22, Math.PI, true);

    addParkingStripesAndBollards(
      collector, cx, cz, rotY, apronY,
      ox - 5.6, 2.8, 0, oz - 5.4, 0,
      oz - 5.7, [ox - 6.0, ox - 0.5, ox + 5.0]
    );

    group.add(g);
    const [dwx, dwz] = localToWorldXZ(cx, cz, rotY, ox, oz);
    registerRect(dwx, dwz, 7.2, 4.6);
    exclusions.push({ cx, cz, radius: 11 });
  }

  // =========================================================================
  // 5. SKLEP GS „SAMOPOMOC CHŁOPSKA” @ (-1066.4, -82.4)
  // Front faces -Z (toward main road[54]); side loading ramp on +X
  // =========================================================================
  {
    const cx = -1066.4;
    const cz = -82.4;
    const rotY = degToRad(20.9);
    const fp = sampleFootprint(ctx.terrain, cx, cz, 14, 10, 4);
    const groundBot = fp.minY - 3.5;
    const apronY = fp.avgY + 0.08;
    const floorY = Math.max(fp.maxY + 0.14, apronY + 0.42);

    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;

    addGroundedBox(g, 25.0, apronY, groundBot, 19.5, matAsphalt, 1.0, -1.8);
    addGroundedBox(g, 20.4, floorY, groundBot, 10.8, matPlinth, 0, 0);

    const wallH = 4.15;
    addBox(g, 20.0, wallH, 10.4, matCream, 0, floorY + wallH * 0.5, 0);
    // Low pitched green/grey rural co-op roof
    addGableRoof(g, 10.4, 20.4, 2.15, 0.55, 0.55, matRoofGreen, 0, floorY + wallH, 0, 0.15).rotation.y = Math.PI * 0.5;
    addGableWallX(g, 10.4, 2.15, 0.25, matCream, -9.9, floorY + wallH, 0);
    addGableWallX(g, 10.4, 2.15, 0.25, matCream, 9.9, floorY + wallH, 0);
    addChimney(g, 0.85, 1.9, 0.85, matBrick, matCurb, -5.8, floorY + wallH + 1.1, 2.4);

    // Classic retro green & cream fascia
    addBox(g, 20.3, 0.88, 0.22, matGsGreen, 0, floorY + wallH - 0.44, -5.26);
    addBox(g, 20.34, 0.16, 0.26, matCream, 0, floorY + wallH - 0.9, -5.28);
    addBox(g, 20.3, 0.65, 0.2, matGsGreen, 0, floorY + wallH - 0.34, 5.24);

    // Wide retro display windows + entry steps
    for (const wx of [-6.2, -1.6, 5.6]) {
      addBox(g, 3.8, 2.15, 0.14, matGlass, wx, floorY + 1.65, -5.22);
      addBox(g, 4.0, 0.12, 0.22, matGsGreen, wx, floorY + 0.55, -5.26);
    }
    // Glazed entry door + concrete landing & steps
    addBox(g, 2.1, 2.35, 0.18, matGlassBright, 2.0, floorY + 1.25, -5.22);
    addBox(g, 4.2, 0.24, 1.6, matGsGreen, 2.0, floorY + 2.85, -5.95);
    addGroundedBox(g, 4.4, floorY, groundBot, 1.8, matConcrete, 2.0, -6.1);
    addGroundedBox(g, 4.4, floorY - 0.16, groundBot, 0.6, matCurb, 2.0, -7.25);

    // Side loading ramp on +X end with roller door & bumper
    addGroundedBox(g, 2.8, floorY, groundBot, 6.2, matConcrete, 11.4, 1.4);
    const rampSlope = addBox(g, 2.6, 0.35, 4.8, matConcrete, 11.4, (floorY + apronY) * 0.5 - 0.08, -3.6, 0.09);
    rampSlope.castShadow = false;
    addBox(g, 0.22, 2.35, 2.8, matSteelGrey, 10.02, floorY + 1.2, 1.4);
    addBox(g, 0.14, 0.16, 5.6, matWoodDark, 12.72, floorY + 0.12, 1.4);

    // Signs
    addSignBoard(g, 'SKLEP GS', 'SAMOPOMOC CHŁOPSKA', '#246a3c', '#f5f0e2', 7.4, 1.28, u, 0.4, floorY + wallH + 0.12, -5.42, Math.PI, true);

    addParkingStripesAndBollards(
      collector, cx, cz, rotY, apronY,
      -8.0, 2.9, 3, -9.2, 4.4,
      -6.9, [-5.5, -0.8, 5.2, 8.6]
    );
    addCarAtLocal(g, 0x5c6870, u, -6.55, apronY, -9.2, 0, 'car');

    group.add(g);
    registerRect(cx, cz, 10.5, 5.6);
    exclusions.push({ cx, cz, radius: 16 });
  }

  // =========================================================================
  // 6. SKLEP „FARMER” @ (615.8, -7.8)
  // Front faces +Z (toward main road[2] at 623.4,4.2, dir -32.3° → rotY +32.3°)
  // =========================================================================
  {
    const cx = 615.8;
    const cz = -7.8;
    const rotY = degToRad(32.3);
    const fp = sampleFootprint(ctx.terrain, cx, cz, 10, 9, 4);
    const groundBot = fp.minY - 3.5;
    const apronY = fp.avgY + 0.08;
    const floorY = Math.max(fp.maxY + 0.06, apronY + 0.16);

    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;

    addGroundedBox(g, 16.5, apronY, groundBot, 12.2, matConcrete, 0, 1.2);
    addGroundedBox(g, 13.4, floorY, groundBot, 8.8, matPlinth, 0, 0);

    const wallH = 3.9;
    addBox(g, 13.2, wallH, 8.6, matCream, 0, floorY + wallH * 0.5, 0);
    // Warm burgundy pitched roof
    addGableRoof(g, 8.6, 13.4, 2.5, 0.55, 0.55, matRoofBurgundy, 0, floorY + wallH, 0, 0.15).rotation.y = Math.PI * 0.5;
    addGableWallX(g, 8.6, 2.5, 0.25, matCream, -6.5, floorY + wallH, 0);
    addGableWallX(g, 8.6, 2.5, 0.25, matCream, 6.5, floorY + wallH, 0);
    addChimney(g, 0.72, 1.8, 0.72, matBrick, matCurb, -3.2, floorY + wallH + 1.25, -1.6);

    // Burgundy fascia trim & small entrance awning facing +Z (main road)
    addBox(g, 13.4, 0.55, 0.2, matRoofBurgundy, 0, floorY + wallH - 0.28, 4.35);
    addBox(g, 3.6, 2.35, 0.16, matGlassBright, 0, floorY + 1.35, 4.32);
    addBox(g, 3.0, 1.85, 0.14, matGlass, -4.1, floorY + 1.6, 4.32);
    addBox(g, 3.0, 1.85, 0.14, matGlass, 4.1, floorY + 1.6, 4.32);
    addBox(g, 5.2, 0.2, 1.55, matRoofBurgundy, 0, floorY + 2.85, 5.05, 0.14);
    addBox(g, 0.1, 2.75, 0.1, matWoodDark, -2.35, floorY + 1.38, 5.6);
    addBox(g, 0.1, 2.75, 0.1, matWoodDark, 2.35, floorY + 1.38, 5.6);

    // Produce crates flanking entry
    addBox(g, 1.1, 0.55, 0.7, matWood, -3.8, floorY + 0.28, 4.95);
    addBox(g, 1.1, 0.55, 0.7, matWood, 3.8, floorY + 0.28, 4.95);

    // Sign
    addSignBoard(g, 'SKLEP FARMER', 'ART. SPOŻYWCZE I ROLNE', '#6f262c', '#f8efe2', 6.4, 1.15, u, 0, floorY + wallH + 0.15, 4.5, 0, true);

    group.add(g);
    registerRect(cx, cz, 7.2, 4.8);
    exclusions.push({ cx, cz, radius: 12 });
  }

  // =========================================================================
  // 7. AGRO-MIX @ (-1354.1, -24.4)
  // Carefully clear of OSP Markowa 2 at (-1328.9, -45.6) (32.9m away!)
  // Front faces +Z (toward local road[142] at -1351.7,-10.2, dir -9.6°)
  // =========================================================================
  {
    const cx = -1354.1;
    const cz = -24.4;
    const rotY = degToRad(9.6);
    const fp = sampleFootprint(ctx.terrain, cx, cz, 10, 9, 4);
    const groundBot = fp.minY - 3.5;
    const apronY = fp.avgY + 0.08;
    const floorY = Math.max(fp.maxY + 0.06, apronY + 0.14);

    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;

    addGroundedBox(g, 18.8, apronY, groundBot, 16.5, matAsphalt, 0, 2.0);
    addGroundedBox(g, 15.0, floorY, groundBot, 10.4, matPlinth, 0, 0);

    const wallH = 5.1;
    // Steel-clad farm supply warehouse & storefront
    addBox(g, 14.8, wallH, 10.2, matGreyClad, 0, floorY + wallH * 0.5, 0);
    addBox(g, 14.9, 0.95, 10.3, matAnthracite, 0, floorY + 0.48, 0);
    addGableRoof(g, 10.2, 15.0, 1.5, 0.45, 0.4, matRoofDark, 0, floorY + wallH, 0, 0.14).rotation.y = Math.PI * 0.5;
    addGableWallX(g, 10.2, 1.5, 0.25, matGreyClad, -7.35, floorY + wallH, 0);
    addGableWallX(g, 10.2, 1.5, 0.25, matGreyClad, 7.35, floorY + wallH, 0);

    // Dark green Agro-Mix fascia band & corner trims
    addBox(g, 15.05, 0.95, 0.24, matAgroGreen, 0, floorY + wallH - 0.52, 5.16);
    addBox(g, 0.55, wallH, 10.35, matAgroGreen, -7.2, floorY + wallH * 0.5, 0);
    addBox(g, 0.55, wallH, 10.35, matAgroGreen, 7.2, floorY + wallH * 0.5, 0);

    // Storefront glass bay (left) + steel roll-up delivery bay (right)
    addBox(g, 6.2, 2.8, 0.16, matGlassBright, -3.2, floorY + 1.55, 5.12);
    addBox(g, 6.6, 0.24, 1.6, matAgroGreen, -3.2, floorY + 3.15, 5.85);
    addBox(g, 4.2, 3.35, 0.18, matSteelGrey, 3.8, floorY + 1.72, 5.13);
    for (let s = 1; s <= 5; s++) {
      addBox(g, 4.1, 0.06, 0.22, matSteelDark, 3.8, floorY + s * 0.58, 5.14);
    }

    // Sign
    addSignBoard(g, 'AGRO-MIX', 'ZAOPATRZENIE ROLNICTWA', '#1f5b33', '#f2f5ec', 7.2, 1.25, u, -0.4, floorY + wallH - 0.1, 5.34, 0, true);

    // Bollards + parked delivery van
    addParkingStripesAndBollards(
      collector, cx, cz, rotY, apronY,
      -5.0, 2.8, 0, 7.0, 0,
      5.8, [1.2, 6.4]
    );
    addCarAtLocal(g, 0xeaeaea, u, 3.6, apronY, 7.9, Math.PI * 0.5, 'van');

    group.add(g);
    registerRect(cx, cz, 7.8, 5.5);
    exclusions.push({ cx, cz, radius: 12 });
  }

  // =========================================================================
  // 8. OGRO-BUD @ (1286.0, -320.7), aligned to bldg[1099] (-11.8° → rotY +11.8°)
  // Front faces +Z (toward main road[2] at 1291,-291)
  // =========================================================================
  {
    const cx = 1286.0;
    const cz = -320.7;
    const rotY = degToRad(11.8);
    const fp = sampleFootprint(ctx.terrain, cx, cz, 12, 10, 4);
    const groundBot = fp.minY - 3.5;
    const apronY = fp.avgY + 0.08;
    const floorY = Math.max(fp.maxY + 0.06, apronY + 0.14);

    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;

    addGroundedBox(g, 24.5, apronY, groundBot, 18.0, matConcrete, 1.5, 1.2);
    addGroundedBox(g, 18.7, floorY, groundBot, 12.0, matPlinth, -0.8, 0);

    const wallH = 5.0;
    // Garden/hardware hall with pitched steel roof
    addBox(g, 18.5, wallH, 11.8, matGreyClad, -0.8, floorY + wallH * 0.5, 0);
    addGableRoof(g, 11.8, 18.9, 2.2, 0.55, 0.55, matRoofDark, -0.8, floorY + wallH, 0, 0.15).rotation.y = Math.PI * 0.5;
    addGableWallX(g, 11.8, 2.2, 0.25, matGreyClad, -10.0, floorY + wallH, 0);
    addGableWallX(g, 11.8, 2.2, 0.25, matGreyClad, 8.4, floorY + wallH, 0);

    // Timber-accented entry portal facing +Z
    addBox(g, 6.4, 3.85, 1.1, matWood, -2.5, floorY + 1.92, 6.3);
    addBox(g, 4.6, 2.85, 0.18, matGlassBright, -2.5, floorY + 1.5, 6.86);
    addBox(g, 6.8, 0.36, 1.5, matAnthracite, -2.5, floorY + 3.92, 6.45);
    // Warm orange accent stripe on hall fascia
    addBox(g, 18.7, 0.42, 0.22, matOgroOrange, -0.8, floorY + wallH - 0.3, 5.98);
    // Warehouse side bay door
    addBox(g, 3.6, 3.2, 0.16, matSteelGrey, 4.6, floorY + 1.65, 5.93);

    // Sign
    addSignBoard(g, 'OGRO-BUD', 'OGRÓD • BUDOWA', '#2c3d28', '#f5b041', 7.2, 1.28, u, -0.8, floorY + wallH + 0.18, 6.14, 0, true);

    // Outdoor stacked pallet racks on +X yard side
    const rackX = 10.6;
    for (const rz of [-2.4, 1.6]) {
      // Steel rack frame
      for (const px of [-1.1, 1.1]) {
        for (const pz of [-1.4, 1.4]) {
          addBox(g, 0.1, 2.8, 0.1, matSteelDark, rackX + px, apronY + 1.4, rz + pz);
        }
      }
      addBox(g, 2.3, 0.1, 2.9, matOgroOrange, rackX, apronY + 1.35, rz);
      addBox(g, 2.3, 0.1, 2.9, matOgroOrange, rackX, apronY + 2.65, rz);
      // Stacked timber & masonry pallets
      addBox(g, 1.9, 0.95, 2.4, matWood, rackX, apronY + 0.48, rz);
      addBox(g, 1.8, 0.85, 2.2, matBrick, rackX, apronY + 1.82, rz);
    }

    addParkingStripesAndBollards(
      collector, cx, cz, rotY, apronY,
      -8.0, 2.8, 0, 8.2, 0,
      7.4, [-6.0, 1.2, 8.6]
    );

    group.add(g);
    const [owx, owz] = localToWorldXZ(cx, cz, rotY, -0.8, 0);
    registerRect(owx, owz, 9.6, 6.2);
    exclusions.push({ cx, cz, radius: 14 });
  }

  // =========================================================================
  // 9. STACJA PALIW „EWA” — DW881 @ (-3724.1, 339.5)
  // Aligned with service road[77] (-17.7° → rotY +17.7°)
  // =========================================================================
  {
    const cx = -3724.1;
    const cz = 339.5;
    const rotY = degToRad(17.7);
    const fp = sampleFootprint(ctx.terrain, cx, cz, 16, 16, 5);
    const groundBot = fp.minY - 3.5;
    const apronY = fp.avgY + 0.08;
    const floorY = apronY + 0.14;

    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;

    // Wide paved forecourt apron
    addGroundedBox(g, 28.0, apronY, groundBot, 27.0, matAsphalt, 0, -2.5);

    // --- Cantilevered white & blue forecourt canopy on 4 steel columns ---
    const canopyW = 16.8;
    const canopyD = 9.8;
    const soffitY = apronY + 4.65;
    const canopyZ = 1.6;
    // Main white deck
    addBox(g, canopyW, 0.72, canopyD, matWhite, 0, soffitY + 0.36, canopyZ);
    // Bold blue brand fascia band + glowing LED edge strips (kind=7)
    addBox(g, canopyW + 0.18, 0.42, canopyD + 0.18, matEwaBlue, 0, soffitY + 0.78, canopyZ);
    addBox(g, canopyW + 0.24, 0.1, canopyD + 0.24, matEwaGlow, 0, soffitY + 0.52, canopyZ);
    // Under-canopy illuminated soffit LED panels
    for (const lx of [-5.2, -1.7, 1.7, 5.2]) {
      for (const lz of [-2.1, 2.1]) {
        addBox(g, 1.8, 0.06, 1.1, matLampWhite, lx, soffitY - 0.01, canopyZ + lz);
      }
    }
    // 4 sturdy steel columns grounded down to groundBot
    for (const px of [-3.9, 3.9]) {
      for (const pz of [-2.2, 2.2]) {
        addGroundedBox(g, 0.52, soffitY, groundBot, 0.52, matSteelLight, px, canopyZ + pz);
        addBox(g, 0.62, 1.1, 0.62, matEwaBlue, px, apronY + 0.55, canopyZ + pz);
      }
    }
    // Canopy signage on both long sides
    addSignBoard(g, 'STACJA PALIW EWA', null, '#1656a0', '#ffffff', 7.4, 0.92, u, 0, soffitY + 0.55, canopyZ + canopyD * 0.5 + 0.18, 0, true);
    addSignBoard(g, 'STACJA PALIW EWA', null, '#1656a0', '#ffffff', 7.4, 0.92, u, 0, soffitY + 0.55, canopyZ - canopyD * 0.5 - 0.18, Math.PI, true);

    // --- 2 fuel pump islands with dispensers & safety bollards ---
    for (const ix of [-3.9, 3.9]) {
      addGroundedBox(g, 1.7, apronY + 0.18, apronY - 0.15, 7.6, matCurb, ix, canopyZ);
      for (const dz of [-1.0, 1.0]) {
        const py = apronY + 0.18;
        // Modern fuel dispenser body
        addBox(g, 0.85, 1.95, 0.58, matWhite, ix, py + 0.98, canopyZ + dz);
        addBox(g, 0.88, 0.36, 0.62, matEwaBlue, ix, py + 1.82, canopyZ + dz);
        addBox(g, 0.68, 0.42, 0.6, matAnthracite, ix, py + 1.32, canopyZ + dz);
        addBox(g, 0.56, 0.22, 0.63, matLampWhite, ix, py + 1.32, canopyZ + dz);
      }
      // Yellow safety bollards at ends of each island (InstancedMesh)
      for (const bz of [-3.4, 3.4]) {
        for (const bx of [-0.52, 0.52]) {
          collector.bollards.push(
            localToWorldMatrix(cx, cz, rotY, ix + bx, apronY + 0.45, canopyZ + bz, 0, 1, 1, 1)
          );
        }
      }
    }

    // --- Convenience shop behind canopy (-Z) ---
    const shopZ = -9.6;
    addGroundedBox(g, 13.0, floorY, groundBot, 7.2, matPlinth, -1.0, shopZ);
    const shopH = 3.85;
    addBox(g, 12.6, shopH, 6.8, matWhite, -1.0, floorY + shopH * 0.5, shopZ);
    addBox(g, 12.9, 0.62, 7.1, matEwaBlue, -1.0, floorY + shopH + 0.26, shopZ);
    addBox(g, 12.96, 0.1, 7.16, matEwaGlow, -1.0, floorY + shopH + 0.02, shopZ);
    // Glazed shopfront facing canopy (+Z)
    addBox(g, 9.6, 2.55, 0.16, matGlassBright, -1.0, floorY + 1.45, shopZ + 3.42);
    addBox(g, 10.6, 0.2, 1.35, matAnthracite, -1.0, floorY + 2.95, shopZ + 4.05);
    addSignBoard(g, 'SKLEP • KAWA', 'PALIWA EWA 24H', '#1656a0', '#ffffff', 5.8, 0.72, u, -1.0, floorY + shopH + 0.3, shopZ + 3.64, 0, true);

    // --- Tall illuminated price totem pylon ---
    const totX = -11.4;
    const totZ = 5.4;
    addGroundedBox(g, 2.45, apronY + 0.28, groundBot, 1.0, matConcrete, totX, totZ);
    addBox(g, 2.15, 7.6, 0.58, matEwaBlue, totX, apronY + 3.95, totZ);
    addBox(g, 2.25, 0.16, 0.64, matEwaGlow, totX, apronY + 7.75, totZ);

    const drawTotem = (c2d: CanvasRenderingContext2D, cw: number, ch: number) => {
      c2d.fillStyle = '#0e3c78';
      c2d.fillRect(0, 0, cw, ch);
      c2d.fillStyle = '#1b6dc4';
      c2d.fillRect(0, 0, cw, ch * 0.24);
      c2d.fillStyle = '#ffffff';
      c2d.textAlign = 'center';
      c2d.textBaseline = 'middle';
      c2d.font = `800 ${Math.round(ch * 0.085)}px "Plus Jakarta Sans", Arial, sans-serif`;
      c2d.fillText('PALIWA', cw * 0.5, ch * 0.09);
      c2d.font = `800 ${Math.round(ch * 0.11)}px "Plus Jakarta Sans", Arial, sans-serif`;
      c2d.fillText('EWA', cw * 0.5, ch * 0.185);
      const rows = [
        { label: 'PB95', price: '6.19', color: '#45e66f' },
        { label: 'ON', price: '6.24', color: '#ffd954' },
        { label: 'LPG', price: '2.89', color: '#6fd3ff' },
      ];
      rows.forEach((row, idx) => {
        const y0 = ch * (0.29 + idx * 0.22);
        c2d.fillStyle = '#0a1929';
        c2d.fillRect(cw * 0.08, y0, cw * 0.84, ch * 0.175);
        c2d.textAlign = 'left';
        c2d.fillStyle = '#e5eef7';
        c2d.font = `700 ${Math.round(ch * 0.072)}px "Plus Jakarta Sans", Arial, sans-serif`;
        c2d.fillText(row.label, cw * 0.14, y0 + ch * 0.09);
        c2d.textAlign = 'right';
        c2d.fillStyle = row.color;
        c2d.font = `800 ${Math.round(ch * 0.095)}px monospace`;
        c2d.fillText(row.price, cw * 0.87, y0 + ch * 0.092);
      });
    };
    const totemTex = createCanvasTex(256, 768, drawTotem);
    const matTotemFace = createNearMaterial(7, 0xffffff, u, { map: totemTex });
    const faceA = new THREE.Mesh(new THREE.BoxGeometry(1.92, 6.9, 0.08), matTotemFace);
    faceA.position.set(totX, apronY + 4.15, totZ + 0.31);
    g.add(faceA);
    const faceB = new THREE.Mesh(new THREE.BoxGeometry(1.92, 6.9, 0.08), matTotemFace);
    faceB.position.set(totX, apronY + 4.15, totZ - 0.31);
    faceB.rotation.y = Math.PI;
    g.add(faceB);

    // Parked car beside convenience shop
    addCarAtLocal(g, 0x3b4858, u, 8.8, apronY, shopZ + 0.8, 0, 'car');

    group.add(g);
    const [swx, swz] = localToWorldXZ(cx, cz, rotY, -1.0, shopZ);
    registerRect(swx, swz, 6.8, 3.8);
    const [twx, twz] = localToWorldXZ(cx, cz, rotY, totX, totZ);
    registerRect(twx, twz, 1.3, 0.7);
    exclusions.push({ cx, cz, radius: 20 });
  }

  // =========================================================================
  // INSTANCED REPEATED PARKING BAY STRIPES & SAFETY BOLLARDS
  // =========================================================================
  if (collector.stripes.length > 0) {
    const stripeGeom = new THREE.BoxGeometry(1, 1, 1);
    const stripeMat = createNearMaterial(0, 0xf2f0ea, u);
    const stripeInst = new THREE.InstancedMesh(stripeGeom, stripeMat, collector.stripes.length);
    for (let i = 0; i < collector.stripes.length; i++) {
      stripeInst.setMatrixAt(i, collector.stripes[i]);
    }
    stripeInst.instanceMatrix.needsUpdate = true;
    group.add(stripeInst);
  }

  if (collector.bollards.length > 0) {
    const bollardGeom = new THREE.CylinderGeometry(0.085, 0.095, 0.9, 8);
    const bollardMat = createNearMaterial(6, 0xe2b222, u);
    const bollardInst = new THREE.InstancedMesh(bollardGeom, bollardMat, collector.bollards.length);
    for (let i = 0; i < collector.bollards.length; i++) {
      bollardInst.setMatrixAt(i, collector.bollards[i]);
    }
    bollardInst.instanceMatrix.needsUpdate = true;
    group.add(bollardInst);
  }

  return { group, exclusions };
}
