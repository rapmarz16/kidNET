/** Small tools for painting: colors, repeatable chance and noise. None of them need a screen. */

export const RAD = Math.PI / 180;
export const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (from, to, value) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
/** The shortest way round from one bearing to another, from -180 to 180. */
export const turnTo = (from, to) => ((((to - from + 180) % 360) + 360) % 360) - 180;
/** East and north, in meters, of something at a compass bearing and distance. */
export const polar = (bearing, distance) => [Math.sin(bearing * RAD) * distance, Math.cos(bearing * RAD) * distance];

const rgbCache = new Map();
/** `[red, green, blue]` of a `#rrggbb` color. Arrays pass straight through. */
export function rgb(color) {
  if (typeof color !== 'string') return color;
  let parts = rgbCache.get(color);
  if (!parts) {
    const value = parseInt(color.slice(1), 16);
    parts = [value >> 16, (value >> 8) & 255, value & 255];
    rgbCache.set(color, parts);
  }
  return parts;
}
export const mixColor = (a, b, t) => rgb(a).map((part, i) => mix(part, rgb(b)[i], t));
export const css = ([r, g, b], alpha = 1) => `rgba(${Math.round(clamp(r, 0, 255))},${Math.round(clamp(g, 0, 255))},${Math.round(clamp(b, 0, 255))},${alpha})`;

/** One changeable color, so that millions of pixels do not need millions of arrays. */
export class Ink {
  r = 0;
  g = 0;
  b = 0;

  set(color) {
    [this.r, this.g, this.b] = rgb(color);
    return this;
  }

  mix(color, t) {
    if (t <= 0) return this;
    const parts = rgb(color);
    const amount = t > 1 ? 1 : t;
    this.r += (parts[0] - this.r) * amount;
    this.g += (parts[1] - this.g) * amount;
    this.b += (parts[2] - this.b) * amount;
    return this;
  }

  light(amount) {
    this.r *= amount;
    this.g *= amount;
    this.b *= amount;
    return this;
  }
}

/** Numbers from 0 to 1 that are the same every time for the same seed. */
export function chance(seed) {
  let state = 0;
  for (const letter of String(seed)) state = (Math.imul(state ^ letter.charCodeAt(0), 0x5bd1e995) + 0x3c6ef372) | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const SIZE = 256;
const GRID = new Float32Array(SIZE * SIZE);
{
  const next = chance('kidnet-geo');
  for (let i = 0; i < GRID.length; i++) GRID[i] = next();
}

/** Smooth random hills from 0 to 1. */
export function noise(x, y) {
  const fx = Math.floor(x);
  const fy = Math.floor(y);
  let tx = x - fx;
  let ty = y - fy;
  tx = tx * tx * (3 - 2 * tx);
  ty = ty * ty * (3 - 2 * ty);
  const x0 = fx & 255;
  const x1 = (fx + 1) & 255;
  const y0 = (fy & 255) << 8;
  const y1 = ((fy + 1) & 255) << 8;
  const top = GRID[y0 | x0] + (GRID[y0 | x1] - GRID[y0 | x0]) * tx;
  const bottom = GRID[y1 | x0] + (GRID[y1 | x1] - GRID[y1 | x0]) * tx;
  return top + (bottom - top) * ty;
}

/**
 * Noise by compass bearing, for shores and cliffs that go all the way round. It joins up at north, where
 * plain noise of a bearing would jump. `detail` is how many bumps there are in one degree.
 */
export function ringNoise(bearing, detail, seed = 0) {
  const reach = (detail * 180) / Math.PI;
  return noise(seed * 7.3 + 40 + Math.sin(bearing * RAD) * reach, seed * 3.1 + 40 + Math.cos(bearing * RAD) * reach);
}

/** Hills with smaller hills on them. */
export function fbm(x, y, octaves = 4) {
  let sum = 0;
  let size = 0.5;
  let total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x, y) * size;
    total += size;
    size *= 0.5;
    const next = x * 1.63 + y * 1.18 + 17.3;
    y = y * 1.63 - x * 1.18 + 9.1;
    x = next;
  }
  return sum / total;
}

/** Sharp mountain crests, from 0 to 1. */
export function ridged(x, y, octaves = 5) {
  let sum = 0;
  let size = 0.5;
  let total = 0;
  let weight = 1;
  for (let i = 0; i < octaves; i++) {
    let crest = 1 - Math.abs(noise(x, y) * 2 - 1);
    crest *= crest * weight;
    weight = clamp(crest * 1.7);
    sum += crest * size;
    total += size;
    size *= 0.5;
    const next = x * 1.63 + y * 1.18 + 5.7;
    y = y * 1.63 - x * 1.18 + 3.3;
    x = next;
  }
  return sum / total;
}

// --- Taking turns with the page -----------------------------------------------------------------

/** Painting lets the page breathe after this long, so buttons and spinners keep moving. */
const SLICE_MS = 20;

/** Unlike a timer, a message is not held back while the page is in the background. */
let bell = null;
const sleepers = [];
const breathe = () => new Promise((resolve) => {
  if (!bell) {
    bell = new MessageChannel();
    bell.port1.onmessage = () => sleepers.shift()?.();
  }
  sleepers.push(resolve);
  bell.port2.postMessage(0);
});

export class Pacer {
  constructor(signal = null) {
    this.signal = signal;
    this.since = performance.now();
  }

  /** Lets the page breathe when it is time to. */
  async rest() {
    if (performance.now() - this.since >= SLICE_MS) await this.pause();
  }

  /** Lets the page breathe right away, before one big step that cannot be cut up. */
  async pause() {
    await breathe();
    this.signal?.throwIfAborted();
    this.since = performance.now();
  }
}
