import * as THREE from 'three';
import { createNearMaterial } from '../shaders';
import {
  addBox,
  addChimney,
  addFlagpole,
  addFramedWindow,
  addGableRoof,
  addGableWallX,
  addParkedVehicle,
  addSignBoard,
  createCanvasTex,
  ModelBuildResult,
  ModelContext,
  ModelExclusion,
  sampleFootprint,
} from './shared';

const PLINTH_DEPTH = 3.5;

/** Adds a grounded slab whose underside extends to `minY - PLINTH_DEPTH` so slopes never expose gaps. */
function addGroundedBox(
  parent: THREE.Object3D,
  w: number,
  topY: number,
  minY: number,
  d: number,
  mat: THREE.Material,
  x: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const bottomY = minY - PLINTH_DEPTH;
  const h = Math.max(0.2, topY - bottomY);
  return addBox(parent, w, h, d, mat, x, bottomY + h * 0.5, z, rx, ry, rz);
}

/** Creates a vertical or horizontal station graphic plate using NoColorSpace canvas texture. */
function addGraphicPlate(
  parent: THREE.Object3D,
  w: number,
  h: number,
  depth: number,
  texW: number,
  texH: number,
  draw: (ctx: CanvasRenderingContext2D, cw: number, ch: number) => void,
  uniforms: ModelContext['uniforms'],
  x: number,
  y: number,
  z: number,
  rotY = 0,
  emissive = false
): THREE.Mesh {
  const tex = createCanvasTex(texW, texH, draw);
  const mat = createNearMaterial(emissive ? 7 : 0, 0xffffff, uniforms, { map: tex });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotY;
  parent.add(mesh);
  return mesh;
}

/** Builds a tall red sectional fire-station garage door with recessed reveal, horizontal glass bands & bay plate. */
function addSectionalGarageBay(
  parent: THREE.Object3D,
  w: number,
  h: number,
  bayLabel: string,
  mats: {
    doorRed: THREE.Material;
    doorDarkRed: THREE.Material;
    frameMetal: THREE.Material;
    glass: THREE.Material;
    revealDark: THREE.Material;
    lamp: THREE.Material;
    yellowStripe: THREE.Material;
  },
  uniforms: ModelContext['uniforms'],
  x: number,
  baseY: number,
  wallZ: number,
  glassRows: number[] = [0.46, 0.72]
): void {
  const g = new THREE.Group();
  g.position.set(x, baseY, wallZ);

  // Outer galvanized surround frame & recessed lintel
  addBox(g, w + 0.34, h + 0.24, 0.26, mats.frameMetal, 0, h * 0.5 + 0.04, 0.02);
  addBox(g, w + 0.08, h + 0.06, 0.14, mats.revealDark, 0, h * 0.5, 0.08);

  // Main red sectional door leaf
  addBox(g, w - 0.04, h - 0.02, 0.12, mats.doorRed, 0, h * 0.5, 0.10);

  // Bottom rubber weather seal + yellow-black safety kick bar
  addBox(g, w, 0.14, 0.15, mats.revealDark, 0, 0.07, 0.11);
  addBox(g, w - 0.12, 0.08, 0.04, mats.yellowStripe, 0, 0.24, 0.18);

  // Horizontal sectional panel seams for crisp sunlit relief
  const panelCount = 6;
  for (let i = 1; i < panelCount; i++) {
    const py = (h / panelCount) * i;
    addBox(g, w - 0.04, 0.045, 0.04, mats.doorDarkRed, 0, py, 0.16);
  }

  // Horizontal glazed window bands with vertical aluminum mullions
  for (const frac of glassRows) {
    const wy = h * frac;
    const bandH = 0.52;
    const bandW = w - 0.36;
    addBox(g, bandW + 0.08, bandH + 0.08, 0.05, mats.frameMetal, 0, wy, 0.15);
    addBox(g, bandW, bandH, 0.06, mats.glass, 0, wy, 0.17);
    const panes = 3;
    for (let p = 1; p < panes; p++) {
      const mx = -bandW * 0.5 + (bandW / panes) * p;
      addBox(g, 0.055, bandH + 0.04, 0.07, mats.frameMetal, mx, wy, 0.18);
    }
  }

  // Overhead bay number plaque & safety bollard pair
  addGraphicPlate(
    g,
    0.52,
    0.42,
    0.08,
    128,
    128,
    (ctx, cw, ch) => {
      ctx.fillStyle = '#a81f1f';
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = '#f5f2ec';
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, cw - 16, ch - 16);
      ctx.fillStyle = '#f8f6f2';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 72px "Plus Jakarta Sans", Arial, sans-serif';
      ctx.fillText(bayLabel, cw * 0.5, ch * 0.53);
    },
    uniforms,
    0,
    h + 0.44,
    0.22
  );

  // Subtle bay clearance light above lintel
  addBox(g, 0.58, 0.10, 0.14, mats.lamp, 0, h + 0.12, 0.24);

  // Yellow protective corner bollards flanking bay entrance
  for (const side of [-1, 1]) {
    const bMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.09, 0.92, 8),
      mats.yellowStripe
    );
    bMesh.position.set(side * (w * 0.5 + 0.24), 0.46, 0.46);
    g.add(bMesh);
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 0.10, 8),
      mats.revealDark
    );
    cap.position.set(side * (w * 0.5 + 0.24), 0.90, 0.46);
    g.add(cap);
  }

  parent.add(g);
}

/** Builds a compact Polish fire hydrant on concrete pad. */
function addFireHydrant(
  parent: THREE.Object3D,
  x: number,
  baseY: number,
  z: number,
  matRed: THREE.Material,
  matSilver: THREE.Material
): void {
  const g = new THREE.Group();
  g.position.set(x, baseY, z);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.78, 8), matRed);
  body.position.y = 0.39;
  g.add(body);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.10, 8), matSilver);
  collar.position.y = 0.66;
  g.add(collar);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), matRed);
  cap.position.y = 0.79;
  g.add(cap);
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.26, 6), matSilver);
  nozzle.rotation.z = Math.PI * 0.5;
  nozzle.position.set(0, 0.54, 0);
  g.add(nozzle);
  parent.add(g);
}

/** Builds a small planter box with clipped evergreen shrubs. */
function addPlanter(
  parent: THREE.Object3D,
  w: number,
  d: number,
  x: number,
  baseY: number,
  z: number,
  matCurb: THREE.Material,
  matSoil: THREE.Material,
  matHedge: THREE.Material
): void {
  addBox(parent, w, 0.36, d, matCurb, x, baseY + 0.18, z);
  addBox(parent, w - 0.24, 0.16, d - 0.24, matSoil, x, baseY + 0.30, z);
  const count = Math.max(1, Math.floor(w / 1.1));
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
    const sx = x + t * (w * 0.32);
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42 + (i % 2) * 0.08, 0), matHedge);
    bush.scale.set(1.05, 0.78, 0.95);
    bush.position.set(sx, baseY + 0.58, z);
    parent.add(bush);
  }
}

/**
 * Builds both Markowa volunteer fire stations (OSP):
 * 1. OSP Markowa (KSRG — Remiza Krzyżówka) at (1276.4, -272.0), facing Road 2.
 * 2. OSP Markowa 2 (Remiza Zachód / Cierpisz) near (-1328.9, -45.6), shifted cleanly into the
 *    wedge between Road 54 and Road 831 so it clears Agro-Mix (-1334.6, -49.0) and Bank (-1306.0, -52.3).
 */
export function buildFireStations(ctx: ModelContext): ModelBuildResult {
  const { terrain, collision, uniforms } = ctx;
  const root = new THREE.Group();
  root.name = 'FireStations';
  const exclusions: ModelExclusion[] = [];

  // Shared materials — strictly pure createNearMaterial ShaderMaterials
  const matPlasterModern = createNearMaterial(1, 0xe4e3de, uniforms);
  const matPlasterWarm = createNearMaterial(1, 0xebe1cc, uniforms);
  const matRed = createNearMaterial(1, 0xc42a2a, uniforms);
  const matRedDark = createNearMaterial(1, 0x9b1f1f, uniforms);
  const matRoofBurgundy = createNearMaterial(2, 0x8b2626, uniforms);
  const matRoofMembrane = createNearMaterial(2, 0x62676e, uniforms);
  const matConcrete = createNearMaterial(4, 0xc2c4c6, uniforms);
  const matConcreteDark = createNearMaterial(4, 0x92969c, uniforms);
  const matStonePlinth = createNearMaterial(2, 0x8d8a82, uniforms);
  const matAnthracite = createNearMaterial(6, 0x3b3f46, uniforms);
  const matMetalSilver = createNearMaterial(6, 0xcad0d6, uniforms);
  const matBrass = createNearMaterial(6, 0xd4aa4a, uniforms);
  const matGlass = createNearMaterial(5, 0x20384c, uniforms, { emitNight: 0.85 });
  const matGlassSolar = createNearMaterial(5, 0x1a2844, uniforms, { emitNight: 0.0 });
  const matWhiteTrim = createNearMaterial(0, 0xf2f0ea, uniforms);
  const matRevealDark = createNearMaterial(0, 0x26282e, uniforms);
  const matYellowStripe = createNearMaterial(0, 0xe2b622, uniforms);
  const matLampWarm = createNearMaterial(7, 0xffecc0, uniforms);
  const matSoil = createNearMaterial(0, 0x4b3c2d, uniforms);
  const matHedge = createNearMaterial(0, 0x456638, uniforms);
  const matWoodTurret = createNearMaterial(3, 0xd8c6a6, uniforms);

  // Subtle animated emergency beacons for towers & siren turret
  const matBeaconBlue = createNearMaterial(7, 0x2c8cff, uniforms, { opacity: 0.92 });
  const matBeaconAmber = createNearMaterial(7, 0xf5a623, uniforms, { opacity: 0.88 });

  const bayMats = {
    doorRed: matRed,
    doorDarkRed: matRedDark,
    frameMetal: matMetalSilver,
    glass: matGlass,
    revealDark: matRevealDark,
    lamp: matLampWarm,
    yellowStripe: matYellowStripe,
  };

  // =====================================================================
  // 1. OSP MARKOWA (KSRG — Remiza Krzyżówka)
  //    Anchor/exclusion: (1276.4, -272.0), radius 18m (nearest OSM bldg 35.7m)
  //    Building shifted slightly south (+Z world) to (1277.6, -267.8) facing
  //    Road 2 directly (normal unit (-0.1915, -0.9815), rotY = -2.9489 rad).
  // =====================================================================
  {
    const bx = 1277.6;
    const bz = -267.8;
    const rotY = -2.9489;
    const bw = 20.0;
    const bd = 13.6;
    const bh = 8.4; // Two-story modern firehouse parapet height
    const sample = sampleFootprint(terrain, bx, bz, 12.5, 11.5, 5);
    const groundY = sample.centerY + 0.14;
    const minY = sample.minY;

    const g = new THREE.Group();
    g.name = 'OSP_Markowa_KSRG';
    g.position.set(bx, 0, bz);
    g.rotation.y = rotY;

    // Grounded concrete forecourt apron (from rear walkway z=-8.2 to front edge z=+14.6)
    addGroundedBox(g, 23.6, groundY, minY, 22.8, matConcrete, 0, 3.2);
    // Subtle dark concrete curbs bordering apron left/right sides
    addBox(g, 0.28, 0.18, 22.8, matConcreteDark, -11.75, groundY + 0.08, 3.2);
    addBox(g, 0.28, 0.18, 22.8, matConcreteDark, 11.75, groundY + 0.08, 3.2);
    // Front sidewalk apron lip strip
    addBox(g, 23.2, 0.05, 0.45, matConcreteDark, 0, groundY + 0.025, 14.35);

    // Yellow safety bay markings on forecourt apron in front of 3 garage bays
    const bayXs = [-6.0, -1.6, 2.8];
    for (const lx of bayXs) {
      addBox(g, 0.18, 0.03, 6.2, matYellowStripe, lx - 1.9, groundY + 0.02, bd * 0.5 + 3.4);
      addBox(g, 0.18, 0.03, 6.2, matYellowStripe, lx + 1.9, groundY + 0.02, bd * 0.5 + 3.4);
      addBox(g, 3.8, 0.03, 0.16, matYellowStripe, lx, groundY + 0.02, bd * 0.5 + 6.45);
    }
    // Pedestrian hatched path strip leading to side personnel door
    for (let i = 0; i < 6; i++) {
      addBox(g, 1.5, 0.03, 0.24, matYellowStripe, 7.2, groundY + 0.02, bd * 0.5 + 1.6 + i * 0.85);
    }

    // Grounded building plinth (neutral concrete + bold red accent plinth band)
    addGroundedBox(g, bw + 0.36, groundY + 0.72, minY, bd + 0.36, matConcreteDark, 0, 0);
    addBox(g, bw + 0.42, 0.34, bd + 0.42, matRed, 0, groundY + 0.76, 0);

    // Main two-story mineral plaster volume
    addBox(g, bw, bh, bd, matPlasterModern, 0, groundY + bh * 0.5, 0);

    // Vertical red corner pilasters framing the garage wing & side entry
    addBox(g, 0.62, bh + 0.1, 0.38, matRed, -bw * 0.5 + 0.16, groundY + bh * 0.5, bd * 0.5 + 0.05);
    addBox(g, 0.52, bh + 0.1, 0.36, matRed, 5.15, groundY + bh * 0.5, bd * 0.5 + 0.05);
    addBox(g, 0.62, bh + 0.1, 0.38, matRed, bw * 0.5 - 0.16, groundY + bh * 0.5, bd * 0.5 + 0.05);
    addBox(g, 0.62, bh + 0.1, 0.38, matRed, -bw * 0.5 + 0.16, groundY + bh * 0.5, -bd * 0.5 - 0.05);
    addBox(g, 0.62, bh + 0.1, 0.38, matRed, bw * 0.5 - 0.16, groundY + bh * 0.5, -bd * 0.5 - 0.05);

    // Mid-story horizontal red belt course between garage bays and upper meeting hall
    addBox(g, bw + 0.38, 0.38, bd + 0.34, matRed, 0, groundY + 5.15, 0);

    // Bold fire-engine red parapet fascia & anthracite roof coping cap
    addBox(g, bw + 0.58, 0.86, bd + 0.58, matRed, 0, groundY + bh - 0.32, 0);
    addBox(g, bw + 0.68, 0.16, bd + 0.68, matAnthracite, 0, groundY + bh + 0.16, 0);

    // Recessed flat roof membrane
    addBox(g, bw - 0.4, 0.12, bd - 0.4, matRoofMembrane, 0, groundY + bh - 0.02, 0);

    // Roof details: two skylights, tilted solar PV array, VHF antenna mast
    for (const sx of [-5.8, -1.0]) {
      addBox(g, 2.2, 0.28, 1.8, matAnthracite, sx, groundY + bh + 0.18, -1.8);
      addBox(g, 1.9, 0.16, 1.5, matGlass, sx, groundY + bh + 0.34, -1.8);
    }
    // Solar array on flat roof (modern KSRG Podkarpackie station feature)
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3; col++) {
        const px = -7.2 + col * 2.4;
        const pz = 2.6 + row * 1.95;
        addBox(g, 2.0, 0.08, 1.45, matGlassSolar, px, groundY + bh + 0.46, pz, 0.32, 0, 0);
        addBox(g, 0.08, 0.52, 0.08, matMetalSilver, px - 0.75, groundY + bh + 0.22, pz - 0.45);
        addBox(g, 0.08, 0.52, 0.08, matMetalSilver, px + 0.75, groundY + bh + 0.22, pz - 0.45);
      }
    }

    // 3 Tall glazed red sectional garage bays
    for (let i = 0; i < bayXs.length; i++) {
      addSectionalGarageBay(
        g,
        3.55,
        4.35,
        String(i + 1),
        bayMats,
        uniforms,
        bayXs[i],
        groundY + 0.05,
        bd * 0.5 + 0.01
      );
    }

    // Projecting cantilevered canopy spanning all 3 garage bays
    addBox(g, 14.8, 0.28, 1.75, matAnthracite, -1.6, groundY + 4.98, bd * 0.5 + 0.85);
    addBox(g, 14.84, 0.12, 1.78, matRed, -1.6, groundY + 5.14, bd * 0.5 + 0.85);
    // Warm recessed downlight strips beneath canopy
    for (const lx of bayXs) {
      addBox(g, 1.6, 0.06, 0.18, matLampWarm, lx, groundY + 4.82, bd * 0.5 + 1.05);
    }

    // Covered personnel entry wing on right front (+X side)
    const entryX = 7.45;
    addBox(g, 2.3, 2.55, 0.18, matAnthracite, entryX, groundY + 1.32, bd * 0.5 + 0.06);
    addBox(g, 1.95, 2.32, 0.12, matGlass, entryX, groundY + 1.24, bd * 0.5 + 0.12);
    addBox(g, 0.08, 2.32, 0.14, matMetalSilver, entryX, groundY + 1.24, bd * 0.5 + 0.14);
    addBox(g, 0.06, 0.48, 0.08, matMetalSilver, entryX - 0.16, groundY + 1.12, bd * 0.5 + 0.22);
    addBox(g, 0.06, 0.48, 0.08, matMetalSilver, entryX + 0.16, groundY + 1.12, bd * 0.5 + 0.22);
    // Covered entry canopy & steel columns
    addBox(g, 4.1, 0.26, 2.35, matAnthracite, entryX, groundY + 3.05, bd * 0.5 + 1.12);
    addBox(g, 4.14, 0.12, 2.38, matRed, entryX, groundY + 3.20, bd * 0.5 + 1.12);
    addBox(g, 3.0, 0.06, 0.22, matLampWarm, entryX, groundY + 2.90, bd * 0.5 + 1.15);
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.095, 3.0, 8),
        matAnthracite
      );
      col.position.set(entryX + side * 1.72, groundY + 1.5, bd * 0.5 + 2.02);
      g.add(col);
    }
    // Small wall-mounted red emergency alarm box beside personnel door
    addBox(g, 0.34, 0.42, 0.14, matRed, entryX - 1.55, groundY + 1.52, bd * 0.5 + 0.12);
    addBox(g, 0.22, 0.12, 0.04, matWhiteTrim, entryX - 1.55, groundY + 1.58, bd * 0.5 + 0.20);

    // Upper-floor meeting room windows (front facade)
    const upperWinXs = [-6.9, -4.1, -1.3, 1.5, 4.1, 7.45];
    for (const wx of upperWinXs) {
      addFramedWindow(
        g,
        wx === 7.45 ? 2.1 : 1.75,
        1.48,
        0.18,
        matGlass,
        matAnthracite,
        wx,
        groundY + 6.45,
        bd * 0.5 + 0.05
      );
    }

    // Side & rear windows for 360-degree architectural finish
    for (const wz of [-3.6, 0.2, 3.6]) {
      addFramedWindow(g, 1.55, 1.42, 0.16, matGlass, matAnthracite, -bw * 0.5 - 0.05, groundY + 6.45, wz, -Math.PI * 0.5);
      addFramedWindow(g, 1.55, 1.42, 0.16, matGlass, matAnthracite, -bw * 0.5 - 0.05, groundY + 2.65, wz, -Math.PI * 0.5);
    }
    for (const wz of [1.4, 4.2]) {
      addFramedWindow(g, 1.55, 1.42, 0.16, matGlass, matAnthracite, bw * 0.5 + 0.05, groundY + 6.45, wz, Math.PI * 0.5);
      addFramedWindow(g, 1.55, 1.42, 0.16, matGlass, matAnthracite, bw * 0.5 + 0.05, groundY + 2.65, wz, Math.PI * 0.5);
    }
    for (const wx of [-6.4, -2.6, 1.2]) {
      addFramedWindow(g, 1.8, 1.42, 0.16, matGlass, matAnthracite, wx, groundY + 6.45, -bd * 0.5 - 0.05, Math.PI);
      addFramedWindow(g, 1.6, 1.15, 0.16, matGlass, matAnthracite, wx, groundY + 2.95, -bd * 0.5 - 0.05, Math.PI);
    }
    // Rear service door & downspout pipes
    addBox(g, 1.25, 2.25, 0.18, matAnthracite, 3.6, groundY + 1.16, -bd * 0.5 - 0.04);
    for (const cx of [-bw * 0.5 - 0.1, bw * 0.5 + 0.1]) {
      const pipe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, bh + 0.1, 6),
        matAnthracite
      );
      pipe.position.set(cx, groundY + bh * 0.5, -bd * 0.5 - 0.08);
      g.add(pipe);
    }

    // Illuminated main signboard across front fascia
    addSignBoard(
      g,
      'OSP MARKOWA • KSRG',
      'OCHOTNICZA STRAŻ POŻARNA',
      '#9e1b1b',
      '#f9f6f0',
      11.8,
      1.18,
      uniforms,
      -1.5,
      groundY + bh - 0.25,
      bd * 0.5 + 0.36,
      0,
      true
    );

    // -----------------------------------------------------------------
    // Tall Hose-Drying / Alarm Tower (Wspinalnia, ~15.8m tall)
    // Integrated at rear-right corner (x = +7.8, z = -3.8)
    // -----------------------------------------------------------------
    {
      const tx = 7.9;
      const tz = -3.8;
      const tw = 3.9;
      const td = 3.9;
      const th = 15.6;

      // Grounded tower core
      addGroundedBox(g, tw, groundY + th, minY, td, matPlasterModern, tx, tz);

      // Alternating bold red & white bands around tower shaft
      const bands: [number, number, THREE.Material][] = [
        [0.0, 2.2, matRed],
        [8.4, 0.78, matRed],
        [13.85, 1.75, matRed],
      ];
      for (const [by, bandH, mat] of bands) {
        addBox(g, tw + 0.18, bandH, td + 0.18, mat, tx, groundY + by + bandH * 0.5, tz);
      }

      // Red corner accent fins running full tower height
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addBox(g, 0.34, th + 0.25, 0.34, matRed, tx + sx * (tw * 0.5 - 0.04), groundY + th * 0.5, tz + sz * (td * 0.5 - 0.04));
        }
      }

      // Vertical "OSP" stripe panel facing the road (+Z) and right side (+X)
      const drawOspStripe = (c: CanvasRenderingContext2D, cw: number, ch: number) => {
        c.fillStyle = '#c42a2a';
        c.fillRect(0, 0, cw, ch);
        c.fillStyle = '#f8f6f2';
        c.fillRect(10, 10, cw - 20, ch - 20);
        c.fillStyle = '#b42020';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = '900 92px "Plus Jakarta Sans", Arial, sans-serif';
        const letters = ['O', 'S', 'P'];
        letters.forEach((chStr, idx) => {
          c.fillText(chStr, cw * 0.5, ch * (0.24 + idx * 0.26));
        });
      };
      addGraphicPlate(g, 1.05, 4.1, 0.12, 160, 512, drawOspStripe, uniforms, tx + 0.88, groundY + 11.55, tz + td * 0.5 + 0.12);
      addGraphicPlate(g, 1.05, 4.1, 0.12, 160, 512, drawOspStripe, uniforms, tx + tw * 0.5 + 0.12, groundY + 11.55, tz + 0.82, Math.PI * 0.5);

      // Slatted hose-drying louvers on upper shaft (clear of OSP stripe plaques)
      for (const face of [
        { x: tx - 0.72, z: tz + td * 0.5 + 0.06, ry: 0, w: 1.32, h: 3.15 },
        { x: tx + tw * 0.5 + 0.06, z: tz - 0.72, ry: Math.PI * 0.5, w: 1.32, h: 3.15 },
        { x: tx, z: tz - td * 0.5 - 0.06, ry: Math.PI, w: 1.65, h: 3.35 },
        { x: tx - tw * 0.5 - 0.06, z: tz, ry: -Math.PI * 0.5, w: 1.65, h: 3.35 },
      ]) {
        const lg = new THREE.Group();
        lg.position.set(face.x, groundY + 11.55, face.z);
        lg.rotation.y = face.ry;
        addBox(lg, face.w, face.h, 0.10, matRevealDark, 0, 0, 0);
        const slatCount = 9;
        for (let s = 0; s < slatCount; s++) {
          const sy = -face.h * 0.42 + s * ((face.h * 0.84) / (slatCount - 1));
          addBox(lg, face.w - 0.08, 0.08, 0.18, matAnthracite, 0, sy, 0.05, 0.38, 0, 0);
        }
        g.add(lg);
      }

      // Climbing training window openings (wspinalnia) on exposed side (+X) and rear (-Z) lower walls
      for (const wy of [3.4, 6.2]) {
        addFramedWindow(g, 1.12, 1.42, 0.16, matGlass, matWhiteTrim, tx + tw * 0.5 + 0.06, groundY + wy, tz, Math.PI * 0.5);
        addFramedWindow(g, 1.12, 1.42, 0.16, matGlass, matWhiteTrim, tx, groundY + wy, tz - td * 0.5 - 0.06, Math.PI);
      }

      // Tower crown coping & overhang
      addBox(g, tw + 0.56, 0.24, td + 0.56, matAnthracite, tx, groundY + th + 0.06, tz);

      // Roof siren horn tripod mast + dual conical horns
      const mastBaseY = groundY + th + 0.18;
      const sirenMast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.85, 6), matMetalSilver);
      sirenMast.position.set(tx - 0.55, mastBaseY + 0.92, tz + 0.35);
      g.add(sirenMast);
      for (const dir of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.48, 8, 1, true), matMetalSilver);
        horn.rotation.z = dir * Math.PI * 0.5;
        horn.position.set(tx - 0.55 + dir * 0.26, mastBaseY + 1.55, tz + 0.35);
        g.add(horn);
      }

      // Flashing / pulsing blue & amber KSRG roof beacons
      const bMast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.35, 6), matAnthracite);
      bMast.position.set(tx + 0.65, mastBaseY + 0.68, tz + 0.55);
      g.add(bMast);
      addBox(g, 0.95, 0.12, 0.24, matAnthracite, tx + 0.65, mastBaseY + 1.35, tz + 0.55);
      const blueDome = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), matBeaconBlue);
      blueDome.position.set(tx + 0.35, mastBaseY + 1.52, tz + 0.55);
      g.add(blueDome);
      const amberDome = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), matBeaconAmber);
      amberDome.position.set(tx + 0.98, mastBaseY + 1.50, tz + 0.55);
      g.add(amberDome);

      // Lightning rod finial
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 2.2, 5), matMetalSilver);
      rod.position.set(tx, mastBaseY + 1.1, tz - 0.65);
      g.add(rod);
    }

    // Landscaped planter beds flanking personnel entry & flagpole
    addPlanter(g, 2.6, 1.1, 10.1, groundY, bd * 0.5 + 1.1, matConcreteDark, matSoil, matHedge);
    addPlanter(g, 2.4, 1.1, -9.8, groundY, bd * 0.5 + 1.1, matConcreteDark, matSoil, matHedge);

    // Flagpole & fire hydrant
    addFlagpole(g, 9.5, uniforms, 10.1, groundY, bd * 0.5 + 3.6);
    addFireHydrant(g, -10.1, groundY, bd * 0.5 + 3.6, matRed, matMetalSilver);

    // Detailed parked Polish fire truck angled proudly outside bay #1!
    addParkedVehicle(g, 0xc42a2a, uniforms, -5.6, groundY, bd * 0.5 + 3.95, 0.72, 'firetruck');

    // Pair of low modern bollard lamps framing the apron front corners
    for (const bxL of [-10.7, 10.7]) {
      addBox(g, 0.16, 1.05, 0.16, matAnthracite, bxL, groundY + 0.52, 13.6);
      addBox(g, 0.18, 0.18, 0.18, matLampWarm, bxL, groundY + 1.08, 13.6);
    }

    root.add(g);
    collision.addRect(bx, bz, 10.0, 6.8);
    exclusions.push({ cx: 1276.4, cz: -272.0, radius: 18.0 });
  }

  // =====================================================================
  // 2. OSP MARKOWA 2 (Remiza Zachód / Cierpisz)
  //    Requested place pin: (-1328.9, -45.6). Positioned cleanly in the
  //    wedge between Road 54 and Road 831 at (-1328.0, -57.5), facing
  //    Road 54 (rotY = -0.592 rad) so it never blocks traffic or overlaps
  //    Agro-Mix (-1334.6, -49.0) or Bank Spółdzielczy (-1306.0, -52.3).
  // =====================================================================
  {
    const bx = -1328.0;
    const bz = -57.5;
    const rotY = -0.592;
    const bw = 12.0;
    const bd = 9.0;
    const wallH = 5.1;
    const roofRise = 2.75;
    const sample = sampleFootprint(terrain, bx, bz, 7.5, 8.5, 4);
    const groundY = sample.centerY + 0.12;
    const minY = sample.minY;

    const g = new THREE.Group();
    g.name = 'OSP_Markowa_2';
    g.position.set(bx, 0, bz);
    g.rotation.y = rotY;

    // Grounded concrete forecourt apron (z = -5.6 to +10.0, safely clear of Road 54 & 831)
    addGroundedBox(g, 13.8, groundY, minY, 15.6, matConcrete, 0, 2.2);
    addBox(g, 0.22, 0.14, 15.6, matConcreteDark, -6.82, groundY + 0.06, 2.2);
    addBox(g, 0.22, 0.14, 15.6, matConcreteDark, 6.82, groundY + 0.06, 2.2);

    // Subtle yellow bay markings in front of both bays
    const bay2Xs = [-2.5, 2.3];
    for (const lx of bay2Xs) {
      addBox(g, 0.14, 0.03, 4.4, matYellowStripe, lx - 1.72, groundY + 0.02, bd * 0.5 + 2.5);
      addBox(g, 0.14, 0.03, 4.4, matYellowStripe, lx + 1.72, groundY + 0.02, bd * 0.5 + 2.5);
    }

    // Grounded stone-grey plinth
    addGroundedBox(g, bw + 0.30, groundY + 0.58, minY, bd + 0.30, matStonePlinth, 0, 0);

    // Classic warm cream mineral plaster main volume
    addBox(g, bw, wallH, bd, matPlasterWarm, 0, groundY + wallH * 0.5, 0);

    // Red corner accent pilasters & subtle red eave frieze
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(g, 0.34, wallH, 0.26, matRedDark, sx * (bw * 0.5 - 0.1), groundY + wallH * 0.5, sz * (bd * 0.5 - 0.02));
      }
    }
    addBox(g, bw + 0.24, 0.34, bd + 0.22, matRed, 0, groundY + wallH - 0.18, 0);

    // Triangular gable walls closing left & right ends (+X / -X)
    addGableWallX(g, bd, roofRise, 0.24, matPlasterWarm, -bw * 0.5 + 0.12, groundY + wallH, 0);
    addGableWallX(g, bd, roofRise, 0.24, matPlasterWarm, bw * 0.5 - 0.12, groundY + wallH, 0);

    // Pitched red/burgundy metal gable roof (ridge along local X parallel to road)
    const roofGroup = new THREE.Group();
    roofGroup.rotation.y = Math.PI * 0.5;
    addGableRoof(roofGroup, bd, bw, roofRise, 0.52, 0.58, matRoofBurgundy, 0, groundY + wallH, 0, 0.16);
    g.add(roofGroup);
    // Ridge cap strip
    addBox(g, bw + 1.18, 0.16, 0.28, matAnthracite, 0, groundY + wallH + roofRise + 0.06, 0);

    // Small gable attic louver vents on left and right gable ends
    for (const side of [-1, 1]) {
      const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 12), matWhiteTrim);
      vent.rotation.z = Math.PI * 0.5;
      vent.position.set(side * (bw * 0.5 + 0.02), groundY + wallH + 1.05, 0);
      g.add(vent);
      const ventIn = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.14, 12), matRevealDark);
      ventIn.rotation.z = Math.PI * 0.5;
      ventIn.position.set(side * (bw * 0.5 + 0.04), groundY + wallH + 1.05, 0);
      g.add(ventIn);
    }

    // 2 Tall red garage doors with glazed upper panels
    for (let i = 0; i < bay2Xs.length; i++) {
      addSectionalGarageBay(
        g,
        3.2,
        3.8,
        String(i + 1),
        bayMats,
        uniforms,
        bay2Xs[i],
        groundY + 0.05,
        bd * 0.5 + 0.01,
        [0.72]
      );
    }

    // Overhanging burgundy metal canopy bar above the two garage doors
    addBox(g, 9.4, 0.16, 1.05, matRoofBurgundy, -0.1, groundY + 4.18, bd * 0.5 + 0.48, 0.12, 0, 0);
    for (const lx of bay2Xs) {
      addBox(g, 0.55, 0.08, 0.18, matLampWarm, lx, groundY + 4.02, bd * 0.5 + 0.55);
    }

    // "OSP MARKOWA 2" signboard centered beneath roof eave
    addSignBoard(
      g,
      'OSP MARKOWA 2',
      'REMIZA ZACHÓD',
      '#9b1f1f',
      '#f8f5ef',
      6.4,
      0.86,
      uniforms,
      -0.1,
      groundY + wallH - 0.16,
      bd * 0.5 + 0.24,
      0,
      true
    );

    // Side personnel door on left (-X) end + small awning + side & rear framed windows
    addBox(g, 0.18, 2.15, 1.08, matAnthracite, -bw * 0.5 - 0.02, groundY + 1.12, 1.8);
    addBox(g, 0.22, 0.12, 1.48, matRoofBurgundy, -bw * 0.5 - 0.45, groundY + 2.38, 1.8, 0, 0, 0.15);
    addFramedWindow(g, 1.25, 1.32, 0.14, matGlass, matWhiteTrim, -bw * 0.5 - 0.04, groundY + 2.45, -1.9, -Math.PI * 0.5);
    addFramedWindow(g, 1.25, 1.32, 0.14, matGlass, matWhiteTrim, bw * 0.5 + 0.04, groundY + 2.45, -1.8, Math.PI * 0.5);
    addFramedWindow(g, 1.25, 1.32, 0.14, matGlass, matWhiteTrim, bw * 0.5 + 0.04, groundY + 2.45, 1.8, Math.PI * 0.5);
    for (const wx of [-3.2, 0, 3.2]) {
      addFramedWindow(g, 1.25, 1.28, 0.14, matGlass, matWhiteTrim, wx, groundY + 2.55, -bd * 0.5 - 0.04, Math.PI);
    }

    // Brick/stone chimney at rear roof slope
    addChimney(g, 0.72, 2.15, 0.72, matStonePlinth, matAnthracite, 3.8, groundY + wallH + 1.2, -2.5);

    // Classic roof siren turret with bronze bell & Florian cross finial
    {
      const turretBaseY = groundY + wallH + roofRise - 0.35;
      addBox(g, 1.65, 1.15, 1.65, matWoodTurret, 0, turretBaseY + 0.52, 0);
      addBox(g, 1.82, 0.14, 1.82, matRedDark, 0, turretBaseY + 1.12, 0);
      // Open belfry corner posts
      for (const sx of [-0.62, 0.62]) {
        for (const sz of [-0.62, 0.62]) {
          addBox(g, 0.16, 1.25, 0.16, matRedDark, sx, turretBaseY + 1.80, sz);
        }
      }
      // Bronze alarm bell hanging inside turret
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.36, 0.54, 10), matBrass);
      bell.position.set(0, turretBaseY + 1.72, 0);
      g.add(bell);
      // Steep pyramidal burgundy turret roof
      const cap = new THREE.Mesh(new THREE.ConeGeometry(1.42, 1.45, 4), matRoofBurgundy);
      cap.rotation.y = Math.PI * 0.25;
      cap.position.set(0, turretBaseY + 3.12, 0);
      g.add(cap);
      // Cross finial on turret apex
      const crossY = turretBaseY + 3.82;
      addBox(g, 0.07, 0.78, 0.07, matBrass, 0, crossY + 0.34, 0);
      addBox(g, 0.46, 0.07, 0.07, matBrass, 0, crossY + 0.52, 0);
      // Small dual siren horn mounted at front turret eave
      const hornY = turretBaseY + 1.15;
      for (const dir of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.38, 8, 1, true), matMetalSilver);
        horn.rotation.z = dir * Math.PI * 0.5;
        horn.position.set(dir * 1.12, hornY, 0.35);
        g.add(horn);
      }
      // Subtle pulsing amber roof alert beacon beside siren turret
      const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), matBeaconAmber);
      b2.position.set(0, turretBaseY + 1.38, 0.96);
      g.add(b2);
    }

    // Flagpole & fire hydrant
    addFlagpole(g, 7.6, uniforms, 5.5, groundY, bd * 0.5 + 3.1);
    addFireHydrant(g, -5.8, groundY, bd * 0.5 + 3.2, matRed, matMetalSilver);

    // Parked red utility van cleanly parked along apron (length along X, clear of roads)
    addParkedVehicle(g, 0xb82424, uniforms, -1.8, groundY, bd * 0.5 + 3.45, Math.PI * 0.5 - 0.16, 'van');

    root.add(g);
    collision.addRect(bx, bz, 5.2, 4.3);
    exclusions.push({ cx: bx, cz: bz, radius: 13.0 });
  }

  // Subtle calm beacon pulse animation (day & night safe, no harsh flashing)
  const update = (_dt: number, elapsed: number): void => {
    const blueWave = 0.5 + 0.5 * Math.sin(elapsed * 2.6);
    const amberWave = 0.5 + 0.5 * Math.sin(elapsed * 2.6 + Math.PI);
    matBeaconBlue.uniforms.uColor.value.setRGB(
      0.04 + blueWave * 0.14,
      0.38 + blueWave * 0.54,
      0.88 + blueWave * 0.12
    );
    matBeaconBlue.uniforms.uOpacity.value = 0.65 + blueWave * 0.35;
    matBeaconAmber.uniforms.uColor.value.setRGB(
      0.62 + amberWave * 0.38,
      0.38 + amberWave * 0.38,
      0.06 + amberWave * 0.12
    );
    matBeaconAmber.uniforms.uOpacity.value = 0.60 + amberWave * 0.35;
  };

  return { group: root, exclusions, update };
}
