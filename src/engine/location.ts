import { AddressAnchor, LocationPlaque, MarkowaData, RoadKind } from '../types';

function distSqToSeg(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  if (l2 < 1e-6) return (px - ax) ** 2 + (pz - az) ** 2;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
  const cx = ax + t * dx, cz = az + t * dz;
  return (px - cx) ** 2 + (pz - cz) ** 2;
}

export class LocationResolver {
  private readonly cellSize = 55;
  private readonly roadGrid = new Map<string, { ax: number; az: number; bx: number; bz: number; k: RoadKind }[]>();
  private readonly addrGrid = new Map<string, AddressAnchor[]>();
  private readonly data: MarkowaData;

  constructor(data: MarkowaData) {
    this.data = data;
    for (const r of data.roads) {
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1], [bx, bz] = r.p[i];
        for (let gx = Math.floor((Math.min(ax, bx) - 12) / this.cellSize); gx <= Math.floor((Math.max(ax, bx) + 12) / this.cellSize); gx++) {
          for (let gz = Math.floor((Math.min(az, bz) - 12) / this.cellSize); gz <= Math.floor((Math.max(az, bz) + 12) / this.cellSize); gz++) {
            const key = `${gx},${gz}`;
            let list = this.roadGrid.get(key);
            if (!list) { list = []; this.roadGrid.set(key, list); }
            list.push({ ax, az, bx, bz, k: r.k });
          }
        }
      }
    }
    for (const a of data.addresses || []) {
      const key = `${Math.floor(a.x / 120)},${Math.floor(a.z / 120)}`;
      let list = this.addrGrid.get(key);
      if (!list) { list = []; this.addrGrid.set(key, list); }
      list.push(a);
    }
  }

  public resolve(x: number, z: number): LocationPlaque {
    let hamlet = 'Centrum';
    if (this.data.hamlets && this.data.hamlets.length > 0) {
      let bestD2 = Infinity;
      for (const h of this.data.hamlets) {
        const d2 = (h.x - x) ** 2 + (h.z - z) ** 2;
        if (d2 < bestD2) { bestD2 = d2; hamlet = h.name; }
      }
    }

    let bestRoad: RoadKind | 'offroad' = 'offroad';
    let bestD2 = 16 * 16;
    const rgx = Math.floor(x / this.cellSize), rgz = Math.floor(z / this.cellSize);
    for (let ix = rgx - 1; ix <= rgx + 1; ix++) {
      for (let iz = rgz - 1; iz <= rgz + 1; iz++) {
        const segs = this.roadGrid.get(`${ix},${iz}`);
        if (!segs) continue;
        for (const s of segs) {
          const d2 = distSqToSeg(x, z, s.ax, s.az, s.bx, s.bz);
          if (d2 < bestD2) { bestD2 = d2; bestRoad = s.k; }
        }
      }
    }

    const roadTitle =
      bestRoad === 'main' ? 'Droga Główna (DW 881)' :
      bestRoad === 'local' ? 'Droga lokalna' :
      bestRoad === 'service' ? 'Droga dojazdowa' :
      bestRoad === 'path' ? 'Ścieżka / alejka' : `Część wsi: ${hamlet}`;

    let bestAddr: AddressAnchor | null = null;
    let bestAD2 = 130 * 130;
    const agx = Math.floor(x / 120), agz = Math.floor(z / 120);
    for (let ix = agx - 1; ix <= agx + 1; ix++) {
      for (let iz = agz - 1; iz <= agz + 1; iz++) {
        const list = this.addrGrid.get(`${ix},${iz}`);
        if (!list) continue;
        for (const a of list) {
          const d2 = (a.x - x) ** 2 + (a.z - z) ** 2;
          if (d2 < bestAD2) { bestAD2 = d2; bestAddr = a; }
        }
      }
    }
    const detailLine = bestAddr
      ? `Markowa, okolice nr ${bestAddr.num}${bestAddr.label ? ` • ${bestAddr.label}` : ''}`
      : 'Markowa • 37-120';
    return { hamlet, roadTitle, detailLine, roadType: bestRoad };
  }
}
