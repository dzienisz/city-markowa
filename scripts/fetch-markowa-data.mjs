import fs from 'node:fs/promises';
import path from 'node:path';

const LAT0 = 50.0230;
const LON0 = 22.3135;
const COS_LAT0 = Math.cos((LAT0 * Math.PI) / 180);
const METERS_PER_DEG_LAT = 111320;
const METERS_PER_DEG_LON = 111320 * COS_LAT0;

function round1(v) {
  return Math.round(v * 10) / 10;
}

function toXZ(lat, lon) {
  return [
    round1((lon - LON0) * METERS_PER_DEG_LON),
    round1(-(lat - LAT0) * METERS_PER_DEG_LAT),
  ];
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

function polygonCentroid(pts) {
  let sx = 0, sz = 0;
  for (const p of pts) {
    sx += p[0];
    sz += p[1];
  }
  return [sx / pts.length, sz / pts.length];
}

function polygonArea(pts) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  }
  return Math.abs(a) * 0.5;
}

function clipSegmentToBoundary(ax, az, bx, bz, boundary) {
  // Binary search intersection along [a, b] where one is inside and one outside
  const aIn = pointInPolygon(ax, az, boundary);
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 16; i++) {
    const tm = (t0 + t1) * 0.5;
    const mx = ax + (bx - ax) * tm;
    const mz = az + (bz - az) * tm;
    const mIn = pointInPolygon(mx, mz, boundary);
    if (mIn === aIn) {
      t0 = tm;
    } else {
      t1 = tm;
    }
  }
  const t = aIn ? t0 : t1;
  return [round1(ax + (bx - ax) * t), round1(az + (bz - az) * t)];
}

function clipPolylineToBoundary(pts, boundary) {
  if (pts.length < 2) return [];
  const runs = [];
  let cur = [];
  let prevIn = pointInPolygon(pts[0][0], pts[0][1], boundary);
  if (prevIn) cur.push(pts[0]);

  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const curIn = pointInPolygon(bx, bz, boundary);

    if (prevIn && curIn) {
      cur.push([bx, bz]);
    } else if (prevIn && !curIn) {
      const edgePt = clipSegmentToBoundary(ax, az, bx, bz, boundary);
      cur.push(edgePt);
      if (cur.length >= 2) runs.push(cur);
      cur = [];
    } else if (!prevIn && curIn) {
      const edgePt = clipSegmentToBoundary(ax, az, bx, bz, boundary);
      cur = [edgePt, [bx, bz]];
    }
    prevIn = curIn;
  }
  if (cur.length >= 2) runs.push(cur);
  return runs;
}

function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function distSqPointToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) {
    const ex = px - ax, ez = pz - az;
    return ex * ex + ez * ez;
  }
  let t = ((px - ax) * dx + (pz - az) * dz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + t * dx;
  const cz = az + t * dz;
  const ex = px - cx, ez = pz - cz;
  return ex * ex + ez * ez;
}

async function fetchJsonWithRetry(url, options = {}, retries = 3, delayMs = 800) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const resp = await fetch(url, options);
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status} ${resp.statusText}`);
      }
      return await resp.json();
    } catch (err) {
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, delayMs * attempt));
    }
  }
}

async function fetchBoundary() {
  console.log('1. Pobieranie dokładnej granicy wsi Markowa (relacja OSM 5473237)...');
  const url =
    'https://nominatim.openstreetmap.org/lookup?osm_ids=R5473237&format=json&polygon_geojson=1';
  const data = await fetchJsonWithRetry(url, {
    headers: { 'User-Agent': 'city-markowa-3d/1.0' },
  });
  if (!Array.isArray(data) || !data[0]?.geojson) {
    throw new Error('Brak geometrii granicy Markowej z Nominatim');
  }
  const geo = data[0].geojson;
  let ring;
  if (geo.type === 'Polygon') {
    ring = geo.coordinates[0];
  } else if (geo.type === 'MultiPolygon') {
    ring = geo.coordinates[0][0];
  } else {
    throw new Error(`Nieobsługiwany typ GeoJSON: ${geo.type}`);
  }

  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  const boundary = [];
  for (const [lon, lat] of ring) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    boundary.push(toXZ(lat, lon));
  }
  // Remove closing duplicate if identical
  if (
    boundary.length > 2 &&
    boundary[0][0] === boundary[boundary.length - 1][0] &&
    boundary[0][1] === boundary[boundary.length - 1][1]
  ) {
    boundary.pop();
  }

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of boundary) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  console.log(
    `   Granica Markowej: ${boundary.length} wierzchołków, zakres X:[${minX}, ${maxX}]m, Z:[${minZ}, ${maxZ}]m`
  );
  return { boundary, minLat, maxLat, minLon, maxLon, minX, maxX, minZ, maxZ };
}

async function fetchOverpass(bounds) {
  console.log('2. Pobieranie obiektów OpenStreetMap (budynki, drogi, cieki, zieleń, POI)...');
  const bbox = `${bounds.minLat.toFixed(5)},${bounds.minLon.toFixed(5)},${bounds.maxLat.toFixed(5)},${bounds.maxLon.toFixed(5)}`;
  const query = `
[out:json][timeout:45];
(
  way["building"](${bbox});
  way["highway"](${bbox});
  way["waterway"](${bbox});
  way["natural"~"wood|water|tree_row"](${bbox});
  way["landuse"~"forest|orchard|meadow|farmland|cemetery|residential|grass|commercial"](${bbox});
  node["natural"="tree"](${bbox});
  node["historic"](${bbox});
  node["tourism"](${bbox});
  node["amenity"](${bbox});
  way["historic"](${bbox});
  way["tourism"](${bbox});
  way["amenity"](${bbox});
);
out body;
>;
out skel qt;
`;
  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://lz4.overpass-api.de/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ];

  const body = new URLSearchParams({ data: query }).toString();
  for (const url of endpoints) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        console.log(`   Próba Overpass (${attempt}/2): ${url}`);
        const resp = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
            'User-Agent': 'city-markowa-3d/1.0',
          },
          body,
        });
        if (!resp.ok) {
          console.warn(`   Błąd HTTP ${resp.status} z ${url}`);
          await new Promise((r) => setTimeout(r, 1200));
          continue;
        }
        const json = await resp.json();
        if (json?.elements?.length > 100) {
          console.log(`   Pobrano ${json.elements.length} elementów OSM z ${url}`);
          return json.elements;
        }
      } catch (err) {
        console.warn(`   Niepowodzenie ${url}: ${err.message}`);
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
  }
  throw new Error('Wszystkie serwery Overpass API zawiodły.');
}

async function fetchElevationGrid(bounds) {
  console.log('3. Pobieranie rzeczywistej rzeźby terenu (siatka 40x40 z EU-DEM 25m / OpenTopoData)...');
  const cols = 40;
  const rows = 40;
  const padLat = (bounds.maxLat - bounds.minLat) * 0.02;
  const padLon = (bounds.maxLon - bounds.minLon) * 0.02;
  const minLat = bounds.minLat - padLat;
  const maxLat = bounds.maxLat + padLat;
  const minLon = bounds.minLon - padLon;
  const maxLon = bounds.maxLon + padLon;

  const gridMinXZ = toXZ(maxLat, minLon); // north-west
  const gridMaxXZ = toXZ(minLat, maxLon); // south-east

  const lats = [];
  const lons = [];
  // Row 0 = north (minZ / maxLat), Row rows-1 = south (maxZ / minLat)
  for (let r = 0; r < rows; r++) {
    const lat = maxLat - (r / (rows - 1)) * (maxLat - minLat);
    for (let c = 0; c < cols; c++) {
      const lon = minLon + (c / (cols - 1)) * (maxLon - minLon);
      lats.push(lat.toFixed(5));
      lons.push(lon.toFixed(5));
    }
  }

  const rawElevs = [];
  const chunkSize = 100;
  for (let i = 0; i < lats.length; i += chunkSize) {
    const latSliceArr = lats.slice(i, i + chunkSize);
    const lonSliceArr = lons.slice(i, i + chunkSize);
    const locs = latSliceArr.map((la, idx) => `${la},${lonSliceArr[idx]}`).join('|');
    const url = `https://api.opentopodata.org/v1/eudem25m?locations=${locs}`;

    let chunkElevs = null;
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const resp = await fetch(url, {
          headers: { 'User-Agent': 'city-markowa-3d/1.0' },
        });
        if (resp.status === 429 || resp.status >= 500) {
          const waitMs = 1500 * attempt;
          console.warn(`   OpenTopoData HTTP ${resp.status}, czekam ${waitMs}ms...`);
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        if (Array.isArray(data.results) && data.results.length === latSliceArr.length) {
          chunkElevs = data.results.map((r) => r.elevation);
          break;
        }
      } catch (err) {
        if (attempt === 4) console.warn(`   OpenTopoData próba ${attempt} nieudana: ${err.message}`);
        await new Promise((r) => setTimeout(r, 1200 * attempt));
      }
    }

    if (!chunkElevs) {
      // Fallback to Open-Meteo Elevation API
      const omUrl = `https://api.open-meteo.com/v1/elevation?latitude=${latSliceArr.join(',')}&longitude=${lonSliceArr.join(',')}`;
      const omData = await fetchJsonWithRetry(
        omUrl,
        { headers: { 'User-Agent': 'city-markowa-3d/1.0' } },
        3,
        2000
      );
      chunkElevs = omData.elevation;
    }

    for (const v of chunkElevs) {
      if (typeof v !== 'number' || Number.isNaN(v)) {
        throw new Error(`Nieprawidłowa wartość wysokości: ${v}`);
      }
      rawElevs.push(v);
    }
    if (i + chunkSize < lats.length) {
      await new Promise((r) => setTimeout(r, 1080));
    }
  }

  let minElev = Infinity;
  let maxElev = -Infinity;
  for (const e of rawElevs) {
    if (e < minElev) minElev = e;
    if (e > maxElev) maxElev = e;
  }

  const values = rawElevs.map((e) => round1(e - minElev));
  console.log(
    `   Pobrano ${values.length} punktów wysokości: ${minElev.toFixed(1)} – ${maxElev.toFixed(1)} m n.p.m.`
  );

  return {
    cols,
    rows,
    minX: gridMinXZ[0],
    maxX: gridMaxXZ[0],
    minZ: gridMinXZ[1],
    maxZ: gridMaxXZ[1],
    minElev: round1(minElev),
    maxElev: round1(maxElev),
    values,
  };
}

function classifyRoad(highwayTag) {
  if (highwayTag === 'primary' || highwayTag === 'secondary' || highwayTag === 'tertiary') {
    return { kind: 'main', width: 7.0 };
  }
  if (
    highwayTag === 'unclassified' ||
    highwayTag === 'residential' ||
    highwayTag === 'living_street'
  ) {
    return { kind: 'local', width: 4.8 };
  }
  if (highwayTag === 'service') {
    return { kind: 'service', width: 3.2 };
  }
  return { kind: 'path', width: 2.2 };
}

function classifyBuildingHeight(tags, area) {
  if (tags.height) {
    const parsed = parseFloat(tags.height);
    if (!Number.isNaN(parsed) && parsed > 1.5 && parsed < 60) return round1(parsed);
  }
  if (tags['building:levels']) {
    const lv = parseFloat(tags['building:levels']);
    if (!Number.isNaN(lv) && lv > 0 && lv < 15) return round1(lv * 3.1 + 1.5);
  }
  const b = tags.building;
  if (b === 'church') return 14.0;
  if (b === 'school' || b === 'apartments') return 9.2;
  if (b === 'commercial' || b === 'retail' || b === 'warehouse') return 5.8;
  if (b === 'outbuilding' || b === 'stable' || b === 'farm_auxiliary' || b === 'greenhouse' || b === 'roof') {
    return 3.6;
  }
  if (b === 'house' || b === 'detached' || b === 'presbytery') return 5.4;
  if (area < 55) return 3.6;
  if (area > 350) return 6.6;
  return 5.1;
}

async function main() {
  const bounds = await fetchBoundary();
  const elements = await fetchOverpass(bounds);
  const elevation = await fetchElevationGrid(bounds);

  const nodeMap = new Map();
  const ways = [];
  const treeNodes = [];
  const namedPois = new Map();

  for (const el of elements) {
    if (el.type === 'node') {
      nodeMap.set(el.id, { lat: el.lat, lon: el.lon, tags: el.tags || {} });
      if (el.tags?.natural === 'tree') {
        const [x, z] = toXZ(el.lat, el.lon);
        if (pointInPolygon(x, z, bounds.boundary)) {
          treeNodes.push([x, z]);
        }
      }
      if (el.tags?.name && (el.tags.historic || el.tags.tourism || el.tags.amenity)) {
        namedPois.set(el.tags.name, toXZ(el.lat, el.lon));
      }
    } else if (el.type === 'way') {
      ways.push(el);
    }
  }

  // Hero building centers (in XZ) to suppress overlapping generic footprints
  const churchXZ = toXZ(50.0219446, 22.3136043);
  const museumXZ = toXZ(50.0230167, 22.3171415);
  const skansenMainXZ = toXZ(50.0254302, 22.3178142); // Chałupa Kmieca
  const skansenCenterXZ = toXZ(50.0252372, 22.3179797);

  const buildings = [];
  const roads = [];
  const waterways = [];
  const landuses = [];

  for (const w of ways) {
    const tags = w.tags || {};
    const pts = [];
    for (const nid of w.nodes || []) {
      const n = nodeMap.get(nid);
      if (n) pts.push(toXZ(n.lat, n.lon));
    }
    if (pts.length < 2) continue;

    if (tags.name && (tags.historic || tags.tourism || tags.amenity)) {
      const c = polygonCentroid(pts);
      namedPois.set(tags.name, [round1(c[0]), round1(c[1])]);
    }

    if (tags.building) {
      const ring = [...pts];
      if (
        ring.length > 2 &&
        ring[0][0] === ring[ring.length - 1][0] &&
        ring[0][1] === ring[ring.length - 1][1]
      ) {
        ring.pop();
      }
      if (ring.length < 3) continue;
      const [cx, cz] = polygonCentroid(ring);
      if (!pointInPolygon(cx, cz, bounds.boundary)) continue;

      // Check if this footprint belongs to a custom Hero Landmark
      const distChurch = Math.hypot(cx - churchXZ[0], cz - churchXZ[1]);
      const distMuseum = Math.hypot(cx - museumXZ[0], cz - museumXZ[1]);
      const distSkansen = Math.hypot(cx - skansenCenterXZ[0], cz - skansenCenterXZ[1]);
      const distChalupa = Math.hypot(cx - skansenMainXZ[0], cz - skansenMainXZ[1]);

      if (
        tags.building === 'church' ||
        distChurch < 22 ||
        distMuseum < 24 ||
        distChalupa < 22 ||
        (distSkansen < 45 && (tags.historic || tags.building === 'yes' || tags.building === 'outbuilding'))
      ) {
        continue; // Rendered as custom detailed 3D landmark
      }

      const area = polygonArea(ring);
      buildings.push({
        p: ring,
        h: classifyBuildingHeight(tags, area),
        t: tags.building,
      });
    } else if (tags.highway) {
      const runs = clipPolylineToBoundary(pts, bounds.boundary);
      const cls = classifyRoad(tags.highway);
      for (const r of runs) {
        roads.push({
          p: r,
          k: cls.kind,
          w: cls.width,
          n: tags.name || undefined,
        });
      }
    } else if (tags.waterway) {
      const runs = clipPolylineToBoundary(pts, bounds.boundary);
      const wType = tags.waterway;
      const width = wType === 'river' || wType === 'stream' ? 3.2 : 1.6;
      for (const r of runs) {
        waterways.push({
          p: r,
          w: width,
          n: tags.name || undefined,
        });
      }
    } else if (tags.landuse || tags.natural === 'wood' || tags.natural === 'water') {
      const ring = [...pts];
      if (
        ring.length > 2 &&
        ring[0][0] === ring[ring.length - 1][0] &&
        ring[0][1] === ring[ring.length - 1][1]
      ) {
        ring.pop();
      }
      if (ring.length < 3) continue;
      const [cx, cz] = polygonCentroid(ring);
      if (!pointInPolygon(cx, cz, bounds.boundary)) continue;

      let kind = tags.landuse;
      if (!kind && tags.natural === 'wood') kind = 'forest';
      if (!kind && tags.natural === 'water') kind = 'water';
      if (kind === 'wood') kind = 'forest';
      landuses.push({
        p: ring,
        k: kind,
      });
    }
  }

  // Build spatial grid for roads and building AABBs for fast tree collision avoidance
  const CELL = 40;
  const roadGrid = new Map();
  for (const r of roads) {
    const hw = r.w * 0.75 + 2.2;
    for (let i = 1; i < r.p.length; i++) {
      const [ax, az] = r.p[i - 1];
      const [bx, bz] = r.p[i];
      const minX = Math.floor((Math.min(ax, bx) - hw) / CELL);
      const maxX = Math.floor((Math.max(ax, bx) + hw) / CELL);
      const minZ = Math.floor((Math.min(az, bz) - hw) / CELL);
      const maxZ = Math.floor((Math.max(az, bz) + hw) / CELL);
      const seg = [ax, az, bx, bz, hw * hw];
      for (let gx = minX; gx <= maxX; gx++) {
        for (let gz = minZ; gz <= maxZ; gz++) {
          const key = `${gx},${gz}`;
          let arr = roadGrid.get(key);
          if (!arr) {
            arr = [];
            roadGrid.set(key, arr);
          }
          arr.push(seg);
        }
      }
    }
  }

  const bldgGrid = new Map();
  for (const b of buildings) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [vx, vz] of b.p) {
      if (vx < minX) minX = vx;
      if (vx > maxX) maxX = vx;
      if (vz < minZ) minZ = vz;
      if (vz > maxZ) maxZ = vz;
    }
    const pad = 2.4;
    const box = [minX - pad, maxX + pad, minZ - pad, maxZ + pad];
    const cx0 = Math.floor(box[0] / CELL);
    const cx1 = Math.floor(box[1] / CELL);
    const cz0 = Math.floor(box[2] / CELL);
    const cz1 = Math.floor(box[3] / CELL);
    for (let gx = cx0; gx <= cx1; gx++) {
      for (let gz = cz0; gz <= cz1; gz++) {
        const key = `${gx},${gz}`;
        let arr = bldgGrid.get(key);
        if (!arr) {
          arr = [];
          bldgGrid.set(key, arr);
        }
        arr.push(box);
      }
    }
  }

  function isClearForTree(x, z) {
    if (!pointInPolygon(x, z, bounds.boundary)) return false;
    const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    const rSegs = roadGrid.get(key);
    if (rSegs) {
      for (const [ax, az, bx, bz, rSq] of rSegs) {
        if (distSqPointToSegment(x, z, ax, az, bx, bz) < rSq) return false;
      }
    }
    const bBoxes = bldgGrid.get(key);
    if (bBoxes) {
      for (const [x0, x1, z0, z1] of bBoxes) {
        if (x >= x0 && x <= x1 && z >= z0 && z <= z1) return false;
      }
    }
    return true;
  }

  console.log('4. Generowanie deterministycznej roślinności i zadrzewień wyłącznie w granicach Markowej...');
  const rand = mulberry32(13842026);
  const trees = []; // [x, z, species(0=conifer,1=broadleaf,2=birch,3=orchard), scale]

  for (const [tx, tz] of treeNodes) {
    if (isClearForTree(tx, tz)) {
      trees.push([tx, tz, rand() < 0.3 ? 2 : 1, round1(0.85 + rand() * 0.4)]);
    }
  }

  // Scatter trees inside OSM forests, woods & orchards
  for (const lu of landuses) {
    if (lu.k !== 'forest' && lu.k !== 'orchard') continue;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [vx, vz] of lu.p) {
      if (vx < minX) minX = vx;
      if (vx > maxX) maxX = vx;
      if (vz < minZ) minZ = vz;
      if (vz > maxZ) maxZ = vz;
    }
    const area = polygonArea(lu.p);
    const density = lu.k === 'orchard' ? 0.0045 : 0.0042;
    const count = Math.min(900, Math.max(8, Math.floor(area * density)));
    let placed = 0;
    let tries = 0;
    while (placed < count && tries < count * 5 && trees.length < 7500) {
      tries++;
      const x = round1(minX + rand() * (maxX - minX));
      const z = round1(minZ + rand() * (maxZ - minZ));
      if (!pointInPolygon(x, z, lu.p)) continue;
      if (!isClearForTree(x, z)) continue;
      let species = 1;
      if (lu.k === 'orchard') {
        species = 3;
      } else {
        const r = rand();
        species = r < 0.56 ? 0 : r < 0.86 ? 1 : 2; // Podkarpackie fir/pine + beech/oak + birch
      }
      trees.push([x, z, species, round1(0.8 + rand() * 0.55)]);
      placed++;
    }
  }

  // Riparian trees along waterways (Markówka & tributaries)
  for (const ww of waterways) {
    for (let i = 1; i < ww.p.length && trees.length < 8500; i++) {
      const [ax, az] = ww.p[i - 1];
      const [bx, bz] = ww.p[i];
      const segLen = Math.hypot(bx - ax, bz - az);
      if (segLen < 8) continue;
      const steps = Math.floor(segLen / 18);
      const nx = -(bz - az) / segLen;
      const nz = (bx - ax) / segLen;
      for (let s = 0; s < steps; s++) {
        if (rand() > 0.55) continue;
        const t = (s + rand()) / steps;
        const side = rand() < 0.5 ? -1 : 1;
        const off = 3.2 + rand() * 5.0;
        const x = round1(ax + (bx - ax) * t + nx * side * off);
        const z = round1(az + (bz - az) * t + nz * side * off);
        if (isClearForTree(x, z)) {
          const species = rand() < 0.45 ? 2 : 1;
          trees.push([x, z, species, round1(0.78 + rand() * 0.45)]);
        }
      }
    }
  }

  // Yard / village trees near houses (giving authentic rural Podkarpacie look)
  for (let i = 0; i < buildings.length && trees.length < 9400; i += 2) {
    const b = buildings[i];
    if (b.t !== 'house' && b.t !== 'yes') continue;
    const [cx, cz] = polygonCentroid(b.p);
    const angle = rand() * Math.PI * 2;
    const dist = 10 + rand() * 14;
    const x = round1(cx + Math.cos(angle) * dist);
    const z = round1(cz + Math.sin(angle) * dist);
    if (isClearForTree(x, z)) {
      const r = rand();
      const species = r < 0.35 ? 3 : r < 0.72 ? 1 : r < 0.88 ? 2 : 0;
      trees.push([x, z, species, round1(0.75 + rand() * 0.45)]);
    }
  }

  // Find cemetery centroid from OSM landuses
  let cemeteryXZ = toXZ(50.0203, 22.3150);
  for (const lu of landuses) {
    if (lu.k === 'cemetery') {
      const c = polygonCentroid(lu.p);
      cemeteryXZ = [round1(c[0]), round1(c[1])];
      break;
    }
  }

  // Pick scenic Markówka stream point near central Markowa
  let markowkaXZ = toXZ(50.0242, 22.3145);
  let bestDist = Infinity;
  for (const ww of waterways) {
    for (const [wx, wz] of ww.p) {
      const d = Math.hypot(wx, wz);
      if (d < bestDist) {
        bestDist = d;
        markowkaXZ = [wx, wz];
      }
    }
  }

  const getPoiOr = (name, fallbackLat, fallbackLon) =>
    namedPois.get(name) || toXZ(fallbackLat, fallbackLon);

  const landmarks = [
    {
      id: 'kosciol-sw-doroty',
      name: 'Kościół pw. św. Doroty',
      era: '1904–1910 (parafia ok. 1401)',
      category: 'sakralny',
      x: getPoiOr('Kościół pw. Świętej Doroty', 50.0219446, 22.3136043)[0],
      z: getPoiOr('Kościół pw. Świętej Doroty', 50.0219446, 22.3136043)[1],
      spawnOffset: [-26, -8],
      shortDesc: 'Neogotycka świątynia parafialna i miejsce spoczynku relikwii Bł. Rodziny Ulmów.',
      fullHistory:
        'Parafia w Markowej została erygowana na przełomie XIV i XV wieku (ok. 1401 r.). Obecny monumentalny kościół neogotycki wzniesiono w latach 1904–1910 według projektu przemyskiego architekta Stanisława Majerskiego. Charakteryzuje się ceglaną fasadą z trójkondygnacyjną wieżą, sygnaturką oraz cennym wyposażeniem z XVII–XVIII w. Od beatyfikacji 10 września 2023 r. w bocznym ołtarzu spoczywają w sarkofagu relikwie Błogosławionej Rodziny Ulmów.',
    },
    {
      id: 'muzeum-ulmow',
      name: 'Muzeum Polaków Ratujących Żydów im. Rodziny Ulmów',
      era: '2016 (wydarzenia 1944)',
      category: 'historia',
      x: getPoiOr('Muzeum Polaków Ratujących Żydów na Podkarpaciu im. Ulmów', 50.0230167, 22.3171415)[0],
      z: getPoiOr('Muzeum Polaków Ratujących Żydów na Podkarpaciu im. Ulmów', 50.0230167, 22.3171415)[1],
      spawnOffset: [-24, 16],
      shortDesc: 'Pierwsze w Polsce muzeum poświęcone Polakom ratującym Żydów w czasie II wojny światowej.',
      fullHistory:
        'Otwarte w 2016 r. muzeum o charakterystycznej, symbolicznej bryle przypominającej wiejski dom upamiętnia heroiczną postawę Józefa i Wiktorii Ulmów oraz ich siedmiorga dzieci. Podczas okupacji niemieckiej ukrywali oni w swoim domu ośmioro Żydów z rodzin Szallów i Goldmanów. 24 marca 1944 r. niemieccy żandarmi zamordowali zarówno ukrywanych, jak i całą rodzinę Ulmów. W 1995 r. Ulmowie zostali uhonorowani tytułem Sprawiedliwych wśród Narodów Świata, a w 2023 r. beatyfikowani jako pierwsza cała rodzina w historii Kościoła.',
    },
    {
      id: 'sad-pamieci',
      name: 'Sad Pamięci i Pomnik Rodziny Ulmów',
      era: '2004 / 2016',
      category: 'pamięć',
      x: toXZ(50.02355, 22.31705)[0],
      z: toXZ(50.02355, 22.31705)[1],
      spawnOffset: [-14, 14],
      shortDesc: 'Sad owocowy i obelisk pamięci z inskrypcją „Ratując życie innych, złożyli w ofierze własne…”.',
      fullHistory:
        'Tuż przy muzeum rozciąga się Sad Pamięci, nawiązujący do pasji ogrodniczej i sadowniczej Józefa Ulmy, który uczył mieszkańców wsi szczepienia drzew owocowych i prowadził nowoczesne gospodarstwo. W pobliżu znajduje się odsłonięty w 2004 roku (w 60. rocznicę zbrodni) Pomnik Rodziny Ulmów z dziewięcioma symbolicznymi urnami oraz wyrytymi nazwiskami Polaków ratujących Żydów na Podkarpaciu.',
    },
    {
      id: 'skansen-markowa',
      name: 'Skansen — Zagroda Muzeum Wsi Markowa',
      era: 'zał. 1985 / zabudowa XIX–XX w.',
      category: 'skansen',
      x: getPoiOr('Skansen w Markowej', 50.0252372, 22.3179797)[0],
      z: getPoiOr('Skansen w Markowej', 50.0252372, 22.3179797)[1],
      spawnOffset: [-24, 18],
      shortDesc: 'Muzeum na wolnym powietrzu z Chałupą Kmiecą z 1874 r., wiatrakiem koźlakiem z 1946 r. i kuźnią.',
      fullHistory:
        'Zagroda-Muzeum Wsi Markowa powstała w 1985 r. z inicjatywy Towarzystwa Przyjaciół Markowej i leży na Szlaku Architektury Drewnianej Podkarpacia. Najcenniejszym zabytkiem jest kryta strzechą Chałupa Kmieca z 1874 r. o unikalnej konstrukcji przysłupowej z zachowanym tradycyjnym wnętrzem. Obok stoją zabytkowy wiatrak koźlak z 1946 r., drewniana kuźnia zrębowa, spichlerz („sołek”), stodoły oraz dawna chata biedniacka.',
    },
    {
      id: 'urzad-gminy',
      name: 'Urząd Gminy i Centrum Markowej',
      era: 'XIV w. – współczesność',
      category: 'historia',
      x: getPoiOr('Urząd Gminy w Markowej', 50.022295, 22.3112827)[0],
      z: getPoiOr('Urząd Gminy w Markowej', 50.022295, 22.3112827)[1],
      spawnOffset: [0, 20],
      shortDesc: 'Centrum administracyjne jednej z największych wsi w Polsce o średniowiecznych korzeniach.',
      fullHistory:
        'Markowa została założona w połowie XIV wieku (wzmiankowana w 1384 r.) za panowania Kazimierza Wielkiego jako rozległa osada łańcuchowa w dolinie potoku Markówka. Pierwotnie zasiedlona m.in. przez osadników niemieckich, do XVII w. uległa całkowitej polonizacji. W XIX i XX w. Markowa słynęła na całą Galicję z prężnego ruchu spółdzielczego, kas oszczędnościowych, kółek rolniczych oraz amatorskich teatrów ludowych.',
    },
    {
      id: 'zespol-szkol',
      name: 'Zespół Szkół im. Rodziny Ulmów',
      era: 'tradycja oświatowa',
      category: 'edukacja',
      x: getPoiOr('Zespół Szkół im. Sług Bożych Rodziny Ulmów', 50.0221644, 22.3080594)[0],
      z: getPoiOr('Zespół Szkół im. Sług Bożych Rodziny Ulmów', 50.0221644, 22.3080594)[1],
      spawnOffset: [0, 26],
      shortDesc: 'Ośrodek edukacji w Markowej pielęgnujący tradycję i pamięć o patronach wsi.',
      fullHistory:
        'Szkolnictwo w Markowej ma głębokie korzenie sięgające XIX stulecia i było ściśle związane z lokalną inteligencją chłopską oraz ruchem oświatowym sąsiedniego Uniwersytetu Ludowego w Gaci. Współczesny Zespół Szkół im. Rodziny Ulmów wychowuje kolejne pokolenia mieszkańców w duchu solidarności, odwagi obywatelskiej i szacunku do podkarpackiego dziedzictwa.',
    },
    {
      id: 'cmentarz-parafialny',
      name: 'Cmentarz Parafialny (Dawny Grób Ulmów)',
      era: '1945–2023',
      category: 'pamięć',
      x: cemeteryXZ[0],
      z: cemeteryXZ[1],
      spawnOffset: [-18, -12],
      shortDesc: 'Miejsce dawnego spoczynku Rodziny Ulmów z wiernie zrekonstruowanym nagrobkiem z 1963 r.',
      fullHistory:
        'Na markowskim cmentarzu parafialnym od stycznia 1945 r. do ekshumacji w 2023 r. spoczywała zamordowana Rodzina Ulmów. Ich pierwotna mogiła przez dziesięciolecia była celem pielgrzymek z całego świata. Po przeniesieniu relikwii do kościoła św. Doroty zrekonstruowano tu historyczny nagrobek-pomnik z 1963 roku jako trwały znak pamięci.',
    },
    {
      id: 'rzeka-markowka',
      name: 'Dolina Rzeki Markówki',
      era: 'geografia i przyroda',
      category: 'przyroda',
      x: markowkaXZ[0],
      z: markowkaXZ[1],
      spawnOffset: [10, 10],
      shortDesc: 'Źródliskowa dolina potoku na Przedgórzu Rzeszowskim — oś historycznego układu wsi.',
      fullHistory:
        'Potok Markówka (dorzecze Mleczki i Wisłoka) płynie przez środek kotliny na granicy Kotliny Sandomierskiej i Pogórza Dynowskiego. Żyzne gleby lessowe i dolina cieku wodnego umożliwiły powstanie w XIV w. typowej wsi łańcuchowej rozciągniętej na kilka kilometrów, otoczonej polami uprawnymi oraz lasami bukowo-jodłowymi w południowej części miejscowości.',
    },
    {
      id: 'osp-markowa',
      name: 'Ochotnicza Straż Pożarna w Markowej',
      era: 'tradycja społeczna',
      category: 'społeczność',
      x: getPoiOr('Ochotnicza Straż Pożarna w Markowej', 50.025443, 22.3313465)[0],
      z: getPoiOr('Ochotnicza Straż Pożarna w Markowej', 50.025443, 22.3313465)[1],
      spawnOffset: [-16, 14],
      shortDesc: 'Ośrodek strażacki i społeczny we wschodniej części długiej zabudowy Markowej.',
      fullHistory:
        'Rozległość Markowej (ponad 6 km ze wschodu na zachód) sprawiła, że życie społeczne organizowało się wokół przysiółków i jednostek Ochotniczej Straży Pożarnej. Strażacy ochotnicy od pokoleń pełnią tu rolę nie tylko ratowniczą, ale też kulturotwórczą i integrującą lokalną wspólnotę.',
    },
  ];

  // Ensure every landmark sits strictly inside Markowa boundary
  for (const lm of landmarks) {
    if (!pointInPolygon(lm.x, lm.z, bounds.boundary)) {
      console.warn(`Uwaga: punkt ${lm.id} był poza granicą, przesuwam do centrum.`);
      lm.x = 0;
      lm.z = 0;
    }
  }

  const output = {
    meta: {
      name: 'Markowa',
      region: 'powiat łańcucki, województwo podkarpackie',
      lat0: LAT0,
      lon0: LON0,
      minX: bounds.minX,
      maxX: bounds.maxX,
      minZ: bounds.minZ,
      maxZ: bounds.maxZ,
      minElev: elevation.minElev,
      maxElev: elevation.maxElev,
      stats: {
        buildings: buildings.length,
        roads: roads.length,
        waterways: waterways.length,
        landuses: landuses.length,
        trees: trees.length,
        boundaryPoints: bounds.boundary.length,
      },
    },
    boundary: bounds.boundary,
    elevation,
    landuses,
    waterways,
    roads,
    buildings,
    trees,
    landmarks,
  };

  const outPath = path.resolve('public/data/markowa.json');
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, JSON.stringify(output), 'utf-8');
  const sizeMb = ((await fs.stat(outPath)).size / (1024 * 1024)).toFixed(2);
  console.log(`\nGOTOWE! Zapisano ${outPath} (${sizeMb} MB)`);
  console.log('Statystyki:', output.meta.stats);
}

main().catch((err) => {
  console.error('Błąd pobierania danych Markowej:', err);
  process.exit(1);
});
