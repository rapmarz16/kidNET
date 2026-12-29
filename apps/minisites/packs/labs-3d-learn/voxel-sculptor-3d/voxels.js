/**
 * The block model: a cube of 24 × 24 × 24 cells, each empty (0) or a color number. Nothing in here
 * touches the page, and no function changes the cells it is given.
 */

export const SIZE = 24;
export const COUNT = SIZE ** 3;
export const APP = 'voxel-sculptor-3d';

/** Colors by number, from 1. Saved work keeps the numbers, so only ever add to the end. */
export const PALETTE = [
  ['#ffffff', 'White'], ['#c3cad3', 'Light gray'], ['#7a8694', 'Gray'], ['#2b313b', 'Black'], ['#f8d9b6', 'Cream'], ['#e2aa78', 'Tan'],
  ['#a86a3d', 'Brown'], ['#6a3f24', 'Dark brown'], ['#ff5a4e', 'Red'], ['#b4232f', 'Dark red'], ['#ff8a35', 'Orange'], ['#ffb52b', 'Gold'],
  ['#ffe04d', 'Yellow'], ['#fff3a6', 'Pale yellow'], ['#c4e04c', 'Lime'], ['#6cc648', 'Green'], ['#2f9750', 'Dark green'], ['#1d6345', 'Forest green'],
  ['#8fe3c3', 'Mint'], ['#27b7a6', 'Teal'], ['#9ddcfa', 'Sky blue'], ['#3aa5f2', 'Blue'], ['#2563c9', 'Dark blue'], ['#22357e', 'Navy'],
  ['#cfb6ff', 'Lilac'], ['#9164ee', 'Purple'], ['#5e35a8', 'Dark purple'], ['#ffc0dc', 'Pale pink'], ['#ff77b4', 'Pink'], ['#d13b8f', 'Magenta'],
];

export const at = (x, y, z) => x + SIZE * (z + SIZE * y);
export const isInside = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < SIZE && y < SIZE && z < SIZE;
export const get = (cells, x, y, z) => (isInside(x, y, z) ? cells[at(x, y, z)] : 0);
export const blank = () => new Uint8Array(COUNT);
export const countOf = (cells) => cells.reduce((sum, color) => sum + (color ? 1 : 0), 0);
export const mirrorOf = (x) => SIZE - 1 - x;

/** The smallest box round all blocks, as `[low, high]` corners, or `null` when there are none. */
export function boundsOf(cells) {
  const low = [SIZE, SIZE, SIZE];
  const high = [0, 0, 0];
  cells.forEach((color, i) => {
    if (!color) return;
    const cell = [i % SIZE, Math.floor(i / SIZE / SIZE), Math.floor(i / SIZE) % SIZE];
    for (const axis of [0, 1, 2]) {
      low[axis] = Math.min(low[axis], cell[axis]);
      high[axis] = Math.max(high[axis], cell[axis] + 1);
    }
  });
  return high[0] === 0 ? null : [low, high];
}

/** Every touching block of the same color gets the new one. */
export function fill(cells, [x, y, z], color) {
  const old = get(cells, x, y, z);
  const next = cells.slice();
  if (!old || old === color) return next;
  const open = [[x, y, z]];
  next[at(x, y, z)] = color;
  while (open.length > 0) {
    const [a, b, c] = open.pop();
    for (const [dx, dy, dz] of SIDES) {
      const cell = [a + dx, b + dy, c + dz];
      if (get(next, ...cell) !== old) continue;
      next[at(...cell)] = color;
      open.push(cell);
    }
  }
  return next;
}

// --- Saving ---------------------------------------------------------------------------------

/** For `/api/creations`. Blocks are stored as runs: how many, which color, how many, which color… */
export function toData(cells) {
  const runs = [];
  for (let i = 0; i < COUNT;) {
    let end = i + 1;
    while (end < COUNT && cells[end] === cells[i]) end++;
    runs.push(end - i, cells[i]);
    i = end;
  }
  return { app: APP, version: 1, size: SIZE, runs };
}

export const isSculpture = (data) => data?.app === APP && Array.isArray(data.runs);

/** Throws when the data is not a sculpture. Damaged colors turn into empty space. */
export function fromData(data) {
  if (!isSculpture(data) || data.size !== SIZE) throw new Error('Not a block sculpture');
  const cells = blank();
  let i = 0;
  for (let k = 0; k + 1 < data.runs.length && i < COUNT; k += 2) {
    const [length, color] = [data.runs[k], data.runs[k + 1]];
    if (!Number.isInteger(length) || length < 1) throw new Error('Not a block sculpture');
    cells.fill(Number.isInteger(color) && color > 0 && color <= PALETTE.length ? color : 0, i, i + length);
    i += length;
  }
  return cells;
}

// --- Finding blocks ---------------------------------------------------------------------------

const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/**
 * The first block along a ray, in cell units, and which side it hits. The ground counts too, as a
 * cell with y = -1. Returns `null` when the ray misses everything.
 */
export function march(cells, origin, direction) {
  let enter = 0;
  let leave = Infinity;
  let side = 1;
  for (const axis of [0, 1, 2]) {
    if (Math.abs(direction[axis]) < 1e-9) {
      if (origin[axis] < 0 || origin[axis] > SIZE) return null;
      continue;
    }
    const [a, b] = [-origin[axis] / direction[axis], (SIZE - origin[axis]) / direction[axis]];
    if (Math.min(a, b) > enter) {
      enter = Math.min(a, b);
      side = axis;
    }
    leave = Math.min(leave, Math.max(a, b));
  }
  if (enter >= leave) return null;
  const start = origin.map((value, axis) => value + direction[axis] * (enter + 1e-7));
  const cell = start.map((value) => Math.min(SIZE - 1, Math.max(0, Math.floor(value))));
  const step = direction.map((value) => Math.sign(value));
  const next = cell.map((value, axis) => (step[axis] === 0 ? Infinity : (value + (step[axis] > 0 ? 1 : 0) - origin[axis]) / direction[axis]));
  const stride = direction.map((value) => (value === 0 ? Infinity : Math.abs(1 / value)));
  for (;;) {
    const normal = [0, 0, 0];
    normal[side] = -step[side];
    if (get(cells, ...cell)) return { cell, normal, color: get(cells, ...cell) };
    side = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2;
    cell[side] += step[side];
    next[side] += stride[side];
    if (cell[side] >= 0 && cell[side] < SIZE) continue;
    return side === 1 && cell[1] < 0 ? { cell, normal: [0, 1, 0], color: 0 } : null;
  }
}

// --- Drawing ------------------------------------------------------------------------------------

/** For each side: the way it faces, and the two directions along it, so that u × v faces out. */
const FACES = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const DIM = [0.5, 0.68, 0.84, 1];

/**
 * The faces that can be seen, as numbers for a mesh. Corners tucked in between other blocks are
 * darker, which makes every nook look deep. `colors` are `[r, g, b]` by color number.
 */
export function faces(cells, colors) {
  const out = { positions: [], normals: [], uvs: [], colors: [], indices: [] };
  const isSolid = (x, y, z) => y < 0 || get(cells, x, y, z) > 0;
  for (let i = 0; i < COUNT; i++) {
    if (!cells[i]) continue;
    const [x, y, z] = [i % SIZE, Math.floor(i / SIZE / SIZE), Math.floor(i / SIZE) % SIZE];
    const [r, g, b] = colors[cells[i]];
    for (const [n, u, v] of FACES) {
      const [nx, ny, nz] = [x + n[0], y + n[1], z + n[2]];
      if (isSolid(nx, ny, nz)) continue;
      const start = out.positions.length / 3;
      const light = CORNERS.map(([s, t]) => {
        const one = isSolid(nx + u[0] * s, ny + u[1] * s, nz + u[2] * s);
        const two = isSolid(nx + v[0] * t, ny + v[1] * t, nz + v[2] * t);
        const both = isSolid(nx + u[0] * s + v[0] * t, ny + u[1] * s + v[1] * t, nz + u[2] * s + v[2] * t);
        return DIM[one && two ? 0 : 3 - one - two - both];
      });
      CORNERS.forEach(([s, t], k) => {
        out.positions.push(x + 0.5 + (n[0] + u[0] * s + v[0] * t) / 2, y + 0.5 + (n[1] + u[1] * s + v[1] * t) / 2, z + 0.5 + (n[2] + u[2] * s + v[2] * t) / 2);
        out.normals.push(...n);
        out.uvs.push((s + 1) / 2, (1 - t) / 2);
        out.colors.push(r * light[k], g * light[k], b * light[k]);
      });
      // Splits the square along its brighter diagonal, so the shading stays even.
      const turned = light[0] + light[2] < light[1] + light[3] ? [1, 2, 3, 1, 3, 0] : [0, 1, 2, 0, 2, 3];
      for (const k of turned) out.indices.push(start + k);
    }
  }
  return out;
}

// --- Undo -----------------------------------------------------------------------------------------

const LIMIT = 120;

export class History {
  constructor(state) {
    this.state = state;
    this.past = [];
    this.future = [];
  }

  push(state) {
    this.past.push(this.state);
    if (this.past.length > LIMIT) this.past.shift();
    this.future = [];
    this.state = state;
  }

  #step(from, to) {
    if (from.length === 0) return false;
    to.push(this.state);
    this.state = from.pop();
    return true;
  }

  undo() {
    return this.#step(this.past, this.future);
  }

  redo() {
    return this.#step(this.future, this.past);
  }
}
