import { LAND } from './earth-data.js';
import { canvasOf, computed, fbm, mix, noise, ramp, smooth } from './engine3d.js';

const WIDTH = 1024;
const HEIGHT = 512;

/** How much of each spot is land, 0 to 1, with a slightly soft shore. */
function landMask() {
  const canvas = canvasOf(WIDTH, HEIGHT);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.fillStyle = '#000000';
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = '#ffffff';
  for (const ring of LAND) {
    context.beginPath();
    for (let i = 0; i < ring.length; i += 2) {
      context.lineTo(((ring[i] + 180) / 360) * WIDTH, ((90 - ring[i + 1]) / 180) * HEIGHT);
    }
    context.closePath();
    context.fill();
  }
  const { data } = context.getImageData(0, 0, WIDTH, HEIGHT);
  return (u, v) => {
    const x = Math.floor(((u % 1) + 1) % 1 * WIDTH);
    const y = Math.min(HEIGHT - 1, Math.max(0, Math.floor(v * HEIGHT)));
    return data[(y * WIDTH + x) * 4] / 255;
  };
}

/** The Earth seen from space: oceans, forests, deserts, mountains and ice. */
export function earthTexture({ width = 1024, height = 512 } = {}) {
  const landAt = landMask();
  const sea = ramp([[0, '#0b2f66'], [0.45, '#12498c'], [0.8, '#1c6fb0'], [1, '#3fa3c8']]);
  const green = ramp([[0, '#2c6b2f'], [0.5, '#4c8b3a'], [1, '#8aa64f']]);
  const dry = ramp([[0, '#c9a45c'], [0.6, '#dcc07d'], [1, '#b98a4a']]);
  return computed(width, height, (x, y, z, u, v) => {
    // Bends the simple outlines a little, so coasts look natural.
    const bend = (noise(x * 9, y * 9, z * 9) - 0.5) * 0.012;
    const lift = (noise(x * 9 + 40, y * 9, z * 9) - 0.5) * 0.018;
    let land = 0;
    let shore = 0;
    for (const [du, dv] of [[0, 0], [0.0015, 0], [-0.0015, 0], [0, 0.003], [0, -0.003]]) land += landAt(u + bend + du, v + lift + dv) / 5;
    for (const [du, dv] of [[0.011, 0], [-0.011, 0], [0, 0.02], [0, -0.02]]) shore += landAt(u + bend + du, v + lift + dv) / 4;
    const lat = Math.abs(y);
    const rough = fbm(x * 6, y * 6, z * 6, 5);
    const water = sea(rough * 0.55 + shore * 0.5);
    const desert = smooth(0.12, 0.3, Math.abs(lat - 0.02)) * (1 - smooth(0.42, 0.62, lat)) * smooth(0.42, 0.6, fbm(x * 2.4 + 9, y * 2.4, z * 2.4, 3) + (rough - 0.5) * 0.3 + 0.03);
    const ground = green(rough).map((part, i) => mix(part, dry(rough)[i], desert) * mix(0.8, 1.18, rough));
    const snow = smooth(0.86, 0.94, lat + (rough - 0.5) * 0.16);
    const color = water.map((part, i) => mix(part, ground[i], smooth(0.35, 0.65, land)));
    const ice = land > 0.5 ? snow : smooth(0.95, 0.985, lat + (rough - 0.5) * 0.06);
    return color.map((part) => mix(part, 0.95, ice));
  }, { globe: true });
}

/** White clouds with clear gaps, for a slightly bigger ball around the Earth. */
export const cloudTexture = () =>
  computed(512, 256, (x, y, z) => {
    const swirl = noise(x * 2, y * 2, z * 2) * 1.6;
    const cloud = fbm(x * 3 + swirl, y * 5.5, z * 3 + swirl, 5);
    return [1, 1, 1, smooth(0.52, 0.72, cloud) * 0.85];
  }, { globe: true });
