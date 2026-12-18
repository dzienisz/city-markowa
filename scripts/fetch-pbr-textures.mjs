import fs from 'node:fs/promises';
import path from 'node:path';

const TEXTURES = [
  { slug: 'clay_roof_tiles_02', prefix: 'roof_clay' },
  { slug: 'roof_slates_02', prefix: 'roof_slate' },
  { slug: 'corrugated_iron_02', prefix: 'roof_metal' },
  { slug: 'painted_plaster_wall', prefix: 'wall_plaster' },
  { slug: 'brick_wall_02', prefix: 'wall_brick' },
  { slug: 'wood_planks', prefix: 'wall_wood' },
  { slug: 'asphalt_02', prefix: 'road_asphalt' },
  { slug: 'cobblestone_pavement', prefix: 'sidewalk_paver' },
  { slug: 'leafy_grass', prefix: 'ground_grass' },
];

const CHANNELS = [
  { key: 'Diffuse', suffix: 'diff' },
  { key: 'nor_gl', suffix: 'nor' },
  { key: 'Rough', suffix: 'rough' },
];

async function fileExistsValid(filePath) {
  try {
    const st = await fs.stat(filePath);
    return st.isFile() && st.size > 5000;
  } catch {
    return false;
  }
}

async function fetchBuffer(url) {
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'city-markowa-3d/1.0' },
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} for ${url}`);
  }
  const ab = await resp.arrayBuffer();
  const buf = Buffer.from(ab);
  if (buf.length <= 5000) {
    throw new Error(`File too small (${buf.length} bytes) for ${url}`);
  }
  return buf;
}

async function main() {
  const outDir = path.resolve('public/textures');
  await fs.mkdir(outDir, { recursive: true });

  let downloaded = 0;
  let skipped = 0;

  for (const tex of TEXTURES) {
    const targets = CHANNELS.map((ch) => ({
      ...ch,
      outPath: path.join(outDir, `${tex.prefix}_${ch.suffix}.jpg`),
    }));

    const allReady = await Promise.all(targets.map((t) => fileExistsValid(t.outPath)));
    if (allReady.every(Boolean)) {
      skipped += targets.length;
      console.log(`[SKIP] ${tex.slug} (${tex.prefix}_*.jpg already valid)`);
      continue;
    }

    const metaResp = await fetch(`https://api.polyhaven.com/files/${tex.slug}`, {
      headers: { 'User-Agent': 'city-markowa-3d/1.0' },
    });
    if (!metaResp.ok) {
      throw new Error(`Failed Poly Haven metadata for ${tex.slug}: HTTP ${metaResp.status}`);
    }
    const meta = await metaResp.json();

    for (const target of targets) {
      if (await fileExistsValid(target.outPath)) {
        skipped++;
        continue;
      }
      const chObj = meta[target.key]?.['1k'];
      const fileEntry = chObj?.jpg || chObj?.png;
      if (!fileEntry?.url) {
        throw new Error(`Missing 1k jpg/png URL for ${tex.slug} -> ${target.key}`);
      }
      const buf = await fetchBuffer(fileEntry.url);
      await fs.writeFile(target.outPath, buf);
      downloaded++;
      console.log(`[OK] ${tex.prefix}_${target.suffix}.jpg (${Math.round(buf.length / 1024)} KB)`);
    }
  }

  console.log(`Zakończono pobieranie PBR: pobrano=${downloaded}, pominięto=${skipped}.`);
}

main().catch((err) => {
  console.error('Błąd pobierania tekstur Poly Haven:', err);
  process.exit(1);
});
