import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MarkowaData } from '../types';
import { EngineUniforms } from './light';
import { shadowFragment, treeFragment, treeShadowVertex, treeVertex } from './shaders';
import { TerrainEngine } from './terrain';
import { isInsideExclusions, ModelExclusion } from './models/shared';

interface TreeRecord {
  x: number;
  z: number;
  h: number;
  r: number;
  species: number; // 0 conifer, 1 broadleaf, 2 orchard
  specSeed: number;
}

function buildBroadleafPrototype(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.11, 0.22, 0.42, 5);
  trunk.translate(0, 0.21, 0);
  trunk.setAttribute('aLeaf', new THREE.BufferAttribute(new Float32Array(trunk.attributes.position.count).fill(0), 1));
  parts.push(trunk);

  const lobes: [number, number, number, number, number][] = [
    [0.0, 0.66, 0.0, 0.88, 0.82],
    [0.42, 0.56, 0.26, 0.58, 0.56],
    [-0.38, 0.58, -0.22, 0.62, 0.58],
    [0.08, 0.82, -0.14, 0.54, 0.52],
  ];
  for (const [ox, oy, oz, rx, ry] of lobes) {
    const g = new THREE.IcosahedronGeometry(1.0, 0);
    g.scale(rx, ry * 0.42, rx);
    g.translate(ox, oy, oz);
    g.setAttribute('aLeaf', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1));
    parts.push(g);
  }
  const merged = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)), false)!;
  parts.forEach((p) => p.dispose());
  return merged;
}

function buildConiferPrototype(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.08, 0.20, 0.45, 5);
  trunk.translate(0, 0.225, 0);
  trunk.setAttribute('aLeaf', new THREE.BufferAttribute(new Float32Array(trunk.attributes.position.count).fill(0), 1));
  parts.push(trunk);

  const tiers: [number, number, number][] = [
    [0.36, 1.05, 0.42],
    [0.62, 0.76, 0.38],
    [0.86, 0.44, 0.30],
  ];
  for (const [y, rad, h] of tiers) {
    const c = new THREE.ConeGeometry(rad, h, 5);
    c.translate(0, y, 0);
    c.setAttribute('aLeaf', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count).fill(1), 1));
    parts.push(c);
  }
  const merged = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)), false)!;
  parts.forEach((p) => p.dispose());
  return merged;
}

function buildShadowProxyPrototype(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.85, 0);
  g.scale(0.95, 0.55, 0.95);
  g.translate(0, 0.62, 0);
  return g.index ? g.toNonIndexed() : g;
}

function parseTreesBinary(buf: ArrayBuffer): TreeRecord[] | null {
  if (buf.byteLength < 8) return null;
  const dv = new DataView(buf);
  const magic =
    String.fromCharCode(dv.getUint8(0)) +
    String.fromCharCode(dv.getUint8(1)) +
    String.fromCharCode(dv.getUint8(2)) +
    String.fromCharCode(dv.getUint8(3));
  if (magic !== 'TREE') return null;
  const count = dv.getUint32(4, true);
  if (buf.byteLength < 8 + count * 10) return null;
  const out: TreeRecord[] = new Array(count);
  let off = 8;
  for (let i = 0; i < count; i++) {
    const x = dv.getInt16(off, true) * 0.1;
    const z = dv.getInt16(off + 2, true) * 0.1;
    const h = dv.getInt16(off + 4, true) * 0.1;
    const r = dv.getInt16(off + 6, true) * 0.1;
    const ss = dv.getUint16(off + 8, true);
    out[i] = { x, z, h, r, species: ss & 3, specSeed: ss };
    off += 10;
  }
  return out;
}

export class TreesEngine {
  public readonly group = new THREE.Group();
  public readonly shadowGroup = new THREE.Group();
  public readonly count: number;

  constructor(
    data: MarkowaData,
    terrain: TerrainEngine,
    uniforms: EngineUniforms,
    isMobile: boolean,
    lidarBuf?: ArrayBuffer | null,
    exclusions: ModelExclusion[] = []
  ) {
    let records = lidarBuf ? parseTreesBinary(lidarBuf) : null;
    if (!records || records.length < 500) {
      records = data.trees.map(([x, z, sp, sc], idx) => {
        const s = sp === 0 ? 0 : sp === 3 ? 2 : 1;
        const h = (s === 0 ? 11.5 : s === 2 ? 5.2 : 9.2) * sc;
        const r = h * (s === 0 ? 0.28 : 0.36);
        const seed = ((idx * 37) % 8000);
        return { x, z, h, r, species: s, specSeed: (seed << 2) | s };
      });
    }

    // Keep trees off handcrafted model plazas, courts, and buildings
    if (exclusions.length > 0) {
      records = records.filter((t) => !isInsideExclusions(t.x, t.z, exclusions));
    }
    const museum = data.landmarks.find((l) => l.id === 'muzeum-ulmow');
    if (museum) {
      records = records.filter((t) => {
        const dx = Math.abs(t.x - museum.x);
        const dz = t.z - museum.z;
        return !(dx < 26 && dz > -22 && dz < 30);
      });
    }

    const cap = isMobile ? 9500 : 22000;
    if (records.length > cap) records = records.slice(0, cap);
    this.count = records.length;

    const conifers = records.filter((t) => t.species === 0);
    const broads = records.filter((t) => t.species !== 0);

    const treeMat = new THREE.ShaderMaterial({
      vertexShader: treeVertex,
      fragmentShader: treeFragment,
      uniforms: uniforms,
    });
    const shadowMat = new THREE.ShaderMaterial({
      vertexShader: treeShadowVertex,
      fragmentShader: shadowFragment,
      uniforms: {
        uSun: uniforms.uSun,
        uStorm: uniforms.uStorm,
        uFar: uniforms.uFar,
        uDark: uniforms.uDark,
        uGround: uniforms.uGround,
      },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    const shadowProxy = buildShadowProxyPrototype();
    const addInst = (proto: THREE.BufferGeometry, list: TreeRecord[]) => {
      if (list.length === 0) return;
      const aTree = new Float32Array(list.length * 4);
      const aGround = new Float32Array(list.length * 4);
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        const y = terrain.getHeightAt(t.x, t.z);
        const [dx, dz] = terrain.getSlopeAt(t.x, t.z);
        aTree[i * 4] = t.x;
        aTree[i * 4 + 1] = t.z;
        aTree[i * 4 + 2] = t.h;
        aTree[i * 4 + 3] = t.r;
        aGround[i * 4] = y;
        aGround[i * 4 + 1] = dx;
        aGround[i * 4 + 2] = dz;
        aGround[i * 4 + 3] = t.specSeed;
      }

      const instTreeAttr = new THREE.InstancedBufferAttribute(aTree, 4);
      const instGroundAttr = new THREE.InstancedBufferAttribute(aGround, 4);

      const instGeo = new THREE.InstancedBufferGeometry();
      instGeo.setAttribute('position', proto.attributes.position);
      instGeo.setAttribute('normal', proto.attributes.normal);
      instGeo.setAttribute('aLeaf', proto.attributes.aLeaf);
      instGeo.setAttribute('aTree', instTreeAttr);
      instGeo.setAttribute('aGround', instGroundAttr);
      instGeo.instanceCount = list.length;

      const mesh = new THREE.Mesh(instGeo, treeMat);
      mesh.frustumCulled = false;
      this.group.add(mesh);

      const shGeo = new THREE.InstancedBufferGeometry();
      shGeo.setAttribute('position', shadowProxy.attributes.position);
      shGeo.setAttribute('aTree', instTreeAttr);
      shGeo.setAttribute('aGround', instGroundAttr);
      shGeo.instanceCount = list.length;

      const shMesh = new THREE.Mesh(shGeo, shadowMat);
      shMesh.frustumCulled = false;
      shMesh.renderOrder = 2;
      this.shadowGroup.add(shMesh);
    };

    addInst(buildConiferPrototype(), conifers);
    addInst(buildBroadleafPrototype(), broads);
  }
}
