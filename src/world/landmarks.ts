import * as THREE from 'three';
import { LandmarkData, MarkowaData } from '../types';
import { CollisionGrid } from './buildings';
import { TerrainSystem } from './terrain';
import {
  buildEntranceSteps,
  buildTerrainConformingPath,
  buildTerrainConformingRailFence,
  buildTerrainConformingWall,
  createPlinthMesh,
  sampleFootprint,
} from './terrainFit';
import {
  createBrickPBR,
  createConcretePBR,
  createCortenPBR,
  createGranitePBR,
  createRoofTilePBR,
  createStoneWallPBR,
  createStuccoPBR,
} from './textures';
import {
  enhanceLandmarkMaterial,
  SharedAtmosphereUniforms,
} from './atmosphere';

interface BeaconItem {
  mesh: THREE.Mesh;
  baseY: number;
  phase: number;
}

function makeGableRoofMesh(
  spanLong: number,
  spanShort: number,
  rise: number,
  mat: THREE.Material
): THREE.Mesh {
  const hl = spanLong * 0.5;
  const hs = spanShort * 0.5;
  const pos = new Float32Array([
    -hs, 0, -hl,
    -hs, 0, hl,
    0, rise, hl,
    0, rise, -hl,
    hs, 0, hl,
    hs, 0, -hl,
    0, rise, -hl,
    0, rise, hl,
  ]);
  const uRep = spanLong / 3.5;
  const vRep = Math.hypot(hs, rise) / 3.2;
  const uv = new Float32Array([
    0, 0, uRep, 0, uRep, vRep, 0, vRep,
    0, 0, uRep, 0, uRep, vRep, 0, vRep,
  ]);
  const idx = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function makeGothicWindowMesh(
  w: number,
  h: number,
  mat: THREE.Material
): THREE.Mesh {
  const hw = w * 0.5;
  const archBase = h * 0.65;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, archBase);
  shape.quadraticCurveTo(hw * 0.85, h * 0.92, 0, h);
  shape.quadraticCurveTo(-hw * 0.85, h * 0.92, -hw, archBase);
  shape.closePath();
  const geom = new THREE.ShapeGeometry(shape, 10);
  return new THREE.Mesh(geom, mat);
}

function makeClockDialTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f5eedc';
  ctx.beginPath();
  ctx.arc(64, 64, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2b251c';
  ctx.lineWidth = 6;
  ctx.stroke();

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.strokeStyle = '#1f1b15';
    ctx.lineWidth = i % 3 === 0 ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44);
    ctx.lineTo(64 + Math.cos(a) * 54, 64 + Math.sin(a) * 54);
    ctx.stroke();
  }
  ctx.lineCap = 'round';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(64, 64);
  ctx.lineTo(64, 28);
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(64, 64);
  ctx.lineTo(92, 64);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeVillageSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 240, 112);

  ctx.fillStyle = '#111827';
  ctx.font = 'bold 38px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MARKOWA', 128, 66);
  ctx.font = 'bold 17px sans-serif';
  ctx.fillStyle = '#4b5563';
  ctx.fillText('gm. Markowa • pow. łańcucki', 128, 98);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeArchivalFamilyPhotoTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const bg = ctx.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0, '#eef1f4');
  bg.addColorStop(0.65, '#d5dbe1');
  bg.addColorStop(1, '#adb6bf');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle archival Ulma family silhouette standing together
  const figs = [
    { x: 170, h: 112, w: 26 },
    { x: 204, h: 98, w: 24 },
    { x: 234, h: 66, w: 18 },
    { x: 256, h: 74, w: 19 },
    { x: 278, h: 60, w: 17 },
    { x: 300, h: 52, w: 16 },
    { x: 322, h: 46, w: 15 },
    { x: 342, h: 40, w: 14 },
  ];
  for (const f of figs) {
    ctx.fillStyle = '#25292e';
    ctx.beginPath();
    ctx.arc(f.x, 224 - f.h - 10, f.w * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(f.x - f.w * 0.45, 224 - f.h, f.w * 0.9, f.h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeMonumentPlaqueTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#5c2c18';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#d4a373';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 180);
  ctx.fillStyle = '#f5e6cc';
  ctx.textAlign = 'center';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText(title, 256, 72, 470);
  ctx.font = '18px sans-serif';
  ctx.fillStyle = '#e6ccb2';
  ctx.fillText(subtitle, 256, 120, 470);
  ctx.fillStyle = 'rgba(245, 230, 204, 0.35)';
  for (let x = 44; x < 460; x += 68) {
    ctx.fillRect(x, 146, 52, 8);
    ctx.fillRect(x, 160, 52, 8);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class LandmarksSystem {
  public readonly group = new THREE.Group();
  private readonly beacons: BeaconItem[] = [];
  private windmillSails: THREE.Group | null = null;
  private churchWindowMat: THREE.MeshStandardMaterial | null = null;
  private candleMat: THREE.MeshStandardMaterial | null = null;
  private bollardMat: THREE.MeshStandardMaterial | null = null;
  private cottageGlowMat: THREE.MeshStandardMaterial | null = null;
  private memorialTileMat: THREE.MeshStandardMaterial | null = null;
  private readonly atmo?: SharedAtmosphereUniforms;
  private waypointBeam: THREE.Mesh;

  constructor(
    data: MarkowaData,
    terrain: TerrainSystem,
    collision: CollisionGrid,
    atmo?: SharedAtmosphereUniforms
  ) {
    this.atmo = atmo;
    // Translucent active waypoint sky beam
    const beamGeom = new THREE.CylinderGeometry(0.45, 1.35, 140, 12, 1, true);
    beamGeom.translate(0, 70, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.waypointBeam = new THREE.Mesh(beamGeom, beamMat);
    this.waypointBeam.visible = false;
    this.group.add(this.waypointBeam);

    for (const lm of data.landmarks) {
      if (lm.id === 'kosciol-sw-doroty') {
        this.buildChurch(lm.x, lm.z, terrain, collision);
      } else if (lm.id === 'muzeum-ulmow') {
        this.buildUlmaMuseum(lm.x, lm.z, terrain, collision);
      } else if (lm.id === 'sad-pamieci') {
        this.buildMemorialOrchard(lm.x, lm.z, terrain, collision);
      } else if (lm.id === 'skansen-markowa') {
        this.buildSkansen(lm.x, lm.z, terrain, collision);
      } else if (lm.id === 'cmentarz-parafialny') {
        this.buildCemetery(lm.x, lm.z, terrain, collision);
      }
      this.buildInfoPillar(lm, terrain);
    }

    this.buildRoadsideShrines(data, terrain);
    this.buildVillageSigns(data, terrain);
  }

  public setWaypoint(lm: LandmarkData | null, terrain: TerrainSystem): void {
    if (!lm) {
      this.waypointBeam.visible = false;
      return;
    }
    this.waypointBeam.position.set(lm.x, terrain.getHeightAt(lm.x, lm.z), lm.z);
    this.waypointBeam.visible = true;
  }

  public setWaypointCoords(x: number | null, z: number | null, terrain: TerrainSystem): void {
    if (x === null || z === null) {
      this.waypointBeam.visible = false;
      return;
    }
    this.waypointBeam.position.set(x, terrain.getHeightAt(x, z), z);
    this.waypointBeam.visible = true;
  }

  private buildChurch(
    x: number,
    z: number,
    terrain: TerrainSystem,
    collision: CollisionGrid
  ): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    const fp = sampleFootprint(terrain, x, z, 11.5, 18.5);
    const floorY = Math.max(fp.avgY + 0.32, fp.maxY + 0.08);
    const plinthBottomLocal = fp.minY - floorY - 1.6;

    const churchGroup = new THREE.Group();
    churchGroup.position.set(0, floorY, 0);
    g.add(churchGroup);

    const ochrePbr = createStuccoPBR('#d3a44a', false, false);
    const creamPbr = createStuccoPBR('#f1e6cf', false, true, 1);
    const brickPbr = createBrickPBR('#96382b');
    const stonePbr = createStoneWallPBR();
    const burgundyRoofPbr = createRoofTilePBR('#7e2028', 'metal');

    const ochreMat = new THREE.MeshStandardMaterial({
      map: ochrePbr.map,
      normalMap: ochrePbr.normalMap || null,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: ochrePbr.roughnessMap || null,
      roughness: 0.84,
    });
    const creamMat = new THREE.MeshStandardMaterial({
      map: creamPbr.map,
      normalMap: creamPbr.normalMap || null,
      roughness: 0.82,
    });
    const brickMat = new THREE.MeshStandardMaterial({
      map: brickPbr.map,
      normalMap: brickPbr.normalMap || null,
      roughnessMap: brickPbr.roughnessMap || null,
      roughness: 0.82,
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      map: stonePbr.map,
      bumpMap: stonePbr.bumpMap || null,
      bumpScale: 0.12,
      color: 0xe6dac4,
      roughness: 0.74,
    });
    if (this.atmo) {
      enhanceLandmarkMaterial(ochreMat, 'plaster', this.atmo, 'ch-ochre');
      enhanceLandmarkMaterial(creamMat, 'plaster', this.atmo, 'ch-cream');
      enhanceLandmarkMaterial(brickMat, 'brick', this.atmo, 'ch-brick');
      enhanceLandmarkMaterial(stoneMat, 'plaza', this.atmo, 'ch-stone');
    }
    const roofMat = new THREE.MeshStandardMaterial({
      map: burgundyRoofPbr.map,
      normalMap: burgundyRoofPbr.normalMap || null,
      roughnessMap: burgundyRoofPbr.roughnessMap || null,
      roughness: 0.44,
      metalness: 0.28,
      side: THREE.DoubleSide,
    });
    const patinaMat = new THREE.MeshStandardMaterial({
      color: 0x5c9394,
      roughness: 0.46,
      metalness: 0.25,
    });
    this.churchWindowMat = new THREE.MeshStandardMaterial({
      color: 0x1a2630,
      emissive: 0xffa73b,
      emissiveIntensity: 0.0,
      roughness: 0.16,
      side: THREE.DoubleSide,
    });
    if (this.atmo) {
      enhanceLandmarkMaterial(this.churchWindowMat, 'glass', this.atmo, 'ch-glass');
    }
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf5c542,
      metalness: 0.78,
      roughness: 0.22,
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x1e242b,
      metalness: 0.6,
      roughness: 0.45,
    });
    this.bollardMat = new THREE.MeshStandardMaterial({
      color: 0xffe4a8,
      emissive: 0xffa73b,
      emissiveIntensity: 0.2,
    });

    // Tailored stone plinths (podmurówka) matching nave, transept, tower, and apse footprints
    const mainPlinth = createPlinthMesh(20.5, 34.8, 0.0, plinthBottomLocal, stoneMat);
    const trPlinth = createPlinthMesh(24.4, 9.0, 0.0, plinthBottomLocal, stoneMat);
    trPlinth.position.z = -2.5;
    const towPlinth = createPlinthMesh(7.2, 7.2, 0.0, plinthBottomLocal, stoneMat);
    towPlinth.position.z = 15.2;
    const apsePlinthH = Math.max(0.4, -plinthBottomLocal);
    const apsePlinth = new THREE.Mesh(
      new THREE.CylinderGeometry(5.9, 6.0, apsePlinthH, 6),
      stoneMat
    );
    apsePlinth.position.set(0, plinthBottomLocal + apsePlinthH * 0.5, -15.6);
    apsePlinth.castShadow = true;
    apsePlinth.receiveShadow = true;
    churchGroup.add(mainPlinth, trPlinth, towPlinth, apsePlinth);

    // Dynamic front entrance stairs starting cleanly outside clock tower wall (z = 18.55)
    const frontGroundY = terrain.getHeightAt(x, z + 20.4);
    buildEntranceSteps(
      churchGroup,
      0,
      18.55,
      6.0,
      0.0,
      frontGroundY - floorY,
      0,
      1,
      stoneMat,
      stoneMat,
      { terrain, originX: x, originY: floorY, originZ: z }
    );
    terrain.registerWalkablePad({
      cx: x,
      cz: z + 18.55,
      halfW: 3.1,
      halfD: 0.5,
      topY: floorY,
      rampMargin: 0.4,
    });

    for (const side of [-1, 1]) {
      const by = terrain.getHeightAt(x + side * 3.6, z + 22.0);
      const bolPost = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.35, 8), ironMat);
      bolPost.position.set(side * 3.6, by + 0.35, 22.0);
      const bolLamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), this.bollardMat);
      bolLamp.position.set(side * 3.6, by + 1.05, 22.0);
      g.add(bolPost, bolLamp);
    }

    // Main high nave + lower basilica side aisles (matching ref_kosciol.jpg!)
    const nave = new THREE.Mesh(new THREE.BoxGeometry(11.8, 12.2, 27.5), ochreMat);
    nave.position.set(0, 6.0, 0);
    nave.castShadow = true;
    nave.receiveShadow = true;
    churchGroup.add(nave);

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(12.3, 0.48, 28.0), creamMat);
    cornice.position.set(0, 12.0, 0);
    churchGroup.add(cornice);

    // Lower side aisles along left & right of nave with burgundy lean-to roofs
    for (const side of [-1, 1]) {
      const aisle = new THREE.Mesh(new THREE.BoxGeometry(3.4, 6.8, 24.5), ochreMat);
      aisle.position.set(side * 7.6, 3.3, 0.4);
      aisle.castShadow = true;
      aisle.receiveShadow = true;
      churchGroup.add(aisle);

      const aisleRoof = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.25, 25.0), roofMat);
      aisleRoof.position.set(side * 7.65, 7.2, 0.4);
      aisleRoof.rotation.z = side > 0 ? -0.44 : 0.44;
      aisleRoof.castShadow = true;
      churchGroup.add(aisleRoof);
    }

    const naveRoof = makeGableRoofMesh(28.5, 12.6, 6.2, roofMat);
    naveRoof.position.set(0, 12.1, 0);
    churchGroup.add(naveRoof);

    // Transept with brick-banded gable & twin lancet windows (ref_kosciol.jpg)
    const transept = new THREE.Mesh(new THREE.BoxGeometry(24.0, 10.6, 8.6), ochreMat);
    transept.position.set(0, 5.2, -2.5);
    transept.castShadow = true;
    churchGroup.add(transept);

    const transeptRoof = makeGableRoofMesh(24.8, 9.2, 5.4, roofMat);
    transeptRoof.rotation.y = Math.PI / 2;
    transeptRoof.position.set(0, 10.5, -2.5);
    churchGroup.add(transeptRoof);

    const trGableShape = new THREE.Shape();
    trGableShape.moveTo(-4.3, 0);
    trGableShape.lineTo(4.3, 0);
    trGableShape.lineTo(0, 5.1);
    trGableShape.closePath();
    const trGableGeom = new THREE.ShapeGeometry(trGableShape);
    for (const side of [-1, 1]) {
      const tg = new THREE.Mesh(trGableGeom, ochreMat);
      tg.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      tg.position.set(side * 12.01, 10.5, -2.5);
      churchGroup.add(tg);

      // Tall lancet window in transept
      const bigWin = makeGothicWindowMesh(2.0, 5.8, this.churchWindowMat);
      bigWin.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      bigWin.position.set(side * 12.05, 2.8, -2.5);
      // Pair of small windows in gable peak above
      const sWin1 = makeGothicWindowMesh(0.55, 1.5, this.churchWindowMat);
      sWin1.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      sWin1.position.set(side * 12.05, 11.2, -3.05);
      const sWin2 = makeGothicWindowMesh(0.55, 1.5, this.churchWindowMat);
      sWin2.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      sWin2.position.set(side * 12.05, 11.2, -1.95);
      churchGroup.add(bigWin, sWin1, sWin2);
    }

    const apse = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.8, 10.4, 6), ochreMat);
    apse.position.set(0, 5.0, -15.6);
    apse.castShadow = true;
    const apseRoof = new THREE.Mesh(new THREE.ConeGeometry(6.1, 5.5, 6), roofMat);
    apseRoof.position.set(0, 12.9, -15.6);
    apseRoof.castShadow = true;
    churchGroup.add(apse, apseRoof);

    // Stepped ochre buttresses with red brick trim bands (ref_kosciol.jpg)
    for (let zOff = -11; zOff <= 11; zOff += 5.5) {
      if (Math.abs(zOff + 2.5) < 3.5) continue;
      for (const side of [-1, 1]) {
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(1.15, 5.6, 1.0), ochreMat);
        b1.position.set(side * 9.5, 2.6, zOff);
        b1.castShadow = true;
        const bBand = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.45, 1.08), brickMat);
        bBand.position.set(side * 9.5, 4.2, zOff);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.3, 1.1), stoneMat);
        cap.position.set(side * 9.5, 5.6, zOff);
        churchGroup.add(b1, bBand, cap);
      }
    }

    // Tall front clock tower with 4 pointed gables (szczyciki), corner pinnacles & burgundy spire
    const tower = new THREE.Mesh(new THREE.BoxGeometry(6.6, 22.8, 6.6), ochreMat);
    tower.position.set(0, 10.9, 15.2);
    tower.castShadow = true;
    churchGroup.add(tower);

    const belfry = new THREE.Mesh(new THREE.BoxGeometry(6.0, 5.4, 6.0), ochreMat);
    belfry.position.set(0, 23.4, 15.2);
    belfry.castShadow = true;
    churchGroup.add(belfry);

    const clockMat = new THREE.MeshStandardMaterial({
      map: makeClockDialTexture(),
      roughness: 0.45,
    });
    const clockOffsets: { pos: [number, number, number]; rotY: number; gPos: [number, number, number] }[] = [
      { pos: [0, 25.4, 18.28], rotY: 0, gPos: [0, 25.9, 18.22] },
      { pos: [0, 25.4, 12.12], rotY: Math.PI, gPos: [0, 25.9, 12.18] },
      { pos: [3.08, 25.4, 15.2], rotY: Math.PI / 2, gPos: [3.02, 25.9, 15.2] },
      { pos: [-3.08, 25.4, 15.2], rotY: -Math.PI / 2, gPos: [-3.02, 25.9, 15.2] },
    ];
    const clockGableShape = new THREE.Shape();
    clockGableShape.moveTo(-2.4, -1.6);
    clockGableShape.lineTo(2.4, -1.6);
    clockGableShape.lineTo(0, 2.0);
    clockGableShape.closePath();
    const clockGableGeom = new THREE.ShapeGeometry(clockGableShape);

    for (const cd of clockOffsets) {
      const cGable = new THREE.Mesh(clockGableGeom, ochreMat);
      cGable.position.set(...cd.gPos);
      cGable.rotation.y = cd.rotY;
      const dial = new THREE.Mesh(new THREE.CircleGeometry(0.95, 20), clockMat);
      dial.position.set(...cd.pos);
      dial.rotation.y = cd.rotY;
      churchGroup.add(cGable, dial);
    }

    for (const px of [-2.85, 2.85]) {
      for (const pz of [12.35, 18.05]) {
        const pin = new THREE.Mesh(new THREE.ConeGeometry(0.45, 3.6, 4), roofMat);
        pin.rotation.y = Math.PI / 4;
        pin.position.set(px, 27.6, pz);
        churchGroup.add(pin);
      }
    }

    const spire = new THREE.Mesh(new THREE.ConeGeometry(3.4, 14.5, 8), roofMat);
    spire.position.set(0, 33.4, 15.2);
    spire.castShadow = true;
    churchGroup.add(spire);

    const crossV = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.0, 6), goldMat);
    crossV.position.set(0, 41.5, 15.2);
    const crossH = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.5, 6), goldMat);
    crossH.rotation.z = Math.PI / 2;
    crossH.position.set(0, 42.0, 15.2);
    churchGroup.add(crossV, crossH);

    // Signature turquoise-patinated copper fleche (sygnaturka, ref_kosciol.jpg!)
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, 3.2, 6), patinaMat);
    lantern.position.set(0, 18.6, -2.5);
    const fleche = new THREE.Mesh(new THREE.ConeGeometry(1.15, 6.4, 6), patinaMat);
    fleche.position.set(0, 23.2, -2.5);
    churchGroup.add(lantern, fleche);

    for (let zOff = -8.5; zOff <= 8.5; zOff += 5.5) {
      if (Math.abs(zOff + 2.5) < 3.0) continue;
      for (const side of [-1, 1]) {
        const win = makeGothicWindowMesh(1.3, 4.0, this.churchWindowMat);
        win.position.set(side * 9.32, 1.8, zOff);
        win.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        churchGroup.add(win);
      }
    }

    const portalArch = makeGothicWindowMesh(
      3.1,
      4.6,
      new THREE.MeshStandardMaterial({ color: 0x3b2416, roughness: 0.82 })
    );
    portalArch.position.set(0, -0.05, 18.56);
    churchGroup.add(portalArch);

    // Classic cream Plebania (Rectory) independently seated on its own terrain level
    const plebWX = x + 20.5;
    const plebWZ = z + 14.0;
    const plebFp = sampleFootprint(terrain, plebWX, plebWZ, 6.0, 7.8);
    const plebFloorY = Math.max(plebFp.avgY + 0.25, plebFp.maxY + 0.06);
    const plebania = new THREE.Group();
    plebania.position.set(20.5, plebFloorY, 14.0);
    const plebPlinth = createPlinthMesh(11.8, 15.3, 0.05, plebFp.minY - plebFloorY - 1.3, stoneMat);
    const plebBody = new THREE.Mesh(new THREE.BoxGeometry(11.5, 4.4, 15.0), creamMat);
    plebBody.position.y = 2.2;
    plebBody.castShadow = true;
    plebBody.receiveShadow = true;
    const plebRoof = new THREE.Mesh(new THREE.ConeGeometry(9.6, 3.4, 4), roofMat);
    plebRoof.rotation.y = Math.PI / 4;
    plebRoof.scale.set(1.0, 1.0, 1.28);
    plebRoof.position.y = 6.0;
    plebRoof.castShadow = true;
    plebania.add(plebPlinth, plebBody, plebRoof);
    const plebFrontGround = terrain.getHeightAt(plebWX, plebWZ + 8.6);
    if (plebFloorY - plebFrontGround > 0.25) {
      buildEntranceSteps(
        plebania,
        0,
        7.55,
        2.8,
        0.05,
        plebFrontGround - plebFloorY,
        0,
        1,
        stoneMat
      );
    }
    g.add(plebania);

    // Terrain-conforming churchyard wall, stone gate pillars & wrought-iron fence (z = 23.6, clear of front stairs)
    const wallZ = 23.6;
    for (const side of [-1, 1]) {
      const innerX = side * 3.8;
      const outerX = side * 11.8;
      const wall = buildTerrainConformingWall(
        terrain,
        x + Math.min(innerX, outerX),
        z + wallZ,
        x + Math.max(innerX, outerX),
        z + wallZ,
        0.78,
        0.45,
        ochreMat,
        2.0,
        0.8,
        x,
        z
      );
      g.add(wall);

      const postH = terrain.getHeightAt(x + side * 3.4, z + wallZ);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.65, 0.75), stoneMat);
      post.position.set(side * 3.4, postH + 0.52, wallZ);
      post.castShadow = true;
      g.add(post);

      const r0y = terrain.getHeightAt(x + innerX, z + wallZ) + 1.38;
      const r1y = terrain.getHeightAt(x + outerX, z + wallZ) + 1.38;
      const pA = new THREE.Vector3(innerX, r0y, wallZ);
      const pB = new THREE.Vector3(outerX, r1y, wallZ);
      const railLen = pA.distanceTo(pB);
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, railLen), ironMat);
      topRail.position.copy(pA).add(pB).multiplyScalar(0.5);
      topRail.lookAt(pB);
      g.add(topRail);

      for (let px = 4.2; px <= 11.4; px += 0.9) {
        const py = terrain.getHeightAt(x + side * px, z + wallZ);
        const picket = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.72, 5), ironMat);
        picket.position.set(side * px, py + 1.05, wallZ);
        g.add(picket);
      }
    }

    this.group.add(g);
    collision.addRect(x, z, 12.2, 19.8);
    collision.addRect(x + 20.5, z + 14.0, 6.2, 7.8);
  }

  private buildUlmaMuseum(
    x: number,
    z: number,
    terrain: TerrainSystem,
    collision: CollisionGrid
  ): void {
    // Faithful model based on Nizio Design International architecture & Wikimedia photo (ref_muzeum.jpg)
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    // Full 44x34m Memory Plaza centered at (2.0, 3.0) spanning z=-14..+20 so Corten house sits 100% cleanly on plaza
    const plazaFp = sampleFootprint(terrain, x + 2.0, z + 3.0, 21.5, 16.5);
    const plazaTopY = Math.max(plazaFp.avgY + 0.35, plazaFp.maxY + 0.08);
    const plazaBottomLocal = plazaFp.minY - plazaTopY - 1.8;

    const mGroup = new THREE.Group();
    mGroup.position.set(0, plazaTopY, 0);
    g.add(mGroup);

    const concretePbr = createConcretePBR();
    const cortenPbr = createCortenPBR();
    const granitePbr = createGranitePBR();

    const concreteMat = new THREE.MeshStandardMaterial({
      map: concretePbr.map,
      bumpMap: concretePbr.bumpMap || null,
      bumpScale: 0.08,
      color: 0xd0d4d9,
      roughness: 0.82,
    });
    const cortenMat = new THREE.MeshStandardMaterial({
      map: cortenPbr.map,
      bumpMap: cortenPbr.bumpMap || null,
      bumpScale: 0.14,
      roughness: 0.74,
      metalness: 0.3,
      side: THREE.DoubleSide,
    });
    const graniteMat = new THREE.MeshStandardMaterial({
      map: granitePbr.map,
      bumpMap: granitePbr.bumpMap || null,
      bumpScale: 0.12,
      roughness: 0.76,
      metalness: 0.08,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x1e2124,
      roughness: 0.45,
      metalness: 0.65,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x223645,
      roughness: 0.08,
      metalness: 0.72,
      transparent: true,
      opacity: 0.56,
    });
    if (this.atmo) {
      enhanceLandmarkMaterial(concreteMat, 'plaza', this.atmo, 'mus-plaza');
      enhanceLandmarkMaterial(cortenMat, 'corten', this.atmo, 'mus-corten');
      enhanceLandmarkMaterial(graniteMat, 'plaza', this.atmo, 'mus-granite');
      enhanceLandmarkMaterial(glassMat, 'glass', this.atmo, 'mus-glass');
    }
    this.memorialTileMat = new THREE.MeshStandardMaterial({
      color: 0xeef5fa,
      emissive: 0xdbeeff,
      emissiveIntensity: 0.65,
      roughness: 0.2,
    });

    // 1. Light architectural concrete Memory Plaza (Plac Pamięci) & retaining terrace (44x34m)
    const plaza = createPlinthMesh(44, 34, 0.0, plazaBottomLocal, concreteMat);
    plaza.position.x = 2.0;
    plaza.position.z = 3.0;
    mGroup.add(plaza);

    // Subtle dark steel parapet coping along outer front terrace edges (center 8.4m open for grand stairs)
    for (const seg of [
      { cx: -11.1, w: 17.8 },
      { cx: 15.1, w: 17.8 },
    ]) {
      const coping = new THREE.Mesh(new THREE.BoxGeometry(seg.w, 0.18, 0.28), darkSteelMat);
      coping.position.set(seg.cx, 0.09, 19.9);
      coping.castShadow = true;
      mGroup.add(coping);
    }

    // Crisp architectural concrete front staircase descending from Memory Plaza to graded lawn
    const frontGroundY = terrain.getHeightAt(x + 2.0, z + 22.2);
    buildEntranceSteps(
      mGroup,
      2.0,
      20.0,
      8.4,
      0.0,
      frontGroundY - plazaTopY,
      0,
      1,
      concreteMat,
      concreteMat,
      { terrain, originX: x, originY: plazaTopY, originZ: z }
    );
    terrain.registerWalkablePad({
      cx: x + 2.0,
      cz: z + 3.0,
      halfW: 21.8,
      halfD: 16.8,
      topY: plazaTopY,
      rampMargin: 0.5,
    });

    // 12 flush illuminated white plaques embedded in the concrete plaza (visible in ref_muzeum.jpg)
    const plazaTiles: [number, number][] = [
      [-8.5, 11.5], [-2.5, 14.2], [3.5, 11.8], [9.0, 15.2],
      [-5.5, 16.5], [1.2, 17.5], [7.2, 18.2], [-10.5, 14.8],
      [-1.0, 9.8], [5.8, 13.6], [12.0, 12.2], [-6.8, 8.8],
    ];
    for (const [tx, tz] of plazaTiles) {
      const tile = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.06, 0.45), this.memorialTileMat);
      tile.position.set(tx, 0.02, tz);
      mGroup.add(tile);
    }

    // Matching concrete foundation strip under the rear 3.8m of Corten house (z = -17.8..-14.0)
    const rearFp = sampleFootprint(terrain, x - 3.4, z - 15.9, 7.6, 2.0);
    const rearPlinth = createPlinthMesh(
      15.2,
      4.0,
      0.0,
      Math.min(plazaBottomLocal, rearFp.minY - plazaTopY - 1.4),
      concreteMat
    );
    rearPlinth.position.x = -3.4;
    rearPlinth.position.z = -15.9;
    mGroup.add(rearPlinth);

    // 2. Main Archetypal House Volume Clad ENTIRELY in Corten Steel (walls + flush gable roof, NO eaves!)
    const houseCenterX = -3.4;
    const hw = 7.6; // total width 15.2m
    const eaveH = 4.6;
    const ridgeH = 10.6;
    const zFront = 6.2;
    const zBack = -17.8;

    const cPos: number[] = [];
    const cUv: number[] = [];
    const cIdx: number[] = [];
    let cBase = 0;
    const addQuad = (
      p0: [number, number, number],
      p1: [number, number, number],
      p2: [number, number, number],
      p3: [number, number, number],
      uRep: number,
      vRep: number
    ) => {
      cPos.push(...p0, ...p1, ...p2, ...p3);
      cUv.push(0, 0, uRep, 0, uRep, vRep, 0, vRep);
      cIdx.push(cBase, cBase + 1, cBase + 2, cBase, cBase + 2, cBase + 3);
      cBase += 4;
    };
    const addTri = (
      p0: [number, number, number],
      p1: [number, number, number],
      p2: [number, number, number],
      uRep: number,
      vRep: number
    ) => {
      cPos.push(...p0, ...p1, ...p2);
      cUv.push(0, 0, uRep, 0, uRep * 0.5, vRep);
      cIdx.push(cBase, cBase + 1, cBase + 2);
      cBase += 3;
    };

    const y0 = 0.0;
    const yE = y0 + eaveH;
    const yR = y0 + ridgeH;
    const xL = houseCenterX - hw;
    const xR = houseCenterX + hw;
    const lenZ = zFront - zBack;
    const slopeLen = Math.hypot(hw, ridgeH - eaveH);

    // Front wall & front gable triangle (with sharp corten facade)
    addQuad([xL, y0, zFront], [xR, y0, zFront], [xR, yE, zFront], [xL, yE, zFront], 3.2, 1.4);
    addTri([xL, yE, zFront], [xR, yE, zFront], [houseCenterX, yR, zFront], 3.2, 1.5);
    // Back wall & back gable triangle
    addQuad([xR, y0, zBack], [xL, y0, zBack], [xL, yE, zBack], [xR, yE, zBack], 3.2, 1.4);
    addTri([xR, yE, zBack], [xL, yE, zBack], [houseCenterX, yR, zBack], 3.2, 1.5);
    // Left & right vertical walls
    addQuad([xL, y0, zBack], [xL, y0, zFront], [xL, yE, zFront], [xL, yE, zBack], lenZ / 4.2, 1.4);
    addQuad([xR, y0, zFront], [xR, y0, zBack], [xR, yE, zBack], [xR, yE, zFront], lenZ / 4.2, 1.4);
    // Left & right flush corten roof slopes
    addQuad([xL, yE, zBack], [xL, yE, zFront], [houseCenterX, yR, zFront], [houseCenterX, yR, zBack], lenZ / 4.2, slopeLen / 4.2);
    addQuad([xR, yE, zFront], [xR, yE, zBack], [houseCenterX, yR, zBack], [houseCenterX, yR, zFront], lenZ / 4.2, slopeLen / 4.2);

    const cortenBodyGeom = new THREE.BufferGeometry();
    cortenBodyGeom.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
    cortenBodyGeom.setAttribute('uv', new THREE.Float32BufferAttribute(cUv, 2));
    cortenBodyGeom.setIndex(cIdx);
    cortenBodyGeom.computeVertexNormals();
    const cortenBody = new THREE.Mesh(cortenBodyGeom, cortenMat);
    cortenBody.castShadow = true;
    cortenBody.receiveShadow = true;
    mGroup.add(cortenBody);

    // 3. Glazed "Gate" Entrance ("Brama") with vertical mullions & archival Ulma family photo inside
    const gateW = 5.4;
    const gateH = 4.0;
    const photoBack = new THREE.Mesh(
      new THREE.PlaneGeometry(gateW - 0.15, gateH - 0.1),
      new THREE.MeshStandardMaterial({
        map: makeArchivalFamilyPhotoTexture(),
        emissive: 0xdbe2e8,
        emissiveIntensity: 0.32,
        roughness: 0.35,
      })
    );
    photoBack.position.set(houseCenterX - 0.4, y0 + gateH * 0.5, zFront + 0.03);
    const gateGlass = new THREE.Mesh(new THREE.PlaneGeometry(gateW, gateH), glassMat);
    gateGlass.position.set(houseCenterX - 0.4, y0 + gateH * 0.5, zFront + 0.08);
    mGroup.add(photoBack, gateGlass);

    // Vertical dark steel mullions across the glass portal
    for (let mx = -gateW * 0.5; mx <= gateW * 0.5 + 0.01; mx += gateW / 3) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, gateH, 0.12), darkSteelMat);
      mullion.position.set(houseCenterX - 0.4 + mx, y0 + gateH * 0.5, zFront + 0.08);
      mGroup.add(mullion);
    }
    const topFrame = new THREE.Mesh(new THREE.BoxGeometry(gateW + 0.1, 0.1, 0.12), darkSteelMat);
    topFrame.position.set(houseCenterX - 0.4, y0 + gateH, zFront + 0.08);
    mGroup.add(topFrame);

    // Corten side doorway alcove frame right of the glass portal
    const alcoveFrame = new THREE.Mesh(new THREE.BoxGeometry(1.7, 3.8, 0.35), darkSteelMat);
    alcoveFrame.position.set(houseCenterX + 3.2, y0 + 1.9, zFront + 0.02);
    mGroup.add(alcoveFrame);

    // 4. Ascending Wedge Memory Wall Block (Ściana Pamięci) on the right side (ref_muzeum.jpg!)
    // Left face (facing plaza): dark speckled granite with long stepped horizontal memory strips
    // Front/right face: smooth raw concrete with entrance recess, louvers, concrete stairs & grass berm
    const wX0 = 4.4, wZ0 = -8.5, wH0 = 2.8;   // inner back corner near corten house
    const wX1 = 8.4, wZ1 = 10.6, wH1 = 6.9;   // sharp prow pointing toward plaza front-right
    const wX2 = 15.8, wZ2 = 5.4, wH2 = 5.6;   // right stair corner
    const wX3 = 14.0, wZ3 = -10.5, wH3 = 3.1; // back right corner

    const makeWallQuad = (
      ax: number, az: number, bx: number, bz: number, hA: number, hB: number, mat: THREE.Material
    ) => {
      const len = Math.hypot(bx - ax, bz - az);
      const geom = new THREE.BufferGeometry();
      geom.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          [
            ax, y0, az,
            bx, y0, bz,
            bx, y0 + hB, bz,
            ax, y0 + hA, az,
          ],
          3
        )
      );
      geom.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, len / 4, 0, len / 4, 1.5, 0, 1.5], 2));
      geom.setIndex([0, 1, 2, 0, 2, 3]);
      geom.computeVertexNormals();
      const mesh = new THREE.Mesh(geom, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mGroup.add(mesh);
    };

    // Sloped granite Memory Wall facing left-front plaza
    makeWallQuad(wX1, wZ1, wX0, wZ0, wH1, wH0, graniteMat);
    // Smooth concrete front-right facade & back wall
    makeWallQuad(wX2, wZ2, wX1, wZ1, wH2, wH1, concreteMat);
    makeWallQuad(wX3, wZ3, wX2, wZ2, wH3, wH2, concreteMat);

    // Wedge sloped concrete roof cap
    const wRoofGeom = new THREE.BufferGeometry();
    wRoofGeom.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          wX0, y0 + wH0, wZ0,
          wX1, y0 + wH1, wZ1,
          wX2, y0 + wH2, wZ2,
          wX3, y0 + wH3, wZ3,
        ],
        3
      )
    );
    wRoofGeom.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    wRoofGeom.setIndex([0, 1, 2, 0, 2, 3]);
    wRoofGeom.computeVertexNormals();
    const wRoof = new THREE.Mesh(wRoofGeom, concreteMat);
    wRoof.receiveShadow = true;
    mGroup.add(wRoof);

    // Stepped horizontal granite/steel memory strips along the sloped granite wall (as seen in ref_muzeum.jpg)
    const wallDx = wX1 - wX0;
    const wallDz = wZ1 - wZ0;
    const wallLen = Math.hypot(wallDx, wallDz);
    const wallYaw = Math.atan2(wallDx, wallDz);
    const normX = -wallDz / wallLen;
    const normZ = wallDx / wallLen;

    for (let s = 0; s < 7; s++) {
      const stripLen = 6.5 + ((s * 3.1) % 10.5);
      const tMid = 0.35 + (s / 6) * 0.42;
      const sx = wX0 + wallDx * tMid + normX * 0.08;
      const sz = wZ0 + wallDz * tMid + normZ * 0.08;
      const sy = y0 + 1.45 + s * 0.42;
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.14, Math.min(stripLen, wallLen * 0.72)),
        darkSteelMat
      );
      strip.position.set(sx, sy, sz);
      strip.rotation.y = wallYaw;
      mGroup.add(strip);
    }

    // Recessed entrance niche & louvers on front-right concrete facade + mast
    const sideAngle = Math.atan2(wX2 - wX1, wZ2 - wZ1);
    const sideGroup = new THREE.Group();
    sideGroup.position.set(wX1 + (wX2 - wX1) * 0.25, y0, wZ1 + (wZ2 - wZ1) * 0.25);
    sideGroup.rotation.y = sideAngle + Math.PI / 2;
    const entryRecess = new THREE.Mesh(new THREE.BoxGeometry(1.8, 3.6, 0.6), darkSteelMat);
    entryRecess.position.set(0, 1.8, -0.1);
    const louverTop = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.4, 0.15), darkSteelMat);
    louverTop.position.set(2.4, 3.6, 0.05);
    const louverBot = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 0.15), darkSteelMat);
    louverBot.position.set(0.1, 4.4, 0.05);
    const mastPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 3.0, 6), concreteMat);
    mastPole.position.set(0.2, 7.6, -1.2);
    sideGroup.add(entryRecess, louverTop, louverBot, mastPole);
    mGroup.add(sideGroup);

    // Concrete exterior stairs + steel handrail ascending green grass berm on far right
    const grassBermMat = new THREE.MeshStandardMaterial({ color: 0x4c7c35, roughness: 0.92 });
    const bermGeom = new THREE.BufferGeometry();
    bermGeom.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          14.8, y0, 8.8,
          21.5, y0, 8.8,
          21.5, y0 + 4.4, -2.5,
          14.8, y0 + 4.4, -2.5,
        ],
        3
      )
    );
    bermGeom.setIndex([0, 1, 2, 0, 2, 3]);
    bermGeom.computeVertexNormals();
    const berm = new THREE.Mesh(bermGeom, grassBermMat);
    berm.receiveShadow = true;
    mGroup.add(berm);

    // Clean closed right-side outer triangle & rear wall flush with plaza top (y0 = 0)
    const bermSideGeom = new THREE.BufferGeometry();
    bermSideGeom.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          21.5, y0, 8.8,
          21.5, y0, -2.5,
          21.5, y0 + 4.4, -2.5,
        ],
        3
      )
    );
    bermSideGeom.setIndex([0, 1, 2]);
    bermSideGeom.computeVertexNormals();
    const bermSide = new THREE.Mesh(bermSideGeom, grassBermMat);
    bermSide.receiveShadow = true;
    mGroup.add(bermSide);

    const bermBackGeom = new THREE.BufferGeometry();
    bermBackGeom.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          21.5, y0, -2.5,
          14.8, y0, -2.5,
          14.8, y0 + 4.4, -2.5,
          21.5, y0 + 4.4, -2.5,
        ],
        3
      )
    );
    bermBackGeom.setIndex([0, 1, 2, 0, 2, 3]);
    bermBackGeom.computeVertexNormals();
    const bermBack = new THREE.Mesh(bermBackGeom, grassBermMat);
    bermBack.receiveShadow = true;
    mGroup.add(bermBack);

    for (let st = 0; st < 12; st++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.34, 0.72), concreteMat);
      step.position.set(13.6, y0 + 0.17 + st * 0.34, 7.4 - st * 0.7);
      step.castShadow = true;
      step.receiveShadow = true;
      mGroup.add(step);
    }
    const railBar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 9.6), darkSteelMat);
    railBar.position.set(14.6, y0 + 3.0, 3.4);
    railBar.rotation.x = 0.46;
    mGroup.add(railBar);

    const musSign = new THREE.Mesh(
      new THREE.PlaneGeometry(5.8, 1.0),
      new THREE.MeshStandardMaterial({
        map: makeMonumentPlaqueTexture('MUZEUM RODZINY ULMÓW', 'Markowa 1487 • Podkarpacie'),
        roughness: 0.4,
      })
    );
    musSign.position.set(houseCenterX, yE + 0.4, zFront + 0.1);
    mGroup.add(musSign);

    this.group.add(g);
    collision.addRect(x + houseCenterX, z - 5.5, 8.0, 12.2);
    collision.addRect(x + 10.5, z + 1.0, 5.2, 9.5);
  }

  private buildMemorialOrchard(
    x: number,
    z: number,
    terrain: TerrainSystem,
    collision: CollisionGrid
  ): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    const graniteMat = new THREE.MeshStandardMaterial({ color: 0x575b61, roughness: 0.6 });
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0x8d6e3f,
      metalness: 0.62,
      roughness: 0.34,
    });
    const pathMat = new THREE.MeshStandardMaterial({ color: 0xa49b8d, roughness: 0.9 });
    if (this.atmo) {
      enhanceLandmarkMaterial(graniteMat, 'plaza', this.atmo, 'orch-granite');
      enhanceLandmarkMaterial(pathMat, 'plaza', this.atmo, 'orch-path');
    }

    // Subtle flush gravel cross paths following the orchard lawn
    const path1 = buildTerrainConformingPath(
      terrain,
      x - 14,
      z,
      x + 14,
      z,
      2.4,
      pathMat,
      0.05,
      0.28,
      2.0,
      x,
      z
    );
    const path2 = buildTerrainConformingPath(
      terrain,
      x,
      z - 14,
      x,
      z + 14,
      2.4,
      pathMat,
      0.05,
      0.28,
      2.0,
      x,
      z
    );
    g.add(path1, path2);

    // Central granite monument on a dignified low pedestal
    const monFp = sampleFootprint(terrain, x, z, 4.7, 4.7);
    const monTopY = Math.max(monFp.avgY + 0.22, monFp.maxY + 0.08);
    const monGroup = new THREE.Group();
    monGroup.position.set(0, monTopY, 0);
    const step1 = createPlinthMesh(9.2, 9.2, 0.0, monFp.minY - monTopY - 1.2, graniteMat);
    const step2 = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.6, 6.6), graniteMat);
    step2.position.y = 0.3;
    monGroup.add(step1, step2);

    terrain.registerWalkablePad({
      cx: x,
      cz: z,
      halfW: 4.6,
      halfD: 4.6,
      topY: monTopY,
      rampMargin: 1.8,
    });

    const obelisk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.98, 5.8, 4),
      graniteMat
    );
    obelisk.rotation.y = Math.PI / 4;
    obelisk.position.set(0, 3.35, -1.2);
    obelisk.castShadow = true;
    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.1),
      new THREE.MeshStandardMaterial({
        map: makeMonumentPlaqueTexture('RODZINIE ULMÓW', 'Ratując życie innych, złożyli własne'),
        roughness: 0.4,
      })
    );
    plaque.position.set(0, 1.65, -0.45);
    monGroup.add(obelisk, plaque);

    for (let i = 0; i < 9; i++) {
      const col = (i % 5) - 2;
      const row = Math.floor(i / 5);
      const urn = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.14, 0.58, 12),
        bronzeMat
      );
      urn.position.set(col * 0.88, 0.89, 0.8 + row * 0.98);
      urn.castShadow = true;
      monGroup.add(urn);
    }
    g.add(monGroup);

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4d3726, roughness: 0.92 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x4d633c, roughness: 0.88 });
    const leafDarkMat = new THREE.MeshStandardMaterial({ color: 0x3b4e2f, roughness: 0.9 });
    const blossomMat = new THREE.MeshStandardMaterial({ color: 0xc4a0a6, roughness: 0.86 });
    const treeCoords: [number, number][] = [
      [-7.5, -7.5],
      [7.5, -7.5],
      [-7.5, 7.5],
      [7.5, 7.5],
      [-11.5, -3.5],
      [11.5, -3.5],
      [-11.5, 3.5],
      [11.5, 3.5],
    ];
    treeCoords.forEach(([sx, sz], idx) => {
      if (idx < 4) {
        const tx = sx * 0.65;
        const tz = sz * 0.65;
        const tabY = terrain.getHeightAt(x + tx, z + tz);
        const tablet = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.45, 0.7), graniteMat);
        tablet.position.set(tx, tabY + 0.175, tz);
        tablet.castShadow = true;
        g.add(tablet);
      }
      const ty = terrain.getHeightAt(x + sx, z + sz);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 2.2, 7), trunkMat);
      trunk.position.set(sx, ty + 0.7, sz);
      const c1 = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1.18, 1),
        idx % 3 === 0 ? blossomMat : leafMat
      );
      c1.scale.set(1.15, 0.88, 1.05);
      c1.position.set(sx, ty + 2.45, sz);
      c1.castShadow = true;
      const c2 = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.86, 1),
        idx % 3 === 0 ? leafMat : leafDarkMat
      );
      c2.scale.set(1.08, 0.82, 0.96);
      c2.position.set(sx + 0.58, ty + 2.22, sz + 0.32);
      g.add(trunk, c1, c2);
    });

    this.group.add(g);
    collision.addRect(x, z, 4.6, 4.6);
  }

  private buildSkansen(
    x: number,
    z: number,
    terrain: TerrainSystem,
    collision: CollisionGrid
  ): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    const timberPbr = createStuccoPBR('#ebeae3', true, false);
    const plainTimberPbr = createStuccoPBR('#563a25', true, false);
    const thatchPbr = createRoofTilePBR('#9a804d', 'thatch');
    const brickPbr = createBrickPBR('#8f3f31');
    const stonePbr = createStoneWallPBR();

    const darkLogMat = new THREE.MeshStandardMaterial({
      map: timberPbr.map,
      normalMap: timberPbr.normalMap || null,
      roughnessMap: timberPbr.roughnessMap || null,
      roughness: 0.9,
    });
    const plainLogMat = new THREE.MeshStandardMaterial({
      map: plainTimberPbr.map,
      normalMap: plainTimberPbr.normalMap || null,
      roughness: 0.9,
    });
    const whiteLimeMat = new THREE.MeshStandardMaterial({
      color: 0xebeae3,
      roughness: 0.88,
    });
    const brickChimneyMat = new THREE.MeshStandardMaterial({
      map: brickPbr.map,
      normalMap: brickPbr.normalMap || null,
      roughness: 0.86,
    });
    const warmWindowFrameMat = new THREE.MeshStandardMaterial({
      color: 0x7a4c25,
      roughness: 0.78,
    });
    const podmurMat = new THREE.MeshStandardMaterial({
      map: stonePbr.map,
      bumpMap: stonePbr.bumpMap,
      bumpScale: 0.12,
      roughness: 0.88,
    });
    if (this.atmo) {
      enhanceLandmarkMaterial(darkLogMat, 'timber', this.atmo, 'sk-log');
      enhanceLandmarkMaterial(plainLogMat, 'timber', this.atmo, 'sk-plain');
      enhanceLandmarkMaterial(brickChimneyMat, 'brick', this.atmo, 'sk-brick');
      enhanceLandmarkMaterial(podmurMat, 'plaza', this.atmo, 'sk-stone');
    }
    const thatchMat = new THREE.MeshStandardMaterial({
      map: thatchPbr.map,
      bumpMap: thatchPbr.bumpMap,
      bumpScale: 0.18,
      roughness: 0.94,
      side: THREE.DoubleSide,
    });
    const blueTrimMat = new THREE.MeshStandardMaterial({ color: 0x3b6ea5, roughness: 0.72 });
    const postWoodMat = new THREE.MeshStandardMaterial({ color: 0x4b3220, roughness: 0.92 });
    this.cottageGlowMat = new THREE.MeshStandardMaterial({
      color: 0x243440,
      emissive: 0xffba5c,
      emissiveIntensity: 0.15,
      roughness: 0.25,
    });

    // 0. Arched Wooden Entrance Gate (Brama Skansenu) snapped to terrain
    const gLeftY = terrain.getHeightAt(x - 2.4, z + 15.6);
    const gRightY = terrain.getHeightAt(x + 2.4, z + 15.6);
    const gateTopY = Math.max(gLeftY, gRightY);
    const gateMinY = Math.min(gLeftY, gRightY);
    const gate = new THREE.Group();
    gate.position.set(0, gateTopY, 15.6);
    for (const gx of [-2.4, 2.4]) {
      const postBottom = gateMinY - gateTopY - 0.8;
      const postH = 3.1 - postBottom;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, postH, 8), postWoodMat);
      post.position.set(gx, postBottom + postH * 0.5, 0);
      post.castShadow = true;
      gate.add(post);
    }
    const gateRoof = makeGableRoofMesh(5.8, 1.6, 1.0, thatchMat);
    gateRoof.rotation.y = Math.PI / 2;
    gateRoof.position.set(0, 3.0, 0);
    const gateSign = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 0.78),
      new THREE.MeshStandardMaterial({
        map: makeMonumentPlaqueTexture('SKANSEN • MUZEUM WSI MARKOWA', 'Zagroda Kmieca z 1874 r. • Wiatrak z 1946 r.'),
        roughness: 0.55,
      })
    );
    gateSign.position.set(0, 2.6, 0.12);
    gate.add(gateRoof, gateSign);
    g.add(gate);

    // 1. Chałupa Kmieca (1874) anchored to its own terrain footprint
    const cotWX = x - 8;
    const cotWZ = z - 4;
    const cotFp = sampleFootprint(terrain, cotWX, cotWZ, 7.1, 4.1);
    const cottageY = Math.max(cotFp.avgY + 0.22, cotFp.maxY + 0.06);
    const cottage = new THREE.Group();
    cottage.position.set(-8, cottageY, -4);

    const foundation = createPlinthMesh(13.9, 7.9, 0.0, cotFp.minY - cottageY - 1.2, podmurMat);
    const baseWall = new THREE.Mesh(new THREE.BoxGeometry(13.6, 3.0, 7.6), darkLogMat);
    baseWall.position.y = 1.33;
    baseWall.castShadow = true;
    baseWall.receiveShadow = true;
    cottage.add(foundation, baseWall);

    const izba = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.9, 7.72), whiteLimeMat);
    izba.position.set(-3.4, 1.33, 0);
    const siwka = new THREE.Mesh(new THREE.BoxGeometry(6.44, 0.45, 7.76), blueTrimMat);
    siwka.position.set(-3.4, 0.08, 0);
    cottage.add(izba, siwka);

    const flowerMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.8 });
    for (const wx of [-4.8, -2.0]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.15, 7.82), warmWindowFrameMat);
      win.position.set(wx, 1.38, 0);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 7.86), this.cottageGlowMat);
      glass.position.set(wx, 1.38, 0);
      const fbox = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.25, 0.3), postWoodMat);
      fbox.position.set(wx, 0.68, 4.02);
      const flowers = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.2, 0.24), flowerMat);
      flowers.position.set(wx, 0.85, 4.02);
      cottage.add(win, glass, fbox, flowers);
    }

    const cDoor = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.1, 0.16), postWoodMat);
    cDoor.position.set(1.8, 0.88, 3.82);
    const cDoorGround = terrain.getHeightAt(cotWX + 1.8, cotWZ + 4.8);
    if (cottageY - cDoorGround > 0.22) {
      buildEntranceSteps(cottage, 1.8, 3.88, 1.5, 0.0, cDoorGround - cottageY, 0, 1, podmurMat);
    }
    // Rustic split-log bench on stump feet beneath front windows (ref_skansen.jpg)
    const benchGroundLocal = terrain.getHeightAt(cotWX - 3.4, cotWZ + 4.15) - cottageY;
    const benchTopLocal = Math.max(0.18, benchGroundLocal + 0.55);
    const cBench = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.22, 0.48), postWoodMat);
    cBench.position.set(-3.4, benchTopLocal, 4.15);
    for (const bx of [-4.6, -2.2]) {
      const legBottom = terrain.getHeightAt(cotWX + bx, cotWZ + 4.15) - cottageY - 0.35;
      const legH = Math.max(0.45, benchTopLocal - legBottom);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, legH, 7), postWoodMat);
      leg.position.set(bx, legBottom + legH * 0.5, 4.15);
      cottage.add(leg);
    }
    cottage.add(cDoor, cBench);

    for (const px of [-6.5, -3.2, 0.1, 3.4, 6.5]) {
      for (const pz of [-4.3, 4.3]) {
        const postBottom = terrain.getHeightAt(cotWX + px, cotWZ + pz) - cottageY - 0.5;
        const postTop = 2.76;
        const postH = Math.max(2.0, postTop - postBottom);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, postH, 8), postWoodMat);
        post.position.set(px, postBottom + postH * 0.5, pz);
        post.castShadow = true;
        cottage.add(post);
      }
    }

    const cottageRoof = makeGableRoofMesh(15.4, 9.8, 3.9, thatchMat);
    cottageRoof.rotation.y = Math.PI / 2;
    cottageRoof.position.set(0, 2.78, 0);
    // Crossed wooden ridge pegs (koźliny) along thatch ridge (ref_skansen.jpg)
    for (let kx = -6.0; kx <= 6.0; kx += 2.0) {
      for (const rotZ of [-0.45, 0.45]) {
        const peg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.85, 0.08), postWoodMat);
        peg.position.set(kx, 6.78, 0);
        peg.rotation.x = rotZ;
        cottage.add(peg);
      }
    }
    cottage.add(cottageRoof);

    const gableShape = new THREE.Shape();
    gableShape.moveTo(-3.8, 0);
    gableShape.lineTo(3.8, 0);
    gableShape.lineTo(0, 3.5);
    gableShape.closePath();
    const gableGeom = new THREE.ShapeGeometry(gableShape);
    for (const side of [-1, 1]) {
      const gable = new THREE.Mesh(gableGeom, postWoodMat);
      gable.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      gable.position.set(side * 6.82, 2.78, 0);
      cottage.add(gable);
    }

    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.6, 0.95), brickChimneyMat);
    chimney.position.set(-1.5, 6.43, 0);
    cottage.add(chimney);

    // Traditional whitewashed tree trunks flanking cottage yard snapped to terrain (ref_skansen.jpg)
    const canopyGreen = new THREE.MeshStandardMaterial({ color: 0x455c35, roughness: 0.9 });
    const canopyDark = new THREE.MeshStandardMaterial({ color: 0x364a2b, roughness: 0.92 });
    for (const tx of [-16.5, 0.2]) {
      const ty = terrain.getHeightAt(x + tx, z + 2.5);
      const wTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 2.4, 8), whiteLimeMat);
      wTrunk.position.set(tx, ty + 0.8, 2.5);
      const uTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 2.2, 8), postWoodMat);
      uTrunk.position.set(tx, ty + 2.9, 2.5);
      // Organic multi-lobed crown (calm Podkarpackie olive palette instead of bright spheres)
      const lobeOffsets: [number, number, number, number, boolean][] = [
        [0, 4.9, 0, 1.55, false],
        [0.95, 4.35, 0.55, 1.22, true],
        [-0.9, 4.45, -0.45, 1.28, false],
        [0.25, 4.2, -0.92, 1.15, true],
        [-0.3, 5.45, 0.25, 1.12, false],
      ];
      g.add(wTrunk, uTrunk);
      for (const [ox, oy, oz, rad, dark] of lobeOffsets) {
        const lobe = new THREE.Mesh(
          new THREE.DodecahedronGeometry(rad, 1),
          dark ? canopyDark : canopyGreen
        );
        lobe.scale.set(1.12, 0.86, 1.04);
        lobe.position.set(tx + ox, ty + oy, 2.5 + oz);
        lobe.castShadow = true;
        g.add(lobe);
      }
    }

    g.add(cottage);
    collision.addRect(cotWX, cotWZ, 7.4, 4.5);

    // 2. Wiatrak Koźlak (1946) — stone pad, kozioł, balcony, stairs, dyszel & lattice sails
    const millWX = x + 12.5;
    const millWZ = z - 2;
    const millFp = sampleFootprint(terrain, millWX, millWZ, 2.5, 2.8);
    const millY = Math.max(millFp.avgY + 0.22, millFp.maxY + 0.06);
    const mill = new THREE.Group();
    mill.position.set(12.5, millY, -2);

    const millPad = createPlinthMesh(3.6, 3.6, 0.0, millFp.minY - millY - 1.2, podmurMat);
    mill.add(millPad);

    const sztandar = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 3.0, 8), postWoodMat);
    sztandar.position.y = 1.5;
    mill.add(sztandar);
    for (const sx of [-1.2, 1.2]) {
      for (const sz of [-1.2, 1.2]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.8, 6), postWoodMat);
        strut.position.set(sx * 0.65, 1.25, sz * 0.65);
        strut.rotation.z = sx > 0 ? 0.42 : -0.42;
        strut.rotation.x = sz > 0 ? -0.42 : 0.42;
        mill.add(strut);
      }
    }

    const millBody = new THREE.Mesh(new THREE.BoxGeometry(4.6, 6.2, 5.4), plainLogMat);
    millBody.position.y = 5.3;
    millBody.castShadow = true;
    mill.add(millBody);

    const balcony = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.18, 1.5), postWoodMat);
    balcony.position.set(0, 3.0, -3.4);
    const stairs = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.2, 3.8), postWoodMat);
    stairs.rotation.x = -0.68;
    stairs.position.set(0, 1.7, -4.9);
    mill.add(balcony, stairs);

    const millRoof = makeGableRoofMesh(6.2, 5.4, 2.4, thatchMat);
    millRoof.position.set(0, 8.35, 0);
    mill.add(millRoof);

    const wheelGroundLocal = terrain.getHeightAt(millWX, millWZ - 8.3) - millY;
    const dyszel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 7.6, 6), postWoodMat);
    dyszel.rotation.x = Math.PI / 2.55;
    dyszel.position.set(0, 2.2, -5.2);
    const dWheel = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.06, 6, 12), postWoodMat);
    dWheel.rotation.y = Math.PI / 2;
    dWheel.position.set(0, wheelGroundLocal + 0.45, -8.3);
    mill.add(dyszel, dWheel);

    const sailHub = new THREE.Group();
    sailHub.position.set(0, 6.7, 2.95);
    const sailClothMat = new THREE.MeshStandardMaterial({
      color: 0xdccbb0,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });

    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      arm.rotation.z = (i * Math.PI) / 2;
      const spar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 5.8, 0.22), postWoodMat);
      spar.position.y = 2.9;
      arm.add(spar);
      for (let r = 1.4; r <= 5.4; r += 0.72) {
        const rung = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.07, 0.07), postWoodMat);
        rung.position.set(0.62, r, 0.04);
        arm.add(rung);
      }
      const lattice = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 4.1), sailClothMat);
      lattice.position.set(0.62, 3.4, 0.06);
      arm.add(lattice);
      sailHub.add(arm);
    }
    mill.add(sailHub);
    this.windmillSails = sailHub;

    g.add(mill);
    collision.addRect(millWX, millWZ, 2.9, 3.1);

    // 3. Dedicated Kuźnia zrębowa (Blacksmith Forge) with stone plinth, anvil & hearth chimney
    const forgeWX = x + 11.5;
    const forgeWZ = z + 9.5;
    const forgeFp = sampleFootprint(terrain, forgeWX, forgeWZ, 3.5, 2.8);
    const forgeY = Math.max(forgeFp.avgY + 0.22, forgeFp.maxY + 0.06);
    const forge = new THREE.Group();
    forge.position.set(11.5, forgeY, 9.5);
    const forgePlinth = createPlinthMesh(7.0, 5.6, 0.0, forgeFp.minY - forgeY - 1.2, podmurMat);
    const forgeBody = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.1, 5.4), plainLogMat);
    forgeBody.position.y = 1.55;
    forgeBody.castShadow = true;
    const forgeRoof = makeGableRoofMesh(7.6, 6.6, 2.5, thatchMat);
    forgeRoof.rotation.y = Math.PI / 2;
    forgeRoof.position.y = 3.1;
    const forgeChimney = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.0, 0.9), podmurMat);
    forgeChimney.position.set(1.8, 5.05, 0.8);
    const anvilGroundLocal = terrain.getHeightAt(forgeWX - 2.5, forgeWZ - 3.5) - forgeY;
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 1.1, 8), postWoodMat);
    stump.position.set(-2.5, anvilGroundLocal + 0.2, -3.5);
    const anvil = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.28, 0.25),
      new THREE.MeshStandardMaterial({ color: 0x262a2e, metalness: 0.75, roughness: 0.35 })
    );
    anvil.position.set(-2.5, anvilGroundLocal + 0.88, -3.5);
    forge.add(forgePlinth, forgeBody, forgeRoof, forgeChimney, stump, anvil);
    g.add(forge);
    collision.addRect(forgeWX, forgeWZ, 3.6, 2.9);

    // 4. Spichlerz (Sołek) near Chałupa
    const solekWX = x + 3.2;
    const solekWZ = z - 5.5;
    const solekFp = sampleFootprint(terrain, solekWX, solekWZ, 2.2, 1.9);
    const solekY = Math.max(solekFp.avgY + 0.22, solekFp.maxY + 0.06);
    const solek = new THREE.Group();
    solek.position.set(3.2, solekY, -5.5);
    const solekPlinth = createPlinthMesh(4.4, 3.8, 0.0, solekFp.minY - solekY - 1.2, podmurMat);
    const solekBody = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 3.6), plainLogMat);
    solekBody.position.y = 1.3;
    solekBody.castShadow = true;
    const solekRoof = makeGableRoofMesh(4.8, 4.2, 1.8, thatchMat);
    solekRoof.rotation.y = Math.PI / 2;
    solekRoof.position.y = 2.6;
    solek.add(solekPlinth, solekBody, solekRoof);
    g.add(solek);
    collision.addRect(solekWX, solekWZ, 2.3, 2.0);

    // 5. Studnia z żurawiem snapped to terrain
    const wellY = terrain.getHeightAt(x + 2.4, z + 2.6);
    const well = new THREE.Group();
    well.position.set(2.4, wellY, 2.6);
    const wellBox = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.6, 1.7), plainLogMat);
    wellBox.position.y = 0.3;
    wellBox.castShadow = true;
    const sweepPost = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.7, 6), postWoodMat);
    sweepPost.position.set(1.8, 1.35, 0);
    const sweepArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 5.2, 6), postWoodMat);
    sweepArm.rotation.z = Math.PI / 2.35;
    sweepArm.position.set(0.8, 3.2, 0);
    const bucketRope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.6, 4), postWoodMat);
    bucketRope.position.set(-0.9, 2.0, 0);
    well.add(wellBox, sweepPost, sweepArm, bucketRope);
    g.add(well);

    // 6. Wóz drabiniasty & Ul kłodowy snapped to terrain
    const cartY = terrain.getHeightAt(x + 2.5, z + 9.0);
    const cart = new THREE.Group();
    cart.position.set(2.5, cartY, 9.0);
    cart.rotation.y = 0.35;
    const cartBed = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.25, 3.2), postWoodMat);
    cartBed.position.y = 0.72;
    cartBed.castShadow = true;
    cart.add(cartBed);
    for (const side of [-0.72, 0.72]) {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.75, 3.1), postWoodMat);
      rack.position.set(side, 1.15, 0);
      cart.add(rack);
      for (const wz of [-1.05, 1.05]) {
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.06, 6, 14), postWoodMat);
        wheel.rotation.y = Math.PI / 2;
        wheel.position.set(side * 1.12, 0.45, wz);
        cart.add(wheel);
      }
    }
    g.add(cart);

    const hiveY = terrain.getHeightAt(x - 12.5, z + 3.0);
    const hive = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 1.55, 8), postWoodMat);
    hive.position.set(-12.5, hiveY + 0.48, 3.0);
    const hiveCap = new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.45, 6), thatchMat);
    hiveCap.position.set(-12.5, hiveY + 1.48, 3.0);
    g.add(hive, hiveCap);

    // 7. Bocianie gniazdo snapped to terrain
    const storkY = terrain.getHeightAt(x - 14.5, z + 7.0);
    const storkPole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 8.2, 7), postWoodMat);
    storkPole.position.set(-14.5, storkY + 3.5, 7.0);
    storkPole.castShadow = true;
    const nest = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 0.55, 0.55, 10),
      new THREE.MeshStandardMaterial({ color: 0x62482c, roughness: 0.95 })
    );
    nest.position.set(-14.5, storkY + 7.65, 7.0);
    const storkBody = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.13, 0.24, 4, 8),
      whiteLimeMat
    );
    storkBody.rotation.x = Math.PI / 3;
    storkBody.position.set(-14.5, storkY + 8.2, 7.0);
    const storkBeak = new THREE.Mesh(
      new THREE.ConeGeometry(0.04, 0.28, 5),
      new THREE.MeshStandardMaterial({ color: 0xd9381e })
    );
    storkBeak.rotation.x = Math.PI / 2;
    storkBeak.position.set(-14.5, storkY + 8.4, 7.35);
    g.add(storkPole, nest, storkBody, storkBeak);

    // 8. Thatched Stodoła (Barn) independently seated with stone plinth
    const barnWX = x - 3.5;
    const barnWZ = z + 10;
    const barnFp = sampleFootprint(terrain, barnWX, barnWZ, 5.4, 3.2);
    const barnY = Math.max(barnFp.avgY + 0.22, barnFp.maxY + 0.06);
    const barnGroup = new THREE.Group();
    barnGroup.position.set(-3.5, barnY, 10);

    const barnPlinth = createPlinthMesh(10.7, 6.4, 0.0, barnFp.minY - barnY - 1.2, podmurMat);
    const barn = new THREE.Mesh(new THREE.BoxGeometry(10.5, 3.4, 6.2), plainLogMat);
    barn.position.set(0, 1.7, 0);
    barn.castShadow = true;
    const barnDoor = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.7, 0.16), postWoodMat);
    barnDoor.position.set(0, 1.35, -3.14);
    const barnRoof = makeGableRoofMesh(11.4, 7.2, 3.1, thatchMat);
    barnRoof.rotation.y = Math.PI / 2;
    barnRoof.position.set(0, 3.35, 0);
    barnGroup.add(barnPlinth, barn, barnDoor, barnRoof);

    const barnGableShape = new THREE.Shape();
    barnGableShape.moveTo(-3.1, 0);
    barnGableShape.lineTo(3.1, 0);
    barnGableShape.lineTo(0, 3.0);
    barnGableShape.closePath();
    const barnGableGeom = new THREE.ShapeGeometry(barnGableShape);
    for (const side of [-1, 1]) {
      const bg = new THREE.Mesh(barnGableGeom, plainLogMat);
      bg.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      bg.position.set(side * 5.25, 3.35, 0);
      barnGroup.add(bg);
    }
    g.add(barnGroup);
    collision.addRect(barnWX, barnWZ, 5.5, 3.4);

    // Terrain-conforming rustic timber fence framing Skansen yard
    g.add(
      buildTerrainConformingRailFence(
        terrain,
        x - 16,
        z + 15.5,
        x - 2.8,
        z + 15.5,
        1.2,
        3.3,
        [0.55, 1.0],
        postWoodMat,
        x,
        z
      )
    );
    g.add(
      buildTerrainConformingRailFence(
        terrain,
        x + 2.8,
        z + 15.5,
        x + 18,
        z + 15.5,
        1.2,
        3.3,
        [0.55, 1.0],
        postWoodMat,
        x,
        z
      )
    );

    this.group.add(g);
  }

  private buildCemetery(
    x: number,
    z: number,
    terrain: TerrainSystem,
    collision: CollisionGrid
  ): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    const stonePbr = createStoneWallPBR();
    const stoneMat = new THREE.MeshStandardMaterial({
      map: stonePbr.map,
      bumpMap: stonePbr.bumpMap,
      bumpScale: 0.12,
      roughness: 0.85,
    });
    const darkMarbleMat = new THREE.MeshStandardMaterial({ color: 0x262a2f, roughness: 0.38 });
    if (this.atmo) {
      enhanceLandmarkMaterial(stoneMat, 'plaza', this.atmo, 'cem-stone');
      enhanceLandmarkMaterial(darkMarbleMat, 'plaza', this.atmo, 'cem-marble');
    }
    this.candleMat = new THREE.MeshStandardMaterial({
      color: 0xff9e3d,
      emissive: 0xff6f1a,
      emissiveIntensity: 0.6,
      roughness: 0.3,
    });

    const cy = terrain.getHeightAt(x, z);
    const crossBase = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.6, 1.7), stoneMat);
    crossBase.position.y = cy;
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.32, 4.6, 0.32), stoneMat);
    crossV.position.y = cy + 2.6;
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.28, 0.28), stoneMat);
    crossH.position.y = cy + 3.7;
    crossV.castShadow = true;
    g.add(crossBase, crossV, crossH);

    // Ulma Tomb with tailored dark marble plinth seated solidly on slope
    const uFp = sampleFootprint(terrain, x + 4.5, z + 2.0, 1.4, 1.9);
    const uTopY = uFp.maxY + 0.72;
    const uBaseH = Math.max(0.8, uTopY - (uFp.minY - 0.9));
    const ulmaTomb = new THREE.Mesh(new THREE.BoxGeometry(2.7, uBaseH, 3.7), darkMarbleMat);
    ulmaTomb.position.set(4.5, uTopY - uBaseH * 0.5, 2.0);
    ulmaTomb.castShadow = true;
    ulmaTomb.receiveShadow = true;
    const ulmaStele = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.8, 0.35), darkMarbleMat);
    ulmaStele.position.set(4.5, uTopY + 0.9, 0.3);
    g.add(ulmaTomb, ulmaStele);

    for (const cx of [3.7, 4.5, 5.3]) {
      const znicz = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.24, 6), this.candleMat);
      znicz.position.set(cx, uTopY + 0.12, 2.9);
      g.add(znicz);
    }

    // Terrain-conforming stone perimeter walls on all 4 sides with East & South entrance gates + stone pillars
    // North wall (full)
    g.add(buildTerrainConformingWall(terrain, x - 12, z - 12.5, x + 12, z - 12.5, 1.15, 0.45, stoneMat, 2.4, 0.8, x, z));
    // West wall (full)
    g.add(buildTerrainConformingWall(terrain, x - 12, z - 12.5, x - 12, z + 12.5, 1.15, 0.45, stoneMat, 2.4, 0.8, x, z));
    // South wall with 3.4m central entrance gate (x = -1.7 .. +1.7)
    g.add(buildTerrainConformingWall(terrain, x - 12, z + 12.5, x - 1.7, z + 12.5, 1.15, 0.45, stoneMat, 2.4, 0.8, x, z));
    g.add(buildTerrainConformingWall(terrain, x + 1.7, z + 12.5, x + 12, z + 12.5, 1.15, 0.45, stoneMat, 2.4, 0.8, x, z));
    // East wall with 3.4m entrance gate (z = -9.0 .. -5.6) facing the real OSM access path
    g.add(buildTerrainConformingWall(terrain, x + 12, z - 12.5, x + 12, z - 9.0, 1.15, 0.45, stoneMat, 2.0, 0.8, x, z));
    g.add(buildTerrainConformingWall(terrain, x + 12, z - 5.6, x + 12, z + 12.5, 1.15, 0.45, stoneMat, 2.4, 0.8, x, z));

    // Twin stone gate pillars flanking both cemetery entrances
    const pillarCoords: [number, number][] = [
      [-1.95, 12.5],
      [1.95, 12.5],
      [12.0, -9.25],
      [12.0, -5.35],
    ];
    for (const [px, pz] of pillarCoords) {
      const py = terrain.getHeightAt(x + px, z + pz);
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.45, 0.85), stoneMat);
      pillar.position.set(px, py + 0.55, pz);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      g.add(pillar);
    }

    // Individual tombstones snapped to exact hillside height
    for (let rx = -9; rx <= 9; rx += 4.5) {
      for (let rz = -8; rz <= 8; rz += 4) {
        if (Math.abs(rx) < 3 && Math.abs(rz) < 3) continue;
        if (Math.abs(rx - 4.5) < 2.6 && Math.abs(rz - 2) < 2.6) continue;
        const ty = terrain.getHeightAt(x + rx, z + rz);
        const tomb = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.15, 1.95), stoneMat);
        tomb.position.set(rx, ty - 0.025, rz);
        tomb.castShadow = true;
        tomb.receiveShadow = true;
        const headstone = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.9, 0.2), stoneMat);
        headstone.position.set(rx, ty + 0.95, rz - 0.8);
        g.add(tomb, headstone);
      }
    }

    this.group.add(g);
    collision.addRect(x, z, 1.3, 1.3);
  }

  private buildRoadsideShrines(data: MarkowaData, terrain: TerrainSystem): void {
    const offsets: [number, number][] = [
      [-14, 16],
      [18, -10],
      [-12, -16],
      [16, 12],
      [14, -14],
      [-16, 12],
    ];
    const limeMat = new THREE.MeshStandardMaterial({ color: 0xf0ece0, roughness: 0.85 });
    const tilePbr = createRoofTilePBR('#9e432e', 'tile');
    const roofMat = new THREE.MeshStandardMaterial({
      map: tilePbr.map,
      bumpMap: tilePbr.bumpMap,
      bumpScale: 0.12,
      roughness: 0.78,
    });
    const nicheMat = new THREE.MeshStandardMaterial({
      color: 0x3b2a1c,
      emissive: 0x6b4218,
      emissiveIntensity: 0.35,
    });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, metalness: 0.6 });

    for (let i = 0; i < Math.min(6, data.landmarks.length); i++) {
      const lm = data.landmarks[i];
      const sx = lm.x + offsets[i][0];
      const sz = lm.z + offsets[i][1];
      if (!terrain.isInsideMarkowa(sx, sz)) continue;
      const sy = terrain.getHeightAt(sx, sz);

      const sg = new THREE.Group();
      sg.position.set(sx, sy, sz);

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.4, 1.1), limeMat);
      plinth.position.y = 0.1;
      plinth.castShadow = true;
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.35, 0.88), limeMat);
      body.position.y = 1.45;
      body.castShadow = true;
      const niche = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.15), nicheMat);
      niche.position.set(0, 1.48, 0.42);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.82, 0.65, 4), roofMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = 2.42;
      roof.castShadow = true;
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.48, 0.05), ironMat);
      crossV.position.y = 2.94;
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.05), ironMat);
      crossH.position.y = 3.02;

      sg.add(plinth, body, niche, roof, crossV, crossH);
      this.group.add(sg);
    }
  }

  private buildVillageSigns(data: MarkowaData, terrain: TerrainSystem): void {
    const signMat = new THREE.MeshStandardMaterial({
      map: makeVillageSignTexture(),
      roughness: 0.45,
    });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, metalness: 0.6 });

    // Place MARKOWA signs near central church/townhall and western/eastern main road points
    const signCoords: [number, number, number][] = [
      [-45, 95, -0.35],
      [-2100, 150, Math.PI / 2],
      [1550, -280, -Math.PI / 2],
    ];
    for (const [sx, sz, rotY] of signCoords) {
      if (!terrain.isInsideMarkowa(sx, sz)) continue;
      const sy = terrain.getHeightAt(sx, sz);
      const sg = new THREE.Group();
      sg.position.set(sx, sy, sz);
      sg.rotation.y = rotY;
      const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.3, 6), poleMat);
      p1.position.set(-0.7, 1.15, 0);
      const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.3, 6), poleMat);
      p2.position.set(0.7, 1.15, 0);
      const board = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.95, 0.08), signMat);
      board.position.set(0, 2.1, 0);
      board.castShadow = true;
      sg.add(p1, p2, board);
      this.group.add(sg);
    }

    // Wooden tourist signpost (drogowskaz) near central Urząd Gminy / Church axis
    const centerLm = data.landmarks.find((l) => l.id === 'kosciol-sw-doroty');
    if (centerLm) {
      const dx = centerLm.x - 18;
      const dz = centerLm.z - 14;
      const dy = terrain.getHeightAt(dx, dz);
      const dg = new THREE.Group();
      dg.position.set(dx, dy, dz);
      const wood = new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.85 });
      const blade = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.55 });
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.8, 7), wood);
      post.position.y = 1.4;
      dg.add(post);
      for (let i = 0; i < 3; i++) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.24, 0.06), blade);
        arm.position.set(0.55, 2.55 - i * 0.34, 0);
        arm.rotation.y = (i - 1) * 0.55;
        dg.add(arm);
      }
      this.group.add(dg);
    }
  }

  private buildInfoPillar(lm: LandmarkData, terrain: TerrainSystem): void {
    const px = lm.x + lm.spawnOffset[0] * 0.55;
    const pz = lm.z + lm.spawnOffset[1] * 0.55;
    const py = terrain.getHeightAt(px, pz);

    const g = new THREE.Group();
    g.position.set(px, py, pz);

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.85 });
    const boardMat = new THREE.MeshStandardMaterial({ color: 0xf4ecd8, roughness: 0.6 });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.8,
      roughness: 0.25,
    });

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.9, 8), woodMat);
    post.position.y = 0.95;
    post.castShadow = true;
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.78, 0.12), boardMat);
    board.position.y = 1.65;
    board.castShadow = true;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.45, 4), woodMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 2.24;
    g.add(post, board, roof);

    const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 0), goldMat);
    const beaconBaseY = 4.5;
    beacon.position.y = beaconBaseY;
    g.add(beacon);

    this.beacons.push({
      mesh: beacon,
      baseY: beaconBaseY,
      phase: (px * 0.13 + pz * 0.07) % (Math.PI * 2),
    });

    this.group.add(g);
  }

  public setNightGlow(intensity: number): void {
    if (this.churchWindowMat) {
      this.churchWindowMat.emissiveIntensity = intensity * 1.55;
    }
    if (this.candleMat) {
      this.candleMat.emissiveIntensity = 0.6 + intensity * 2.1;
    }
    if (this.bollardMat) {
      this.bollardMat.emissiveIntensity = 0.2 + intensity * 2.2;
    }
    if (this.cottageGlowMat) {
      this.cottageGlowMat.emissiveIntensity = 0.15 + intensity * 1.4;
    }
    if (this.memorialTileMat) {
      this.memorialTileMat.emissiveIntensity = 0.55 + intensity * 1.5;
    }
  }

  public update(dt: number, elapsed: number): void {
    if (this.windmillSails) {
      this.windmillSails.rotation.z -= dt * 0.45;
    }
    for (const b of this.beacons) {
      b.mesh.rotation.y += dt * 1.4;
      b.mesh.position.y = b.baseY + Math.sin(elapsed * 2.2 + b.phase) * 0.35;
    }
    if (this.waypointBeam.visible) {
      this.waypointBeam.rotation.y += dt * 0.6;
    }
  }
}
