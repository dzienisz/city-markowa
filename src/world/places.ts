import * as THREE from 'three';
import { MarkowaData, PlaceData } from '../types';
import { CollisionGrid } from './buildings';
import { TerrainSystem } from './terrain';
import { createBrickPBR, createRoofTilePBR, createStuccoPBR } from './textures';

function makeFacadeSign(
  title: string,
  subtitle: string,
  bgHex: string,
  textHex: string,
  borderHex: string
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 120);

  ctx.fillStyle = textHex;
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(title, 256, 58, 476);

  ctx.font = 'bold 21px sans-serif';
  ctx.globalAlpha = 0.88;
  ctx.fillText(subtitle, 256, 98, 476);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeAwningTexture(c1: string, c2: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  for (let x = 0; x < 128; x += 16) {
    ctx.fillStyle = (x / 16) % 2 === 0 ? c1 : c2;
    ctx.fillRect(x, 0, 16, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function makeCrosswalkTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);
  ctx.fillStyle = '#f8fafc';
  for (let x = 12; x < 248; x += 36) {
    ctx.fillRect(x, 8, 20, 112);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGableRoof(
  spanLong: number,
  spanShort: number,
  rise: number,
  mat: THREE.Material
): THREE.Mesh {
  const hl = spanLong * 0.5;
  const hs = spanShort * 0.5;
  const pos = new Float32Array([
    -hs, 0, -hl, -hs, 0, hl, 0, rise, hl, 0, rise, -hl,
    hs, 0, hl, hs, 0, -hl, 0, rise, -hl, 0, rise, hl,
  ]);
  const uRep = spanLong / 3.8;
  const vRep = Math.hypot(hs, rise) / 3.4;
  const uv = new Float32Array([
    0, 0, uRep, 0, uRep, vRep, 0, vRep,
    0, 0, uRep, 0, uRep, vRep, 0, vRep,
  ]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export class PlacesSystem {
  public readonly group = new THREE.Group();
  private readonly glowMats: THREE.MeshStandardMaterial[] = [];
  private readonly signMats: THREE.MeshStandardMaterial[] = [];
  private readonly pharmacyCrossMats: THREE.MeshStandardMaterial[] = [];

  constructor(data: MarkowaData, terrain: TerrainSystem, collision: CollisionGrid) {
    const places = data.places || [];
    const foundationMat = new THREE.MeshStandardMaterial({
      color: 0x6f6e68,
      roughness: 0.94,
    });
    for (const p of places) {
      const y = terrain.getHeightAt(p.x, p.z);
      const before = this.group.children.length;
      switch (p.style) {
        case 'school-main':
          this.buildMainSchool(p, y, collision);
          break;
        case 'school-branch':
          this.buildBranchSchool(p, y, collision);
          break;
        case 'bakery':
          this.buildBakery(p, y, collision);
          break;
        case 'supermarket-yellow':
          this.buildBiedronka(p, y, collision);
          break;
        case 'supermarket-green':
          this.buildDelikatesyCentrum(p, y, collision);
          break;
        case 'retail-strip':
          this.buildRetailStrip(p, y, collision);
          break;
        case 'shop-gs':
        case 'shop-local':
          this.buildLocalShop(p, y, collision);
          break;
        case 'post':
          this.buildPostOffice(p, y);
          break;
        case 'pharmacy':
          this.buildPharmacy(p, y, collision);
          break;
        case 'bank':
          this.buildBank(p, y, collision);
          break;
        case 'fuel':
          this.buildFuelStation(p, y, collision);
          break;
        case 'fire':
          this.buildFireStation(p, y, collision);
          break;
      }
      // Deep buried foundation skirt under every place building so downhill corners never float on slopes
      if (this.group.children.length > before) {
        const pg = this.group.children[this.group.children.length - 1];
        pg.updateMatrixWorld(true);
        const box = new THREE.Box3();
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        const skirts: THREE.Mesh[] = [];
        for (const child of pg.children) {
          if (!(child instanceof THREE.Mesh)) continue;
          box.setFromObject(child);
          box.getSize(size);
          box.getCenter(center);
          // Only ground-touching building slabs/bodies (exclude thin poles, signs, trees)
          const minDim = Math.min(size.x, size.z);
          if (box.min.y <= y + 0.45 && minDim >= 2.2 && Math.max(size.x, size.z) <= 55 && box.max.y - box.min.y >= 0.3) {
            const cMinY = Math.min(
              terrain.getHeightAt(box.min.x, box.min.z),
              terrain.getHeightAt(box.max.x, box.min.z),
              terrain.getHeightAt(box.min.x, box.max.z),
              terrain.getHeightAt(box.max.x, box.max.z),
              y
            );
            const drop = Math.max(0, y - cMinY);
            const skirtH = Math.max(2.4, drop + 1.8);
            const topWorldY = Math.min(y + 0.14, box.min.y + 0.12);
            const skirt = new THREE.Mesh(
              new THREE.BoxGeometry(Math.max(1.0, size.x - 0.12), skirtH, Math.max(1.0, size.z - 0.12)),
              foundationMat
            );
            skirt.position.set(center.x, topWorldY - skirtH * 0.5, center.z);
            skirt.receiveShadow = true;
            skirts.push(skirt);
          }
        }
        skirts.forEach((s) => this.group.add(s));
      }
    }

    this.buildBusStops(data, terrain);
  }

  private addSignBoard(
    parent: THREE.Group,
    title: string,
    subtitle: string,
    bgHex: string,
    textHex: string,
    borderHex: string,
    w: number,
    h: number,
    px: number,
    py: number,
    pz: number,
    rotY = 0
  ): void {
    const tex = makeFacadeSign(title, subtitle, bgHex, textHex, borderHex);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: tex,
      emissiveIntensity: 0.12,
      roughness: 0.4,
    });
    this.signMats.push(mat);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.12), mat);
    sign.position.set(px, py, pz);
    sign.rotation.y = rotY;
    parent.add(sign);
  }

  private buildPolishFlag(parent: THREE.Group, px: number, py: number, pz: number): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.7 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 7.5, 6), poleMat);
    pole.position.set(px, py + 3.75, pz);
    const white = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.46, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 })
    );
    white.position.set(px + 0.76, py + 7.1, pz);
    const red = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.46, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7 })
    );
    red.position.set(px + 0.76, py + 6.64, pz);
    parent.add(pole, white, red);
  }

  private makeFootballTurfTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 320;
    const ctx = c.getContext('2d')!;
    // Mowed turf stripes
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#2b7a42' : '#32884a';
      ctx.fillRect((i * 512) / 12, 0, 512 / 12 + 1, 320);
    }
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)';
    ctx.lineWidth = 5;
    ctx.strokeRect(18, 16, 476, 288);
    // Halfway line & center circle
    ctx.beginPath();
    ctx.moveTo(256, 16);
    ctx.lineTo(256, 304);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(256, 160, 44, 0, Math.PI * 2);
    ctx.stroke();
    // Penalty & goal boxes
    ctx.strokeRect(18, 76, 68, 168);
    ctx.strokeRect(426, 76, 68, 168);
    ctx.strokeRect(18, 114, 26, 92);
    ctx.strokeRect(468, 114, 26, 92);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private makeTartanCourtTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 384;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#a84432';
    ctx.fillRect(0, 0, 384, 256);
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)';
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, 356, 228);
    ctx.beginPath();
    ctx.moveTo(192, 14);
    ctx.lineTo(192, 242);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(192, 128, 32, 0, Math.PI * 2);
    ctx.stroke();
    // Three-point arcs & keys
    ctx.strokeRect(14, 82, 62, 92);
    ctx.strokeRect(308, 82, 62, 92);
    ctx.beginPath();
    ctx.arc(38, 128, 66, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(346, 128, 66, Math.PI * 0.55, Math.PI * 1.45);
    ctx.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildSoccerGoal(
    parent: THREE.Group,
    gx: number,
    gy: number,
    gz: number,
    rotY: number,
    scale = 1.0
  ): void {
    const goal = new THREE.Group();
    goal.position.set(gx, gy, gz);
    goal.rotation.y = rotY;
    goal.scale.setScalar(scale);

    const postMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    const netMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
    });
    const w = 3.6;
    const h = 2.0;
    const d = 1.1;

    const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, h, 8), postMat);
    pL.position.set(-w * 0.5, h * 0.5, 0);
    const pR = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, h, 8), postMat);
    pR.position.set(w * 0.5, h * 0.5, 0);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, w + 0.1, 8), postMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, h, 0);
    const backNet = new THREE.Mesh(new THREE.PlaneGeometry(w, h), netMat);
    backNet.position.set(0, h * 0.5, -d);
    const topNet = new THREE.Mesh(new THREE.PlaneGeometry(w, d), netMat);
    topNet.rotation.x = Math.PI / 2;
    topNet.position.set(0, h, -d * 0.5);
    for (const sx of [-w * 0.5, w * 0.5]) {
      const sideNet = new THREE.Mesh(new THREE.PlaneGeometry(d, h), netMat);
      sideNet.rotation.y = Math.PI / 2;
      sideNet.position.set(sx, h * 0.5, -d * 0.5);
      goal.add(sideNet);
    }
    goal.add(pL, pR, bar, backNet, topNet);
    parent.add(goal);
  }

  private buildBasketballHoop(
    parent: THREE.Group,
    hx: number,
    hy: number,
    hz: number,
    rotY: number
  ): void {
    const hg = new THREE.Group();
    hg.position.set(hx, hy, hz);
    hg.rotation.y = rotY;

    const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65 });
    const boardMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    const orangeMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.4 });

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.3, 8), steelMat);
    pole.position.set(0, 1.65, -0.45);
    pole.castShadow = true;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.65), steelMat);
    arm.position.set(0, 3.05, -0.15);
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.95, 0.07), boardMat);
    board.position.set(0, 3.1, 0.18);
    const sq = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.08), orangeMat);
    sq.position.set(0, 2.95, 0.19);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.025, 6, 14), orangeMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, 2.82, 0.45);

    hg.add(pole, arm, board, sq, rim);
    parent.add(hg);
  }

  private buildPlayground(parent: THREE.Group, px: number, py: number, pz: number): void {
    const pg = new THREE.Group();
    pg.position.set(px, py, pz);

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4f2b, roughness: 0.85 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 });
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xe6d29e, roughness: 0.95 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6 });

    // Wooden swing set (huśtawka)
    const swingFrameTop = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.4, 8), woodMat);
    swingFrameTop.rotation.z = Math.PI / 2;
    swingFrameTop.position.set(-2.2, 2.35, 0);
    for (const sx of [-3.7, -0.7]) {
      for (const sz of [-0.65, 0.65]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.6, 6), woodMat);
        leg.position.set(sx, 1.2, sz * 0.5);
        leg.rotation.x = sz > 0 ? 0.25 : -0.25;
        pg.add(leg);
      }
    }
    for (const seatX of [-2.8, -1.6]) {
      const ropeL = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.6, 4), steelMat);
      ropeL.position.set(seatX - 0.22, 1.55, 0);
      const ropeR = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.6, 4), steelMat);
      ropeR.position.set(seatX + 0.22, 1.55, 0);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.07, 0.25), redMat);
      seat.position.set(seatX, 0.72, 0);
      pg.add(ropeL, ropeR, seat);
    }
    pg.add(swingFrameTop);

    // Slide (zjeżdżalnia)
    const tower = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.6, 1.1), woodMat);
    tower.position.set(1.5, 0.8, 0);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.8, 4), redMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(1.5, 2.0, 0);
    const chute = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.1, 2.2), yellowMat);
    chute.rotation.x = 0.55;
    chute.position.set(1.5, 0.9, 1.3);
    pg.add(tower, roof, chute);

    // Sandbox (piaskownica)
    const sbBorder = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.28, 2.4), woodMat);
    sbBorder.position.set(4.3, 0.14, 0.4);
    const sand = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.3, 2.1), sandMat);
    sand.position.set(4.3, 0.16, 0.4);
    pg.add(sbBorder, sand);

    parent.add(pg);
  }

  private buildOrlikFence(
    parent: THREE.Group,
    cx: number,
    cy: number,
    cz: number,
    w: number,
    d: number,
    h: number
  ): void {
    const postMat = new THREE.MeshStandardMaterial({ color: 0x166534, metalness: 0.4 });
    const meshMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const hw = w * 0.5;
    const hd = d * 0.5;

    for (const zSide of [-hd, hd]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), meshMat);
      panel.position.set(cx, cy + h * 0.5, cz + zSide);
      parent.add(panel);
      for (let px = -hw; px <= hw + 0.1; px += 4.2) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, h, 6), postMat);
        post.position.set(cx + px, cy + h * 0.5, cz + zSide);
        parent.add(post);
      }
    }
    for (const xSide of [-hw, hw]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(d, h), meshMat);
      panel.rotation.y = Math.PI / 2;
      panel.position.set(cx + xSide, cy + h * 0.5, cz);
      parent.add(panel);
    }
  }

  private buildMainSchool(p: PlaceData, y: number, collision: CollisionGrid): void {
    const g = new THREE.Group();
    g.position.set(p.x, y - 0.35, p.z);

    const wallPbr = createStuccoPBR('#f3ead8', false);
    const roofPbr = createRoofTilePBR('#9e432e', 'tile');
    const brickPbr = createBrickPBR('#8f3f31');
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallPbr.map,
      bumpMap: wallPbr.bumpMap,
      bumpScale: 0.1,
      emissive: new THREE.Color(0xffd28a),
      emissiveMap: wallPbr.emissiveMap || null,
      emissiveIntensity: 0,
      roughness: 0.84,
    });
    this.glowMats.push(wallMat);

    const roofMat = new THREE.MeshStandardMaterial({
      map: roofPbr.map,
      bumpMap: roofPbr.bumpMap,
      bumpScale: 0.14,
      roughness: 0.75,
      side: THREE.DoubleSide,
    });
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x5f6368, roughness: 0.85 });
    const brickMat = new THREE.MeshStandardMaterial({
      map: brickPbr.map,
      bumpMap: brickPbr.bumpMap,
      bumpScale: 0.1,
      roughness: 0.82,
    });
    const benchWood = new THREE.MeshStandardMaterial({ color: 0x784f2a, roughness: 0.85 });

    // Paved school courtyard
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(36, 0.16, 20),
      new THREE.MeshStandardMaterial({ color: 0x7b8087, roughness: 0.9 })
    );
    apron.position.set(4, 0.36, -3);
    apron.receiveShadow = true;
    g.add(apron);

    // Main two-story classroom wing + stone plinth + stairwell tower + chimneys
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(24.4, 0.8, 11.4), plinthMat);
    plinth.position.set(0, 0.65, 0);
    const main = new THREE.Mesh(new THREE.BoxGeometry(24, 7.6, 11), wallMat);
    main.position.set(0, 4.4, 0);
    main.castShadow = true;
    main.receiveShadow = true;
    const roof = makeGableRoof(25.2, 12.2, 3.3, roofMat);
    roof.rotation.y = Math.PI / 2;
    roof.position.set(0, 8.15, 0);
    const stairTower = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 8.4, 1.8),
      new THREE.MeshStandardMaterial({ color: 0x2c4257, roughness: 0.25, metalness: 0.4 })
    );
    stairTower.position.set(-7.5, 4.6, -5.6);
    const ch1 = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.5, 0.9), brickMat);
    ch1.position.set(-4.5, 10.6, 1.2);
    const ch2 = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.5, 0.9), brickMat);
    ch2.position.set(5.5, 10.6, -1.0);
    g.add(plinth, main, roof, stairTower, ch1, ch2);

    // Gymnasium wing
    const gym = new THREE.Mesh(new THREE.BoxGeometry(12, 6.6, 15.5), wallMat);
    gym.position.set(16.5, 3.6, 2);
    gym.castShadow = true;
    const gymRoof = makeGableRoof(16.6, 13.0, 2.3, roofMat);
    gymRoof.position.set(16.5, 6.85, 2);
    g.add(gym, gymRoof);

    // Entrance portico canopy with steps & pillars + bike rack
    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 0.32, 2.8),
      new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.5 })
    );
    canopy.position.set(0, 3.9, -6.6);
    for (const px of [-3.0, 3.0]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.6, 8), plinthMat);
      col.position.set(px, 2.1, -7.6);
      g.add(col);
    }
    g.add(canopy);

    // Bike rack (stojak na rowery)
    const rackBar = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.55, 0.6),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.65 })
    );
    rackBar.position.set(6.5, 0.68, -6.8);
    g.add(rackBar);

    this.addSignBoard(
      g,
      'SZKOŁA PODSTAWOWA',
      'im. Bł. Rodziny Ulmów • Markowa 1351',
      '#1e3a5f',
      '#ffffff',
      '#facc15',
      6.8,
      1.35,
      0,
      5.8,
      -5.65,
      Math.PI
    );

    this.buildPolishFlag(g, -10.5, 0.35, -7.8);

    // === FULL POLISH „ORLIK” SPORTS COMPLEX (Football Pitch + Basketball Court + Locker Pavilion) ===
    const pitchCX = -13;
    const pitchCZ = 17;
    const pitchW = 26;
    const pitchD = 16;

    const turf = new THREE.Mesh(
      new THREE.BoxGeometry(pitchW, 0.18, pitchD),
      new THREE.MeshStandardMaterial({ map: this.makeFootballTurfTexture(), roughness: 0.85 })
    );
    turf.position.set(pitchCX, 0.42, pitchCZ);
    turf.receiveShadow = true;
    g.add(turf);

    this.buildSoccerGoal(g, pitchCX - pitchW * 0.5 + 1.1, 0.51, pitchCZ, -Math.PI / 2, 1.0);
    this.buildSoccerGoal(g, pitchCX + pitchW * 0.5 - 1.1, 0.51, pitchCZ, Math.PI / 2, 1.0);
    this.buildOrlikFence(g, pitchCX, 0.45, pitchCZ, pitchW + 0.8, pitchD + 0.8, 3.6);

    // 4 Stadium Floodlight Masts with glowing LED fixtures
    const floodMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff3c4,
      emissiveIntensity: 0.25,
    });
    this.glowMats.push(floodMat);
    const mastMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.65 });
    for (const mx of [pitchCX - pitchW * 0.5 - 0.8, pitchCX + pitchW * 0.5 + 0.8]) {
      for (const mz of [pitchCZ - pitchD * 0.5 - 0.6, pitchCZ + pitchD * 0.5 + 0.6]) {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 9.2, 7), mastMat);
        mast.position.set(mx, 4.9, mz);
        mast.castShadow = true;
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 0.35), floodMat);
        lamp.position.set(mx, 9.4, mz);
        g.add(mast, lamp);
      }
    }

    // Covered players' bench
    const teamBench = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.55, 0.7), benchWood);
    teamBench.position.set(pitchCX, 0.7, pitchCZ - pitchD * 0.5 - 1.2);
    g.add(teamBench);

    // Red Tartan Basketball / Volleyball Court beside Orlik turf
    const courtCX = 10.5;
    const courtCZ = 19;
    const courtW = 16;
    const courtD = 12;
    const tartan = new THREE.Mesh(
      new THREE.BoxGeometry(courtW, 0.18, courtD),
      new THREE.MeshStandardMaterial({ map: this.makeTartanCourtTexture(), roughness: 0.75 })
    );
    tartan.position.set(courtCX, 0.42, courtCZ);
    tartan.receiveShadow = true;
    g.add(tartan);
    this.buildBasketballHoop(g, courtCX - courtW * 0.5 + 1.0, 0.5, courtCZ, Math.PI / 2);
    this.buildBasketballHoop(g, courtCX + courtW * 0.5 - 1.0, 0.5, courtCZ, -Math.PI / 2);
    this.buildOrlikFence(g, courtCX, 0.45, courtCZ, courtW + 0.6, courtD + 0.6, 2.8);

    // Orlik Locker Pavilion (Szatnia Orlika)
    const pavilion = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 3.1, 4.2),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.78 })
    );
    pavilion.position.set(1.5, 1.9, 27.5);
    pavilion.castShadow = true;
    const pavRoof = makeGableRoof(7.8, 4.8, 1.2, roofMat);
    pavRoof.rotation.y = Math.PI / 2;
    pavRoof.position.set(1.5, 3.45, 27.5);
    g.add(pavilion, pavRoof);
    this.addSignBoard(
      g,
      'ORLIK MARKOWA',
      'Boisko Sportowe • Piłka nożna / Koszykówka',
      '#14532d',
      '#ffffff',
      '#4ade80',
      5.2,
      0.95,
      1.5,
      2.8,
      25.32,
      Math.PI
    );

    // Zebra crosswalk in front of school
    const zebra = new THREE.Mesh(
      new THREE.PlaneGeometry(7.0, 3.2),
      new THREE.MeshBasicMaterial({
        map: makeCrosswalkTexture(),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -6,
      })
    );
    zebra.rotation.x = -Math.PI / 2;
    zebra.position.set(0, 0.72, -12.5);
    g.add(zebra);

    this.group.add(g);
    collision.addRect(p.x, p.z, 13, 6.5);
    collision.addRect(p.x + 16.5, p.z + 2, 6.5, 8);
    collision.addRect(p.x + 1.5, p.z + 27.5, 3.8, 2.3);
  }

  private buildBranchSchool(p: PlaceData, y: number, collision: CollisionGrid): void {
    const g = new THREE.Group();
    g.position.set(p.x, y - 0.35, p.z);

    const wallPbr = createStuccoPBR('#ebd9c5', false);
    const roofPbr = createRoofTilePBR('#7c3426', 'tile');
    const brickPbr = createBrickPBR('#8f3f31');
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallPbr.map,
      bumpMap: wallPbr.bumpMap,
      bumpScale: 0.1,
      emissive: new THREE.Color(0xffd28a),
      emissiveMap: wallPbr.emissiveMap || null,
      emissiveIntensity: 0,
      roughness: 0.84,
    });
    this.glowMats.push(wallMat);

    const roofMat = new THREE.MeshStandardMaterial({
      map: roofPbr.map,
      bumpMap: roofPbr.bumpMap,
      bumpScale: 0.14,
      roughness: 0.75,
      side: THREE.DoubleSide,
    });
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x5f6368, roughness: 0.85 });
    const brickMat = new THREE.MeshStandardMaterial({
      map: brickPbr.map,
      bumpMap: brickPbr.bumpMap,
      bumpScale: 0.1,
      roughness: 0.82,
    });

    // Schoolyard paved court
    const yard = new THREE.Mesh(
      new THREE.BoxGeometry(22, 0.15, 16),
      new THREE.MeshStandardMaterial({ color: 0x7a8086, roughness: 0.9 })
    );
    yard.position.set(0, 0.35, 0);
    yard.receiveShadow = true;
    g.add(yard);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(15.4, 0.7, 9.9), plinthMat);
    plinth.position.set(0, 0.65, 0);
    const body = new THREE.Mesh(new THREE.BoxGeometry(15, 6.6, 9.5), wallMat);
    body.position.set(0, 3.85, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    const roof = makeGableRoof(16.2, 10.6, 2.9, roofMat);
    roof.rotation.y = Math.PI / 2;
    roof.position.set(0, 7.1, 0);
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.2, 0.85), brickMat);
    chimney.position.set(3.5, 9.2, 0.8);
    g.add(plinth, body, roof, chimney);

    const title = p.id === 'szkola-filialna-1' ? 'SZKOŁA FILIALNA NR 1' : 'SZKOŁA FILIALNA NR 2';
    const isFrontNegZ = p.spawnOffset[1] < 0;
    const faceZ = isFrontNegZ ? -4.85 : 4.85;
    const rotY = isFrontNegZ ? Math.PI : 0;
    const backDir = isFrontNegZ ? 1 : -1;

    // Entrance canopy & steps
    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.25, 1.8),
      new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.5 })
    );
    canopy.position.set(0, 3.3, faceZ * 1.15);
    g.add(canopy);

    this.addSignBoard(
      g,
      title,
      `${p.address} • ${p.hamlet}`,
      '#1e3a5f',
      '#ffffff',
      '#facc15',
      5.8,
      1.2,
      0,
      5.0,
      faceZ,
      rotY
    );
    this.buildPolishFlag(g, -6.4, 0.35, faceZ * 1.3);

    // Bike rack
    const rack = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.5, 0.5),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.65 })
    );
    rack.position.set(5.2, 0.65, faceZ * 1.25);
    g.add(rack);

    // Fenced School Sports Pitch (Boisko Szkolne) + Goals + Basketball Hoop
    const pitchX = -7;
    const pitchZ = backDir * 13.5;
    const pitchW = 16;
    const pitchD = 10;
    const pitch = new THREE.Mesh(
      new THREE.BoxGeometry(pitchW, 0.16, pitchD),
      new THREE.MeshStandardMaterial({ map: this.makeFootballTurfTexture(), roughness: 0.85 })
    );
    pitch.position.set(pitchX, 0.4, pitchZ);
    pitch.receiveShadow = true;
    g.add(pitch);
    this.buildSoccerGoal(g, pitchX - pitchW * 0.5 + 0.9, 0.48, pitchZ, -Math.PI / 2, 0.78);
    this.buildSoccerGoal(g, pitchX + pitchW * 0.5 - 0.9, 0.48, pitchZ, Math.PI / 2, 0.78);
    this.buildBasketballHoop(g, pitchX, 0.48, pitchZ - pitchD * 0.5 + 0.6, 0);
    this.buildOrlikFence(g, pitchX, 0.42, pitchZ, pitchW + 0.6, pitchD + 0.6, 2.6);

    // Children's Playground (Plac zabaw: huśtawka, zjeżdżalnia, piaskownica)
    this.buildPlayground(g, 7.5, 0.42, backDir * 12.5);

    this.group.add(g);
    collision.addRect(p.x, p.z, 8.0, 5.2);
  }

  private buildBakery(p: PlaceData, y: number, collision: CollisionGrid): void {
    const g = new THREE.Group();
    g.position.set(p.x, y - 0.3, p.z);

    const wallPbr = createStuccoPBR('#f2e3c6', false);
    const roofPbr = createRoofTilePBR('#8f3b28', 'tile');
    const brickPbr = createBrickPBR('#8a3828');

    const wallMat = new THREE.MeshStandardMaterial({
      map: wallPbr.map,
      bumpMap: wallPbr.bumpMap,
      bumpScale: 0.1,
      emissive: new THREE.Color(0xffd28a),
      emissiveMap: wallPbr.emissiveMap || null,
      emissiveIntensity: 0,
      roughness: 0.85,
    });
    this.glowMats.push(wallMat);

    const roofMat = new THREE.MeshStandardMaterial({
      map: roofPbr.map,
      bumpMap: roofPbr.bumpMap,
      bumpScale: 0.14,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    const brickMat = new THREE.MeshStandardMaterial({
      map: brickPbr.map,
      bumpMap: brickPbr.bumpMap,
      bumpScale: 0.12,
      roughness: 0.82,
    });

    const body = new THREE.Mesh(new THREE.BoxGeometry(11.5, 4.8, 8.4), wallMat);
    body.position.set(0, 2.7, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    const roof = makeGableRoof(12.4, 9.4, 2.7, roofMat);
    roof.rotation.y = Math.PI / 2;
    roof.position.set(0, 5.05, 0);

    // Tall brick bakehouse chimney
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.1, 4.2, 1.1), brickMat);
    chimney.position.set(3.2, 6.8, 1.5);
    chimney.castShadow = true;
    g.add(body, roof, chimney);

    // Warm glowing framed bakery shop window & striped awning facing road (-Z)
    const shopFrame = new THREE.Mesh(
      new THREE.BoxGeometry(5.1, 2.45, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x3f2918, roughness: 0.75 })
    );
    shopFrame.position.set(0, 1.72, -4.2);
    const shopWinMat = new THREE.MeshStandardMaterial({
      color: 0x1e3240,
      emissive: 0xffba52,
      emissiveIntensity: 0.04,
      roughness: 0.15,
      metalness: 0.55,
    });
    this.glowMats.push(shopWinMat);
    const shopWin = new THREE.Mesh(new THREE.BoxGeometry(4.7, 2.05, 0.18), shopWinMat);
    shopWin.position.set(0, 1.72, -4.22);
    const mullion = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 2.05, 0.2),
      new THREE.MeshStandardMaterial({ color: 0x3f2918, roughness: 0.75 })
    );
    mullion.position.set(0, 1.72, -4.23);
    g.add(shopFrame, shopWin, mullion);

    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(6.2, 0.22, 1.7),
      new THREE.MeshStandardMaterial({
        map: makeAwningTexture('#b91c1c', '#fef3c7'),
        roughness: 0.8,
      })
    );
    awning.rotation.x = 0.28;
    awning.position.set(0, 3.1, -5.0);
    g.add(awning);

    this.addSignBoard(
      g,
      'PIEKARNIA • ŚWIEŻE PIECZYWO',
      `${p.name} • ${p.address}`,
      '#6b3718',
      '#fef3c7',
      '#eab308',
      5.8,
      1.1,
      0,
      4.25,
      -4.3,
      Math.PI
    );

    // Wooden bread crate props outside
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x8b5e34, roughness: 0.9 });
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.6, 0.7), crateMat);
    crate.position.set(-3.6, 0.6, -4.7);
    g.add(crate);

    this.group.add(g);
    collision.addRect(p.x, p.z, 6.2, 4.6);
  }

  private buildBiedronka(p: PlaceData, y: number, collision: CollisionGrid): void {
    const g = new THREE.Group();
    g.position.set(p.x, y - 0.3, p.z);

    // Paved parking apron
    const lot = new THREE.Mesh(
      new THREE.BoxGeometry(24, 0.18, 22),
      new THREE.MeshStandardMaterial({ color: 0x4b5259, roughness: 0.9 })
    );
    lot.position.set(0, 0.38, -2);
    lot.receiveShadow = true;
    g.add(lot);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.75 });
    const fasciaMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.6 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0xffd280,
      emissiveIntensity: 0.35,
      roughness: 0.15,
      metalness: 0.6,
    });
    this.glowMats.push(glassMat);

    const hall = new THREE.Mesh(new THREE.BoxGeometry(20, 5.2, 13), wallMat);
    hall.position.set(0, 3.0, 3.5);
    hall.castShadow = true;
    hall.receiveShadow = true;
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(20.3, 1.15, 13.3), fasciaMat);
    fascia.position.set(0, 5.45, 3.5);
    const roof = makeGableRoof(20.6, 13.6, 1.8, roofMat);
    roof.rotation.y = Math.PI / 2;
    roof.position.set(0, 6.0, 3.5);
    const doors = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.8, 0.2), glassMat);
    doors.position.set(0, 1.9, -3.05);
    g.add(hall, fascia, roof, doors);

    this.addSignBoard(
      g,
      'BIEDRONKA',
      'Supermarket • Markowa 164A',
      '#dc2626',
      '#fef08a',
      '#facc15',
      7.4,
      1.35,
      0,
      5.45,
      -3.32,
      Math.PI
    );
    this.addSignBoard(
      g,
      'BIEDRONKA',
      'Supermarket • Markowa 164A',
      '#dc2626',
      '#fef08a',
      '#facc15',
      6.4,
      1.2,
      -10.25,
      5.45,
      3.5,
      -Math.PI / 2
    );

    this.group.add(g);
    collision.addRect(p.x, p.z + 3.5, 10.4, 6.9);
  }

  private buildDelikatesyCentrum(p: PlaceData, y: number, collision: CollisionGrid): void {
    const g = new THREE.Group();
    g.position.set(p.x, y - 0.3, p.z);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf4f5f6, roughness: 0.78 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.6 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0xffd280,
      emissiveIntensity: 0.35,
      roughness: 0.15,
    });
    this.glowMats.push(glassMat);

    const hall = new THREE.Mesh(new THREE.BoxGeometry(13, 4.8, 10), wallMat);
    hall.position.set(0, 2.7, 0);
    hall.castShadow = true;
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(13.2, 1.0, 10.2), greenMat);
    fascia.position.set(0, 4.9, 0);
    const roof = makeGableRoof(13.8, 10.8, 2.2, greenMat);
    roof.rotation.y = Math.PI / 2;
    roof.position.set(0, 5.4, 0);
    const doors = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.6, 0.2), glassMat);
    doors.position.set(0, 1.7, -5.05);
    g.add(hall, fascia, roof, doors);

    this.addSignBoard(
      g,
      'DELIKATESY CENTRUM',
      'Sklep Spożywczy • Markowa 165',
      '#15803d',
      '#ffffff',
      '#86efac',
      6.4,
      1.15,
      0,
      4.9,
      -5.2,
      Math.PI
    );

    this.group.add(g);
    collision.addRect(p.x, p.z, 6.8, 5.3);
  }

  private buildRetailStrip(p: PlaceData, y: number, collision: CollisionGrid): void {
    const g = new THREE.Group();
    g.position.set(p.x, y - 0.3, p.z);

    const lot = new THREE.Mesh(
      new THREE.BoxGeometry(28, 0.18, 18),
      new THREE.MeshStandardMaterial({ color: 0x4b5259, roughness: 0.9 })
    );
    lot.position.set(0, 0.38, -2);
    g.add(lot);

    const baseWall = new THREE.Mesh(
      new THREE.BoxGeometry(24, 5.2, 10),
      new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.78 })
    );
    baseWall.position.set(0, 3.0, 2);
    baseWall.castShadow = true;
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(24.6, 0.4, 10.6),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65 })
    );
    roof.position.set(0, 5.7, 2);
    g.add(baseWall, roof);

    const winMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0xffe0a3,
      emissiveIntensity: 0.35,
      roughness: 0.15,
    });
    this.glowMats.push(winMat);
    for (const wx of [-7.5, 0, 7.5]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.7, 0.2), winMat);
      w.position.set(wx, 1.85, -3.05);
      g.add(w);
    }

    this.addSignBoard(g, 'ROSSMANN', 'Drogeria', '#b91c1c', '#ffffff', '#fecaca', 6.4, 1.1, -7.5, 4.6, -3.15, Math.PI);
    this.addSignBoard(g, 'PEPCO', 'Odzież i Dom', '#1e3a8a', '#ffffff', '#ef4444', 6.4, 1.1, 0, 4.6, -3.15, Math.PI);
    this.addSignBoard(g, 'ALJAN', 'Supermarket • 1583A', '#d97706', '#ffffff', '#fde047', 6.4, 1.1, 7.5, 4.6, -3.15, Math.PI);

    this.group.add(g);
    collision.addRect(p.x, p.z + 2, 12.4, 5.4);
  }

  private buildLocalShop(p: PlaceData, y: number, collision: CollisionGrid): void {
    const g = new THREE.Group();
    g.position.set(p.x, y - 0.3, p.z);

    const isGS = p.style === 'shop-gs';
    const wallPbr = createStuccoPBR(isGS ? '#e7dcc8' : '#efe7da', false);
    const roofPbr = createRoofTilePBR(isGS ? '#384d3b' : '#8e402d', isGS ? 'metal' : 'tile');

    const wallMat = new THREE.MeshStandardMaterial({
      map: wallPbr.map,
      bumpMap: wallPbr.bumpMap,
      bumpScale: 0.1,
      emissive: new THREE.Color(0xffd28a),
      emissiveMap: wallPbr.emissiveMap || null,
      emissiveIntensity: 0,
      roughness: 0.85,
    });
    this.glowMats.push(wallMat);

    const roofMat = new THREE.MeshStandardMaterial({
      map: roofPbr.map,
      bumpMap: roofPbr.bumpMap,
      bumpScale: 0.12,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });

    const body = new THREE.Mesh(new THREE.BoxGeometry(9.2, 4.2, 7.2), wallMat);
    body.position.set(0, 2.4, 0);
    body.castShadow = true;
    const roof = makeGableRoof(10.0, 8.0, 2.2, roofMat);
    roof.rotation.y = Math.PI / 2;
    roof.position.set(0, 4.45, 0);
    g.add(body, roof);

    const faceZ = p.spawnOffset[1] < 0 ? -3.65 : 3.65;
    const rotY = p.spawnOffset[1] < 0 ? Math.PI : 0;
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 0.2, 1.4),
      new THREE.MeshStandardMaterial({
        map: makeAwningTexture(isGS ? '#166534' : '#0369a1', '#f8fafc'),
        roughness: 0.8,
      })
    );
    awning.rotation.x = p.spawnOffset[1] < 0 ? 0.25 : -0.25;
    awning.position.set(0, 2.9, faceZ * 1.18);
    g.add(awning);

    this.addSignBoard(
      g,
      p.name.split('(')[0].trim().slice(0, 26),
      `${p.address} • ${p.hamlet}`,
      isGS ? '#14532d' : '#1e293b',
      '#ffffff',
      '#facc15',
      5.4,
      0.95,
      0,
      3.85,
      faceZ,
      rotY
    );

    this.group.add(g);
    collision.addRect(p.x, p.z, 4.9, 3.9);
  }

  private buildPostOffice(p: PlaceData, y: number): void {
    const g = new THREE.Group();
    g.position.set(p.x, y, p.z);

    // Classic Polish red Poczta Polska mailbox + standing signboard outside Urząd Gminy 1399
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.08, 1.3, 6),
      new THREE.MeshStandardMaterial({ color: 0x374151 })
    );
    pole.position.set(0, 0.65, -4);
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.65, 0.36),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 })
    );
    box.position.set(0, 1.35, -4);
    box.castShadow = true;
    g.add(pole, box);

    this.addSignBoard(
      g,
      'POCZTA POLSKA',
      'Urząd Pocztowy • Markowa 1399',
      '#991b1b',
      '#fef08a',
      '#facc15',
      3.6,
      0.85,
      0,
      2.3,
      -4.0,
      Math.PI
    );

    this.group.add(g);
  }

  private buildPharmacy(p: PlaceData, y: number, collision: CollisionGrid): void {
    const g = new THREE.Group();
    g.position.set(p.x, y - 0.3, p.z);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(9.6, 4.6, 7.6),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.78 })
    );
    body.position.set(0, 2.6, 0);
    body.castShadow = true;
    const roof = makeGableRoof(
      10.4,
      8.4,
      2.0,
      new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.65, side: THREE.DoubleSide })
    );
    roof.rotation.y = Math.PI / 2;
    roof.position.set(0, 4.85, 0);
    g.add(body, roof);

    const crossMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x16a34a,
      emissiveIntensity: 0.6,
      roughness: 0.3,
    });
    this.pharmacyCrossMats.push(crossMat);

    const faceZ = p.spawnOffset[1] < 0 ? -3.9 : p.spawnOffset[1] > 0 ? 3.9 : 0;
    const faceX = p.spawnOffset[0] < 0 && faceZ === 0 ? -4.9 : 0;
    const rotY = faceZ < 0 ? Math.PI : faceZ > 0 ? 0 : -Math.PI / 2;

    const cV = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.85, 0.14), crossMat);
    const cH = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.24, 0.14), crossMat);
    const cx = faceX !== 0 ? faceX - 0.3 : 3.2;
    const cz = faceZ !== 0 ? faceZ : 2.5;
    cV.position.set(cx, 3.2, cz);
    cH.position.set(cx, 3.2, cz);
    cV.rotation.y = rotY;
    cH.rotation.y = rotY;
    g.add(cV, cH);

    this.addSignBoard(
      g,
      'APTEKA • OŚRODEK ZDROWIA',
      `${p.address} • ${p.hamlet}`,
      '#065f46',
      '#ffffff',
      '#4ade80',
      5.4,
      0.95,
      faceX !== 0 ? faceX : 0,
      4.1,
      faceZ !== 0 ? faceZ : 0,
      rotY
    );

    this.group.add(g);
    collision.addRect(p.x, p.z, 5.0, 4.0);
  }

  private buildBank(p: PlaceData, y: number, collision: CollisionGrid): void {
    const g = new THREE.Group();
    g.position.set(p.x, y - 0.3, p.z);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(9.0, 4.5, 7.0),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.78 })
    );
    body.position.set(0, 2.55, 0);
    body.castShadow = true;
    g.add(body);

    this.addSignBoard(
      g,
      'BANK SPÓŁDZIELCZY',
      'Oddział w Markowej',
      '#0f172a',
      '#ffffff',
      '#38bdf8',
      5.6,
      1.0,
      0,
      4.1,
      -3.55,
      Math.PI
    );

    this.group.add(g);
    collision.addRect(p.x, p.z, 4.8, 3.8);
  }

  private buildFuelStation(p: PlaceData, y: number, collision: CollisionGrid): void {
    const g = new THREE.Group();
    g.position.set(p.x, y - 0.25, p.z);

    const concrete = new THREE.Mesh(
      new THREE.BoxGeometry(20, 0.2, 16),
      new THREE.MeshStandardMaterial({ color: 0x52525b, roughness: 0.88 })
    );
    concrete.position.y = 0.35;
    g.add(concrete);

    // Canopy
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.5 });
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(13, 0.85, 8.5), canopyMat);
    canopy.position.set(0, 5.2, -2);
    canopy.castShadow = true;
    g.add(canopy);

    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, metalness: 0.5 });
    for (const px of [-4.5, 4.5]) {
      for (const pz of [-4.5, 0.5]) {
        const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 4.8, 8), pillarMat);
        pil.position.set(px, 2.7, pz);
        pil.castShadow = true;
        g.add(pil);
      }
    }

    // Fuel pumps
    const pumpMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 });
    for (const px of [-2.2, 2.2]) {
      const pump = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.8, 0.6), pumpMat);
      pump.position.set(px, 1.3, -2);
      g.add(pump);
    }

    // Station shop building behind canopy
    const shop = new THREE.Mesh(
      new THREE.BoxGeometry(10, 3.8, 5.5),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.8 })
    );
    shop.position.set(0, 2.3, 4.8);
    shop.castShadow = true;
    g.add(shop);

    this.addSignBoard(
      g,
      'STACJA PALIW „EWA”',
      'PB95 • ON • LPG • Markowa',
      '#1e3a8a',
      '#fef08a',
      '#facc15',
      7.2,
      1.2,
      0,
      5.2,
      -6.3,
      Math.PI
    );

    this.group.add(g);
    collision.addRect(p.x, p.z + 4.8, 5.3, 3.0);
  }

  private buildFireStation(p: PlaceData, y: number, collision: CollisionGrid): void {
    const g = new THREE.Group();
    g.position.set(p.x, y - 0.3, p.z);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf1ece1, roughness: 0.84 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.55 });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x374151,
      roughness: 0.68,
      side: THREE.DoubleSide,
    });

    const body = new THREE.Mesh(new THREE.BoxGeometry(11.5, 5.4, 8.5), wallMat);
    body.position.set(0, 3.0, 0);
    body.castShadow = true;
    const roof = makeGableRoof(12.2, 9.2, 2.2, roofMat);
    roof.rotation.y = Math.PI / 2;
    roof.position.set(0, 5.65, 0);

    // Hose tower accent
    const tower = new THREE.Mesh(new THREE.BoxGeometry(2.6, 8.5, 2.6), wallMat);
    tower.position.set(4.5, 4.5, -2.5);
    tower.castShadow = true;
    g.add(body, roof, tower);

    const rotY = p.spawnOffset[0] < 0 ? -Math.PI / 2 : 0;
    const doorZ = p.spawnOffset[0] < 0 ? 0 : 4.3;
    const doorX = p.spawnOffset[0] < 0 ? -5.8 : 0;

    for (const offset of [-2.4, 2.4]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.4, 0.2), redMat);
      if (rotY === 0) door.position.set(offset, 2.0, doorZ);
      else door.position.set(doorX, 2.0, offset);
      door.rotation.y = rotY;
      g.add(door);
    }

    this.addSignBoard(
      g,
      'OSP MARKOWA',
      'Ochotnicza Straż Pożarna',
      '#991b1b',
      '#ffffff',
      '#facc15',
      6.0,
      1.05,
      doorX,
      4.7,
      doorZ,
      rotY
    );

    this.group.add(g);
    collision.addRect(p.x, p.z, 6.0, 4.6);
  }

  private buildBusStops(data: MarkowaData, terrain: TerrainSystem): void {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.35,
      roughness: 0.15,
    });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x784f2a, roughness: 0.85 });
    const signMat = new THREE.MeshStandardMaterial({
      map: makeFacadeSign('PRZYSTANEK', 'Markowa', '#1d4ed8', '#ffffff', '#ffffff'),
      roughness: 0.4,
    });

    const mainRoads = data.roads.filter((r) => r.k === 'main' && r.p.length >= 2);
    const placed: [number, number][] = [];

    for (const r of mainRoads) {
      for (let i = 1; i < r.p.length && placed.length < 5; i++) {
        const [ax, az] = r.p[i - 1];
        const [bx, bz] = r.p[i];
        const mx = (ax + bx) * 0.5;
        const mz = (az + bz) * 0.5;
        if (Math.hypot(mx, mz) > 2200) continue;
        if (placed.some(([px, pz]) => Math.hypot(px - mx, pz - mz) < 620)) continue;

        const len = Math.hypot(bx - ax, bz - az) || 1;
        const nx = -(bz - az) / len;
        const nz = (bx - ax) / len;
        const sx = mx + nx * 4.8;
        const sz = mz + nz * 4.8;
        if (!terrain.isInsideMarkowa(sx, sz)) continue;

        placed.push([mx, mz]);
        const sy = terrain.getHeightAt(sx, sz);

        const bg = new THREE.Group();
        bg.position.set(sx, sy, sz);
        bg.rotation.y = Math.atan2(bx - ax, bz - az);

        const roof = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 3.6), steelMat);
        roof.position.y = 2.4;
        const backGlass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.1, 3.4), glassMat);
        backGlass.position.set(0.7, 1.25, 0);
        const bench = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.1, 2.6), woodMat);
        bench.position.set(0.35, 0.5, 0);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.8, 6), steelMat);
        pole.position.set(-0.5, 1.4, 2.1);
        const d15 = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.5, 0.06), signMat);
        d15.position.set(-0.5, 2.55, 2.1);
        d15.rotation.y = Math.PI / 2;

        bg.add(roof, backGlass, bench, pole, d15);
        this.group.add(bg);
      }
    }
  }

  public setNightGlow(intensity: number): void {
    for (const m of this.glowMats) {
      m.emissiveIntensity = intensity * 1.45;
    }
    for (const m of this.signMats) {
      m.emissiveIntensity = 0.12 + intensity * 0.75;
    }
    for (const m of this.pharmacyCrossMats) {
      m.emissiveIntensity = 0.6 + intensity * 2.0;
    }
  }
}
