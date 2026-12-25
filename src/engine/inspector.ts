import * as THREE from 'three';
import {
  AddressAnchor,
  BuildingData,
  InspectedEntity,
  LandmarkData,
  MarkowaData,
  PlaceData,
} from '../types';
import { LocationResolver } from './location';
import { pointInPolygon, TerrainEngine } from './terrain';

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
  private readonly terrain: TerrainEngine;
  private readonly locationResolver: LocationResolver;

  private readonly bldCellSize = 40;
  private readonly bldGrid = new Map<string, IndexedBuilding[]>();
  private readonly addrCellSize = 48;
  private readonly addrGrid = new Map<string, AddressAnchor[]>();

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
    terrain: TerrainEngine,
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
      const x0 = Math.floor(minX / this.bldCellSize);
      const x1 = Math.floor(maxX / this.bldCellSize);
      const z0 = Math.floor(minZ / this.bldCellSize);
      const z1 = Math.floor(maxZ / this.bldCellSize);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gz = z0; gz <= z1; gz++) {
          const key = `${gx},${gz}`;
          let arr = this.bldGrid.get(key);
          if (!arr) {
            arr = [];
            this.bldGrid.set(key, arr);
          }
          arr.push(item);
        }
      }
    }

    for (const a of data.addresses ?? []) {
      const key = `${Math.floor(a.x / this.addrCellSize)},${Math.floor(a.z / this.addrCellSize)}`;
      let arr = this.addrGrid.get(key);
      if (!arr) {
        arr = [];
        this.addrGrid.set(key, arr);
      }
      arr.push(a);
    }
  }

  private findNearestPrgAddress(x: number, z: number, maxDist = 30): string | null {
    const gx = Math.floor(x / this.addrCellSize);
    const gz = Math.floor(z / this.addrCellSize);
    const r = Math.ceil(maxDist / this.addrCellSize);
    let bestD2 = maxDist * maxDist;
    let bestNum: string | null = null;

    for (let ix = gx - r; ix <= gx + r; ix++) {
      for (let iz = gz - r; iz <= gz + r; iz++) {
        const list = this.addrGrid.get(`${ix},${iz}`);
        if (!list) continue;
        for (const a of list) {
          const dx = a.x - x;
          const dz = a.z - z;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestNum = a.num;
          }
        }
      }
    }
    return bestNum ? `Markowa ${bestNum}` : null;
  }

  private findBuildingAt(x: number, z: number): IndexedBuilding | null {
    const gx = Math.floor(x / this.bldCellSize);
    const gz = Math.floor(z / this.bldCellSize);
    const seen = new Set<IndexedBuilding>();
    let bestCentroid: IndexedBuilding | null = null;
    let bestCentroidD2 = 11 * 11;

    for (let ix = gx - 1; ix <= gx + 1; ix++) {
      for (let iz = gz - 1; iz <= gz + 1; iz++) {
        const list = this.bldGrid.get(`${ix},${iz}`);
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
    this.clearSelection();
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < poly.length; i++) {
      const [ax, az] = poly[i];
      const [bx, bz] = poly[(i + 1) % poly.length];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 3.2));
      for (let s = 0; s < steps; s++) {
        const px = ax + ((bx - ax) * s) / steps;
        const pz = az + ((bz - az) * s) / steps;
        pts.push(new THREE.Vector3(px, this.terrain.getHeightAt(px, pz) + 0.45, pz));
      }
    }
    const geom = new THREE.BufferGeometry().setFromPoints(pts);
    this.activeOutline = new THREE.LineLoop(geom, this.outlineMat);
    this.activeOutline.renderOrder = 5;
    this.selectionGroup.add(this.activeOutline);
  }

  private drawCircleOutline(cx: number, cz: number, radius: number): void {
    const pts: [number, number][] = [];
    const segs = 36;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push([cx + Math.cos(a) * radius, cz + Math.sin(a) * radius]);
    }
    this.drawPolygonOutline(pts);
  }

  public clearSelection(): void {
    if (this.activeOutline) {
      this.activeOutline.geometry.dispose();
      this.selectionGroup.remove(this.activeOutline);
      this.activeOutline = null;
    }
  }

  private buildLandmarkEntity(lm: LandmarkData): InspectedEntity {
    this.drawCircleOutline(lm.x, lm.z, 18);
    const loc = this.locationResolver.resolve(lm.x, lm.z);
    return {
      kind: 'landmark',
      id: lm.id,
      title: lm.name,
      subtitle: lm.era,
      hamlet: loc.hamlet,
      categoryLabel: lm.category,
      worldX: lm.x,
      worldZ: lm.z,
      viewDist: 115,
      spawnX: lm.x + lm.spawnOffset[0],
      spawnZ: lm.z + lm.spawnOffset[1],
      elevationMeters: Math.round(this.terrain.getAltitudeMeters(lm.x, lm.z)),
      description: lm.shortDesc,
      landmark: lm,
    };
  }

  private buildPlaceEntity(pl: PlaceData): InspectedEntity {
    this.drawCircleOutline(pl.x, pl.z, 11);
    const catLabel =
      pl.category === 'school'
        ? 'Szkoła'
        : pl.category === 'bakery'
          ? 'Piekarnia'
          : pl.category === 'shop'
            ? 'Sklep'
            : 'Usługi';
    return {
      kind: 'place',
      id: pl.id,
      title: pl.name,
      subtitle: pl.address,
      hamlet: pl.hamlet,
      categoryLabel: catLabel,
      worldX: pl.x,
      worldZ: pl.z,
      viewDist: 72,
      spawnX: pl.x + pl.spawnOffset[0],
      spawnZ: pl.z + pl.spawnOffset[1],
      elevationMeters: Math.round(this.terrain.getAltitudeMeters(pl.x, pl.z)),
      description: pl.desc,
      place: pl,
    };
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

    const hit = hits[0];
    const pt = hit.point;

    // Check explicit landmarkId / placeId metadata if present on clicked mesh chain
    let obj: THREE.Object3D | null = hit.object;
    while (obj) {
      const lmId = obj.userData?.landmarkId as string | undefined;
      if (lmId) {
        const lm = this.data.landmarks.find((item) => item.id === lmId);
        if (lm) return this.buildLandmarkEntity(lm);
      }
      const plId = obj.userData?.placeId as string | undefined;
      if (plId) {
        const pl = (this.data.places ?? []).find((item) => item.id === plId);
        if (pl) return this.buildPlaceEntity(pl);
      }
      obj = obj.parent;
    }

    // 1. Check major historic landmarks (24m radius)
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
      return this.buildLandmarkEntity(bestLm);
    }

    // 2. Check named places (18m radius)
    let bestPlace: PlaceData | null = null;
    let bestPlaceDist = 18;
    for (const pl of this.data.places ?? []) {
      const d = Math.hypot(pl.x - pt.x, pl.z - pt.z);
      if (d < bestPlaceDist) {
        bestPlaceDist = d;
        bestPlace = pl;
      }
    }
    if (bestPlace) {
      return this.buildPlaceEntity(bestPlace);
    }

    // 3. Exact building footprint hit in Markowa
    const found = this.findBuildingAt(pt.x, pt.z);
    if (!found) {
      this.clearSelection();
      return null;
    }

    this.drawPolygonOutline(found.b.p);
    const prg = this.findNearestPrgAddress(found.cx, found.cz);
    const loc = this.locationResolver.resolve(found.cx, found.cz);
    const typeLabel = BUILDING_TYPE_LABELS[found.b.t] || 'Budynek';
    const roofKey = found.b.rf ?? 'gable';
    const roofBase = ROOF_SHAPE_LABELS[roofKey] || 'Dwuspadowy';
    const roofLabel = found.b.lod2 === 1 ? `${roofBase} (LoD2 3D)` : roofBase;
    const roofRise = roofKey === 'flat' ? 0 : (found.b.rh ?? 1.6);
    const totalH = Math.round((found.b.h + roofRise) * 10) / 10;
    const levels = found.b.lv ?? (found.b.h >= 6.2 ? 2 : 1);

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
      viewDist: Math.max(48, Math.sqrt(found.area) * 3.8),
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
