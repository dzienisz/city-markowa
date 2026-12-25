import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MarkowaData } from '../types';
import { EngineUniforms } from './light';
import { streetFragment, streetVertex, waterFragment, waterVertex } from './shaders';
import { TerrainEngine } from './terrain';

function resample(pts: [number, number][], maxStep = 6.0): [number, number][] {
  if (pts.length < 2) return pts;
  const out: [number, number][] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    const d = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(d / maxStep));
    for (let s = 1; s <= n; s++) {
      out.push([ax + ((bx - ax) * s) / n, az + ((bz - az) * s) / n]);
    }
  }
  return out;
}

function miterNormal(pts: [number, number][], i: number): [number, number] {
  let tx = 0, tz = 0;
  if (i > 0) {
    const dx = pts[i][0] - pts[i - 1][0], dz = pts[i][1] - pts[i - 1][1];
    const l = Math.hypot(dx, dz); if (l > 1e-4) { tx += dx / l; tz += dz / l; }
  }
  if (i < pts.length - 1) {
    const dx = pts[i + 1][0] - pts[i][0], dz = pts[i + 1][1] - pts[i][1];
    const l = Math.hypot(dx, dz); if (l > 1e-4) { tx += dx / l; tz += dz / l; }
  }
  const l = Math.hypot(tx, tz) || 1;
  return [-tz / l, tx / l];
}

function buildStreetRibbon(
  lines: { p: [number, number][]; w: number }[],
  terrain: TerrainEngine,
  yOffset: number,
  kindVal: number
): THREE.BufferGeometry | null {
  const geoms: THREE.BufferGeometry[] = [];
  for (const line of lines) {
    if (line.p.length < 2) continue;
    const pts = resample(line.p, 6.0);
    const halfW = line.w * 0.5;
    const pos: number[] = [];
    const road: number[] = [];
    const idx: number[] = [];
    let along = 0;
    for (let i = 0; i < pts.length; i++) {
      const [px, pz] = pts[i];
      if (i > 0) along += Math.hypot(px - pts[i - 1][0], pz - pts[i - 1][1]);
      const [nx, nz] = miterNormal(pts, i);
      const lx = px - nx * halfW, lz = pz - nz * halfW;
      const rx = px + nx * halfW, rz = pz + nz * halfW;
      pos.push(lx, terrain.getHeightAt(lx, lz) + yOffset, lz);
      pos.push(rx, terrain.getHeightAt(rx, rz) + yOffset, rz);
      road.push(-halfW, halfW, along, kindVal);
      road.push(halfW, halfW, along, kindVal);
      if (i < pts.length - 1) {
        const b = i * 2;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aRoad', new THREE.Float32BufferAttribute(road, 4));
    g.setIndex(idx);
    geoms.push(g);
  }
  if (geoms.length === 0) return null;
  const merged = mergeGeometries(geoms, false);
  geoms.forEach((g) => g.dispose());
  return merged;
}

/**
 * OpenCities-style close-up streets:
 * - Zero fake brown ribbons drawn over the Ulma Museum park or lawns!
 * - DW 881 main road, local roads & main-road sidewalks fade smoothly into real HD 2024 orthophoto past ~220 m.
 * - Markówka stream & ponds use reflective horizon water shader.
 */
export class RoadsAndWaterEngine {
  public readonly group = new THREE.Group();
  public readonly mainRoads: [number, number][][] = [];

  constructor(data: MarkowaData, terrain: TerrainEngine, uniforms: EngineUniforms) {
    const mainLines: { p: [number, number][]; w: number }[] = [];
    const localLines: { p: [number, number][]; w: number }[] = [];
    const sidewalkLines: { p: [number, number][]; w: number }[] = [];

    for (const r of data.roads) {
      if (r.k === 'main') {
        mainLines.push({ p: r.p, w: r.w });
        this.mainRoads.push(r.p);
        // Generate concrete sidewalks flanking DW 881 inside the village core (<1550m)
        const off = r.w * 0.5 + 1.05;
        const right: [number, number][] = [];
        for (let i = 0; i < r.p.length; i++) {
          const [px, pz] = r.p[i];
          if (Math.hypot(px, pz) > 1550) {
            if (right.length >= 2) sidewalkLines.push({ p: [...right], w: 1.8 });
            right.length = 0;
            continue;
          }
          const [nx, nz] = miterNormal(r.p, i);
          right.push([px + nx * off, pz + nz * off]);
        }
        if (right.length >= 2) sidewalkLines.push({ p: right, w: 1.8 });
      } else if (r.k === 'local') {
        localLines.push({ p: r.p, w: r.w });
      }
    }

    const streetMat = new THREE.ShaderMaterial({
      vertexShader: streetVertex,
      fragmentShader: streetFragment,
      uniforms: uniforms,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });

    const addStreet = (lines: { p: [number, number][]; w: number }[], yOff: number, kindVal: number, order: number) => {
      const geo = buildStreetRibbon(lines, terrain, yOff, kindVal);
      if (!geo) return;
      const m = new THREE.Mesh(geo, streetMat);
      m.renderOrder = order;
      this.group.add(m);
    };

    addStreet(localLines, 0.14, 1.0, 3);
    addStreet(mainLines, 0.18, 0.0, 4);
    addStreet(sidewalkLines, 0.21, 2.0, 5);

    // Real OSM crosswalks along DW 881
    if (data.crossings && data.crossings.length > 0) {
      const cwCanvas = document.createElement('canvas');
      cwCanvas.width = 256;
      cwCanvas.height = 128;
      const ctx = cwCanvas.getContext('2d')!;
      ctx.fillStyle = 'rgba(240, 240, 234, 0.9)';
      for (let i = 0; i < 6; i++) ctx.fillRect(i * (256 / 6) + 7, 10, 28, 108);
      const cwTex = new THREE.CanvasTexture(cwCanvas);
      cwTex.colorSpace = THREE.SRGBColorSpace;
      const cwMat = new THREE.MeshBasicMaterial({
        map: cwTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -5,
      });
      const mainSegs = data.roads.filter((r) => r.k === 'main' && r.p.length >= 2);
      const used: [number, number][] = [];
      for (const cr of data.crossings) {
        let bestD2 = 18 * 18, bx = 0, bz = 0, ang = 0, rw = 7.2, found = false;
        for (const r of mainSegs) {
          for (let i = 1; i < r.p.length; i++) {
            const [ax, az] = r.p[i - 1], [cx, cz] = r.p[i];
            const dx = cx - ax, dz = cz - az, l2 = dx * dx + dz * dz;
            if (l2 < 1) continue;
            const t = Math.max(0, Math.min(1, ((cr.x - ax) * dx + (cr.z - az) * dz) / l2));
            const px = ax + t * dx, pz = az + t * dz;
            const d2 = (cr.x - px) ** 2 + (cr.z - pz) ** 2;
            if (d2 < bestD2) { bestD2 = d2; bx = px; bz = pz; ang = Math.atan2(dx, dz); rw = r.w; found = true; }
          }
        }
        if (!found || used.some(([ux, uz]) => Math.hypot(ux - bx, uz - bz) < 16)) continue;
        used.push([bx, bz]);
        const g = new THREE.PlaneGeometry(rw - 0.6, 3.2);
        g.rotateX(-Math.PI / 2);
        g.rotateY(ang);
        g.translate(bx, terrain.getHeightAt(bx, bz) + 0.23, bz);
        const m = new THREE.Mesh(g, cwMat);
        m.renderOrder = 6;
        this.group.add(m);
      }
    }

    // Streetlamps lining DW 881
    const lampSpots: [number, number, number][] = [];
    for (const r of data.roads) {
      if (r.k !== 'main') continue;
      let acc = 0;
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1], [bx, bz] = r.p[i];
        const seg = Math.hypot(bx - ax, bz - az);
        if (seg < 1) continue;
        const nx = -(bz - az) / seg, nz = (bx - ax) / seg;
        let d = 0;
        while (d < seg) {
          if (acc >= 54) {
            acc = 0;
            const px = ax + ((bx - ax) * d) / seg + nx * 4.5;
            const pz = az + ((bz - az) * d) / seg + nz * 4.5;
            if (Math.hypot(px, pz) < 1350 && terrain.isInsideMarkowa(px, pz)) {
              lampSpots.push([px, terrain.getHeightAt(px, pz), pz]);
            }
          }
          const st = Math.min(14, seg - d);
          d += st; acc += st;
        }
      }
    }
    if (lampSpots.length > 0) {
      const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 5.8, 6);
      poleGeo.translate(0, 2.7, 0);
      const poleMat = new THREE.MeshBasicMaterial({ color: 0x2c3238 });
      const bulbGeo = new THREE.SphereGeometry(0.24, 6, 5);
      bulbGeo.translate(0, 5.65, 0);
      const bulbMat = new THREE.ShaderMaterial({
        uniforms: { uNight: uniforms.uNight },
        vertexShader: `void main(){ gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform float uNight; void main(){ vec3 c = mix(vec3(0.85,0.84,0.80), vec3(1.0,0.80,0.44)*1.35, smoothstep(0.1,0.8,uNight)); gl_FragColor = vec4(c,1.0); }`,
      });
      const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampSpots.length);
      const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, lampSpots.length);
      const dummy = new THREE.Object3D();
      lampSpots.forEach(([lx, ly, lz], idx) => {
        dummy.position.set(lx, ly - 0.1, lz);
        dummy.updateMatrix();
        poles.setMatrixAt(idx, dummy.matrix);
        bulbs.setMatrixAt(idx, dummy.matrix);
      });
      this.group.add(poles, bulbs);
    }

    // Markówka stream & ponds
    const waterMat = new THREE.ShaderMaterial({
      vertexShader: waterVertex,
      fragmentShader: waterFragment,
      uniforms: uniforms,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const streamGeo = buildStreetRibbon(data.waterways, terrain, 0.10, 0);
    if (streamGeo) this.group.add(new THREE.Mesh(streamGeo, waterMat));

    const pondGeos: THREE.BufferGeometry[] = [];
    for (const lu of data.landuses) {
      if (lu.k !== 'water' || lu.p.length < 3) continue;
      const shape = new THREE.Shape();
      lu.p.forEach(([px, pz], i) => (i === 0 ? shape.moveTo(px, -pz) : shape.lineTo(px, -pz)));
      shape.closePath();
      const sg = new THREE.ShapeGeometry(shape);
      sg.rotateX(-Math.PI / 2);
      const avgY = lu.p.reduce((a, [px, pz]) => a + terrain.getHeightAt(px, pz), 0) / lu.p.length + 0.12;
      sg.translate(0, avgY, 0);
      pondGeos.push(sg);
    }
    if (pondGeos.length > 0) {
      const merged = mergeGeometries(pondGeos, false);
      pondGeos.forEach((g) => g.dispose());
      if (merged) this.group.add(new THREE.Mesh(merged, waterMat));
    }
  }
}
