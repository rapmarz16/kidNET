/**
 * The nine holes, and how a ball rolls on them. Nothing here needs a browser. Places are
 * `[x, z]`, and every hole starts at the origin and runs towards negative Z.
 */
import { clamp, smooth } from '../shared/math3d.js';

export const BALL = 0.17;
export const CUP = 0.33;
export const TOP_SPEED = 12.5;
const GRAVITY = 11;
const FRICTION = 1.75;
const BOUNCE = 0.72;

const room = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const arc = (x, z, radius, from, to, steps = 12) =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const angle = from + ((to - from) * i) / steps;
    return [x + Math.cos(angle) * radius, z + Math.sin(angle) * radius];
  });
/** Ground that climbs by `rise` between two Z places. */
const climb = (from, to, rise) => (_x, z) => smooth(from, to, z) * rise;
const mound = (cx, cz, radius, rise) => (x, z) => {
  const far = Math.hypot(x - cx, z - cz) / radius;
  return far < 1 ? (Math.cos(far * Math.PI) * 0.5 + 0.5) * rise : 0;
};

export const HOLES = [
  { name: 'First Putt', par: 2, outline: room(-2, 1.6, 2, -9), cup: [0, -7.4] },
  {
    name: 'Daisy Corner', par: 3, cup: [6.4, -8],
    outline: [[-2, 1.6], [2, 1.6], [2, -6], [8, -6], [8, -10], [0, -10], [-2, -8]],
    guides: [[0.2, -7.8]],
  },
  { name: 'Windmill Way', par: 3, outline: room(-2, 1.6, 2, -13.5), cup: [0, -11.6], mills: [{ x: 0, z: -6.5, pace: 0.85 }] },
  {
    name: 'Hilltop', par: 3, outline: room(-2.2, 1.6, 2.2, -13), cup: [0, -10.8],
    hills: [climb(-3, -6.4, 1.15), mound(0, -10.8, 2, -0.22)],
  },
  {
    name: 'Duck Pond', par: 3, cup: [0, -11.4],
    outline: [[-2, 1.6], [2, 1.6], [4, -2], [4, -10], [2, -13], [-2, -13], [-4, -10], [-4, -2]],
    ponds: [{ x: 0, z: -6, radius: 2 }], bumpers: [[-3, -10.3], [3, -10.3]], guides: [[-3, -6.4], [3, -6.4]],
  },
  {
    name: 'Mushroom Patch', par: 3, outline: room(-3.4, 1.6, 3.4, -12), cup: [0, -10.4],
    bumpers: [[0, -3.4], [-1.9, -5], [1.9, -5], [0, -6.8], [-2, -8.6], [2, -8.6]],
  },
  {
    name: 'Rainbow Bend', par: 3, start: [-2.8, 0], cup: [2.8, -0.2],
    outline: [[-4.6, 1.6], [-1, 1.6], ...arc(0, -6, 1, Math.PI, 2 * Math.PI, 8), [1, 1.6], [4.6, 1.6], ...arc(0, -6, 4.6, 0, -Math.PI, 18)],
    // Steeper towards the outside, so that a fast ball is carried round the bend.
    hills: [(x, z) => smooth(-4.4, -6.6, z) * 0.085 * Math.max(0, Math.hypot(x, z + 6) - 1.6) ** 2],
    guides: [[-2.8, -6.6], [0, -8.9], [2.8, -6.6]],
  },
  {
    name: 'Leapfrog', par: 3, outline: room(-2.4, 1.6, 2.4, -14), cup: [0, -12],
    jump: { x0: -2.4, x1: 1, from: -3.2, to: -5.6, rise: 0.85 },
    ponds: [{ x0: -2.4, x1: 1, z0: -5.8, z1: -8 }],
  },
  {
    name: 'Royal Meadow', par: 5, cup: [9.4, -17.6],
    outline: [[-2.2, 1.6], [2.2, 1.6], [2.2, -9], [11.6, -9], [11.6, -19.6], [7.2, -19.6], [7.2, -13.4], [0, -13.4], [-2.2, -11.2]],
    mills: [{ x: 0, z: -4.6, pace: 1 }], ponds: [{ x: 4.8, z: -12.2, radius: 0.85 }], bumpers: [[10, -10.6]],
    hills: [(_x, z) => smooth(-13.2, -15.4, z) * 0.7, mound(9.4, -17.6, 1.7, -0.16)], guides: [[0.2, -11], [9.4, -11.6]],
  },
];

export const MILL_GAP = 0.72;
export const MILL_DEEP = 0.95;

/** One hole, ready to play on. */
export function layHole(index) {
  const hole = { start: [0, 0], hills: [], bumpers: [], ponds: [], mills: [], guides: [], jump: null, ...HOLES[index] };
  const { outline, jump } = hole;
  const lines = outline.map((point, i) => [point, outline[(i + 1) % outline.length]]);
  const mills = hole.mills.map((mill) => {
    // The mill fills the track from wall to wall, apart from its doorway.
    const reach = across(outline, mill.z);
    const [front, back] = [mill.z + MILL_DEEP, mill.z - MILL_DEEP];
    for (const [x0, x1] of [[reach[0], mill.x - MILL_GAP], [mill.x + MILL_GAP, reach[1]]]) {
      const inner = x0 === reach[0] ? x1 : x0;
      lines.push([[x0, front], [x1, front]], [[x0, back], [x1, back]], [[inner, front], [inner, back]]);
    }
    return { ...mill, reach };
  });

  const ground = (x, z) => hole.hills.reduce((sum, hill) => sum + hill(x, z), 0);
  const onJump = (x, z) => jump !== null && x >= jump.x0 && x <= jump.x1 && z <= jump.from && z >= jump.to;
  const height = (x, z) => ground(x, z) + (onJump(x, z) ? ((jump.from - z) / (jump.from - jump.to)) * jump.rise : 0);
  const pondAt = (x, z) => hole.ponds.find((pond) =>
    pond.radius ? Math.hypot(x - pond.x, z - pond.z) < pond.radius : x > pond.x0 && x < pond.x1 && z < pond.z0 && z > pond.z1);

  /** The sails sweep past the doorway four times a turn. */
  const isShut = (mill, time) => {
    const turn = (time * mill.pace) % (Math.PI / 2);
    return Math.min(turn, Math.PI / 2 - turn) < 0.24;
  };

  /**
   * Moves the ball on a little. Returns what happened: `'wall'`, `'bumper'`, `'sail'`, `'splash'`,
   * `'cup'` or `null`.
   */
  function step(ball, seconds, time) {
    let [x, y, z] = ball.pos;
    let [vx, vy, vz] = ball.velocity;
    let event = null;
    vy -= GRAVITY * seconds;
    const [oldX, oldZ] = [x, z];
    x += vx * seconds;
    y += vy * seconds;
    z += vz * seconds;

    const hit = (px, pz, reach, bounce) => {
      const [dx, dz] = [x - px, z - pz];
      const away = Math.hypot(dx, dz);
      if (away >= reach || away < 1e-9) return false;
      const [nx, nz] = [dx / away, dz / away];
      x = px + nx * reach;
      z = pz + nz * reach;
      const into = vx * nx + vz * nz;
      if (into < 0) {
        vx -= nx * into * (1 + bounce);
        vz -= nz * into * (1 + bounce);
      }
      return into < -0.25;
    };
    const hitLine = ([[ax, az], [bx, bz]]) => {
      const [lx, lz] = [bx - ax, bz - az];
      const t = clamp(((x - ax) * lx + (z - az) * lz) / (lx * lx + lz * lz), 0, 1);
      return hit(ax + lx * t, az + lz * t, BALL, BOUNCE);
    };
    for (const line of lines) if (hitLine(line)) event = 'wall';
    for (const mill of mills) {
      const front = mill.z + MILL_DEEP + 0.3;
      if (isShut(mill, time) && hitLine([[mill.x - MILL_GAP, front], [mill.x + MILL_GAP, front]])) event = 'sail';
    }
    for (const [bx, bz] of hole.bumpers) {
      if (!hit(bx, bz, BALL + 0.42, 1)) continue;
      event = 'bumper';
      const speed = Math.hypot(vx, vz) || 1;
      const kick = Math.max(speed, 4.2) / speed;
      vx *= kick;
      vz *= kick;
    }

    let floor = height(x, z) + BALL;
    if (floor - y > 0.3) {
      // The back of the jump is as good as a wall.
      [x, z] = [oldX, oldZ];
      vz *= -0.5;
      vx *= 0.8;
      floor = height(x, z) + BALL;
      event = 'wall';
    }
    if (y <= floor) {
      y = floor;
      const e = 0.02;
      const slope = [(height(x + e, z) - height(x - e, z)) / (2 * e), (height(x, z + e) - height(x, z - e)) / (2 * e)].map((part) => clamp(part, -1.5, 1.5));
      const size = Math.hypot(slope[0], 1, slope[1]);
      const [nx, ny, nz] = [-slope[0] / size, 1 / size, -slope[1] / size];
      const into = vx * nx + vy * ny + vz * nz;
      if (into < 0) {
        const bounce = into < -1.6 ? 1.35 : 1;
        vx -= nx * into * bounce;
        vy -= ny * into * bounce;
        vz -= nz * into * bounce;
      }
      const speed = Math.hypot(vx, vy, vz);
      const slower = Math.max(0, speed - FRICTION * seconds) / (speed || 1);
      vx *= slower;
      vy *= slower;
      vz *= slower;
      if (pondAt(x, z)) event = 'splash';
      const toCup = Math.hypot(x - hole.cup[0], z - hole.cup[1]);
      if (toCup < CUP && Math.hypot(vx, vz) < 5.2) event = 'cup';
      ball.isResting = Math.hypot(vx, vy, vz) < 0.09 && Math.hypot(...slope) < 0.13;
    } else ball.isResting = false;
    ball.pos = [x, y, z];
    ball.velocity = [vx, vy, vz];
    return event;
  }

  /** Whether a straight putt between two places would hit something. */
  const isClear = (from, to) => !lines.some(([a, b]) => crosses(from, to, a, b)) && !hole.ponds.some((pond) => {
    for (let i = 1; i < 20; i++) if (pond === pondAt(from[0] + ((to[0] - from[0]) * i) / 20, from[1] + ((to[1] - from[1]) * i) / 20)) return true;
    return false;
  });
  /** What to aim at from here: the cup, or the furthest guide on the way that can be seen. */
  const aimFrom = (from) => [hole.cup, ...[...hole.guides].reverse()].find((to) => isClear(from, to)) ?? hole.cup;

  return { ...hole, lines, mills, height, ground, step, aimFrom, isShut };
}

/** The leftmost and rightmost X of an outline at one Z. */
function across(outline, z) {
  const hits = [];
  outline.forEach(([ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length];
    if ((az > z) !== (bz > z)) hits.push(ax + ((z - az) / (bz - az)) * (bx - ax));
  });
  return [Math.min(...hits), Math.max(...hits)];
}

function crosses(a, b, c, d) {
  const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}
