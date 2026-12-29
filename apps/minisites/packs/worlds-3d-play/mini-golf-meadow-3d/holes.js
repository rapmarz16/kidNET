/**
 * Course layouts and ball physics. Coordinates are [x, z], with negative z up the fairway.
 */
import { clamp, smooth } from '../shared/math3d.js';

export const BALL = 0.17;
export const CUP = 0.33;
export const TOP_SPEED = 12.5;
const GRAVITY = 11;
export const STEP = 1 / 120;
const FRICTION = 2.1;
export const launchSpeed = (power) => 0.35 + power ** 1.32 * (TOP_SPEED - 0.35);
export const COURSES = ['Sunny Meadow', 'Cherry Springs', 'Amber Hills', 'Starfall Valley'];
export const NINE = 9;
const BOUNCE = 0.72;

const room = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const arc = (x, z, radius, from, to, steps = 12) =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const angle = from + ((to - from) * i) / steps;
    return [x + Math.cos(angle) * radius, z + Math.sin(angle) * radius];
  });
/** Ground that climbs by `rise` between two Z places. */
const climb = (from, to, rise) => (_x, z) => smooth(from, to, z) * rise;
const mound = (cx, cz, radius, rise) => {
  const r2 = radius * radius;
  return (x, z) => {
    const dx = x - cx, dz = z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r2) return 0;
    return (Math.cos((Math.sqrt(d2) / radius) * Math.PI) * 0.5 + 0.5) * rise;
  };
};

const pond = (x, z, radius = 1) => ({ x, z, radius });
const mill = (x, z, pace = 0.8) => ({ x, z, pace });
const oval = (rx, rz) => arc(0, 0, 1, 0, -Math.PI * 2 * 31 / 32, 31)
  .map(([x, z]) => [x * rx, z * rz + 1.8 - rz]);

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

  // Cherry Springs — learn to bank off rails and take a shortcut through a pair of rings.
  { name: 'Petal Path', par: 2, outline: oval(3.8, 6.6), cup: [1, -9], start: [-1, 0],
    bumpers: [[-1.8, -4.8], [1.8, -4.8]], hills: [mound(1, -9, 2, -0.22)] },
  { name: 'Skipping Stones', par: 3, outline: room(-4, 2, 4, -15), cup: [-2, -13],
    ponds: [pond(-1.6, -4, 1.8), pond(1.7, -9, 1.9)], guides: [[2, -5], [-2, -8]] },
  { name: 'Secret Tunnel', par: 2, outline: room(-3, 1.6, 3, -16), cup: [0, -14],
    portals: [[0, -4], [0, -10]], rails: [[[-3, -6], [1.5, -7]]], guides: [[0, -4]] },
  { name: 'Willow Walk', par: 4, cup: [-8, -15],
    outline: [[-2, 2], [2, 2], [2, -9], [-6, -9], [-6, -17], [-10, -17], [-10, -5], [-2, -5]],
    guides: [[0, -7], [-8, -7]], bumpers: [[-4, -8.1]], hills: [climb(-10, -13, 0.8)] },
  { name: 'Blossom Bowl', par: 3, outline: oval(5, 7.5), cup: [0, -11.5],
    hills: [mound(0, -5.8, 3, 1.15), mound(0, -11.5, 1.7, -0.25)], bumpers: [[-3, -6], [3, -6]] },
  { name: 'Pinwheel', par: 3, outline: room(-3, 2, 3, -16), cup: [1, -14],
    mills: [mill(-1, -7)], guides: [[-1.4, -9]], bumpers: [[1.2, -10]] },
  { name: 'Lily Launch', par: 3, outline: room(-3, 2, 3, -17), cup: [1, -15],
    jump: { x0: -1.4, x1: 1.4, from: -4, to: -6, rise: 0.8 },
    ponds: [{ x0: -1.7, x1: 1.7, z0: -6.1, z1: -9 }], bumpers: [[-1, -12]] },
  { name: 'Paper Fan', par: 3, outline: [[-2, 2], [2, 2], [6, -9], [3, -13], [-3, -13], [-6, -9]],
    cup: [0, -11], rails: [[[-2.5, -7], [0, -5]], [[0, -5], [2.5, -7]]], guides: [[-3.8, -7.4], [3.8, -7.4]] },
  { name: 'Hidden Garden', par: 4, start: [-3, 0], cup: [3, 0], outline: room(-5, 2, 5, -14),
    rails: [[[0, 2], [0, -10]]], portals: [[-3, -8], [3, -11]], ponds: [pond(2, -5, 1.1)],
    guides: [[-3, -8], [4, -7]], bumpers: [[-3, -12], [3, -12.8]] },

  // Amber Hills — longer runs, launch pads and bank shots.
  { name: 'Tailwind', par: 2, outline: room(-2, 2, 2, -23), cup: [0, -21], pads: [[0, -5]],
    hills: [climb(-10, -14, 0.95), mound(0, -21, 1.7, -0.23)] },
  { name: 'Acorn Alley', par: 3, outline: room(-3.8, 2, 3.8, -17), cup: [0, -15],
    bumpers: [[0, -4], [2, -6.5], [-2, -6.5], [0, -9], [-2, -11.5], [2, -11.5]], pads: [[0, -7]] },
  { name: 'Copper Canyon', par: 4, cup: [7.5, -14], outline: [[-2, 2], [2, 2], [2, -3], [10, -9], [10, -16], [5.5, -16], [5.5, -11], [-2, -5.5]],
    guides: [[0, -4.4], [7.6, -10.5]], ponds: [pond(4.5, -6.6, 0.85)] },
  { name: 'Twin Towers', par: 3, outline: room(-2.4, 1.6, 2.4, -20), cup: [0, -18],
    mills: [mill(0, -5, 0.75), mill(0, -13, 1.1)], pads: [[0, -8.5]] },
  { name: 'Golden Arch', par: 3, outline: oval(5, 8.5), cup: [0, -13.2],
    ponds: [pond(0, -7, 2.6)], portals: [[2.2, -3.5], [-2.2, -10.5]], guides: [[2.2, -3.5]] },
  { name: 'Switchback', par: 4, outline: room(-4, 2, 4, -18), cup: [0, -16],
    rails: [[[-4, -5], [1.3, -5]], [[4, -11], [-1.3, -11]]], guides: [[2.8, -4.9], [-2.8, -11.1]] },
  { name: 'Big Air', par: 3, outline: room(-3, 2, 3, -22), cup: [0, -20], pads: [[0, -3]],
    jump: { x0: -1.55, x1: 1.55, from: -5, to: -7.5, rise: 1.05 },
    ponds: [{ x0: -2, x1: 2, z0: -7.6, z1: -12.5 }] },
  { name: 'Maple Spiral', par: 5, start: [-5, 0], cup: [0, -7], outline: room(-7, 2, 7, -15),
    rails: [[[-3, 2], [-3, -10]], [[-3, -10], [2.5, -10]], [[2.5, -10], [2.5, -4]]],
    guides: [[-5, -12.5], [5, -12.5], [5, -1], [0, -1]], pads: [[-5, -6]], bumpers: [[5, -8]] },
  { name: 'Harvest Run', par: 4, cup: [-7.5, -20], outline: [[-2, 2], [2, 2], [2, -13], [-5, -13], [-5, -22], [-10, -22], [-10, -9], [-2, -9]],
    mills: [mill(0, -5.2)], ponds: [pond(-4, -10, 0.95)], guides: [[0, -11.5], [-7.5, -11.5]], hills: [climb(-14, -18, 1.25)] },

  // Starfall Valley — combine the tricks from all three earlier courses.
  { name: 'Moon Crater', par: 2, outline: oval(4.5, 7.8), cup: [0, -11.7], hills: [mound(0, -6, 3.3, -0.31), mound(0, -11.7, 2, -0.25)],
    bumpers: [[-1.4, -4], [1.4, -4], [-1.4, -8], [1.4, -8]] },
  { name: 'Stargate', par: 3, outline: room(-4, 2, 4, -18), start: [2, 0], cup: [-2, -16],
    portals: [[2, -5], [-2, -10]], guides: [[2, -5]], ponds: [pond(0, -7.5, 2.25)], rails: [[[-4, -4], [0, -7]], [[4, -11], [0, -8]]] },
  { name: 'Night Flight', par: 3, cup: [2, -17], outline: room(-3.5, 2, 3.5, -19),
    jump: { x0: -2.8, x1: 0.75, from: -3, to: -5.5, rise: 1 }, ponds: [{ x0: -3.5, x1: 1, z0: -5.6, z1: -10 }],
    rails: [[[3.5, -7.5], [2.2, -8.5]]], bumpers: [[0, -13]] },
  { name: 'Milky Way', par: 4, outline: room(-4, 2, 4, -22), cup: [-1.3, -20],
    mills: [mill(1.3, -6), mill(-1.3, -15, 1)], guides: [[1.3, -6], [1.3, -9], [-1.3, -12], [-1.3, -16]] },
  { name: 'Comet Trail', par: 4, start: [-4, 0], cup: [4, 0], outline: room(-6, 2, 6, -16),
    rails: [[[-1, 2], [-1, -9]], [[1, 2], [1, -9]]], ponds: [pond(0, -10, 1.75)], pads: [[-4, -6], [4, -8]],
    guides: [[-4, -13], [4, -13]] },
  { name: 'Meteor Shower', par: 3, outline: oval(5.7, 9), cup: [0, -14], ponds: [pond(-3, -6, 1.45), pond(3, -9, 1.45)],
    bumpers: [[0, -4], [1.5, -6], [-1.5, -9], [0, -11]], hills: [mound(0, -14, 2, -0.3)] },
  { name: 'Aurora Pass', par: 4, cup: [8, -17.5], outline: [[-2, 2], [2, 2], [2, -6], [10, -6], [10, -20], [6, -20], [6, -10], [-2, -10]],
    portals: [[0, -5], [8, -9]], guides: [[0, -5], [8, -8]], mills: [mill(8, -13.5, 1.1)] },
  { name: 'Shooting Star', par: 4, outline: room(-4, 2, 4, -24), cup: [0, -22],
    pads: [[0, -4]], rails: [[[-4, -8], [-1, -10]], [[4, -8], [1, -10]]], hills: [climb(-11, -15, 1.35)], bumpers: [[-1.5, -17], [1.5, -17]] },
  { name: 'Grand Finale', par: 5, outline: room(-5, 2, 5, -26), cup: [2.5, -24], start: [-2.5, 0],
    portals: [[-2.5, -8], [2.5, -12]], mills: [mill(2.5, -19, 0.95)], guides: [[-2.5, -8], [2.5, -15]],
    rails: [[[-5, -10], [2, -10]]], ponds: [pond(0, -5, 1.5), pond(-2.5, -14, 1.5)], pads: [[2.5, -14.5]], bumpers: [[0, -22], [4, -21.5]] },
];

export const MILL_GAP = 0.72;
export const MILL_DEEP = 0.95;

const BALL_SQ = BALL * BALL;
const BUMPER_REACH = BALL + 0.42;
const BUMPER_REACH_SQ = BUMPER_REACH * BUMPER_REACH;
const PORTAL_SQ = 0.55 * 0.55;
const PAD_SQ = 0.7 * 0.7;
const CUP_SQ = CUP * CUP;
const CUP_SPEED_SQ = 5.2 * 5.2;
const REST_SPEED_SQ = 0.09 * 0.09;
const REST_SLOPE_SQ = (FRICTION / GRAVITY) ** 2;

/** One hole, ready to play on. */
export function layHole(index) {
  const hole = { start: [0, 0], hills: [], bumpers: [], ponds: [], mills: [], guides: [], rails: [], pads: [], portals: [], jump: null, ...HOLES[index] };
  // Visuals attach animation state to each bumper. Keep course definitions reusable.
  hole.bumpers = hole.bumpers.map((point) => [...point]);
  const { outline, jump, hills, bumpers, portals, pads, cup } = hole;
  const lines = outline.map((point, i) => [point, outline[(i + 1) % outline.length]]);
  lines.push(...hole.rails);
  const mills = hole.mills.map((mill) => {
    // The mill fills the track from wall to wall, apart from its doorway.
    const reach = across(outline, mill.z);
    const [front, back] = [mill.z + MILL_DEEP, mill.z - MILL_DEEP];
    for (const [x0, x1] of [[reach[0], mill.x - MILL_GAP], [mill.x + MILL_GAP, reach[1]]]) {
      const inner = x0 === reach[0] ? x1 : x0;
      lines.push([[x0, front], [x1, front]], [[x0, back], [x1, back]], [[inner, front], [inner, back]]);
    }
    return { ...mill, reach, doorZ: mill.z + MILL_DEEP + 0.3, doorMinX: mill.x - MILL_GAP, doorMaxX: mill.x + MILL_GAP };
  });
  const segments = lines.map(([[ax, az], [bx, bz]]) => {
    const lx = bx - ax, lz = bz - az;
    return {
      ax, az, lx, lz, invLen2: 1 / (lx * lx + lz * lz),
      minX: Math.min(ax, bx) - BALL, maxX: Math.max(ax, bx) + BALL,
      minZ: Math.min(az, bz) - BALL, maxZ: Math.max(az, bz) + BALL,
    };
  });
  const pondBounds = hole.ponds.map((p) => (p.radius ? { ...p, r2: p.radius * p.radius } : p));
  const isFlat = hills.length === 0 && jump === null;
  const [cupX, cupZ] = cup;

  const ground = hills.length === 0 ? () => 0 : (x, z) => {
    let sum = 0;
    for (let i = 0; i < hills.length; i++) sum += hills[i](x, z);
    return sum;
  };
  const onJump = (x, z) => jump !== null && x >= jump.x0 && x <= jump.x1 && z <= jump.from && z >= jump.to;
  const height = isFlat ? () => 0 : (x, z) => ground(x, z) + (onJump(x, z) ? ((jump.from - z) / (jump.from - jump.to)) * jump.rise : 0);
  const pondAt = (x, z) => {
    for (let i = 0; i < pondBounds.length; i++) {
      const p = pondBounds[i];
      if (p.radius) {
        const dx = x - p.x, dz = z - p.z;
        if (dx * dx + dz * dz < p.r2) return hole.ponds[i];
      } else if (x > p.x0 && x < p.x1 && z < p.z0 && z > p.z1) {
        return hole.ponds[i];
      }
    }
    return undefined;
  };

  /** The sails sweep past the doorway four times a turn. */
  const isShut = (mill, time) => {
    const turn = (time * mill.pace) % (Math.PI / 2);
    return Math.min(turn, Math.PI / 2 - turn) < 0.24;
  };

  /**
   * Moves the ball on a little. Returns what happened: `'wall'`, `'bumper'`, `'sail'`, `'splash'`,
   * `'boost'`, `'portal'`, `'cup'` or `null`.
   */
  function step(ball, seconds, time) {
    let [x, y, z] = ball.pos;
    let [vx, vy, vz] = ball.velocity;
    let event = null;
    vy -= GRAVITY * seconds;
    const oldX = x, oldZ = z;
    x += vx * seconds;
    y += vy * seconds;
    z += vz * seconds;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (x < seg.minX || x > seg.maxX || z < seg.minZ || z > seg.maxZ) continue;
      let t = ((x - seg.ax) * seg.lx + (z - seg.az) * seg.lz) * seg.invLen2;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const px = seg.ax + seg.lx * t;
      const pz = seg.az + seg.lz * t;
      const dx = x - px, dz = z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= BALL_SQ || d2 < 1e-18) continue;
      const away = Math.sqrt(d2);
      const nx = dx / away, nz = dz / away;
      x = px + nx * BALL;
      z = pz + nz * BALL;
      const into = vx * nx + vz * nz;
      if (into < 0) {
        const scale = into * (1 + BOUNCE);
        vx -= nx * scale;
        vz -= nz * scale;
      }
      if (into < -0.25) event = 'wall';
    }
    for (let i = 0; i < mills.length; i++) {
      const mill = mills[i];
      const dz = z - mill.doorZ;
      if (dz >= BALL || dz <= -BALL || !isShut(mill, time)) continue;
      const px = x < mill.doorMinX ? mill.doorMinX : x > mill.doorMaxX ? mill.doorMaxX : x;
      const dx = x - px;
      const d2 = dx * dx + dz * dz;
      if (d2 >= BALL_SQ || d2 < 1e-18) continue;
      const away = Math.sqrt(d2);
      const nx = dx / away, nz = dz / away;
      x = px + nx * BALL;
      z = mill.doorZ + nz * BALL;
      const into = vx * nx + vz * nz;
      if (into < 0) {
        const scale = into * (1 + BOUNCE);
        vx -= nx * scale;
        vz -= nz * scale;
      }
      if (into < -0.25) event = 'sail';
    }
    for (let i = 0; i < bumpers.length; i++) {
      const b = bumpers[i];
      const dx = x - b[0], dz = z - b[1];
      const d2 = dx * dx + dz * dz;
      if (d2 >= BUMPER_REACH_SQ || d2 < 1e-18) continue;
      const away = Math.sqrt(d2);
      const nx = dx / away, nz = dz / away;
      x = b[0] + nx * BUMPER_REACH;
      z = b[1] + nz * BUMPER_REACH;
      const into = vx * nx + vz * nz;
      if (into < 0) {
        const scale = into * 2;
        vx -= nx * scale;
        vz -= nz * scale;
      }
      if (into < -0.25) {
        event = 'bumper';
        const speed = Math.hypot(vx, vz) || 1;
        const kick = Math.max(speed, 4.2) / speed;
        vx *= kick;
        vz *= kick;
      }
    }

    // Only trigger once per crossing. The exit keeps the incoming direction and speed.
    if (portals.length > 0) {
      let gate = -1;
      for (let i = 0; i < portals.length; i++) {
        const dx = x - portals[i][0], dz = z - portals[i][1];
        if (dx * dx + dz * dz < PORTAL_SQ) { gate = i; break; }
      }
      if (gate < 0) ball.inGate = false;
      else if (!ball.inGate) {
        [x, z] = portals[1 - gate];
        y = height(x, z) + BALL;
        ball.inGate = true;
        event = 'portal';
      }
    }
    if (pads.length > 0) {
      let pad = false;
      for (let i = 0; i < pads.length; i++) {
        const dx = x - pads[i][0], dz = z - pads[i][1];
        if (dx * dx + dz * dz < PAD_SQ) { pad = true; break; }
      }
      if (pad && !ball.onPad) {
        const speed = Math.hypot(vx, vz);
        if (speed > 0) {
          const boost = Math.min(TOP_SPEED, speed + 3.2) / speed;
          vx *= boost;
          vz *= boost;
          event = 'boost';
        }
      }
      ball.onPad = pad;
    }
    let floor = isFlat ? BALL : height(x, z) + BALL;
    if (!isFlat && floor - y > 0.3) {
      // The back of the jump is as good as a wall.
      x = oldX;
      z = oldZ;
      if (jump && (oldX < jump.x0 || oldX > jump.x1)) vx *= -0.5;
      else vz *= -0.5;
      floor = height(x, z) + BALL;
      event = 'wall';
    }
    if (y <= floor) {
      y = floor;
      let sx = 0, sz = 0;
      if (isFlat) {
        if (vy < 0) vy -= vy * (vy < -1.6 ? 1.35 : 1);
      } else {
        const e = 0.02;
        sx = clamp((height(x + e, z) - height(x - e, z)) / (2 * e), -1.5, 1.5);
        sz = clamp((height(x, z + e) - height(x, z - e)) / (2 * e), -1.5, 1.5);
        const size = Math.hypot(sx, 1, sz);
        const nx = -sx / size, ny = 1 / size, nz = -sz / size;
        const into = vx * nx + vy * ny + vz * nz;
        if (into < 0) {
          const bounce = into < -1.6 ? 1.35 : 1;
          vx -= nx * into * bounce;
          vy -= ny * into * bounce;
          vz -= nz * into * bounce;
        }
      }
      const speedSq = vx * vx + vy * vy + vz * vz;
      if (speedSq > 0) {
        const speed = Math.sqrt(speedSq);
        const slower = Math.max(0, speed - FRICTION * seconds) / speed;
        vx *= slower;
        vy *= slower;
        vz *= slower;
      }
      if (pondBounds.length > 0 && pondAt(x, z)) event = 'splash';
      const cdx = x - cupX, cdz = z - cupZ;
      if (cdx * cdx + cdz * cdz < CUP_SQ && vx * vx + vz * vz < CUP_SPEED_SQ) event = 'cup';
      ball.isResting = vx * vx + vy * vy + vz * vz < REST_SPEED_SQ && sx * sx + sz * sz < REST_SLOPE_SQ;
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
  const aimFrom = (from) => {
    const distance = ([x, z]) => Math.hypot(x - from[0], z - from[1]);
    const [entry, exit] = hole.portals;
    if (entry && distance(entry) < distance(exit) && distance(entry) > 0.55 && isClear(from, entry)) return entry;
    return [hole.cup, ...[...hole.guides].reverse()].find((to) => distance(to) > 0.55 && isClear(from, to)) ?? hole.cup;
  };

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
