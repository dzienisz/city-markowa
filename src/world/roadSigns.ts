import * as THREE from 'three';
import { MarkowaData } from '../types';
import { CrosswalkAnchor } from './roadsAndWater';
import { TerrainSystem } from './terrain';

type SignKind =
  | 'D-42'
  | 'D-43'
  | 'B-33-50'
  | 'B-33-40'
  | 'D-1'
  | 'A-7'
  | 'D-6'
  | 'A-17'
  | 'E-CENTRUM'
  | 'E-KRZYZOWKA'
  | 'E-TOURIST';

const signMatCache = new Map<string, THREE.MeshStandardMaterial>();

function createCanvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function drawWarningTriangleBase(ctx: CanvasRenderingContext2D, inverted: boolean): void {
  const cx = 128;
  const p1: [number, number] = inverted ? [18, 30] : [cx, 18];
  const p2: [number, number] = inverted ? [238, 30] : [238, 224];
  const p3: [number, number] = inverted ? [cx, 224] : [18, 224];

  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(...p1);
  ctx.lineTo(...p2);
  ctx.lineTo(...p3);
  ctx.closePath();
  ctx.fillStyle = '#f8c300';
  ctx.fill();
  ctx.lineWidth = 22;
  ctx.strokeStyle = '#d11c1c';
  ctx.stroke();
}

function getSignMaterial(kind: SignKind): THREE.MeshStandardMaterial {
  const hit = signMatCache.get(kind);
  if (hit) return hit;

  let tex: THREE.CanvasTexture;
  if (kind === 'B-33-50' || kind === 'B-33-40') {
    const val = kind === 'B-33-50' ? '50' : '40';
    tex = createCanvasTexture(256, 256, (ctx) => {
      ctx.beginPath();
      ctx.arc(128, 128, 114, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 26;
      ctx.strokeStyle = '#d11c1c';
      ctx.stroke();
      ctx.fillStyle = '#14171a';
      ctx.font = '900 104px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(val, 128, 134);
    });
  } else if (kind === 'D-1') {
    tex = createCanvasTexture(256, 256, (ctx) => {
      ctx.save();
      ctx.translate(128, 128);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-78, -78, 156, 156);
      ctx.strokeStyle = '#1b1d20';
      ctx.lineWidth = 5;
      ctx.strokeRect(-72, -72, 144, 144);
      ctx.fillStyle = '#f5be00';
      ctx.fillRect(-54, -54, 108, 108);
      ctx.restore();
    });
  } else if (kind === 'A-7') {
    tex = createCanvasTexture(256, 256, (ctx) => {
      drawWarningTriangleBase(ctx, true);
    });
  } else if (kind === 'A-17') {
    tex = createCanvasTexture(256, 256, (ctx) => {
      drawWarningTriangleBase(ctx, false);
      ctx.fillStyle = '#111417';
      // Running children silhouette
      ctx.beginPath();
      ctx.arc(108, 120, 10, 0, Math.PI * 2);
      ctx.arc(146, 126, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#111417';
      // Child 1
      ctx.beginPath();
      ctx.moveTo(108, 132);
      ctx.lineTo(104, 166);
      ctx.lineTo(92, 194);
      ctx.moveTo(104, 166);
      ctx.lineTo(118, 194);
      ctx.moveTo(106, 142);
      ctx.lineTo(86, 158);
      ctx.moveTo(106, 142);
      ctx.lineTo(126, 152);
      // Child 2
      ctx.moveTo(146, 136);
      ctx.lineTo(144, 168);
      ctx.lineTo(132, 194);
      ctx.moveTo(144, 168);
      ctx.lineTo(158, 194);
      ctx.moveTo(145, 146);
      ctx.lineTo(164, 160);
      ctx.stroke();
    });
  } else if (kind === 'D-6') {
    tex = createCanvasTexture(256, 256, (ctx) => {
      ctx.fillStyle = '#0e52a5';
      ctx.fillRect(8, 8, 240, 240);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 8;
      ctx.strokeRect(12, 12, 232, 232);

      // White center triangle
      ctx.beginPath();
      ctx.moveTo(128, 34);
      ctx.lineTo(222, 212);
      ctx.lineTo(34, 212);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      // Zebra stripes inside bottom of triangle
      ctx.fillStyle = '#111417';
      for (let x = 76; x <= 164; x += 22) {
        ctx.fillRect(x, 186, 14, 18);
      }
      // Walking pedestrian
      ctx.beginPath();
      ctx.arc(128, 114, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#111417';
      ctx.beginPath();
      ctx.moveTo(128, 125);
      ctx.lineTo(126, 155);
      ctx.lineTo(114, 182);
      ctx.moveTo(126, 155);
      ctx.lineTo(142, 182);
      ctx.moveTo(127, 134);
      ctx.lineTo(112, 150);
      ctx.moveTo(127, 134);
      ctx.lineTo(144, 148);
      ctx.stroke();
    });
  } else if (kind === 'D-42' || kind === 'D-43') {
    tex = createCanvasTexture(384, 224, (ctx) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(4, 4, 376, 216);
      ctx.strokeStyle = '#14171a';
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, 368, 208);

      // Polish town skyline silhouette
      ctx.fillStyle = '#14171a';
      ctx.beginPath();
      ctx.moveTo(32, 182);
      ctx.lineTo(32, 128);
      ctx.lineTo(54, 108);
      ctx.lineTo(76, 128);
      ctx.lineTo(76, 154);
      ctx.lineTo(100, 154);
      ctx.lineTo(100, 96);
      ctx.lineTo(132, 96);
      ctx.lineTo(132, 142);
      ctx.lineTo(156, 142);
      ctx.lineTo(156, 72);
      ctx.lineTo(176, 44);
      ctx.lineTo(196, 72);
      ctx.lineTo(196, 146);
      ctx.lineTo(222, 146);
      ctx.lineTo(222, 86);
      ctx.lineTo(268, 86);
      ctx.lineTo(268, 132);
      ctx.lineTo(298, 110);
      ctx.lineTo(328, 132);
      ctx.lineTo(328, 182);
      ctx.closePath();
      ctx.fill();

      // White windows inside tower
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(108, 108, 8, 10);
      ctx.fillRect(120, 108, 8, 10);
      ctx.fillRect(232, 98, 10, 12);
      ctx.fillRect(248, 98, 10, 12);
      ctx.fillRect(232, 118, 10, 12);
      ctx.fillRect(248, 118, 10, 12);

      if (kind === 'D-43') {
        ctx.strokeStyle = '#d11c1c';
        ctx.lineWidth = 22;
        ctx.beginPath();
        ctx.moveTo(356, 20);
        ctx.lineTo(28, 204);
        ctx.stroke();
      }
    });
  } else if (kind === 'E-TOURIST') {
    tex = createCanvasTexture(512, 192, (ctx) => {
      ctx.fillStyle = '#6f4222';
      ctx.fillRect(4, 4, 504, 184);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 7;
      ctx.strokeRect(10, 10, 492, 172);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 32px Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('Muzeum Rodziny Ulmów  150 m →', 28, 76);
      ctx.fillText('Skansen Zagroda-Muzeum  350 m →', 28, 138);
    });
  } else if (kind === 'E-CENTRUM') {
    tex = createCanvasTexture(512, 224, (ctx) => {
      ctx.fillStyle = '#0d6e3d';
      ctx.fillRect(4, 4, 504, 216);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 7;
      ctx.strokeRect(10, 10, 492, 204);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 34px Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('← Łańcut  8 km', 28, 70);
      ctx.fillText('   Gać  4 km →', 228, 70);
      ctx.fillText('↓ Husów  6 km', 28, 134);
      ctx.fillStyle = '#d11c1c';
      ctx.fillRect(28, 158, 78, 36);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(28, 158, 78, 36);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 22px Arial, sans-serif';
      ctx.fillText('881', 46, 184);
      ctx.font = '600 24px Arial, sans-serif';
      ctx.fillText('MARKOWA CENTRUM', 124, 184);
    });
  } else {
    // E-KRZYZOWKA
    tex = createCanvasTexture(512, 192, (ctx) => {
      ctx.fillStyle = '#0d6e3d';
      ctx.fillRect(4, 4, 504, 184);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 7;
      ctx.strokeRect(10, 10, 492, 172);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 32px Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('← Markowa Centrum  1,8 km', 28, 76);
      ctx.fillText('Przeworsk  14 km →', 28, 138);
    });
  }

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.42,
    metalness: 0.08,
    transparent: true,
    alphaTest: 0.15,
  });
  signMatCache.set(kind, mat);
  return mat;
}

export class RoadSignsSystem {
  public readonly group = new THREE.Group();
  private readonly postMat = new THREE.MeshStandardMaterial({
    color: 0xa4acb4,
    roughness: 0.38,
    metalness: 0.72,
  });
  private readonly backMat = new THREE.MeshStandardMaterial({
    color: 0x7f878f,
    roughness: 0.48,
    metalness: 0.5,
  });

  constructor(
    data: MarkowaData,
    terrain: TerrainSystem,
    crosswalks: CrosswalkAnchor[]
  ) {
    this.placeCrosswalkSigns(crosswalks, terrain);
    this.placeSchoolZoneSigns(data, terrain);
    this.placeVillageEntryAndPrioritySigns(data, terrain);
    this.placeDirectionalBoards(data, terrain);
    this.placeDelineators(data, terrain);
  }

  private addSignPost(
    x: number,
    z: number,
    facingYaw: number,
    signs: { kind: SignKind; w: number; h: number; y: number }[],
    terrain: TerrainSystem,
    twinPosts = false
  ): void {
    if (!terrain.isInsideMarkowa(x, z)) return;
    const groundY = terrain.getHeightAt(x, z);
    const g = new THREE.Group();
    g.position.set(x, groundY, z);
    g.rotation.y = facingYaw;

    const maxH = Math.max(...signs.map((s) => s.y + s.h * 0.5)) + 0.1;
    const postOffsets = twinPosts ? [-0.65, 0.65] : [0];
    for (const px of postOffsets) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.042, 0.046, maxH, 8),
        this.postMat
      );
      post.position.set(px, maxH * 0.5, -0.025);
      post.castShadow = true;
      g.add(post);
    }

    for (const s of signs) {
      const frontMat = getSignMaterial(s.kind);
      const plate = new THREE.Mesh(
        new THREE.BoxGeometry(s.w, s.h, 0.025),
        [
          this.backMat,
          this.backMat,
          this.backMat,
          this.backMat,
          frontMat,
          this.backMat,
        ]
      );
      plate.position.set(0, s.y, 0.025);
      plate.castShadow = true;
      g.add(plate);
    }

    this.group.add(g);
  }

  private placeCrosswalkSigns(
    crosswalks: CrosswalkAnchor[],
    terrain: TerrainSystem
  ): void {
    for (const cw of crosswalks) {
      const dirX = Math.sin(cw.angle);
      const dirZ = Math.cos(cw.angle);
      const rightX = -dirZ;
      const rightZ = dirX;
      const edgeOff = cw.roadWidth * 0.5 + 2.38;

      // Sign facing oncoming traffic in +dir direction
      this.addSignPost(
        cw.x + rightX * edgeOff - dirX * 2.5,
        cw.z + rightZ * edgeOff - dirZ * 2.5,
        cw.angle + Math.PI,
        [{ kind: 'D-6', w: 0.72, h: 0.72, y: 2.35 }],
        terrain
      );

      // Sign facing opposite traffic
      this.addSignPost(
        cw.x - rightX * edgeOff + dirX * 2.5,
        cw.z - rightZ * edgeOff + dirZ * 2.5,
        cw.angle,
        [{ kind: 'D-6', w: 0.72, h: 0.72, y: 2.35 }],
        terrain
      );
    }
  }

  private placeSchoolZoneSigns(data: MarkowaData, terrain: TerrainSystem): void {
    const schools = (data.places || []).filter((p) => p.category === 'school');
    const mainRoads = data.roads.filter((r) => r.k === 'main' && r.p.length >= 2);
    if (schools.length === 0 || mainRoads.length === 0) return;

    for (const sch of schools) {
      let bestDistSq = 180 * 180;
      let bestPt: [number, number] | null = null;
      let dirX = 1;
      let dirZ = 0;

      for (const r of mainRoads) {
        for (let i = 1; i < r.p.length; i++) {
          const [ax, az] = r.p[i - 1];
          const [bx, bz] = r.p[i];
          const dx = bx - ax;
          const dz = bz - az;
          const lenSq = dx * dx + dz * dz;
          if (lenSq < 1) continue;
          let t = ((sch.x - ax) * dx + (sch.z - az) * dz) / lenSq;
          t = Math.max(0, Math.min(1, t));
          const px = ax + t * dx;
          const pz = az + t * dz;
          const dSq = (sch.x - px) ** 2 + (sch.z - pz) ** 2;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestPt = [px, pz];
            const len = Math.sqrt(lenSq);
            dirX = dx / len;
            dirZ = dz / len;
          }
        }
      }

      if (!bestPt) continue;
      const rightX = -dirZ;
      const rightZ = dirX;
      const angle = Math.atan2(dirX, dirZ);

      // Both approaches get A-17 Uwaga dzieci + B-33 (40) positioned outside sidewalk
      this.addSignPost(
        bestPt[0] + rightX * 6.0 - dirX * 26,
        bestPt[1] + rightZ * 6.0 - dirZ * 26,
        angle + Math.PI,
        [
          { kind: 'A-17', w: 0.78, h: 0.72, y: 2.55 },
          { kind: 'B-33-40', w: 0.68, h: 0.68, y: 1.78 },
        ],
        terrain
      );
      this.addSignPost(
        bestPt[0] - rightX * 6.0 + dirX * 26,
        bestPt[1] - rightZ * 6.0 + dirZ * 26,
        angle,
        [
          { kind: 'A-17', w: 0.78, h: 0.72, y: 2.55 },
          { kind: 'B-33-40', w: 0.68, h: 0.68, y: 1.78 },
        ],
        terrain
      );
    }
  }

  private placeVillageEntryAndPrioritySigns(
    data: MarkowaData,
    terrain: TerrainSystem
  ): void {
    const mainPts: { x: number; z: number; dx: number; dz: number; w: number }[] = [];
    for (const r of data.roads) {
      if (r.k !== 'main' || r.p.length < 2) continue;
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1];
        const [bx, bz] = r.p[i];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 1) continue;
        mainPts.push({
          x: (ax + bx) * 0.5,
          z: (az + bz) * 0.5,
          dx: (bx - ax) / len,
          dz: (bz - az) / len,
          w: r.w,
        });
      }
    }
    if (mainPts.length === 0) return;

    // Westernmost & easternmost main-road segments inside Markowa for D-42 + B-33-50
    let west = mainPts[0];
    let east = mainPts[0];
    for (const mp of mainPts) {
      if (mp.x < west.x) west = mp;
      if (mp.x > east.x) east = mp;
    }

    const placeEntryPair = (seg: typeof west, inwardDirSign: number) => {
      const dx = seg.dx * inwardDirSign;
      const dz = seg.dz * inwardDirSign;
      const rx = -dz;
      const rz = dx;
      const yaw = Math.atan2(-dx, -dz);
      const off = seg.w * 0.5 + 0.9;
      this.addSignPost(
        seg.x + rx * off,
        seg.z + rz * off,
        yaw,
        [
          { kind: 'D-42', w: 1.05, h: 0.62, y: 2.45 },
          { kind: 'B-33-50', w: 0.68, h: 0.68, y: 1.72 },
        ],
        terrain
      );
      this.addSignPost(
        seg.x - rx * off,
        seg.z - rz * off,
        yaw + Math.PI,
        [{ kind: 'D-43', w: 1.05, h: 0.62, y: 2.35 }],
        terrain
      );
    };

    placeEntryPair(west, west.dx >= 0 ? 1 : -1);
    placeEntryPair(east, east.dx <= 0 ? 1 : -1);

    // Place D-1 priority signs & B-33 (50) along DW 881 every ~380m
    const placedD1: [number, number][] = [];
    for (const mp of mainPts) {
      if (Math.hypot(mp.x, mp.z) > 1550) continue;
      if (placedD1.some(([px, pz]) => Math.hypot(px - mp.x, pz - mp.z) < 360)) continue;
      placedD1.push([mp.x, mp.z]);
      const rx = -mp.dz;
      const rz = mp.dx;
      const off = mp.w * 0.5 + 2.35;
      this.addSignPost(
        mp.x + rx * off,
        mp.z + rz * off,
        Math.atan2(mp.dx, mp.dz) + Math.PI,
        [
          { kind: 'D-1', w: 0.68, h: 0.68, y: 2.35 },
          { kind: 'B-33-50', w: 0.62, h: 0.62, y: 1.66 },
        ],
        terrain
      );
    }

    // Place A-7 (Ustąp pierwszeństwa) on local side roads near DW 881 junctions
    const placedA7: [number, number][] = [];
    for (const r of data.roads) {
      if (r.k !== 'local' || r.p.length < 2) continue;
      for (const endIdx of [0, r.p.length - 1]) {
        const [ex, ez] = r.p[endIdx];
        if (Math.hypot(ex, ez) > 1450) continue;
        const nearMain = mainPts.some((mp) => Math.hypot(mp.x - ex, mp.z - ez) < 16);
        if (!nearMain) continue;
        if (placedA7.some(([ax, az]) => Math.hypot(ax - ex, az - ez) < 60)) continue;

        const [nx, nz] = endIdx === 0 ? r.p[1] : r.p[r.p.length - 2];
        const dx = ex - nx;
        const dz = ez - nz;
        const len = Math.hypot(dx, dz);
        if (len < 1) continue;
        const ux = dx / len;
        const uz = dz / len;
        const rx = -uz;
        const rz = ux;
        const sx = ex - ux * 6.5 + rx * 3.1;
        const sz = ez - uz * 6.5 + rz * 3.1;
        placedA7.push([ex, ez]);
        this.addSignPost(
          sx,
          sz,
          Math.atan2(-ux, -uz),
          [{ kind: 'A-7', w: 0.74, h: 0.68, y: 2.25 }],
          terrain
        );
      }
    }
  }

  private placeDirectionalBoards(data: MarkowaData, terrain: TerrainSystem): void {
    const mainPts: { x: number; z: number; dx: number; dz: number }[] = [];
    for (const r of data.roads) {
      if (r.k !== 'main' || r.p.length < 2) continue;
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1];
        const [bx, bz] = r.p[i];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 1) continue;
        mainPts.push({
          x: (ax + bx) * 0.5,
          z: (az + bz) * 0.5,
          dx: (bx - ax) / len,
          dz: (bz - az) / len,
        });
      }
    }
    const snapToMain = (tx: number, tz: number) => {
      let best = mainPts[0];
      let bestD2 = Infinity;
      for (const mp of mainPts) {
        const d2 = (mp.x - tx) ** 2 + (mp.z - tz) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = mp;
        }
      }
      return best;
    };
    if (mainPts.length === 0) return;

    // 1. Centrum green highway board
    const cSeg = snapToMain(-60, -10);
    if (cSeg) {
      const rx = -cSeg.dz;
      const rz = cSeg.dx;
      this.addSignPost(
        cSeg.x + rx * 6.5,
        cSeg.z + rz * 6.5,
        Math.atan2(cSeg.dx, cSeg.dz) + Math.PI,
        [{ kind: 'E-CENTRUM', w: 2.1, h: 0.94, y: 2.45 }],
        terrain,
        true
      );
    }

    // 2. Brown tourist sign near Muzeum Ulmów
    const muzeum = data.landmarks.find((l) => l.id === 'muzeum-ulmow');
    if (muzeum) {
      const mSeg = snapToMain(muzeum.x, muzeum.z);
      if (mSeg) {
        const rx = -mSeg.dz;
        const rz = mSeg.dx;
        this.addSignPost(
          mSeg.x - rx * 6.5,
          mSeg.z - rz * 6.5,
          Math.atan2(-mSeg.dx, -mSeg.dz) + Math.PI,
          [{ kind: 'E-TOURIST', w: 2.1, h: 0.82, y: 2.4 }],
          terrain,
          true
        );
      }
    }

    // 3. Krzyżówka junction board
    const krzyzowka = data.hamlets?.find((h) => h.name === 'Krzyżówka');
    if (krzyzowka) {
      const kSeg = snapToMain(krzyzowka.x, krzyzowka.z);
      if (kSeg) {
        const rx = -kSeg.dz;
        const rz = kSeg.dx;
        this.addSignPost(
          kSeg.x + rx * 6.5,
          kSeg.z + rz * 6.5,
          Math.atan2(kSeg.dx, kSeg.dz) + Math.PI,
          [{ kind: 'E-KRZYZOWKA', w: 2.1, h: 0.82, y: 2.4 }],
          terrain,
          true
        );
      }
    }
  }

  private placeDelineators(data: MarkowaData, terrain: TerrainSystem): void {
    // Polish U-1a roadside reflector posts along outer stretches of DW 881
    const spots: { x: number; y: number; z: number; yaw: number }[] = [];
    for (const r of data.roads) {
      if (r.k !== 'main') continue;
      let acc = 0;
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1];
        const [bx, bz] = r.p[i];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 1) continue;
        const dx = (bx - ax) / len;
        const dz = (bz - az) / len;
        const rx = -dz;
        const rz = dx;
        let d = 0;
        while (d < len) {
          if (acc >= 55) {
            acc = 0;
            const t = d / len;
            const mx = ax + (bx - ax) * t;
            const mz = az + (bz - az) * t;
            if (Math.hypot(mx, mz) >= 1200) {
              for (const side of [-1, 1]) {
                const px = mx + rx * (r.w * 0.5 + 0.9) * side;
                const pz = mz + rz * (r.w * 0.5 + 0.9) * side;
                if (terrain.isInsideMarkowa(px, pz)) {
                  spots.push({
                    x: px,
                    y: terrain.getHeightAt(px, pz),
                    z: pz,
                    yaw: Math.atan2(dx, dz),
                  });
                }
              }
            }
          }
          const step = Math.min(14, len - d);
          d += step;
          acc += step;
        }
      }
    }

    if (spots.length === 0) return;
    const tex = createCanvasTexture(64, 256, (ctx) => {
      ctx.fillStyle = '#f2f3f5';
      ctx.fillRect(0, 0, 64, 256);
      // Black diagonal U-1a band
      ctx.fillStyle = '#16181c';
      ctx.beginPath();
      ctx.moveTo(0, 46);
      ctx.lineTo(64, 72);
      ctx.lineTo(64, 118);
      ctx.lineTo(0, 92);
      ctx.closePath();
      ctx.fill();
      // Red reflector element
      ctx.fillStyle = '#e02424';
      ctx.fillRect(22, 68, 20, 26);
    });
    const geom = new THREE.BoxGeometry(0.14, 1.05, 0.08);
    geom.translate(0, 0.52, 0);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 });
    const inst = new THREE.InstancedMesh(geom, mat, spots.length);
    const dummy = new THREE.Object3D();
    spots.forEach((s, i) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.y = s.yaw;
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    this.group.add(inst);
  }
}
