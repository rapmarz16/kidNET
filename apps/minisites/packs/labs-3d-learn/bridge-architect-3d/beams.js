import { box, computed, cylinder, merge, mix, noise, rgb } from '../shared/engine3d.js';
import { TRACK_WIDTH } from './canyon.js';

/** How every material looks. Shapes are one meter long and are stretched along x to fit. */

const bothSides = (make) => merge([1, -1].map((side) => [make(side)].flat(3).map((part) => part.move(0, 0, side * TRACK_WIDTH))));
const rod = (radius, length = 1, columns = 14) => cylinder(radius, radius, length, columns).turn('z', Math.PI / 2);

export const LOOKS = { wood: '#dca96c', bamboo: '#b9c45c', cable: '#4a5360', stone: '#c3b8a6', steel: '#8fa6ba', titanium: '#dfe9f6', road: '#ffffff' };
/** Little pictures for the buttons, drawn with CSS. */
export const SWATCHES = {
  wood: 'repeating-linear-gradient(90deg, #d39a58 0 9px, #c08447 9px 11px, #dca96c 11px 17px)',
  bamboo: 'repeating-linear-gradient(90deg, #a9c052 0 15px, #6d8530 15px 18px)',
  cable: 'repeating-linear-gradient(115deg, #59626f 0 4px, #2f3640 4px 7px)',
  stone: 'repeating-linear-gradient(90deg, #cbbfab 0 13px, #8d8271 13px 15px)',
  steel: 'radial-gradient(circle at 5px 50%, #5d7186 0 2px, transparent 3px) 0 0 / 14px 100%, linear-gradient(#b6c6d4, #7f95a8)',
  titanium: 'linear-gradient(100deg, #b9cde6, #ffffff 40%, #9fb8d8 60%, #eaf3ff)',
};

export const beamShapes = {
  wood: bothSides(() => [box(0.98, 0.3, 0.26, 0.04), [-0.43, 0.43].map((x) => box(0.05, 0.34, 0.3).move(x, 0, 0).paint('#77706a'))]),
  bamboo: bothSides(() => [
    [[0.09, 0.08], [-0.09, 0.08], [0, -0.08]].map(([z, y]) => rod(0.095, 1, 10).move(0, y, z)),
    [-0.42, 0, 0.42].map((x) => rod(0.2, 0.05, 12).move(x, 0, 0).paint('#8a6a3c')),
  ]),
  cable: bothSides(() => [rod(0.06, 1, 10), [-0.47, 0.47].map((x) => rod(0.12, 0.05, 12).move(x, 0, 0).paint('#e8b53a'))]),
  stone: bothSides(() => box(1, 0.46, 0.48, 0.05)),
  steel: bothSides(() => [box(1, 0.07, 0.32).move(0, 0.13, 0), box(1, 0.07, 0.32).move(0, -0.13, 0), box(1, 0.2, 0.09), [-0.44, 0.44].map((x) => box(0.1, 0.3, 0.2).move(x, 0, 0).paint('#b9c4cd'))]),
  titanium: bothSides(() => [rod(0.13, 1, 18), [-0.4, 0, 0.4].map((x) => rod(0.165, 0.05, 6).move(x, 0, 0).paint('#6fa3e8'))]),
  road: merge(
    box(1, 0.16, 2.9).move(0, 0.03, 0).paint('#8d949c'), [1, -1].map((side) => box(1, 0.3, 0.22).move(0, -0.02, side * TRACK_WIDTH).paint('#75808c')),
    [0.62, -0.62].map((z) => box(1, 0.11, 0.1).move(0, 0.29, z).paint('#aeb8c3')),
    [-0.375, -0.125, 0.125, 0.375].map((x) => box(0.1, 0.1, 1.9).move(x, 0.15, 0).paint('#6e4e34')),
  ),
};
export const pinShape = merge([1, -1].map((side) => [
  cylinder(0.25, 0.25, 0.44, 18).turn('x', Math.PI / 2).move(0, 0, side * TRACK_WIDTH), cylinder(0.12, 0.12, 0.52, 6).turn('x', Math.PI / 2).move(0, 0, side * TRACK_WIDTH).paint('#f0c04a'),
]));
export const crossShape = box(0.15, 0.15, TRACK_WIDTH * 2);

/** Drawn light, so that beams can be tinted by their load. */
export const beamSkins = () => ({
  wood: computed(128, 64, (u, v) => {
    const grain = 0.84 + noise(u * 4, v * 26, 2) * 0.16 - (noise(u * 2, v * 60, 7) > 0.74 ? 0.1 : 0);
    return [grain, grain * 0.985, grain * 0.96];
  }, { softWidth: 2 }),
  bamboo: computed(128, 32, (u, v) => {
    const value = 0.9 + noise(u * 3, v * 30, 5) * 0.12 - (Math.abs(((u * 4) % 1) - 0.5) < 0.045 ? 0.28 : 0);
    return [value, value, value * 0.94];
  }, { softWidth: 2 }),
  stone: computed(128, 64, (u, v) => {
    const isJoint = (u * 3) % 1 < 0.045;
    const value = isJoint ? 0.5 : 0.8 + noise(u * 26, v * 20, 3) * 0.2 + noise(Math.floor(u * 3), 2, 8) * 0.12 - 0.06;
    return [value, value, value];
  }, { softWidth: 2 }),
  steel: computed(128, 64, (u, v) => {
    const isBolt = Math.hypot(((u * 8) % 1) - 0.5, (((v * 2) % 1) - 0.5) * 0.8) < 0.13;
    const value = isBolt ? 0.72 : 0.93 + noise(u * 30, v * 30) * 0.05;
    return [value, value, value];
  }, { softWidth: 2 }),
});
export const surfaceOf = (kind) => ({ wood: 0.75, bamboo: 0.45, cable: 0.4, stone: 0.95, steel: 0.33, titanium: 0.16 }[kind] ?? 0.75);

export const tint = (from, to, t) => {
  const [a, b] = [rgb(from), rgb(to)];
  return a.map((part, i) => mix(part, b[i], t));
};
