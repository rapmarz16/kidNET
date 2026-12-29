/**
 * The engineering behind the lab: a pin-jointed truss worked out with the direct stiffness method,
 * the same idea real engineers use. Lengths are in meters and forces in kilonewtons (kN). A joint is
 * `"column,row"` on the level's grid, where row 0 is the road. Nothing in here touches the page.
 */

/** `strength` is the most a beam can take, `stiffness` is E × A, and `weight` and `price` are per meter. */
export const MATERIALS = {
  wood: { name: 'Wood', strength: 150, stiffness: 1.7e5, weight: 0.25, price: 10 },
  steel: { name: 'Steel', strength: 400, stiffness: 6e5, weight: 0.6, price: 24 },
  road: { name: 'Road', strength: 900, stiffness: 9e5, weight: 3, price: 0 },
};
/** Each car is a pair of axles. Two trusses share a train, so each carries half of `load`. */
export const CARS = {
  engine: { length: 3.8, load: 190 },
  wagon: { length: 3.4, load: 110 },
};
const COUPLING = 0.5;

export const keyOf = (column, row) => `${column},${row}`;
export const cellOf = (key) => key.split(',').map(Number);
const divisor = (a, b) => (b === 0 ? Math.abs(a) : divisor(b, a % b));

/** Beams always go from the smaller joint name to the larger, so each pair has one name. */
export function beamId(a, b) {
  const [[ax, ay], [bx, by]] = [cellOf(a), cellOf(b)];
  return ax < bx || (ax === bx && ay <= by) ? `${a}|${b}` : `${b}|${a}`;
}

export const isOnGrid = (level, [column, row]) => column >= 0 && column <= level.panels && row <= level.up && row >= -level.down;

/**
 * The beams that one drag makes, or `null` when it is too long. A beam that runs over other grid
 * points is cut there, so it is joined to everything it touches.
 */
export function beamsBetween(level, a, b) {
  const [from, to] = [cellOf(a), cellOf(b)];
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const parts = divisor(dx, dy);
  if (parts === 0 || !isOnGrid(level, from) || !isOnGrid(level, to)) return null;
  const [sx, sy] = [dx / parts, dy / parts];
  if (Math.hypot(sx, sy) > 2.3) return null;
  const beams = Array.from({ length: parts }, (_, i) =>
    beamId(keyOf(from[0] + sx * i, from[1] + sy * i), keyOf(from[0] + sx * (i + 1), from[1] + sy * (i + 1))));
  // The road is already there.
  return beams.filter((id) => !(sy === 0 && from[1] === 0 && id));
}

export const mirrored = (level, id) => {
  const [a, b] = id.split('|').map((key) => {
    const [column, row] = cellOf(key);
    return keyOf(level.panels - column, row);
  });
  return beamId(a, b);
};

export const widthOf = (level) => level.panels * level.step;
export const lengthOf = (level, id) => {
  const [a, b] = id.split('|').map(cellOf);
  return Math.hypot(a[0] - b[0], a[1] - b[1]) * level.step;
};
export const costOf = (level, beams) => Math.round(Object.entries(beams).reduce((sum, [id, kind]) => sum + lengthOf(level, id) * MATERIALS[kind].price, 0));

/** How much a beam can take. Long, thin beams that are squashed bend out sideways: they buckle. */
export function limitOf({ strength, slender }, force) {
  return force >= 0 ? strength : strength * Math.min(1, 1.6 / slender ** 2);
}

/**
 * Gets a bridge ready for loads. `beams` maps beam names to `wood` or `steel`. Returns the joints and
 * members with `solve(loads)`, or `isStable: false` when something can move freely.
 */
export function prepare(level, beams) {
  const index = new Map();
  const joints = [];
  const jointAt = (key) => {
    if (!index.has(key)) {
      const [column, row] = cellOf(key);
      index.set(key, joints.length);
      joints.push({ key, x: column * level.step, y: row * level.step, fixed: level.supports[key] ?? '' });
    }
    return index.get(key);
  };
  const members = [];
  const join = (id, kind) => {
    const [a, b] = id.split('|').map(jointAt);
    const [dx, dy] = [joints[b].x - joints[a].x, joints[b].y - joints[a].y];
    const length = Math.hypot(dx, dy);
    const { stiffness, strength, weight } = MATERIALS[kind];
    members.push({ id, kind, a, b, length, c: dx / length, s: dy / length, k: stiffness / length, strength, weight: weight * length, slender: length / level.step });
  };
  for (let i = 0; i < level.panels; i++) join(beamId(keyOf(i, 0), keyOf(i + 1, 0)), 'road');
  for (const [id, kind] of Object.entries(beams)) join(id, kind);

  // Only directions that are free to move get an equation.
  const free = new Int32Array(joints.length * 2).fill(-1);
  let size = 0;
  joints.forEach(({ fixed }, i) => {
    if (!fixed.includes('x')) free[i * 2] = size++;
    if (!fixed.includes('y')) free[i * 2 + 1] = size++;
  });
  const matrix = Array.from({ length: size }, () => new Float64Array(size));
  for (const { a, b, c, s, k } of members) {
    const at = [free[a * 2], free[a * 2 + 1], free[b * 2], free[b * 2 + 1]];
    const along = [-c, -s, c, s];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (at[i] >= 0 && at[j] >= 0) matrix[at[i]][at[j]] += k * along[i] * along[j];
  }
  const isStable = factor(matrix);
  const own = new Float64Array(joints.length);
  for (const { a, b, weight } of members) {
    own[a] += weight / 2;
    own[b] += weight / 2;
  }

  /** `loads` are kN pulling down on each joint. Returns how joints move, and pull (+) or push (−) by member. */
  const solve = (loads) => {
    const right = new Float64Array(size);
    joints.forEach((_, i) => {
      if (free[i * 2 + 1] >= 0) right[free[i * 2 + 1]] = -(own[i] + (loads[i] ?? 0));
    });
    const moved = substitute(matrix, right);
    const shift = joints.map((_, i) => [0, 1].map((axis) => (free[i * 2 + axis] >= 0 ? moved[free[i * 2 + axis]] : 0)));
    const forces = members.map(({ a, b, c, s, k }) => k * (c * (shift[b][0] - shift[a][0]) + s * (shift[b][1] - shift[a][1])));
    const ratios = members.map((member, i) => Math.abs(forces[i]) / limitOf(member, forces[i]));
    const sag = joints.reduce((most, { key }, i) => (key.endsWith(',0') ? Math.max(most, -shift[i][1]) : most), 0);
    return { shift, forces, ratios, sag };
  };
  return { level, joints, members, isStable, solve, jointOf: (key) => index.get(key) };
}

/** Splits a symmetric matrix into L·D·Lᵀ in place. Returns `false` when it has no single answer. */
function factor(m) {
  const n = m.length;
  let largest = 0;
  for (let i = 0; i < n; i++) largest = Math.max(largest, m[i][i]);
  for (let j = 0; j < n; j++) {
    let d = m[j][j];
    for (let k = 0; k < j; k++) d -= m[j][k] ** 2 * m[k][k];
    if (d < largest * 1e-7) return false;
    m[j][j] = d;
    for (let i = j + 1; i < n; i++) {
      let sum = m[i][j];
      for (let k = 0; k < j; k++) sum -= m[i][k] * m[j][k] * m[k][k];
      m[i][j] = sum / d;
    }
  }
  return true;
}
function substitute(m, right) {
  const n = m.length;
  for (let i = 0; i < n; i++) for (let k = 0; k < i; k++) right[i] -= m[i][k] * right[k];
  for (let i = 0; i < n; i++) right[i] /= m[i][i];
  for (let i = n - 1; i >= 0; i--) for (let k = i + 1; k < n; k++) right[i] -= m[k][i] * right[k];
  return right;
}

// --- The train ------------------------------------------------------------------------------

/** The middle of each car when the front of the train is at `front`, measured from the left bank. */
export function carsAt(level, front) {
  let nose = front;
  return level.train.map((kind) => {
    const { length, load } = CARS[kind];
    const middle = nose - length / 2;
    nose -= length + COUPLING;
    return { kind, middle, length, load };
  });
}
export const trainLength = (level) => level.train.reduce((sum, kind) => sum + CARS[kind].length + COUPLING, -COUPLING);

/** Shares every axle between the two road joints next to it. */
export function loadsAt(bridge, front) {
  const { level, joints } = bridge;
  const loads = new Float64Array(joints.length);
  const width = widthOf(level);
  for (const { middle, length, load } of carsAt(level, front)) {
    for (const axle of [middle - length * 0.3, middle + length * 0.3]) {
      if (axle <= 0 || axle >= width) continue;
      const i = Math.min(level.panels - 1, Math.floor(axle / level.step));
      const t = axle / level.step - i;
      loads[bridge.jointOf(keyOf(i, 0))] += (load / 4) * (1 - t);
      loads[bridge.jointOf(keyOf(i + 1, 0))] += (load / 4) * t;
    }
  }
  return loads;
}

/** The most the road may sag for the third star. */
export const sagLimit = (level) => widthOf(level) / 1500;

/** Sends the whole train across in small steps and reports the hardest moment of every kind. */
export function testBridge(level, beams, steps = 160) {
  const bridge = prepare(level, beams);
  const cost = costOf(level, beams);
  const result = { isStable: bridge.isStable, isSafe: false, cost, stress: 0, sag: 0, weakest: null, breaksAt: null, stars: 0 };
  if (!bridge.isStable) return result;
  const total = widthOf(level) + trainLength(level);
  for (let i = 0; i <= steps; i++) {
    const front = (i / steps) * total;
    const { ratios, sag } = bridge.solve(loadsAt(bridge, front));
    ratios.forEach((ratio, k) => {
      if (ratio <= result.stress) return;
      result.stress = ratio;
      result.weakest = bridge.members[k].id;
      if (ratio > 1) result.breaksAt ??= front;
    });
    result.sag = Math.max(result.sag, sag);
  }
  result.isSafe = result.stress <= 1;
  result.stars = starsFor(level, result);
  return result;
}

export const starsFor = (level, { isSafe, cost, sag }) => (isSafe ? 1 + (cost <= level.budget) + (sag <= sagLimit(level)) : 0);
