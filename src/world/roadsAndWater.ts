import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MarkowaData, RoadKind } from '../types';
import { TerrainSystem } from './terrain';
import { createStoneWallPBR, loadAsphaltPBRMaps, loadSidewalkPBR } from './textures';

export interface CrosswalkAnchor {
  x: number;
  z: number;
  angle: number;
  roadWidth: number;
  label: string;
}

function buildAsphaltTexture(dashedCenter: boolean, warmBase: string): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;

  const drawMarkings = () => {
    if (!dashedCenter) return;
    // Polish P-7b edge lines
    ctx.fillStyle = 'rgba(242, 242, 234, 0.78)';
    ctx.fillRect(18, 0, 8, S);
    ctx.fillRect(S - 26, 0, 8, S);

    // Polish P-1a dashed centerline
    ctx.fillStyle = 'rgba(248, 248, 240, 0.88)';
    for (let y = 24; y < S; y += 128) {
      ctx.fillRect(S * 0.5 - 4, y, 8, 68);
    }
  };

  ctx.fillStyle = warmBase;
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 3600; i++) {
    const x = (i * 73) % S;
    const y = (i * 139) % S;
    const v = 38 + ((i * 29) % 38);
    ctx.fillStyle = `rgba(${v}, ${v + 2}, ${v + 4}, 0.25)`;
    ctx.fillRect(x, y, 2, 2);
  }
  drawMarkings();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;

  const img = new Image();
  img.onload = () => {
    ctx.save();
    ctx.drawImage(img, 0, 0, S, S);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = warmBase === '#393e45' ? '#92979e' : '#a8a298';
    ctx.fillRect(0, 0, S, S);
    ctx.restore();
    drawMarkings();
    tex.needsUpdate = true;
  };
  img.src = '/textures/road_asphalt_diff.jpg';

  return tex;
}

function buildWaterTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = 256;
  b.height = 256;
  const bctx = b.getContext('2d')!;

  ctx.fillStyle = '#235e80';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 160; i++) {
    const x = (i * 59) % 256;
    const y = (i * 83) % 256;
    const w = 18 + (i % 26);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(135, 208, 242, 0.22)' : 'rgba(16, 48, 70, 0.22)';
    ctx.fillRect(x, y, w, 3);
    bctx.fillStyle = i % 2 === 0 ? '#bcbcbc' : '#4a4a4a';
    bctx.fillRect(x, y, w, 3);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap };
}

function buildRibbonGeometry(
  polylines: { p: [number, number][]; w: number }[],
  terrain: TerrainSystem,
  yOffset: number,
  maxSegLen = 8,
  uvScaleV = 12,
  uvScaleU = 1
): THREE.BufferGeometry | null {
  const geoms: THREE.BufferGeometry[] = [];

  for (const line of polylines) {
    if (line.p.length < 2) continue;

    const pts: [number, number][] = [line.p[0]];
    for (let i = 1; i < line.p.length; i++) {
      const [ax, az] = line.p[i - 1];
      const [bx, bz] = line.p[i];
      const d = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.ceil(d / maxSegLen));
      for (let s = 1; s <= n; s++) {
        const t = s / n;
        pts.push([ax + (bx - ax) * t, az + (bz - az) * t]);
      }
    }

    const halfW = line.w * 0.5;
    const pos: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    let distAcc = 0;

    for (let i = 0; i < pts.length; i++) {
      const [px, pz] = pts[i];
      if (i > 0) {
        distAcc += Math.hypot(px - pts[i - 1][0], pz - pts[i - 1][1]);
      }
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const dx = next[0] - prev[0];
      const dz = next[1] - prev[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      const y = terrain.getHeightAt(px, pz) + yOffset;

      pos.push(px - nx * halfW, y, pz - nz * halfW);
      pos.push(px + nx * halfW, y, pz + nz * halfW);
      uvs.push(0, distAcc / uvScaleV);
      uvs.push(uvScaleU, distAcc / uvScaleV);

      if (i < pts.length - 1) {
        const base = i * 2;
        idx.push(base, base + 1, base + 2);
        idx.push(base + 1, base + 3, base + 2);
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    geoms.push(g);
  }

  if (geoms.length === 0) return null;
  const merged = mergeGeometries(geoms, false);
  geoms.forEach((g) => g.dispose());
  return merged;
}

function offsetPolyline(
  pts: [number, number][],
  offsetMeters: number,
  terrain: TerrainSystem,
  maxRadiusFromCenter: number
): [number, number][][] {
  const chunks: [number, number][][] = [];
  let curr: [number, number][] = [];

  for (let i = 0; i < pts.length; i++) {
    const [px, pz] = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const ox = px + nx * offsetMeters;
    const oz = pz + nz * offsetMeters;

    if (
      Math.hypot(ox, oz) <= maxRadiusFromCenter &&
      terrain.isInsideMarkowa(ox, oz)
    ) {
      curr.push([ox, oz]);
    } else if (curr.length >= 2) {
      chunks.push(curr);
      curr = [];
    } else {
      curr = [];
    }
  }
  if (curr.length >= 2) chunks.push(curr);
  return chunks;
}

function segmentIntersect2D(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number
): [number, number] | null {
  const rX = bx - ax;
  const rZ = bz - az;
  const sX = dx - cx;
  const sZ = dz - cz;
  const denom = rX * sZ - rZ * sX;
  if (Math.abs(denom) < 1e-6) return null;
  const qpx = cx - ax;
  const qpz = cz - az;
  const t = (qpx * sZ - qpz * sX) / denom;
  const u = (qpx * rZ - qpz * rX) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return [ax + t * rX, az + t * rZ];
  }
  return null;
}

export class RoadsAndWaterSystem {
  public readonly group = new THREE.Group();
  public readonly crosswalks: CrosswalkAnchor[] = [];
  private readonly waterMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly roadMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly roadBaseRoughness: number[] = [];
  private lampMat: THREE.MeshStandardMaterial | null = null;
  private lampLights: THREE.PointLight[] = [];

  constructor(data: MarkowaData, terrain: TerrainSystem) {
    this.buildRoads(data, terrain);
    this.buildSidewalks(data, terrain);
    this.buildCrosswalks(data, terrain);
    this.buildWaterways(data, terrain);
    this.buildBridges(data, terrain);
    this.buildStreetlamps(data, terrain);
  }

  private buildRoads(data: MarkowaData, terrain: TerrainSystem): void {
    const groups: Record<RoadKind, { p: [number, number][]; w: number }[]> = {
      main: [],
      local: [],
      service: [],
      path: [],
    };
    for (const r of data.roads) {
      groups[r.k].push({ p: r.p, w: r.w });
    }

    const asphaltMaps = loadAsphaltPBRMaps();

    const specs: {
      kind: RoadKind;
      yOffset: number;
      dashed: boolean;
      color: string;
      roughness: number;
      polyOffset: number;
      usePbr: boolean;
    }[] = [
      { kind: 'path', yOffset: 0.08, dashed: false, color: '#7a6852', roughness: 0.96, polyOffset: -1, usePbr: false },
      { kind: 'service', yOffset: 0.11, dashed: false, color: '#61666c', roughness: 0.9, polyOffset: -2, usePbr: true },
      { kind: 'local', yOffset: 0.14, dashed: false, color: '#4c5259', roughness: 0.87, polyOffset: -3, usePbr: true },
      { kind: 'main', yOffset: 0.17, dashed: true, color: '#393e45', roughness: 0.84, polyOffset: -4, usePbr: true },
    ];

    for (const s of specs) {
      const geom = buildRibbonGeometry(groups[s.kind], terrain, s.yOffset, 8, 10, 1);
      if (!geom) continue;
      const tex = buildAsphaltTexture(s.dashed, s.color);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        normalMap: s.usePbr ? asphaltMaps.normalMap : null,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: s.usePbr ? asphaltMaps.roughnessMap : null,
        roughness: s.roughness,
        metalness: 0.04,
        polygonOffset: true,
        polygonOffsetFactor: s.polyOffset,
        polygonOffsetUnits: s.polyOffset,
      });
      this.roadMaterials.push(mat);
      this.roadBaseRoughness.push(s.roughness);
      const mesh = new THREE.Mesh(geom, mat);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  private buildSidewalks(data: MarkowaData, terrain: TerrainSystem): void {
    const paverLines: { p: [number, number][]; w: number }[] = [];
    const curbLines: { p: [number, number][]; w: number }[] = [];

    // 1. Official GUGiK BDOT10k pedestrian paths (OT_SKRP_L)
    if (data.sidewalks) {
      for (const sw of data.sidewalks) {
        if (sw.p.length >= 2) {
          paverLines.push({ p: sw.p, w: sw.w || 2.0 });
        }
      }
    }

    // 2. Raised cobblestone sidewalks & concrete curbs along central DW 881
    for (const r of data.roads) {
      if (r.k !== 'main' || r.p.length < 2) continue;
      const halfRoad = r.w * 0.5;
      // Right-hand sidewalk up to 1550m from center; both sides in dense Centrum (< 850m)
      const rightSidewalks = offsetPolyline(r.p, halfRoad + 1.05, terrain, 1550);
      for (const ch of rightSidewalks) {
        paverLines.push({ p: ch, w: 1.85 });
      }
      const rightCurbs = offsetPolyline(r.p, halfRoad + 0.09, terrain, 1550);
      for (const ch of rightCurbs) {
        curbLines.push({ p: ch, w: 0.18 });
      }

      const leftSidewalks = offsetPolyline(r.p, -(halfRoad + 1.05), terrain, 850);
      for (const ch of leftSidewalks) {
        paverLines.push({ p: ch, w: 1.75 });
      }
      const leftCurbs = offsetPolyline(r.p, -(halfRoad + 0.09), terrain, 850);
      for (const ch of leftCurbs) {
        curbLines.push({ p: ch, w: 0.18 });
      }
    }

    if (paverLines.length > 0) {
      const paverGeom = buildRibbonGeometry(paverLines, terrain, 0.24, 6, 2.8, 1);
      if (paverGeom) {
        const paverPbr = loadSidewalkPBR();
        const paverMat = new THREE.MeshStandardMaterial({
          map: paverPbr.map,
          normalMap: paverPbr.normalMap || null,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: paverPbr.roughnessMap || null,
          roughness: 0.86,
          metalness: 0.04,
          polygonOffset: true,
          polygonOffsetFactor: -5,
          polygonOffsetUnits: -5,
        });
        this.roadMaterials.push(paverMat);
        this.roadBaseRoughness.push(0.86);
        const paverMesh = new THREE.Mesh(paverGeom, paverMat);
        paverMesh.receiveShadow = true;
        this.group.add(paverMesh);
      }
    }

    if (curbLines.length > 0) {
      const curbGeom = buildRibbonGeometry(curbLines, terrain, 0.29, 6, 4, 1);
      if (curbGeom) {
        const curbMat = new THREE.MeshStandardMaterial({
          color: 0xb7bcc2,
          roughness: 0.9,
          metalness: 0.02,
          polygonOffset: true,
          polygonOffsetFactor: -6,
          polygonOffsetUnits: -6,
        });
        const curbMesh = new THREE.Mesh(curbGeom, curbMat);
        curbMesh.receiveShadow = true;
        this.group.add(curbMesh);
      }
    }
  }

  private buildCrosswalks(data: MarkowaData, terrain: TerrainSystem): void {
    const hubs: { x: number; z: number; label: string }[] = [];
    const wantedLandmarks = ['kosciol-sw-doroty', 'muzeum-ulmow', 'skansen-markowa'];
    for (const lm of data.landmarks) {
      if (wantedLandmarks.includes(lm.id)) {
        hubs.push({ x: lm.x, z: lm.z, label: lm.name });
      }
    }
    for (const pl of data.places || []) {
      if (
        pl.category === 'school' ||
        pl.id === 'biedronka-markowa' ||
        pl.id === 'delikatesy-centrum'
      ) {
        hubs.push({ x: pl.x, z: pl.z, label: pl.name });
      }
    }

    const mainRoads = data.roads.filter((r) => r.k === 'main' && r.p.length >= 2);
    if (mainRoads.length === 0 || hubs.length === 0) return;

    // Build zebra stripe canvas texture (P-10)
    const cw = document.createElement('canvas');
    cw.width = 256;
    cw.height = 128;
    const ctx = cw.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 128);
    ctx.fillStyle = 'rgba(246, 246, 242, 0.92)';
    const stripes = 6;
    const stride = 256 / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillRect(i * stride + 6, 8, stride - 14, 112);
    }
    const cwTex = new THREE.CanvasTexture(cw);
    cwTex.colorSpace = THREE.SRGBColorSpace;
    const cwMat = new THREE.MeshStandardMaterial({
      map: cwTex,
      transparent: true,
      roughness: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -7,
      polygonOffsetUnits: -7,
    });

    for (const hub of hubs) {
      let bestDistSq = 130 * 130;
      let bestPt: [number, number] | null = null;
      let bestAngle = 0;
      let bestWidth = 7.4;

      for (const r of mainRoads) {
        for (let i = 1; i < r.p.length; i++) {
          const [ax, az] = r.p[i - 1];
          const [bx, bz] = r.p[i];
          const dx = bx - ax;
          const dz = bz - az;
          const lenSq = dx * dx + dz * dz;
          if (lenSq < 1) continue;
          let t = ((hub.x - ax) * dx + (hub.z - az) * dz) / lenSq;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
          const px = ax + t * dx;
          const pz = az + t * dz;
          const dSq = (hub.x - px) ** 2 + (hub.z - pz) ** 2;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestPt = [px, pz];
            bestAngle = Math.atan2(dx, dz);
            bestWidth = r.w;
          }
        }
      }

      if (!bestPt) continue;
      const tooClose = this.crosswalks.some(
        (c) => Math.hypot(c.x - bestPt![0], c.z - bestPt![1]) < 48
      );
      if (tooClose) continue;

      const [cx, cz] = bestPt;
      const cy = terrain.getHeightAt(cx, cz) + 0.2;
      const cwGeom = new THREE.PlaneGeometry(bestWidth - 0.6, 3.6);
      cwGeom.rotateX(-Math.PI / 2);
      const cwMesh = new THREE.Mesh(cwGeom, cwMat);
      cwMesh.position.set(cx, cy, cz);
      cwMesh.rotation.y = bestAngle;
      cwMesh.receiveShadow = true;
      this.group.add(cwMesh);

      this.crosswalks.push({
        x: cx,
        z: cz,
        angle: bestAngle,
        roadWidth: bestWidth,
        label: hub.label,
      });
    }
  }

  private buildWaterways(data: MarkowaData, terrain: TerrainSystem): void {
    const waterGeom = buildRibbonGeometry(data.waterways, terrain, 0.07, 7);
    const { map, bumpMap } = buildWaterTextures();

    const waterMat = new THREE.MeshStandardMaterial({
      map,
      bumpMap,
      bumpScale: 0.08,
      roughness: 0.14,
      metalness: 0.32,
      transparent: true,
      opacity: 0.92,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.waterMaterials.push(waterMat);

    if (waterGeom) {
      const streamMesh = new THREE.Mesh(waterGeom, waterMat);
      streamMesh.receiveShadow = true;
      this.group.add(streamMesh);
    }

    const pondGeoms: THREE.BufferGeometry[] = [];
    for (const lu of data.landuses) {
      if (lu.k !== 'water' || lu.p.length < 3) continue;
      const shape = new THREE.Shape();
      lu.p.forEach(([px, pz], i) => {
        if (i === 0) shape.moveTo(px, -pz);
        else shape.lineTo(px, -pz);
      });
      shape.closePath();
      const sg = new THREE.ShapeGeometry(shape);
      sg.rotateX(-Math.PI / 2);
      const avgY =
        lu.p.reduce((acc, [px, pz]) => acc + terrain.getHeightAt(px, pz), 0) /
          lu.p.length +
        0.1;
      sg.translate(0, avgY, 0);
      pondGeoms.push(sg);
    }
    if (pondGeoms.length > 0) {
      const mergedPonds = mergeGeometries(pondGeoms, false);
      pondGeoms.forEach((g) => g.dispose());
      if (mergedPonds) {
        const pondMesh = new THREE.Mesh(mergedPonds, waterMat);
        pondMesh.receiveShadow = true;
        this.group.add(pondMesh);
      }
    }
  }

  private buildBridges(data: MarkowaData, terrain: TerrainSystem): void {
    const crossings: { x: number; z: number; angle: number; width: number }[] = [];
    const streams = data.waterways.filter((w) => w.w >= 2.5);

    for (const r of data.roads) {
      if (r.k !== 'main' && r.k !== 'local') continue;
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1];
        const [bx, bz] = r.p[i];
        const rAngle = Math.atan2(bx - ax, bz - az);

        for (const st of streams) {
          for (let j = 1; j < st.p.length; j++) {
            const [cx, cz] = st.p[j - 1];
            const [dx, dz] = st.p[j];
            const hit = segmentIntersect2D(ax, az, bx, bz, cx, cz, dx, dz);
            if (!hit) continue;
            const duplicate = crossings.some(
              (c) => Math.hypot(c.x - hit[0], c.z - hit[1]) < 38
            );
            if (!duplicate) {
              crossings.push({
                x: hit[0],
                z: hit[1],
                angle: rAngle,
                width: r.w + 0.8,
              });
            }
          }
        }
      }
    }

    if (crossings.length === 0) return;

    const stonePbr = createStoneWallPBR();
    const stoneMat = new THREE.MeshStandardMaterial({
      map: stonePbr.map,
      bumpMap: stonePbr.bumpMap || null,
      bumpScale: 0.14,
      roughness: 0.88,
    });
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x52575e,
      roughness: 0.84,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xd0d4d8,
      roughness: 0.65,
    });

    for (const br of crossings) {
      const y = terrain.getHeightAt(br.x, br.z);
      const bg = new THREE.Group();
      bg.position.set(br.x, y, br.z);
      bg.rotation.y = br.angle;

      const span = 8.4;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(br.width, 0.45, span), deckMat);
      deck.position.y = 0.38;
      deck.castShadow = true;
      deck.receiveShadow = true;
      bg.add(deck);

      for (const zSide of [-1, 1]) {
        const abutment = new THREE.Mesh(
          new THREE.BoxGeometry(br.width + 0.6, 1.4, 1.1),
          stoneMat
        );
        abutment.position.set(0, -0.1, zSide * (span * 0.5 - 0.35));
        abutment.castShadow = true;
        bg.add(abutment);
      }

      for (const xSide of [-1, 1]) {
        const rx = xSide * (br.width * 0.5 - 0.15);
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, span), railMat);
        topRail.position.set(rx, 1.45, 0);
        topRail.castShadow = true;
        bg.add(topRail);

        for (let pz = -span * 0.45; pz <= span * 0.45; pz += span * 0.3) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.95, 0.22), railMat);
          post.position.set(rx, 1.0, pz);
          post.castShadow = true;
          bg.add(post);
        }
      }

      this.group.add(bg);
    }
  }

  private buildStreetlamps(data: MarkowaData, terrain: TerrainSystem): void {
    const spots: { x: number; y: number; z: number }[] = [];
    for (const r of data.roads) {
      if (r.k !== 'main') continue;
      let distAcc = 0;
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1];
        const [bx, bz] = r.p[i];
        const segLen = Math.hypot(bx - ax, bz - az);
        if (segLen < 1) continue;
        const nx = -(bz - az) / segLen;
        const nz = (bx - ax) / segLen;
        let d = 0;
        while (d < segLen) {
          if (distAcc >= 48) {
            distAcc = 0;
            const t = d / segLen;
            const px = ax + (bx - ax) * t + nx * 4.4;
            const pz = az + (bz - az) * t + nz * 4.4;
            if (Math.hypot(px, pz) < 1350 && terrain.isInsideMarkowa(px, pz)) {
              spots.push({ x: px, y: terrain.getHeightAt(px, pz), z: pz });
            }
          }
          const step = Math.min(12, segLen - d);
          d += step;
          distAcc += step;
        }
      }
    }

    if (spots.length === 0) return;

    const poleGeom = new THREE.CylinderGeometry(0.08, 0.11, 5.2, 8);
    poleGeom.translate(0, 2.6, 0);
    const bulbGeom = new THREE.SphereGeometry(0.24, 10, 8);
    bulbGeom.translate(0, 5.25, 0);

    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x2f353b,
      roughness: 0.6,
      metalness: 0.5,
    });
    this.lampMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xffb74d,
      emissiveIntensity: 0.15,
      roughness: 0.3,
    });

    const poleInst = new THREE.InstancedMesh(poleGeom, poleMat, spots.length);
    const bulbInst = new THREE.InstancedMesh(bulbGeom, this.lampMat, spots.length);
    poleInst.castShadow = true;

    const dummy = new THREE.Object3D();
    spots.forEach((s, idx) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.updateMatrix();
      poleInst.setMatrixAt(idx, dummy.matrix);
      bulbInst.setMatrixAt(idx, dummy.matrix);
    });

    this.group.add(poleInst, bulbInst);

    const centralSpots = spots
      .filter((s) => Math.hypot(s.x, s.z) < 420)
      .slice(0, 6);
    for (const cs of centralSpots) {
      const pl = new THREE.PointLight(0xffb454, 0, 26, 1.8);
      pl.position.set(cs.x, cs.y + 5.1, cs.z);
      this.lampLights.push(pl);
      this.group.add(pl);
    }
  }

  public setNightGlow(intensity: number): void {
    if (this.lampMat) {
      this.lampMat.emissiveIntensity = 0.15 + intensity * 2.2;
    }
    for (const pl of this.lampLights) {
      pl.intensity = intensity * 8.0;
    }
  }

  public setWeatherWetness(wetness: number): void {
    this.roadMaterials.forEach((m, i) => {
      m.roughness = THREE.MathUtils.lerp(this.roadBaseRoughness[i], 0.24, wetness);
    });
  }

  public update(dt: number): void {
    for (const mat of this.waterMaterials) {
      if (mat.map) mat.map.offset.y -= dt * 0.28;
      if (mat.bumpMap) mat.bumpMap.offset.y -= dt * 0.36;
    }
  }
}
