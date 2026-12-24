import fs from 'node:fs';
import path from 'node:path';

const WORLD_DIR = path.resolve(import.meta.dirname, '..', 'public', 'world');
const OBJ_DIR = path.join(WORLD_DIR, 'objects');
fs.mkdirSync(OBJ_DIR, { recursive: true });

// Детерминированный генератор (ни одного Math.random())
function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Простой детерминированный value noise + fbm
function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x, z, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += (noise2(x * freq, z * freq) * 2 - 1) * amp;
    freq *= 2.02;
    amp *= 0.5;
  }
  return sum;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

const SIZE = 256;
const WORLD_SPAN = 1000;
const HALF = WORLD_SPAN / 2;

function computeHeight(x, z) {
  // Базовые холмы долины
  let h = 4.2 + fbm(x * 0.0045, z * 0.0045, 4) * 9.5 + fbm(x * 0.015, z * 0.015, 2) * 1.8;

  // Кольцо гор по периметру (естественные границы без невидимых стен)
  const r = Math.hypot(x, z + 30);
  const ring = smoothstep(235, 470, r);
  const mountainNoise = (fbm(x * 0.007 + 3.1, z * 0.007 - 1.7, 4) * 0.5 + 0.72);
  h += ring * ring * (95 + mountainNoise * 78);

  // Пик Вершина (север)
  const dPeak = Math.hypot(x + 20, z + 335);
  h += Math.exp(-(dPeak * dPeak) / (2 * 65 * 65)) * 58;

  // Хребет для Тысячи ворот (северо-запад)
  const dRidge = Math.hypot(x + 135, z + 245);
  h += Math.exp(-(dRidge * dRidge) / (2 * 60 * 60)) * 34;

  // Уступ для водопада (северо-восток)
  const dCliff = Math.hypot(x - 148, z + 198);
  h += Math.exp(-(dCliff * dCliff) / (2 * 45 * 45)) * 28;

  // Зеркальное озеро (центр)
  const lakeDx = (x) / 108;
  const lakeDz = (z + 68) / 106;
  const lakeWarp = fbm(x * 0.012, z * 0.012, 2) * 0.16;
  const lakeDist = Math.hypot(lakeDx, lakeDz) + lakeWarp;
  const lakeMask = 1 - smoothstep(0.68, 1.06, lakeDist);
  h = h * (1 - lakeMask) + (-4.6 + lakeDist * 2.2) * lakeMask;

  // Святилище-островок посреди Зеркального озера
  const dIsland = Math.hypot(x - 2, z + 86);
  const islandMask = 1 - smoothstep(9, 20, dIsland);
  h = h * (1 - islandMask) + 2.4 * islandMask;

  // Лотосовый пруд (запад)
  const dLotus = Math.hypot((x + 168) / 40, (z + 72) / 34);
  const lotusMask = 1 - smoothstep(0.55, 1.05, dLotus);
  h = h * (1 - lotusMask) + (-1.3) * lotusMask;

  // Затон у Кленового ущелья / река от водопада к озеру
  const riverX = 110 - (z + 175) * -0.15 + Math.sin(z * 0.03) * 14;
  if (z > -188 && z < -20) {
    const dRiver = Math.abs(x - (82 + (z + 60) * -0.35 + Math.sin(z * 0.035) * 12));
    const rMask = 1 - smoothstep(5.5, 15, dRiver);
    const bed = -1.4 + smoothstep(-20, -185, z) * 1.1;
    h = h * (1 - rMask) + Math.min(h, bed) * rMask;
  }
  void riverX;

  // Терраса деревни Кирихама (плоская и уютная у причала)
  const dVillage = Math.hypot((x - 0) / 56, (z - 64) / 34);
  const villageMask = 1 - smoothstep(0.55, 1.08, dVillage);
  h = h * (1 - villageMask) + 2.2 * villageMask;

  // Поляна Долины сакуры (западный берег)
  const dSakura = Math.hypot((x + 128) / 42, (z - 14) / 36);
  const sakuraMask = 1 - smoothstep(0.5, 1.05, dSakura);
  h = h * (1 - sakuraMask) + 3.0 * sakuraMask;

  // Рисовые террасы (ступеньки)
  const dRice = Math.hypot((x - 122) / 46, (z - 102) / 42);
  if (dRice < 1.05) {
    const rm = 1 - smoothstep(0.6, 1.05, dRice);
    const terraceH = 2.0 + Math.floor(Math.max(0, (x - 85) * 0.14 + (z - 70) * 0.08)) * 1.35;
    h = h * (1 - rm) + terraceH * rm;
  }

  // Плавный спуск к воде у стартового причала
  if (Math.abs(x) < 18 && z > 22 && z < 56) {
    const t = smoothstep(34, 52, z);
    const shoreH = -1.8 + t * 4.0;
    const pm = 1 - smoothstep(8, 18, Math.abs(x));
    h = h * (1 - pm) + shoreH * pm;
  }

  // Пологий спуск к Забытому причалу (север)
  const dForgotten = Math.hypot(x - 24, z + 195);
  if (dForgotten < 28) {
    const fm = 1 - smoothstep(10, 28, dForgotten);
    h = h * (1 - fm) + 1.4 * fm;
  }

  return Math.max(-6.5, h);
}

const heights = new Float32Array(SIZE * SIZE);
for (let iz = 0; iz < SIZE; iz++) {
  const z = (iz / (SIZE - 1)) * WORLD_SPAN - HALF;
  for (let ix = 0; ix < SIZE; ix++) {
    const x = (ix / (SIZE - 1)) * WORLD_SPAN - HALF;
    heights[iz * SIZE + ix] = computeHeight(x, z);
  }
}

function sampleHeight(x, z) {
  const u = ((x + HALF) / WORLD_SPAN) * (SIZE - 1);
  const v = ((z + HALF) / WORLD_SPAN) * (SIZE - 1);
  const cx = Math.max(0, Math.min(SIZE - 1.001, u));
  const cz = Math.max(0, Math.min(SIZE - 1.001, v));
  const x0 = Math.floor(cx);
  const z0 = Math.floor(cz);
  const tx = cx - x0;
  const tz = cz - z0;
  const h00 = heights[z0 * SIZE + x0];
  const h10 = heights[z0 * SIZE + x0 + 1];
  const h01 = heights[(z0 + 1) * SIZE + x0];
  const h11 = heights[(z0 + 1) * SIZE + x0 + 1];
  return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
}

fs.writeFileSync(path.join(WORLD_DIR, 'heightmap.bin'), Buffer.from(heights.buffer));

// Локации (12 из ТЗ)
const locations = [
  {
    id: 'kirihama',
    jp: '霧浜',
    ru: 'Деревня Кирихама',
    line: 'Утренний пар над досками причала пахнет кедром и тёплым чаем.',
    x: 0,
    z: 56,
    radius: 46,
    palette: 'dawn',
  },
  {
    id: 'mirror-lake',
    jp: '鏡湖',
    ru: 'Зеркальное озеро',
    line: 'Красная арка стоит в тихой воде, как граница между сном и явью.',
    x: 0,
    z: -62,
    radius: 72,
    palette: 'mist',
  },
  {
    id: 'bamboo',
    jp: '竹林',
    ru: 'Бамбуковая роща',
    line: 'Полые стебли переговариваются с ветром тихим деревянным стуком.',
    x: -88,
    z: 96,
    radius: 42,
    palette: 'emerald',
  },
  {
    id: 'sakura',
    jp: '桜谷',
    ru: 'Долина сакуры',
    line: 'Весна здесь не уходит — бледные лепестки плывут мимо старого моста.',
    x: -128,
    z: 14,
    radius: 46,
    palette: 'spring',
  },
  {
    id: 'maple-gorge',
    jp: '紅葉渓',
    ru: 'Кленовое ущелье',
    line: 'Горная река несёт алые листья под выгнутой дугой красного моста.',
    x: 112,
    z: -42,
    radius: 44,
    palette: 'autumn',
  },
  {
    id: 'waterfall',
    jp: '白糸滝',
    ru: 'Водопад',
    line: 'Водяная пыль холодит лицо, и в лучах солнца вспыхивает тонкая радуга.',
    x: 142,
    z: -168,
    radius: 40,
    palette: 'mist',
  },
  {
    id: 'thousand-gates',
    jp: '千本鳥居',
    ru: 'Тысяча ворот',
    line: 'Каждый шаг вверх сквозь киноварь приближает к тихому гулу колокола.',
    x: -122,
    z: -210,
    radius: 52,
    palette: 'sacred',
  },
  {
    id: 'rice-terraces',
    jp: '棚田',
    ru: 'Рисовые террасы',
    line: 'Зеркальные ступени ловят последнее золото заката.',
    x: 122,
    z: 102,
    radius: 48,
    palette: 'gold',
  },
  {
    id: 'summit',
    jp: '雲峰',
    ru: 'Вершина',
    line: 'Внизу спит море облаков, а вдали дымкой рисуется одинокий пик.',
    x: -20,
    z: -332,
    radius: 44,
    palette: 'clear',
  },
  {
    id: 'lotus-pond',
    jp: '蓮池',
    ru: 'Лотосовый пруд',
    line: 'С наступлением темноты над широкими листьями зажигаются светлячки.',
    x: -168,
    z: -72,
    radius: 42,
    palette: 'night',
  },
  {
    id: 'sacred-cedar',
    jp: '神杉',
    ru: 'Священный кедр',
    line: 'Древний ствол, опоясанный верёвкой симэнава, хранит покой столетий.',
    x: 72,
    z: 162,
    radius: 36,
    palette: 'sacred',
  },
  {
    id: 'forgotten-pier',
    jp: '忘れ桟橋',
    ru: 'Забытый причал',
    line: 'Самый тихий берег долины, где туман гуще, чем память.',
    x: 24,
    z: -195,
    radius: 38,
    palette: 'mist',
  },
];

const layout = {
  worldSize: WORLD_SPAN,
  heightmapSize: SIZE,
  waterLevel: 0,
  spawn: { x: 0, y: 0.72, z: 42.5, yaw: 0 },
  locations,
  piers: [
    { id: 'kirihama-pier', x: 0, z: 36, length: 20, width: 3.6, yaw: 0 },
    { id: 'sakura-pier', x: -96, z: -12, length: 12, width: 3.0, yaw: Math.PI * 0.48 },
    { id: 'forgotten-pier', x: 24, z: -182, length: 14, width: 3.0, yaw: Math.PI },
    { id: 'island-pier', x: 2, z: -69, length: 8, width: 2.8, yaw: Math.PI },
  ],
  boats: [
    { id: 'boat-kirihama', x: -3.2, z: 30.5, yaw: 0.12, pierId: 'kirihama-pier' },
    { id: 'boat-sakura', x: -87.5, z: -16.5, yaw: -1.1, pierId: 'sakura-pier' },
    { id: 'boat-forgotten', x: 28.0, z: -175.0, yaw: 2.85, pierId: 'forgotten-pier' },
  ],
  bridges: [
    { id: 'maple-bridge', x: 88, z: -56, yaw: 0.35, length: 19, width: 3.2, color: '#c43a2a' },
    { id: 'sakura-bridge', x: -118, z: -2, yaw: -0.2, length: 13, width: 2.6, color: '#6b4e38' },
  ],
  bell: { x: -135, z: -245, radius: 4.5 },
  campfire: { x: -9.5, z: 47.5 },
  waterfall: { x: 138, y: 24, z: -172, width: 12, height: 24 },
  shrineIsland: { x: 2, z: -86 },
  sacredCedar: { x: 72, z: 162 },
  viewpoints: [
    { id: 'vp-pier', name: 'Причал на рассвете', x: 0, z: 27.5, yaw: 0 },
    { id: 'vp-summit', name: 'Море облаков', x: -20, z: -325, yaw: 0.05 },
    { id: 'vp-maple', name: 'Красный мост', x: 98, z: -48, yaw: 1.9 },
    { id: 'vp-sakura', name: 'Берег сакуры', x: -122, z: 18, yaw: -1.0 },
  ],
};

fs.writeFileSync(path.join(WORLD_DIR, 'layout.json'), JSON.stringify(layout, null, 2));

// Рыбы (world/fish.json)
const fishData = {
  species: [
    { id: 'carp', jp: '鯉', ru: 'Карп кои', minKg: 1.2, maxKg: 6.8, minCm: 38, maxCm: 78, rarity: 'Обычная', zones: ['mirror-lake', 'kirihama', 'lotus-pond'], time: 'any', weather: 'any', color: '#e06338' },
    { id: 'crucian', jp: '鮒', ru: 'Карась', minKg: 0.3, maxKg: 1.6, minCm: 18, maxCm: 34, rarity: 'Обычная', zones: ['kirihama', 'lotus-pond', 'mirror-lake'], time: 'any', weather: 'any', color: '#9ca88f' },
    { id: 'ayu', jp: '鮎', ru: 'Аю (сладководная)', minKg: 0.15, maxKg: 0.65, minCm: 16, maxCm: 29, rarity: 'Частая', zones: ['maple-gorge', 'waterfall', 'sakura'], time: 'day', weather: 'clear', color: '#8fb49e' },
    { id: 'iwana', jp: '岩魚', ru: 'Ивана', minKg: 0.4, maxKg: 2.1, minCm: 24, maxCm: 48, rarity: 'Редкая', zones: ['waterfall', 'maple-gorge'], time: 'dawn', weather: 'mist', color: '#6b7e86' },
    { id: 'yamame', jp: '山女魚', ru: 'Ямамэ', minKg: 0.35, maxKg: 1.9, minCm: 22, maxCm: 42, rarity: 'Редкая', zones: ['sakura', 'maple-gorge'], time: 'dusk', weather: 'any', color: '#c48f85' },
    { id: 'eel', jp: '鰻', ru: 'Японский угорь', minKg: 0.7, maxKg: 3.4, minCm: 48, maxCm: 92, rarity: 'Редкая', zones: ['lotus-pond', 'forgotten-pier'], time: 'night', weather: 'rain', color: '#394542' },
    { id: 'catfish', jp: '鯰', ru: 'Сом', minKg: 2.4, maxKg: 9.8, minCm: 55, maxCm: 112, rarity: 'Редкая', zones: ['forgotten-pier', 'mirror-lake'], time: 'night', weather: 'any', color: '#4c524b' },
    { id: 'guardian', jp: '湖主', ru: 'Хозяин туманного озера', minKg: 11.0, maxKg: 18.5, minCm: 118, maxCm: 158, rarity: 'Легендарная', zones: ['mirror-lake', 'forgotten-pier'], time: 'dawn', weather: 'mist', color: '#f2c86b' },
  ],
};

fs.writeFileSync(path.join(WORLD_DIR, 'fish.json'), JSON.stringify(fishData, null, 2));

// Объекты мира (детерминированные, без Math.random())
const rng = createRng(202607);
const trees = [];
const rocks = [];
const lanterns = [];
const toriiGates = [];
const houses = [];
const lotusPads = [];

function isNearVillageClear(x, z) {
  return Math.abs(x) < 28 && z > 22 && z < 78;
}

// Деревья по зонам
for (let i = 0; i < 420; i++) {
  const angle = rng() * Math.PI * 2;
  const radius = 58 + rng() * 290;
  const x = Math.cos(angle) * radius;
  const z = Math.sin(angle) * radius - 35;
  const h = sampleHeight(x, z);
  if (h < 1.15 || h > 52) continue;
  if (isNearVillageClear(x, z)) continue;

  let kind = 'cryptomeria';
  const dSakura = Math.hypot(x + 128, z - 14);
  const dMaple = Math.hypot(x - 112, z + 42);
  const dBamboo = Math.hypot(x + 88, z - 96);
  const dLotus = Math.hypot(x + 168, z + 72);

  if (dBamboo < 52) kind = 'bamboo';
  else if (dSakura < 64) kind = 'sakura';
  else if (dMaple < 68) kind = 'maple';
  else if (dLotus < 54 && h < 4.5) kind = 'willow';
  else if (h > 14 && rng() > 0.45) kind = 'pine';
  else if (h < 3.6 && rng() > 0.6) kind = 'willow';
  else if (rng() > 0.72) kind = 'pine';

  trees.push({
    kind,
    x: Number(x.toFixed(2)),
    y: Number(h.toFixed(2)),
    z: Number(z.toFixed(2)),
    rotY: Number((rng() * Math.PI * 2).toFixed(3)),
    scale: Number((0.78 + rng() * 0.56).toFixed(2)),
  });
}

// Плотные акценты сакуры, клёна, бамбука и сосен у берегов (для красивых «раскрытий»)
const heroTrees = [
  { kind: 'pine', x: -6.5, z: 46, scale: 1.18, rotY: 0.4 },
  { kind: 'pine', x: 7.2, z: 44, scale: 1.05, rotY: 2.1 },
  { kind: 'sakura', x: -16, z: 49, scale: 1.15, rotY: 1.2 },
  { kind: 'maple', x: 18, z: 54, scale: 1.1, rotY: 0.7 },
  { kind: 'willow', x: -12, z: 38, scale: 1.08, rotY: 1.5 },
  { kind: 'willow', x: 14, z: 37, scale: 1.0, rotY: 2.6 },
  { kind: 'pine', x: 6, z: -84, scale: 1.12, rotY: 0.2 },
  { kind: 'sakura', x: -5, z: -88, scale: 0.96, rotY: 2.0 },
  { kind: 'cedar', x: 72, z: 162, scale: 2.4, rotY: 0.3 }, // Священный кедр
];

for (const ht of heroTrees) {
  trees.push({
    ...ht,
    y: Number(sampleHeight(ht.x, ht.z).toFixed(2)),
  });
}

// Камни у берегов и в горах
for (let i = 0; i < 160; i++) {
  const angle = rng() * Math.PI * 2;
  const radius = 38 + rng() * 260;
  const x = Math.cos(angle) * radius;
  const z = Math.sin(angle) * radius - 35;
  const h = sampleHeight(x, z);
  if (h < -0.6 || h > 40) continue;
  if (Math.abs(x) < 6 && z > 20 && z < 55) continue;

  rocks.push({
    x: Number(x.toFixed(2)),
    y: Number((h - 0.15).toFixed(2)),
    z: Number(z.toFixed(2)),
    scaleX: Number((0.8 + rng() * 2.2).toFixed(2)),
    scaleY: Number((0.5 + rng() * 1.4).toFixed(2)),
    scaleZ: Number((0.8 + rng() * 2.2).toFixed(2)),
    rotY: Number((rng() * Math.PI * 2).toFixed(3)),
  });
}

// Дома деревни Кирихама
const villageHouseDefs = [
  { x: -16, z: 62, rotY: 0.18, scale: 1.05, kind: 'house' },
  { x: 16, z: 64, rotY: -0.22, scale: 1.0, kind: 'house' },
  { x: -30, z: 58, rotY: 0.45, scale: 0.92, kind: 'house' },
  { x: 27, z: 56, rotY: -0.5, scale: 1.08, kind: 'teahouse' },
  { x: 2, z: -86, rotY: 0, scale: 0.85, kind: 'shrine' },
];

for (const hd of villageHouseDefs) {
  houses.push({
    ...hd,
    y: Number(sampleHeight(hd.x, hd.z).toFixed(2)),
  });
}

// Главные тории в воде
toriiGates.push({
  x: 0,
  y: 0,
  z: -28,
  rotY: 0,
  scale: 1.35,
  inWater: true,
});

// Тысяча ворот (коридор вверх по склону)
for (let i = 0; i < 16; i++) {
  const t = i / 15;
  const gx = -96 - t * 38;
  const gz = -168 - t * 68;
  toriiGates.push({
    x: Number(gx.toFixed(2)),
    y: Number(sampleHeight(gx, gz).toFixed(2)),
    z: Number(gz.toFixed(2)),
    rotY: 0.51,
    scale: 0.42,
    inWater: false,
  });
}

// Каменные фонари вдоль причала, деревни, островка и тропы
const lanternPositions = [
  [1.6, 26.8],
  [-1.6, 26.8],
  [2.2, 46.5],
  [-2.2, 46.5],
  [-10, 56],
  [10, 56],
  [-1.2, -73],
  [4.8, -73],
  [22.5, -182],
  [25.5, -182],
  [-92, -162],
  [-100, -168],
];
for (const [lx, lz] of lanternPositions) {
  const ly = lz > 24 && lz < 46 && Math.abs(lx) < 2.2 ? 0.72 : sampleHeight(lx, lz);
  lanterns.push({
    x: lx,
    y: Number(Math.max(0.05, ly).toFixed(2)),
    z: lz,
  });
}

// Листья лотоса в Лотосовом пруду
for (let i = 0; i < 65; i++) {
  const a = rng() * Math.PI * 2;
  const r = 4 + rng() * 24;
  const x = -168 + Math.cos(a) * r;
  const z = -72 + Math.sin(a) * r;
  if (sampleHeight(x, z) < -0.15) {
    lotusPads.push({
      x: Number(x.toFixed(2)),
      z: Number(z.toFixed(2)),
      scale: Number((0.45 + rng() * 0.55).toFixed(2)),
      hasFlower: i % 5 === 0,
    });
  }
}

fs.writeFileSync(
  path.join(OBJ_DIR, 'world.json'),
  JSON.stringify({ trees, rocks, lanterns, toriiGates, houses, lotusPads }, null, 2)
);

console.log(
  `Generated world: ${SIZE}x${SIZE} heightmap, ${locations.length} locations, ${trees.length} trees, ${rocks.length} rocks, ${toriiGates.length} torii, ${houses.length} buildings, ${lanterns.length} lanterns.`
);
