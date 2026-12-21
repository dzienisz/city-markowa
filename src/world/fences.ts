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
    ax - nx, y0A, az - nz,
    ax + nx, y0A, az + nz,
    ax + nx, y1A, az + nz,
    ax - nx, y1A, az - nz,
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
    // Option B: Keep ONLY real OpenStreetMap masonry walls and green hedges.
    // All synthetic roadside fences & opaque dark graphite fence slabs are removed.
    const masonryGeoms: THREE.BufferGeometry[] = [];
    const hedgeGeoms: THREE.BufferGeometry[] = [];

    const addSegmentedRibbon = (
      pts: [number, number][],
      target: THREE.BufferGeometry[],
      halfThick: number,
      yBotOff: number,
      yTopOff: number,
      withPostsTo?: THREE.BufferGeometry[],
      postHeight = 1.44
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
          if (withPostsTo) {
            const pGeom = new THREE.BoxGeometry(0.18, postHeight, 0.18);
            pGeom.deleteAttribute('uv');
            pGeom.translate(p0x, yA + postHeight * 0.5, p0z);
            withPostsTo.push(pGeom);
          }
        }
      }
    };

    for (const f of data.fences || []) {
      if (f.p.length < 2) continue;
      if (f.k === 'wall') {
        addSegmentedRibbon(f.p, masonryGeoms, 0.16, -0.05, 1.32, masonryGeoms, 1.44);
      } else if (f.k === 'hedge') {
        addSegmentedRibbon(f.p, hedgeGeoms, 0.38, -0.04, 1.38);
      }
    }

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
      masonryGeoms,
      new THREE.MeshStandardMaterial({ color: 0xb6b9be, roughness: 0.86 })
    );
    addMergedBucket(
      hedgeGeoms,
      new THREE.MeshStandardMaterial({ color: 0x2f6329, roughness: 0.92 })
    );
  }
}
