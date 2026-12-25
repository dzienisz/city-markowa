import * as THREE from 'three';
import { createNearMaterial, nearVertex } from '../shaders';
import {
  ModelBuildResult,
  ModelContext,
  ModelExclusion,
  addBox,
  addFenceSegment,
  addFlagpole,
  addGableRoof,
  addGableWallZ,
  addSignBoard,
  createCanvasTex,
  makeTriGeom,
  pushQuadVerts,
  sampleFootprint,
} from './shared';

interface CandleFlame {
  mesh: THREE.Mesh;
  baseY: number;
  phase: number;
  baseScale: number;
}

/**
 * Wraps `createNearMaterial` with `#ifdef USE_INSTANCING` support so
 * `THREE.InstancedMesh` batches inherit the exact `nearFragment` shading,
 * shadows, fog, rain, and night response while transforming each instance.
 */
function createInstancedNearMaterial(
  kind: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7,
  colorHex: string | number,
  uniforms: ModelContext['uniforms'],
  opts: {
    opacity?: number;
    doubleSide?: boolean;
    map?: THREE.Texture | null;
    emitNight?: number;
  } = {}
): THREE.ShaderMaterial {
  const mat = createNearMaterial(kind, colorHex, uniforms, opts);
  mat.vertexShader = nearVertex
    .replace(
      'vec4 wp = modelMatrix * vec4(position, 1.0);',
      `#ifdef USE_INSTANCING
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
#else
  vec4 wp = modelMatrix * vec4(position, 1.0);
#endif`
    )
    .replace(
      'vNorm = normalize(mat3(modelMatrix) * normal);',
      `#ifdef USE_INSTANCING
  vNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
#else
  vNorm = normalize(mat3(modelMatrix) * normal);
#endif`
    );
  mat.needsUpdate = true;
  return mat;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function addCross(
  parent: THREE.Object3D,
  mat: THREE.Material,
  x: number,
  baseY: number,
  z: number,
  height: number,
  armSpan: number,
  thickness: number
): void {
  addBox(parent, thickness, height, thickness, mat, x, baseY + height * 0.5, z);
  addBox(parent, armSpan, thickness * 0.92, thickness * 0.92, mat, x, baseY + height * 0.72, z);
}

function addDeepStoneWall(
  parent: THREE.Object3D,
  terrain: ModelContext['terrain'],
  originX: number,
  originZ: number,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  height: number,
  thickness: number,
  deepBot: number,
  matWall: THREE.Material,
  matCap: THREE.Material,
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
    const sLen = Math.hypot(bx - ax, bz - az) + 0.1;
    const ya = terrain.getHeightAt(originX + ax, originZ + az);
    const yb = terrain.getHeightAt(originX + bx, originZ + bz);
    const yTop = Math.max(ya, yb) + height;
    const totalH = yTop - deepBot;
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;

    const wall = new THREE.Mesh(new THREE.BoxGeometry(thickness, totalH, sLen), matWall);
    wall.position.set(mx, deepBot + totalH * 0.5, mz);
    wall.rotation.y = yaw;
    parent.add(wall);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(thickness + 0.14, 0.14, sLen + 0.04), matCap);
    cap.position.set(mx, yTop + 0.05, mz);
    cap.rotation.y = yaw;
    parent.add(cap);
  }
}

function addCandleUnit(
  parent: THREE.Object3D,
  flames: CandleFlame[],
  matGlass: THREE.Material,
  matCap: THREE.Material,
  matFlame: THREE.Material,
  x: number,
  y: number,
  z: number,
  phase: number,
  scale = 1.0
): void {
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08 * scale, 0.072 * scale, 0.24 * scale, 8),
    matGlass
  );
  glass.position.set(x, y + 0.12 * scale, z);
  parent.add(glass);

  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085 * scale, 0.085 * scale, 0.04 * scale, 8),
    matCap
  );
  cap.position.set(x, y + 0.25 * scale, z);
  parent.add(cap);

  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.048 * scale, 0.13 * scale, 7),
    matFlame
  );
  const baseY = y + 0.14 * scale;
  flame.position.set(x, baseY, z);
  parent.add(flame);

  flames.push({ mesh: flame, baseY, phase, baseScale: scale });
}

/* -------------------------------------------------------------------------- */
/* 1. Muzeum Polaków Ratujących Żydów im. Rodziny Ulmów (Nizio Design)        */
/* -------------------------------------------------------------------------- */
function buildUlmaMuseum(
  parent: THREE.Group,
  lx: number,
  lz: number,
  ctx: ModelContext
): void {
  const { terrain, collision, uniforms } = ctx;
  const g = new THREE.Group();
  g.position.set(lx, 0, lz);
  parent.add(g);

  // Full 44 × 34 m architectural concrete Memory Plaza centered at local (2.0, 3.0)
  const pCX = 2.0;
  const pCZ = 3.0;
  const pW = 44.0;
  const pD = 34.0;
  const fp = sampleFootprint(terrain, lx + pCX, lz + pCZ, pW * 0.5 + 2.0, pD * 0.5 + 2.0, 5);
  const plazaTopY = Math.max(fp.centerY + 0.94, fp.maxY + 0.32);
  const skirtBot = fp.minY - 4.0;
  const plazaH = plazaTopY - skirtBot;

  // Materials — pure createNearMaterial only
  const plazaSlabTex = createCanvasTex(512, 512, (c, w, h) => {
    c.fillStyle = '#c4c5c0';
    c.fillRect(0, 0, w, h);
    // Subtle mottled architectural concrete grain
    const rng = seededRand(4011);
    for (let i = 0; i < 3200; i++) {
      const px = rng() * w;
      const py = rng() * h;
      const r = 1 + rng() * 3.5;
      c.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(60,64,68,0.05)';
      c.fillRect(px, py, r, r);
    }
    // Crisp large-format plaza expansion joints
    c.strokeStyle = 'rgba(72,76,80,0.22)';
    c.lineWidth = 2;
    for (let k = 1; k < 4; k++) {
      const p = (k * w) / 4;
      c.beginPath();
      c.moveTo(p, 0);
      c.lineTo(p, h);
      c.stroke();
      c.beginPath();
      c.moveTo(0, p);
      c.lineTo(w, p);
      c.stroke();
    }
  });
  plazaSlabTex.wrapS = THREE.RepeatWrapping;
  plazaSlabTex.wrapT = THREE.RepeatWrapping;
  plazaSlabTex.repeat.set(3, 2.4);

  const graniteSpeckTex = createCanvasTex(512, 256, (c, w, h) => {
    c.fillStyle = '#4b5056';
    c.fillRect(0, 0, w, h);
    const rng = seededRand(1944);
    for (let i = 0; i < 12000; i++) {
      const px = rng() * w;
      const py = rng() * h;
      const v = rng();
      c.fillStyle =
        v < 0.38
          ? 'rgba(28,32,36,0.52)'
          : v < 0.72
            ? 'rgba(130,136,142,0.40)'
            : 'rgba(195,198,200,0.28)';
      c.fillRect(px, py, 1.5, 1.5);
    }
  });

  const matPlaza = createNearMaterial(4, 0xd4d5d0, uniforms, { map: plazaSlabTex });
  const matPlazaTrim = createNearMaterial(4, 0x9fa29e, uniforms);
  const matTerrace = createNearMaterial(4, 0x878a85, uniforms);
  const matCoping = createNearMaterial(6, 0x45494f, uniforms);
  const matCorten = createNearMaterial(2, 0x8d3b21, uniforms, { doubleSide: true });
  const matCortenRib = createNearMaterial(2, 0x672916, uniforms);
  const matGraniteWall = createNearMaterial(4, 0xffffff, uniforms, { map: graniteSpeckTex });
  const matSideConcrete = createNearMaterial(4, 0x9ca09e, uniforms);
  const matSteel = createNearMaterial(6, 0x1f2327, uniforms);
  const matRailSteel = createNearMaterial(6, 0x353a40, uniforms);
  const matGlass = createNearMaterial(5, 0x21323e, uniforms, { opacity: 0.36, emitNight: 0.78 });
  const matSandstone = createNearMaterial(4, 0xc9bca4, uniforms);
  const matLightStrip = createNearMaterial(5, 0xc9d5d6, uniforms, { emitNight: 0.72 });
  const matPlaqueBar = createNearMaterial(6, 0x6c7278, uniforms);
  const matGravel = createNearMaterial(4, 0x7a7770, uniforms);
  const matBermGrass = createNearMaterial(0, 0x586b42, uniforms, { doubleSide: true });

  // Deep retaining terrace slab + finished light concrete plaza top
  addBox(g, pW, plazaH, pD, matTerrace, pCX, skirtBot + plazaH * 0.5, pCZ);
  addBox(g, pW - 0.14, 0.16, pD - 0.14, matPlaza, pCX, plazaTopY - 0.08, pCZ);

  // Subtle architectural stone drainage/alignment channels on the plaza toward the Brama
  addBox(g, 0.18, 0.03, 14.0, matPlazaTrim, -3.4, plazaTopY + 0.015, 13.0);
  addBox(g, 0.18, 0.03, 18.0, matPlazaTrim, 11.4, plazaTopY + 0.015, 9.0);
  addBox(g, 24.0, 0.03, 0.18, matPlazaTrim, 2.0, plazaTopY + 0.015, 6.6);

  // Dark steel perimeter coping split cleanly around front stairs (8.6 m)
  const copingT = 0.24;
  const stairW = 8.6;
  const stairZ = pCZ + pD * 0.5; // +20.0
  addBox(g, pW + 0.1, 0.14, copingT, matCoping, pCX, plazaTopY + 0.03, pCZ - pD * 0.5);
  addBox(g, copingT, 0.14, pD + 0.1, matCoping, pCX - pW * 0.5, plazaTopY + 0.03, pCZ);
  addBox(g, copingT, 0.14, pD + 0.1, matCoping, pCX + pW * 0.5, plazaTopY + 0.03, pCZ);

  const rampOpeningX = pCX - 11.5;
  const rampOpeningW = 2.4;
  // Front coping split around ramp opening and main stair opening
  const fMinX = pCX - pW * 0.5;
  const fMaxX = pCX + pW * 0.5;
  const rLeft = rampOpeningX - rampOpeningW * 0.5;
  const rRight = rampOpeningX + rampOpeningW * 0.5;
  const sLeft = pCX - stairW * 0.5;
  const sRight = pCX + stairW * 0.5;
  const addCopingRun = (a: number, b: number) => {
    if (b - a > 0.2) addBox(g, b - a, 0.14, copingT, matCoping, (a + b) * 0.5, plazaTopY + 0.03, stairZ);
  };
  addCopingRun(fMinX, rLeft);
  addCopingRun(rRight, sLeft);
  addCopingRun(sRight, fMaxX);

  terrain.registerWalkablePad({
    cx: lx + pCX,
    cz: lz + pCZ,
    halfW: pW * 0.5,
    halfD: pD * 0.5,
    topY: plazaTopY,
    rampMargin: 0.45,
  });

  // Main front entry stairs (8.6 m wide) descending to south terrain
  const frontY = terrain.getHeightAt(lx + pCX, lz + stairZ + 3.4);
  const stairDrop = Math.max(0.45, plazaTopY - frontY);
  const sRun = Math.max(3.0, stairDrop * 2.5);
  const sSteps = 7;
  for (let i = 0; i < sSteps; i++) {
    const top = plazaTopY - ((i + 1) / sSteps) * stairDrop;
    const sh = top - skirtBot;
    const sz = stairZ + (i + 0.5) * (sRun / sSteps);
    addBox(g, stairW, sh, sRun / sSteps + 0.06, matPlazaTrim, pCX, skirtBot + sh * 0.5, sz);
  }
  const railSlope = Math.atan2(stairDrop, sRun);
  const railLen = Math.hypot(sRun, stairDrop);
  for (const sx of [sLeft - 0.19, sRight + 0.19]) {
    const cwH = plazaTopY - skirtBot + 0.22;
    addBox(g, 0.38, cwH, sRun + 0.35, matTerrace, sx, skirtBot + cwH * 0.5, stairZ + sRun * 0.5);
    addBox(g, 0.065, 0.055, railLen + 0.2, matRailSteel, sx, plazaTopY - stairDrop * 0.5 + 0.96, stairZ + sRun * 0.5, railSlope);
    for (let b = 0; b <= 3; b++) {
      const t = b / 3;
      const by = plazaTopY - stairDrop * t;
      const bz = stairZ + sRun * t;
      addBox(g, 0.05, 0.96, 0.05, matRailSteel, sx, by + 0.48, bz);
    }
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

  // Accessibility ramp descending westwards along the front edge of the plaza
  const rampEndX = rLeft - 8.2;
  const rampLenX = rLeft - rampEndX;
  const rampEndY = terrain.getHeightAt(lx + rampEndX - 0.5, lz + stairZ + 1.15);
  const rampDrop = Math.max(0.36, plazaTopY - rampEndY);
  const rampZ = stairZ + 1.2;
  const rampW = 2.2;
  // Upper landing pad flush with plaza opening
  const landH = plazaTopY - skirtBot;
  addBox(g, rampOpeningW + 0.3, landH, rampW + 0.2, matTerrace, rampOpeningX, skirtBot + landH * 0.5, rampZ);
  // Sloped ramp deck + deep skirt
  const rampSegs = 8;
  for (let i = 0; i < rampSegs; i++) {
    const t = (i + 0.5) / rampSegs;
    const rx = rLeft - t * rampLenX;
    const top = plazaTopY - t * rampDrop;
    const rh = top - skirtBot;
    addBox(g, rampLenX / rampSegs + 0.08, rh, rampW, matPlazaTrim, rx, skirtBot + rh * 0.5, rampZ);
  }
  // Dual-tier accessibility handrails along outer & inner edges of the ramp
  const rampPitch = Math.atan2(rampDrop, rampLenX);
  const rampDiag = Math.hypot(rampLenX, rampDrop);
  for (const rz of [rampZ - rampW * 0.5 + 0.08, rampZ + rampW * 0.5 - 0.08]) {
    for (const hOff of [0.92, 0.72]) {
      addBox(g, rampDiag, 0.045, 0.045, matRailSteel, (rLeft + rampEndX) * 0.5, plazaTopY - rampDrop * 0.5 + hOff, rz, 0, 0, rampPitch);
    }
    for (let b = 0; b <= 4; b++) {
      const t = b / 4;
      const bx = rLeft - t * rampLenX;
      const by = plazaTopY - t * rampDrop;
      addBox(g, 0.045, 0.94, 0.045, matRailSteel, bx, by + 0.47, rz);
    }
  }
  terrain.registerWalkableRamp({
    startX: lx + rLeft,
    startZ: lz + rampZ,
    dirX: -1,
    dirZ: 0,
    halfW: rampW * 0.5,
    run: rampLenX,
    topY: plazaTopY,
    bottomY: rampEndY,
  });

  // Tasteful carved sandstone ground memorial plaques + narrow frosted glass light slits
  // (inspired directly by `muzeum.webp` — calm warm sandstone, never blinding white!)
  const plaqueNames = [
    'BAR • MARKOWA',
    'SZYLAR • MARKOWA',
    'ULMA • MARKOWA',
    'KRAUZ • MARKOWA',
    'CZYŻ • MARKOWA',
    'KIELAR • MARKOWA',
    'RYZNAR • MARKOWA',
    'KUD • MARKOWA',
    'BALAWEJDER',
    'PRUCNAL',
  ];
  for (let idx = 0; idx < 10; idx++) {
    const col = idx % 5;
    const row = Math.floor(idx / 5);
    const qx = -14.8 + col * 4.55;
    const qz = 10.6 + row * 3.8;
    const qTex = createCanvasTex(256, 128, (c, w, h) => {
      c.fillStyle = '#c8baa0';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(58,52,44,0.38)';
      c.lineWidth = 4;
      c.strokeRect(8, 8, w - 16, h - 16);
      c.fillStyle = '#3c362e';
      c.font = '700 22px Georgia, serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(plaqueNames[idx], w * 0.5, h * 0.45);
      c.font = '500 14px system-ui, sans-serif';
      c.fillStyle = '#5e5548';
      c.fillText('SPRAWIEDLIWI • 1939–1945', w * 0.5, h * 0.72);
    });
    const qMat = createNearMaterial(4, 0xffffff, uniforms, { map: qTex });
    addBox(g, 2.38, 0.032, 1.24, matSteel, qx, plazaTopY + 0.016, qz);
    const qTop = new THREE.Mesh(new THREE.PlaneGeometry(2.22, 1.08), qMat);
    qTop.rotation.x = -Math.PI * 0.5;
    qTop.position.set(qx, plazaTopY + 0.036, qz);
    g.add(qTop);
  }
  // Narrow recessed horizontal ground light strips matching `muzeum.webp` foreground
  const stripCoords: [number, number][] = [
    [-2.5, 16.5],
    [3.8, 16.2],
    [8.2, 13.8],
    [6.6, 9.6],
    [-8.6, 16.8],
    [10.2, 16.9],
  ];
  for (const [sx, sz] of stripCoords) {
    addBox(g, 2.1, 0.025, 0.28, matSteel, sx, plazaTopY + 0.012, sz);
    addBox(g, 1.98, 0.032, 0.18, matLightStrip, sx, plazaTopY + 0.018, sz);
  }

  // Iconic archetypal Corten-steel house (NO eaves overhang!)
  // Local x: -11.0 .. +4.2 (W=15.2), z: -17.8 .. +6.2 (L=24.0)
  const hMinX = -11.0;
  const hMaxX = 4.2;
  const hW = hMaxX - hMinX;
  const hCX = (hMinX + hMaxX) * 0.5; // -3.4
  const hMinZ = -17.8;
  const hMaxZ = 6.2;
  const hL = hMaxZ - hMinZ;
  const hCZ = (hMinZ + hMaxZ) * 0.5; // -5.8
  const eaveH = 4.6;
  const ridgeH = 10.8;
  const rise = ridgeH - eaveH;

  // Perimeter gravel drip apron (visible in `02023_0928`)
  addBox(g, hW + 1.1, 0.08, hL + 0.8, matGravel, hCX, plazaTopY + 0.02, hCZ - 0.1);
  // Deep monolithic foundation skirt down to `fp.minY - 4.0`
  const houseBaseH = plazaTopY - skirtBot;
  addBox(g, hW, houseBaseH, hL, matTerrace, hCX, skirtBot + houseBaseH * 0.5, hCZ);
  // Main Corten body shell
  addBox(g, hW, eaveH, hL, matCorten, hCX, plazaTopY + eaveH * 0.5, hCZ);
  // Flush Corten gable roof (0 overhang!) + ridge cap flashing
  addGableRoof(g, hW, hL, rise, 0.0, 0.0, matCorten, hCX, plazaTopY + eaveH, hCZ, 0.14);
  addBox(g, 0.22, 0.12, hL + 0.06, matCortenRib, hCX, plazaTopY + ridgeH + 0.04, hCZ);
  // Rear & front flush Corten gable triangles
  addGableWallZ(g, hW, rise, 0.48, matCorten, hCX, plazaTopY + eaveH, hMinZ + 0.24);
  addGableWallZ(g, hW, rise, 0.48, matCorten, hCX, plazaTopY + eaveH, hMaxZ - 0.24);

  // Subtle Corten standing-seam vertical panel ribs along side walls (`02023_0928`)
  for (let rz = hMinZ + 1.4; rz < hMaxZ - 0.8; rz += 1.6) {
    addBox(g, 0.06, eaveH, 0.06, matCortenRib, hMinX - 0.02, plazaTopY + eaveH * 0.5, rz);
    addBox(g, 0.06, eaveH, 0.06, matCortenRib, hMaxX + 0.02, plazaTopY + eaveH * 0.5, rz);
  }
  // Horizontal panel seam reveals across front gable facade (`muzeum.webp`)
  for (const sy of [2.35, 4.6, 6.9, 8.9]) {
    const halfSpan = sy <= eaveH ? hW * 0.5 : Math.max(0.4, hW * 0.5 * (1 - (sy - eaveH) / rise));
    addBox(g, halfSpan * 2, 0.05, 0.06, matCortenRib, hCX, plazaTopY + sy, hMaxZ + 0.03);
  }

  // Subtle ground uplights along the rear/side Corten walls (`02023_0928`)
  for (let uz = hMinZ + 2.5; uz <= hMaxZ - 2.5; uz += 5.0) {
    addBox(g, 0.16, 0.08, 0.42, matSteel, hMinX - 0.65, plazaTopY + 0.06, uz);
    addBox(g, 0.10, 0.09, 0.30, matLightStrip, hMinX - 0.65, plazaTopY + 0.07, uz);
  }

  // Recessed glazed "Brama" atrium on front (+Z) facade revealing archival Ulma family photo
  const bramaW = 8.4;
  const bramaH = 4.2;
  const bramaZ = hMaxZ;
  const bramaDepth = 1.65;
  // Deep dark-steel reveal frame & recessed soffit
  addBox(g, bramaW + 0.48, 0.34, bramaDepth, matSteel, hCX, plazaTopY + bramaH + 0.12, bramaZ - bramaDepth * 0.42);
  addBox(g, 0.32, bramaH + 0.2, bramaDepth, matSteel, hCX - bramaW * 0.5 - 0.1, plazaTopY + bramaH * 0.5, bramaZ - bramaDepth * 0.42);
  addBox(g, 0.32, bramaH + 0.2, bramaDepth, matSteel, hCX + bramaW * 0.5 + 0.1, plazaTopY + bramaH * 0.5, bramaZ - bramaDepth * 0.42);
  // Dark interior floor reveal sill
  addBox(g, bramaW + 0.1, 0.06, bramaDepth, matTerrace, hCX, plazaTopY + 0.03, bramaZ - bramaDepth * 0.42);

  // High-resolution sepia archival Ulma family photograph inside the glazed atrium
  const archivalFamilyTex = createCanvasTex(1024, 512, (c, w, h) => {
    const bg = c.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#c8d0cc');
    bg.addColorStop(0.55, '#a8b0aa');
    bg.addColorStop(1, '#585c57');
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);

    const halo = c.createRadialGradient(w * 0.5, h * 0.48, 28, w * 0.5, h * 0.5, w * 0.45);
    halo.addColorStop(0, 'rgba(248, 246, 236, 0.90)');
    halo.addColorStop(0.65, 'rgba(205, 208, 198, 0.30)');
    halo.addColorStop(1, 'rgba(60, 62, 58, 0)');
    c.fillStyle = halo;
    c.fillRect(0, 0, w, h);

    // Subtle vintage architectural horizon band
    c.fillStyle = 'rgba(72, 74, 68, 0.18)';
    c.fillRect(0, h * 0.68, w, h * 0.32);

    // Dignified archival silhouettes of Józef, Wiktoria & children
    const drawFigure = (px: number, topY: number, bw: number, hr: number, shade: string) => {
      c.fillStyle = shade;
      c.beginPath();
      c.arc(px, topY + hr, hr, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.moveTo(px - bw * 0.5, h * 0.96);
      c.quadraticCurveTo(px - bw * 0.48, topY + hr * 2.1, px - bw * 0.34, topY + hr * 2.02);
      c.quadraticCurveTo(px, topY + hr * 1.65, px + bw * 0.34, topY + hr * 2.02);
      c.quadraticCurveTo(px + bw * 0.48, topY + hr * 2.1, px + bw * 0.5, h * 0.96);
      c.closePath();
      c.fill();
    };
    drawFigure(w * 0.30, 260, 56, 21, '#312c27'); // child
    drawFigure(w * 0.38, 224, 68, 24, '#2a2521'); // child
    drawFigure(w * 0.455, 134, 96, 31, '#25201c'); // Józef
    drawFigure(w * 0.55, 152, 92, 29, '#2b2621'); // Wiktoria
    drawFigure(w * 0.635, 220, 68, 24, '#2d2824'); // child
    drawFigure(w * 0.705, 266, 54, 20, '#342f2a'); // child
    drawFigure(w * 0.50, 272, 60, 22, '#221e1a'); // youngest seated

    // Subtle film grain
    const rng = seededRand(19440324);
    for (let i = 0; i < 4000; i++) {
      c.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(20,18,16,0.04)';
      c.fillRect(rng() * w, rng() * h, 2, 2);
    }
  });
  const matArchival = createNearMaterial(0, 0xffffff, uniforms, {
    map: archivalFamilyTex,
    emitNight: 0.45,
  });
  const archivalPane = new THREE.Mesh(
    new THREE.PlaneGeometry(bramaW - 0.16, bramaH - 0.12),
    matArchival
  );
  archivalPane.position.set(hCX, plazaTopY + bramaH * 0.5, bramaZ - 0.12);
  g.add(archivalPane);

  // Outer glazing pane recessed slightly behind the Corten wall face (`muzeum.webp`)
  const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(bramaW, bramaH), matGlass);
  glassPane.position.set(hCX, plazaTopY + bramaH * 0.5, bramaZ + 0.08);
  g.add(glassPane);
  // Crisp vertical black steel mullions dividing the glazed Brama into 3 main bays (`muzeum.webp`)
  for (const mx of [-bramaW * 0.34, -bramaW * 0.08, bramaW * 0.18, bramaW * 0.48]) {
    addBox(g, 0.09, bramaH, 0.18, matSteel, hCX + mx, plazaTopY + bramaH * 0.5, bramaZ + 0.09);
  }
  addBox(g, bramaW, 0.075, 0.16, matSteel, hCX, plazaTopY + 0.05, bramaZ + 0.09);

  // Sloped granite/concrete Ściana Pamięci (Memory Wall) on east side of plaza (`muzeum.webp`)
  const wFaceX = 12.6;
  const wBackX = 19.2;
  const wFrontZ = 14.8;
  const wBackZ = -11.5;
  const wLowH = 0.62;
  const wHighH = 5.85;
  const wVerts: number[] = [];
  // West speckled-granite vertical wedge face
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
  // East vertical architectural concrete side wall (matching right side of `muzeum.webp`)
  pushQuadVerts(
    wVerts,
    [wBackX, 0, wBackZ],
    [wBackX, wHighH, wBackZ],
    [wBackX, wLowH, wFrontZ],
    [wBackX, 0, wFrontZ]
  );
  // Back vertical wall
  pushQuadVerts(
    wVerts,
    [wBackX, 0, wBackZ],
    [wBackX, wHighH, wBackZ],
    [wFaceX, wHighH, wBackZ],
    [wFaceX, 0, wBackZ]
  );
  const wedge = new THREE.Mesh(makeTriGeom(wVerts), matGraniteWall);
  wedge.position.set(0, plazaTopY, 0);
  g.add(wedge);

  // Grounded sub-plaza skirt directly beneath Ściana Pamięci down to `skirtBot`
  const wSkirtH = plazaTopY - skirtBot;
  addBox(g, wBackX - wFaceX, wSkirtH, wFrontZ - wBackZ, matTerrace, (wFaceX + wBackX) * 0.5, skirtBot + wSkirtH * 0.5, (wFrontZ + wBackZ) * 0.5);

  // Architectural light-concrete rear-east service facade with recessed dark alcove & louver vents (`muzeum.webp`)
  addBox(g, 3.8, 3.6, 0.35, matSideConcrete, wFaceX + 4.4, plazaTopY + 1.8, wBackZ - 0.16);
  addBox(g, 1.35, 3.1, 0.48, matSteel, wFaceX + 3.2, plazaTopY + 1.55, wBackZ - 0.2);
  addBox(g, 1.15, 0.72, 0.16, matSteel, wFaceX + 5.2, plazaTopY + 2.45, wBackZ - 0.36);
  addBox(g, 0.55, 0.55, 0.14, matSteel, wFaceX + 5.2, plazaTopY + 0.95, wBackZ - 0.36);

  // Crisp staggered long thin horizontal raised plaque bars along the granite Ściana Pamięci (`muzeum.webp`!)
  const barSpecs: [number, number, number][] = [
    [1.1, -3.6, 14.4],
    [1.55, -2.4, 16.4],
    [2.0, -3.0, 14.8],
    [2.45, -4.8, 12.2],
    [2.9, -5.4, 10.6],
    [3.35, -6.2, 8.8],
    [1.35, 3.8, 8.6],
    [1.8, 3.4, 7.2],
    [2.25, 2.8, 5.8],
  ];
  for (const [py, zMid, len] of barSpecs) {
    const zMin = Math.max(wBackZ + 0.35, zMid - len * 0.5);
    const zMax = Math.min(wFrontZ - 0.35, zMid + len * 0.5);
    const cLen = zMax - zMin;
    if (cLen < 0.8) continue;
    const cMid = (zMin + zMax) * 0.5;
    const tFront = (wFrontZ - zMax) / (wFrontZ - wBackZ);
    const maxHFront = wLowH + (wHighH - wLowH) * Math.max(0, Math.min(1, tFront));
    if (py + 0.18 > maxHFront) continue;
    addBox(g, 0.11, 0.085, cLen, matPlaqueBar, wFaceX - 0.05, plazaTopY + py, cMid);
    addBox(g, 0.13, 0.032, cLen * 0.88, matSandstone, wFaceX - 0.06, plazaTopY + py + 0.06, cMid);
  }

  // Subtle dark steel security rail along the high back edge of the sloped wall
  addBox(g, 6.2, 0.06, 0.06, matRailSteel, (wFaceX + wBackX) * 0.5, plazaTopY + wHighH + 0.95, wBackZ + 0.18);
  for (let rx = wFaceX + 0.4; rx <= wBackX - 0.2; rx += 1.9) {
    addBox(g, 0.05, 0.95, 0.05, matRailSteel, rx, plazaTopY + wHighH + 0.48, wBackZ + 0.18);
  }

  // Concrete side stairs ascending beside the wedge wall + green grass embankment/berm (`muzeum.webp`!)
  const wsSteps = 14;
  const wsRun = wFrontZ - wBackZ;
  for (let i = 0; i < wsSteps; i++) {
    const t = (i + 0.5) / wsSteps;
    const sh = wLowH + (wHighH - wLowH) * t * 0.44;
    const sz = wFrontZ - wsRun * t;
    addBox(g, 1.75, sh, wsRun / wsSteps + 0.08, matPlazaTrim, wBackX + 0.95, plazaTopY + sh * 0.5, sz);
  }
  const wsRise = (wHighH - wLowH) * 0.44;
  const wsPitch = Math.atan2(wsRise, wsRun);
  const wsDiag = Math.hypot(wsRun, wsRise);
  addBox(
    g,
    0.055,
    0.055,
    wsDiag,
    matRailSteel,
    wBackX + 1.75,
    plazaTopY + wLowH + wsRise * 0.5 + 0.96,
    (wFrontZ + wBackZ) * 0.5,
    wsPitch
  );
  for (let b = 0; b <= 5; b++) {
    const t = b / 5;
    const bz = wFrontZ - wsRun * t;
    const by = plazaTopY + wLowH + wsRise * t;
    addBox(g, 0.045, 0.96, 0.045, matRailSteel, wBackX + 1.75, by + 0.48, bz);
  }

  // Natural olive-green grass embankment cradling the east slope of Ściana Pamięci
  const bOuterX = 24.4;
  const bVerts: number[] = [];
  pushQuadVerts(
    bVerts,
    [wBackX + 1.8, wLowH, wFrontZ],
    [bOuterX, 0, wFrontZ],
    [bOuterX, 0, wBackZ],
    [wBackX + 1.8, wHighH * 0.85, wBackZ]
  );
  bVerts.push(wBackX + 1.8, 0, wBackZ, bOuterX, 0, wBackZ, wBackX + 1.8, wHighH * 0.85, wBackZ);
  const berm = new THREE.Mesh(makeTriGeom(bVerts), matBermGrass);
  berm.position.set(0, plazaTopY, 0);
  g.add(berm);
  // Deep grass berm retaining foundation skirt down to `skirtBot`
  const bermBaseH = plazaTopY - skirtBot;
  addBox(g, bOuterX - (wBackX + 1.8), bermBaseH, wFrontZ - wBackZ, matTerrace, (bOuterX + wBackX + 1.8) * 0.5, skirtBot + bermBaseH * 0.5, (wFrontZ + wBackZ) * 0.5);

  // Architectural entrance sign totem (`addSignBoard`) near the front plaza stairs
  const signX = -10.8;
  const signZ = 17.6;
  addBox(g, 4.4, 2.05, 0.42, matTerrace, signX, plazaTopY + 1.02, signZ);
  addBox(g, 4.55, 0.12, 0.52, matSteel, signX, plazaTopY + 2.08, signZ);
  addSignBoard(
    g,
    'MUZEUM RODZINY ULMÓW',
    'POLAKÓW RATUJĄCYCH ŻYDÓW • MARKOWA',
    '#23272c',
    '#e4dfd4',
    4.1,
    1.36,
    uniforms,
    signX,
    plazaTopY + 1.15,
    signZ + 0.22,
    0,
    false
  );

  // Outdoor exhibition photo kiosk using real `/images/muzeum.webp` via TextureLoader (`colorSpace = NoColorSpace`)
  const fallbackPhotoTex = createCanvasTex(512, 384, (c, w, h) => {
    c.fillStyle = '#33383e';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#8b3c22';
    c.beginPath();
    c.moveTo(48, 280);
    c.lineTo(48, 180);
    c.lineTo(175, 92);
    c.lineTo(302, 180);
    c.lineTo(302, 280);
    c.closePath();
    c.fill();
    c.fillStyle = '#c8d0ce';
    c.fillRect(126, 204, 98, 76);
    c.fillStyle = '#5a5f66';
    c.beginPath();
    c.moveTo(318, 280);
    c.lineTo(318, 232);
    c.lineTo(464, 128);
    c.lineTo(464, 280);
    c.closePath();
    c.fill();
    c.fillStyle = '#d4cec2';
    c.font = '600 22px system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillText('MUZEUM W MARKOWEJ • 2016', w * 0.5, 336);
  });
  const matPhotoDisplay = createNearMaterial(0, 0xffffff, uniforms, { map: fallbackPhotoTex });
  new THREE.TextureLoader().load(
    '/images/muzeum.webp',
    (tex) => {
      tex.colorSpace = THREE.NoColorSpace;
      tex.anisotropy = 4;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
      matPhotoDisplay.uniforms.uMap.value = tex;
      matPhotoDisplay.uniforms.uHasMap.value = 1.0;
      matPhotoDisplay.needsUpdate = true;
    },
    undefined,
    () => {
      // Keep clean canvas fallback on offline/missing texture
    }
  );
  const kioskX = -15.6;
  const kioskZ = 15.6;
  addBox(g, 0.14, 2.35, 0.14, matSteel, kioskX - 1.08, plazaTopY + 1.18, kioskZ);
  addBox(g, 0.14, 2.35, 0.14, matSteel, kioskX + 1.08, plazaTopY + 1.18, kioskZ);
  addBox(g, 2.3, 0.08, 0.2, matSteel, kioskX, plazaTopY + 2.36, kioskZ);
  addBox(g, 2.18, 1.56, 0.1, matTerrace, kioskX, plazaTopY + 1.48, kioskZ);
  const kioskFace = new THREE.Mesh(new THREE.PlaneGeometry(2.04, 1.42), matPhotoDisplay);
  kioskFace.position.set(kioskX, plazaTopY + 1.48, kioskZ + 0.06);
  g.add(kioskFace);

  // Secondary plaza display monoliths (seen in `02023_0928`)
  addSignBoard(
    g,
    '24 III 1944',
    'RODZINA ULMÓW • SZALLOWIE • GOLDMANOWIE',
    '#d6d3cb',
    '#2a2e33',
    1.15,
    1.95,
    uniforms,
    -15.4,
    plazaTopY + 0.98,
    7.8,
    Math.PI * 0.18,
    false
  );

  // Subtle dark steel bollard lanterns framing the front stairs & ramp
  for (const bx of [sLeft - 1.15, sRight + 1.15, rampOpeningX - 1.55]) {
    addBox(g, 0.16, 0.92, 0.16, matSteel, bx, plazaTopY + 0.46, 18.8);
    addBox(g, 0.18, 0.14, 0.18, matLightStrip, bx, plazaTopY + 0.84, 18.8);
  }

  // Dignified Polish flagpole on the west plaza corner
  addFlagpole(g, 8.6, uniforms, -17.6, plazaTopY, 17.6);

  // Accurate collision footprints
  collision.addRect(lx + hCX, lz + hCZ, hW * 0.5, hL * 0.5);
  collision.addRect(lx + (wFaceX + wBackX) * 0.5, lz + (wFrontZ + wBackZ) * 0.5, (wBackX - wFaceX) * 0.5, (wFrontZ - wBackZ) * 0.5);
  collision.addRect(lx + signX, lz + signZ, 2.3, 0.45);
  collision.addRect(lx + kioskX, lz + kioskZ, 1.25, 0.35);
}

/* -------------------------------------------------------------------------- */
/* 2. Sad Pamięci (Orchard of Remembrance)                                    */
/* -------------------------------------------------------------------------- */
function buildSadPamieci(
  parent: THREE.Group,
  lx: number,
  lz: number,
  ctx: ModelContext,
  flames: CandleFlame[]
): void {
  const { terrain, collision, uniforms } = ctx;
  const g = new THREE.Group();
  g.position.set(lx, 0, lz);
  parent.add(g);

  const fp = sampleFootprint(terrain, lx, lz, 14.0, 12.0, 5);
  const baseTop = Math.max(fp.centerY + 0.36, fp.maxY + 0.14);
  const deepBot = fp.minY - 4.0;

  const matConcrete = createNearMaterial(4, 0xbabcb7, uniforms);
  const matConcreteWall = createNearMaterial(4, 0x8d9194, uniforms);
  const matGravelDark = createNearMaterial(4, 0x42464b, uniforms);
  const matGranite = createNearMaterial(4, 0x626569, uniforms);
  const matGraniteDark = createNearMaterial(4, 0x35383c, uniforms);
  const matSandstone = createNearMaterial(4, 0xb8ab95, uniforms);
  const matBronze = createNearMaterial(6, 0x8f693e, uniforms);
  const matSteel = createNearMaterial(6, 0x22262a, uniforms);
  const matWood = createNearMaterial(3, 0x7b5e42, uniforms);
  const matNicheDark = createNearMaterial(4, 0x212428, uniforms);
  const matLamp = createNearMaterial(5, 0xe8dcc2, uniforms, { emitNight: 0.92 });
  const matCandleGlass = createNearMaterial(5, 0x6e3a22, uniforms, { opacity: 0.72, emitNight: 1.0 });
  const matFlame = createNearMaterial(7, 0xffb347, uniforms);

  // Main stepped memorial terrace grounded down to `fp.minY - 4.0`
  const tW = 14.4;
  const tD = 12.6;
  const tH = baseTop - deepBot;
  addBox(g, tW, tH, tD, matGranite, 0, deepBot + tH * 0.5, 0);
  addBox(g, tW - 0.18, 0.12, tD - 0.18, matConcrete, 0, baseTop - 0.04, 0);
  // Dark basalt gravel reflection bed (`02023_0929`)
  addBox(g, 8.6, 0.06, 7.6, matGravelDark, 0, baseTop + 0.02, 0.3);

  terrain.registerWalkablePad({
    cx: lx,
    cz: lz,
    halfW: tW * 0.5,
    halfD: tD * 0.5,
    topY: baseTop,
    rampMargin: 0.65,
  });

  // Stepped granite plinth + central tapered granite obelisk with bronze accents
  addBox(g, 4.4, 0.32, 4.4, matGraniteDark, 0, baseTop + 0.16, -0.8);
  addBox(g, 3.0, 0.30, 3.0, matGranite, 0, baseTop + 0.47, -0.8);
  const platY = baseTop + 0.62;
  addBox(g, 2.15, 1.35, 2.15, matGraniteDark, 0, platY + 0.68, -0.8);
  addBox(g, 2.38, 0.12, 2.38, matBronze, 0, platY + 1.38, -0.8);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.88, 5.6, 4), matGraniteDark);
  shaft.rotation.y = Math.PI * 0.25;
  shaft.position.set(0, platY + 4.24, -0.8);
  g.add(shaft);
  // Subtle bronze mid-collar & pyramidion finial
  addBox(g, 1.44, 0.08, 1.44, matBronze, 0, platY + 3.25, -0.8);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.92, 4), matGraniteDark);
  cap.rotation.y = Math.PI * 0.25;
  cap.position.set(0, platY + 7.5, -0.8);
  g.add(cap);
  const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), matBronze);
  finial.position.set(0, platY + 8.05, -0.8);
  g.add(finial);

  // Foreground engraved sandstone dolmen lintel monument (`02023_0929` & `muzeum_polakow_ratujacych_zydow_01`)
  const dolZ = 2.65;
  addBox(g, 3.1, 0.18, 1.4, matConcrete, 0, baseTop + 0.11, dolZ);
  addBox(g, 0.62, 0.92, 0.56, matSandstone, -0.78, baseTop + 0.64, dolZ);
  addBox(g, 0.62, 0.92, 0.56, matSandstone, 0.78, baseTop + 0.64, dolZ);
  addBox(g, 3.25, 1.02, 0.58, matSandstone, 0, baseTop + 1.56, dolZ);
  const plaqueTex = createCanvasTex(512, 256, (c, w, h) => {
    c.fillStyle = '#202428';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#9a7446';
    c.lineWidth = 6;
    c.strokeRect(10, 10, w - 20, h - 20);
    c.fillStyle = '#e6d6ba';
    c.font = 'bold 26px Georgia, serif';
    c.textAlign = 'center';
    c.fillText('RATUJĄC ŻYCIE INNYCH', w * 0.5, 62);
    c.fillText('ZŁOŻYLI W OFIERZE WŁASNE', w * 0.5, 96);
    c.font = '600 24px Georgia, serif';
    c.fillStyle = '#d3be97';
    c.fillText('RODZINIE ULMÓW • 24 III 1944', w * 0.5, 152);
    c.font = '400 18px system-ui, sans-serif';
    c.fillStyle = '#b4a58b';
    c.fillText('SAD PAMIĘCI • MARKOWA', w * 0.5, 204);
  });
  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(1.92, 0.86),
    createNearMaterial(0, 0xffffff, uniforms, { map: plaqueTex })
  );
  plaque.position.set(0, baseTop + 1.56, dolZ + 0.305);
  g.add(plaque);
  // Flanking bronze cross & eagle medallion plate on the sandstone lintel
  addCross(g, matSteel, 1.32, baseTop + 1.24, dolZ + 0.32, 0.62, 0.36, 0.055);
  addBox(g, 0.34, 0.42, 0.06, matBronze, -1.32, baseTop + 1.56, dolZ + 0.31);
  // Pair of warm flickering `znicze` candles at the base of the dolmen
  addCandleUnit(g, flames, matCandleGlass, matBronze, matFlame, -0.35, baseTop + 0.2, dolZ + 0.42, 0.4, 0.92);
  addCandleUnit(g, flames, matCandleGlass, matBronze, matFlame, 0.35, baseTop + 0.2, dolZ + 0.42, 2.3, 0.85);

  // Curved / angled illuminated concrete memorial wall with 9 recessed urn alcoves (`02023_0925` & `02023_0929`)
  const wallAngles = [-0.95, -0.68, -0.42, -0.18, 0, 0.18, 0.42, 0.68, 0.95];
  const wallR = 6.2;
  wallAngles.forEach((ang, idx) => {
    const wx = Math.sin(ang) * wallR;
    const wz = -Math.cos(ang) * wallR + 0.8;
    const wy = Math.atan2(-wx, -0.8 - wz);
    const segW = 1.72;
    const wallH = 1.48;
    const totalH = baseTop + wallH - deepBot;

    const seg = new THREE.Group();
    seg.position.set(wx, 0, wz);
    seg.rotation.y = wy;
    g.add(seg);

    addBox(seg, segW, totalH, 0.68, matConcreteWall, 0, deepBot + totalH * 0.5, 0);
    addBox(seg, segW + 0.06, 0.12, 0.78, matConcrete, 0, baseTop + wallH + 0.04, 0);
    // Recessed dark urn niche facing inward (+Z)
    addBox(seg, 0.56, 0.56, 0.22, matNicheDark, 0, baseTop + 0.86, 0.28);
    // Sculpted bronze memorial urn inside the alcove
    const urnBody = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.095, 0.30, 10), matBronze);
    urnBody.position.set(0, baseTop + 0.79, 0.30);
    seg.add(urnBody);
    const urnLid = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), matBronze);
    urnLid.scale.set(1, 0.55, 1);
    urnLid.position.set(0, baseTop + 0.95, 0.30);
    seg.add(urnLid);
    // Soft recessed warm illumination strip along the niche ceiling
    addBox(seg, 0.44, 0.035, 0.08, matLamp, 0, baseTop + 1.12, 0.28);

    if (idx % 2 === 0) {
      collision.addRect(lx + wx, lz + wz, 0.8, 0.8);
    }
  });

  // Curved stone pathways wrapping outward and south (+Z) into the orchard & toward the museum
  for (let i = 0; i < 14; i++) {
    const pz = 6.6 + i * 1.48;
    const py = terrain.getHeightAt(lx, lz + pz);
    addBox(g, 2.5, 0.22, 1.32, matConcrete, 0, py - 0.04, pz);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const a = t * Math.PI * 0.44;
      const px = side * (6.8 + Math.sin(a) * 10.5);
      const pz = 5.4 + Math.cos(a) * 6.5 - 3.0;
      const py = terrain.getHeightAt(lx + px, lz + pz);
      const paver = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.22, 1.28), matConcrete);
      paver.position.set(px, py - 0.04, pz);
      paver.rotation.y = side * a;
      g.add(paver);
    }
  }

  // 4 modern architectural wood-and-steel memorial benches
  const benches: [number, number, number][] = [
    [-5.2, 4.4, 0.35],
    [5.2, 4.4, -0.35],
    [-4.8, 9.2, Math.PI * 0.5],
    [4.8, 9.2, -Math.PI * 0.5],
  ];
  for (const [bx, bz, rot] of benches) {
    const by = Math.abs(bz) < 6.0 ? baseTop : terrain.getHeightAt(lx + bx, lz + bz);
    const bench = new THREE.Group();
    bench.position.set(bx, by, bz);
    bench.rotation.y = rot;
    g.add(bench);
    addBox(bench, 0.12, 0.44, 0.48, matSteel, -0.82, 0.22, 0);
    addBox(bench, 0.12, 0.44, 0.48, matSteel, 0.82, 0.22, 0);
    for (const sz of [-0.15, 0, 0.15]) {
      addBox(bench, 1.92, 0.06, 0.11, matWood, 0, 0.46, sz);
    }
    collision.addRect(lx + bx, lz + bz, 0.95, 0.4);
  }

  // Modern dark-steel Sad Pamięci info sign frame (`02023_0925`)
  const infoX = -3.4;
  const infoZ = 10.6;
  const infoY = terrain.getHeightAt(lx + infoX, lz + infoZ);
  addBox(g, 0.09, 2.35, 0.09, matSteel, infoX - 0.78, infoY + 1.12, infoZ);
  addBox(g, 0.09, 2.35, 0.09, matSteel, infoX + 0.78, infoY + 1.12, infoZ);
  addBox(g, 1.65, 0.08, 0.1, matSteel, infoX, infoY + 2.3, infoZ);
  addSignBoard(
    g,
    'SAD PAMIĘCI',
    'MARKOWA • KU PAMIĘCI SPRAWIEDLIWYCH',
    '#e4e2dc',
    '#24282c',
    1.44,
    1.56,
    uniforms,
    infoX,
    infoY + 1.38,
    infoZ,
    0,
    false
  );

  // Subtle low bollard lights along the entrance path
  for (const bx of [-1.85, 1.85]) {
    const py = terrain.getHeightAt(lx + bx, lz + 6.9);
    addBox(g, 0.16, 0.84, 0.16, matGraniteDark, bx, py + 0.42, 6.9);
    addBox(g, 0.18, 0.14, 0.18, matLamp, bx, py + 0.78, 6.9);
  }

  // Stylized memorial apple orchard grid (globe-headed green & bronze-plum crowns + wooden tripod stakes!)
  const treeSpots: [number, number, boolean][] = [];
  const xs = [-16.0, -11.4, 11.4, 16.0];
  const zs = [-11.0, -5.5, 0.5, 6.5, 12.0];
  xs.forEach((tx, xi) => {
    zs.forEach((tz, zi) => {
      if (Math.hypot(tx, tz) < 8.5) return;
      treeSpots.push([tx, tz, (xi + zi) % 2 === 1]);
    });
  });
  // Additional flanking row along south lawn
  for (const tx of [-13.5, -7.2, 7.2, 13.5]) {
    treeSpots.push([tx, 16.2, tx < 0]);
  }

  const matLeafGreen = createInstancedNearMaterial(0, 0x4b6339, uniforms);
  const matLeafPlum = createInstancedNearMaterial(0, 0x5c3b3f, uniforms);
  const matTrunkInst = createInstancedNearMaterial(3, 0x624d38, uniforms);
  const matStakeInst = createInstancedNearMaterial(3, 0x7b634a, uniforms);

  const greenList = treeSpots.filter((t) => !t[2]);
  const plumList = treeSpots.filter((t) => t[2]);

  const trunkGeom = new THREE.CylinderGeometry(0.065, 0.085, 2.35, 6);
  const stakeGeom = new THREE.CylinderGeometry(0.032, 0.038, 1.85, 5);
  const crownGeom = new THREE.IcosahedronGeometry(0.92, 1);

  const trunkInst = new THREE.InstancedMesh(trunkGeom, matTrunkInst, treeSpots.length);
  const stakeInst = new THREE.InstancedMesh(stakeGeom, matStakeInst, treeSpots.length * 3);
  const greenInst = new THREE.InstancedMesh(crownGeom, matLeafGreen, Math.max(1, greenList.length));
  const plumInst = new THREE.InstancedMesh(crownGeom, matLeafPlum, Math.max(1, plumList.length));

  const dummy = new THREE.Object3D();
  const rng = seededRand(2004);
  let gi = 0;
  let pi = 0;
  treeSpots.forEach(([tx, tz, isPlum], idx) => {
    const ty = terrain.getHeightAt(lx + tx, lz + tz);
    const scaleH = 0.92 + rng() * 0.22;
    // Trunk
    dummy.position.set(tx, ty + 1.15 * scaleH, tz);
    dummy.rotation.set(0, rng() * Math.PI, 0);
    dummy.scale.set(1, scaleH, 1);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    // 3 wooden support stakes around trunk (`02023_0925`)
    for (let s = 0; s < 3; s++) {
      const sa = (s / 3) * Math.PI * 2 + 0.3;
      dummy.position.set(tx + Math.cos(sa) * 0.28, ty + 0.88 * scaleH, tz + Math.sin(sa) * 0.28);
      dummy.rotation.set(Math.sin(sa) * 0.06, 0, -Math.cos(sa) * 0.06);
      dummy.scale.set(1, scaleH, 1);
      dummy.updateMatrix();
      stakeInst.setMatrixAt(idx * 3 + s, dummy.matrix);
    }

    // Globe apple canopy
    const cr = 0.92 + rng() * 0.22;
    dummy.position.set(tx, ty + 2.65 * scaleH, tz);
    dummy.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
    dummy.scale.set(cr, cr * 0.88, cr);
    dummy.updateMatrix();
    if (isPlum) {
      plumInst.setMatrixAt(pi++, dummy.matrix);
    } else {
      greenInst.setMatrixAt(gi++, dummy.matrix);
    }
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  stakeInst.instanceMatrix.needsUpdate = true;
  greenInst.count = gi;
  greenInst.instanceMatrix.needsUpdate = true;
  plumInst.count = pi;
  plumInst.instanceMatrix.needsUpdate = true;
  g.add(trunkInst, stakeInst);
  if (gi > 0) g.add(greenInst);
  if (pi > 0) g.add(plumInst);

  collision.addRect(lx, lz - 0.8, 2.2, 2.2);
  collision.addRect(lx, lz + dolZ, 1.7, 0.8);
}

/* -------------------------------------------------------------------------- */
/* 3. Cmentarz Parafialny (Former Ulma Family Tomb)                           */
/* -------------------------------------------------------------------------- */
function buildCmentarz(
  parent: THREE.Group,
  lx: number,
  lz: number,
  ctx: ModelContext,
  flames: CandleFlame[]
): void {
  const { terrain, collision, uniforms } = ctx;
  const g = new THREE.Group();
  g.position.set(lx, 0, lz);
  parent.add(g);

  const fp = sampleFootprint(terrain, lx, lz, 16.5, 18.5, 4);
  const deepBot = fp.minY - 4.0;

  const matStone = createNearMaterial(4, 0x7c7972, uniforms);
  const matStoneDark = createNearMaterial(4, 0x52504c, uniforms);
  const matBlackMarble = createNearMaterial(4, 0x22262b, uniforms);
  const matIron = createNearMaterial(6, 0x202327, uniforms);
  const matBronze = createNearMaterial(6, 0x8d6840, uniforms);
  const matHedge = createNearMaterial(0, 0x3b4d2f, uniforms);
  const matCandleGlass = createNearMaterial(5, 0x623521, uniforms, { opacity: 0.74, emitNight: 1.0 });
  const matFlame = createNearMaterial(7, 0xffb347, uniforms);

  // 4-sided terrain-following stone perimeter wall grounded down to `minY - 4.0`
  const wallRuns: [number, number, number, number][] = [
    [-16.0, 18.0, -2.5, 18.0],
    [2.5, 18.0, 16.0, 18.0],
    [16.0, 18.0, 16.0, 2.3],
    [16.0, -2.3, 16.0, -18.0],
    [16.0, -18.0, -16.0, -18.0],
    [-16.0, -18.0, -16.0, 18.0],
  ];
  for (const [x0, z0, x1, z1] of wallRuns) {
    addDeepStoneWall(g, terrain, lx, lz, x0, z0, x1, z1, 1.08, 0.56, deepBot, matStone, matStoneDark, 4.0);
  }

  // Subtle decorative wrought-iron curb rail flanking the south entry approach (`addFenceSegment`)
  addFenceSegment(parent, terrain, lx, lz, -14.8, 18.0, -2.9, 18.0, 1.12, 0.58, matIron, matIron, 2.8, [0.42, 0.92], false);
  addFenceSegment(parent, terrain, lx, lz, 2.9, 18.0, 14.8, 18.0, 1.12, 0.58, matIron, matIron, 2.8, [0.42, 0.92], false);

  // Dressed stone gate pillars + open wrought-iron picket gate leaves at both gates
  const matIronInst = createInstancedNearMaterial(6, 0x202327, uniforms);
  const picketGeom = new THREE.BoxGeometry(0.032, 1.38, 0.032);
  const buildGateLeaf = (px: number, py: number, pz: number, yaw: number) => {
    const leaf = new THREE.Group();
    leaf.position.set(px, py + 0.14, pz);
    leaf.rotation.y = yaw;
    g.add(leaf);
    const leafW = 1.95;
    addBox(leaf, leafW, 0.06, 0.06, matIron, leafW * 0.5, 1.32, 0);
    addBox(leaf, leafW, 0.06, 0.06, matIron, leafW * 0.5, 0.18, 0);
    addBox(leaf, 0.07, 1.48, 0.07, matIron, 0.04, 0.74, 0);
    addBox(leaf, 0.07, 1.48, 0.07, matIron, leafW - 0.04, 0.74, 0);
    const count = 9;
    const pickets = new THREE.InstancedMesh(picketGeom, matIronInst, count);
    const m = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
      const fx = 0.18 + ((leafW - 0.36) * i) / (count - 1);
      m.makeTranslation(fx, 0.76, 0);
      pickets.setMatrixAt(i, m);
    }
    pickets.instanceMatrix.needsUpdate = true;
    leaf.add(pickets);
  };

  const gatePillars: [number, number, number][] = [
    [-2.5, 18.0, 0.85],
    [2.5, 18.0, Math.PI - 0.85],
    [16.0, -2.3, Math.PI - 0.75],
    [16.0, 2.3, Math.PI + 0.75],
  ];
  for (const [px, pz, leafYaw] of gatePillars) {
    const py = terrain.getHeightAt(lx + px, lz + pz);
    const pH = py + 2.25 - deepBot;
    addBox(g, 0.88, pH, 0.88, matStone, px, deepBot + pH * 0.5, pz);
    addBox(g, 1.06, 0.22, 1.06, matStoneDark, px, py + 2.28, pz);
    const capP = new THREE.Mesh(new THREE.ConeGeometry(0.68, 0.34, 4), matStoneDark);
    capP.rotation.y = Math.PI * 0.25;
    capP.position.set(px, py + 2.55, pz);
    g.add(capP);
    buildGateLeaf(px, py, pz, leafYaw);
    collision.addRect(lx + px, lz + pz, 0.55, 0.55);
  }

  // Dark green thuja hedge backdrop along rear north wall (`02023_0936`)
  for (let hx = -13.8; hx <= 13.8; hx += 2.8) {
    const hy = terrain.getHeightAt(lx + hx, lz - 16.4);
    addBox(g, 2.65, 2.05, 1.15, matHedge, hx, hy + 0.95, -16.4);
  }

  // Central stone axis cross-paths
  for (let z = -14; z <= 16.5; z += 2.0) {
    const py = terrain.getHeightAt(lx, lz + z);
    addBox(g, 2.4, 0.16, 1.88, matStone, 0, py + 0.01, z);
  }
  for (let x = -13.5; x <= 14.5; x += 2.0) {
    if (Math.abs(x) < 1.3) continue;
    const py = terrain.getHeightAt(lx + x, lz);
    addBox(g, 1.88, 0.16, 2.1, matStone, x, py + 0.01, 0);
  }

  // Central monumental stone cross
  {
    const cz = -3.2;
    const cy = terrain.getHeightAt(lx, lz + cz);
    const baseH = cy + 0.24 - deepBot;
    addBox(g, 2.6, baseH, 2.6, matStoneDark, 0, deepBot + baseH * 0.5, cz);
    addBox(g, 1.65, 0.44, 1.65, matStone, 0, cy + 0.46, cz);
    addCross(g, matStone, 0, cy + 0.68, cz, 4.9, 2.45, 0.44);
    addBox(g, 0.24, 0.24, 0.52, matBronze, 0, cy + 4.18, cz + 0.05);
    collision.addRect(lx, lz + cz, 1.3, 1.3);
  }

  // Reconstructed former Ulma Family black-marble tomb with warm flickering `znicze` candles
  {
    const tx = -4.6;
    const tz = 6.2;
    const ty = terrain.getHeightAt(lx + tx, lz + tz);
    const tomb = new THREE.Group();
    tomb.position.set(tx, 0, tz);
    g.add(tomb);

    const apronH = ty + 0.22 - deepBot;
    addBox(tomb, 3.2, apronH, 4.0, matStoneDark, 0, deepBot + apronH * 0.5, 0);
    addBox(tomb, 2.35, 0.44, 3.05, matBlackMarble, 0, ty + 0.42, 0.12);
    // Stepped upright black-marble stele with carved inscription plaque
    addBox(tomb, 2.12, 1.62, 0.36, matBlackMarble, 0, ty + 1.38, -1.26);
    addBox(tomb, 2.22, 0.12, 0.46, matStoneDark, 0, ty + 2.22, -1.26);
    addCross(tomb, matBronze, 0, ty + 2.28, -1.26, 0.65, 0.40, 0.06);

    const tombTex = createCanvasTex(512, 320, (c, w, h) => {
      c.fillStyle = '#1d2126';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#9c8354';
      c.lineWidth = 6;
      c.strokeRect(14, 14, w - 28, h - 28);
      c.fillStyle = '#e5d5b5';
      c.textAlign = 'center';
      c.font = 'bold 42px Georgia, serif';
      c.fillText('†', w * 0.5, 68);
      c.font = 'bold 34px Georgia, serif';
      c.fillText('RODZINA ULMÓW', w * 0.5, 126);
      c.font = '500 22px Georgia, serif';
      c.fillStyle = '#cbb997';
      c.fillText('JÓZEF • WIKTORIA I DZIECI', w * 0.5, 178);
      c.font = '500 20px Georgia, serif';
      c.fillStyle = '#b4a384';
      c.fillText('24 III 1944 • MARKOWA', w * 0.5, 224);
      c.font = '400 15px system-ui, sans-serif';
      c.fillStyle = '#8e8474';
      c.fillText('DAWNA MOGIŁA (1945–2023)', w * 0.5, 272);
    });
    const tPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.86, 1.18),
      createNearMaterial(0, 0xffffff, uniforms, { map: tombTex })
    );
    tPlane.position.set(0, ty + 1.42, -1.07);
    tomb.add(tPlane);

    // 5 warm flickering `znicze` candles resting on the marble ledger
    const cSpots: [number, number, number, number][] = [
      [-0.74, 1.14, 0.2, 1.0],
      [-0.36, 1.24, 1.4, 0.85],
      [0.0, 1.28, 2.7, 1.15],
      [0.38, 1.22, 4.1, 0.9],
      [0.74, 1.10, 5.2, 1.0],
    ];
    for (const [cx, cz, ph, sc] of cSpots) {
      addCandleUnit(tomb, flames, matCandleGlass, matBronze, matFlame, cx, ty + 0.64, cz, ph, sc);
    }
    collision.addRect(lx + tx, lz + tz, 1.65, 2.05);
  }

  // Historic stepped sandstone family crypt (`02023_0940` Szylar-style grobowiec)
  {
    const cx = -9.6;
    const cz = -11.2;
    const cy = terrain.getHeightAt(lx + cx, lz + cz);
    const ch = cy + 1.6 - deepBot;
    addBox(g, 3.6, ch, 2.8, matStone, cx, deepBot + ch * 0.5, cz);
    addBox(g, 3.9, 0.18, 3.1, matStoneDark, cx, cy + 1.68, cz);
    addBox(g, 2.1, 0.92, 0.72, matStone, cx, cy + 2.22, cz);
    addBox(g, 1.15, 0.65, 0.64, matStone, cx, cy + 2.98, cz);
    addBox(g, 0.88, 0.72, 0.08, matBlackMarble, cx, cy + 2.48, cz + 0.38);
    addCross(g, matStoneDark, cx, cy + 3.3, cz, 1.15, 0.64, 0.16);
    collision.addRect(lx + cx, lz + cz, 1.9, 1.5);
  }

  // Tidy rows of varied granite headstones rendered via `InstancedMesh`
  const graves: { x: number; z: number; variant: number; hasCross: boolean }[] = [];
  const rowXs = [-12.2, -9.4, -6.6, -3.8, 3.8, 6.6, 9.4, 12.2];
  const rowZs = [-12.2, -7.8, -3.8, 3.6, 8.2, 12.6];
  const rng = seededRand(1963);
  for (const gx of rowXs) {
    for (const gz of rowZs) {
      // Keep Ulma tomb, family crypt, and axis paths clear
      if (Math.hypot(gx - -4.6, gz - 6.2) < 3.4) continue;
      if (Math.hypot(gx - -9.6, gz - -11.2) < 3.6) continue;
      if (Math.abs(gx) < 2.2 || Math.abs(gz) < 2.0) continue;
      graves.push({
        x: gx + (rng() - 0.5) * 0.24,
        z: gz + (rng() - 0.5) * 0.24,
        variant: Math.floor(rng() * 4), // 0=light granite, 1=dark graphite, 2=black marble, 3=red-brown granite (`02023_0948`)
        hasCross: rng() > 0.42,
      });
    }
  }

  const matGraniteLightInst = createInstancedNearMaterial(4, 0x8f9290, uniforms);
  const matGraniteDarkInst = createInstancedNearMaterial(4, 0x52555a, uniforms);
  const matBlackMarbleInst = createInstancedNearMaterial(4, 0x24282e, uniforms);
  const matRedGraniteInst = createInstancedNearMaterial(4, 0x6e473d, uniforms);
  const matZniczInst = createInstancedNearMaterial(5, 0x763b22, uniforms, { opacity: 0.78, emitNight: 0.92 });

  const ledgerGeom = new THREE.BoxGeometry(1.22, 0.28, 2.08);
  const steleGeom = new THREE.BoxGeometry(0.92, 0.96, 0.22);
  const crossVGeom = new THREE.BoxGeometry(0.11, 0.78, 0.11);
  const crossHGeom = new THREE.BoxGeometry(0.46, 0.1, 0.1);
  const zniczGeom = new THREE.CylinderGeometry(0.068, 0.06, 0.2, 7);

  const buckets: { x: number; z: number; y: number }[][] = [[], [], [], []];
  const crossSpots: { x: number; z: number; y: number }[] = [];
  const zniczSpots: { x: number; z: number; y: number }[] = [];

  for (const gr of graves) {
    const gy = terrain.getHeightAt(lx + gr.x, lz + gr.z);
    buckets[gr.variant].push({ x: gr.x, z: gr.z, y: gy });
    if (gr.hasCross) crossSpots.push({ x: gr.x, z: gr.z, y: gy });
    if (rng() > 0.35) zniczSpots.push({ x: gr.x + (rng() - 0.5) * 0.45, z: gr.z + 0.58 + rng() * 0.25, y: gy });
  }

  const dummy = new THREE.Object3D();
  const baseMats = [matGraniteLightInst, matGraniteDarkInst, matBlackMarbleInst, matRedGraniteInst];
  const ledgerAll = new THREE.InstancedMesh(ledgerGeom, matGraniteDarkInst, graves.length);
  graves.forEach((gr, i) => {
    const gy = terrain.getHeightAt(lx + gr.x, lz + gr.z);
    dummy.position.set(gr.x, gy + 0.08, gr.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    ledgerAll.setMatrixAt(i, dummy.matrix);
  });
  ledgerAll.instanceMatrix.needsUpdate = true;
  g.add(ledgerAll);

  buckets.forEach((list, bIdx) => {
    if (list.length === 0) return;
    const steleInst = new THREE.InstancedMesh(steleGeom, baseMats[bIdx], list.length);
    list.forEach((it, i) => {
      const hScale = 0.86 + (i % 3) * 0.14;
      dummy.position.set(it.x, it.y + 0.22 + 0.48 * hScale, it.z - 0.84);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, hScale, 1);
      dummy.updateMatrix();
      steleInst.setMatrixAt(i, dummy.matrix);
    });
    steleInst.instanceMatrix.needsUpdate = true;
    g.add(steleInst);
  });

  if (crossSpots.length > 0) {
    const crossV = new THREE.InstancedMesh(crossVGeom, matIronInst, crossSpots.length);
    const crossH = new THREE.InstancedMesh(crossHGeom, matIronInst, crossSpots.length);
    crossSpots.forEach((it, i) => {
      dummy.position.set(it.x, it.y + 1.48, it.z - 0.84);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      crossV.setMatrixAt(i, dummy.matrix);
      dummy.position.set(it.x, it.y + 1.66, it.z - 0.84);
      dummy.updateMatrix();
      crossH.setMatrixAt(i, dummy.matrix);
    });
    crossV.instanceMatrix.needsUpdate = true;
    crossH.instanceMatrix.needsUpdate = true;
    g.add(crossV, crossH);
  }

  if (zniczSpots.length > 0) {
    const zniczInst = new THREE.InstancedMesh(zniczGeom, matZniczInst, zniczSpots.length);
    zniczSpots.forEach((it, i) => {
      dummy.position.set(it.x, it.y + 0.32, it.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      zniczInst.setMatrixAt(i, dummy.matrix);
    });
    zniczInst.instanceMatrix.needsUpdate = true;
    g.add(zniczInst);
  }
}

/* -------------------------------------------------------------------------- */
/* Public Builder Export                                                      */
/* -------------------------------------------------------------------------- */
export function buildUlmaComplex(ctx: ModelContext): ModelBuildResult {
  const group = new THREE.Group();
  group.name = 'ulmaComplex';
  const exclusions: ModelExclusion[] = [];
  const flames: CandleFlame[] = [];

  const byId = new Map(ctx.data.landmarks.map((l) => [l.id, l]));

  const museum = byId.get('muzeum-ulmow') ?? { x: 253.6, z: 10.2 };
  buildUlmaMuseum(group, museum.x, museum.z, ctx);
  exclusions.push({ cx: museum.x + 2.0, cz: museum.z + 2.0, radius: 32 });

  const sad = byId.get('sad-pamieci') ?? { x: 253.9, z: -61.2 };
  buildSadPamieci(group, sad.x, sad.z, ctx, flames);
  exclusions.push({ cx: sad.x, cz: sad.z, radius: 20 });

  const cmentarz = byId.get('cmentarz-parafialny') ?? { x: -3.5, z: -134.0 };
  buildCmentarz(group, cmentarz.x, cmentarz.z, ctx, flames);
  exclusions.push({ cx: cmentarz.x, cz: cmentarz.z, radius: 24 });

  const update = (_dt: number, elapsed: number) => {
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i];
      const flick =
        0.9 +
        0.16 * Math.sin(elapsed * 7.8 + f.phase) +
        0.09 * Math.sin(elapsed * 13.4 + f.phase * 1.9);
      f.mesh.scale.set(
        f.baseScale * (0.94 + 0.08 * flick),
        f.baseScale * flick,
        f.baseScale * (0.94 + 0.08 * flick)
      );
      f.mesh.position.y = f.baseY + (flick - 1.0) * 0.028 * f.baseScale;
    }
  };

  return { group, exclusions, update };
}
