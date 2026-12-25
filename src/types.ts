export type TimeOfDay = 'morning' | 'afternoon' | 'sunset' | 'night';

export type WeatherType = 'clear' | 'mist' | 'rain' | 'autumn';

export type TravelMode = 'walk' | 'bike' | 'drone' | 'car';

export type RoadKind = 'main' | 'local' | 'service' | 'path';

export type RoofShape = 'gable' | 'hipped' | 'flat' | 'shed' | 'pyramidal';

export type PlaceCategory = 'school' | 'bakery' | 'shop' | 'service';

export type PlaceStyle =
  | 'school-main'
  | 'school-branch'
  | 'bakery'
  | 'supermarket-yellow'
  | 'supermarket-green'
  | 'retail-strip'
  | 'shop-local'
  | 'shop-gs'
  | 'post'
  | 'pharmacy'
  | 'bank'
  | 'fuel'
  | 'fire';

export interface HamletData {
  name: string;
  x: number;
  z: number;
}

export interface PlaceData {
  id: string;
  name: string;
  address: string;
  hamlet: string;
  category: PlaceCategory;
  style: PlaceStyle;
  x: number;
  z: number;
  spawnOffset: [number, number];
  desc: string;
}

export interface AddressAnchor {
  x: number;
  z: number;
  num: string;
  label?: string;
}

export interface CrossingData {
  x: number;
  z: number;
  marked?: boolean;
}

export interface FenceData {
  p: [number, number][];
  k: 'fence' | 'wall' | 'hedge';
}

export interface BuildingData {
  p: [number, number][];
  h: number;
  t: string;
  rh?: number;
  rf?: RoofShape;
  lv?: number;
  lod2?: 1;
  rc?: number;
}

export interface RoadData {
  p: [number, number][];
  k: RoadKind;
  w: number;
  n?: string;
}

export interface WaterwayData {
  p: [number, number][];
  w: number;
  n?: string;
}

export interface LanduseData {
  p: [number, number][];
  k: string;
}

export interface LandmarkData {
  id: string;
  name: string;
  era: string;
  category: string;
  x: number;
  z: number;
  spawnOffset: [number, number];
  shortDesc: string;
  fullHistory: string;
}

export interface ElevationGrid {
  cols: number;
  rows: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minElev: number;
  maxElev: number;
  values: number[];
  demUrl?: string;
  demCols?: number;
  demRows?: number;
  demScale?: number;
}

export interface MarkowaMeta {
  name: string;
  region: string;
  lat0: number;
  lon0: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minElev: number;
  maxElev: number;
  stats: {
    buildings: number;
    roads: number;
    waterways: number;
    landuses: number;
    trees: number;
    boundaryPoints: number;
    lod2Matched?: number;
    sidewalks?: number;
    crossings?: number;
    fences?: number;
    addresses?: number;
    lod2Meshes?: number;
  };
}

export interface MarkowaData {
  meta: MarkowaMeta;
  boundary: [number, number][];
  elevation: ElevationGrid;
  landuses: LanduseData[];
  waterways: WaterwayData[];
  roads: RoadData[];
  buildings: BuildingData[];
  trees: [number, number, number, number][]; // [x, z, species, scale]
  landmarks: LandmarkData[];
  hamlets?: HamletData[];
  places?: PlaceData[];
  addresses?: AddressAnchor[];
  sidewalks?: { p: [number, number][]; w: number }[];
  crossings?: CrossingData[];
  fences?: FenceData[];
  hdOrtho?: {
    minX: number;
    minZ: number;
    tileSize: number;
    cols: number;
    rows: number;
  };
}
