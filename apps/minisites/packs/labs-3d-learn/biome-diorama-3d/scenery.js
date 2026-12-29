import {
  Geometry, Mesh, TAU, capsule, clamp, cylinder, drawn, fbm, merge, mix, noise, randomFrom, shade, sheet, smooth, sphere, tube,
} from '../shared/engine3d.js';

/** Land, water, plants and rocks for the dioramas. Every diorama is a block 4 wide and 4 deep. */

export const HALF = 2;
export const FLOOR = -1.05;
const STEPS = 46;

const lerpSide = (side, t) => {
  const s = mix(-HALF, HALF, t);
  return [[s, HALF], [HALF, -s], [-s, -HALF], [-HALF, s]][side];
};
const SIDE_NORMALS = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]];

/** An upright wall round the block from `low(x, z)` to `high(x, z)`. */
function walls(low, high, color, rows, steps = STEPS) {
  const positions = [];
  const normals = [];
  const colors = [];
  const indices = [];
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i <= steps; i++) {
      const [x, z] = lerpSide(side, i / steps);
      const top = high(x, z);
      const bottom = Math.min(low(x, z), top);
      for (let row = 0; row <= rows; row++) {
        const y = mix(top, bottom, row / rows);
        const at = positions.length / 3;
        positions.push(x, y, z);
        normals.push(...SIDE_NORMALS[side]);
        colors.push(...color(top - y, y, side * 4 + (i / steps) * 4));
        if (i === steps || row === rows) continue;
        indices.push(at, at + 1, at + rows + 2, at, at + rows + 2, at + rows + 1);
      }
    }
  }
  return new Geometry({ positions, normals, colors, indices });
}

/** The land itself with its cut sides, where the layers underneath can be seen. */
export function land(height, color, layer) {
  const make = (steps) => {
    const top = sheet(HALF * 2, HALF * 2, steps, steps, height).paint(([x, y, z], n) => color(x, y, z, n));
    return merge(top, walls(() => FLOOR, height, layer, 16, steps));
  };
  const mesh = make(STEPS);
  mesh.simpler = () => make(22);
  const node = new Mesh(mesh, { rough: 0.95, shine: 0.4, rim: 0.05 });
  node.order = -1;
  return node;
}

/** Water up to a level, cut off at the sides of the block like the land. */
export function water(height, level, { color, opacity = 0.6, side = opacity * 0.5 }) {
  const sides = new Mesh(walls(height, () => level, () => [1, 1, 1], 1), { color, opacity: side, rough: 0.2, casts: false, receives: false, rim: 0.1 }, { order: 3 });
  const surface = sheet(HALF * 2, HALF * 2, 30, 30).move(0, level, 0);
  // Leaves out the water that would lie under dry land.
  const { positions: p, indices } = surface;
  const isWet = indices.map((k) => height(p[k * 3], p[k * 3 + 2]) < level + 0.03);
  surface.indices = indices.filter((_, i) => [0, 1, 2].some((k) => isWet[i - (i % 3) + k]));
  const top = new Mesh(surface, { color, opacity, rough: 0.12, effect: 'water', casts: false, doubleSided: true }, { order: 2 });
  sides.isPickable = top.isPickable = false;
  return [sides, top];
}

/** Colors for the cut sides. `bands` are `[depth, color]` from the top down. */
export const layers = (bands, wobble = 0.1) => (depth, y, along) => {
  const at = depth + (noise(along * 1.4, y * 1.5, 4) - 0.5) * wobble * 2;
  const color = (bands.find(([to]) => at < to) ?? bands.at(-1))[1];
  const speck = noise(along * 9, y * 22, 1);
  return shade(color, 0.86 + fbm(along * 3, y * 9, 7, 3) * 0.26 + (speck > 0.8 ? 0.14 : 0));
};

// --- Plants -------------------------------------------------------------------------------

const lumpy = (amount, size, seed = 0) => ([x, y, z]) => (fbm(x * size + seed, y * size, z * size, 3) - 0.5) * amount;

/** A leaf or a frond: a long strip that bends down, broad in the middle. */
export function leaf(length, width, bend, color, { lift = 0.5, columns = 7 } = {}) {
  const mesh = sheet(1, 1, 2, columns);
  const p = mesh.positions;
  for (let i = 0; i < p.length; i += 3) {
    const t = p[i + 2] + 0.5;
    const across = p[i] * 2;
    const wide = Math.sin(Math.PI * clamp(t * 0.93 + 0.05)) ** 0.75 * width;
    p[i] = across * wide;
    p[i + 1] = t * lift * length - t * t * bend * length - Math.abs(across) * wide * 0.35;
    p[i + 2] = t * length;
  }
  return mesh.smooth().paint(([x, , z]) => shade(color, (Math.abs(x) < 0.006 ? 1.25 : 0.9) + z * 0.12));
}

export function fern(x, y, z, size, color, seed = 0) {
  const count = 9;
  return Array.from({ length: count }, (_, i) =>
    leaf(size * (0.85 + noise(i, seed) * 0.35), size * 0.15, 0.75, shade(color, 0.85 + noise(i * 3, seed, 5) * 0.35), { lift: 0.8 })
      .turn('y', (i / count) * TAU + seed).move(x, y, z));
}

/** A tall forest tree with roots like walls and a wide green roof. */
export function jungleTree(x, y, z, height, spread, seed = 1) {
  const random = randomFrom(seed);
  const lean = (random() - 0.5) * 0.24;
  const trunkAt = (t) => [x + lean * t * t, y + t * height, z + Math.sin(t * 2 + seed) * 0.05];
  const bark = ([px, py, pz]) => shade('#8a6b4e', 0.72 + noise(px * 16, py * 3, pz * 16) * 0.5);
  const wood = [tube(Array.from({ length: 9 }, (_, i) => trunkAt(i / 8)), (t) => mix(0.12, 0.06, t) * (height / 2.2), 10).paint(bark)];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + seed;
    wood.push(tube([[x, y + height * 0.2, z], [x + Math.sin(a) * 0.1, y + 0.13, z + Math.cos(a) * 0.1], [x + Math.sin(a) * 0.27, y - 0.04, z + Math.cos(a) * 0.27]], (t) => 0.055 * (1 - t * 0.5), 7).paint(bark));
  }
  const leaves = [];
  const greens = ['#3d9a45', '#56b04a', '#2f7f45', '#73c04d'];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + seed * 2;
    const r = i === 0 ? 0 : spread * (0.42 + random() * 0.2);
    const s = spread * (i === 0 ? 0.62 : 0.4 + random() * 0.14);
    const at = [x + lean + Math.sin(a) * r, y + height * (i === 0 ? 1.07 : 0.93 + random() * 0.1), z + Math.cos(a) * r];
    wood.push(tube([trunkAt(0.72), [mix(trunkAt(0.8)[0], at[0], 0.6), at[1] - s * 0.35, mix(trunkAt(0.8)[2], at[2], 0.6)], at], 0.028, 6).paint(bark));
    leaves.push(sphere(1, 18, 12).stretch(s, s * 0.62, s).bump(lumpy(s * 0.62, 5.5 / s, i)).move(...at)
      .paint(([px, py, pz], n) => shade(greens[i % 4], 0.62 + (n[1] * 0.5 + 0.5) * 0.45 + noise(px * 13, py * 13, pz * 13) * 0.24)));
  }
  return { wood, leaves, branch: trunkAt(0.72) };
}

export function palm(x, y, z, height, seed = 1, { fruit = false, color = '#5fae4a' } = {}) {
  const lean = [Math.sin(seed * 2.4) * 0.3, Math.cos(seed * 2.4) * 0.3];
  const at = (t) => [x + lean[0] * t * t * height, y + t * height, z + lean[1] * t * t * height];
  const top = at(1);
  const parts = [tube(Array.from({ length: 15 }, (_, i) => at(i / 14)), (t) => 0.062 - t * 0.022 + (Math.round(t * 14) % 2) * 0.007, 9)
    .paint(([, py]) => shade('#a5815a', Math.floor((py - y) * 24) % 2 ? 0.95 : 0.72))];
  const count = 11;
  const fronds = Array.from({ length: count }, (_, i) =>
    leaf(height * 0.52, height * 0.062, 0.95 + (i % 3) * 0.2, shade(color, 0.85 + (i % 3) * 0.13), { lift: 0.72 - (i % 3) * 0.2, columns: 9 })
      .turn('y', (i / count) * TAU + seed).move(...top));
  if (fruit) for (let i = 0; i < 9; i++) parts.push(sphere(0.028, 8, 6).move(top[0] + Math.sin(i * 2.4) * 0.08, top[1] - 0.05 - (i % 3) * 0.045, top[2] + Math.cos(i * 2.4) * 0.08).paint('#b4531f'));
  return { wood: parts, leaves: fronds };
}

export function flower(x, y, z, size, petals, middle = '#ffd34d') {
  return [
    tube([[x, y, z], [x + size * 0.1, y + size * 0.6, z], [x, y + size, z]], size * 0.045, 5).paint('#5a9b45'),
    Array.from({ length: 6 }, (_, i) => sphere(1, 8, 6).stretch(size * 0.17, size * 0.06, size * 0.25).move(0, 0, size * 0.25).turn('x', -0.35).turn('y', (i / 6) * TAU).move(x, y + size, z).paint(petals)),
    sphere(size * 0.13, 8, 6).move(x, y + size * 1.03, z).paint(middle),
  ];
}

export function grass(x, y, z, size, color, seed = 0, blades = 7) {
  return Array.from({ length: blades }, (_, i) =>
    leaf(size * (0.7 + noise(i * 5, seed) * 0.6), size * 0.05, 0.25, shade(color, 0.8 + noise(i, seed, 3) * 0.4), { lift: 1.6, columns: 4 }).turn('y', (i / blades) * TAU + seed).move(x, y, z));
}

export const rock = (x, y, z, size, color, seed = 0, flat = 0.7) =>
  sphere(1, 16, 11).stretch(size, size * flat, size * 0.86).bump(lumpy(size * 0.85, 2.1 / size, seed)).move(x, y, z)
    .paint(([px, py, pz], n) => shade(color, 0.7 + fbm(px * 8, py * 8, pz * 8, 3) * 0.45 + n[1] * 0.12));

// --- Under the sea ----------------------------------------------------------------------------

export function branchCoral(x, y, z, size, color, seed = 1) {
  const random = randomFrom(seed);
  const parts = [];
  const grow = (from, angle, tilt, length, width, depth) => {
    const to = [from[0] + Math.sin(angle) * Math.sin(tilt) * length, from[1] + Math.cos(tilt) * length, from[2] + Math.cos(angle) * Math.sin(tilt) * length];
    parts.push(tube([from, to], (t) => width * (1 - t * 0.25), 7).paint(([, py]) => shade(color, 0.72 + clamp((py - y) / size) * 0.55)));
    parts.push(sphere(width * 0.8, 7, 5).move(...to).paint(shade(color, depth === 0 ? 1.5 : 1.05)));
    if (depth === 0) return;
    for (let i = 0; i < 3; i++) grow(to, angle + (i - 1) * 1.7 + random() * 0.7, clamp(tilt * 0.5 + 0.22 + random() * 0.45, 0, 1), length * 0.72, width * 0.74, depth - 1);
  };
  for (let i = 0; i < 4; i++) grow([x, y - 0.02, z], (i / 4) * TAU + random(), 0.3 + random() * 0.4, size * 0.4, size * 0.085, 2);
  return parts;
}

export function brainCoral(x, y, z, size, color) {
  const groove = ([px, py, pz]) => Math.sin(fbm(px * 5 / size * 0.3, py * 5 / size * 0.3, pz * 5 / size * 0.3, 2) * 34);
  return sphere(1, 40, 26).stretch(size, size * 0.72, size).bump((at) => groove(at) * size * 0.035).paint((at) => shade(color, 0.86 + groove(at) * 0.24)).move(x, y, z);
}

export function tableCoral(x, y, z, size, color) {
  return [
    cylinder(size * 0.5, size * 0.12, size * 0.5, 14).move(x, y + size * 0.25, z).paint(shade(color, 0.7)),
    sphere(1, 26, 10).stretch(size, size * 0.09, size * 0.9).bump(lumpy(size * 0.3, 7 / size)).move(x, y + size * 0.53, z).paint((at) => shade(color, 0.8 + noise(at[0] * 30, at[1] * 30, at[2] * 30) * 0.4)),
  ];
}

export const tubeSponge = (x, y, z, size, color) => Array.from({ length: 6 }, (_, i) => {
  const a = i * 2.4;
  const h = size * (0.6 + noise(i * 7, 3) * 0.7);
  const at = [x + Math.sin(a) * size * 0.2, y, z + Math.cos(a) * size * 0.2];
  return [
    tube([at, [at[0] + Math.sin(a) * 0.03, y + h * 0.6, at[2] + Math.cos(a) * 0.03], [at[0] + Math.sin(a) * 0.05, y + h, at[2] + Math.cos(a) * 0.05]], (t) => size * (0.085 + t * 0.035), 10).paint(([, py]) => shade(color, 0.7 + ((py - y) / h) * 0.45)),
    cylinder(size * 0.095, size * 0.095, 0.006, 10).move(at[0] + Math.sin(a) * 0.05, y + h, at[2] + Math.cos(a) * 0.05).paint(shade(color, 0.3)),
  ];
});

export function anemone(x, y, z, size) {
  const parts = [cylinder(size * 0.55, size * 0.4, size * 0.35, 16).move(x, y + size * 0.15, z).paint('#a4508c')];
  for (let i = 0; i < 46; i++) {
    const a = i * 2.39996;
    const r = Math.sqrt(i / 46) * size * 0.52;
    const lean = r * 0.75;
    const from = [x + Math.sin(a) * r, y + size * 0.3, z + Math.cos(a) * r];
    const to = [from[0] + Math.sin(a) * lean, from[1] + size * 0.52, from[2] + Math.cos(a) * lean];
    parts.push(tube([from, [mix(from[0], to[0], 0.35), from[1] + size * 0.3, mix(from[2], to[2], 0.35)], to], size * 0.045, 6).paint('#f3a0c4'), sphere(size * 0.065, 7, 5).move(...to).paint('#fff0b8'));
  }
  return parts;
}

export function starfish(x, y, z, size, color) {
  return [
    sphere(1, 12, 8).stretch(size * 0.34, size * 0.17, size * 0.34).move(x, y, z).paint(color),
    Array.from({ length: 5 }, (_, i) => capsule(size * 0.15, size * 0.5, 10).stretch(1, 1, 0.75).turn('x', Math.PI / 2).move(0, 0, size * 0.42).turn('y', (i / 5) * TAU).move(x, y, z).paint((at) => (noise(at[0] * 60, at[1] * 60, at[2] * 60) > 0.66 ? '#ffd9a0' : color))),
  ];
}

// --- Ice and sand -------------------------------------------------------------------------------

export function iceberg(x, y, z, size, seed = 0) {
  return sphere(1, 13, 9).stretch(size, size * 1.05, size * 0.8).bump(lumpy(size * 1.2, 1.6 / size, seed)).move(x, y, z).flat()
    .paint(([, py], n) => (n[1] > 0.55 ? '#ffffff' : shade('#a9dcf0', 0.82 + clamp((py - y) / size) * 0.25)));
}
export const floe = (x, y, z, size, seed) => sphere(1, 11, 7).stretch(size, 0.085, size * 0.8).bump(lumpy(size * 0.5, 3 / size, seed)).move(x, y, z).flat()
  .paint((_, n) => (n[1] > 0.4 ? '#fbfeff' : '#9fd3ea'));

export const pebbles = (count, seed, height, color, where) => {
  const random = randomFrom(seed);
  return Array.from({ length: count }, () => {
    const [x, z] = where(random);
    const size = 0.02 + random() * 0.05;
    return sphere(1, 8, 6).stretch(size, size * 0.6, size * 0.8).turn('y', random() * 6).move(x, height(x, z), z).paint(shade(color, 0.75 + random() * 0.5));
  });
};

/** Water falling: white streaks that slide down a sheet. */
export function waterfall(width, height) {
  const map = drawn(128, 128, (context) => {
    context.clearRect(0, 0, 128, 128);
    for (let i = 0; i < 74; i++) {
      const x = noise(i * 3.7, 2) * 128;
      context.fillStyle = `rgba(255,255,255,${0.16 + noise(i, 9) * 0.4})`;
      const y = noise(i * 5.1, 7) * 128;
      const long = 24 + noise(i, 4) * 60;
      const wide = 1 + noise(i * 2, 8) * 4;
      context.fillRect(x, y, wide, long);
      context.fillRect(x, y - 128, wide, long);
    }
  }, { repeat: true });
  const back = new Mesh(sheet(width, height, 6, 8).turn('x', Math.PI / 2), { color: '#8fd2e6', opacity: 0.85, rough: 0.2, doubleSided: true, casts: false }, { order: 1 });
  const streaks = new Mesh(sheet(width, height, 1, 1).turn('x', Math.PI / 2).move(0, 0, 0.012), { map, opacity: 0.99, unlit: true, doubleSided: true, casts: false }, { order: 2 });
  return { back, streaks };
}

/** Curtains of northern light. */
export const auroraTexture = () => drawn(512, 128, (context, width, height) => {
  for (let x = 0; x < width; x++) {
    const ray = 0.35 + noise(x * 0.11, 3) * 0.65;
    const top = height * (0.06 + noise(x * 0.05, 8) * 0.34);
    const gradient = context.createLinearGradient(0, top, 0, height);
    const edge = smooth(0, 60, x) * smooth(width, width - 60, x);
    gradient.addColorStop(0, 'rgba(150,80,255,0)');
    gradient.addColorStop(0.35, `rgba(110,120,255,${0.32 * ray * edge})`);
    gradient.addColorStop(0.8, `rgba(60,255,160,${0.85 * ray * edge})`);
    gradient.addColorStop(1, 'rgba(60,255,160,0)');
    context.fillStyle = gradient;
    context.fillRect(x, 0, 1, height);
  }
});
