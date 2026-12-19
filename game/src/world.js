// world.js — the Vale itself: analytic terrain, coast, river, town, runway,
// ring courses and the three courier sorties. Everything is deterministic:
// the same seed always grows the same valley, so screenshots are repeatable.

export const WORLD = {
  runway: { x: 0, z: 0, length: 980, width: 64, heading: 0, elevation: 14 },
  town: { x: 560, z: 120 },
  seaLevel: 0,
  ceiling: 950,
};

export function hash2(ix, iz) {
  let n = (ix * 374761393 + iz * 668265263) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function valueNoise(x, z, scale) {
  const gx = x / scale, gz = z / scale;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** The river bends through the valley floor; its centre line at latitude z. */
export function riverCentreX(z) {
  return 420 + 360 * Math.sin(z / 1150) + 120 * Math.sin(z / 430 + 1.7);
}

/**
 * Terrain height in metres at (x east, z north). Rolling pasture in the
 * middle, a drowned coast to the west, snow ridges north and east, a carved
 * river, and a flattened bench for the airfield and town of Lumen Vale.
 */
export function terrainHeight(x, z) {
  let h = 16
    + 26 * valueNoise(x, z, 900)
    + 11 * valueNoise(x + 5000, z - 3000, 340)
    + 3.5 * valueNoise(x - 2000, z + 8000, 130);

  // Mountain walls: north ridge and the eastern spine.
  const north = smoothstep(1500, 3400, z);
  const east = smoothstep(1900, 3800, x);
  const ridge = Math.max(north, east * 0.92);
  const peaks = 0.55 + 0.75 * valueNoise(x + 9000, z + 4000, 620)
    + 0.35 * valueNoise(x - 7000, z, 260);
  h += ridge * ridge * 430 * peaks;

  // Southern hills stay gentle so the approach over them is kind.
  h += smoothstep(-2600, -4200, z) * 90 * (0.5 + valueNoise(x, z + 6000, 700));

  // The coast: land shelves down into the sea west of x = -950.
  const coast = smoothstep(-500, -1500, x);
  h = lerp(h, -26 - 30 * valueNoise(x, z, 800), coast);

  // Carve the river channel, but never through the airfield bench.
  const riverDist = Math.abs(x - riverCentreX(z));
  const channel = smoothstep(150, 42, riverDist) * (1 - coast);
  h = lerp(h, 3.2, channel * 0.92);

  // Flatten the bench that carries runway, apron and town.
  const benchDist = Math.hypot((x - 240) / 1.35, z - 40);
  const bench = smoothstep(1150, 520, benchDist);
  h = lerp(h, WORLD.runway.elevation + 2.5 * valueNoise(x, z, 500), bench * 0.96);
  return h;
}

export function isWater(x, z, h) {
  if (h < 0.6) return true;
  return Math.abs(x - riverCentreX(z)) < 46 && h < 6;
}

/** Ground colour for one terrain cell, by biome, height and field patchwork. */
export function groundColour(x, z, h, slope) {
  if (isWater(x, z, h)) {
    const sparkle = hash2(Math.floor(x / 90), Math.floor(z / 90));
    return sparkle > 0.86 ? '#3d8fb8' : (h < -14 ? '#14557e' : '#1f6f9e');
  }
  if (h < 4.5) return '#e3d3a1';                       // beach sand
  if (h > 330) return slope > 0.55 ? '#8d97a3' : '#eef3f7'; // snow and bare rock
  if (h > 210) return slope > 0.5 ? '#6f7a72' : '#93a184';  // alpine scrub
  if (slope > 0.62) return '#7c7f74';                  // cliff faces
  // Town ground: pale streets-and-plots grey-green.
  const townDist = Math.hypot(x - WORLD.town.x, z - WORLD.town.z);
  if (townDist < 430 && hash2(Math.floor(x / 70), Math.floor(z / 70)) > 0.35) return '#a9b09a';
  // Patchwork fields near the valley floor, forest on the higher ground.
  const field = hash2(Math.floor(x / 300), Math.floor(z / 300));
  const copse = valueNoise(x + 3000, z - 9000, 420);
  if (h > 95 || copse > 0.68) return field > 0.5 ? '#2f6b3e' : '#35784a';
  if (field < 0.22) return '#c9b96a';                  // ripe wheat
  if (field < 0.42) return '#8fbf62';                  // young crop
  if (field < 0.62) return '#6fae52';                  // pasture
  if (field < 0.82) return '#5d9c4c';
  return '#7ab35a';
}

/** Buildings of Lumen Vale town: deterministic blocks east of the runway. */
export function buildTown() {
  const blocks = [];
  const palette = ['#e8dcc4', '#d9c6a5', '#c96f4a', '#e3e0d5', '#b85c48', '#f0e6d2', '#a8b8c0'];
  const roofs = ['#8a4a38', '#6e5546', '#94503c', '#5d6b74', '#7a4234'];
  for (let gx = -5; gx <= 5; gx++) {
    for (let gz = -6; gz <= 6; gz++) {
      const r = hash2(gx * 31 + 7, gz * 17 - 3);
      if (r < 0.24) continue;                          // leave parks and lanes
      const x = WORLD.town.x + gx * 86 + (hash2(gx, gz * 3) - 0.5) * 26;
      const z = WORLD.town.z + gz * 86 + (hash2(gx * 5, gz) - 0.5) * 26;
      const tall = Math.max(0, 1 - Math.hypot(gx, gz) / 6);
      const height = 14 + r * 26 + tall * tall * 58 * hash2(gz, gx);
      blocks.push({
        x, z, w: 30 + hash2(gx + 90, gz) * 26, d: 30 + hash2(gx, gz + 90) * 26,
        height, wall: palette[Math.floor(r * palette.length) % palette.length],
        roof: roofs[Math.floor(hash2(gx * 7, gz * 11) * roofs.length) % roofs.length],
        lit: hash2(gx * 13, gz * 19),
      });
    }
  }
  // The clock tower: the town's landmark and a survey photo point.
  blocks.push({ x: WORLD.town.x - 40, z: WORLD.town.z + 60, w: 22, d: 22, height: 118, wall: '#e6d7b8', roof: '#3f6d6a', lit: 0.9, tower: true });
  return blocks;
}

/** Pine trees scattered by biome; regenerated per area, never stored whole. */
export function treesNear(cx, cz, radius) {
  const trees = [];
  const step = 95;
  const x0 = Math.floor((cx - radius) / step), x1 = Math.ceil((cx + radius) / step);
  const z0 = Math.floor((cz - radius) / step), z1 = Math.ceil((cz + radius) / step);
  for (let ix = x0; ix <= x1; ix++) {
    for (let iz = z0; iz <= z1; iz++) {
      const r = hash2(ix * 3 + 40, iz * 7 - 11);
      if (r < 0.32) continue;
      const x = ix * step + (hash2(ix, iz) - 0.5) * 60;
      const z = iz * step + (hash2(iz, ix) - 0.5) * 60;
      const h = terrainHeight(x, z);
      if (h < 6 || h > 300) continue;
      if (Math.hypot(x - WORLD.town.x, z - WORLD.town.z) < 470) continue;
      if (Math.abs(x) < 130 && Math.abs(z) < 700) continue;   // keep the strip clear
      if (valueNoise(x + 3000, z - 9000, 420) < 0.42 && h < 95) continue;
      trees.push({ x, z, h, size: 11 + r * 13, tint: r });
    }
  }
  return trees;
}

/** Clouds: soft billboards drifting on a slow westerly. */
export function buildClouds() {
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: (hash2(i, 3) - 0.5) * 9000,
      z: (hash2(i, 7) - 0.5) * 9000,
      y: 540 + hash2(i, 11) * 300,
      size: 170 + hash2(i, 13) * 280,
      puff: 0.6 + hash2(i, 17) * 0.7,
    });
  }
  return clouds;
}

const ring = (x, y, z, headingDeg) => ({ x, y, z, heading: headingDeg * Math.PI / 180, radius: 42 });

/**
 * The three sorties. Each is a chain of sky-rings to thread in order, then a
 * landing back at Lumen Vale strip. Par time and fuel turn throttle discipline
 * into the score.
 */
export const MISSIONS = [
  {
    id: 'courier', name: 'Ring Courier', key: '1',
    brief: 'Thread 8 rings over the river and town, then land on runway 36.',
    par: 210, fuel: 100, wind: 2.5,
    rings: [
      ring(120, 210, 1150, 8), ring(620, 250, 1850, 42), ring(1250, 300, 1500, 105),
      ring(1450, 260, 650, 168), ring(980, 220, -150, 205), ring(420, 190, -850, 238),
      ring(-350, 230, -1250, 292), ring(-650, 280, -350, 338),
    ],
  },
  {
    id: 'coast', name: 'Coastal Survey', key: '2',
    brief: 'Low passes along the shore and lighthouse: 7 rings, gusty sea air.',
    par: 240, fuel: 92, wind: 6,
    rings: [
      ring(-520, 180, 950, 350), ring(-1050, 150, 1650, 318), ring(-1420, 190, 900, 205),
      ring(-1250, 140, 60, 178), ring(-1350, 170, -900, 165), ring(-700, 210, -1550, 95),
      ring(-80, 240, -1150, 22),
    ],
  },
  {
    id: 'ridge', name: 'Ridge Runner', key: '3',
    brief: 'Climb to the snow line: 9 high rings, thin air, tight fuel.',
    par: 300, fuel: 84, wind: 4.5,
    rings: [
      ring(500, 330, 1500, 25), ring(1150, 430, 2300, 55), ring(1950, 520, 2100, 110),
      ring(2400, 560, 1100, 165), ring(2050, 480, 150, 205), ring(1350, 400, -650, 235),
      ring(500, 340, -1350, 278), ring(-450, 330, -950, 320), ring(-700, 300, 150, 352),
    ],
  },
];

export const LANDMARKS = [
  { name: 'Lumen Vale strip', x: 0, z: 0 },
  { name: 'Clock tower', x: WORLD.town.x - 40, z: WORLD.town.z + 60 },
  { name: 'Harbour light', x: -1180, z: 420 },
  { name: 'River bend', x: riverCentreX(1500), z: 1500 },
];
