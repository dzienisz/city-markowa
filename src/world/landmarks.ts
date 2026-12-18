import * as THREE from 'three';
import { LandmarkData, MarkowaData } from '../types';
import { CollisionGrid } from './buildings';
import { TerrainSystem } from './terrain';
import {
  createBrickPBR,
  createConcretePBR,
  createCortenPBR,
  createRoofTilePBR,
  createStoneWallPBR,
  createStuccoPBR,
} from './textures';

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
  private waypointBeam: THREE.Mesh;

  constructor(
    data: MarkowaData,
    terrain: TerrainSystem,
    collision: CollisionGrid
  ) {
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
      const y = terrain.getHeightAt(lm.x, lm.z);
      if (lm.id === 'kosciol-sw-doroty') {
        this.buildChurch(lm.x, y, lm.z, collision);
      } else if (lm.id === 'muzeum-ulmow') {
        this.buildUlmaMuseum(lm.x, y, lm.z, collision);
      } else if (lm.id === 'sad-pamieci') {
        this.buildMemorialOrchard(lm.x, y, lm.z, collision);
      } else if (lm.id === 'skansen-markowa') {
        this.buildSkansen(lm.x, y, lm.z, collision);
      } else if (lm.id === 'cmentarz-parafialny') {
        this.buildCemetery(lm.x, y, lm.z, collision);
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
    y: number,
    z: number,
    collision: CollisionGrid
  ): void {
    const g = new THREE.Group();
    g.position.set(x, y - 0.5, z);

    const brickPbr = createBrickPBR('#9b3e2e');
    const stonePbr = createStoneWallPBR();
    const slatePbr = createRoofTilePBR('#2b323a', 'slate');

    const brickMat = new THREE.MeshStandardMaterial({
      map: brickPbr.map,
      bumpMap: brickPbr.bumpMap,
      bumpScale: 0.14,
      roughness: 0.8,
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      map: stonePbr.map,
      bumpMap: stonePbr.bumpMap,
      bumpScale: 0.12,
      color: 0xdccbb3,
      roughness: 0.72,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      map: slatePbr.map,
      bumpMap: slatePbr.bumpMap,
      bumpScale: 0.14,
      roughness: 0.52,
      metalness: 0.25,
      side: THREE.DoubleSide,
    });
    this.churchWindowMat = new THREE.MeshStandardMaterial({
      color: 0xffd27d,
      emissive: 0xffa73b,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      side: THREE.DoubleSide,
    });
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

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(19.5, 1.4, 34.5), stoneMat);
    plinth.position.set(0, 0.7, 0);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    g.add(plinth);

    for (let s = 0; s < 3; s++) {
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(7.2 + s * 0.8, 0.38, 1.1),
        stoneMat
      );
      step.position.set(0, 0.9 - s * 0.3, 18.8 + s * 0.85);
      step.receiveShadow = true;
      g.add(step);
    }

    // Entrance uplight bollards
    for (const side of [-1, 1]) {
      const bolPost = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.0, 8), ironMat);
      bolPost.position.set(side * 4.1, 0.6, 20.6);
      const bolLamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), this.bollardMat);
      bolLamp.position.set(side * 4.1, 1.15, 20.6);
      g.add(bolPost, bolLamp);
    }

    const nave = new THREE.Mesh(new THREE.BoxGeometry(15.5, 11.6, 27.5), brickMat);
    nave.position.set(0, 7.1, 0);
    nave.castShadow = true;
    nave.receiveShadow = true;
    g.add(nave);

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(16.0, 0.45, 28.0), stoneMat);
    cornice.position.set(0, 12.8, 0);
    g.add(cornice);

    const transept = new THREE.Mesh(new THREE.BoxGeometry(23.5, 10.6, 8.6), brickMat);
    transept.position.set(0, 6.6, -2.5);
    transept.castShadow = true;
    g.add(transept);

    const transeptRoof = makeGableRoofMesh(24.4, 9.2, 5.2, roofMat);
    transeptRoof.rotation.y = Math.PI / 2;
    transeptRoof.position.set(0, 11.9, -2.5);
    g.add(transeptRoof);

    const naveRoof = makeGableRoofMesh(28.5, 16.4, 7.4, roofMat);
    naveRoof.position.set(0, 12.9, 0);
    g.add(naveRoof);

    const apse = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.8, 10.4, 6), brickMat);
    apse.position.set(0, 6.4, -15.6);
    apse.castShadow = true;
    const apseRoof = new THREE.Mesh(new THREE.ConeGeometry(6.1, 5.5, 6), roofMat);
    apseRoof.position.set(0, 14.3, -15.6);
    apseRoof.castShadow = true;
    g.add(apse, apseRoof);

    for (let zOff = -11; zOff <= 11; zOff += 5.5) {
      if (Math.abs(zOff + 2.5) < 3.5) continue;
      for (const side of [-1, 1]) {
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 6.4, 1.0), brickMat);
        b1.position.set(side * 8.15, 4.4, zOff);
        b1.castShadow = true;
        const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 4.4, 0.85), brickMat);
        b2.position.set(side * 7.95, 9.4, zOff);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.3, 1.1), stoneMat);
        cap.position.set(side * 8.15, 7.6, zOff);
        g.add(b1, b2, cap);
      }
    }

    const tower = new THREE.Mesh(new THREE.BoxGeometry(6.6, 22.8, 6.6), brickMat);
    tower.position.set(0, 12.3, 15.2);
    tower.castShadow = true;
    g.add(tower);

    const belfry = new THREE.Mesh(new THREE.BoxGeometry(5.8, 5.2, 5.8), stoneMat);
    belfry.position.set(0, 24.8, 15.2);
    belfry.castShadow = true;
    g.add(belfry);

    // 4 Tower Clock Faces on belfry
    const clockMat = new THREE.MeshStandardMaterial({
      map: makeClockDialTexture(),
      roughness: 0.45,
    });
    const clockOffsets: { pos: [number, number, number]; rotY: number }[] = [
      { pos: [0, 25.2, 18.14], rotY: 0 },
      { pos: [0, 25.2, 12.26], rotY: Math.PI },
      { pos: [2.94, 25.2, 15.2], rotY: Math.PI / 2 },
      { pos: [-2.94, 25.2, 15.2], rotY: -Math.PI / 2 },
    ];
    for (const cd of clockOffsets) {
      const dial = new THREE.Mesh(new THREE.CircleGeometry(1.1, 20), clockMat);
      dial.position.set(...cd.pos);
      dial.rotation.y = cd.rotY;
      g.add(dial);
    }

    for (const px of [-2.8, 2.8]) {
      for (const pz of [12.4, 18.0]) {
        const pin = new THREE.Mesh(new THREE.ConeGeometry(0.55, 3.2, 4), stoneMat);
        pin.rotation.y = Math.PI / 4;
        pin.position.set(px, 28.8, pz);
        g.add(pin);
      }
    }

    const spire = new THREE.Mesh(new THREE.ConeGeometry(3.6, 14.2, 8), roofMat);
    spire.position.set(0, 34.4, 15.2);
    spire.castShadow = true;
    g.add(spire);

    const crossV = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.8, 6), goldMat);
    crossV.position.set(0, 42.4, 15.2);
    const crossH = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.5, 6), goldMat);
    crossH.rotation.z = Math.PI / 2;
    crossH.position.set(0, 42.9, 15.2);
    g.add(crossV, crossH);

    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 3.0, 6), stoneMat);
    lantern.position.set(0, 19.8, -2.5);
    const fleche = new THREE.Mesh(new THREE.ConeGeometry(1.2, 6.2, 6), roofMat);
    fleche.position.set(0, 24.3, -2.5);
    g.add(lantern, fleche);

    for (let zOff = -8.5; zOff <= 8.5; zOff += 5.5) {
      if (Math.abs(zOff + 2.5) < 3.0) continue;
      for (const side of [-1, 1]) {
        const win = makeGothicWindowMesh(1.45, 4.6, this.churchWindowMat);
        win.position.set(side * 7.82, 5.4, zOff);
        win.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.8, 0.08), ironMat);
        mullion.position.set(side * 7.85, 7.3, zOff);
        g.add(win, mullion);
      }
    }

    const rose = new THREE.Mesh(new THREE.CircleGeometry(1.5, 20), this.churchWindowMat);
    rose.position.set(0, 13.8, 18.56);
    const roseRim = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.16, 8, 20), stoneMat);
    roseRim.position.set(0, 13.8, 18.58);
    g.add(rose, roseRim);

    const portalArch = makeGothicWindowMesh(
      3.2,
      4.8,
      new THREE.MeshStandardMaterial({ color: 0x3b2416, roughness: 0.82 })
    );
    portalArch.position.set(0, 1.35, 18.56);
    g.add(portalArch);

    // Churchyard wall & wrought-iron pickets
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.75, 0.45), brickMat);
      wall.position.set(side * 6.8, 0.4, 22.0);
      wall.castShadow = true;
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.08, 0.08), ironMat);
      topRail.position.set(side * 6.8, 1.35, 22.0);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.85, 0.75), stoneMat);
      post.position.set(side * 2.4, 0.92, 22.0);
      g.add(wall, topRail, post);
      for (let px = 3.2; px <= 10.6; px += 0.9) {
        const picket = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 5), ironMat);
        picket.position.set(side * px, 1.1, 22.0);
        g.add(picket);
      }
    }

    this.group.add(g);
    collision.addRect(x, z, 11.8, 19.5);
  }

  private buildUlmaMuseum(
    x: number,
    y: number,
    z: number,
    collision: CollisionGrid
  ): void {
    const g = new THREE.Group();
    g.position.set(x, y - 0.5, z);

    const concretePbr = createConcretePBR();
    const cortenPbr = createCortenPBR();

    const concreteMat = new THREE.MeshStandardMaterial({
      map: concretePbr.map,
      bumpMap: concretePbr.bumpMap,
      bumpScale: 0.1,
      roughness: 0.82,
    });
    const cortenMat = new THREE.MeshStandardMaterial({
      map: cortenPbr.map,
      bumpMap: cortenPbr.bumpMap,
      bumpScale: 0.14,
      roughness: 0.7,
      metalness: 0.36,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x223442,
      roughness: 0.1,
      metalness: 0.65,
      emissive: 0x354b5e,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.58,
    });
    const basaltMat = new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: 0.75 });

    const plaza = new THREE.Mesh(
      new THREE.BoxGeometry(38, 0.7, 30),
      new THREE.MeshStandardMaterial({ color: 0x8d9196, roughness: 0.88 })
    );
    plaza.position.set(0, 0.35, 0);
    plaza.receiveShadow = true;
    const walkStrip = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.74, 29.6), basaltMat);
    walkStrip.position.set(0, 0.36, 0);
    walkStrip.receiveShadow = true;
    g.add(plaza, walkStrip);

    // Calm reflecting stone water basin (Niecka Pamięci)
    const basinRim = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.45, 5.2), basaltMat);
    basinRim.position.set(11.5, 0.8, 10.5);
    const basinWater = new THREE.Mesh(
      new THREE.BoxGeometry(8.8, 0.32, 4.4),
      new THREE.MeshStandardMaterial({
        color: 0x1e4a63,
        roughness: 0.08,
        metalness: 0.75,
      })
    );
    basinWater.position.set(11.5, 0.9, 10.5);
    g.add(basinRim, basinWater);

    const shape = new THREE.Shape();
    shape.moveTo(-7.8, 0);
    shape.lineTo(7.8, 0);
    shape.lineTo(7.8, 6.4);
    shape.lineTo(0, 11.4);
    shape.lineTo(-7.8, 6.4);
    shape.closePath();

    const extrude = new THREE.ExtrudeGeometry(shape, {
      depth: 24,
      bevelEnabled: false,
    });
    extrude.translate(0, 0.6, -12);

    const mainHall = new THREE.Mesh(extrude, concreteMat);
    mainHall.castShadow = true;
    mainHall.receiveShadow = true;
    g.add(mainHall);

    const cortenWall = new THREE.Mesh(new THREE.BoxGeometry(16.2, 6.8, 2.6), cortenMat);
    cortenWall.position.set(0, 4.0, 12.2);
    cortenWall.castShadow = true;
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.36, 4.2), cortenMat);
    canopy.position.set(0, 5.1, 14.4);
    canopy.castShadow = true;
    g.add(cortenWall, canopy);

    // Translucent glass atrium facade revealing symbolic warm-lit 1:1 House inside
    const glassCore = new THREE.Mesh(new THREE.BoxGeometry(7.2, 5.6, 25.2), glassMat);
    glassCore.position.set(0, 3.4, 0.4);
    g.add(glassCore);

    const innerHouseMat = new THREE.MeshStandardMaterial({
      color: 0xf4e4c8,
      emissive: 0xffb854,
      emissiveIntensity: 0.72,
      roughness: 0.4,
    });
    const innerHouseBody = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.8, 6.2), innerHouseMat);
    innerHouseBody.position.set(0, 2.2, 5.5);
    const innerHouseRoof = makeGableRoofMesh(6.6, 4.8, 1.8, cortenMat);
    innerHouseRoof.position.set(0, 3.6, 5.5);
    g.add(innerHouseBody, innerHouseRoof);

    // Engraved Wall of Remembrance (Ściana Pamięci) with readable Polish plaque
    const memWall = new THREE.Mesh(new THREE.BoxGeometry(14.5, 2.8, 0.7), cortenMat);
    memWall.position.set(-11.2, 2.0, 11.4);
    memWall.castShadow = true;
    const memPlaque = new THREE.Mesh(
      new THREE.PlaneGeometry(11.6, 2.1),
      new THREE.MeshStandardMaterial({
        map: makeMonumentPlaqueTexture(
          'MUZEUM POLAKÓW RATUJĄCYCH ŻYDÓW',
          'IM. RODZINY ULMÓW • PAMIĘCI SPRAWIEDLIWYCH'
        ),
        roughness: 0.45,
      })
    );
    memPlaque.position.set(-11.2, 2.05, 11.78);
    g.add(memWall, memPlaque);

    const musSign = new THREE.Mesh(
      new THREE.PlaneGeometry(9.6, 1.4),
      new THREE.MeshStandardMaterial({
        map: makeMonumentPlaqueTexture('MUZEUM RODZINY ULMÓW', 'Markowa 1487 • Podkarpacie'),
        roughness: 0.4,
      })
    );
    musSign.position.set(0, 6.0, 13.55);
    g.add(musSign);

    const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x2f5a32, roughness: 0.9 });
    for (const hx of [-15.5, 15.5]) {
      const hedge = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.95, 16), hedgeMat);
      hedge.position.set(hx, 1.1, -2);
      g.add(hedge);
    }

    const benchWood = new THREE.MeshStandardMaterial({ color: 0x6f4e32, roughness: 0.85 });
    for (const bz of [-6, 4]) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 0.68), benchWood);
      seat.position.set(12.5, 1.15, bz);
      g.add(seat);
    }

    if (this.bollardMat) {
      for (const bz of [-10, -3, 4, 11]) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.95, 8), this.bollardMat);
        b.position.set(-16.2, 1.0, bz);
        g.add(b);
      }
    }

    this.group.add(g);
    collision.addRect(x, z, 8.6, 13.6);
  }

  private buildMemorialOrchard(
    x: number,
    y: number,
    z: number,
    collision: CollisionGrid
  ): void {
    const g = new THREE.Group();
    g.position.set(x, y - 0.3, z);

    const graniteMat = new THREE.MeshStandardMaterial({ color: 0x575b61, roughness: 0.6 });
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0x8d6e3f,
      metalness: 0.62,
      roughness: 0.34,
    });
    const pathMat = new THREE.MeshStandardMaterial({ color: 0xa49b8d, roughness: 0.9 });

    const path1 = new THREE.Mesh(new THREE.BoxGeometry(28, 0.14, 2.6), pathMat);
    path1.position.y = 0.25;
    path1.receiveShadow = true;
    const path2 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 28), pathMat);
    path2.position.y = 0.25;
    path2.receiveShadow = true;
    g.add(path1, path2);

    const step1 = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.6, 9.2), graniteMat);
    step1.position.y = 0.35;
    const step2 = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.6, 6.6), graniteMat);
    step2.position.y = 0.95;
    g.add(step1, step2);

    const obelisk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.98, 5.8, 4),
      graniteMat
    );
    obelisk.rotation.y = Math.PI / 4;
    obelisk.position.set(0, 4.0, -1.2);
    obelisk.castShadow = true;
    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.1),
      new THREE.MeshStandardMaterial({
        map: makeMonumentPlaqueTexture('RODZINIE ULMÓW', 'Ratując życie innych, złożyli własne'),
        roughness: 0.4,
      })
    );
    plaque.position.set(0, 2.3, -0.45);
    g.add(obelisk, plaque);

    for (let i = 0; i < 9; i++) {
      const col = (i % 5) - 2;
      const row = Math.floor(i / 5);
      const urn = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.14, 0.58, 12),
        bronzeMat
      );
      urn.position.set(col * 0.88, 1.54, 0.8 + row * 0.98);
      urn.castShadow = true;
      g.add(urn);
    }

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c422c, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x67944a, roughness: 0.8 });
    const blossomMat = new THREE.MeshStandardMaterial({ color: 0xd9a7b0, roughness: 0.8 });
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
        const tablet = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.85, 0.7), graniteMat);
        tablet.position.set(sx * 0.65, 0.6, sz * 0.65);
        g.add(tablet);
      }
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 1.8, 7), trunkMat);
      trunk.position.set(sx, 1.0, sz);
      const c1 = new THREE.Mesh(
        new THREE.SphereGeometry(1.25, 9, 7),
        idx % 3 === 0 ? blossomMat : leafMat
      );
      c1.position.set(sx, 2.55, sz);
      c1.castShadow = true;
      const c2 = new THREE.Mesh(new THREE.SphereGeometry(0.95, 8, 6), leafMat);
      c2.position.set(sx + 0.6, 2.35, sz + 0.35);
      g.add(trunk, c1, c2);
    });

    this.group.add(g);
    collision.addRect(x, z, 4.6, 4.6);
  }

  private buildSkansen(
    x: number,
    y: number,
    z: number,
    collision: CollisionGrid
  ): void {
    const g = new THREE.Group();
    g.position.set(x, y - 0.5, z);

    const timberPbr = createStuccoPBR('#5a3d28', true);
    const plainTimberPbr = createStuccoPBR('#563a25', true, false);
    const thatchPbr = createRoofTilePBR('#9a804d', 'thatch');
    const stonePbr = createStoneWallPBR();

    const darkLogMat = new THREE.MeshStandardMaterial({
      map: timberPbr.map,
      bumpMap: timberPbr.bumpMap,
      bumpScale: 0.16,
      roughness: 0.9,
    });
    const plainLogMat = new THREE.MeshStandardMaterial({
      map: plainTimberPbr.map,
      bumpMap: plainTimberPbr.bumpMap,
      bumpScale: 0.16,
      roughness: 0.9,
    });
    const whiteLimeMat = new THREE.MeshStandardMaterial({
      color: 0xeee9dd,
      roughness: 0.88,
    });
    const podmurMat = new THREE.MeshStandardMaterial({
      map: stonePbr.map,
      bumpMap: stonePbr.bumpMap,
      bumpScale: 0.12,
      roughness: 0.88,
    });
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

    // 0. Arched Wooden Entrance Gate (Brama Skansenu)
    const gate = new THREE.Group();
    gate.position.set(0, 0.4, 15.6);
    for (const gx of [-2.4, 2.4]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 3.2, 8), postWoodMat);
      post.position.set(gx, 1.5, 0);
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

    // 1. Chałupa Kmieca (1874)
    const cottage = new THREE.Group();
    cottage.position.set(-8, 0, -4);

    const foundation = new THREE.Mesh(new THREE.BoxGeometry(13.9, 0.65, 7.9), podmurMat);
    foundation.position.y = 0.55;
    const baseWall = new THREE.Mesh(new THREE.BoxGeometry(13.6, 3.0, 7.6), darkLogMat);
    baseWall.position.y = 2.2;
    baseWall.castShadow = true;
    baseWall.receiveShadow = true;
    cottage.add(foundation, baseWall);

    const izba = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.9, 7.72), whiteLimeMat);
    izba.position.set(-3.4, 2.2, 0);
    const siwka = new THREE.Mesh(new THREE.BoxGeometry(6.44, 0.45, 7.76), blueTrimMat);
    siwka.position.set(-3.4, 0.95, 0);
    cottage.add(izba, siwka);

    const flowerMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.8 });
    for (const wx of [-4.8, -2.0]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.15, 7.82), blueTrimMat);
      win.position.set(wx, 2.25, 0);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 7.86), this.cottageGlowMat);
      glass.position.set(wx, 2.25, 0);
      const fbox = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.25, 0.3), postWoodMat);
      fbox.position.set(wx, 1.55, 4.02);
      const flowers = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.2, 0.24), flowerMat);
      flowers.position.set(wx, 1.72, 4.02);
      cottage.add(win, glass, fbox, flowers);
    }

    const cDoor = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.1, 0.16), postWoodMat);
    cDoor.position.set(1.8, 1.75, 3.82);
    const cBench = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 0.45), postWoodMat);
    cBench.position.set(-3.4, 0.8, 4.05);
    cottage.add(cDoor, cBench);

    for (const px of [-6.5, -3.2, 0.1, 3.4, 6.5]) {
      for (const pz of [-4.3, 4.3]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.5, 8), postWoodMat);
        post.position.set(px, 2.2, pz);
        post.castShadow = true;
        cottage.add(post);
      }
    }

    const cottageRoof = makeGableRoofMesh(15.4, 9.8, 3.9, thatchMat);
    cottageRoof.rotation.y = Math.PI / 2;
    cottageRoof.position.set(0, 3.65, 0);
    const pazdur = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.9, 5), postWoodMat);
    pazdur.position.set(-7.5, 7.6, 0);
    cottage.add(cottageRoof, pazdur);

    const gableShape = new THREE.Shape();
    gableShape.moveTo(-3.8, 0);
    gableShape.lineTo(3.8, 0);
    gableShape.lineTo(0, 3.5);
    gableShape.closePath();
    const gableGeom = new THREE.ShapeGeometry(gableShape);
    for (const side of [-1, 1]) {
      const gable = new THREE.Mesh(gableGeom, postWoodMat);
      gable.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      gable.position.set(side * 6.82, 3.65, 0);
      cottage.add(gable);
    }

    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.4, 0.95), whiteLimeMat);
    chimney.position.set(-1.5, 7.2, 0);
    cottage.add(chimney);

    g.add(cottage);
    collision.addRect(x - 8, z - 4, 7.4, 4.5);

    // 2. Wiatrak Koźlak (1946) — kozioł, balcony, stairs, dyszel with wheel & 7-rung lattice sails
    const mill = new THREE.Group();
    mill.position.set(12.5, 0, -2);

    const sztandar = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 3.0, 8), postWoodMat);
    sztandar.position.y = 1.6;
    mill.add(sztandar);
    for (const sx of [-1.2, 1.2]) {
      for (const sz of [-1.2, 1.2]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.8, 6), postWoodMat);
        strut.position.set(sx * 0.65, 1.35, sz * 0.65);
        strut.rotation.z = sx > 0 ? 0.42 : -0.42;
        strut.rotation.x = sz > 0 ? -0.42 : 0.42;
        mill.add(strut);
      }
    }

    const millBody = new THREE.Mesh(new THREE.BoxGeometry(4.6, 6.2, 5.4), plainLogMat);
    millBody.position.y = 5.4;
    millBody.castShadow = true;
    mill.add(millBody);

    const balcony = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.18, 1.5), postWoodMat);
    balcony.position.set(0, 3.1, -3.4);
    const stairs = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.2, 3.8), postWoodMat);
    stairs.rotation.x = -0.68;
    stairs.position.set(0, 1.8, -4.9);
    mill.add(balcony, stairs);

    const millRoof = makeGableRoofMesh(6.2, 5.4, 2.4, thatchMat);
    millRoof.position.set(0, 8.45, 0);
    mill.add(millRoof);

    const dyszel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 7.6, 6), postWoodMat);
    dyszel.rotation.x = Math.PI / 2.55;
    dyszel.position.set(0, 2.3, -5.2);
    const dWheel = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.06, 6, 12), postWoodMat);
    dWheel.rotation.y = Math.PI / 2;
    dWheel.position.set(0, 0.85, -8.3);
    mill.add(dyszel, dWheel);

    const sailHub = new THREE.Group();
    sailHub.position.set(0, 6.8, 2.95);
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
    collision.addRect(x + 12.5, z - 2, 2.9, 3.1);

    // 3. Dedicated Kuźnia zrębowa (Blacksmith Forge) with anvil & hearth chimney
    const forge = new THREE.Group();
    forge.position.set(11.5, 0, 9.5);
    const forgeBody = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.1, 5.4), plainLogMat);
    forgeBody.position.y = 1.9;
    forgeBody.castShadow = true;
    const forgeRoof = makeGableRoofMesh(7.6, 6.6, 2.5, thatchMat);
    forgeRoof.rotation.y = Math.PI / 2;
    forgeRoof.position.y = 3.45;
    const forgeChimney = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.0, 0.9), podmurMat);
    forgeChimney.position.set(1.8, 5.4, 0.8);
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.75, 8), postWoodMat);
    stump.position.set(-2.5, 0.7, -3.5);
    const anvil = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.28, 0.25),
      new THREE.MeshStandardMaterial({ color: 0x262a2e, metalness: 0.75, roughness: 0.35 })
    );
    anvil.position.set(-2.5, 1.2, -3.5);
    forge.add(forgeBody, forgeRoof, forgeChimney, stump, anvil);
    g.add(forge);
    collision.addRect(x + 11.5, z + 9.5, 3.6, 2.9);

    // 4. Spichlerz (Sołek) near Chałupa
    const solek = new THREE.Group();
    solek.position.set(3.2, 0, -5.5);
    const solekBody = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 3.6), plainLogMat);
    solekBody.position.y = 1.7;
    solekBody.castShadow = true;
    const solekRoof = makeGableRoofMesh(4.8, 4.2, 1.8, thatchMat);
    solekRoof.rotation.y = Math.PI / 2;
    solekRoof.position.y = 3.0;
    solek.add(solekBody, solekRoof);
    g.add(solek);
    collision.addRect(x + 3.2, z - 5.5, 2.3, 2.0);

    // 5. Studnia z żurawiem
    const well = new THREE.Group();
    well.position.set(2.4, 0.4, 2.6);
    const wellBox = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.1, 1.7), plainLogMat);
    wellBox.position.y = 0.55;
    wellBox.castShadow = true;
    const sweepPost = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.2, 6), postWoodMat);
    sweepPost.position.set(1.8, 1.6, 0);
    const sweepArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 5.2, 6), postWoodMat);
    sweepArm.rotation.z = Math.PI / 2.35;
    sweepArm.position.set(0.8, 3.2, 0);
    const bucketRope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.6, 4), postWoodMat);
    bucketRope.position.set(-0.9, 2.0, 0);
    well.add(wellBox, sweepPost, sweepArm, bucketRope);
    g.add(well);

    // 6. Wóz drabiniasty & Ul kłodowy
    const cart = new THREE.Group();
    cart.position.set(2.5, 0.5, 9.0);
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
        wheel.position.set(side * 1.12, 0.48, wz);
        cart.add(wheel);
      }
    }
    g.add(cart);

    const hive = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 1.25, 8), postWoodMat);
    hive.position.set(-12.5, 1.0, 3.0);
    const hiveCap = new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.45, 6), thatchMat);
    hiveCap.position.set(-12.5, 1.85, 3.0);
    g.add(hive, hiveCap);

    // 7. Bocianie gniazdo
    const storkPole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 7.6, 7), postWoodMat);
    storkPole.position.set(-14.5, 3.9, 7.0);
    storkPole.castShadow = true;
    const nest = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 0.55, 0.55, 10),
      new THREE.MeshStandardMaterial({ color: 0x62482c, roughness: 0.95 })
    );
    nest.position.set(-14.5, 7.8, 7.0);
    const storkBody = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.13, 0.24, 4, 8),
      whiteLimeMat
    );
    storkBody.rotation.x = Math.PI / 3;
    storkBody.position.set(-14.5, 8.35, 7.0);
    const storkBeak = new THREE.Mesh(
      new THREE.ConeGeometry(0.04, 0.28, 5),
      new THREE.MeshStandardMaterial({ color: 0xd9381e })
    );
    storkBeak.rotation.x = Math.PI / 2;
    storkBeak.position.set(-14.5, 8.55, 7.35);
    g.add(storkPole, nest, storkBody, storkBeak);

    // 8. Thatched Stodoła (Barn) with closed gables & double plank doors
    const barn = new THREE.Mesh(new THREE.BoxGeometry(10.5, 3.4, 6.2), plainLogMat);
    barn.position.set(-3.5, 2.1, 10);
    barn.castShadow = true;
    const barnDoor = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.7, 0.16), postWoodMat);
    barnDoor.position.set(-3.5, 1.8, 6.86);
    const barnRoof = makeGableRoofMesh(11.4, 7.2, 3.1, thatchMat);
    barnRoof.rotation.y = Math.PI / 2;
    barnRoof.position.set(-3.5, 3.75, 10);
    g.add(barn, barnDoor, barnRoof);

    const barnGableShape = new THREE.Shape();
    barnGableShape.moveTo(-3.1, 0);
    barnGableShape.lineTo(3.1, 0);
    barnGableShape.lineTo(0, 3.0);
    barnGableShape.closePath();
    const barnGableGeom = new THREE.ShapeGeometry(barnGableShape);
    for (const side of [-1, 1]) {
      const bg = new THREE.Mesh(barnGableGeom, plainLogMat);
      bg.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      bg.position.set(-3.5 + side * 5.25, 3.75, 10);
      g.add(bg);
    }
    collision.addRect(x - 3.5, z + 10, 5.5, 3.4);

    // Rustic timber fence framing Skansen yard
    for (let fx = -16; fx <= 18; fx += 3.5) {
      if (Math.abs(fx) < 2.6) continue;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 1.35, 6), postWoodMat);
      post.position.set(fx, 0.9, 15.5);
      g.add(post);
    }
    for (const seg of [
      [-9.4, 13.2],
      [10.4, 15.2],
    ]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(seg[1], 0.12, 0.12), postWoodMat);
      rail.position.set(seg[0], 1.25, 15.5);
      g.add(rail);
    }

    this.group.add(g);
  }

  private buildCemetery(
    x: number,
    y: number,
    z: number,
    collision: CollisionGrid
  ): void {
    const g = new THREE.Group();
    g.position.set(x, y - 0.3, z);

    const stonePbr = createStoneWallPBR();
    const stoneMat = new THREE.MeshStandardMaterial({
      map: stonePbr.map,
      bumpMap: stonePbr.bumpMap,
      bumpScale: 0.12,
      roughness: 0.85,
    });
    const darkMarbleMat = new THREE.MeshStandardMaterial({ color: 0x262a2f, roughness: 0.38 });
    this.candleMat = new THREE.MeshStandardMaterial({
      color: 0xff9e3d,
      emissive: 0xff6f1a,
      emissiveIntensity: 0.6,
      roughness: 0.3,
    });

    const crossBase = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.8, 1.7), stoneMat);
    crossBase.position.y = 0.4;
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.32, 4.6, 0.32), stoneMat);
    crossV.position.y = 2.9;
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.28, 0.28), stoneMat);
    crossH.position.y = 4.0;
    crossV.castShadow = true;
    g.add(crossBase, crossV, crossH);

    const ulmaTomb = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.72, 3.7), darkMarbleMat);
    ulmaTomb.position.set(4.5, 0.52, 2.0);
    ulmaTomb.castShadow = true;
    const ulmaStele = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.8, 0.35), darkMarbleMat);
    ulmaStele.position.set(4.5, 1.45, 0.3);
    g.add(ulmaTomb, ulmaStele);

    for (const cx of [3.7, 4.5, 5.3]) {
      const znicz = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.24, 6), this.candleMat);
      znicz.position.set(cx, 1.0, 2.9);
      g.add(znicz);
    }

    for (const wz of [-12.5, 12.5]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(24, 1.1, 0.45), stoneMat);
      wall.position.set(0, 0.6, wz);
      wall.castShadow = true;
      g.add(wall);
    }

    for (let rx = -9; rx <= 9; rx += 4.5) {
      for (let rz = -8; rz <= 8; rz += 4) {
        if (Math.abs(rx) < 3 && Math.abs(rz) < 3) continue;
        if (Math.abs(rx - 4.5) < 2.6 && Math.abs(rz - 2) < 2.6) continue;
        const tomb = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.55, 1.95), stoneMat);
        tomb.position.set(rx, 0.4, rz);
        tomb.castShadow = true;
        const headstone = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.9, 0.2), stoneMat);
        headstone.position.set(rx, 0.85, rz - 0.8);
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
      sg.position.set(sx, sy - 0.1, sz);

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 1.1), limeMat);
      plinth.position.y = 0.45;
      plinth.castShadow = true;
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.35, 0.88), limeMat);
      body.position.y = 1.55;
      body.castShadow = true;
      const niche = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.15), nicheMat);
      niche.position.set(0, 1.58, 0.42);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.82, 0.65, 4), roofMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = 2.52;
      roof.castShadow = true;
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.48, 0.05), ironMat);
      crossV.position.y = 3.04;
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.05), ironMat);
      crossH.position.y = 3.12;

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
      this.churchWindowMat.emissiveIntensity = 0.35 + intensity * 1.65;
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
