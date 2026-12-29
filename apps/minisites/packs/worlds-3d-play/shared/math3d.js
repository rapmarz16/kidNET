/** Small vector, quaternion and matrix helpers. Vectors are plain arrays; matrices are column-major. */

export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (low, high, value) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Moves `a` towards `b` at the same speed whatever the frame rate. */
export const damp = (a, b, rate, seconds) => lerp(a, b, 1 - Math.exp(-rate * seconds));
/** The shortest way round from angle `a` to angle `b`. */
export const turnTo = (a, b) => ((((b - a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
export const dampAngle = (a, b, rate, seconds) => a + turnTo(a, b) * (1 - Math.exp(-rate * seconds));

/** Repeatable random numbers, so that a level looks the same every time. */
export function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const v3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  /** `a + b * s` */
  along: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  length: (a) => Math.hypot(a[0], a[1], a[2]),
  distance: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
  unit: (a) => {
    const size = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / size, a[1] / size, a[2] / size];
  },
  lerp: (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)],
  damp: (a, b, rate, seconds) => v3.lerp(a, b, 1 - Math.exp(-rate * seconds)),
};

/** Quaternions as `[x, y, z, w]`. */
export const quat = {
  none: () => [0, 0, 0, 1],
  axis: (axis, angle) => {
    const [x, y, z] = v3.unit(axis);
    const s = Math.sin(angle / 2);
    return [x * s, y * s, z * s, Math.cos(angle / 2)];
  },
  /** Turns by `y`, then `x`, then `z`, in the object's own directions. */
  euler: (x, y, z) => quat.mul(quat.mul(quat.axis([0, 1, 0], y), quat.axis([1, 0, 0], x)), quat.axis([0, 0, 1], z)),
  /** The turn `b`, followed by the turn `a`. */
  mul: (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ],
  unit: (q) => {
    const size = Math.hypot(...q) || 1;
    return q.map((part) => part / size);
  },
  inverse: (q) => [-q[0], -q[1], -q[2], q[3]],
  turn: (q, v) => {
    const u = [q[0], q[1], q[2]];
    const t = v3.scale(v3.cross(u, v), 2);
    return v3.add(v3.along(v, t, q[3]), v3.cross(u, t));
  },
  slerp: (a, b, t) => {
    let cos = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    const sign = cos < 0 ? -1 : 1;
    cos = Math.abs(cos);
    let [from, to] = [1 - t, t];
    if (cos < 0.9995) {
      const angle = Math.acos(cos);
      from = Math.sin((1 - t) * angle) / Math.sin(angle);
      to = Math.sin(t * angle) / Math.sin(angle);
    }
    return quat.unit(a.map((part, i) => part * from + b[i] * to * sign));
  },
  /** The smallest turn that carries direction `a` onto direction `b`. */
  between: (a, b) => {
    const [from, to] = [v3.unit(a), v3.unit(b)];
    const cos = v3.dot(from, to);
    if (cos < -0.99999) return quat.axis(Math.abs(from[0]) > 0.9 ? [0, 0, 1] : v3.cross(from, [1, 0, 0]), Math.PI);
    return quat.unit([...v3.cross(from, to), 1 + cos]);
  },
  /** Points local -Z along `forward`, with local +Y as near to `up` as it can be. */
  look: (forward, up = [0, 1, 0]) => {
    const z = v3.scale(v3.unit(forward), -1);
    const x = v3.unit(v3.cross(up, z));
    const y = v3.cross(z, x);
    const trace = x[0] + y[1] + z[2];
    if (trace > 0) {
      const s = Math.sqrt(trace + 1) * 2;
      return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4];
    }
    if (x[0] > y[1] && x[0] > z[2]) {
      const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2;
      return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
    }
    if (y[1] > z[2]) {
      const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2;
      return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s];
    }
    const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2;
    return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
  },
};

export const mat4 = {
  identity: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  mul(a, b, out = new Float32Array(16)) {
    for (let column = 0; column < 16; column += 4) {
      const [x, y, z, w] = [b[column], b[column + 1], b[column + 2], b[column + 3]];
      for (let row = 0; row < 4; row++) {
        out[column + row] = a[row] * x + a[row + 4] * y + a[row + 8] * z + a[row + 12] * w;
      }
    }
    return out;
  },
  /** Position, turn and size, as one matrix. */
  compose([px, py, pz], [x, y, z, w], [sx, sy, sz], out = new Float32Array(16)) {
    out[0] = (1 - 2 * (y * y + z * z)) * sx;
    out[1] = 2 * (x * y + w * z) * sx;
    out[2] = 2 * (x * z - w * y) * sx;
    out[3] = 0;
    out[4] = 2 * (x * y - w * z) * sy;
    out[5] = (1 - 2 * (x * x + z * z)) * sy;
    out[6] = 2 * (y * z + w * x) * sy;
    out[7] = 0;
    out[8] = 2 * (x * z + w * y) * sz;
    out[9] = 2 * (y * z - w * x) * sz;
    out[10] = (1 - 2 * (x * x + y * y)) * sz;
    out[11] = 0;
    out[12] = px;
    out[13] = py;
    out[14] = pz;
    out[15] = 1;
    return out;
  },
  perspective(fovY, aspect, near, far) {
    const f = 1 / Math.tan(fovY / 2);
    const out = new Float32Array(16);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) / (near - far);
    out[11] = -1;
    out[14] = (2 * far * near) / (near - far);
    return out;
  },
  ortho(half, near, far) {
    const out = new Float32Array(16);
    out[0] = 1 / half;
    out[5] = 1 / half;
    out[10] = 2 / (near - far);
    out[14] = (far + near) / (near - far);
    out[15] = 1;
    return out;
  },
  look(eye, target, up) {
    const z = v3.unit(v3.sub(eye, target));
    let x = v3.cross(up, z);
    if (v3.length(x) < 1e-5) x = v3.cross([0, 0, -1], z);
    x = v3.unit(x);
    const y = v3.cross(z, x);
    return new Float32Array([
      x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
      -v3.dot(x, eye), -v3.dot(y, eye), -v3.dot(z, eye), 1,
    ]);
  },
  invert(m) {
    const out = new Float32Array(16);
    const b = [
      m[0] * m[5] - m[1] * m[4], m[0] * m[6] - m[2] * m[4], m[0] * m[7] - m[3] * m[4],
      m[1] * m[6] - m[2] * m[5], m[1] * m[7] - m[3] * m[5], m[2] * m[7] - m[3] * m[6],
      m[8] * m[13] - m[9] * m[12], m[8] * m[14] - m[10] * m[12], m[8] * m[15] - m[11] * m[12],
      m[9] * m[14] - m[10] * m[13], m[9] * m[15] - m[11] * m[13], m[10] * m[15] - m[11] * m[14],
    ];
    const d = 1 / (b[0] * b[11] - b[1] * b[10] + b[2] * b[9] + b[3] * b[8] - b[4] * b[7] + b[5] * b[6]);
    out[0] = (m[5] * b[11] - m[6] * b[10] + m[7] * b[9]) * d;
    out[1] = (m[2] * b[10] - m[1] * b[11] - m[3] * b[9]) * d;
    out[2] = (m[13] * b[5] - m[14] * b[4] + m[15] * b[3]) * d;
    out[3] = (m[10] * b[4] - m[9] * b[5] - m[11] * b[3]) * d;
    out[4] = (m[6] * b[8] - m[4] * b[11] - m[7] * b[7]) * d;
    out[5] = (m[0] * b[11] - m[2] * b[8] + m[3] * b[7]) * d;
    out[6] = (m[14] * b[2] - m[12] * b[5] - m[15] * b[1]) * d;
    out[7] = (m[8] * b[5] - m[10] * b[2] + m[11] * b[1]) * d;
    out[8] = (m[4] * b[10] - m[5] * b[8] + m[7] * b[6]) * d;
    out[9] = (m[1] * b[8] - m[0] * b[10] - m[3] * b[6]) * d;
    out[10] = (m[12] * b[4] - m[13] * b[2] + m[15] * b[0]) * d;
    out[11] = (m[9] * b[2] - m[8] * b[4] - m[11] * b[0]) * d;
    out[12] = (m[5] * b[7] - m[4] * b[9] - m[6] * b[6]) * d;
    out[13] = (m[0] * b[9] - m[1] * b[7] + m[2] * b[6]) * d;
    out[14] = (m[13] * b[1] - m[12] * b[3] - m[14] * b[0]) * d;
    out[15] = (m[8] * b[3] - m[9] * b[1] + m[10] * b[0]) * d;
    return out;
  },
  point: (m, [x, y, z]) => [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ],
  direction: (m, [x, y, z]) => [
    m[0] * x + m[4] * y + m[8] * z,
    m[1] * x + m[5] * y + m[9] * z,
    m[2] * x + m[6] * y + m[10] * z,
  ],
  /** Clip space `[x, y, z, w]`, before the divide. */
  clip: (m, [x, y, z]) => [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
    m[3] * x + m[7] * y + m[11] * z + m[15],
  ],
};

/** `'#rrggbb'` or `[r, g, b]` as numbers from 0 to 1. */
export function rgb(color) {
  if (Array.isArray(color)) return color;
  const value = parseInt(color.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}
export const mixColor = (a, b, t) => v3.lerp(rgb(a), rgb(b), t);
