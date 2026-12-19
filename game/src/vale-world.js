// The vale itself: one deterministic valley the courier flies every sortie.
// Coordinates are metres. x runs east, y up, z north. Larkspur Field sits at
// the origin with its runway pointing north, so heading 000 is +z.

export const RUNWAY = { halfLength: 280, halfWidth: 19, surfaceY: 2 };

function seededUnit(n) {
  let t = (n * 2654435761) >>> 0;
  t ^= t >>> 15;
  t = Math.imul(t, 2246822519) >>> 0;
  t ^= t >>> 13;
  return (t >>> 0) / 4294967296;
}

export function riverCentreX(z) {
  return 330 * Math.sin(z / 760) + 120 * Math.sin(z / 310 + 1.7);
}

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Height of the ground at a point. A flat meadow floor carries the river and
// the airfield; pine ridges climb on both flanks and close the valley ends.
export function groundHeight(x, z) {
  const flank = smoothstep(520, 2100, Math.abs(x));
  const ends = smoothstep(1900, 3200, Math.abs(z - 500));
  const ridgeNoise =
    0.62 + 0.38 * Math.sin(x / 340 + z / 520) * Math.cos(z / 430 - x / 610);
  let h = 14 + 26 * Math.sin(x / 480) * Math.cos(z / 560);
  h += Math.pow(Math.max(flank, ends * 0.92), 1.7) * 640 * ridgeNoise;
  h += 90 * smoothstep(900, 2600, Math.abs(x)) * Math.sin(z / 260 + 2.1);

  // The river carves a soft channel through the meadow.
  const riverDist = Math.abs(x - riverCentreX(z));
  const channel = 1 - smoothstep(26, 120, riverDist);
  h = h * (1 - channel * 0.82) + 1.5 * channel;

  // Flatten the airfield plateau so take-off and landing have honest ground.
  const fieldDist = Math.max(Math.abs(x) / 150, Math.abs(z) / 430);
  const flat = 1 - smoothstep(0.72, 1.35, fieldDist);
  h = h * (1 - flat) + RUNWAY.surfaceY * flat;
  return h;
}

export function onRunway(x, z) {
  return Math.abs(x) <= RUNWAY.halfWidth && Math.abs(z) <= RUNWAY.halfLength;
}

// Pine trees scattered by a fixed seed, kept off the runway and out of the river.
export function pineForest(count = 900) {
  const trees = [];
  for (let i = 0; trees.length < count && i < count * 4; i++) {
    const x = (seededUnit(i * 3 + 1) - 0.5) * 4200;
    const z = seededUnit(i * 3 + 2) * 4600 - 1100;
    if (Math.abs(x) < 120 && Math.abs(z) < 480) continue;
    if (Math.abs(x - riverCentreX(z)) < 55) continue;
    const y = groundHeight(x, z);
    if (y > 430) continue;
    trees.push({ x, y, z, tall: 13 + seededUnit(i * 3 + 3) * 15, seed: i });
  }
  return trees;
}

// A hamlet of courier cottages and a hangar beside the field.
export function hamlet() {
  const houses = [];
  const spots = [
    [-120, -190], [-150, -120], [-105, -60], [130, -160], [165, -80],
    [120, 40], [-140, 90], [185, 130], [-190, 210], [150, 250],
  ];
  spots.forEach(([x, z], i) => {
    houses.push({
      x, z, y: groundHeight(x, z),
      w: 22 + (i % 3) * 7, d: 18 + (i % 4) * 5, h: 11 + (i % 3) * 3,
      roof: ['#b5502f', '#8c3d2e', '#c96a35', '#7a4a3a'][i % 4],
      wall: ['#f2e3c4', '#e8d7b8', '#f6ecd8', '#e2cfae'][i % 4],
    });
  });
  houses.push({ x: -95, z: 300, y: groundHeight(-95, 300), w: 64, d: 40, h: 20, roof: '#31556e', wall: '#9db4c2', hangar: true });
  return houses;
}

export function clouds() {
  const puffs = [];
  for (let i = 0; i < 26; i++) {
    puffs.push({
      x: (seededUnit(i * 7 + 11) - 0.5) * 5200,
      y: 640 + seededUnit(i * 7 + 12) * 320,
      z: seededUnit(i * 7 + 13) * 5200 - 1400,
      r: 70 + seededUnit(i * 7 + 14) * 120,
    });
  }
  return puffs;
}

// The three sorties. Each ring is a gate the parcel route must thread, in
// order; the last leg of every sortie is the landing back at Larkspur Field.
export const SORTIES = [
  {
    name: 'Dawn Rings',
    brief: 'Seven rings over the river at first light.',
    sky: ['#2b4a7d', '#7fb0d8', '#ffd9a0'],
    sun: { x: 0.62, y: 0.30 },
    fog: 'rgba(255,214,160,',
    wind: 1.2,
    fuel: 100,
    ringRadius: 34,
    rings: [
      [0, 95, 560], [-300, 140, 920], [-560, 185, 1280], [-220, 230, 1620],
      [300, 215, 1660], [590, 160, 1240], [330, 110, 760],
    ],
  },
  {
    name: 'Canyon Post',
    brief: 'Nine low gates, gusty crosswind off the ridges.',
    sky: ['#1f5f9e', '#6fc3e8', '#d8f2f4'],
    sun: { x: -0.45, y: 0.62 },
    fog: 'rgba(205,238,244,',
    wind: 5.5,
    fuel: 92,
    ringRadius: 30,
    rings: [
      [60, 70, 520], [420, 95, 820], [640, 130, 1180], [300, 105, 1520],
      [-160, 90, 1760], [-580, 140, 1420], [-680, 110, 980], [-380, 80, 620],
      [-90, 75, 300],
    ],
  },
  {
    name: 'Dusk Rescue',
    brief: 'Eleven rings by lantern light, and not much fuel.',
    sky: ['#1b2348', '#5a4a86', '#ff9a5c'],
    sun: { x: 0.78, y: 0.12 },
    fog: 'rgba(255,170,110,',
    wind: 3.2,
    fuel: 78,
    ringRadius: 32,
    rings: [
      [0, 110, 600], [-380, 160, 900], [-700, 220, 1250], [-420, 280, 1650],
      [60, 300, 1900], [520, 260, 1700], [760, 200, 1280], [520, 150, 900],
      [180, 120, 1240], [-220, 130, 940], [-60, 95, 520],
    ],
  },
];
