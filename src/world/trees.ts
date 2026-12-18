import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MarkowaData } from '../types';
import { TerrainSystem } from './terrain';

function buildBirchBarkTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ece9e1';
  ctx.fillRect(0, 0, 64, 128);
  for (let i = 0; i < 36; i++) {
    const x = (i * 19) % 52;
    const y = (i * 23) % 124;
    ctx.fillStyle = i % 3 === 0 ? '#2b2926' : '#5e5a54';
    ctx.fillRect(x, y, 8 + (i % 10), 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export class TreesSystem {
  public readonly group = new THREE.Group();
  private readonly windUniform = { value: 0 };
  private broadleafInst: THREE.InstancedMesh | null = null;
  private birchInst: THREE.InstancedMesh | null = null;
  private orchardInst: THREE.InstancedMesh | null = null;
  private broadleafCount = 0;
  private birchCount = 0;
  private orchardCount = 0;

  constructor(data: MarkowaData, terrain: TerrainSystem) {
    const bySpecies: [number, number, number][][] = [[], [], [], []];
    for (const [x, z, species, scale] of data.trees) {
      const s = Math.min(3, Math.max(0, species | 0));
      bySpecies[s].push([x, z, scale]);
    }

    this.buildConifers(bySpecies[0], terrain);
    this.buildBroadleaf(bySpecies[1], terrain);
    this.buildBirches(bySpecies[2], terrain);
    this.buildOrchardTrees(bySpecies[3], terrain);
    this.buildMeadowGrass(data, terrain);
  }

  private applyWindSway(mat: THREE.MeshStandardMaterial, swayStrength = 0.05): void {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = this.windUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\nuniform float uWindTime;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float treePhase = 0.0;
           #ifdef USE_INSTANCING
             treePhase = instanceMatrix[3][0] * 0.13 + instanceMatrix[3][2] * 0.11;
           #endif
           float swayH = max(0.0, transformed.y - 1.5);
           float swayX = sin(uWindTime * 1.45 + treePhase) * swayH * ${swayStrength.toFixed(4)};
           float swayZ = cos(uWindTime * 1.15 + treePhase * 1.3) * swayH * ${(swayStrength * 0.65).toFixed(4)};
           transformed.x += swayX;
           transformed.z += swayZ;`
        );
    };
  }

  private buildConifers(list: [number, number, number][], terrain: TerrainSystem): void {
    if (list.length === 0) return;

    const trunkGeom = new THREE.CylinderGeometry(0.11, 0.28, 3.2, 7);
    trunkGeom.translate(0, 1.6, 0);

    // 5 overlapping soft conifer bough tiers
    const tiers: THREE.BufferGeometry[] = [];
    const tierSpecs = [
      { r: 1.95, h: 2.3, y: 3.1, ox: 0.08, oz: -0.05 },
      { r: 1.65, h: 2.2, y: 4.3, ox: -0.07, oz: 0.06 },
      { r: 1.32, h: 2.1, y: 5.5, ox: 0.05, oz: 0.05 },
      { r: 0.98, h: 1.9, y: 6.6, ox: -0.04, oz: -0.04 },
      { r: 0.62, h: 1.6, y: 7.6, ox: 0, oz: 0 },
    ];
    for (const t of tierSpecs) {
      const c = new THREE.ConeGeometry(t.r, t.h, 8);
      c.translate(t.ox, t.y, t.oz);
      tiers.push(c);
    }
    const crownGeom = mergeGeometries(tiers, false)!;
    tiers.forEach((g) => g.dispose());

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3322, roughness: 0.92 });
    const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 });
    this.applyWindSway(crownMat, 0.045);

    const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, list.length);
    const crownInst = new THREE.InstancedMesh(crownGeom, crownMat, list.length);
    crownInst.castShadow = true;
    crownInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    list.forEach(([x, z, sc], idx) => {
      const y = terrain.getHeightAt(x, z);
      dummy.position.set(x, y - 0.15, z);
      dummy.rotation.y = ((idx * 1.618) % 1) * Math.PI * 2;
      dummy.scale.set(sc, sc * (0.95 + ((idx * 31) % 10) * 0.015), sc);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);
      crownInst.setMatrixAt(idx, dummy.matrix);

      const hueShift = ((idx * 17) % 10) * 0.008;
      color.setHSL(0.32 + hueShift, 0.42, 0.21 + ((idx * 7) % 5) * 0.018);
      crownInst.setColorAt(idx, color);
    });

    crownInst.instanceColor!.needsUpdate = true;
    this.group.add(trunkInst, crownInst);
  }

  private buildBroadleaf(list: [number, number, number][], terrain: TerrainSystem): void {
    if (list.length === 0) return;

    const trunkGeom = new THREE.CylinderGeometry(0.14, 0.30, 3.0, 8);
    trunkGeom.translate(0, 1.5, 0);

    // 6-lobe smooth organic deciduous crown
    const lobes = [
      { r: 1.55, x: 0, y: 4.4, z: 0, sy: 0.9 },
      { r: 1.25, x: 0.95, y: 4.0, z: 0.45, sy: 0.88 },
      { r: 1.2, x: -0.9, y: 4.1, z: -0.45, sy: 0.9 },
      { r: 1.15, x: 0.35, y: 4.2, z: -0.95, sy: 0.86 },
      { r: 1.1, x: -0.4, y: 3.9, z: 0.92, sy: 0.85 },
      { r: 1.05, x: 0.1, y: 5.25, z: 0.1, sy: 0.82 },
    ];
    const parts: THREE.BufferGeometry[] = [];
    for (const l of lobes) {
      const s = new THREE.SphereGeometry(l.r, 8, 6);
      s.scale(1.0, l.sy, 1.0);
      s.translate(l.x, l.y, l.z);
      parts.push(s);
    }
    const crownGeom = mergeGeometries(parts, false)!;
    parts.forEach((g) => g.dispose());

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x563f2d, roughness: 0.92 });
    const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
    this.applyWindSway(crownMat, 0.048);

    const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, list.length);
    const crownInst = new THREE.InstancedMesh(crownGeom, crownMat, list.length);
    crownInst.castShadow = true;
    crownInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    list.forEach(([x, z, sc], idx) => {
      const y = terrain.getHeightAt(x, z);
      dummy.position.set(x, y - 0.15, z);
      dummy.rotation.y = ((idx * 2.31) % 1) * Math.PI * 2;
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);
      crownInst.setMatrixAt(idx, dummy.matrix);

      color.setHSL(0.27 + ((idx * 13) % 7) * 0.011, 0.46, 0.28 + ((idx * 9) % 6) * 0.02);
      crownInst.setColorAt(idx, color);
    });

    crownInst.instanceColor!.needsUpdate = true;
    this.broadleafInst = crownInst;
    this.broadleafCount = list.length;
    this.group.add(trunkInst, crownInst);
  }

  private buildBirches(list: [number, number, number][], terrain: TerrainSystem): void {
    if (list.length === 0) return;

    const trunkGeom = new THREE.CylinderGeometry(0.08, 0.16, 4.0, 7);
    trunkGeom.translate(0, 2.0, 0);

    const lobes = [
      { r: 1.15, x: 0, y: 4.8, z: 0 },
      { r: 0.9, x: 0.65, y: 4.3, z: -0.35 },
      { r: 0.85, x: -0.55, y: 4.5, z: 0.4 },
      { r: 0.8, x: 0.1, y: 5.7, z: 0.1 },
    ];
    const parts = lobes.map((l) => {
      const s = new THREE.SphereGeometry(l.r, 7, 6);
      s.scale(0.95, 1.2, 0.95);
      s.translate(l.x, l.y, l.z);
      return s;
    });
    const crownGeom = mergeGeometries(parts, false)!;
    parts.forEach((g) => g.dispose());

    const trunkMat = new THREE.MeshStandardMaterial({
      map: buildBirchBarkTexture(),
      roughness: 0.78,
    });
    const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
    this.applyWindSway(crownMat, 0.062);

    const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, list.length);
    const crownInst = new THREE.InstancedMesh(crownGeom, crownMat, list.length);
    crownInst.castShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    list.forEach(([x, z, sc], idx) => {
      const y = terrain.getHeightAt(x, z);
      dummy.position.set(x, y - 0.12, z);
      dummy.rotation.y = ((idx * 1.93) % 1) * Math.PI * 2;
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);
      crownInst.setMatrixAt(idx, dummy.matrix);

      color.setHSL(0.24 + ((idx * 5) % 5) * 0.01, 0.54, 0.36 + ((idx * 7) % 4) * 0.025);
      crownInst.setColorAt(idx, color);
    });

    crownInst.instanceColor!.needsUpdate = true;
    this.birchInst = crownInst;
    this.birchCount = list.length;
    this.group.add(trunkInst, crownInst);
  }

  private buildOrchardTrees(list: [number, number, number][], terrain: TerrainSystem): void {
    if (list.length === 0) return;

    const trunkGeom = new THREE.CylinderGeometry(0.1, 0.18, 1.75, 7);
    trunkGeom.translate(0, 0.87, 0);

    const lobes = [
      { r: 1.2, x: 0, y: 2.6, z: 0 },
      { r: 0.95, x: 0.75, y: 2.4, z: 0.35 },
      { r: 0.95, x: -0.7, y: 2.45, z: -0.35 },
      { r: 0.85, x: 0.15, y: 3.1, z: -0.45 },
    ];
    const parts = lobes.map((l) => {
      const s = new THREE.SphereGeometry(l.r, 7, 6);
      s.scale(1.1, 0.82, 1.1);
      s.translate(l.x, l.y, l.z);
      return s;
    });
    const crownGeom = mergeGeometries(parts, false)!;
    parts.forEach((g) => g.dispose());

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c422c, roughness: 0.9 });
    const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
    this.applyWindSway(crownMat, 0.042);

    const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, list.length);
    const crownInst = new THREE.InstancedMesh(crownGeom, crownMat, list.length);
    crownInst.castShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    list.forEach(([x, z, sc], idx) => {
      const y = terrain.getHeightAt(x, z);
      dummy.position.set(x, y - 0.1, z);
      dummy.rotation.y = ((idx * 2.71) % 1) * Math.PI * 2;
      dummy.scale.setScalar(sc * 0.9);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);
      crownInst.setMatrixAt(idx, dummy.matrix);

      if (idx % 7 === 0) {
        color.setHSL(0.95, 0.35, 0.72);
      } else {
        color.setHSL(0.25 + ((idx * 11) % 5) * 0.012, 0.5, 0.34);
      }
      crownInst.setColorAt(idx, color);
    });

    crownInst.instanceColor!.needsUpdate = true;
    this.orchardInst = crownInst;
    this.orchardCount = list.length;
    this.group.add(trunkInst, crownInst);
  }

  private buildMeadowGrass(data: MarkowaData, terrain: TerrainSystem): void {
    // Rich crossed meadow grass & wildflower tufts around central Markowa, creek banks, and road shoulders
    const b1 = new THREE.PlaneGeometry(0.68, 0.56);
    b1.translate(0, 0.28, 0);
    const b2 = new THREE.PlaneGeometry(0.68, 0.56);
    b2.rotateY(Math.PI / 2);
    b2.translate(0, 0.28, 0);
    const tuftGeom = mergeGeometries([b1, b2], false)!;
    b1.dispose();
    b2.dispose();

    const makeTuftTex = (withFlowers: boolean): THREE.CanvasTexture => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, 128, 128);
      for (let i = 0; i < 16; i++) {
        const bx = 8 + i * 7.2;
        const topX = bx + ((i % 5) - 2) * 5;
        ctx.strokeStyle =
          i % 3 === 0 ? '#4d7c33' : i % 3 === 1 ? '#649442' : '#7aa751';
        ctx.lineWidth = 4.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx, 128);
        ctx.quadraticCurveTo(bx + ((i % 3) - 1) * 3, 70, topX, 22 + (i % 5) * 9);
        ctx.stroke();

        if (withFlowers && i % 4 === 1) {
          const fy = 26 + (i % 5) * 9;
          ctx.fillStyle = i % 8 === 1 ? '#f8f4e3' : '#f2c94c';
          ctx.beginPath();
          ctx.arc(topX, fy, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#d98c1a';
          ctx.beginPath();
          ctx.arc(topX, fy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };

    const makeGrassMat = (tex: THREE.CanvasTexture): THREE.MeshStandardMaterial => {
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
        roughness: 0.88,
      });
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uWindTime = this.windUniform;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>\nuniform float uWindTime;`)
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
             float gPhase = 0.0;
             #ifdef USE_INSTANCING
               gPhase = instanceMatrix[3][0] * 0.25 + instanceMatrix[3][2] * 0.25;
             #endif
             float tip = max(0.0, transformed.y);
             transformed.x += sin(uWindTime * 2.1 + gPhase) * tip * 0.22;`
          );
      };
      return mat;
    };

    const grassMat = makeGrassMat(makeTuftTex(false));
    const flowerMat = makeGrassMat(makeTuftTex(true));

    // Simple 2D road-avoidance spatial grid for main & local roads
    const ROAD_CELL = 24;
    const roadGrid = new Map<string, [number, number][]>();
    for (const r of data.roads) {
      if (r.k === 'path') continue;
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1];
        const [bx, bz] = r.p[i];
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 8));
        for (let s = 0; s <= steps; s++) {
          const px = ax + ((bx - ax) * s) / steps;
          const pz = az + ((bz - az) * s) / steps;
          const key = `${Math.floor(px / ROAD_CELL)},${Math.floor(pz / ROAD_CELL)}`;
          let list = roadGrid.get(key);
          if (!list) {
            list = [];
            roadGrid.set(key, list);
          }
          list.push([px, pz]);
        }
      }
    }
    const isNearRoad = (x: number, z: number, minDist = 6.5): boolean => {
      const gx = Math.floor(x / ROAD_CELL);
      const gz = Math.floor(z / ROAD_CELL);
      const minD2 = minDist * minDist;
      for (let ix = gx - 1; ix <= gx + 1; ix++) {
        for (let iz = gz - 1; iz <= gz + 1; iz++) {
          const pts = roadGrid.get(`${ix},${iz}`);
          if (!pts) continue;
          for (const [rx, rz] of pts) {
            if ((rx - x) ** 2 + (rz - z) ** 2 < minD2) return true;
          }
        }
      }
      return false;
    };

    const grassSpots: [number, number, number][] = [];
    const flowerSpots: [number, number, number][] = [];

    const pushSpot = (gx: number, gz: number, sc: number, seed: number) => {
      if (!terrain.isInsideMarkowa(gx, gz) || isNearRoad(gx, gz, 6.2)) return;
      if (seed % 5 === 0 && flowerSpots.length < 1800) {
        flowerSpots.push([gx, gz, sc]);
      } else if (grassSpots.length < 5600) {
        grassSpots.push([gx, gz, sc]);
      }
    };

    // 1. Scatter near trees
    for (let i = 0; i < data.trees.length && grassSpots.length + flowerSpots.length < 5000; i++) {
      const [tx, tz] = data.trees[i];
      if (Math.hypot(tx, tz) > 1550) continue;
      for (let k = 0; k < 3; k++) {
        const ang = (i * 2.3 + k * 2.1) % (Math.PI * 2);
        const rad = 1.9 + ((i * 7 + k * 13) % 48) * 0.12;
        pushSpot(
          tx + Math.cos(ang) * rad,
          tz + Math.sin(ang) * rad,
          0.85 + ((i + k) % 5) * 0.12,
          i + k
        );
      }
    }

    // 2. Scatter lush grass along main road green verges (beyond sidewalk width)
    for (const r of data.roads) {
      if (r.k !== 'main') continue;
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1];
        const [bx, bz] = r.p[i];
        const segLen = Math.hypot(bx - ax, bz - az);
        if (segLen < 2) continue;
        const nx = -(bz - az) / segLen;
        const nz = (bx - ax) / segLen;
        const count = Math.floor(segLen / 9);
        for (let s = 0; s < count; s++) {
          const t = (s + 0.5) / count;
          const mx = ax + (bx - ax) * t;
          const mz = az + (bz - az) * t;
          if (Math.hypot(mx, mz) > 1600) continue;
          const side = s % 2 === 0 ? 1 : -1;
          const off = 6.8 + ((i * 11 + s * 7) % 18) * 0.18;
          pushSpot(mx + nx * off * side, mz + nz * off * side, 0.9 + (s % 4) * 0.1, i * 13 + s);
        }
      }
    }

    const spawnInst = (spots: [number, number, number][], mat: THREE.MeshStandardMaterial) => {
      if (spots.length === 0) return;
      const inst = new THREE.InstancedMesh(tuftGeom, mat, spots.length);
      const dummy = new THREE.Object3D();
      spots.forEach(([gx, gz, sc], idx) => {
        dummy.position.set(gx, terrain.getHeightAt(gx, gz) - 0.02, gz);
        dummy.rotation.y = (idx * 1.17) % Math.PI;
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      });
      this.group.add(inst);
    };

    spawnInst(grassSpots, grassMat);
    spawnInst(flowerSpots, flowerMat);
  }

  public setSeason(isAutumn: boolean): void {
    const color = new THREE.Color();
    if (this.broadleafInst) {
      for (let i = 0; i < this.broadleafCount; i++) {
        if (isAutumn) {
          color.setHSL(0.06 + ((i * 13) % 7) * 0.013, 0.72, 0.38 + ((i * 7) % 5) * 0.025);
        } else {
          color.setHSL(0.27 + ((i * 13) % 7) * 0.011, 0.46, 0.28 + ((i * 9) % 6) * 0.02);
        }
        this.broadleafInst.setColorAt(i, color);
      }
      this.broadleafInst.instanceColor!.needsUpdate = true;
    }
    if (this.birchInst) {
      for (let i = 0; i < this.birchCount; i++) {
        if (isAutumn) {
          color.setHSL(0.12 + ((i * 5) % 5) * 0.008, 0.82, 0.46 + ((i * 7) % 4) * 0.02);
        } else {
          color.setHSL(0.24 + ((i * 5) % 5) * 0.01, 0.54, 0.36 + ((i * 7) % 4) * 0.025);
        }
        this.birchInst.setColorAt(i, color);
      }
      this.birchInst.instanceColor!.needsUpdate = true;
    }
    if (this.orchardInst) {
      for (let i = 0; i < this.orchardCount; i++) {
        if (isAutumn) {
          color.setHSL(0.09 + ((i * 11) % 5) * 0.015, 0.68, 0.4);
        } else if (i % 7 === 0) {
          color.setHSL(0.95, 0.35, 0.72);
        } else {
          color.setHSL(0.25 + ((i * 11) % 5) * 0.012, 0.5, 0.34);
        }
        this.orchardInst.setColorAt(i, color);
      }
      this.orchardInst.instanceColor!.needsUpdate = true;
    }
  }

  public update(elapsed: number): void {
    this.windUniform.value = elapsed;
  }
}
