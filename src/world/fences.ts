import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MarkowaData } from '../types';
import { TerrainSystem } from './terrain';

function buildPlinthQuadSegment(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  yA: number,
  yB: number,
  halfThick: number,
  yBotOff: number,
  yTopOff: number
): THREE.BufferGeometry {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz) || 1;
  const nx = (-dz / len) * halfThick;
  const nz = (dx / len) * halfThick;

  const y0A = yA + yBotOff;
  const y1A = yA + yTopOff;
  const y0B = yB + yBotOff;
  const y1B = yB + yTopOff;

  const pos = new Float32Array([
    // 0..3: start-left-bot, start-right-bot, start-right-top, start-left-top
    ax - nx, y0A, az - nz,
    ax + nx, y0A, az + nz,
    ax + nx, y1A, az + nz,
    ax - nx, y1A, az - nz,
    // 4..7: end-left-bot, end-right-bot, end-right-top, end-left-top
    bx - nx, y0B, bz - nz,
    bx + nx, y0B, bz + nz,
    bx + nx, y1B, bz + nz,
    bx - nx, y1B, bz - nz,
  ]);
  const idx = [
    3, 2, 6, 3, 6, 7, // top
    1, 5, 6, 1, 6, 2, // right side
    4, 0, 3, 4, 3, 7, // left side
    0, 1, 2, 0, 2, 3, // start cap
    5, 4, 7, 5, 7, 6, // end cap
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export class FencesSystem {
  public readonly group = new THREE.Group();

  constructor(data: MarkowaData, terrain: TerrainSystem) {
    const graphiteGeoms: THREE.BufferGeometry[] = [];
    const woodGeoms: THREE.BufferGeometry[] = [];
    const masonryGeoms: THREE.BufferGeometry[] = [];
    const hedgeGeoms: THREE.BufferGeometry[] = [];

    const addSegmentedRibbon = (
      pts: [number, number][],
      target: THREE.BufferGeometry[],
      halfThick: number,
      yBotOff: number,
      yTopOff: number,
      withPostsTo?: THREE.BufferGeometry[],
      postHeight = 1.45
    ) => {
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1];
        const [bx, bz] = pts[i];
        const d = Math.hypot(bx - ax, bz - az);
        if (d < 0.4) continue;
        const steps = Math.max(1, Math.ceil(d / 4.5));
        for (let s = 0; s < steps; s++) {
          const t0 = s / steps;
          const t1 = (s + 1) / steps;
          const p0x = ax + (bx - ax) * t0;
          const p0z = az + (bz - az) * t0;
          const p1x = ax + (bx - ax) * t1;
          const p1z = az + (bz - az) * t1;
          if (!terrain.isInsideMarkowa(p0x, p0z) || !terrain.isInsideMarkowa(p1x, p1z)) {
            continue;
          }
          const yA = terrain.getHeightAt(p0x, p0z);
          const yB = terrain.getHeightAt(p1x, p1z);
          target.push(
            buildPlinthQuadSegment(p0x, p0z, p1x, p1z, yA, yB, halfThick, yBotOff, yTopOff)
          );
          if (withPostsTo && s % 1 === 0) {
            const pGeom = new THREE.BoxGeometry(0.12, postHeight, 0.12);
            pGeom.deleteAttribute('uv');
            pGeom.translate(p0x, yA + postHeight * 0.5, p0z);
            withPostsTo.push(pGeom);
          }
        }
      }
    };

    // 1. Real OpenStreetMap fences, walls, and hedges
    const osmPoints: [number, number][] = [];
    for (let idx = 0; idx < (data.fences || []).length; idx++) {
      const f = data.fences![idx];
      if (f.p.length < 2) continue;
      for (const [px, pz] of f.p) osmPoints.push([px, pz]);

      if (f.k === 'wall') {
        addSegmentedRibbon(f.p, masonryGeoms, 0.16, -0.05, 1.32, masonryGeoms, 1.44);
      } else if (f.k === 'hedge') {
        addSegmentedRibbon(f.p, hedgeGeoms, 0.36, -0.04, 1.38);
      } else if (idx % 3 === 0) {
        // Wooden picket/rail fence
        addSegmentedRibbon(f.p, woodGeoms, 0.05, 0.25, 1.18, woodGeoms, 1.28);
      } else {
        // Modern Podkarpackie concrete plinth + dark graphite panel fence
        addSegmentedRibbon(f.p, masonryGeoms, 0.09, -0.04, 0.28);
        addSegmentedRibbon(f.p, graphiteGeoms, 0.045, 0.32, 1.38, graphiteGeoms, 1.42);
      }
    }

    // 2. Roadside front property fences along central DW 881 where OSM has no barrier mapped
    const CELL = 24;
    const osmFenceGrid = new Map<string, [number, number][]>();
    const localRoadGrid = new Map<string, [number, number][]>();
    const placedGrid = new Map<string, [number, number][]>();

    const addGridPt = (grid: Map<string, [number, number][]>, x: number, z: number) => {
      const k = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
      let list = grid.get(k);
      if (!list) {
        list = [];
        grid.set(k, list);
      }
      list.push([x, z]);
    };
    const hasNear = (grid: Map<string, [number, number][]>, x: number, z: number, r: number) => {
      const r2 = r * r;
      const gx = Math.floor(x / CELL);
      const gz = Math.floor(z / CELL);
      for (let ix = gx - 1; ix <= gx + 1; ix++) {
        for (let iz = gz - 1; iz <= gz + 1; iz++) {
          const pts = grid.get(`${ix},${iz}`);
          if (!pts) continue;
          for (const [px, pz] of pts) {
            if ((px - x) ** 2 + (pz - z) ** 2 < r2) return true;
          }
        }
      }
      return false;
    };

    for (const [ox, oz] of osmPoints) addGridPt(osmFenceGrid, ox, oz);
    for (const r of data.roads) {
      if (r.k === 'main') continue;
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1];
        const [bx, bz] = r.p[i];
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 8));
        for (let s = 0; s <= steps; s++) {
          addGridPt(localRoadGrid, ax + ((bx - ax) * s) / steps, az + ((bz - az) * s) / steps);
        }
      }
    }

    const mainSegs: {
      ax: number;
      az: number;
      bx: number;
      bz: number;
      ux: number;
      uz: number;
      nx: number;
      nz: number;
      w: number;
    }[] = [];
    for (const r of data.roads) {
      if (r.k !== 'main' || r.p.length < 2) continue;
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1];
        const [bx, bz] = r.p[i];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 4) continue;
        const ux = (bx - ax) / len;
        const uz = (bz - az) / len;
        mainSegs.push({ ax, az, bx, bz, ux, uz, nx: -uz, nz: ux, w: r.w });
      }
    }

    data.buildings.forEach((b, bIdx) => {
      if (b.p.length < 3) return;
      const cx = b.p.reduce((acc, p) => acc + p[0], 0) / b.p.length;
      const cz = b.p.reduce((acc, p) => acc + p[1], 0) / b.p.length;
      if (Math.hypot(cx, cz) > 1450) return;

      let bestSeg: (typeof mainSegs)[0] | null = null;
      let bestDistSq = 28 * 28;
      let bestPx = 0;
      let bestPz = 0;
      for (const s of mainSegs) {
        const dx = s.bx - s.ax;
        const dz = s.bz - s.az;
        const lenSq = dx * dx + dz * dz;
        const t = Math.max(0, Math.min(1, ((cx - s.ax) * dx + (cz - s.az) * dz) / lenSq));
        const px = s.ax + t * dx;
        const pz = s.az + t * dz;
        const dSq = (cx - px) ** 2 + (cz - pz) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestSeg = s;
          bestPx = px;
          bestPz = pz;
        }
      }
      if (!bestSeg || bestDistSq < 8.5 * 8.5) return;

      // Determine side relative to road normal
      const dot = (cx - bestPx) * bestSeg.nx + (cz - bestPz) * bestSeg.nz;
      const side = dot >= 0 ? 1 : -1;
      const fenceOffset = bestSeg.w * 0.5 + 2.85;
      const fx = bestPx + bestSeg.nx * fenceOffset * side;
      const fz = bestPz + bestSeg.nz * fenceOffset * side;

      if (!terrain.isInsideMarkowa(fx, fz)) return;
      if (hasNear(osmFenceGrid, fx, fz, 12)) return;
      if (hasNear(localRoadGrid, fx, fz, 9.5)) return;
      if (hasNear(placedGrid, fx, fz, 13)) return;
      addGridPt(placedGrid, fx, fz);

      // Build left & right fence wings with a 3.4m driveway gate opening in the middle
      const wingLen = 5.4;
      const gateHalf = 1.7;
      const leftWing: [number, number][] = [
        [fx - bestSeg.ux * (gateHalf + wingLen), fz - bestSeg.uz * (gateHalf + wingLen)],
        [fx - bestSeg.ux * gateHalf, fz - bestSeg.uz * gateHalf],
      ];
      const rightWing: [number, number][] = [
        [fx + bestSeg.ux * gateHalf, fz + bestSeg.uz * gateHalf],
        [fx + bestSeg.ux * (gateHalf + wingLen), fz + bestSeg.uz * (gateHalf + wingLen)],
      ];

      // Gate masonry pillars
      for (const gSign of [-1, 1]) {
        const gx = fx + bestSeg.ux * gateHalf * gSign;
        const gz = fz + bestSeg.uz * gateHalf * gSign;
        if (!terrain.isInsideMarkowa(gx, gz)) continue;
        const gy = terrain.getHeightAt(gx, gz);
        const pillar = new THREE.BoxGeometry(0.42, 1.55, 0.42);
        pillar.deleteAttribute('uv');
        pillar.translate(gx, gy + 0.77, gz);
        masonryGeoms.push(pillar);
      }

      const style = bIdx % 4;
      for (const wing of [leftWing, rightWing]) {
        if (style === 0 || style === 1) {
          addSegmentedRibbon(wing, masonryGeoms, 0.09, -0.04, 0.28);
          addSegmentedRibbon(wing, graphiteGeoms, 0.045, 0.32, 1.38, graphiteGeoms, 1.42);
        } else if (style === 2) {
          addSegmentedRibbon(wing, woodGeoms, 0.05, 0.22, 1.15, woodGeoms, 1.25);
        } else {
          addSegmentedRibbon(wing, hedgeGeoms, 0.38, -0.04, 1.42);
        }
      }
    });

    const addMergedBucket = (
      geoms: THREE.BufferGeometry[],
      mat: THREE.Material,
      castShadow = true
    ) => {
      if (geoms.length === 0) return;
      const merged = mergeGeometries(geoms, false);
      geoms.forEach((g) => g.dispose());
      if (!merged) return;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    };

    addMergedBucket(
      graphiteGeoms,
      new THREE.MeshStandardMaterial({ color: 0x2c3138, roughness: 0.55, metalness: 0.45 })
    );
    addMergedBucket(
      woodGeoms,
      new THREE.MeshStandardMaterial({ color: 0x6e4a2b, roughness: 0.88 })
    );
    addMergedBucket(
      masonryGeoms,
      new THREE.MeshStandardMaterial({ color: 0xb6b9be, roughness: 0.86 })
    );
    addMergedBucket(
      hedgeGeoms,
      new THREE.MeshStandardMaterial({ color: 0x2e5c29, roughness: 0.92 })
    );
  }
}
