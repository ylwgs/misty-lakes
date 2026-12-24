export interface LocationDef {
  id: string;
  jp: string;
  ru: string;
  line: string;
  x: number;
  z: number;
  radius: number;
  palette: string;
}

export interface PierDef {
  id: string;
  x: number;
  z: number;
  length: number;
  width: number;
  yaw: number;
}

export interface BoatDef {
  id: string;
  x: number;
  z: number;
  yaw: number;
  pierId: string;
}

export interface BridgeDef {
  id: string;
  x: number;
  z: number;
  yaw: number;
  length: number;
  width: number;
  color: string;
}

export interface ViewpointDef {
  id: string;
  name: string;
  x: number;
  z: number;
  yaw: number;
}

export interface WorldLayout {
  worldSize: number;
  heightmapSize: number;
  waterLevel: number;
  spawn: { x: number; y: number; z: number; yaw: number };
  locations: LocationDef[];
  piers: PierDef[];
  boats: BoatDef[];
  bridges: BridgeDef[];
  bell: { x: number; z: number; radius: number };
  campfire: { x: number; z: number };
  waterfall: { x: number; y: number; z: number; width: number; height: number };
  shrineIsland: { x: number; z: number };
  sacredCedar: { x: number; z: number };
  viewpoints: ViewpointDef[];
}

export type TreeKind = 'cryptomeria' | 'pine' | 'maple' | 'sakura' | 'willow' | 'bamboo' | 'cedar';

export interface TreeObj {
  kind: TreeKind;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
}

export interface RockObj {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotY: number;
}

export interface LanternObj {
  x: number;
  y: number;
  z: number;
}

export interface ToriiObj {
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  inWater: boolean;
}

export interface HouseObj {
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  kind: 'house' | 'teahouse' | 'shrine';
}

export interface LotusPadObj {
  x: number;
  z: number;
  scale: number;
  hasFlower: boolean;
}

export interface WorldObjects {
  trees: TreeObj[];
  rocks: RockObj[];
  lanterns: LanternObj[];
  toriiGates: ToriiObj[];
  houses: HouseObj[];
  lotusPads: LotusPadObj[];
}

export interface FishSpecies {
  id: string;
  jp: string;
  ru: string;
  minKg: number;
  maxKg: number;
  minCm: number;
  maxCm: number;
  rarity: string;
  zones: string[];
  time: 'any' | 'dawn' | 'day' | 'dusk' | 'night';
  weather: 'any' | 'clear' | 'mist' | 'rain';
  color: string;
}

export interface FishDatabase {
  species: FishSpecies[];
}

export type WeatherMode = 'clear' | 'mist' | 'rain';
