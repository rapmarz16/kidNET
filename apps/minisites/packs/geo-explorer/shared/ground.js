/** What the land is made of, shared by many scenes. Colors go straight into an `Ink`. */
import { clamp, fbm, noise, ridged, smooth } from './paint-kit.js';

/** Three mixed colors with fine grain close by. */
export function soil(ink, s, [base, patch, fleck], scale = 0.08) {
  ink.set(base).mix(patch, smooth(0.32, 0.68, fbm(s.x * scale, s.y * scale, 3)));
  if (s.d < 90) {
    const close = 1 - s.d / 90;
    ink.mix(fleck, smooth(0.5, 0.85, noise(s.x * 2.3, s.y * 2.3)) * 0.6 * close);
    ink.light(1 + (noise(s.x * 9, s.y * 9) - 0.5) * 0.36 * close + (noise(s.x * 34, s.y * 34) - 0.5) * 0.22 * clamp(1 - s.d / 16));
  } else ink.mix(fleck, smooth(0.45, 0.8, noise(s.x * 0.03, s.y * 0.03)) * 0.35);
}

/** Grass with blades you can see near your feet. */
export function grass(ink, s, colors = ['#6f9a45', '#4f7f38', '#9db35c'], scale = 0.06) {
  soil(ink, s, colors, scale);
  if (s.d < 14) ink.light(0.88 + noise(s.x * 26 + noise(s.x * 7, s.y * 7) * 4, s.y * 26) * 0.32 * (1 - s.d / 14) + 0.12 * (s.d / 14));
}

/** Large stone blocks: rows `row` high, with dark joints. `along` runs along the wall. */
export function blocks(ink, along, up, row, wide, dark = 0.3) {
  const layer = Math.floor(up / row);
  const shifted = along / wide + (layer % 2) * 0.5 + noise(layer * 3.1, 7) * 0.3;
  const inRow = up / row - layer;
  const inBlock = shifted - Math.floor(shifted);
  ink.light(0.88 + noise(Math.floor(shifted) * 5.3 + layer * 9.1, layer * 2.7) * 0.24);
  if (inRow < 0.12 || inBlock < 0.05) ink.light(1 - dark);
}

/** Flat paving with joints. */
export function paving(ink, x, y, size, dark = 0.22) {
  // The visitor stands in the middle of a stone. On a joint, its line would run right through the view.
  const v = y / size + 0.5;
  const row = Math.floor(v);
  const u = x / size + 0.5 + (row % 2) * 0.5;
  ink.light(0.9 + noise(Math.floor(u) * 4.7 + 3, row * 5.9) * 0.2);
  if (u - Math.floor(u) < 0.05 || v - row < 0.05) ink.light(1 - dark);
}

/** A forest seen from above or afar: round treetops with dark gaps. */
export function forest(ink, s, [light, dark, extra], size = 9) {
  const crowns = noise(s.x / size, s.y / size) * 0.6 + noise((s.x / size) * 2.3, (s.y / size) * 2.3 + s.z / size) * 0.4;
  ink.set(dark).mix(light, smooth(0.3, 0.72, crowns)).mix(extra, smooth(0.5, 0.75, fbm(s.x / 420, s.y / 420, 3)) * 0.6);
}

/** Mountains between two distances from the visitor. */
export function range(x, y, { near, full, far = Infinity, height, size, sharp = 1.6, shift = 0, octaves = 5 }) {
  const d = Math.hypot(x, y);
  if (d < near) return 0;
  const rise = smooth(near, full, d) * (far === Infinity ? 1 : 1 - smooth(far * 0.8, far, d));
  return ridged(x / size + shift, y / size - shift, octaves) ** sharp * height * rise;
}

/** A single hill or peak. `shape` below 1 is broad and round, above 1 is pointed. */
export function peak(x, y, [px, py], radius, height, shape = 1.5) {
  const d = Math.hypot(x - px, y - py) / radius;
  return d >= 1 ? 0 : height * (1 - d) ** shape;
}

/** Snow above a height, thinner on steep rock. */
export function snow(ink, s, from, to, color = '#f5f9ff') {
  const line = (noise(s.x * 0.004, s.y * 0.004) - 0.5) * (to - from) * 0.9 + (noise(s.x * 0.03, s.z * 0.03) - 0.5) * (to - from) * 0.5;
  ink.mix(color, smooth(from, to, s.z + line) * (1 - smooth(0.42, 0.72, s.steep) * 0.75));
}
