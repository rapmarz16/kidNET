import { clamp, mix, randomFrom, rgb, smooth } from './math3d.js';

/** Pictures drawn on canvases at run time. The pack ships no image files at all. */

// --- Noise ----------------------------------------------------------------------------

const TABLE = new Uint8Array(512);
{
  const random = randomFrom(20_260);
  const order = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  for (let i = 0; i < 512; i++) TABLE[i] = order[i & 255];
}
const fade = (t) => t * t * (3 - 2 * t);

/** Smooth noise from 0 to 1 in three dimensions, so it wraps round a globe without a seam. */
export function noise(x, y, z = 0) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = fade(x - ix);
  const fy = fade(y - iy);
  const fz = fade(z - iz);
  const a = ix & 255;
  const b = iy & 255;
  const c = iz & 255;
  const at = (i, j, k) => TABLE[TABLE[TABLE[(a + i) & 255] + ((b + j) & 255)] + ((c + k) & 255)];
  const x00 = at(0, 0, 0) + (at(1, 0, 0) - at(0, 0, 0)) * fx;
  const x10 = at(0, 1, 0) + (at(1, 1, 0) - at(0, 1, 0)) * fx;
  const x01 = at(0, 0, 1) + (at(1, 0, 1) - at(0, 0, 1)) * fx;
  const x11 = at(0, 1, 1) + (at(1, 1, 1) - at(0, 1, 1)) * fx;
  const y0 = x00 + (x10 - x00) * fy;
  const y1 = x01 + (x11 - x01) * fy;
  return (y0 + (y1 - y0) * fz) / 255;
}

/** Several sizes of noise added together, from 0 to 1. */
export function fbm(x, y, z = 0, octaves = 5) {
  let sum = 0;
  let size = 0.5;
  let total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x, y, z) * size;
    total += size;
    size *= 0.5;
    x = x * 2.03 + 11.7;
    y = y * 2.03 + 5.3;
    z = z * 2.03 + 7.9;
  }
  return sum / total;
}

// --- Textures -------------------------------------------------------------------------

export class Texture {
  /** `repeat` tiles the picture. The canvas sides should then be powers of two, for WebGL 1. */
  constructor(canvas, { repeat = false, repeatX = repeat, softWidth = 128 } = {}) {
    this.canvas = canvas;
    this.repeat = repeat;
    this.repeatX = repeatX;
    /** How fine a copy the software renderer looks up. */
    this.softWidth = softWidth;
    this.version = 0;
    this.small = null;
  }

  touch() {
    this.version++;
    this.small = null;
  }

  /** The color at one spot, for the software renderer. Uses a shrunken copy. */
  sample(u, v) {
    if (!this.small) {
      const width = Math.min(this.softWidth, this.canvas.width);
      const height = Math.min(Math.ceil(this.softWidth * 0.75), this.canvas.height);
      const canvas = canvasOf(width, height);
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(this.canvas, 0, 0, width, height);
      this.small = context.getImageData(0, 0, width, height);
    }
    const { width, height, data } = this.small;
    const x = Math.floor((this.repeat || this.repeatX ? u - Math.floor(u) : clamp(u)) * (width - 0.01));
    const y = Math.floor((this.repeat ? v - Math.floor(v) : clamp(v)) * (height - 0.01));
    const i = (y * width + x) * 4;
    return [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, data[i + 3] / 255];
  }
}

export function canvasOf(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function drawn(width, height, draw, options) {
  const canvas = canvasOf(width, height);
  draw(canvas.getContext('2d'), width, height);
  return new Texture(canvas, options);
}

/** Big pictures are finished one after another in spare moments, so a lab opens at once. */
const queue = [];
let isWorking = false;
function work() {
  const job = queue.shift();
  if (!job) {
    isWorking = false;
    return;
  }
  job();
  setTimeout(work, 24);
}

function fill(canvas, colorAt, isGlobe) {
  const { width, height } = canvas;
  const context = canvas.getContext('2d');
  const image = context.createImageData(width, height);
  const { data } = image;
  for (let y = 0, i = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const lat = (0.5 - v) * Math.PI;
    const round = Math.cos(lat);
    const up = Math.sin(lat);
    for (let x = 0; x < width; x++, i += 4) {
      const u = (x + 0.5) / width;
      const lon = (u - 0.5) * Math.PI * 2;
      const color = isGlobe ? colorAt(round * Math.sin(lon), up, round * Math.cos(lon), u, v) : colorAt(u, v);
      data[i] = clamp(color[0]) * 255;
      data[i + 1] = clamp(color[1]) * 255;
      data[i + 2] = clamp(color[2]) * 255;
      data[i + 3] = (color[3] ?? 1) * 255;
    }
  }
  context.putImageData(image, 0, 0);
}

/**
 * A texture calculated dot by dot: a rough one now and the real one shortly after.
 * For globes `colorAt` gets the point on the unit ball, otherwise it gets `(u, v)`.
 */
export function computed(width, height, colorAt, { globe = false, repeat = false, repeatX = globe || repeat, softWidth } = {}) {
  const rough = canvasOf(width / 8, height / 8);
  fill(rough, colorAt, globe);
  const texture = new Texture(rough, { repeat, repeatX, softWidth });
  queue.push(() => {
    const canvas = canvasOf(width, height);
    fill(canvas, colorAt, globe);
    texture.canvas = canvas;
    texture.touch();
  });
  if (!isWorking) {
    isWorking = true;
    setTimeout(work, 60);
  }
  return texture;
}

/** Looks up a color on a list of `[position, color]` stops. */
export function ramp(stops) {
  const list = stops.map(([at, color]) => [at, rgb(color)]);
  return (value) => {
    if (value <= list[0][0]) return list[0][1];
    for (let i = 1; i < list.length; i++) {
      const [at, color] = list[i];
      if (value > at) continue;
      const [before, start] = list[i - 1];
      const t = (value - before) / (at - before);
      return [mix(start[0], color[0], t), mix(start[1], color[1], t), mix(start[2], color[2], t)];
    }
    return list.at(-1)[1];
  };
}

/** A soft round light. */
export function glowTexture(color, power = 1) {
  const [r, g, b] = rgb(color).map((part) => Math.round(part * 255));
  return drawn(128, 128, (context) => {
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      gradient.addColorStop(t, `rgba(${r},${g},${b},${((1 - t) ** (2.2 / power) * (1 - smooth(0.7, 1, t))).toFixed(3)})`);
    }
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
  });
}

/** Wood grain running along u. */
export const woodTexture = (light = '#d9a86a', dark = '#a8713c') => {
  const colors = ramp([[0, dark], [0.5, light], [1, dark]]);
  return computed(256, 256, (u, v) => {
    const wave = v * 9 + noise(u * 2, v * 5, 3) * 1.4;
    const grain = noise(u * 5, v * 90, 9) * 0.3;
    return colors(clamp(wave - Math.floor(wave) + grain * 0.6 - 0.1));
  }, { repeat: true });
};
