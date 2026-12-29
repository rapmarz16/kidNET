/**
 * The engineering behind the lab: a pin-jointed truss worked out with the direct stiffness method,
 * the same idea real engineers use. Lengths are in meters and forces in kilonewtons (kN). A joint is
 * `"column,row"` on the level's grid, where row 0 is the road. Nothing in here touches the page.
 */

/**
 * `pull` and `push` are the most a beam can take when it is stretched or squashed, `stiffness` is
 * E × A, and `weight` and `price` are per meter. `sturdy` says how well it keeps from buckling, and
 * `reach` is the longest single piece, in squares of the grid.
 */
export const MATERIALS = {
  wood: { name: 'Wood', pull: 150, push: 150, stiffness: 1.7e5, weight: 0.25, price: 10, sturdy: 1.6, reach: 2.3, about: 'Cheap and good at everything, as long as the job is not too hard.' },
  bamboo: { name: 'Bamboo', pull: 210, push: 85, stiffness: 1.5e5, weight: 0.12, price: 8, sturdy: 1.6, reach: 2.3, about: 'Light and cheap. Great when it is pulled, weak when it is squashed.' },
  cable: { name: 'Cable', pull: 260, push: 0, stiffness: 4e5, weight: 0.1, price: 12, sturdy: 1, reach: 5.1, about: 'Very strong when pulled and reaches far, but it goes floppy if you push it.' },
  stone: { name: 'Stone', pull: 30, push: 650, stiffness: 8e5, weight: 1.6, price: 13, sturdy: 5, reach: 1.5, about: 'A giant when it is squashed. Pull it and it cracks. Perfect for arches.' },
  steel: { name: 'Steel', pull: 400, push: 400, stiffness: 6e5, weight: 0.6, price: 24, sturdy: 1.6, reach: 2.3, about: 'Strong both ways. Save it for the beams that work hardest.' },
  titanium: { name: 'Titanium', pull: 800, push: 800, stiffness: 9e5, weight: 0.35, price: 36, sturdy: 2.2, reach: 2.3, about: 'Super strong and light, but it costs a fortune. Use just a little.' },
  road: { name: 'Road', pull: 900, push: 900, stiffness: 9e5, weight: 3, price: 0, sturdy: 1.6, reach: 1 },
};
/** Each car is a pair of axles. Two trusses share a train, so each carries half of `load`. */
export const CARS = {
  handcar: { length: 2.4, load: 70 },
  tram: { length: 4, load: 130 },
  engine: { length: 3.8, load: 190 },
  diesel: { length: 4.2, load: 240 },
  express: { length: 4.4, load: 180 },
  wagon: { length: 3.4, load: 110 },
  coach: { length: 3.8, load: 95 },
  tanker: { length: 3.6, load: 160 },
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

/** Some places must stay clear, such as a channel for tall ships. */
const isInside = ([left, low, right, high], x, y) => x > left + 0.01 && x < right - 0.01 && y > low + 0.01 && y < high - 0.01;
const isKeptClear = (level, [ax, ay], [bx, by]) => (level.keepOut ?? []).some((zone) =>
  Array.from({ length: 19 }, (_, i) => (i + 1) / 20).some((t) => isInside(zone, ax + (bx - ax) * t, ay + (by - ay) * t)));

export const isOnGrid = (level, [column, row]) => column >= 0 && column <= level.panels && row <= level.up && row >= -level.down
  && !(level.keepOut ?? []).some((zone) => isInside(zone, column, row));

/**
 * The beams that one drag makes, or `null` when it cannot be built. A beam that runs over other grid
 * points is cut there, so it is joined to everything it touches. A cable always hangs in one piece.
 */
export function beamsBetween(level, a, b, kind = 'wood') {
  const [from, to] = [cellOf(a), cellOf(b)];
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const parts = kind === 'cable' ? Math.min(1, divisor(dx, dy)) : divisor(dx, dy);
  if (parts === 0 || !isOnGrid(level, from) || !isOnGrid(level, to) || isKeptClear(level, from, to)) return null;
  const [sx, sy] = [dx / parts, dy / parts];
  if (Math.hypot(sx, sy) > MATERIALS[kind].reach) return null;
  // The road is already there.
  if (sy === 0 && from[1] === 0) return [];
  return Array.from({ length: parts }, (_, i) =>
    beamId(keyOf(from[0] + sx * i, from[1] + sy * i), keyOf(from[0] + sx * (i + 1), from[1] + sy * (i + 1))));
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
export function limitOf({ kind, slender }, force) {
  const { pull, push, sturdy } = MATERIALS[kind];
  return force >= 0 ? pull : push * Math.min(1, sturdy / slender ** 2);
}

/**
 * Finds the parts that carry nothing: loose ends, and pieces that touch neither the road nor the rock.
 * They hang there without making the rest of the bridge any weaker.
 */
function markIdle(joints, members) {
  const isHeld = ({ key, fixed }) => fixed !== '' || key.endsWith(',0');
  const reached = new Set(joints.flatMap((joint, i) => (isHeld(joint) ? [i] : [])));
  for (let grew = true; grew;) {
    grew = false;
    for (const { a, b } of members) {
      if (reached.has(a) === reached.has(b)) continue;
      reached.add(a).add(b);
      grew = true;
    }
  }
  for (const member of members) member.isIdle = !reached.has(member.a);
  for (let changed = true; changed;) {
    changed = false;
    const count = new Map();
    for (const { a, b, isIdle } of members) if (!isIdle) for (const i of [a, b]) count.set(i, (count.get(i) ?? 0) + 1);
    for (const member of members) {
      if (member.isIdle || ![member.a, member.b].some((i) => count.get(i) === 1 && !isHeld(joints[i]))) continue;
      member.isIdle = changed = true;
    }
  }
  const busy = new Set(members.flatMap(({ a, b, isIdle }) => (isIdle ? [] : [a, b])));
  joints.forEach((joint, i) => (joint.isIdle = !busy.has(i)));
}

/**
 * Gets a bridge ready for loads. `beams` maps beam names to materials. Returns the joints and members
 * with `solve(loads, sideways)`. When something can move freely, `isStable` is false and `loose` lists
 * the ways it can move, each as a small `[x, y]` for every joint.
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
    const { stiffness, weight } = MATERIALS[kind];
    members.push({ id, kind, a, b, length, c: dx / length, s: dy / length, k: stiffness / length, weight: weight * length, slender: length / level.step });
  };
  for (let i = 0; i < level.panels; i++) join(beamId(keyOf(i, 0), keyOf(i + 1, 0)), 'road');
  for (const [id, kind] of Object.entries(beams)) join(id, kind);
  markIdle(joints, members);

  // Only directions that are free to move get an equation.
  const free = new Int32Array(joints.length * 2).fill(-1);
  let size = 0;
  joints.forEach(({ fixed, isIdle }, i) => {
    if (isIdle) return;
    if (!fixed.includes('x')) free[i * 2] = size++;
    if (!fixed.includes('y')) free[i * 2 + 1] = size++;
  });
  const spread = (values) => joints.map((_, i) => [0, 1].map((axis) => (free[i * 2 + axis] >= 0 ? values[free[i * 2 + axis]] : 0)));

  /** Slack cables hold nothing, so every set of slack cables has equations of its own. */
  const systems = new Map();
  const systemFor = (slack) => {
    const name = [...slack].sort((a, b) => a - b).join();
    if (systems.has(name)) return systems.get(name);
    const matrix = Array.from({ length: size }, () => new Float64Array(size));
    members.forEach(({ a, b, c, s, k, isIdle }, m) => {
      if (isIdle || slack.has(m)) return;
      const at = [free[a * 2], free[a * 2 + 1], free[b * 2], free[b * 2 + 1]];
      const along = [-c, -s, c, s];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (at[i] >= 0 && at[j] >= 0) matrix[at[i]][at[j]] += k * along[i] * along[j];
    });
    const system = { matrix, empty: factor(matrix) };
    systems.set(name, system);
    return system;
  };
  const whole = systemFor(new Set());
  const isStable = whole.empty.length === 0;
  const own = new Float64Array(joints.length);
  for (const { a, b, weight, isIdle } of members) {
    if (isIdle) continue;
    own[a] += weight / 2;
    own[b] += weight / 2;
  }
  let lastSlack = new Set();

  /**
   * `loads` are kN pulling down on each joint and `sideways` are kN pushing it to the right. Returns how
   * joints move, and pull (+) or push (−) by member. `isFloppy` means the cables could not hold it.
   */
  const solve = (loads, sideways = null) => {
    let slack = lastSlack;
    let shift;
    let forces;
    let isFloppy = false;
    for (let round = 0; ; round++) {
      const { empty } = systemFor(slack);
      let { matrix } = systemFor(slack);
      if (empty.length > 0) {
        // Start again from tight cables before giving up on them.
        if (round === 0 && slack.size > 0) {
          slack = new Set();
          continue;
        }
        isFloppy = true;
        ({ matrix } = whole);
      }
      const right = new Float64Array(size);
      joints.forEach((_, i) => {
        if (free[i * 2] >= 0) right[free[i * 2]] = sideways?.[i] ?? 0;
        if (free[i * 2 + 1] >= 0) right[free[i * 2 + 1]] = -(own[i] + (loads[i] ?? 0));
      });
      shift = spread(substitute(matrix, right));
      forces = members.map(({ a, b, c, s, k, isIdle }) => (isIdle ? 0 : k * (c * (shift[b][0] - shift[a][0]) + s * (shift[b][1] - shift[a][1]))));
      const next = new Set(members.flatMap(({ kind }, m) => (kind === 'cable' && forces[m] < -1e-6 ? [m] : [])));
      const isSettled = next.size === slack.size && [...next].every((m) => slack.has(m));
      if (isSettled || isFloppy || round > 14) break;
      slack = next;
    }
    lastSlack = isFloppy ? new Set() : slack;
    members.forEach(({ kind }, m) => {
      if (kind === 'cable') forces[m] = Math.max(0, forces[m]);
    });
    const ratios = members.map((member, i) => (forces[i] === 0 ? 0 : Math.abs(forces[i]) / limitOf(member, forces[i])));
    const sag = joints.reduce((most, { key }, i) => (key.endsWith(',0') ? Math.max(most, -shift[i][1]) : most), 0);
    return { shift, forces, ratios, sag, isFloppy };
  };
  const loose = whole.empty.map((pivot) => spread(freeMotion(whole.matrix, whole.empty, pivot)));
  return { level, joints, members, own, isStable, loose, solve, jointOf: (key) => index.get(key) };
}

/**
 * Splits a symmetric matrix into L·D·Lᵀ in place. Returns the rows that nothing holds: a bridge with
 * any of those can move without a single beam changing its length.
 */
function factor(m) {
  const n = m.length;
  const empty = [];
  let largest = 0;
  for (let i = 0; i < n; i++) largest = Math.max(largest, m[i][i]);
  for (let j = 0; j < n; j++) {
    let d = m[j][j];
    for (let k = 0; k < j; k++) d -= m[j][k] ** 2 * m[k][k];
    if (d < largest * 1e-7) {
      empty.push(j);
      for (let i = j; i < n; i++) m[i][j] = 0;
      continue;
    }
    m[j][j] = d;
    for (let i = j + 1; i < n; i++) {
      let sum = m[i][j];
      for (let k = 0; k < j; k++) sum -= m[i][k] * m[j][k] * m[k][k];
      m[i][j] = sum / d;
    }
  }
  return empty;
}
function substitute(m, right) {
  const n = m.length;
  for (let i = 0; i < n; i++) for (let k = 0; k < i; k++) right[i] -= m[i][k] * right[k];
  for (let i = 0; i < n; i++) right[i] = m[i][i] === 0 ? 0 : right[i] / m[i][i];
  for (let i = n - 1; i >= 0; i--) for (let k = i + 1; k < n; k++) right[i] -= m[k][i] * right[k];
  return right;
}
/** The movement that belongs to one empty row, with its largest part set to 1. */
function freeMotion(m, empty, pivot) {
  const move = new Float64Array(m.length);
  move[pivot] = 1;
  for (let i = pivot - 1; i >= 0; i--) {
    if (empty.includes(i)) continue;
    for (let k = i + 1; k <= pivot; k++) move[i] -= m[k][i] * move[k];
  }
  const most = move.reduce((largest, part) => Math.max(largest, Math.abs(part)), 0);
  return move.map((part) => part / most);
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

/** Wind and earthquakes push every joint to one side. `side` goes from -1 to 1. */
export function sidewaysAt(bridge, loads, side) {
  const { wind = 0, quake = 0 } = bridge.level;
  if (!side || (!wind && !quake)) return null;
  return bridge.joints.map(({ fixed, isIdle }, i) => (fixed.includes('x') || isIdle ? 0 : side * (wind + quake * (bridge.own[i] + loads[i]))));
}
export const isShaken = (level) => Boolean(level.wind || level.quake);

/** The most the road may sag for the third star. */
export const sagLimit = (level) => level.sag ?? widthOf(level) / 1500;

/**
 * Sends the whole train across in small steps, and in a storm with a push from both sides. Reports the
 * hardest moment, and in `worst` the hardest moment of every single beam.
 */
export function testBridge(level, beams, steps = 160) {
  const bridge = prepare(level, beams);
  const cost = costOf(level, beams);
  const looseJoints = bridge.joints.flatMap(({ key }, i) => (bridge.loose.some((move) => Math.hypot(...move[i]) > 0.02) ? [key] : []));
  const result = {
    bridge, cost, looseJoints, isStable: bridge.isStable, isFloppy: false, isSafe: false, stress: 0, sag: 0, weakest: null, breaksAt: null, stars: 0,
    idle: bridge.members.filter(({ isIdle }) => isIdle).map(({ id }) => id),
    worst: Object.fromEntries(bridge.members.map(({ id }) => [id, { ratio: 0, force: 0 }])),
  };
  if (!bridge.isStable) return result;
  const total = widthOf(level) + trainLength(level);
  const sides = isShaken(level) ? [0, -1, 1] : [0];
  for (let i = 0; i <= steps; i++) {
    const front = (i / steps) * total;
    const loads = loadsAt(bridge, front);
    for (const side of sides) {
      const { ratios, forces, sag, isFloppy } = bridge.solve(loads, sidewaysAt(bridge, loads, side));
      if (isFloppy) {
        result.isFloppy = true;
        result.breaksAt ??= front;
        continue;
      }
      ratios.forEach((ratio, k) => {
        const { id } = bridge.members[k];
        if (ratio > result.worst[id].ratio) result.worst[id] = { ratio, force: forces[k] };
        if (ratio <= result.stress) return;
        result.stress = ratio;
        result.weakest = id;
        if (ratio > 1) result.breaksAt ??= front;
      });
      result.sag = Math.max(result.sag, sag);
    }
  }
  result.isSafe = !result.isFloppy && result.stress <= 1;
  result.stars = starsFor(level, result);
  return result;
}

export const starsFor = (level, { isSafe, cost, sag }) => (isSafe ? 1 + (cost <= level.budget) + (sag <= sagLimit(level)) : 0);

/** One number for how far a bridge is from holding. Loose joints count most, then every overload. */
function troubleOf({ isStable, isFloppy, stress, worst, bridge }) {
  if (!isStable) return 1e4 * (1 + bridge.loose.length);
  if (isFloppy) return 5e3;
  if (stress <= 1) return stress;
  return 1 + Object.values(worst).reduce((sum, { ratio }) => sum + Math.min(50, Math.max(0, ratio - 0.98)), 0);
}

/**
 * Looks for the one change that helps a bridge most: a new beam or a stronger one. Falls back to the
 * next beam of a design that works. Returns `{ id, kind, was }`, or `null` when nothing needs fixing.
 */
export function suggestFix(level, beams) {
  const test = (next) => troubleOf(testBridge(level, next, 28));
  const now = testBridge(level, beams, 28);
  if (now.isSafe) return null;
  const before = troubleOf(now);
  const spots = now.isStable && now.weakest ? now.weakest.split('|').map(cellOf) : now.looseJoints.map(cellOf);
  const isNear = ([x, y]) => spots.some(([sx, sy]) => Math.abs(sx - x) <= 1 && Math.abs(sy - y) <= 1);
  const braces = now.isStable && level.materials.includes('steel') ? ['wood', 'steel'] : ['wood'];
  const options = [];
  if (now.isStable && beams[now.weakest]) {
    for (const kind of level.materials) if (kind !== beams[now.weakest]) options.push({ id: now.weakest, kind, was: beams[now.weakest] });
  }
  const keys = now.bridge.joints.map(({ key }) => key);
  keys.forEach((a, i) => {
    for (const b of keys.slice(i + 1)) {
      if (!isNear(cellOf(a)) && !isNear(cellOf(b))) continue;
      const list = beamsBetween(level, a, b);
      if (list?.length === 1 && !beams[list[0]]) for (const kind of braces) options.push({ id: list[0], kind, was: null });
    }
  });
  const extra = ({ id, kind, was }) => lengthOf(level, id) * (MATERIALS[kind].price - (was ? MATERIALS[was].price : 0));
  let best = null;
  for (const option of options) {
    const trouble = test({ ...beams, [option.id]: option.kind });
    if (trouble > before * 0.985) continue;
    // Anything that holds is good enough, so then the cheaper one wins.
    const score = trouble <= 1 ? extra(option) / 1e4 : trouble + extra(option) / 1e4;
    if (!best || score < best.score) best = { ...option, score };
  }
  if (best) return { id: best.id, kind: best.kind, was: best.was };
  const missing = Object.entries(level.example ?? {}).filter(([id]) => !beams[id]);
  const touches = ([id]) => id.split('|').some((key) => keys.includes(key));
  const [id, kind] = missing.find(touches) ?? missing[0] ?? [];
  return id ? { id, kind, was: null } : null;
}
