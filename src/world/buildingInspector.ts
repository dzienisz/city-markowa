import * as THREE from 'three';
import { BuildingData, LandmarkData, MarkowaData, PlaceData } from '../types';
import { LocationResolver } from './locationResolver';
import { pointInPolygon, TerrainSystem } from './terrain';

export interface InspectedEntity {
  kind: 'landmark' | 'place' | 'building';
  id: string;
  title: string;
  subtitle: string;
  hamlet: string;
  categoryLabel: string;
  worldX: number;
  worldZ: number;
  spawnX: number;
  spawnZ: number;
  heightMeters?: number;
  areaM2?: number;
  levels?: number;
  roofLabel?: string;
  isLod2?: boolean;
  elevationMeters: number;
  description?: string;
  landmark?: LandmarkData;
  place?: PlaceData;
}

interface IndexedBuilding {
  b: BuildingData;
  cx: number;
  cz: number;
  area: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const BUILDING_TYPE_LABELS: Record<string, string> = {
  house: 'Dom mieszkalny',
  detached: 'Dom jednorodzinny',
  residential: 'Budynek mieszkalny',
  presbytery: 'Plebania',
  farm_auxiliary: 'Budynek gospodarczy',
  outbuilding: 'Budynek gospodarczy',
  barn: 'Stodoła',
  stable: 'Stajnia / obora',
  garage: 'Garaż',
  shed: 'Szopa / wiata',
  roof: 'Zadaszenie / wiata',
  school: 'Budynek szkolny',
  kindergarten: 'Przedszkole',
  church: 'Świątynia',
  chapel: 'Kaplica',
  commercial: 'Obiekt usługowo-handlowy',
  retail: 'Pawilon handlowy',
  service: 'Budynek usługowy',
  public: 'Budynek użyteczności publicznej',
  yes: 'Budynek mieszkalno-gospodarczy',
};

const ROOF_SHAPE_LABELS: Record<string, string> = {
  gable: 'Dwuspadowy',
  hipped: 'Czterospadowy',
  flat: 'Płaski',
  shed: 'Jednospadowy',
  pyramidal: 'Namiotowy',
};

function polygonAreaAndCentroid(poly: [number, number][]): {
  area: number;
  cx: number;
  cz: number;
} {
  let area2 = 0;
  let cx = 0;
  let cz = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const x0 = poly[j][0];
    const z0 = poly[j][1];
    const x1 = poly[i][0];
    const z1 = poly[i][1];
    const cross = x0 * z1 - x1 * z0;
    area2 += cross;
    cx += (x0 + x1) * cross;
    cz += (z0 + z1) * cross;
  }
  const area = Math.abs(area2) * 0.5;
  if (Math.abs(area2) < 1e-4) {
    let sx = 0;
    let sz = 0;
    for (const [px, pz] of poly) {
      sx += px;
      sz += pz;
    }
    return {
      area,
      cx: sx / Math.max(1, poly.length),
      cz: sz / Math.max(1, poly.length),
    };
  }
  return {
    area,
    cx: cx / (3 * area2),
    cz: cz / (3 * area2),
  };
}

export class BuildingInspector {
  public readonly selectionGroup = new THREE.Group();
  private readonly data: MarkowaData;
  private readonly terrain: TerrainSystem;
  private readonly locationResolver: LocationResolver;
  private readonly cellSize = 40;
  private readonly grid = new Map<string, IndexedBuilding[]>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private activeOutline: THREE.LineLoop | null = null;
  private readonly outlineMat = new THREE.LineBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.96,
    depthTest: true,
  });

  constructor(
    data: MarkowaData,
    terrain: TerrainSystem,
    locationResolver: LocationResolver
  ) {
    this.data = data;
    this.terrain = terrain;
    this.locationResolver = locationResolver;

    for (const b of data.buildings) {
      if (b.p.length < 3) continue;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const [px, pz] of b.p) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
      const { area, cx, cz } = polygonAreaAndCentroid(b.p);
      const item: IndexedBuilding = { b, cx, cz, area, minX, maxX, minZ, maxZ };
      const x0 = Math.floor(minX / this.cellSize);
      const x1 = Math.floor(maxX / this.cellSize);
      const z0 = Math.floor(minZ / this.cellSize);
      const z1 = Math.floor(maxZ / this.cellSize);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gz = z0; gz <= z1; gz++) {
          const key = `${gx},${gz}`;
          let arr = this.grid.get(key);
          if (!arr) {
            arr = [];
            this.grid.set(key, arr);
          }
          arr.push(item);
        }
      }
    }
  }

  private findNearestPrgAddress(x: number, z: number, maxDist = 28): string | null {
    const addrs = this.data.addresses;
    if (!addrs || addrs.length === 0) return null;
    let bestD2 = maxDist * maxDist;
    let bestNum: string | null = null;
    for (let i = 0; i < addrs.length; i++) {
      const a = addrs[i];
      const dx = a.x - x;
      const dz = a.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestNum = a.num;
      }
    }
    return bestNum ? `Markowa ${bestNum}` : null;
  }

  private findBuildingAt(x: number, z: number): IndexedBuilding | null {
    const gx = Math.floor(x / this.cellSize);
    const gz = Math.floor(z / this.cellSize);
    const seen = new Set<IndexedBuilding>();
    let bestCentroid: IndexedBuilding | null = null;
    let bestCentroidD2 = 11 * 11;

    for (let ix = gx - 1; ix <= gx + 1; ix++) {
      for (let iz = gz - 1; iz <= gz + 1; iz++) {
        const list = this.grid.get(`${ix},${iz}`);
        if (!list) continue;
        for (const item of list) {
          if (seen.has(item)) continue;
          seen.add(item);
          if (
            x >= item.minX - 1.5 &&
            x <= item.maxX + 1.5 &&
            z >= item.minZ - 1.5 &&
            z <= item.maxZ + 1.5
          ) {
            if (pointInPolygon(x, z, item.b.p)) {
              return item;
            }
          }
          const d2 = (item.cx - x) ** 2 + (item.cz - z) ** 2;
          if (d2 < bestCentroidD2) {
            bestCentroidD2 = d2;
            bestCentroid = item;
          }
        }
      }
    }
    return bestCentroid;
  }

  private drawPolygonOutline(poly: [number, number][]): void {
    this.clearOutline();
    const pts: THREE.Vector3[] = [];
    for (const [px, pz] of poly) {
      pts.push(new THREE.Vector3(px, this.terrain.getHeightAt(px, pz) + 0.42, pz));
    }
    const geom = new THREE.BufferGeometry().setFromPoints(pts);
    this.activeOutline = new THREE.LineLoop(geom, this.outlineMat);
    this.selectionGroup.add(this.activeOutline);
  }

  private drawCircleOutline(cx: number, cz: number, radius: number): void {
    const pts: [number, number][] = [];
    const segs = 32;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push([cx + Math.cos(a) * radius, cz + Math.sin(a) * radius]);
    }
    this.drawPolygonOutline(pts);
  }

  private clearOutline(): void {
    if (this.activeOutline) {
      this.activeOutline.geometry.dispose();
      this.selectionGroup.remove(this.activeOutline);
      this.activeOutline = null;
    }
  }

  public clearSelection(): void {
    this.clearOutline();
  }

  public pick(
    ndcX: number,
    ndcY: number,
    camera: THREE.PerspectiveCamera,
    targets: THREE.Object3D[]
  ): InspectedEntity | null {
    this.pointer.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.pointer, camera);

    const hits = this.raycaster.intersectObjects(targets, true);
    if (hits.length === 0) {
      this.clearSelection();
      return null;
    }

    const pt = hits[0].point;

    // 1. Check major historic landmarks first (24m radius)
    let bestLm: LandmarkData | null = null;
    let bestLmDist = 24;
    for (const lm of this.data.landmarks) {
      const d = Math.hypot(lm.x - pt.x, lm.z - pt.z);
      if (d < bestLmDist) {
        bestLmDist = d;
        bestLm = lm;
      }
    }
    if (bestLm) {
      this.drawCircleOutline(bestLm.x, bestLm.z, 18);
      const loc = this.locationResolver.resolveLocation(bestLm.x, bestLm.z);
      return {
        kind: 'landmark',
        id: bestLm.id,
        title: bestLm.name,
        subtitle: bestLm.era,
        hamlet: loc.hamlet,
        categoryLabel: bestLm.category,
        worldX: bestLm.x,
        worldZ: bestLm.z,
        spawnX: bestLm.x + bestLm.spawnOffset[0],
        spawnZ: bestLm.z + bestLm.spawnOffset[1],
        elevationMeters: Math.round(this.terrain.getAltitudeMeters(bestLm.x, bestLm.z)),
        description: bestLm.shortDesc,
        landmark: bestLm,
      };
    }

    // 2. Check named places (schools, bakeries, shops, services) within 18m
    let bestPlace: PlaceData | null = null;
    let bestPlaceDist = 18;
    for (const pl of this.data.places || []) {
      const d = Math.hypot(pl.x - pt.x, pl.z - pt.z);
      if (d < bestPlaceDist) {
        bestPlaceDist = d;
        bestPlace = pl;
      }
    }
    if (bestPlace) {
      this.drawCircleOutline(bestPlace.x, bestPlace.z, 11);
      const catLabel =
        bestPlace.category === 'school'
          ? 'Szkoła'
          : bestPlace.category === 'bakery'
            ? 'Piekarnia'
            : bestPlace.category === 'shop'
              ? 'Sklep'
              : 'Usługi';
      return {
        kind: 'place',
        id: bestPlace.id,
        title: bestPlace.name,
        subtitle: bestPlace.address,
        hamlet: bestPlace.hamlet,
        categoryLabel: catLabel,
        worldX: bestPlace.x,
        worldZ: bestPlace.z,
        spawnX: bestPlace.x + bestPlace.spawnOffset[0],
        spawnZ: bestPlace.z + bestPlace.spawnOffset[1],
        elevationMeters: Math.round(this.terrain.getAltitudeMeters(bestPlace.x, bestPlace.z)),
        description: bestPlace.desc,
        place: bestPlace,
      };
    }

    // 3. Exact building footprint hit in Markowa
    const found = this.findBuildingAt(pt.x, pt.z);
    if (!found) {
      this.clearSelection();
      return null;
    }

    this.drawPolygonOutline(found.b.p);
    const prg = this.findNearestPrgAddress(found.cx, found.cz);
    const loc = this.locationResolver.resolveLocation(found.cx, found.cz);
    const typeLabel = BUILDING_TYPE_LABELS[found.b.t] || 'Budynek';
    const roofBase = ROOF_SHAPE_LABELS[found.b.rf || 'gable'] || 'Skośny';
    const roofLabel = found.b.lod2 === 1 ? `${roofBase} (LoD2 3D)` : roofBase;
    const totalH = Math.round((found.b.h + (found.b.rh ?? 1.6)) * 10) / 10;
    const levels = found.b.lv ?? (found.b.h >= 6.2 ? 2 : 1);

    // Spawn slightly outside longest edge so user looks nicely at the building
    const dx = found.cx - pt.x;
    const dz = found.cz - pt.z;
    const dLen = Math.hypot(dx, dz) || 1;
    const spawnDist = Math.max(9.0, Math.sqrt(found.area) * 0.72 + 4.5);

    return {
      kind: 'building',
      id: `b-${Math.round(found.cx)}-${Math.round(found.cz)}`,
      title: prg ?? typeLabel,
      subtitle: prg ? typeLabel : loc.roadTitle,
      hamlet: loc.hamlet,
      categoryLabel: found.b.lod2 === 1 ? 'GUGiK LoD2 3D' : 'Zabudowa Markowej',
      worldX: found.cx,
      worldZ: found.cz,
      spawnX: found.cx - (dx / dLen) * spawnDist,
      spawnZ: found.cz - (dz / dLen) * spawnDist,
      heightMeters: totalH,
      areaM2: Math.round(found.area),
      levels,
      roofLabel,
      isLod2: found.b.lod2 === 1,
      elevationMeters: Math.round(this.terrain.getAltitudeMeters(found.cx, found.cz)),
    };
  }
}
