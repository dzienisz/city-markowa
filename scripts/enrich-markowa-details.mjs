import fs from 'node:fs/promises';
import path from 'node:path';

function round1(v) {
  return Math.round(v * 10) / 10;
}

function pointInPolygon(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1];
    const xj = poly[j][0], zj = poly[j][1];
    const intersect =
      zi > z !== zj > z &&
      x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function makeRng(seed = 20261218) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

async function postOverpass(query) {
  const endpoints = [
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass-api.de/api/interpreter',
    'https://lz4.overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ];
  const body = new URLSearchParams({ data: query }).toString();
  for (let round = 0; round < 3; round++) {
    for (const url of endpoints) {
      try {
        const resp = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
            'User-Agent': 'city-markowa-3d/1.0',
          },
          body,
          signal: AbortSignal.timeout(22000),
        });
        if (!resp.ok) {
          console.warn(`Overpass ${url} zwrócił HTTP ${resp.status}`);
          continue;
        }
        const txt = await resp.text();
        if (!txt.trim().startsWith('{')) {
          console.warn(`Overpass ${url} zwrócił nie-JSON`);
          continue;
        }
        const json = JSON.parse(txt);
        if (Array.isArray(json?.elements) && json.elements.length > 0) {
          console.log(`   Pobrano ${json.elements.length} elementów z ${url}`);
          return json.elements;
        }
      } catch (err) {
        console.warn(`Błąd Overpass ${url}:`, err.message);
      }
    }
    await new Promise((r) => setTimeout(r, 2500));
  }
  throw new Error('Nie udało się pobrać danych z Overpass API');
}

async function fetchOverpassDetails() {
  const qNodes = `
[out:json][timeout:20];
(
  node["highway"="crossing"](49.9949,22.2589,50.0525,22.3542);
  node["natural"="tree"](49.9949,22.2589,50.0525,22.3542);
);
out body;
`;
  const qBarriers = `
[out:json][timeout:25];
way["barrier"~"fence|wall|hedge"](49.9949,22.2589,50.0525,22.3542);
out geom;
`;
  const qFootways = `
[out:json][timeout:25];
way["highway"="footway"](49.9949,22.2589,50.0525,22.3542);
out geom;
`;
  const els1 = await postOverpass(qNodes);
  await new Promise((r) => setTimeout(r, 1200));
  const els2 = await postOverpass(qBarriers);
  await new Promise((r) => setTimeout(r, 1200));
  const els3 = await postOverpass(qFootways);
  return [...els1, ...els2, ...els3];
}

function buildSpatialPoints(cellSize) {
  const grid = new Map();
  return {
    add(x, z) {
      const key = `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;
      let list = grid.get(key);
      if (!list) {
        list = [];
        grid.set(key, list);
      }
      list.push([x, z]);
    },
    hasNear(x, z, dist) {
      const d2 = dist * dist;
      const gx = Math.floor(x / cellSize);
      const gz = Math.floor(z / cellSize);
      const rad = Math.ceil(dist / cellSize);
      for (let ix = gx - rad; ix <= gx + rad; ix++) {
        for (let iz = gz - rad; iz <= gz + rad; iz++) {
          const pts = grid.get(`${ix},${iz}`);
          if (!pts) continue;
          for (const [px, pz] of pts) {
            if ((px - x) ** 2 + (pz - z) ** 2 < d2) return true;
          }
        }
      }
      return false;
    },
  };
}

async function main() {
  const dataPath = path.resolve('public/data/markowa.json');
  const data = JSON.parse(await fs.readFile(dataPath, 'utf-8'));

  const { lat0, lon0 } = data.meta;
  const cosLat0 = Math.cos((lat0 * Math.PI) / 180);
  const mLat = 111320;
  const mLon = 111320 * cosLat0;
  const toXZ = (lat, lon) => [
    round1((lon - lon0) * mLon),
    round1(-(lat - lat0) * mLat),
  ];

  const boundary = data.boundary;
  const elements = await fetchOverpassDetails();

  const nodeCoords = new Map();
  for (const el of elements) {
    if (el.type === 'node') {
      nodeCoords.set(el.id, toXZ(el.lat, el.lon));
    }
  }

  // 1. Real crossings inside Markowa
  const crossings = [];
  const osmTrees = [];
  for (const el of elements) {
    if (el.type !== 'node') continue;
    const [x, z] = nodeCoords.get(el.id);
    if (!pointInPolygon(x, z, boundary)) continue;
    if (el.tags?.highway === 'crossing') {
      const marked =
        el.tags.crossing === 'marked' || el.tags.crossing_ref === 'zebra';
      crossings.push({ x, z, ...(marked ? { marked: true } : {}) });
    } else if (el.tags?.natural === 'tree') {
      osmTrees.push([x, z]);
    }
  }

  // 2. Real fences/walls/hedges and footways inside Markowa (supports both out geom & nodes)
  const fences = [];
  const osmFootways = [];
  for (const el of elements) {
    if (el.type !== 'way') continue;
    let pts = [];
    if (Array.isArray(el.geometry)) {
      pts = el.geometry.map((g) => toXZ(g.lat, g.lon));
    } else if (Array.isArray(el.nodes)) {
      for (const nid of el.nodes) {
        const c = nodeCoords.get(nid);
        if (c) pts.push(c);
      }
    }
    if (pts.length < 2) continue;
    const insideCount = pts.filter(([px, pz]) => pointInPolygon(px, pz, boundary)).length;
    if (insideCount < 2) continue;

    if (el.tags?.barrier) {
      const k =
        el.tags.barrier === 'wall'
          ? 'wall'
          : el.tags.barrier === 'hedge'
            ? 'hedge'
            : 'fence';
      fences.push({ p: pts, k });
    } else if (el.tags?.highway === 'footway') {
      osmFootways.push({ p: pts, w: 2.0 });
    }
  }

  // Deduplicate footways against existing sidewalks
  const existingSw = Array.isArray(data.sidewalks) ? [...data.sidewalks] : [];
  const swGrid = buildSpatialPoints(16);
  for (const sw of existingSw) {
    for (const [px, pz] of sw.p) swGrid.add(px, pz);
  }
  let addedFootways = 0;
  for (const fw of osmFootways) {
    const mid = fw.p[Math.floor(fw.p.length / 2)];
    if (!swGrid.hasNear(mid[0], mid[1], 5)) {
      existingSw.push(fw);
      for (const [px, pz] of fw.p) swGrid.add(px, pz);
      addedFootways++;
    }
  }

  // 3. Build obstacle grids for safe dense tree generation
  const roadGrid = buildSpatialPoints(24);
  for (const r of data.roads) {
    for (let i = 1; i < r.p.length; i++) {
      const [ax, az] = r.p[i - 1];
      const [bx, bz] = r.p[i];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 5));
      for (let s = 0; s <= steps; s++) {
        roadGrid.add(ax + ((bx - ax) * s) / steps, az + ((bz - az) * s) / steps);
      }
    }
  }

  const waterGrid = buildSpatialPoints(20);
  for (const w of data.waterways) {
    for (let i = 1; i < w.p.length; i++) {
      const [ax, az] = w.p[i - 1];
      const [bx, bz] = w.p[i];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 6));
      for (let s = 0; s <= steps; s++) {
        waterGrid.add(ax + ((bx - ax) * s) / steps, az + ((bz - az) * s) / steps);
      }
    }
  }

  const bldgBoxes = [];
  for (const b of data.buildings) {
    if (b.p.length < 3) continue;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [px, pz] of b.p) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    bldgBoxes.push([minX - 4.0, maxX + 4.0, minZ - 4.0, maxZ + 4.0]);
  }
  const B_CELL = 40;
  const bldgGrid = new Map();
  for (const box of bldgBoxes) {
    const x0 = Math.floor(box[0] / B_CELL);
    const x1 = Math.floor(box[1] / B_CELL);
    const z0 = Math.floor(box[2] / B_CELL);
    const z1 = Math.floor(box[3] / B_CELL);
    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const key = `${gx},${gz}`;
        let list = bldgGrid.get(key);
        if (!list) {
          list = [];
          bldgGrid.set(key, list);
        }
        list.push(box);
      }
    }
  }

  const isNearBuilding = (x, z) => {
    const boxes = bldgGrid.get(`${Math.floor(x / B_CELL)},${Math.floor(z / B_CELL)}`);
    if (!boxes) return false;
    for (const [x0, x1, z0, z1] of boxes) {
      if (x >= x0 && x <= x1 && z >= z0 && z <= z1) return true;
    }
    return false;
  };

  // Clear zones for landmark plazas & school sports pitches
  const clearPlazas = [];
  const muzeumLm = data.landmarks.find((l) => l.id === 'muzeum-ulmow');
  if (muzeumLm) clearPlazas.push([muzeumLm.x, muzeumLm.z, 26]);
  const churchLm = data.landmarks.find((l) => l.id === 'kosciol-sw-doroty');
  if (churchLm) clearPlazas.push([churchLm.x, churchLm.z, 23]);
  const skansenLm = data.landmarks.find((l) => l.id === 'skansen-markowa');
  if (skansenLm) clearPlazas.push([skansenLm.x, skansenLm.z, 28]);
  for (const pl of data.places || []) {
    if (pl.category === 'school') {
      clearPlazas.push([pl.x, pl.z, 42]);
    } else {
      clearPlazas.push([pl.x, pl.z, 16]);
    }
  }

  const trees = [...data.trees];
  const treeGrid = buildSpatialPoints(16);
  for (const [tx, tz] of trees) treeGrid.add(tx, tz);

  const rng = makeRng(20261218);
  const tryAddTree = (x, z, species, scale, minTreeSpacing = 4.2, minRoadDist = 7.5) => {
    if (trees.length >= 9800) return false;
    if (!pointInPolygon(x, z, boundary)) return false;
    if (roadGrid.hasNear(x, z, minRoadDist)) return false;
    if (swGrid.hasNear(x, z, 4.2)) return false;
    if (waterGrid.hasNear(x, z, 3.2)) return false;
    if (isNearBuilding(x, z)) return false;
    if (treeGrid.hasNear(x, z, minTreeSpacing)) return false;
    for (const [px, pz, pr] of clearPlazas) {
      if ((x - px) ** 2 + (z - pz) ** 2 < pr * pr) return false;
    }
    const rx = round1(x);
    const rz = round1(z);
    trees.push([rx, rz, species, round1(scale)]);
    treeGrid.add(rx, rz);
    return true;
  };

  // Real OSM natural=tree nodes
  for (const [ox, oz] of osmTrees) {
    tryAddTree(ox, oz, 1, 0.95 + rng() * 0.35, 3.5, 5.5);
  }

  // Park tree wall directly behind Muzeum Ulmów (matches reference photo backdrop!)
  if (muzeumLm) {
    for (let dx = -38; dx <= 38; dx += 4.5) {
      for (let dz = -18; dz >= -44; dz -= 5.2) {
        const jx = muzeumLm.x + dx + (rng() - 0.5) * 2.5;
        const jz = muzeumLm.z + dz + (rng() - 0.5) * 2.5;
        const sp = rng() < 0.72 ? 1 : rng() < 0.5 ? 2 : 0;
        tryAddTree(jx, jz, sp, 1.0 + rng() * 0.4, 3.8, 6.0);
      }
    }
  }

  // Spruces & broadleaf trees surrounding Kościół św. Doroty (matches reference photo!)
  if (churchLm) {
    for (let i = 0; i < 42; i++) {
      const ang = (i / 42) * Math.PI * 2;
      const rad = 24 + rng() * 18;
      const sp = i % 3 === 0 ? 1 : 0;
      tryAddTree(
        churchLm.x + Math.cos(ang) * rad,
        churchLm.z + Math.sin(ang) * rad,
        sp,
        0.95 + rng() * 0.4,
        4.2,
        6.5
      );
    }
  }

  // Dense forests & orchards from OSM landuses
  for (const lu of data.landuses) {
    if (lu.p.length < 3) continue;
    if (lu.k !== 'forest' && lu.k !== 'orchard' && lu.k !== 'meadow') continue;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [px, pz] of lu.p) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    const areaApprox = (maxX - minX) * (maxZ - minZ);
    const targetAttempts =
      lu.k === 'forest'
        ? Math.min(480, Math.max(40, Math.floor(areaApprox / 140)))
        : lu.k === 'orchard'
          ? Math.min(180, Math.max(30, Math.floor(areaApprox / 110)))
          : Math.min(140, Math.max(20, Math.floor(areaApprox / 260)));

    for (let a = 0; a < targetAttempts && trees.length < 9800; a++) {
      const tx = minX + rng() * (maxX - minX);
      const tz = minZ + rng() * (maxZ - minZ);
      if (!pointInPolygon(tx, tz, lu.p)) continue;
      const sp =
        lu.k === 'orchard'
          ? 3
          : rng() < 0.42
            ? 0
            : rng() < 0.82
              ? 1
              : 2;
      tryAddTree(tx, tz, sp, 0.82 + rng() * 0.48, lu.k === 'forest' ? 4.4 : 4.8, 7.5);
    }
  }

  // Riparian trees (wierzby, olchy, brzozy) along Markówka stream banks
  for (const w of data.waterways) {
    for (let i = 1; i < w.p.length && trees.length < 9800; i++) {
      const [ax, az] = w.p[i - 1];
      const [bx, bz] = w.p[i];
      const segLen = Math.hypot(bx - ax, bz - az);
      if (segLen < 2) continue;
      const nx = -(bz - az) / segLen;
      const nz = (bx - ax) / segLen;
      const steps = Math.floor(segLen / 11);
      for (let s = 0; s < steps; s++) {
        const t = (s + rng()) / Math.max(1, steps);
        const side = rng() < 0.5 ? 1 : -1;
        const off = 4.2 + rng() * 6.0;
        const sp = rng() < 0.65 ? 1 : 2;
        tryAddTree(
          ax + (bx - ax) * t + nx * off * side,
          az + (bz - az) * t + nz * off * side,
          sp,
          0.85 + rng() * 0.4,
          5.0,
          7.0
        );
      }
    }
  }

  // Garden & backyard trees near houses across Markowa
  for (let i = 0; i < data.buildings.length && trees.length < 9600; i++) {
    const b = data.buildings[i];
    if (b.p.length < 3) continue;
    const cx = b.p.reduce((a, p) => a + p[0], 0) / b.p.length;
    const cz = b.p.reduce((a, p) => a + p[1], 0) / b.p.length;
    const distCenter = Math.hypot(cx, cz);
    const tries = distCenter < 1400 ? 2 : 1;
    for (let k = 0; k < tries; k++) {
      const ang = rng() * Math.PI * 2;
      const rad = 8.5 + rng() * 14.0;
      const r = rng();
      const sp = r < 0.34 ? 3 : r < 0.65 ? 1 : r < 0.85 ? 2 : 0;
      tryAddTree(
        cx + Math.cos(ang) * rad,
        cz + Math.sin(ang) * rad,
        sp,
        0.78 + rng() * 0.44,
        5.5,
        8.0
      );
    }
  }

  data.crossings = crossings;
  data.fences = fences;
  data.sidewalks = existingSw;
  data.trees = trees;
  data.meta.stats.crossings = crossings.length;
  data.meta.stats.fences = fences.length;
  data.meta.stats.sidewalks = existingSw.length;
  data.meta.stats.trees = trees.length;

  await fs.writeFile(dataPath, JSON.stringify(data), 'utf-8');

  console.log('=== PODSUMOWANIE WZBOGACENIA MARKOWEJ ===');
  console.log(`Rzeczywiste przejścia OSM (highway=crossing): ${crossings.length}`);
  console.log(`Rzeczywiste ogrodzenia OSM (fence/wall/hedge): ${fences.length}`);
  console.log(`Ciągi piesze razem (BDOT10k + OSM footway): ${existingSw.length} (+${addedFootways} z OSM)`);
  console.log(`Drzewa wewnątrz Markowej razem: ${trees.length}`);
}

main().catch((err) => {
  console.error('Błąd wzbogacania detali Markowej:', err);
  process.exit(1);
});
