import { AddressAnchor, MarkowaData, RoadKind } from '../types';

export interface LocationPlaque {
  hamlet: string;
  roadTitle: string;
  detailLine: string;
  roadType: RoadKind | 'offroad';
}

interface RoadSegmentItem {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  k: RoadKind;
}

function distSqToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  let t = ((px - ax) * dx + (pz - az) * dz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + t * dx;
  const cz = az + t * dz;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

export class LocationResolver {
  private readonly cellSize = 50;
  private readonly addrCellSize = 120;
  private readonly roadGrid = new Map<string, RoadSegmentItem[]>();
  private readonly addrGrid = new Map<string, AddressAnchor[]>();
  private readonly data: MarkowaData;

  constructor(data: MarkowaData) {
    this.data = data;

    for (const a of data.addresses || []) {
      const key = `${Math.floor(a.x / this.addrCellSize)},${Math.floor(a.z / this.addrCellSize)}`;
      let list = this.addrGrid.get(key);
      if (!list) {
        list = [];
        this.addrGrid.set(key, list);
      }
      list.push(a);
    }

    for (const r of data.roads) {
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1];
        const [bx, bz] = r.p[i];
        const item: RoadSegmentItem = { ax, az, bx, bz, k: r.k };
        const x0 = Math.floor((Math.min(ax, bx) - 25) / this.cellSize);
        const x1 = Math.floor((Math.max(ax, bx) + 25) / this.cellSize);
        const z0 = Math.floor((Math.min(az, bz) - 25) / this.cellSize);
        const z1 = Math.floor((Math.max(az, bz) + 25) / this.cellSize);
        for (let gx = x0; gx <= x1; gx++) {
          for (let gz = z0; gz <= z1; gz++) {
            const key = `${gx},${gz}`;
            let list = this.roadGrid.get(key);
            if (!list) {
              list = [];
              this.roadGrid.set(key, list);
            }
            list.push(item);
          }
        }
      }
    }
  }

  public resolveLocation(x: number, z: number): LocationPlaque {
    // 1. Nearest hamlet (część wsi / przysiółek)
    let hamlet = 'Centrum Markowej';
    let bestHDist = Infinity;
    for (const h of this.data.hamlets || []) {
      const d = Math.hypot(x - h.x, z - h.z);
      if (d < bestHDist) {
        bestHDist = d;
        hamlet = h.name;
      }
    }

    // 2. Nearest Place or Landmark within 120m for rich context
    let nearPlaceLabel = '';
    let bestPDist = 120;
    for (const p of this.data.places || []) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < bestPDist) {
        bestPDist = d;
        nearPlaceLabel = p.name.split('(')[0].trim();
      }
    }

    // 3. Nearest road segment
    const gx = Math.floor(x / this.cellSize);
    const gz = Math.floor(z / this.cellSize);
    let bestKind: RoadKind | 'offroad' = 'offroad';
    let bestDistSq = 22 * 22;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = this.roadGrid.get(`${gx + dx},${gz + dz}`);
        if (!list) continue;
        for (const seg of list) {
          const dSq = distSqToSegment(x, z, seg.ax, seg.az, seg.bx, seg.bz);
          // Slight priority for main & local roads over paths when overlapping
          const weighted =
            seg.k === 'main' ? dSq * 0.72 : seg.k === 'local' ? dSq * 0.85 : dSq;
          if (weighted < bestDistSq) {
            const thresh =
              seg.k === 'main'
                ? 14
                : seg.k === 'local'
                ? 12
                : seg.k === 'service'
                ? 10
                : 9;
            if (dSq <= thresh * thresh) {
              bestDistSq = weighted;
              bestKind = seg.k;
            }
          }
        }
      }
    }

    let roadTitle = `Część wsi: ${hamlet}`;
    if (bestKind === 'main') {
      roadTitle = 'Droga Główna (DW 881)';
    } else if (bestKind === 'local') {
      roadTitle =
        nearPlaceLabel && bestPDist <= 85
          ? `Droga boczna — przy: ${nearPlaceLabel}`
          : `Droga boczna — ${hamlet}`;
    } else if (bestKind === 'service') {
      roadTitle = `Droga dojazdowa — ${hamlet}`;
    } else if (bestKind === 'path') {
      roadTitle = `Droga polna / ścieżka — ${hamlet}`;
    }

    // 4. Nearest real Markowa house number anchor (O(1) spatial hash over ~1500+ PRG points)
    let detailLine = 'Markowa • 37-120 (pow. łańcucki)';
    let bestAddrDistSq = 240 * 240;
    let bestAddrNum = '';
    let bestAddrName = '';

    const agx = Math.floor(x / this.addrCellSize);
    const agz = Math.floor(z / this.addrCellSize);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const list = this.addrGrid.get(`${agx + dx},${agz + dz}`);
        if (!list) continue;
        for (const a of list) {
          const dSq = (x - a.x) * (x - a.x) + (z - a.z) * (z - a.z);
          if (dSq < bestAddrDistSq) {
            bestAddrDistSq = dSq;
            bestAddrNum = a.num;
            bestAddrName = a.label || '';
          }
        }
      }
    }

    if (bestAddrNum) {
      detailLine = bestAddrName
        ? `okolice nr ${bestAddrNum} • ${bestAddrName.split('(')[0].trim()}`
        : `Markowa, okolice nr ${bestAddrNum}`;
    } else if (nearPlaceLabel) {
      detailLine = `w pobliżu: ${nearPlaceLabel}`;
    }

    return {
      hamlet,
      roadTitle,
      detailLine,
      roadType: bestKind,
    };
  }
}
