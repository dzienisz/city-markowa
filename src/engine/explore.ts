import * as THREE from 'three';
import { ViewMode } from '../types';
import { CollisionGrid } from './buildings';
import { EngineUniforms } from './light';
import { TerrainEngine } from './terrain';

const MAX_DT = 0.05;
const MOUSE_LOOK_SENS = 0.0042;
const BOUNDARY_WARN_COOLDOWN = 2.5;

const EUROPEAN_CAR_COLORS = [
  0xb2b9c0, // silver
  0x363b42, // charcoal
  0x2c3f56, // navy
  0xdbe0e5, // pearl white
  0x84373c, // muted red
  0x5a6875, // slate
  0x9f9585, // warm grey/champagne
  0x364a3e, // dark forest
];

function createSoftShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(12, 16, 20, 0.52)');
  grad.addColorStop(0.55, 'rgba(12, 16, 20, 0.22)');
  grad.addColorStop(1, 'rgba(12, 16, 20, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

function createHeadlightBeamTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 256, 0, 0);
  grad.addColorStop(0, 'rgba(255, 246, 210, 0.45)');
  grad.addColorStop(0.35, 'rgba(255, 242, 198, 0.20)');
  grad.addColorStop(1, 'rgba(255, 242, 198, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(46, 256);
  ctx.lineTo(82, 256);
  ctx.lineTo(124, 0);
  ctx.lineTo(4, 0);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeContactShadow(
  tex: THREE.Texture,
  w: number,
  l: number
): THREE.Mesh {
  const g = new THREE.PlaneGeometry(w, l);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.position.y = 0.04;
  return mesh;
}

function makeRoundedBoxMesh(
  w: number,
  h: number,
  d: number,
  r: number,
  mat: THREE.Material
): THREE.Mesh {
  const shape = new THREE.Shape();
  const hw = Math.max(0.01, w * 0.5 - r);
  const hh = Math.max(0.01, h * 0.5 - r);
  shape.moveTo(-hw, -hh - r);
  shape.lineTo(hw, -hh - r);
  shape.quadraticCurveTo(hw + r, -hh - r, hw + r, -hh);
  shape.lineTo(hw + r, hh);
  shape.quadraticCurveTo(hw + r, hh + r, hw, hh + r);
  shape.lineTo(-hw, hh + r);
  shape.quadraticCurveTo(-hw - r, hh + r, -hw - r, hh);
  shape.lineTo(-hw - r, -hh);
  shape.quadraticCurveTo(-hw - r, -hh - r, -hw, -hh - r);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, d - r * 0.8),
    bevelEnabled: true,
    bevelThickness: r * 0.4,
    bevelSize: r * 0.4,
    bevelSegments: 2,
  });
  geom.center();
  return new THREE.Mesh(geom, mat);
}

interface HikerRig {
  root: THREE.Group;
  body: THREE.Group;
  hipL: THREE.Group;
  hipR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
}

function buildHikerRig(shadowTex: THREE.Texture): HikerRig {
  const root = new THREE.Group();
  root.add(makeContactShadow(shadowTex, 1.1, 1.1));

  const body = new THREE.Group();
  root.add(body);

  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x3b5249, roughness: 0.78 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x2c333a, roughness: 0.85 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x45352b, roughness: 0.9 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xdfb89c, roughness: 0.65 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x362a22, roughness: 0.85 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0x7c5333, roughness: 0.82 });
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x222528, roughness: 0.9 });

  const makeLeg = (x: number): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(x, 0.86, 0);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.56, 4, 10), pantsMat);
    leg.position.set(0, -0.36, 0);
    hip.add(leg);
    const boot = makeRoundedBoxMesh(0.14, 0.11, 0.25, 0.025, bootMat);
    boot.position.set(0, -0.8, -0.04);
    hip.add(boot);
    body.add(hip);
    return hip;
  };
  const hipL = makeLeg(-0.11);
  const hipR = makeLeg(0.11);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.165, 0.34, 6, 12), jacketMat);
  torso.scale.set(1.12, 1.0, 0.78);
  torso.position.set(0, 1.13, 0);
  body.add(torso);

  const pack = makeRoundedBoxMesh(0.28, 0.38, 0.16, 0.04, packMat);
  pack.position.set(0, 1.17, 0.18);
  body.add(pack);
  const bedroll = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.3, 10),
    strapMat
  );
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 1.4, 0.18);
  body.add(bedroll);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.1, 10), skinMat);
  neck.position.set(0, 1.45, 0);
  body.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), skinMat);
  head.position.set(0, 1.59, -0.01);
  body.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.122, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  );
  hair.position.set(0, 1.61, 0.01);
  hair.rotation.x = 0.18;
  body.add(hair);

  const makeArm = (x: number): THREE.Group => {
    const shoulder = new THREE.Group();
    shoulder.position.set(x, 1.35, 0);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.42, 4, 8), jacketMat);
    arm.position.set(0, -0.25, 0);
    shoulder.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), skinMat);
    hand.position.set(0, -0.5, 0);
    shoulder.add(hand);
    body.add(shoulder);
    return shoulder;
  };
  const armL = makeArm(-0.235);
  const armR = makeArm(0.235);

  return { root, body, hipL, hipR, armL, armR };
}

interface BikeRig {
  root: THREE.Group;
  leanGroup: THREE.Group;
  frontFork: THREE.Group;
  wheelFront: THREE.Group;
  wheelRear: THREE.Group;
  crank: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  headlightMat: THREE.MeshBasicMaterial;
  taillightMat: THREE.MeshBasicMaterial;
}

function makeTube(
  a: THREE.Vector3,
  b: THREE.Vector3,
  r: number,
  mat: THREE.Material
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geom = new THREE.CylinderGeometry(r, r, len, 8);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

function makeBikeWheel(radius: number): THREE.Group {
  const g = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1d2024, roughness: 0.9 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xbcc4cc, metalness: 0.72, roughness: 0.32 });
  const tire = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.025, 0.028, 10, 24), tireMat);
  tire.rotation.y = Math.PI / 2;
  g.add(tire);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.048, 0.012, 6, 24), rimMat);
  rim.rotation.y = Math.PI / 2;
  g.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.09, 8), rimMat);
  hub.rotation.z = Math.PI / 2;
  g.add(hub);
  for (let i = 0; i < 6; i++) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, radius * 1.88, 4), rimMat);
    spoke.rotation.x = (i / 6) * Math.PI;
    g.add(spoke);
  }
  return g;
}

function buildBikeRig(shadowTex: THREE.Texture): BikeRig {
  const root = new THREE.Group();
  root.add(makeContactShadow(shadowTex, 0.95, 2.15));

  const leanGroup = new THREE.Group();
  root.add(leanGroup);

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x2f4b5e, metalness: 0.55, roughness: 0.35 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x4b535c, metalness: 0.65, roughness: 0.4 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.85 });
  const wheelR = 0.34;

  const rearAxle = new THREE.Vector3(0, wheelR, 0.54);
  const bb = new THREE.Vector3(0, 0.3, 0.08);
  const seatCluster = new THREE.Vector3(0, 0.8, 0.24);
  const headTop = new THREE.Vector3(0, 0.83, -0.34);
  const headBot = new THREE.Vector3(0, 0.68, -0.39);

  // Rear wheel
  const wheelRear = makeBikeWheel(wheelR);
  wheelRear.position.copy(rearAxle);
  leanGroup.add(wheelRear);

  // Frame triangles
  leanGroup.add(makeTube(bb, seatCluster, 0.022, frameMat));
  leanGroup.add(makeTube(bb, headBot, 0.024, frameMat));
  leanGroup.add(makeTube(seatCluster, headTop, 0.02, frameMat));
  leanGroup.add(makeTube(headBot, headTop, 0.024, frameMat));
  leanGroup.add(makeTube(bb, new THREE.Vector3(-0.045, rearAxle.y, rearAxle.z), 0.013, frameMat));
  leanGroup.add(makeTube(bb, new THREE.Vector3(0.045, rearAxle.y, rearAxle.z), 0.013, frameMat));
  leanGroup.add(makeTube(seatCluster, new THREE.Vector3(-0.045, rearAxle.y, rearAxle.z), 0.012, frameMat));
  leanGroup.add(makeTube(seatCluster, new THREE.Vector3(0.045, rearAxle.y, rearAxle.z), 0.012, frameMat));

  // Seatpost + saddle
  const seatTop = new THREE.Vector3(0, 0.96, 0.28);
  leanGroup.add(makeTube(seatCluster, seatTop, 0.014, metalMat));
  const saddle = makeRoundedBoxMesh(0.14, 0.05, 0.26, 0.02, seatMat);
  saddle.position.set(0, 0.98, 0.29);
  leanGroup.add(saddle);

  // Steering fork + front wheel + handlebars
  const frontFork = new THREE.Group();
  frontFork.position.set(0, 0.75, -0.365);
  leanGroup.add(frontFork);

  frontFork.add(
    makeTube(new THREE.Vector3(0, -0.05, -0.01), new THREE.Vector3(-0.05, -0.41, -0.17), 0.015, frameMat)
  );
  frontFork.add(
    makeTube(new THREE.Vector3(0, -0.05, -0.01), new THREE.Vector3(0.05, -0.41, -0.17), 0.015, frameMat)
  );
  frontFork.add(makeTube(new THREE.Vector3(0, 0.07, 0.01), new THREE.Vector3(0, 0.26, -0.01), 0.016, metalMat));
  const bar = makeTube(new THREE.Vector3(-0.3, 0.27, 0.01), new THREE.Vector3(0.3, 0.27, 0.01), 0.013, metalMat);
  frontFork.add(bar);

  const wheelFront = makeBikeWheel(wheelR);
  wheelFront.position.set(0, -0.41, -0.175);
  frontFork.add(wheelFront);

  // Headlight + taillight
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
  const headlight = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), headlightMat);
  headlight.position.set(0, 0.16, -0.08);
  frontFork.add(headlight);

  const taillightMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const taillight = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.025), taillightMat);
  taillight.position.set(0, 0.82, 0.68);
  leanGroup.add(taillight);

  // Crank
  const crank = new THREE.Group();
  crank.position.copy(bb);
  const chainring = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.012, 14), metalMat);
  chainring.rotation.z = Math.PI / 2;
  chainring.position.x = 0.055;
  crank.add(chainring);
  leanGroup.add(crank);

  // Rider
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x6b3a3a, roughness: 0.72 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x262d35, roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xdfb89c, roughness: 0.65 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0xe6e8eb, roughness: 0.35 });

  const riderTorso = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.34, 6, 10), jacketMat);
  riderTorso.scale.set(1.08, 1.0, 0.78);
  riderTorso.position.set(0, 1.24, 0.16);
  riderTorso.rotation.x = -0.58;
  leanGroup.add(riderTorso);

  const riderHead = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), skinMat);
  riderHead.position.set(0, 1.56, -0.05);
  leanGroup.add(riderHead);

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.125, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    helmetMat
  );
  helmet.position.set(0, 1.585, -0.045);
  helmet.rotation.x = -0.15;
  leanGroup.add(helmet);

  // Arms reaching forward to handlebars
  leanGroup.add(makeTube(new THREE.Vector3(-0.2, 1.4, 0.01), new THREE.Vector3(-0.25, 1.03, -0.34), 0.05, jacketMat));
  leanGroup.add(makeTube(new THREE.Vector3(0.2, 1.4, 0.01), new THREE.Vector3(0.25, 1.03, -0.34), 0.05, jacketMat));

  const makeRiderLeg = (x: number): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(x, 0.99, 0.25);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.42, 4, 8), pantsMat);
    thigh.position.set(0, -0.25, -0.08);
    thigh.rotation.x = 0.28;
    leg.add(thigh);
    leanGroup.add(leg);
    return leg;
  };
  const legL = makeRiderLeg(-0.13);
  const legR = makeRiderLeg(0.13);

  return { root, leanGroup, frontFork, wheelFront, wheelRear, crank, legL, legR, headlightMat, taillightMat };
}

interface HatchbackRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Mesh[];
  frontPivots: THREE.Group[];
  headlightMat: THREE.MeshBasicMaterial;
  taillightMat: THREE.MeshBasicMaterial;
  beamGroup: THREE.Group;
  beamMat: THREE.MeshBasicMaterial;
}

function createCarBodyGeometry(): THREE.BufferGeometry {
  // Smooth European compact hatchback side profile (local X = forward -Z -> mapped via rotation.y)
  // Shape built in (x = along car length, y = height): front is -X, rear is +X
  const s = new THREE.Shape();
  s.moveTo(-2.06, 0.26);
  s.quadraticCurveTo(-2.12, 0.46, -1.96, 0.68); // front bumper
  s.lineTo(-1.76, 0.78);
  s.quadraticCurveTo(-1.35, 0.87, -0.92, 0.92); // sculpted hood
  s.lineTo(-0.32, 1.38); // raked windshield
  s.quadraticCurveTo(-0.12, 1.47, 0.16, 1.47); // sleek roof arc
  s.lineTo(1.22, 1.44);
  s.quadraticCurveTo(1.62, 1.41, 1.84, 1.02); // hatch tailgate
  s.lineTo(2.04, 0.74);
  s.quadraticCurveTo(2.12, 0.48, 2.02, 0.26); // rear bumper
  s.lineTo(-2.06, 0.26);

  const g = new THREE.ExtrudeGeometry(s, {
    depth: 1.54,
    bevelEnabled: true,
    bevelThickness: 0.13,
    bevelSize: 0.06,
    bevelSegments: 3,
    curveSegments: 10,
  });
  // Center extrusion along Z, then rotate so car length aligns with Z (front = -Z)
  g.translate(0, 0, -0.77);
  g.rotateY(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

function createCarWheelGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.325, 0.325, 0.21, 16);
  g.rotateZ(Math.PI / 2);
  return g;
}

function createCarRimGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.205, 0.205, 0.225, 10);
  g.rotateZ(Math.PI / 2);
  return g;
}

let sharedCarBodyGeom: THREE.BufferGeometry | null = null;
let sharedCarWheelGeom: THREE.BufferGeometry | null = null;
let sharedCarRimGeom: THREE.BufferGeometry | null = null;
let sharedCarTireMat: THREE.MeshStandardMaterial | null = null;
let sharedCarRimMat: THREE.MeshStandardMaterial | null = null;
let sharedCarGlassMat: THREE.MeshStandardMaterial | null = null;
let sharedCarTrimMat: THREE.MeshStandardMaterial | null = null;
let sharedPlateMat: THREE.MeshStandardMaterial | null = null;

function ensureCarSharedAssets(): void {
  if (sharedCarBodyGeom) return;
  sharedCarBodyGeom = createCarBodyGeometry();
  sharedCarWheelGeom = createCarWheelGeometry();
  sharedCarRimGeom = createCarRimGeometry();
  sharedCarTireMat = new THREE.MeshStandardMaterial({ color: 0x181b1f, roughness: 0.92 });
  sharedCarRimMat = new THREE.MeshStandardMaterial({ color: 0xc2c9d1, metalness: 0.78, roughness: 0.26 });
  sharedCarGlassMat = new THREE.MeshStandardMaterial({
    color: 0x1e2c3a,
    metalness: 0.85,
    roughness: 0.14,
  });
  sharedCarTrimMat = new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.75 });
  sharedPlateMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45 });
}

function buildEuropeanHatchback(
  paintHex: number,
  shadowTex: THREE.Texture,
  beamTex: THREE.Texture,
  withNightBeam: boolean
): HatchbackRig {
  ensureCarSharedAssets();

  const root = new THREE.Group();
  root.add(makeContactShadow(shadowTex, 2.3, 4.75));

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMat = new THREE.MeshStandardMaterial({
    color: paintHex,
    metalness: 0.48,
    roughness: 0.34,
  });

  const body = new THREE.Mesh(sharedCarBodyGeom!, paintMat);
  bodyGroup.add(body);

  // Dark underbody skirt
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.14, 3.85), sharedCarTrimMat!);
  skirt.position.set(0, 0.26, 0);
  bodyGroup.add(skirt);

  // Tinted wrap-around cabin glass band
  const glassShape = new THREE.Shape();
  glassShape.moveTo(-0.92, 0.92);
  glassShape.lineTo(-0.34, 1.35);
  glassShape.lineTo(1.22, 1.35);
  glassShape.lineTo(1.74, 0.98);
  glassShape.lineTo(1.74, 0.92);
  glassShape.lineTo(-0.92, 0.92);
  const glassGeom = new THREE.ExtrudeGeometry(glassShape, { depth: 1.62, bevelEnabled: false });
  glassGeom.translate(0, 0, -0.81);
  glassGeom.rotateY(-Math.PI / 2);
  const glass = new THREE.Mesh(glassGeom, sharedCarGlassMat!);
  bodyGroup.add(glass);

  // Lower grille
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.19, 0.08), sharedCarTrimMat!);
  grille.position.set(0, 0.48, -2.09);
  bodyGroup.add(grille);

  // Side mirrors
  for (const sx of [-1, 1]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.15), paintMat);
    mirror.position.set(sx * 0.96, 0.94, -0.58);
    bodyGroup.add(mirror);
  }

  // License plates
  const plateF = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.12, 0.03), sharedPlateMat!);
  plateF.position.set(0, 0.36, -2.14);
  bodyGroup.add(plateF);
  const plateR = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.12, 0.03), sharedPlateMat!);
  plateR.position.set(0, 0.56, 2.09);
  bodyGroup.add(plateR);

  // Headlights (LED strips)
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xf8f4df });
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.08), headlightMat);
    hl.position.set(sx * 0.64, 0.65, -2.04);
    bodyGroup.add(hl);
  }

  // Taillights
  const taillightMat = new THREE.MeshBasicMaterial({ color: 0xa11d24 });
  for (const sx of [-1, 1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.08), taillightMat);
    tl.position.set(sx * 0.6, 0.78, 2.02);
    bodyGroup.add(tl);
  }

  // Wheels + steering pivots
  const wheelCoords: [number, number, boolean][] = [
    [-0.86, -1.32, true],
    [0.86, -1.32, true],
    [-0.86, 1.32, false],
    [0.86, 1.32, false],
  ];
  const wheels: THREE.Mesh[] = [];
  const frontPivots: THREE.Group[] = [];
  for (const [wx, wz, isFront] of wheelCoords) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, 0.325, wz);
    const tire = new THREE.Mesh(sharedCarWheelGeom!, sharedCarTireMat!);
    const rim = new THREE.Mesh(sharedCarRimGeom!, sharedCarRimMat!);
    tire.add(rim);
    pivot.add(tire);
    root.add(pivot);
    wheels.push(tire);
    if (isFront) frontPivots.push(pivot);
  }

  // Night headlight ground glow beam
  const beamGroup = new THREE.Group();
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  if (withNightBeam) {
    const beamGeom = new THREE.PlaneGeometry(4.6, 12.0);
    beamGeom.rotateX(-Math.PI / 2);
    const beamMesh = new THREE.Mesh(beamGeom, beamMat);
    beamMesh.position.set(0, 0.12, -8.1);
    beamGroup.add(beamMesh);
  }
  beamGroup.visible = false;
  root.add(beamGroup);

  return { root, bodyGroup, wheels, frontPivots, headlightMat, taillightMat, beamGroup, beamMat };
}

interface RoadPath {
  pts: [number, number][];
  cumLen: number[];
  totalLen: number;
}

interface TrafficAgent {
  rig: HatchbackRig;
  path: RoadPath;
  dist: number;
  dir: 1 | -1;
  speed: number;
  wheelAngle: number;
}

function stitchMainRoads(raw: [number, number][][]): RoadPath[] {
  const pool: [number, number][][] = raw
    .filter((p) => p.length >= 2)
    .map((p) => p.map(([x, z]): [number, number] => [x, z]));
  const chains: [number, number][][] = [];
  const SNAP = 14.0;

  while (pool.length > 0) {
    const chain = pool.shift()!;
    let extended = true;
    while (extended) {
      extended = false;
      const head = chain[0];
      const tail = chain[chain.length - 1];
      let bestIdx = -1;
      let bestMode: 'append' | 'appendRev' | 'prepend' | 'prependRev' = 'append';
      let bestD = SNAP;

      for (let i = 0; i < pool.length; i++) {
        const seg = pool[i];
        const s0 = seg[0];
        const s1 = seg[seg.length - 1];
        const dTail0 = Math.hypot(tail[0] - s0[0], tail[1] - s0[1]);
        if (dTail0 < bestD) { bestD = dTail0; bestIdx = i; bestMode = 'append'; }
        const dTail1 = Math.hypot(tail[0] - s1[0], tail[1] - s1[1]);
        if (dTail1 < bestD) { bestD = dTail1; bestIdx = i; bestMode = 'appendRev'; }
        const dHead1 = Math.hypot(head[0] - s1[0], head[1] - s1[1]);
        if (dHead1 < bestD) { bestD = dHead1; bestIdx = i; bestMode = 'prepend'; }
        const dHead0 = Math.hypot(head[0] - s0[0], head[1] - s0[1]);
        if (dHead0 < bestD) { bestD = dHead0; bestIdx = i; bestMode = 'prependRev'; }
      }

      if (bestIdx >= 0) {
        const seg = pool.splice(bestIdx, 1)[0];
        if (bestMode === 'append') {
          chain.push(...seg.slice(1));
        } else if (bestMode === 'appendRev') {
          chain.push(...seg.reverse().slice(1));
        } else if (bestMode === 'prepend') {
          chain.unshift(...seg.slice(0, -1));
        } else {
          chain.unshift(...seg.reverse().slice(0, -1));
        }
        extended = true;
      }
    }
    if (chain.length >= 2) chains.push(chain);
  }

  const paths: RoadPath[] = [];
  for (const pts of chains) {
    const cumLen: number[] = [0];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      cumLen.push(total);
    }
    if (total >= 60) {
      paths.push({ pts, cumLen, totalLen: total });
    }
  }
  paths.sort((a, b) => b.totalLen - a.totalLen);
  return paths;
}

function samplePath(path: RoadPath, s: number): { x: number; z: number; tx: number; tz: number } {
  const clamped = THREE.MathUtils.clamp(s, 0, path.totalLen);
  const cum = path.cumLen;
  let lo = 0;
  let hi = cum.length - 2;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid + 1] < clamped) lo = mid + 1;
    else hi = mid;
  }
  const segLen = Math.max(0.001, cum[lo + 1] - cum[lo]);
  const t = (clamped - cum[lo]) / segLen;
  const [ax, az] = path.pts[lo];
  const [bx, bz] = path.pts[lo + 1];
  const dx = bx - ax;
  const dz = bz - az;
  const dl = Math.hypot(dx, dz) || 1;
  return {
    x: ax + dx * t,
    z: az + dz * t,
    tx: dx / dl,
    tz: dz / dl,
  };
}

class TrafficSystem {
  public readonly group = new THREE.Group();
  private readonly terrain: TerrainEngine;
  private readonly uniforms: EngineUniforms;
  private readonly agents: TrafficAgent[] = [];

  constructor(
    mainRoads: [number, number][][],
    terrain: TerrainEngine,
    uniforms: EngineUniforms,
    shadowTex: THREE.Texture,
    beamTex: THREE.Texture
  ) {
    this.terrain = terrain;
    this.uniforms = uniforms;

    const paths = stitchMainRoads(mainRoads);
    if (paths.length === 0) return;

    const totalRoadLen = paths.reduce((acc, p) => acc + p.totalLen, 0);
    const carCount = 18;

    for (let i = 0; i < carCount; i++) {
      // Distribute cars proportionally along stitched DW 881 segments
      let pick = ((i + 0.35) / carCount) * totalRoadLen;
      let chosen = paths[0];
      for (const p of paths) {
        if (pick <= p.totalLen) {
          chosen = p;
          break;
        }
        pick -= p.totalLen;
      }

      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const color = EUROPEAN_CAR_COLORS[i % EUROPEAN_CAR_COLORS.length];
      const rig = buildEuropeanHatchback(color, shadowTex, beamTex, true);
      this.group.add(rig.root);

      const speed = 9.8 + ((i * 3.17) % 4.6);
      this.agents.push({
        rig,
        path: chosen,
        dist: Math.min(chosen.totalLen - 2, Math.max(2, pick)),
        dir,
        speed,
        wheelAngle: 0,
      });
    }

    this.update(0);
  }

  public update(dt: number): void {
    const night = this.uniforms.uNight.value;
    const lightsOn = night > 0.1;
    const headCol = lightsOn ? 0xfff8d6 : 0xdde3e8;
    const tailCol = lightsOn ? 0xff2b2b : 0x8d1d22;
    const beamOpacity = lightsOn ? Math.min(0.65, (night - 0.1) * 0.9) : 0;

    for (const a of this.agents) {
      a.dist += a.dir * a.speed * dt;
      if (a.dist > a.path.totalLen - 2) {
        a.dist = 2;
      } else if (a.dist < 2) {
        a.dist = a.path.totalLen - 2;
      }

      const cur = samplePath(a.path, a.dist);
      const ahead = samplePath(a.path, a.dist + a.dir * 4.0);
      const dirX = cur.tx * a.dir;
      const dirZ = cur.tz * a.dir;
      const smoothTx = (cur.tx + ahead.tx) * 0.5 * a.dir;
      const smoothTz = (cur.tz + ahead.tz) * 0.5 * a.dir;
      const sLen = Math.hypot(smoothTx, smoothTz) || 1;
      const fx = smoothTx / sLen;
      const fz = smoothTz / sLen;

      // Right-hand lane offset in Poland: (-dirZ, dirX)
      const rightX = -dirZ;
      const rightZ = dirX;
      const laneOffset = 1.9;
      const x = cur.x + rightX * laneOffset;
      const z = cur.z + rightZ * laneOffset;

      const y = this.terrain.getHeightAt(x, z);
      const yFront = this.terrain.getHeightAt(x + fx * 1.4, z + fz * 1.4);
      const yRear = this.terrain.getHeightAt(x - fx * 1.4, z - fz * 1.4);
      const pitch = Math.atan2(yFront - yRear, 2.8);

      // Front of model is local -Z -> yaw satisfies (-sin(yaw), -cos(yaw)) = (fx, fz)
      const yaw = Math.atan2(-fx, -fz);

      a.rig.root.position.set(x, y, z);
      a.rig.root.rotation.order = 'YXZ';
      a.rig.root.rotation.set(pitch, yaw, 0);

      a.wheelAngle += (a.speed * dt) / 0.325;
      for (const w of a.rig.wheels) w.rotation.x = -a.wheelAngle;

      a.rig.headlightMat.color.setHex(headCol);
      a.rig.taillightMat.color.setHex(tailCol);
      a.rig.beamGroup.visible = lightsOn;
      a.rig.beamMat.opacity = beamOpacity;
    }
  }
}

export class ExploreController {
  public readonly group = new THREE.Group();
  public readonly position = new THREE.Vector3();
  public yaw = 0;
  public pitch = -0.14;
  public isFirstPerson = false;
  public mode: ViewMode = 'orbit';

  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;
  private readonly terrain: TerrainEngine;
  private readonly collision: CollisionGrid;
  private readonly uniforms: EngineUniforms;
  private readonly onBoundaryHit?: () => void;

  private readonly hiker: HikerRig;
  private readonly bike: BikeRig;
  private readonly car: HatchbackRig;
  private readonly traffic: TrafficSystem;

  private readonly keys = new Set<string>();
  private virtualForward = 0;
  private virtualRight = 0;
  private virtualAscend = 0;
  private inputLocked = false;
  private draggingLook = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  private speed = 0;
  private velX = 0;
  private velY = 0;
  private velZ = 0;
  private steerAngle = 0;
  private wheelPhase = 0;
  private walkPhase = 0;
  private lastBoundaryWarn = -10;
  private sprinting = false;
  private movingOnGround = false;

  private readonly onKeyDown: (e: KeyboardEvent) => void;
  private readonly onKeyUp: (e: KeyboardEvent) => void;
  private readonly onMouseDown: (e: MouseEvent) => void;
  private readonly onMouseMove: (e: MouseEvent) => void;
  private readonly onMouseUp: () => void;
  private readonly onBlur: () => void;
  private readonly onVisibilityChange: () => void;

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    terrain: TerrainEngine,
    collision: CollisionGrid,
    mainRoads: [number, number][][],
    uniforms: EngineUniforms,
    onBoundaryHit?: () => void
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.terrain = terrain;
    this.collision = collision;
    this.uniforms = uniforms;
    this.onBoundaryHit = onBoundaryHit;

    const shadowTex = createSoftShadowTexture();
    const beamTex = createHeadlightBeamTexture();

    this.hiker = buildHikerRig(shadowTex);
    this.bike = buildBikeRig(shadowTex);
    this.car = buildEuropeanHatchback(0x3e5468, shadowTex, beamTex, true);
    this.traffic = new TrafficSystem(mainRoads, terrain, uniforms, shadowTex, beamTex);

    this.hiker.root.visible = false;
    this.bike.root.visible = false;
    this.car.root.visible = false;

    this.group.add(this.hiker.root);
    this.group.add(this.bike.root);
    this.group.add(this.car.root);
    this.group.add(this.traffic.group);
    scene.add(this.group);

    this.position.set(0, this.terrain.getWalkableHeightAt(0, 0), 0);

    this.onKeyDown = (e: KeyboardEvent) => {
      if (this.inputLocked || this.mode === 'orbit') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'KeyV' && !e.repeat && this.mode !== 'fly') {
        this.toggleFirstPerson();
        return;
      }
      this.keys.add(e.code);
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        e.preventDefault();
      }
    };

    this.onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    this.onMouseDown = (e: MouseEvent) => {
      if (this.inputLocked || this.mode === 'orbit') return;
      if (e.button === 0 || e.button === 2) {
        this.draggingLook = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }
    };

    this.onMouseMove = (e: MouseEvent) => {
      if (this.inputLocked || this.mode === 'orbit') return;
      let dx = 0;
      let dy = 0;
      if (document.pointerLockElement === this.domElement) {
        dx = e.movementX;
        dy = e.movementY;
      } else if (this.draggingLook) {
        dx = e.clientX - this.lastMouseX;
        dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      } else {
        return;
      }
      this.yaw -= dx * MOUSE_LOOK_SENS;
      const minPitch = this.mode === 'fly' ? -1.25 : -0.78;
      const maxPitch = this.mode === 'fly' ? 1.15 : 0.52;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * MOUSE_LOOK_SENS, minPitch, maxPitch);
    };

    this.onMouseUp = () => {
      this.draggingLook = false;
    };

    this.onBlur = () => {
      this.clearAllInputs();
    };

    this.onVisibilityChange = () => {
      if (document.hidden) {
        this.clearAllInputs();
      }
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.domElement.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private clearAllInputs(): void {
    this.keys.clear();
    this.draggingLook = false;
    this.virtualForward = 0;
    this.virtualRight = 0;
    this.virtualAscend = 0;
    this.sprinting = false;
  }

  public setMode(mode: ViewMode, focusX?: number, focusZ?: number): void {
    this.mode = mode;
    this.clearAllInputs();
    this.speed = 0;
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.steerAngle = 0;
    this.movingOnGround = false;

    if (mode !== 'orbit' && focusX !== undefined && focusZ !== undefined) {
      this.teleportTo(focusX, focusZ);
    } else if (mode === 'fly') {
      const ground = this.terrain.getHeightAt(this.position.x, this.position.z);
      if (this.position.y < ground + 18) {
        this.position.y = ground + 34;
      }
      this.pitch = -0.22;
    } else if (mode !== 'orbit') {
      this.position.y = this.terrain.getWalkableHeightAt(this.position.x, this.position.z);
      this.pitch = -0.14;
    }

    this.syncModelVisibility();
  }

  private syncModelVisibility(): void {
    const showBody = this.mode !== 'orbit' && this.mode !== 'fly' && !this.isFirstPerson;
    this.hiker.root.visible = showBody && this.mode === 'walk';
    this.bike.root.visible = showBody && this.mode === 'bike';
    this.car.root.visible = showBody && this.mode === 'car';
  }

  public setInputLocked(locked: boolean): void {
    this.inputLocked = locked;
    if (locked) {
      this.clearAllInputs();
    }
  }

  public setVirtualInput(forward: number, right: number, ascend: number): void {
    this.virtualForward = THREE.MathUtils.clamp(forward, -1, 1);
    this.virtualRight = THREE.MathUtils.clamp(right, -1, 1);
    this.virtualAscend = THREE.MathUtils.clamp(ascend, -1, 1);
  }

  public toggleFirstPerson(): boolean {
    this.isFirstPerson = !this.isFirstPerson;
    this.syncModelVisibility();
    return this.isFirstPerson;
  }

  public teleportTo(x: number, z: number, yaw?: number): void {
    const clamped = this.terrain.clampToMarkowa(x, z, 6.0);
    const resolved =
      this.mode === 'fly'
        ? { x: clamped.x, z: clamped.z }
        : this.collision.resolveCircle(clamped.x, clamped.z, 0.8);
    const gy = this.terrain.getWalkableHeightAt(resolved.x, resolved.z);
    this.position.set(
      resolved.x,
      this.mode === 'fly' ? Math.max(gy + 34, this.position.y) : gy,
      resolved.z
    );
    if (yaw !== undefined) {
      this.yaw = yaw;
    }
    this.speed = 0;
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
  }

  public getSpeedKmh(): number {
    return Math.abs(this.speed) * 3.6;
  }

  public isMovingOnGround(): boolean {
    return this.movingOnGround;
  }

  public isSprinting(): boolean {
    return this.sprinting;
  }

  private notifyBoundary(elapsed: number): void {
    if (this.onBoundaryHit && elapsed - this.lastBoundaryWarn > BOUNDARY_WARN_COOLDOWN) {
      this.lastBoundaryWarn = elapsed;
      this.onBoundaryHit();
    }
  }

  private readInputs(): { fwd: number; right: number; ascend: number; sprint: boolean } {
    if (this.inputLocked) {
      return { fwd: 0, right: 0, ascend: 0, sprint: false };
    }
    let fwd = this.virtualForward;
    let right = this.virtualRight;
    let ascend = this.virtualAscend;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwd -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) right += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) right -= 1;
    if (this.keys.has('Space')) ascend += 1;
    if (this.keys.has('KeyC') || this.keys.has('ControlLeft')) ascend -= 1;
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    return {
      fwd: THREE.MathUtils.clamp(fwd, -1, 1),
      right: THREE.MathUtils.clamp(right, -1, 1),
      ascend: THREE.MathUtils.clamp(ascend, -1, 1),
      sprint,
    };
  }

  private updatePlayerLights(braking: boolean): void {
    const night = this.uniforms.uNight.value;
    const lightsOn = night > 0.1;
    this.bike.headlightMat.color.setHex(lightsOn ? 0xfff8d6 : 0xe5e7eb);
    this.bike.taillightMat.color.setHex(lightsOn ? 0xff2b2b : 0xb91c1c);

    this.car.headlightMat.color.setHex(lightsOn ? 0xfff8d6 : 0xdde3e8);
    if (braking) {
      this.car.taillightMat.color.setHex(0xff1e1e);
    } else {
      this.car.taillightMat.color.setHex(lightsOn ? 0xe11d48 : 0x8d1d22);
    }
    this.car.beamGroup.visible = lightsOn && this.car.root.visible;
    this.car.beamMat.opacity = lightsOn ? Math.min(0.75, (night - 0.1) * 1.0) : 0;
  }

  public update(dt: number, elapsed: number): void {
    const cDt = Math.min(Math.max(dt, 0), MAX_DT);

    // Always cruise live DW 881 traffic even from orbit view
    this.traffic.update(cDt);

    if (this.mode === 'orbit') {
      return;
    }

    const inp = this.readInputs();
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    if (this.mode === 'fly') {
      const targetSpd = inp.sprint ? 82 : 26;
      const moveX = fwdX * inp.fwd + rightX * inp.right;
      const moveZ = fwdZ * inp.fwd + rightZ * inp.right;
      const hLen = Math.hypot(moveX, moveZ);
      const nx = hLen > 1 ? moveX / hLen : moveX;
      const nz = hLen > 1 ? moveZ / hLen : moveZ;

      const damp = 1 - Math.exp(-6.5 * cDt);
      this.velX += (nx * targetSpd - this.velX) * damp;
      this.velZ += (nz * targetSpd - this.velZ) * damp;
      this.velY += (inp.ascend * targetSpd * 0.72 - this.velY) * damp;

      const rawX = this.position.x + this.velX * cDt;
      const rawZ = this.position.z + this.velZ * cDt;
      const clamped = this.terrain.clampToMarkowa(rawX, rawZ, 6.0);
      if (clamped.hitBoundary) this.notifyBoundary(elapsed);

      const minY = this.terrain.getHeightAt(clamped.x, clamped.z) + 2.2;
      const maxY = 720;
      this.position.set(
        clamped.x,
        THREE.MathUtils.clamp(this.position.y + this.velY * cDt, minY, maxY),
        clamped.z
      );

      this.speed = Math.hypot(this.velX, this.velY, this.velZ);
      this.sprinting = inp.sprint && this.speed > 4;
      this.movingOnGround = false;

      this.camera.position.copy(this.position);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set(this.pitch, this.yaw, 0);
      return;
    }

    if (this.mode === 'walk') {
      const moveX = fwdX * inp.fwd + rightX * inp.right;
      const moveZ = fwdZ * inp.fwd + rightZ * inp.right;
      const mag = Math.hypot(moveX, moveZ);
      const moving = mag > 0.04;
      const maxSpd = inp.sprint ? 7.4 : 3.9;
      const targetSpd = moving ? maxSpd * Math.min(1, mag) : 0;
      this.speed += (targetSpd - this.speed) * (1 - Math.exp(-10 * cDt));
      this.sprinting = moving && inp.sprint;
      this.movingOnGround = this.speed > 0.35;

      let nextX = this.position.x;
      let nextZ = this.position.z;
      if (moving) {
        nextX += (moveX / mag) * this.speed * cDt;
        nextZ += (moveZ / mag) * this.speed * cDt;
      }

      const resolved = this.collision.resolveCircle(nextX, nextZ, 0.55);
      const clamped = this.terrain.clampToMarkowa(resolved.x, resolved.z, 5.0);
      if (clamped.hitBoundary) this.notifyBoundary(elapsed);

      const y = this.terrain.getWalkableHeightAt(clamped.x, clamped.z);
      this.position.set(clamped.x, y, clamped.z);

      // Animate hiker limbs
      const strideRate = this.sprinting ? 11.5 : 7.8;
      if (this.movingOnGround) {
        this.walkPhase += cDt * strideRate;
      }
      const swing = this.movingOnGround ? Math.sin(this.walkPhase) * (this.sprinting ? 0.72 : 0.48) : 0;
      this.hiker.hipL.rotation.x = swing;
      this.hiker.hipR.rotation.x = -swing;
      this.hiker.armL.rotation.x = -swing * 0.78;
      this.hiker.armR.rotation.x = swing * 0.78;
      this.hiker.body.position.y = this.movingOnGround ? Math.abs(Math.sin(this.walkPhase)) * 0.05 : Math.sin(elapsed * 2.1) * 0.012;

      this.hiker.root.position.copy(this.position);
      this.hiker.root.rotation.order = 'YXZ';
      this.hiker.root.rotation.set(0, this.yaw, 0);

      this.applyGroundCamera(fwdX, fwdZ, 1.62, 4.8, 2.35, 1.35);
      return;
    }

    if (this.mode === 'bike') {
      const maxSpd = inp.sprint ? 14.5 : 9.6;
      const targetSpd = inp.fwd * maxSpd;
      const accel = inp.fwd === 0 ? 4.2 : 6.2;
      this.speed += (targetSpd - this.speed) * (1 - Math.exp(-accel * cDt));
      if (Math.abs(this.speed) < 0.06 && inp.fwd === 0) this.speed = 0;

      const targetSteer = -inp.right * 0.48;
      this.steerAngle += (targetSteer - this.steerAngle) * (1 - Math.exp(-10 * cDt));
      const steerFactor = Math.abs(this.speed) > 0.25 ? Math.sign(this.speed) * Math.min(1, Math.abs(this.speed) / 3.5) : 0.35 * (inp.right !== 0 ? 1 : 0);
      if (Math.abs(inp.right) > 0.01) {
        this.yaw += this.steerAngle * (2.6 * steerFactor) * cDt;
      }

      const bFx = -Math.sin(this.yaw);
      const bFz = -Math.cos(this.yaw);
      const rawX = this.position.x + bFx * this.speed * cDt;
      const rawZ = this.position.z + bFz * this.speed * cDt;
      const resolved = this.collision.resolveCircle(rawX, rawZ, 0.85);
      const clamped = this.terrain.clampToMarkowa(resolved.x, resolved.z, 5.0);
      if (clamped.hitBoundary) this.notifyBoundary(elapsed);

      const y = this.terrain.getWalkableHeightAt(clamped.x, clamped.z);
      const yF = this.terrain.getWalkableHeightAt(clamped.x + bFx * 0.65, clamped.z + bFz * 0.65);
      const yR = this.terrain.getWalkableHeightAt(clamped.x - bFx * 0.65, clamped.z - bFz * 0.65);
      const slopePitch = Math.atan2(yF - yR, 1.3);

      this.position.set(clamped.x, y, clamped.z);
      this.sprinting = inp.sprint && Math.abs(this.speed) > 5;
      this.movingOnGround = Math.abs(this.speed) > 0.35;

      this.wheelPhase += (this.speed * cDt) / 0.34;
      this.bike.wheelFront.rotation.x = -this.wheelPhase;
      this.bike.wheelRear.rotation.x = -this.wheelPhase;
      this.bike.crank.rotation.x = -this.wheelPhase * 0.6;
      this.bike.legL.rotation.x = Math.sin(this.wheelPhase * 0.6) * 0.38;
      this.bike.legR.rotation.x = -Math.sin(this.wheelPhase * 0.6) * 0.38;
      this.bike.frontFork.rotation.y = this.steerAngle * 0.85;

      const leanTarget = THREE.MathUtils.clamp(this.steerAngle * Math.min(1, Math.abs(this.speed) / 9) * 0.55, -0.26, 0.26);
      this.bike.leanGroup.rotation.z += (leanTarget - this.bike.leanGroup.rotation.z) * (1 - Math.exp(-8 * cDt));

      this.bike.root.position.copy(this.position);
      this.bike.root.rotation.order = 'YXZ';
      this.bike.root.rotation.set(slopePitch, this.yaw, 0);

      this.updatePlayerLights(inp.fwd < -0.1 && this.speed > 0.8);
      this.applyGroundCamera(bFx, bFz, 1.56, 6.2, 2.8, 1.25);
      return;
    }

    // Car mode: sleek European compact hatchback with 4-wheel terrain pitch & roll
    const maxFwd = inp.sprint ? 26.0 : 16.5;
    const maxRev = -7.5;
    const braking = (inp.fwd < -0.1 && this.speed > 0.8) || (inp.fwd > 0.1 && this.speed < -0.8);

    if (inp.fwd > 0.05) {
      const rate = braking ? 20.0 : inp.sprint ? 11.5 : 8.0;
      this.speed = Math.min(maxFwd, this.speed + rate * inp.fwd * cDt);
    } else if (inp.fwd < -0.05) {
      const rate = braking ? 22.0 : 6.2;
      this.speed = Math.max(maxRev, this.speed + rate * inp.fwd * cDt);
    } else {
      // Natural rolling drag
      this.speed *= Math.exp(-2.4 * cDt);
      if (Math.abs(this.speed) < 0.08) this.speed = 0;
    }

    const targetSteer = -inp.right * 0.52;
    this.steerAngle += (targetSteer - this.steerAngle) * (1 - Math.exp(-9 * cDt));
    if (Math.abs(this.speed) > 0.15) {
      const speedTurnScale = THREE.MathUtils.clamp(Math.abs(this.speed) / 4.2, 0.28, 1.0);
      this.yaw += this.steerAngle * 2.15 * speedTurnScale * Math.sign(this.speed) * cDt;
    }

    const cFx = -Math.sin(this.yaw);
    const cFz = -Math.cos(this.yaw);
    const cRx = Math.cos(this.yaw);
    const cRz = -Math.sin(this.yaw);

    const rawX = this.position.x + cFx * this.speed * cDt;
    const rawZ = this.position.z + cFz * this.speed * cDt;
    const resolved = this.collision.resolveCircle(rawX, rawZ, 1.55);
    const clamped = this.terrain.clampToMarkowa(resolved.x, resolved.z, 6.0);
    if (clamped.hitBoundary) this.notifyBoundary(elapsed);

    // 4-wheel terrain sampling for realistic pitch & roll
    const hw = 0.86;
    const hl = 1.32;
    const yFL = this.terrain.getWalkableHeightAt(clamped.x + cFx * hl - cRx * hw, clamped.z + cFz * hl - cRz * hw);
    const yFR = this.terrain.getWalkableHeightAt(clamped.x + cFx * hl + cRx * hw, clamped.z + cFz * hl + cRz * hw);
    const yRL = this.terrain.getWalkableHeightAt(clamped.x - cFx * hl - cRx * hw, clamped.z - cFz * hl - cRz * hw);
    const yRR = this.terrain.getWalkableHeightAt(clamped.x - cFx * hl + cRx * hw, clamped.z - cFz * hl + cRz * hw);
    const yAvg = (yFL + yFR + yRL + yRR) * 0.25;
    const carPitch = Math.atan2((yFL + yFR) * 0.5 - (yRL + yRR) * 0.5, hl * 2);
    const carRoll = Math.atan2((yFR + yRR) * 0.5 - (yFL + yRL) * 0.5, hw * 2);

    this.position.set(clamped.x, yAvg, clamped.z);
    this.sprinting = inp.sprint && Math.abs(this.speed) > 8;
    this.movingOnGround = Math.abs(this.speed) > 0.35;

    this.wheelPhase += (this.speed * cDt) / 0.325;
    for (const w of this.car.wheels) w.rotation.x = -this.wheelPhase;
    for (const p of this.car.frontPivots) p.rotation.y = this.steerAngle * 0.8;

    this.car.root.position.copy(this.position);
    this.car.root.rotation.order = 'YXZ';
    this.car.root.rotation.set(carPitch, this.yaw, carRoll);

    this.updatePlayerLights(braking);
    this.applyGroundCamera(cFx, cFz, 1.32, 9.2, 3.65, 1.2);
  }

  private applyGroundCamera(
    fwdX: number,
    fwdZ: number,
    eyeHeight: number,
    followDist: number,
    followHeight: number,
    lookTargetHeight: number
  ): void {
    if (this.isFirstPerson) {
      this.camera.position.set(this.position.x, this.position.y + eyeHeight, this.position.z);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set(this.pitch, this.yaw, 0);
      return;
    }

    const pitchOffset = -this.pitch * followDist * 0.65;
    const camX = this.position.x - fwdX * followDist;
    const camZ = this.position.z - fwdZ * followDist;
    const camGround = this.terrain.getHeightAt(camX, camZ);
    const camY = Math.max(camGround + 1.6, this.position.y + followHeight + pitchOffset);

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(
      this.position.x + fwdX * 3.5,
      this.position.y + lookTargetHeight,
      this.position.z + fwdZ * 3.5
    );
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }
}
