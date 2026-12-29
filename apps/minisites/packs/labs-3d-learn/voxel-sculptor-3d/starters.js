import { SIZE, at, blank, isInside } from './voxels.js';

/** Ready-made sculptures to change and to learn from. Numbers are colors in `PALETTE`, from 1. */

const [WHITE, SILVER, GRAY, BLACK, CREAM, TAN, BROWN, BARK, RED, , ORANGE, GOLD, YELLOW, PALE, , GREEN, LEAF, FOREST, , , SKY, BLUE, DEEP, , , , , , PINK] = Array.from({ length: 30 }, (_, i) => i + 1);
const MID = (SIZE - 1) / 2;

function sculpt(build) {
  const cells = blank();
  const put = (x, y, z, color) => {
    if (isInside(x, y, z)) cells[at(x, y, z)] = color;
  };
  const block = (x0, y0, z0, x1, y1, z1, color) => {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) put(x, y, z, typeof color === 'function' ? color(x, y, z) : color);
  };
  const ball = (cx, cy, cz, r, color, flat = 1) => {
    for (let x = 0; x < SIZE; x++) for (let y = 0; y < SIZE; y++) for (let z = 0; z < SIZE; z++) {
      if (Math.hypot(x - cx, (y - cy) / flat, z - cz) <= r) put(x, y, z, typeof color === 'function' ? color(x, y, z) : color);
    }
  };
  build({ put, block, ball });
  return cells;
}

const cat = () => sculpt(({ put, block, ball }) => {
  const stripes = (x, y, z) => ((z + (y > 6 ? 1 : 0)) % 4 === 0 && y > 5 ? BROWN : ORANGE);
  block(8, 4, 6, 15, 8, 16, stripes);
  block(9, 4, 6, 14, 4, 15, CREAM);
  for (const x of [8, 14]) for (const z of [7, 14]) block(x, 0, z, x + 1, 3, z + 1, (_, y) => (y === 0 ? WHITE : ORANGE));
  block(7, 8, 14, 16, 14, 20, ORANGE);
  block(10, 8, 21, 13, 10, 21, WHITE);
  block(9, 13, 14, 14, 14, 18, (x) => (x % 2 ? BROWN : ORANGE));
  for (const x of [7, 14]) {
    block(x, 15, 17, x + 2, 15, 18, ORANGE);
    block(x, 16, 17, x + 2, 16, 17, ORANGE);
    put(x + 1, 17, 17, ORANGE);
    put(x + 1, 15, 18, PINK);
  }
  for (const x of [8, 14]) {
    block(x, 11, 20, x + 1, 12, 20, GREEN);
    put(x === 8 ? 9 : 14, 11, 20, BLACK);
    put(x === 8 ? 9 : 14, 12, 20, BLACK);
  }
  block(11, 10, 21, 12, 10, 21, PINK);
  block(11, 9, 5, 12, 10, 5, ORANGE);
  block(11, 10, 4, 12, 15, 4, (_, y) => (y > 13 ? BROWN : ORANGE));
  ball(11.5, 16, 4, 1.2, BROWN);
});

const rocket = () => sculpt(({ put, block, ball }) => {
  for (let y = 4; y < 23; y++) {
    const r = y < 16 ? 3.6 - Math.max(0, 6 - y) * 0.35 : 3.6 * Math.sqrt(Math.max(0, (23 - y) / 7.4));
    for (let x = 0; x < SIZE; x++) for (let z = 0; z < SIZE; z++) {
      if (Math.hypot(x - MID, z - MID) <= r) put(x, y, z, y > 17 ? RED : y === 17 || y === 8 ? BLUE : WHITE);
    }
  }
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (let k = 0; k < 4; k++) {
      for (const w of [0, 1]) {
        const x = Math.round(MID - 0.5) + (dx ? (dx > 0 ? 4 + k : -3 - k) : w);
        const z = Math.round(MID - 0.5) + (dz ? (dz > 0 ? 4 + k : -3 - k) : w);
        block(x, Math.max(1, 3 - k), z, x, 8 - k * 2, z, k === 3 ? DEEP : RED);
      }
    }
  }
  block(10, 11, 15, 13, 14, 15, SILVER);
  block(11, 12, 15, 12, 13, 15, SKY);
  ball(MID, 2.4, MID, 2.4, (_, y) => (y > 2 ? YELLOW : y > 1 ? GOLD : ORANGE));
  block(11, 0, 11, 12, 0, 12, RED);
});

const cottage = () => sculpt(({ put, block, ball }) => {
  block(1, 0, 1, 22, 0, 22, (x, _, z) => ((x * 7 + z * 13) % 5 === 0 ? LEAF : GREEN));
  block(6, 1, 6, 17, 7, 15, (x, y) => ((x === 6 || x === 17) || y === 7 ? BROWN : CREAM));
  for (let k = 0; k < 7; k++) block(5, 8 + k, 5 + k, 18, 8 + k, 16 - k, (x) => (x === 5 || x === 18 ? BARK : (x + k) % 3 === 0 ? RED : 10));
  for (const x of [5, 18]) for (let k = 0; k < 5; k++) block(x === 5 ? 6 : 17, 8 + k, 6 + k, x === 5 ? 6 : 17, 8 + k, 15 - k, CREAM);
  block(10, 1, 15, 13, 5, 15, BROWN);
  put(13, 3, 16, GOLD);
  block(10, 1, 16, 13, 1, 16, SILVER);
  for (const x of [7, 15]) block(x, 3, 15, x + 1, 5, 15, SKY);
  block(17, 3, 9, 17, 5, 12, SKY);
  block(14, 12, 7, 15, 17, 8, GRAY);
  ball(14.5, 19, 7.5, 1.3, WHITE);
  for (let z = 17; z < 23; z++) block(11, 0, z, 12, 0, z, SILVER);
  for (const [x, z, color] of [[3, 19, RED], [5, 20, YELLOW], [8, 18, PINK], [16, 19, YELLOW], [19, 18, RED], [20, 20, PINK]]) {
    put(x, 1, z, GREEN);
    put(x, 2, z, color);
  }
  block(20, 1, 5, 20, 5, 5, BARK);
  ball(20, 7, 5, 2.6, (x, y) => ((x + y) % 4 === 0 ? LEAF : FOREST));
});

const robot = () => sculpt(({ put, block }) => {
  for (const x of [8, 13]) {
    block(x, 0, 10, x + 2, 1, 14, BLACK);
    block(x, 2, 11, x + 1 + (x === 13 ? 1 : 0), 4, 12, SILVER);
  }
  block(7, 5, 9, 16, 12, 14, (x, y) => (y === 5 || y === 12 ? DEEP : BLUE));
  block(9, 7, 15, 14, 10, 15, SILVER);
  for (const [x, color] of [[10, RED], [11, YELLOW], [12, GREEN], [13, PINK]]) put(x, 9, 15, color);
  block(10, 8, 15, 13, 8, 15, BLACK);
  block(11, 13, 11, 12, 13, 12, GRAY);
  block(7, 14, 8, 16, 19, 15, (x, y) => (y === 19 || y === 14 ? DEEP : SKY));
  for (const x of [8, 13]) {
    block(x, 16, 16, x + 2, 18, 16, WHITE);
    put(x + 1, 17, 17, BLACK);
  }
  block(10, 15, 16, 13, 15, 16, RED);
  block(11, 20, 11, 12, 21, 12, GRAY);
  block(11, 22, 11, 12, 23, 12, GOLD);
  for (const x of [5, 17]) {
    block(x, 10, 11, x + 1, 11, 12, SILVER);
    block(x, 5, 11, x + 1, 9, 12, SKY);
    block(x, 4, 11, x + 1, 4, 13, RED);
  }
});

const island = () => sculpt(({ put, block, ball }) => {
  block(0, 0, 0, 23, 0, 23, (x, _, z) => ((x * 3 + z * 5) % 11 === 0 ? SKY : BLUE));
  ball(11.5, 0, 11.5, 9, PALE, 0.25);
  ball(9, 0.5, 9, 5.6, GREEN, 0.55);
  let [x, z] = [10, 9];
  for (let y = 3; y < 16; y++) {
    if (y % 5 === 0) x++;
    block(x, y, z, x + 1, y, z + 1, y % 2 ? BROWN : TAN);
  }
  for (let k = 0; k < 7; k++) {
    const drop = 17 - Math.round((k * k) / 9);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.75, 0.75], [-0.75, 0.75], [0.75, -0.75], [-0.75, -0.75]]) {
      const a = Math.round(x + dx * k);
      const b = Math.round(z + dz * k);
      put(a, drop, b, k % 2 ? LEAF : GREEN);
      if (k < 6) put(a + (dx ? 0 : 1), drop, b + (dx ? 1 : 0), GREEN);
    }
  }
  for (const [a, b] of [[x - 1, z], [x + 2, z + 1], [x, z + 2]]) put(a, 15, b, BARK);
  block(14, 3, 14, 17, 3, 15, BROWN);
  block(14, 4, 14, 17, 4, 15, GOLD);
  block(14, 5, 14, 17, 5, 14, BROWN);
  block(5, 3, 16, 6, 3, 17, RED);
  put(5, 3, 15, RED);
  put(4, 4, 17, RED);
  put(7, 4, 17, RED);
});

export const STARTERS = [
  { id: 'cat', name: 'Cat', mark: '🐱', make: cat },
  { id: 'rocket', name: 'Rocket', mark: '🚀', make: rocket },
  { id: 'cottage', name: 'Cottage', mark: '🏡', make: cottage },
  { id: 'robot', name: 'Robot', mark: '🤖', make: robot },
  { id: 'island', name: 'Island', mark: '🏝️', make: island },
];
