import * as THREE from 'three';

export interface PBRTexturePair {
  map: THREE.Texture;
  bumpMap?: THREE.Texture;
  normalMap?: THREE.Texture;
  roughnessMap?: THREE.Texture;
  emissiveMap?: THREE.Texture;
}

const cache = new Map<string, PBRTexturePair>();
const texCache = new Map<string, THREE.Texture>();
const loader = new THREE.TextureLoader();

export function loadPhotoTexture(
  url: string,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 8
): THREE.Texture {
  const key = `${url}:${isColor}:${repeatX}:${repeatY}`;
  const hit = texCache.get(key);
  if (hit) return hit;

  const tex = loader.load(url);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  texCache.set(key, tex);
  return tex;
}

function makeCanvas(w = 512, h = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function finalizePair(
  colorCanvas: HTMLCanvasElement,
  bumpCanvas: HTMLCanvasElement | undefined,
  repeatX = 1,
  repeatY = 1,
  emissiveCanvas?: HTMLCanvasElement,
  normalMap?: THREE.Texture,
  roughnessMap?: THREE.Texture
): PBRTexturePair {
  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = 8;

  let bumpMap: THREE.Texture | undefined;
  if (bumpCanvas) {
    bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(repeatX, repeatY);
  }

  let emissiveMap: THREE.Texture | undefined;
  if (emissiveCanvas) {
    emissiveMap = new THREE.CanvasTexture(emissiveCanvas);
    emissiveMap.colorSpace = THREE.SRGBColorSpace;
    emissiveMap.wrapS = THREE.RepeatWrapping;
    emissiveMap.wrapT = THREE.RepeatWrapping;
    emissiveMap.repeat.set(repeatX, repeatY);
  }

  return { map, bumpMap, normalMap, roughnessMap, emissiveMap };
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

function drawWallArchitecturalOverlay(
  ctx: CanvasRenderingContext2D,
  bctx: CanvasRenderingContext2D,
  ectx: CanvasRenderingContext2D,
  baseHex: string,
  isTimber: boolean,
  withWindows: boolean,
  floors: number
): void {
  const S = 512;
  const [r] = hexToRgb(baseHex);

  if (!isTimber) {
    // Lower stone plinth band (only visible on ground floor UV band, subtle bottom 11%)
    ctx.fillStyle = 'rgba(58, 56, 52, 0.36)';
    ctx.fillRect(0, S - 52, S, 52);
    bctx.fillStyle = '#9e9e9e';
    bctx.fillRect(0, S - 52, S, 52);

    // Top eave shadow
    const eaveGrad = ctx.createLinearGradient(0, 0, 0, 32);
    eaveGrad.addColorStop(0, 'rgba(0, 0, 0, 0.24)');
    eaveGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = eaveGrad;
    ctx.fillRect(0, 0, S, 32);
  }

  if (!withWindows) return;

  if (!isTimber) {
    // Front wooden entry door at bottom center
    ctx.fillStyle = '#5c3c24';
    ctx.fillRect(224, 404, 54, 108);
    ctx.strokeStyle = '#382314';
    ctx.lineWidth = 3;
    ctx.strokeRect(224, 404, 54, 108);
    ctx.fillStyle = '#d4b26a';
    ctx.fillRect(267, 456, 5, 10); // brass handle
    bctx.fillStyle = '#525252';
    bctx.fillRect(224, 404, 54, 108);
  }

  const cols = [52, 222, 392];
  const rowCount = Math.max(1, Math.min(3, floors));
  const rowsByFloors: Record<number, number[]> = {
    1: [230],
    2: [86, 286],
    3: [48, 198, 344],
  };
  const rows = rowsByFloors[rowCount] || [86, 286];
  const winW = 62;
  const winH = rowCount === 3 ? 72 : 82;

  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const wy = rows[rIdx];
    const isBottomRow = rIdx === rows.length - 1;
    for (let cIdx = 0; cIdx < cols.length; cIdx++) {
      const wx = cols[cIdx];
      if (!isTimber && isBottomRow && cIdx === 1 && rowCount >= 2) continue;
      if (!isTimber && rowCount === 1 && cIdx === 1) continue;

      // Outer plaster/timber trim & stone sill
      ctx.fillStyle = isTimber ? '#cbb89b' : '#ebe4d6';
      ctx.fillRect(wx - 7, wy - 7, winW + 14, winH + 14);
      ctx.fillStyle = '#b4ac9d';
      ctx.fillRect(wx - 11, wy + winH + 6, winW + 22, 10);

      // Glass interior
      const gGrad = ctx.createLinearGradient(wx, wy, wx + winW, wy + winH);
      gGrad.addColorStop(0, '#2a4356');
      gGrad.addColorStop(0.55, '#192a38');
      gGrad.addColorStop(1, '#365063');
      ctx.fillStyle = gGrad;
      ctx.fillRect(wx, wy, winW, winH);

      // Subtle sky/curtain reflection highlight
      ctx.fillStyle = 'rgba(255, 232, 178, 0.22)';
      ctx.fillRect(wx + 4, wy + 4, winW * 0.38, winH * 0.42);

      // Muntins (szprosy)
      ctx.fillStyle = isTimber ? '#dbd0be' : '#f1ece1';
      ctx.fillRect(wx + winW * 0.5 - 2, wy, 4, winH);
      ctx.fillRect(wx, wy + winH * 0.46, winW, 4);

      // Emissive warm window light (~66% lit at dusk/night)
      const lit = (r + cIdx * 3 + rIdx * 5) % 3 !== 0;
      if (lit) {
        ectx.fillStyle = '#ffd584';
        ectx.fillRect(wx + 2, wy + 2, winW * 0.45, winH * 0.42);
        ectx.fillRect(wx + winW * 0.5 + 3, wy + 2, winW * 0.44, winH * 0.42);
        ectx.fillRect(wx + 2, wy + winH * 0.52, winW * 0.45, winH * 0.44);
        ectx.fillRect(wx + winW * 0.5 + 3, wy + winH * 0.52, winW * 0.44, winH * 0.44);
      }

      // Bump recess
      bctx.fillStyle = '#bcbcbc';
      bctx.fillRect(wx - 7, wy - 7, winW + 14, winH + 14);
      bctx.fillStyle = '#242424';
      bctx.fillRect(wx, wy, winW, winH);
      bctx.fillStyle = '#cfcfcf';
      bctx.fillRect(wx + winW * 0.5 - 2, wy, 4, winH);
      bctx.fillRect(wx, wy + winH * 0.46, winW, 4);
    }
  }
}

export function createStuccoPBR(
  baseHex: string,
  isTimber: boolean,
  withWindows = true,
  floors = 2
): PBRTexturePair {
  const fClamp = Math.max(1, Math.min(3, Math.round(floors)));
  const key = `stucco:${baseHex}:${isTimber}:${withWindows}:${fClamp}`;
  const existing = cache.get(key);
  if (existing) return existing;

  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  const [b, bctx] = makeCanvas(S, S);
  const [e, ectx] = makeCanvas(S, S);
  const [r, g, bl] = hexToRgb(baseHex);

  const drawFallbackBase = () => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, S, S);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, S, S);
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, S, S);

    if (isTimber) {
      for (let y = 0; y < S; y += 32) {
        const shade = ((y * 17) % 18) - 9;
        ctx.fillStyle = `rgb(${Math.max(0, r + shade)}, ${Math.max(0, g + shade)}, ${Math.max(0, bl + shade)})`;
        ctx.fillRect(0, y, S, 29);
        ctx.fillStyle = 'rgba(24, 15, 8, 0.52)';
        ctx.fillRect(0, y + 29, S, 3);
      }
    } else {
      for (let i = 0; i < 2400; i++) {
        const px = (i * 73) % S;
        const py = (i * 137) % S;
        const light = i % 2 === 0;
        ctx.fillStyle = light ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)';
        ctx.fillRect(px, py, 2, 2);
      }
    }
  };

  drawFallbackBase();
  drawWallArchitecturalOverlay(ctx, bctx, ectx, baseHex, isTimber, withWindows, fClamp);

  const norUrl = isTimber ? '/textures/wall_wood_nor.webp' : '/textures/wall_plaster_nor.webp';
  const roughUrl = isTimber ? '/textures/wall_wood_rough.webp' : '/textures/wall_plaster_rough.webp';
  const diffUrl = isTimber ? '/textures/wall_wood_diff.webp' : '/textures/wall_plaster_diff.webp';

  const normalMap = loadPhotoTexture(norUrl, false, 1, 1);
  const roughnessMap = loadPhotoTexture(roughUrl, false, 1, 1);

  const pair = finalizePair(
    c,
    b,
    1,
    1,
    withWindows ? e : undefined,
    normalMap,
    roughnessMap
  );
  cache.set(key, pair);

  loadImage(diffUrl)
    .then((img) => {
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(img, 0, 0, S, S);
      // Tint real Poly Haven plaster/wood photo cleanly to Polish village wall color
      ctx.globalCompositeOperation = isTimber ? 'multiply' : 'multiply';
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, S, S);
      if (!isTimber) {
        // Gentle lift so multiply preserves crisp bright Polish facades
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = 'rgba(255, 252, 245, 0.24)';
        ctx.fillRect(0, 0, S, S);
      } else {
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = 'rgba(120, 88, 60, 0.16)';
        ctx.fillRect(0, 0, S, S);
      }
      ctx.restore();

      ectx.fillStyle = '#000000';
      ectx.fillRect(0, 0, S, S);
      drawWallArchitecturalOverlay(ctx, bctx, ectx, baseHex, isTimber, withWindows, fClamp);
      pair.map.needsUpdate = true;
      if (pair.bumpMap) pair.bumpMap.needsUpdate = true;
    })
    .catch(() => {
      // keep clean fallback
    });

  return pair;
}

export function createRoofTilePBR(
  baseHex: string,
  style: 'tile' | 'slate' | 'metal' | 'thatch'
): PBRTexturePair {
  const key = `roof:${baseHex}:${style}`;
  const existing = cache.get(key);
  if (existing) return existing;

  if (style === 'thatch') {
    const S = 512;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bctx] = makeCanvas(S, S);
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, S, S);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, S, S);

    for (let y = 0; y < S; y += 64) {
      ctx.fillStyle = 'rgba(35, 25, 10, 0.30)';
      ctx.fillRect(0, y + 60, S, 4);
      bctx.fillStyle = '#303030';
      bctx.fillRect(0, y + 58, S, 6);
    }
    for (let i = 0; i < 3600; i++) {
      const x = (i * 43) % S;
      const y = (i * 97) % S;
      const h = 14 + (i % 24);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(225, 198, 132, 0.28)' : 'rgba(55, 42, 20, 0.26)';
      ctx.fillRect(x, y, 2.5, h);
      bctx.fillStyle = i % 2 === 0 ? '#bcbcbc' : '#585858';
      bctx.fillRect(x, y, 2.5, h);
    }
    const pair = finalizePair(c, b);
    cache.set(key, pair);
    return pair;
  }

  const slugPrefix =
    style === 'tile'
      ? 'roof_clay'
      : style === 'slate'
        ? 'roof_slate'
        : 'roof_metal';

  const normalMap = loadPhotoTexture(`/textures/${slugPrefix}_nor.webp`, false, 1, 1);
  const roughnessMap = loadPhotoTexture(`/textures/${slugPrefix}_rough.webp`, false, 1, 1);

  if (style === 'metal') {
    // Corrugated metal tinted with authentic Polish roof colors (dark brown, forest green, graphite)
    const S = 512;
    const [c, ctx] = makeCanvas(S, S);
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, S, S);
    const pair = finalizePair(c, undefined, 1, 1, undefined, normalMap, roughnessMap);
    cache.set(key, pair);

    loadImage(`/textures/${slugPrefix}_diff.webp`)
      .then((img) => {
        ctx.save();
        ctx.drawImage(img, 0, 0, S, S);
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = baseHex;
        ctx.fillRect(0, 0, S, S);
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(0, 0, S, S);
        ctx.restore();
        pair.map.needsUpdate = true;
      })
      .catch(() => {});
    return pair;
  }

  // Real un-tinted or gently matched Poly Haven tile/slate photo
  const map = loadPhotoTexture(`/textures/${slugPrefix}_diff.webp`, true, 1, 1);
  const pair: PBRTexturePair = { map, normalMap, roughnessMap };
  cache.set(key, pair);
  return pair;
}

export function createBrickPBR(baseHex = '#9b3e2e'): PBRTexturePair {
  const key = `brick:${baseHex}`;
  const existing = cache.get(key);
  if (existing) return existing;

  const map = loadPhotoTexture('/textures/wall_brick_diff.webp', true, 2, 2);
  const normalMap = loadPhotoTexture('/textures/wall_brick_nor.webp', false, 2, 2);
  const roughnessMap = loadPhotoTexture('/textures/wall_brick_rough.webp', false, 2, 2);

  const pair: PBRTexturePair = { map, normalMap, roughnessMap };
  cache.set(key, pair);
  return pair;
}

export function loadSidewalkPBR(): PBRTexturePair {
  const key = 'sidewalk_paver';
  const existing = cache.get(key);
  if (existing) return existing;

  const map = loadPhotoTexture('/textures/sidewalk_paver_diff.webp', true, 1, 1);
  const normalMap = loadPhotoTexture('/textures/sidewalk_paver_nor.webp', false, 1, 1);
  const roughnessMap = loadPhotoTexture('/textures/sidewalk_paver_rough.webp', false, 1, 1);
  const pair: PBRTexturePair = { map, normalMap, roughnessMap };
  cache.set(key, pair);
  return pair;
}

export function loadAsphaltPBRMaps(): { normalMap: THREE.Texture; roughnessMap: THREE.Texture } {
  return {
    normalMap: loadPhotoTexture('/textures/road_asphalt_nor.webp', false, 1, 1),
    roughnessMap: loadPhotoTexture('/textures/road_asphalt_rough.webp', false, 1, 1),
  };
}

export function loadGrassPBRMaps(): {
  detailMap: THREE.Texture;
  normalMap: THREE.Texture;
} {
  return {
    detailMap: loadPhotoTexture('/textures/ground_grass_diff.webp', true, 1, 1),
    normalMap: loadPhotoTexture('/textures/ground_grass_nor.webp', false, 180, 180),
  };
}

export function createCortenPBR(): PBRTexturePair {
  const key = 'corten_v2';
  const existing = cache.get(key);
  if (existing) return existing;

  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  const [b, bctx] = makeCanvas(S, S);

  ctx.fillStyle = '#7e3b1f';
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, S, S);

  // Distinct vertical rectangular weathering-steel panels (as seen on Muzeum Ulmów)
  const cols = 4;
  const rows = 4;
  const pw = S / cols;
  const ph = S / rows;
  const tones = ['#853e21', '#77351a', '#914626', '#6e3018', '#8b4223', '#7c391d'];

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const px = col * pw;
      const py = r * ph;
      ctx.fillStyle = tones[(r * 5 + col * 3) % tones.length];
      ctx.fillRect(px, py, pw, ph);

      // Vertical rust patina streaks inside each panel
      for (let s = 0; s < 22; s++) {
        const sx = px + ((s * 29 + col * 17) % (pw - 6));
        const sy = py + ((s * 13 + r * 19) % Math.floor(ph * 0.5));
        const sh = 18 + ((s * 11) % Math.floor(ph * 0.65));
        ctx.fillStyle = s % 2 === 0 ? 'rgba(48, 18, 8, 0.16)' : 'rgba(168, 84, 38, 0.14)';
        ctx.fillRect(sx, sy, 3 + (s % 4), Math.min(sh, py + ph - sy));
        bctx.fillStyle = s % 2 === 0 ? '#727272' : '#8e8e8e';
        bctx.fillRect(sx, sy, 3, Math.min(sh, py + ph - sy));
      }

      // Crisp dark shadow seam between panels
      ctx.strokeStyle = 'rgba(28, 12, 6, 0.65)';
      ctx.lineWidth = 3;
      ctx.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
      bctx.strokeStyle = '#242424';
      bctx.lineWidth = 3;
      bctx.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
    }
  }

  const pair = finalizePair(c, b, 1, 1);
  cache.set(key, pair);
  return pair;
}

export function createGranitePBR(): PBRTexturePair {
  const key = 'granite';
  const existing = cache.get(key);
  if (existing) return existing;

  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  const [b, bctx] = makeCanvas(S, S);

  ctx.fillStyle = '#5a5f66';
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, S, S);

  for (let i = 0; i < 14000; i++) {
    const x = (i * 73 + (i % 19) * 7) % S;
    const y = (i * 139 + (i % 23) * 11) % S;
    const tone = i % 5 === 0 ? '#9fa5ad' : i % 3 === 0 ? '#32363b' : '#737982';
    ctx.fillStyle = tone;
    ctx.fillRect(x, y, 2, 2);
    bctx.fillStyle = i % 2 === 0 ? '#9c9c9c' : '#646464';
    bctx.fillRect(x, y, 2, 2);
  }

  const pair = finalizePair(c, b, 3, 2);
  cache.set(key, pair);
  return pair;
}

export function createConcretePBR(): PBRTexturePair {
  const key = 'concrete';
  const existing = cache.get(key);
  if (existing) return existing;

  const [c, ctx] = makeCanvas(256, 256);
  const [b, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#c4c7cb';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, y, 256, 1.5);
    bctx.fillStyle = '#555555';
    bctx.fillRect(0, y, 256, 2);
    for (let x = 32; x < 256; x += 64) {
      ctx.fillStyle = 'rgba(50,55,60,0.35)';
      ctx.beginPath();
      ctx.arc(x, y + 16, 2.5, 0, Math.PI * 2);
      ctx.fill();
      bctx.fillStyle = '#303030';
      bctx.beginPath();
      bctx.arc(x, y + 16, 2.5, 0, Math.PI * 2);
      bctx.fill();
    }
  }

  for (let i = 0; i < 1200; i++) {
    const x = (i * 53) % 256;
    const y = (i * 107) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(x, y, 2, 2);
  }

  const pair = finalizePair(c, b, 2, 2);
  cache.set(key, pair);
  return pair;
}

export function createStoneWallPBR(): PBRTexturePair {
  const key = 'stonewall';
  const existing = cache.get(key);
  if (existing) return existing;

  const [c, ctx] = makeCanvas(256, 256);
  const [b, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#6f6b64';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#3a3a3a';
  bctx.fillRect(0, 0, 256, 256);

  const rowH = 26;
  for (let y = 0; y < 256; y += rowH) {
    let x = 0;
    let idx = 0;
    while (x < 256) {
      const w = 30 + ((y * 7 + idx * 19) % 28);
      const tone = 128 + ((x * 3 + y * 5) % 36) - 18;
      ctx.fillStyle = `rgb(${tone + 6}, ${tone + 2}, ${tone - 4})`;
      ctx.fillRect(x + 1.5, y + 1.5, w - 3, rowH - 3);
      bctx.fillStyle = `rgb(${tone + 40}, ${tone + 40}, ${tone + 40})`;
      bctx.fillRect(x + 1.5, y + 1.5, w - 3, rowH - 3);
      x += w;
      idx++;
    }
  }

  const pair = finalizePair(c, b, 2, 1);
  cache.set(key, pair);
  return pair;
}
