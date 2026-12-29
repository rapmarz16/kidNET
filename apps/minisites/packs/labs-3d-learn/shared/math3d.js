/** Small vector and matrix helpers. Vectors are plain arrays; matrices are column-major, as WebGL wants. */

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (low, high, value) => {
  const t = clamp((value - low) / (high - low));
  return t * t * (3 - 2 * t);
};
export const ease = {
  linear: (t) => t,
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  out: (t) => 1 - (1 - t) ** 3,
  back: (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2,
  bounce: (t) => (t < 0.7 ? (t / 0.7) ** 2 : 1 - 0.18 * Math.sin(((t - 0.7) / 0.3) * Math.PI)),
};

/** The same numbers every time for the same seed, so scenery never jumps between visits. */
export function randomFrom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- Vectors --------------------------------------------------------------------------

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const addScaled = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const normalize = (a) => {
  const size = length(a) || 1;
  return [a[0] / size, a[1] / size, a[2] / size];
};
export const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** A point on a globe whose north pole is +y. Longitude 0 faces +z, and east is to the right. */
export const onGlobe = (lon, lat, radius = 1) => {
  const up = lat * DEG;
  const round = lon * DEG;
  return [Math.cos(up) * Math.sin(round) * radius, Math.sin(up) * radius, Math.cos(up) * Math.cos(round) * radius];
};

// --- Colors ---------------------------------------------------------------------------

/** `#rrggbb` to three numbers from 0 to 1. Arrays pass straight through. */
export function rgb(color) {
  if (typeof color !== 'string') return color;
  const value = parseInt(color.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}
export const toHex = (color) =>
  `#${color.map((part) => Math.round(clamp(part) * 255).toString(16).padStart(2, '0')).join('')}`;
export const shade = (color, amount) => rgb(color).map((part) => clamp(part * amount));

// --- Matrices -------------------------------------------------------------------------

export const identity = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export function multiply(a, b, out = new Float32Array(16)) {
  for (let column = 0; column < 16; column += 4) {
    const x = b[column];
    const y = b[column + 1];
    const z = b[column + 2];
    const w = b[column + 3];
    out[column] = a[0] * x + a[4] * y + a[8] * z + a[12] * w;
    out[column + 1] = a[1] * x + a[5] * y + a[9] * z + a[13] * w;
    out[column + 2] = a[2] * x + a[6] * y + a[10] * z + a[14] * w;
    out[column + 3] = a[3] * x + a[7] * y + a[11] * z + a[15] * w;
  }
  return out;
}

/** Position, turn (radians, applied as roll, then pitch, then yaw) and size in one matrix. */
export function compose(position, rotation, size, out = new Float32Array(16)) {
  const [sx, sy, sz] = typeof size === 'number' ? [size, size, size] : size;
  const cx = Math.cos(rotation[0]);
  const ax = Math.sin(rotation[0]);
  const cy = Math.cos(rotation[1]);
  const ay = Math.sin(rotation[1]);
  const cz = Math.cos(rotation[2]);
  const az = Math.sin(rotation[2]);
  out[0] = (cy * cz + ay * ax * az) * sx;
  out[1] = cx * az * sx;
  out[2] = (-ay * cz + cy * ax * az) * sx;
  out[3] = 0;
  out[4] = (-cy * az + ay * ax * cz) * sy;
  out[5] = cx * cz * sy;
  out[6] = (ay * az + cy * ax * cz) * sy;
  out[7] = 0;
  out[8] = ay * cx * sz;
  out[9] = -ax * sz;
  out[10] = cy * cx * sz;
  out[11] = 0;
  out[12] = position[0];
  out[13] = position[1];
  out[14] = position[2];
  out[15] = 1;
  return out;
}

export function translation(x, y, z) {
  const out = identity();
  out[12] = x;
  out[13] = y;
  out[14] = z;
  return out;
}

/** A turn of `angle` radians around the line through `point` along `axis`. */
export function rotationAbout(point, axis, angle) {
  const [x, y, z] = normalize(axis);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const t = 1 - c;
  const out = new Float32Array([
    t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0,
    t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0,
    t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0,
    0, 0, 0, 1,
  ]);
  const moved = transformPoint(out, point);
  out[12] = point[0] - moved[0];
  out[13] = point[1] - moved[1];
  out[14] = point[2] - moved[2];
  return out;
}

/** Points +y along `direction`: how a cylinder becomes a bond, a beam or an arrow. */
export function alignY(from, to, thickness = 1) {
  const along = sub(to, from);
  const size = length(along) || 1e-6;
  const y = scale(along, 1 / size);
  const x = normalize(cross(Math.abs(y[1]) > 0.98 ? [1, 0, 0] : [0, 1, 0], y));
  const z = cross(x, y);
  return new Float32Array([
    x[0] * thickness, x[1] * thickness, x[2] * thickness, 0,
    along[0], along[1], along[2], 0,
    z[0] * thickness, z[1] * thickness, z[2] * thickness, 0,
    (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2, 1,
  ]);
}

export const transformPoint = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
];
export const transformDirection = (m, d) => [
  m[0] * d[0] + m[4] * d[1] + m[8] * d[2],
  m[1] * d[0] + m[5] * d[1] + m[9] * d[2],
  m[2] * d[0] + m[6] * d[1] + m[10] * d[2],
];

export function perspective(fieldOfView, aspect, near, far) {
  const f = 1 / Math.tan(fieldOfView / 2);
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

export function orthographic(half, near, far) {
  const out = identity();
  out[0] = 1 / half;
  out[5] = 1 / half;
  out[10] = -2 / (far - near);
  out[14] = -(far + near) / (far - near);
  return out;
}

export function lookAt(eye, target, up = [0, 1, 0]) {
  const z = normalize(sub(eye, target));
  const x = normalize(cross(up, z));
  const y = cross(z, x);
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -dot(x, eye), -dot(y, eye), -dot(z, eye), 1,
  ]);
}

export function invert(m) {
  const a = m;
  const out = new Float32Array(16);
  const b00 = a[0] * a[5] - a[1] * a[4];
  const b01 = a[0] * a[6] - a[2] * a[4];
  const b02 = a[0] * a[7] - a[3] * a[4];
  const b03 = a[1] * a[6] - a[2] * a[5];
  const b04 = a[1] * a[7] - a[3] * a[5];
  const b05 = a[2] * a[7] - a[3] * a[6];
  const b06 = a[8] * a[13] - a[9] * a[12];
  const b07 = a[8] * a[14] - a[10] * a[12];
  const b08 = a[8] * a[15] - a[11] * a[12];
  const b09 = a[9] * a[14] - a[10] * a[13];
  const b10 = a[9] * a[15] - a[11] * a[13];
  const b11 = a[10] * a[15] - a[11] * a[14];
  const determinant = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  const d = determinant === 0 ? 0 : 1 / determinant;
  out[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d;
  out[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d;
  out[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d;
  out[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
  out[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d;
  out[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d;
  out[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d;
  out[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
  out[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d;
  out[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d;
  out[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d;
  out[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
  out[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d;
  out[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d;
  out[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d;
  out[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d;
  return out;
}

/** The inverse transpose of the 3x3 part, which keeps normals at right angles after stretching. */
export function normalMatrix(m) {
  const i = invert(m);
  return new Float32Array([i[0], i[4], i[8], i[1], i[5], i[9], i[2], i[6], i[10]]);
}
