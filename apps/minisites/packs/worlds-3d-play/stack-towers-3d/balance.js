/**
 * How a tower balances. Pieces stand level, so everything here is seen from above, as `[x, z]`
 * points. A stack stays up while the middle of its weight is above the area that carries it.
 */
export const BASE_TOP = 0.6;
const LEVEL = 1e-6;

const square = (w, d, x = 0, z = 0) => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];
const ring = (sides, radius, turn = 0) => Array.from({ length: sides }, (_, i) => {
  const angle = turn + (i / sides) * Math.PI * 2;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
});

/**
 * The papers to fold. `parts` are flat outlines without dents, each from `low` to `high`; together
 * they make the piece. Its feet are the parts that start at 0, and others rest on its highest parts.
 */
export const SHAPES = {
  cube: { name: 'Water bomb', parts: [{ outline: square(1.9, 1.9), low: 0, high: 1.15 }] },
  beam: { name: 'Long beam', parts: [{ outline: square(3.5, 1.05), low: 0, high: 0.7 }] },
  sheet: { name: 'Wide tray', parts: [{ outline: square(2.7, 2.7), low: 0, high: 0.45 }] },
  hexagon: { name: 'Hexagon box', parts: [{ outline: ring(6, 1.25), low: 0, high: 0.95 }] },
  lantern: { name: 'Lantern', parts: [{ outline: ring(8, 0.85, Math.PI / 8), low: 0, high: 1.6 }] },
  wedge: { name: 'Triangle box', parts: [{ outline: ring(3, 1.55, Math.PI / 6), low: 0, high: 0.9 }] },
  corner: { name: 'Corner', parts: [{ outline: square(2.6, 1.1, 0, -0.75), low: 0, high: 0.85 }, { outline: square(1.1, 1.5, -0.75, 0.55), low: 0, high: 0.85 }] },
  bridge: { name: 'Bridge', parts: [{ outline: square(0.8, 1.3, -1.15), low: 0, high: 0.7 }, { outline: square(0.8, 1.3, 1.15), low: 0, high: 0.7 }, { outline: square(3.1, 1.3), low: 0.7, high: 1.15 }] },
};

export const BASE = { shape: null, height: BASE_TOP, parts: [{ outline: ring(8, 1.75, Math.PI / 8), low: 0, high: BASE_TOP }], y: 0, middle: [0, 0], weight: 0, lift: 0 };

/** Turns `[x, z]` round, and moves it. */
const placed = (outline, [x, z], turn) => {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return outline.map(([px, pz]) => [x + px * c - pz * s, z + px * s + pz * c]);
};

export function areaOf(outline) {
  return outline.reduce((sum, [x, z], i) => {
    const [nx, nz] = outline[(i + 1) % outline.length];
    return sum + (x * nz - nx * z) / 2;
  }, 0);
}

function middleOf(outline) {
  const area = areaOf(outline);
  let [x, z] = [0, 0];
  outline.forEach(([ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length];
    const cross = ax * bz - bx * az;
    x += (ax + bx) * cross;
    z += (az + bz) * cross;
  });
  return [x / (6 * area), z / (6 * area)];
}

/** The part that two outlines without dents share. */
export function overlap(a, b) {
  let left = a;
  for (let i = 0; i < b.length && left.length > 0; i++) {
    const [[ax, az], [bx, bz]] = [b[i], b[(i + 1) % b.length]];
    const inside = ([x, z]) => (bx - ax) * (z - az) - (bz - az) * (x - ax);
    left = left.flatMap((point, k) => {
      const before = left[(k + left.length - 1) % left.length];
      const [now, last] = [inside(point), inside(before)];
      const t = last / (last - now);
      const cross = [before[0] + (point[0] - before[0]) * t, before[1] + (point[1] - before[1]) * t];
      if (now >= 0) return last < 0 ? [cross, point] : [point];
      return last > 0 ? [cross] : [];
    });
  }
  return left.length >= 3 && areaOf(left) > 0.004 ? left : null;
}

/** A tight band around points, anticlockwise. */
export function hull(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const chain = [];
    for (const point of list) {
      while (chain.length > 1) {
        const [a, b] = chain.slice(-2);
        if ((b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]) > 1e-9) break;
        chain.pop();
      }
      chain.push(point);
    }
    return chain.slice(0, -1);
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/** How far a point is inside a band, and the edge it is nearest to. Outside is below 0. */
export function margin(band, [x, z]) {
  let best = { room: Infinity, edge: null };
  band.forEach(([ax, az], i) => {
    const [bx, bz] = band[(i + 1) % band.length];
    const long = Math.hypot(bx - ax, bz - az) || 1;
    const room = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / long;
    if (room < best.room) best = { room, edge: [[ax, az], [bx, bz]] };
  });
  return best;
}

/** A piece above the tower, before it has landed. */
export function makePiece(shape, at, turn) {
  const parts = SHAPES[shape].parts.map((part) => ({ ...part, outline: placed(part.outline, at, turn) }));
  let [weight, x, z, lift] = [0, 0, 0, 0];
  for (const { outline, low, high } of parts) {
    const share = areaOf(outline) * (high - low);
    const [mx, mz] = middleOf(outline);
    weight += share;
    x += mx * share;
    z += mz * share;
    lift += ((low + high) / 2) * share;
  }
  return { shape, at: [...at], turn, parts, height: Math.max(...parts.map(({ high }) => high)), weight, middle: [x / weight, z / weight], lift: lift / weight };
}

/**
 * Drops a piece straight down onto the tower. Returns it with its height `y`, the indices it rests
 * on and the band around where it touches, or `null` if it misses the tower.
 */
export function land(tower, piece) {
  let y = -Infinity;
  let touches = [];
  tower.forEach((other, index) => {
    for (const mine of piece.parts) {
      for (const theirs of other.parts) {
        const shared = overlap(mine.outline, theirs.outline);
        if (!shared) continue;
        const level = other.y + theirs.high - mine.low;
        if (level > y + LEVEL) [y, touches] = [level, []];
        if (Math.abs(level - y) <= LEVEL) touches.push({ index, shared });
      }
    }
  });
  if (touches.length === 0) return null;
  return { ...piece, y, restsOn: [...new Set(touches.map(({ index }) => index))], band: hull(touches.flatMap(({ shared }) => shared)) };
}

/** Everything that stands on piece `index`, and the piece itself. */
export function carriedBy(tower, index) {
  const stack = new Set([index]);
  for (let i = index + 1; i < tower.length; i++) if (tower[i].restsOn.some((under) => stack.has(under))) stack.add(i);
  return [...stack];
}

/**
 * The weakest joint of the tower. `wind` pushes higher parts further. `room` is how far the middle
 * of the weight is from the edge that it would tip over: below 0 the stack falls.
 */
export function weakest(tower, wind = [0, 0]) {
  let best = { room: Infinity };
  for (let index = 1; index < tower.length; index++) {
    const stack = carriedBy(tower, index);
    const foot = tower[index].y;
    let [weight, x, z, lift] = [0, 0, 0, 0];
    for (const each of stack) {
      const piece = tower[each];
      weight += piece.weight;
      x += piece.middle[0] * piece.weight;
      z += piece.middle[1] * piece.weight;
      lift += (piece.y + piece.lift - foot) * piece.weight;
    }
    const above = lift / weight;
    const middle = [x / weight + wind[0] * above, z / weight + wind[1] * above];
    const { room, edge } = margin(tower[index].band, middle);
    if (room < best.room) best = { room, edge, index, stack, middle, band: tower[index].band, foot };
  }
  return best;
}
