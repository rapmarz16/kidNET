/** Textures painted by code. Most are pale, so that one texture works with every tint. */
import { clamp, lerp, rgb, seeded, smooth, v3 } from './math3d.js';

const made = new Map();

/** Noise that repeats every `period` cells, so that textures tile. */
function tilingNoise(seed, period) {
  const random = seeded(seed);
  const grid = Float32Array.from({ length: period * period }, random);
  const at = (x, y) => grid[(((y % period) + period) % period) * period + (((x % period) + period) % period)];
  return (x, y) => {
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [smooth(0, 1, x - ix), smooth(0, 1, y - iy)];
    return lerp(lerp(at(ix, iy), at(ix + 1, iy), fx), lerp(at(ix, iy + 1), at(ix + 1, iy + 1), fx), fy);
  };
}

/** Layered noise over the unit square, from 0 to 1. */
function layers(seed, period, count = 4) {
  const noises = Array.from({ length: count }, (_, i) => tilingNoise(seed + i * 17, period * 2 ** i));
  return (u, v) => {
    let sum = 0;
    let total = 0;
    noises.forEach((noise, i) => {
      const size = period * 2 ** i;
      sum += noise(u * size, v * size) / 2 ** i;
      total += 1 / 2 ** i;
    });
    return sum / total;
  };
}

function paint(size, shade) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const pen = canvas.getContext('2d');
  const image = pen.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b, a = 1] = shade(x / size, y / size);
      image.data.set([clamp(r, 0, 1) * 255, clamp(g, 0, 1) * 255, clamp(b, 0, 1) * 255, clamp(a, 0, 1) * 255], (y * size + x) * 4);
    }
  }
  pen.putImageData(image, 0, 0);
  return canvas;
}

function draw(size, work) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  work(canvas.getContext('2d'), size);
  return canvas;
}

const grey = (value, warmth = 0) => [value + warmth, value, value - warmth];

const RECIPES = {
  stone() {
    const [big, fine] = [layers(3, 4), layers(9, 24, 3)];
    return paint(256, (u, v) => {
      const crack = Math.abs(big(u, v) - 0.5);
      return grey(0.72 + big(v, u) * 0.24 + fine(u, v) * 0.12 - (crack < 0.012 ? 0.16 : 0), 0.012);
    });
  },
  bricks() {
    const [big, fine] = [layers(5, 4), layers(8, 24, 3)];
    const random = seeded(4);
    const tones = Array.from({ length: 64 }, () => random() * 0.16);
    return paint(256, (u, v) => {
      const row = Math.floor(v * 6);
      const across = u * 3 + (row % 2) * 0.5;
      const [fx, fy] = [across % 1, (v * 6) % 1];
      const edge = Math.min(fx * 2, (1 - fx) * 2, fy, 1 - fy) + (fine(u, v) - 0.5) * 0.06;
      const tone = tones[(row * 7 + (Math.floor(across) % 3)) % 64];
      return grey(lerp(0.42, 0.78 + tone + (big(u, v) - 0.5) * 0.3, smooth(0.03, 0.13, edge)), 0.01);
    });
  },
  grass() {
    const [big, fine] = [layers(21, 4), layers(22, 32, 3)];
    return paint(256, (u, v) => {
      const blade = fine(u, v * 0.5) * 0.36;
      const patch = big(u, v) * 0.2;
      return [0.6 + patch + blade * 0.9, 0.66 + patch * 0.6 + blade, 0.55 + patch * 0.5 + blade * 0.6];
    });
  },
  wood() {
    const [bend, fine] = [layers(31, 3, 3), layers(32, 16, 3)];
    return paint(256, (u, v) => {
      const plank = Math.floor(v * 4);
      const along = u + plank * 0.37;
      const ring = Math.sin((v * 46 + bend(along % 1, v) * 9 + plank * 5) * 1.7) * 0.5 + 0.5;
      const gap = Math.min((v * 4) % 1, 1 - ((v * 4) % 1));
      const value = 0.74 + ring * 0.13 + fine(along % 1, v) * 0.1 + (plank % 2) * 0.05 - (gap < 0.03 ? 0.34 : 0);
      return [value + 0.03, value, value - 0.05];
    });
  },
  sandstone() {
    const [wave, grain] = [layers(41, 3, 3), layers(42, 48, 2)];
    return paint(256, (u, v) => {
      const band = Math.sin((v * 7 + wave(u, v) * 1.4) * Math.PI * 2) * 0.5 + 0.5;
      const value = 0.76 + band * 0.12 + (grain(u, v) - 0.5) * 0.24;
      return [value + 0.03, value, value - 0.05];
    });
  },
  marble() {
    const [twist, soft] = [layers(51, 3, 5), layers(52, 5, 4)];
    return paint(256, (u, v) => {
      const vein = Math.abs(Math.sin((u + v + twist(u, v) * 1.7) * Math.PI * 2));
      const value = 0.8 + smooth(0, 0.35, vein) * 0.16 + (soft(u, v) - 0.5) * 0.08;
      return [value, value, value + 0.015];
    });
  },
  paper() {
    const [pulp, speck] = [layers(61, 24, 3), layers(62, 6, 3)];
    return paint(256, (u, v) => {
      const value = 0.88 + (pulp(u, v) - 0.5) * 0.2 + (speck(u, v) - 0.5) * 0.08;
      return [value + 0.01, value, value - 0.01];
    });
  },
  water() {
    const [a, b] = [layers(71, 5, 3), layers(72, 7, 3)];
    return paint(256, (u, v) => {
      const line = 1 - Math.abs(a(u, v) + b(v, u) - 1) * 5;
      const value = 0.76 + smooth(0.5, 1, line) * 0.24 + (a(u, v) - 0.5) * 0.12;
      return [value, value, value];
    });
  },
  metal() {
    const [brush, big] = [layers(81, 2, 3), layers(82, 64, 2)];
    return paint(256, (u, v) => {
      const seam = Math.min(u * 2 % 1, 1 - (u * 2 % 1), v * 2 % 1, 1 - (v * 2 % 1));
      return grey(0.84 + (brush(u, v) - 0.5) * 0.12 + (big(u, v) - 0.5) * 0.08 - (seam < 0.012 ? 0.3 : 0));
    });
  },
  meteor() {
    const [big, fine] = [layers(91, 4), layers(92, 20, 3)];
    const random = seeded(93);
    const pits = Array.from({ length: 22 }, () => [random(), random(), 0.02 + random() * 0.07]);
    return paint(256, (u, v) => {
      let value = 0.62 + big(u, v) * 0.34 + (fine(u, v) - 0.5) * 0.2;
      for (const [x, y, size] of pits) {
        const away = [Math.abs(u - x), Math.abs(v - y)].map((d) => Math.min(d, 1 - d));
        const far = Math.hypot(...away) / size;
        if (far < 1) value -= 0.24 * (1 - far ** 4);
        else if (far < 1.2) value += 0.1;
      }
      return grey(value, 0.015);
    });
  },
  nebula() {
    const [a, b, c] = [layers(101, 3, 5), layers(102, 4, 5), layers(103, 3, 4)];
    return paint(256, (u, v) => {
      const cloud = smooth(0.4, 0.75, a(u, v));
      const pink = smooth(0.45, 0.8, b(u, v)) * 0.8;
      const blue = smooth(0.35, 0.8, c(u, v)) * 0.7;
      return [0.1 + pink + cloud * 0.25, 0.08 + blue * 0.6 + cloud * 0.2, 0.25 + blue + pink * 0.6];
    });
  },
  /** The ribbon of colour inside a glass marble. */
  swirl: () =>
    draw(512, (pen, size) => {
      const back = pen.createLinearGradient(0, 0, 0, size);
      ['#0b4fc4', '#1f8df0', '#59d3ff', '#1f8df0', '#0b3fa8'].forEach((color, i) => back.addColorStop(i / 4, color));
      pen.fillStyle = back;
      pen.fillRect(0, 0, size, size);
      ['#ffffff', '#ffd23f', '#ff5a7a', '#ffffff', '#4ff0c0', '#ff9d2e'].forEach((color, i) => {
        pen.strokeStyle = color;
        pen.lineCap = 'round';
        for (const [width, alpha] of [[44, 0.18], [28, 0.45], [15, 0.95]]) {
          pen.globalAlpha = alpha;
          pen.lineWidth = width;
          pen.beginPath();
          for (let y = -20; y <= size + 20; y += 8) pen.lineTo(((i + 0.5) / 6) * size + Math.sin((y / size) * Math.PI * 2 + i) * 30, y);
          pen.stroke();
        }
      });
    }),
  /** A soft round shadow. */
  shadow: () =>
    draw(64, (pen) => {
      const fade = pen.createRadialGradient(32, 32, 2, 32, 32, 31);
      fade.addColorStop(0, 'rgb(255 255 255 / 100%)');
      fade.addColorStop(0.5, 'rgb(255 255 255 / 60%)');
      fade.addColorStop(1, 'rgb(255 255 255 / 0%)');
      pen.fillStyle = fade;
      pen.fillRect(0, 0, 64, 64);
    }),
  /** Arrow stripes, pointing up the texture. */
  chevrons: () =>
    draw(128, (pen) => {
      pen.fillStyle = '#14233a';
      pen.fillRect(0, 0, 128, 128);
      for (const y of [6, 70]) {
        const glow = pen.createLinearGradient(0, y, 0, y + 58);
        glow.addColorStop(0, '#fff7c2');
        glow.addColorStop(1, '#ff8a1f');
        pen.fillStyle = glow;
        pen.beginPath();
        [[64, y], [118, y + 34], [118, y + 56], [64, y + 22], [10, y + 56], [10, y + 34]].forEach(([px, py]) => pen.lineTo(px, py));
        pen.fill();
      }
    }),
  checks: () =>
    draw(128, (pen) => {
      pen.fillStyle = '#ffffff';
      pen.fillRect(0, 0, 128, 128);
      pen.fillStyle = '#20242e';
      for (let i = 0; i < 16; i++) if ((i + Math.floor(i / 4)) % 2) pen.fillRect((i % 4) * 32, Math.floor(i / 4) * 32, 32, 32);
    }),
};

/** A texture by name, painted the first time it is needed. */
export function texture(name) {
  if (!made.has(name)) made.set(name, { canvas: RECIPES[name](), isSmoothEdged: name === 'shadow' });
  return made.get(name);
}

/** A one-off texture. `work(pen, size)` draws it. */
export function customTexture(size, work) {
  return { canvas: draw(size, work) };
}

// --- Sky -----------------------------------------------------------------------------

/** The colour of the sky in one direction. The WebGL shader does the same sums. */
export function skyShade(sky, noise) {
  const [top, horizon, ground, sunColor] = [sky.top, sky.horizon, sky.ground, sky.sunColor].map(rgb);
  const sun = v3.unit(sky.sunDirection);
  const [cloudColor, hazeA, hazeB] = [sky.cloudColor, sky.nebula[0], sky.nebula[1]].map(rgb);
  return (dir) => {
    const up = dir[1];
    let color = up > 0 ? v3.lerp(horizon, top, Math.min(1, up * 1.35) ** 0.62) : v3.lerp(horizon, ground, Math.min(1, -up * 2.2) ** 0.6);
    if (sky.nebulaAmount > 0) {
      const a = noise(dir[0] * 1.7 + 4, dir[1] * 1.7 + dir[2] * 1.3);
      const b = noise(dir[2] * 1.9 + 9, dir[1] * 2.1 - dir[0] * 1.1);
      color = v3.lerp(color, hazeA, smooth(0.42, 0.85, a) * sky.nebulaAmount);
      color = v3.lerp(color, hazeB, smooth(0.45, 0.85, b) * sky.nebulaAmount * 0.85);
    }
    const over = sky.hasCloudsBelow ? Math.abs(up) : up;
    if (sky.clouds > 0 && over > 0.02) {
      const cloud = smooth(1 - sky.clouds, 1.25 - sky.clouds, noise((dir[0] / (over + 0.22)) * 1.1 + (up > 0 ? 3 : 9), (dir[2] / (over + 0.22)) * 1.1));
      color = v3.lerp(color, cloudColor, cloud * smooth(0.02, 0.22, over) * 0.92);
    }
    const near = Math.max(0, v3.dot(dir, sun));
    const halo = near ** 6 * 0.18 + near ** 60 * 0.35 + (near > 0.9988 ? 1 : 0) * sky.sunDisc;
    return v3.along(color, sunColor, halo * sky.sunGlow);
  };
}

/** The whole sky as a small picture, for browsers without WebGL. */
export function paintSky(sky, width = 256) {
  const noise = (() => {
    const layered = layers(7, 8, 3);
    return (x, y) => layered(((x / 8) % 1 + 1) % 1, ((y / 8) % 1 + 1) % 1);
  })();
  const shade = skyShade(sky, noise);
  const height = width / 2;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const random = seeded(12);
  for (let y = 0; y < height; y++) {
    const pitch = Math.PI * (0.5 - (y + 0.5) / height);
    for (let x = 0; x < width; x++) {
      const yaw = ((x + 0.5) / width) * Math.PI * 2 - Math.PI;
      let color = shade([Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw)]);
      if (random() < sky.stars * 0.012) color = v3.add(color, [0.14, 0.15, 0.2]);
      pixels.set([color[0] * 255, color[1] * 255, color[2] * 255, 255], (y * width + x) * 4);
    }
  }
  return { width, height, pixels };
}
