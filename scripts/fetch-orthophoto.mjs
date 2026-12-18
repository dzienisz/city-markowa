import fs from 'node:fs/promises';
import path from 'node:path';

async function downloadTile(url, fallbackUrl, outPath) {
  for (const targetUrl of [url, fallbackUrl]) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const resp = await fetch(targetUrl, {
          headers: { 'User-Agent': 'city-markowa-3d/1.0' },
        });
        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status}`);
        }
        const buf = Buffer.from(await resp.arrayBuffer());
        if (buf.length < 30000) {
          throw new Error(`Plik zbyt mały (${buf.length} B)`);
        }
        await fs.writeFile(outPath, buf);
        return buf.length;
      } catch (err) {
        console.warn(`   Próba ${attempt} (${targetUrl.includes('HighResolution') ? 'HighRes' : 'StdRes'}) nieudana: ${err.message}`);
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }
  }
  throw new Error(`Nie udało się pobrać kafelka: ${outPath}`);
}

async function main() {
  const dataPath = path.resolve('public/data/markowa.json');
  const raw = await fs.readFile(dataPath, 'utf-8');
  const data = JSON.parse(raw);

  const { lat0, lon0 } = data.meta;
  const { minX, maxX, minZ, maxZ } = data.elevation;
  const cosLat0 = Math.cos((lat0 * Math.PI) / 180);
  const mPerDegLat = 111320;
  const mPerDegLon = 111320 * cosLat0;

  const minLon = lon0 + minX / mPerDegLon;
  const maxLon = lon0 + maxX / mPerDegLon;
  const maxLat = lat0 - minZ / mPerDegLat;
  const minLat = lat0 - maxZ / mPerDegLat;
  const midLat = (minLat + maxLat) * 0.5;
  const midLon = (minLon + maxLon) * 0.5;

  console.log(
    `Pobieranie ortofotomapy GUGiK Geoportal dla Markowej:\n` +
      `  Lat: ${minLat.toFixed(5)} .. ${maxLat.toFixed(5)}\n` +
      `  Lon: ${minLon.toFixed(5)} .. ${maxLon.toFixed(5)}`
  );

  const tiles = [
    { name: 'ortho_0_0.jpg', s: midLat, w: minLon, n: maxLat, e: midLon },
    { name: 'ortho_1_0.jpg', s: midLat, w: midLon, n: maxLat, e: maxLon },
    { name: 'ortho_0_1.jpg', s: minLat, w: minLon, n: midLat, e: midLon },
    { name: 'ortho_1_1.jpg', s: minLat, w: midLon, n: midLat, e: maxLon },
  ];

  for (const t of tiles) {
    const bbox = `${t.s.toFixed(6)},${t.w.toFixed(6)},${t.n.toFixed(6)},${t.e.toFixed(6)}`;
    const hiUrl =
      `https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/HighResolution` +
      `?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Raster&STYLES=&CRS=EPSG:4326` +
      `&BBOX=${bbox}&WIDTH=2048&HEIGHT=2048&FORMAT=image/jpeg`;
    const stdUrl =
      `https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolution` +
      `?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Raster&STYLES=&CRS=EPSG:4326` +
      `&BBOX=${bbox}&WIDTH=2048&HEIGHT=2048&FORMAT=image/jpeg`;

    const outPath = path.resolve('public/data', t.name);
    const bytes = await downloadTile(hiUrl, stdUrl, outPath);
    console.log(`   Zapisano ${t.name} (${(bytes / 1024).toFixed(0)} KB)`);
  }
  console.log('GOTOWE: Ortofotomapa 4K (4 × 2048×2048) gotowa w public/data/!');
}

main().catch((err) => {
  console.error('Błąd pobierania ortofotomapy:', err);
  process.exit(1);
});
