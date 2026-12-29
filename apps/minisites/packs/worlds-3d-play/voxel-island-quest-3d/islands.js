/**
 * The four islands, as heights on a square grid. Nothing here needs a browser, so a test can walk
 * over every island and check that each crystal can be reached.
 */
import { seeded } from '../shared/math3d.js';

export const SIZE = 46;
/** Blocks with this height or less are under water. */
export const SEA = 0;

/** Ground that can be shaped with hills, flattened, dug out and joined by bridges. */
class Land {
  heights = new Int8Array(SIZE * SIZE);
  decks = new Map();
  trunks = new Set();

  constructor(seed) {
    this.random = seeded(seed);
    this.wobble = Array.from({ length: 16 }, () => this.random());
  }

  index = (x, z) => z * SIZE + x;
  isInside = (x, z) => x >= 0 && z >= 0 && x < SIZE && z < SIZE;
  height = (x, z) => (this.isInside(x, z) ? this.heights[this.index(x, z)] : SEA);
  /** What somebody would stand on: a bridge if there is one, or the ground. */
  floor(x, z) {
    return Math.max(this.height(x, z), this.decks.get(this.index(x, z)) ?? SEA);
  }

  isBlocked = (x, z) => this.trunks.has(this.index(x, z));

  /** Works out a new height for every block near a point. `far` runs from 0 in the middle to 1. */
  shape(cx, cz, radius, change) {
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const angle = ((Math.atan2(z - cz, x - cx) / Math.PI + 1) * 8) % 16;
        const i = Math.floor(angle);
        const edge = this.wobble[i] + (this.wobble[(i + 1) % 16] - this.wobble[i]) * (angle - i);
        const far = Math.hypot(x - cx, z - cz) / (radius * (0.88 + edge * 0.22));
        if (far < 1) this.heights[this.index(x, z)] = change(this.height(x, z), far);
      }
    }
    return this;
  }

  hill = (x, z, radius, top) =>
    this.shape(x, z, radius, (now, far) => Math.max(now, 1 + Math.round((top - 1) * Math.cos((far * Math.PI) / 2) ** 1.2)));
  mesa = (x, z, radius, top) => this.shape(x, z, radius, (now) => Math.max(now, top));
  flat = (x, z, radius, top) => this.shape(x, z, radius, () => top);
  dig = (x, z, radius, floor) => this.shape(x, z, radius, (now, far) => Math.min(now, floor + Math.round(far * 1.4)));

  bridge(x0, z0, x1, z1, height) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0));
    const isAlongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    for (let i = 0; i <= steps; i++) {
      for (const side of [0, 1]) {
        const x = Math.round(x0 + ((x1 - x0) * i) / steps) + (isAlongX ? 0 : side);
        const z = Math.round(z0 + ((z1 - z0) * i) / steps) + (isAlongX ? side : 0);
        if (this.height(x, z) < height) this.decks.set(this.index(x, z), height);
      }
    }
    return this;
  }
}

/** `[x, z]` places are blocks. A pad throws the explorer from its first place to its second. */
export const ISLANDS = [
  {
    name: 'Palm Cove', trees: 'palm', par: 110,
    ground: { sand: '#f4d99a', grass: '#7fd04f', high: '#5fb84a', rock: '#c2a98b', peak: '#d9c4a4' },
    shape: (land) => land.hill(13, 31, 10, 4).hill(20, 34, 6, 3).hill(34, 31, 8, 4).hill(25, 12, 10, 6).flat(25, 11, 3.4, 5)
      .bridge(24, 33, 28, 33, 2).bridge(32, 19, 32, 24, 2),
    start: [13, 33], portal: [25, 11],
    crystals: [[8, 29], [20, 36], [13, 27], [36, 34], [37, 28], [18, 13], [30, 15]],
    pads: [[[14, 24], [21, 16]]],
    friends: [[17, 32], [33, 32], [24, 16]],
    planted: [[10, 36], [9, 32], [18, 34], [18, 37], [37, 31], [33, 35], [39, 30], [19, 9], [31, 10], [21, 7], [29, 7], [17, 29]],
  },
  {
    name: 'Maple Isles', trees: 'maple', par: 140,
    ground: { sand: '#e8cc95', grass: '#a5c84a', high: '#c9a83f', rock: '#a99a92', peak: '#c4b6aa' },
    shape: (land) => land.hill(10, 34, 8, 4).hill(24, 37, 7, 3).hill(37, 33, 7, 5).hill(33, 14, 9, 7).hill(12, 13, 9, 5).dig(12, 12, 2.6, 0)
      .bridge(16, 36, 19, 36, 2).bridge(29, 36, 32, 36, 2).bridge(20, 13, 25, 13, 2),
    start: [9, 36], portal: [33, 14],
    crystals: [[5, 33], [11, 30], [24, 40], [40, 35], [36, 30], [8, 16], [16, 9], [36, 19], [28, 10]],
    pads: [[[37, 28], [35, 20]], [[9, 28], [11, 20]], [[13, 19], [13, 29]]],
    friends: [[22, 36], [37, 36], [15, 17], [30, 18]],
    planted: [[5, 36], [13, 33], [6, 30], [22, 40], [27, 38], [26, 34], [41, 32], [34, 34], [39, 38], [8, 9], [17, 16], [5, 12], [12, 7], [38, 11], [29, 8], [27, 17], [39, 17], [34, 7]],
  },
  {
    name: 'Frosty Fjord', trees: 'pine', par: 165,
    ground: { sand: '#cfd9e6', grass: '#f2f7ff', high: '#e4eefc', rock: '#8fa3bd', peak: '#ffffff' },
    shape: (land) => land.hill(23, 38, 8, 3).hill(8, 28, 8, 5).hill(38, 29, 8, 5).hill(23, 20, 6, 4).hill(10, 9, 8, 6).hill(36, 9, 9, 8).flat(36, 9, 2.6, 7)
      .bridge(14, 33, 17, 33, 2).bridge(30, 35, 33, 35, 2).bridge(14, 23, 18, 23, 2).bridge(17, 9, 27, 9, 2),
    start: [23, 40], portal: [36, 9],
    crystals: [[19, 40], [28, 37], [4, 28], [10, 24], [42, 31], [38, 25], [23, 17], [6, 8], [12, 5], [30, 11]],
    pads: [[[8, 21], [9, 15]], [[24, 24], [33, 27]], [[38, 22], [37, 16]], [[12, 15], [11, 23]]],
    friends: [[25, 36], [9, 31], [36, 32], [21, 21], [13, 11]],
    planted: [[19, 36], [27, 41], [18, 38], [5, 31], [11, 32], [6, 24], [41, 27], [35, 25], [40, 34], [20, 18], [26, 21], [7, 12], [14, 7], [5, 5], [41, 6], [32, 5], [41, 13], [31, 14]],
  },
  {
    name: 'Ember Peak', trees: 'ember', par: 200, hasLava: true,
    ground: { sand: '#6f6672', grass: '#8a9a55', high: '#7a6a66', rock: '#574a56', peak: '#463b48' },
    shape: (land) => land.hill(22, 22, 13, 9).dig(22, 22, 3.4, 7).hill(8, 36, 7, 3).hill(37, 37, 7, 4).hill(38, 10, 7, 5).hill(8, 9, 7, 4)
      .bridge(14, 34, 14, 32, 2).bridge(13, 35, 15, 35, 2).bridge(14, 30, 14, 33, 2).bridge(29, 35, 31, 35, 2).bridge(29, 32, 29, 34, 2),
    start: [7, 37], portal: [22, 26],
    crystals: [[5, 34], [11, 38], [41, 38], [36, 41], [41, 8], [35, 7], [5, 7], [11, 11], [14, 20], [30, 21], [22, 12]],
    pads: [[[37, 32], [38, 15]], [[33, 9], [26, 14]], [[14, 15], [10, 12]], [[8, 14], [13, 18]]],
    friends: [[8, 34], [35, 38], [39, 12], [7, 10], [20, 31]],
    planted: [[3, 35], [10, 34], [5, 40], [40, 35], [34, 36], [39, 41], [42, 12], [36, 13], [40, 5], [4, 10], [10, 6], [6, 13], [27, 31], [16, 29], [31, 25], [13, 25]],
  },
];

export function buildIsland(index) {
  const land = new Land(index * 7 + 3);
  const island = ISLANDS[index];
  island.shape(land);
  for (const [x, z] of island.planted) if (land.height(x, z) > SEA) land.trunks.add(land.index(x, z));
  return land;
}

/** Every block that can be walked to, by hopping up one block at a time and riding the pads. */
export function reachable(index, start = ISLANDS[index].start) {
  const land = buildIsland(index);
  const { pads } = ISLANDS[index];
  const seen = new Set([land.index(...start)]);
  const queue = [start];
  while (queue.length > 0) {
    const [x, z] = queue.pop();
    // Stepping on a pad always means flying off, so there is only one way on from there.
    const pad = pads.find(([from]) => from[0] === x && from[1] === z);
    const next = pad ? [pad[1]] : [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]].filter(([nx, nz]) => land.floor(nx, nz) - land.floor(x, z) <= 1);
    for (const [nx, nz] of next) {
      if (!land.isInside(nx, nz) || land.floor(nx, nz) <= SEA || land.isBlocked(nx, nz) || seen.has(land.index(nx, nz))) continue;
      seen.add(land.index(nx, nz));
      queue.push([nx, nz]);
    }
  }
  return ([x, z]) => seen.has(land.index(x, z));
}
