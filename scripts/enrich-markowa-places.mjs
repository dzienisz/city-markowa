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

function polygonCentroid(pts) {
  let sx = 0, sz = 0;
  for (const p of pts) {
    sx += p[0];
    sz += p[1];
  }
  return [sx / pts.length, sz / pts.length];
}

async function fetchOsmAddresses(toXZ, boundary) {
  const query = `
[out:json][timeout:25];
node["addr:housenumber"](49.9949,22.2589,50.0525,22.3542);
out body;
`;
  const endpoints = [
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass-api.de/api/interpreter',
  ];
  const body = new URLSearchParams({ data: query }).toString();
  for (const url of endpoints) {
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'User-Agent': 'city-markowa-3d/1.0',
        },
        body,
      });
      if (!resp.ok) continue;
      const json = await resp.json();
      const out = [];
      for (const el of json?.elements || []) {
        const num = el.tags?.['addr:housenumber'];
        if (!num) continue;
        const [x, z] = toXZ(el.lat, el.lon);
        if (pointInPolygon(x, z, boundary)) {
          out.push({ x, z, num, label: el.tags?.name || undefined });
        }
      }
      if (out.length > 0) {
        console.log(`   Pobrano ${out.length} adresów OSM z ${url}`);
        return out;
      }
    } catch {
      // graceful fallback
    }
  }
  return [];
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

  const rawHamlets = [
    { name: 'Folwarczne (Centrum)', lat: 50.02283, lon: 22.3114 },
    { name: 'Cierpisz', lat: 50.02178, lon: 22.29966 },
    { name: 'Górna Karczma', lat: 50.02561, lon: 22.30249 },
    { name: 'Średnia Karczma', lat: 50.02439, lon: 22.3247 },
    { name: 'Kazimierz', lat: 50.02157, lon: 22.32514 },
    { name: 'Krzyżówka', lat: 50.02611, lon: 22.33253 },
    { name: 'Nizina', lat: 50.0239, lon: 22.28804 },
    { name: 'Zagumnie', lat: 50.01983, lon: 22.28687 },
    { name: 'Fleszarówka', lat: 50.02231, lon: 22.27522 },
    { name: 'Górki', lat: 50.02803, lon: 22.34035 },
    { name: 'Przemyśl', lat: 50.02323, lon: 22.34276 },
    { name: 'Granica', lat: 50.01779, lon: 22.2611 },
  ];

  const hamlets = rawHamlets
    .map((h) => {
      const [x, z] = toXZ(h.lat, h.lon);
      return { name: h.name, x, z };
    })
    .filter((h) => pointInPolygon(h.x, h.z, data.boundary));

  const rawPlaces = [
    // 3 Szkoły w Markowej
    {
      id: 'szkola-glowna',
      name: 'Szkoła Podstawowa im. Bł. Rodziny Ulmów (Główna)',
      address: 'Markowa 1351',
      num: '1351',
      hamlet: 'Folwarczne (Centrum)',
      category: 'school',
      style: 'school-main',
      lat: 50.02233,
      lon: 22.30802,
      spawnOffset: [-18, -22],
      suppressRadius: 28,
      desc: 'Główny budynek szkoły podstawowej w centrum Markowej z halą sportową i boiskiem.',
    },
    {
      id: 'szkola-filialna-1',
      name: 'Szkoła Filialna Nr 1 w Markowej',
      address: 'Markowa 1685',
      num: '1685',
      hamlet: 'Krzyżówka',
      category: 'school',
      style: 'school-branch',
      lat: 50.0254,
      lon: 22.33306,
      spawnOffset: [-18, 16],
      suppressRadius: 16,
      desc: 'Szkoła filialna we wschodniej części wsi (Krzyżówka) dla najmłodszych uczniów.',
    },
    {
      id: 'szkola-filialna-2',
      name: 'Szkoła Filialna Nr 2 w Markowej',
      address: 'Markowa 1127',
      num: '1127',
      hamlet: 'Nizina',
      category: 'school',
      style: 'school-branch',
      lat: 50.02263,
      lon: 22.28669,
      spawnOffset: [0, -18],
      suppressRadius: 16,
      desc: 'Szkoła filialna i przedszkole nr 1 w zachodniej części wsi (Nizina).',
    },

    // 2 Piekarnie w Markowej
    {
      id: 'piekarnia-stary-mlyn',
      name: 'Piekarnia „W Starym Młynie”',
      address: 'Markowa 1041',
      num: '1041',
      hamlet: 'Fleszarówka',
      category: 'bakery',
      style: 'bakery',
      lat: 50.02191,
      lon: 22.27784,
      spawnOffset: [0, -14],
      suppressRadius: 14,
      desc: 'Tradycyjna podkarpacka piekarnia wypiekająca chleb i bułki w zachodniej części Markowej.',
    },
    {
      id: 'piekarnia-jaworzanka',
      name: 'Piekarnia „Jaworzanka”',
      address: 'Markowa 382',
      num: '382',
      hamlet: 'Kazimierz',
      category: 'bakery',
      style: 'bakery',
      lat: 50.01806,
      lon: 22.31612,
      spawnOffset: [0, -14],
      suppressRadius: 14,
      desc: 'Lokalna piekarnia i cukiernia w południowo-centralnej części wsi.',
    },

    // Sklepy i Supermarkety
    {
      id: 'biedronka',
      name: 'Biedronka',
      address: 'Markowa 164A',
      num: '164A',
      hamlet: 'Krzyżówka',
      category: 'shop',
      style: 'supermarket-yellow',
      lat: 50.02447,
      lon: 22.3315,
      spawnOffset: [0, -22],
      suppressRadius: 26,
      desc: 'Duży market spożywczy w rejonie Krzyżówki z parkingiem dla mieszkańców.',
    },
    {
      id: 'delikatesy-centrum',
      name: 'Delikatesy Centrum',
      address: 'Markowa 165',
      num: '165',
      hamlet: 'Krzyżówka',
      category: 'shop',
      style: 'supermarket-green',
      lat: 50.02448,
      lon: 22.33227,
      spawnOffset: [0, -18],
      suppressRadius: 14,
      desc: 'Popularny sklep spożywczo-przemysłowy w sąsiedztwie Krzyżówki.',
    },
    {
      id: 'pasaz-rossmann-pepco',
      name: 'Pasaż Handlowy: Rossmann • Pepco • Aljan',
      address: 'Markowa 1583A',
      num: '1583A',
      hamlet: 'Średnia Karczma',
      category: 'shop',
      style: 'retail-strip',
      lat: 50.02395,
      lon: 22.3263,
      spawnOffset: [0, -20],
      suppressRadius: 20,
      desc: 'Centrum handlowe z drogerią Rossmann, sklepem Pepco oraz supermarketem Aljan.',
    },
    {
      id: 'delikatesy-premium',
      name: 'Delikatesy Premium i Blue Drogeria',
      address: 'Markowa Centrum',
      num: '1362A',
      hamlet: 'Folwarczne (Centrum)',
      category: 'shop',
      style: 'shop-local',
      lat: 50.02256,
      lon: 22.30857,
      spawnOffset: [0, -13],
      suppressRadius: 10,
      desc: 'Sklep spożywczy i drogeria w samym centrum Markowej przy głównej drodze.',
    },
    {
      id: 'sklep-gs',
      name: 'Sklep Spożywczy GS „Samopomoc Chłopska”',
      address: 'Markowa 1246',
      num: '1246',
      hamlet: 'Cierpisz',
      category: 'shop',
      style: 'shop-gs',
      lat: 50.02374,
      lon: 22.29859,
      spawnOffset: [0, -13],
      suppressRadius: 10,
      desc: 'Sklep Gminnej Spółdzielni o wieloletnich tradycjach spółdzielczych w Markowej.',
    },
    {
      id: 'sklep-farmer',
      name: 'Sklep „Farmer”',
      address: 'Średnia Karczma',
      num: '1520',
      hamlet: 'Średnia Karczma',
      category: 'shop',
      style: 'shop-local',
      lat: 50.02307,
      lon: 22.32211,
      spawnOffset: [0, -13],
      suppressRadius: 10,
      desc: 'Osiedlowy sklep spożywczy przy trasie w kierunku Średniej Karczmy.',
    },
    {
      id: 'agro-mix',
      name: 'Agro-Mix (Dom Handlowy)',
      address: 'Markowa / Cierpisz',
      num: '1210',
      hamlet: 'Cierpisz',
      category: 'shop',
      style: 'shop-local',
      lat: 50.02344,
      lon: 22.29484,
      spawnOffset: [0, -14],
      suppressRadius: 10,
      desc: 'Sklep wielobranżowy i zaopatrzenia rolnictwa w rejonie Cierpisza i Niziny.',
    },
    {
      id: 'ogro-bud',
      name: 'Ogro-Bud (Sklep Ogrodniczo-Przemysłowy)',
      address: 'Markowa / Krzyżówka',
      num: '1676',
      hamlet: 'Krzyżówka',
      category: 'shop',
      style: 'shop-local',
      lat: 50.02575,
      lon: 22.33173,
      spawnOffset: [-14, 0],
      suppressRadius: 10,
      desc: 'Sklep ogrodniczo-budowlany przy skrzyżowaniu na Krzyżówce.',
    },

    // Punkty usługowe
    {
      id: 'poczta-polska',
      name: 'Poczta Polska (Urząd Pocztowy Markowa)',
      address: 'Markowa 1399',
      num: '1399',
      hamlet: 'Folwarczne (Centrum)',
      category: 'service',
      style: 'post',
      lat: 50.02224,
      lon: 22.31141,
      spawnOffset: [0, -14],
      suppressRadius: 0,
      desc: 'Urząd Pocztowy 37-120 Markowa przy budynku Urzędu Gminy.',
    },
    {
      id: 'osrodek-zdrowia-apteka',
      name: 'Ośrodek Zdrowia i Apteka',
      address: 'Markowa 1362',
      num: '1362',
      hamlet: 'Folwarczne (Centrum)',
      category: 'service',
      style: 'pharmacy',
      lat: 50.02251,
      lon: 22.30875,
      spawnOffset: [0, -14],
      suppressRadius: 10,
      desc: 'Centrum medyczne i apteka w centralnej części Markowej.',
    },
    {
      id: 'przychodnia-krzyzowka',
      name: 'Przychodnia i Apteka (Krzyżówka)',
      address: 'Markowa 1679',
      num: '1679',
      hamlet: 'Krzyżówka',
      category: 'service',
      style: 'pharmacy',
      lat: 50.02746,
      lon: 22.33153,
      spawnOffset: [-14, 0],
      suppressRadius: 10,
      desc: 'Przychodnia lekarska, gabinet stomatologiczny i apteka w północnej Krzyżówce.',
    },
    {
      id: 'bank-spoldzielczy',
      name: 'Bank Spółdzielczy w Markowej',
      address: 'Markowa (Nizina / Cierpisz)',
      num: '1212',
      hamlet: 'Cierpisz',
      category: 'service',
      style: 'bank',
      lat: 50.02347,
      lon: 22.29524,
      spawnOffset: [0, -14],
      suppressRadius: 10,
      desc: 'Placówka bankowa obsługująca mieszkańców Markowej.',
    },
    {
      id: 'stacja-paliw-ewa',
      name: 'Stacja Paliw „Ewa”',
      address: 'Markowa (Wjazd Zachodni)',
      num: '995',
      hamlet: 'Granica',
      category: 'service',
      style: 'fuel',
      lat: 50.01995,
      lon: 22.26143,
      spawnOffset: [0, -18],
      suppressRadius: 16,
      desc: 'Stacja paliw przy zachodnim wjeździe do Markowej.',
    },
    {
      id: 'osp-markowa-2',
      name: 'OSP Markowa 2 (Remiza Zachód)',
      address: 'Markowa (Cierpisz / Nizina)',
      num: '1211',
      hamlet: 'Cierpisz',
      category: 'service',
      style: 'fire',
      lat: 50.02341,
      lon: 22.29492,
      spawnOffset: [0, 16],
      suppressRadius: 12,
      desc: 'Druga remiza Ochotniczej Straży Pożarnej obsługująca zachodnią część wsi.',
    },
    {
      id: 'osp-markowa-1',
      name: 'OSP Markowa (Remiza Krzyżówka)',
      address: 'Markowa (Krzyżówka)',
      num: '1675',
      hamlet: 'Krzyżówka',
      category: 'service',
      style: 'fire',
      lat: 50.02544,
      lon: 22.33135,
      spawnOffset: [-16, 0],
      suppressRadius: 12,
      desc: 'Remiza Ochotniczej Straży Pożarnej w rejonie Krzyżówki.',
    },
  ];

  const places = [];
  const suppressZones = [];

  for (const rp of rawPlaces) {
    const [x, z] = toXZ(rp.lat, rp.lon);
    if (!pointInPolygon(x, z, data.boundary)) {
      console.warn(`Pominięto ${rp.id} (poza granicą Markowej)`);
      continue;
    }
    places.push({
      id: rp.id,
      name: rp.name,
      address: rp.address,
      hamlet: rp.hamlet,
      category: rp.category,
      style: rp.style,
      x,
      z,
      spawnOffset: rp.spawnOffset,
      desc: rp.desc,
    });
    if (rp.suppressRadius > 0) {
      suppressZones.push({ x, z, r: rp.suppressRadius });
    }
  }

  // Also clear generic OSM footprints overlapping hero Museum/Skansen courtyards and School Orlik/pitches
  const museumLm = data.landmarks.find((l) => l.id === 'muzeum-ulmow');
  if (museumLm) suppressZones.push({ x: museumLm.x, z: museumLm.z, r: 28 });
  const skansenLm = data.landmarks.find((l) => l.id === 'skansen-markowa');
  if (skansenLm) suppressZones.push({ x: skansenLm.x, z: skansenLm.z, r: 28 });
  const mainSchool = places.find((p) => p.id === 'szkola-glowna');
  if (mainSchool) {
    suppressZones.push({ x: mainSchool.x - 10, z: mainSchool.z + 17, r: 22 });
    suppressZones.push({ x: mainSchool.x + 11, z: mainSchool.z + 19, r: 16 });
  }
  for (const bid of ['szkola-filialna-1', 'szkola-filialna-2']) {
    const bp = places.find((p) => p.id === bid);
    if (bp) {
      const backDir = bp.spawnOffset[1] < 0 ? 1 : -1;
      suppressZones.push({ x: bp.x, z: bp.z + backDir * 13, r: 18 });
    }
  }

  // Remove generic OSM footprints that would overlap our detailed custom 3D places
  const beforeCount = data.buildings.length;
  data.buildings = data.buildings.filter((b) => {
    const [cx, cz] = polygonCentroid(b.p);
    for (const sz of suppressZones) {
      if (Math.hypot(cx - sz.x, cz - sz.z) < sz.r) return false;
      for (const [vx, vz] of b.p) {
        if (Math.hypot(vx - sz.x, vz - sz.z) < sz.r * 0.8) return false;
      }
    }
    return true;
  });
  console.log(`   Zastąpiono ${beforeCount - data.buildings.length} ogólnych brył szczegółowymi modelami usług/szkół.`);

  // Build real address anchors
  const osmAddrs = await fetchOsmAddresses(toXZ, data.boundary);
  const addresses = [
    ...osmAddrs,
    ...rawPlaces.map((rp) => {
      const [x, z] = toXZ(rp.lat, rp.lon);
      return { x, z, num: rp.num, label: rp.name };
    }),
    { x: data.landmarks[0].x, z: data.landmarks[0].z, num: '1428', label: 'Kościół pw. św. Doroty' },
    { x: data.landmarks[1].x, z: data.landmarks[1].z, num: '1487', label: 'Muzeum Rodziny Ulmów' },
  ];

  data.hamlets = hamlets;
  data.places = places;
  data.addresses = addresses;
  data.meta.stats.buildings = data.buildings.length;

  await fs.writeFile(dataPath, JSON.stringify(data), 'utf-8');
  console.log(`GOTOWE: Zapisano ${hamlets.length} części wsi, ${places.length} placówek i ${addresses.length} punktów adresowych.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
