import { Mesh, Node, box, cylinder, merge, noise, shade, sphere } from '../shared/engine3d.js';

/** Everything that rolls over the bridges. */

const wheel = (radius) => merge(
  cylinder(radius, radius, 0.13, 20).turn('x', Math.PI / 2).paint('#2b2f38'), cylinder(radius * 0.74, radius * 0.74, 0.15, 16).turn('x', Math.PI / 2).paint('#c9423a'),
  [0, 1, 2].map((i) => box(radius * 1.5, 0.08, 0.17).turn('z', (i / 3) * Math.PI).paint('#f1d9a0')), cylinder(0.08, 0.08, 0.22, 10).turn('x', Math.PI / 2).paint('#f1d9a0'),
);
const CARGO = ['#f2b632', '#3f9d6b', '#4d7fd0'];

const windows = (from, to, step, y, z, size = [0.42, 0.4]) => {
  const list = [];
  for (let x = from; x <= to + 0.01; x += step) for (const side of [z, -z]) list.push(box(size[0], size[1], 0.02).move(x, y, side).paint('#c9ecfa'));
  return list;
};
const lamp = (x, y, z = 0) => sphere(0.12, 12, 8).move(x, y, z).paint('#fff3c4');

/** Everything on rails apart from the steam engine and the open wagon. */
const BODIES = {
  handcar: () => ({
    radius: 0.3, wheels: [-0.7, 0.7],
    parts: [
      box(2.2, 0.16, 1.4, 0.04).move(0, 0.92, 0).paint('#b9814b'), box(2.3, 0.1, 0.12).move(0, 0.82, 0.6).paint('#5a4030'), box(2.3, 0.1, 0.12).move(0, 0.82, -0.6).paint('#5a4030'),
      cylinder(0.05, 0.09, 0.95, 8).move(0, 1.4, 0).paint('#4b5563'), box(1.6, 0.09, 0.09).turn('z', 0.22).move(0, 1.86, 0).paint('#e0483c'),
      // Bix the beaver, with a yellow hard hat.
      sphere(1, 16, 12).stretch(0.3, 0.42, 0.3).move(-0.72, 1.4, 0).paint('#8a5a34'), sphere(0.27, 16, 12).move(-0.7, 1.95, 0).paint('#9a683d'),
      sphere(1, 12, 8).stretch(0.13, 0.1, 0.15).move(-0.46, 1.88, 0).paint('#d9b083'), box(0.04, 0.09, 0.1).move(-0.37, 1.8, 0).paint('#ffffff'),
      [0.12, -0.12].map((z) => sphere(0.045, 8, 6).move(-0.47, 2.03, z).paint('#20160f')),
      sphere(1, 16, 10).stretch(0.3, 0.2, 0.3).move(-0.72, 2.12, 0).paint('#ffc928'), cylinder(0.36, 0.36, 0.05, 18).move(-0.68, 2.1, 0).paint('#ffb400'),
      sphere(1, 12, 8).stretch(0.42, 0.06, 0.2).turn('z', -0.35).move(-1.15, 1.18, 0).paint('#5d3b22'),
    ],
  }),
  tram: () => ({
    radius: 0.32, wheels: [-1.2, 1.2],
    parts: [
      box(3.8, 0.2, 1.5, 0.05).move(0, 0.92, 0).paint('#30415a'), box(3.7, 0.7, 1.6, 0.1).move(0, 1.32, 0).paint('#f2b632'), box(3.6, 0.75, 1.5, 0.05).move(0, 1.98, 0).paint('#fff4dc'),
      windows(-1.35, 1.35, 0.54, 1.98, 0.76), box(0.02, 0.5, 1.1).move(1.81, 1.98, 0).paint('#c9ecfa'),
      box(3.9, 0.14, 1.65, 0.06).move(0, 2.42, 0).paint('#d8433b'), box(1.2, 0.12, 0.8, 0.04).move(0, 2.54, 0).paint('#8b95a1'), lamp(1.88, 1.3), box(3.72, 0.07, 1.63).move(0, 1.62, 0).paint('#d8433b'),
    ],
  }),
  diesel: (index) => {
    const paint = index % 2 ? '#2f7d5b' : '#e0662c';
    return {
      radius: 0.36, wheels: [-1.45, -0.7, 0.7, 1.45],
      parts: [
        box(4, 0.26, 1.5, 0.05).move(0, 0.94, 0).paint('#262b36'), box(2.5, 1.05, 1.25, 0.08).move(-0.6, 1.62, 0).paint(paint), box(1.05, 1.6, 1.55, 0.08).move(1.15, 1.86, 0).paint(paint),
        box(0.75, 0.75, 1.3, 0.12).move(1.72, 1.42, 0).paint('#f7f2e4'), box(0.03, 0.5, 1.2).move(1.68, 2.32, 0).paint('#c9ecfa'), windows(1.15, 1.15, 1, 2.25, 0.785, [0.6, 0.46]),
        box(1.2, 0.12, 1.7, 0.05).move(1.15, 2.7, 0).paint('#262b36'), [0, 1, 2, 3, 4].map((i) => box(0.24, 0.55, 1.28).move(-1.6 + i * 0.42, 1.7, 0).paint('#3a3f4b')),
        cylinder(0.14, 0.14, 0.3, 12).move(-0.4, 2.26, 0).paint('#262b36'), box(3.95, 0.12, 1.53).move(0, 1.13, 0).paint('#ffd23e'), lamp(2.1, 1.62, 0.36), lamp(2.1, 1.62, -0.36),
      ],
    };
  },
  express: () => ({
    radius: 0.32, wheels: [-1.5, -0.8, 0.8, 1.5],
    parts: [
      box(3.4, 1.55, 1.55, 0.2).move(-0.45, 1.68, 0).paint(([, y]) => (y < 1.3 ? '#1f56b3' : '#f4f8fc')),
      sphere(1, 22, 14).stretch(1.15, 0.78, 0.78).move(1.18, 1.62, 0).paint(([x, y]) => (y < 1.3 ? '#1f56b3' : x > 1.45 && y > 1.72 ? '#20344e' : '#f4f8fc')),
      box(3.3, 0.36, 1.58).move(-0.5, 1.98, 0).paint('#20344e'), box(3.9, 0.1, 1.6).move(-0.2, 1.4, 0).paint('#ff5b3a'), box(4, 0.2, 1.4, 0.05).move(-0.05, 0.92, 0).paint('#262b36'), lamp(2.18, 1.38, 0.3), lamp(2.18, 1.38, -0.3),
    ],
  }),
  coach: (index) => {
    const paint = ['#1f56b3', '#a3363c', '#2f7d5b'][index % 3];
    return {
      radius: 0.32, wheels: [-1.15, 1.15],
      parts: [
        box(3.6, 0.2, 1.45, 0.05).move(0, 0.92, 0).paint('#262b36'), box(3.6, 1.5, 1.55, 0.12).move(0, 1.72, 0).paint(([, y]) => (y < 1.55 ? paint : '#f7f2e4')),
        windows(-1.3, 1.3, 0.52, 1.95, 0.785, [0.36, 0.42]), box(3.7, 0.14, 1.62, 0.06).move(0, 2.52, 0).paint('#5b6672'),
      ],
    };
  },
  tanker: () => ({
    radius: 0.33, wheels: [-1.05, 1.05],
    parts: [
      box(3.4, 0.2, 1.4, 0.05).move(0, 0.92, 0).paint('#262b36'), cylinder(0.72, 0.72, 2.7, 26).turn('z', Math.PI / 2).move(0, 1.72, 0).paint('#dfe6ec'),
      [1, -1].map((side) => sphere(1, 20, 12).stretch(0.32, 0.72, 0.72).move(side * 1.35, 1.72, 0).paint('#dfe6ec')), [-0.8, 0.8].map((x) => cylinder(0.75, 0.75, 0.12, 26).turn('z', Math.PI / 2).move(x, 1.72, 0).paint('#f08a24')),
      cylinder(0.24, 0.24, 0.26, 14).move(0, 2.5, 0).paint('#5b6672'), box(1.1, 0.04, 0.3).move(0, 2.43, 0).paint('#5b6672'),
    ],
  }),
};

/** One car, its middle at x = 0, wheels standing on y = 0.35 above the road and facing +x. */
export function makeCar(kind, index) {
  const car = new Node();
  const wheels = [];
  const addWheel = (x, radius) => {
    for (const z of [0.66, -0.66]) {
      const one = new Mesh(wheel(radius), { rough: 0.4 }, { position: [x, 0.35 + radius, z] });
      wheels.push({ one, radius });
      car.add(one);
    }
  };
  if (BODIES[kind]) {
    const { parts, wheels: places, radius } = BODIES[kind](index);
    car.add(new Mesh(merge(parts), { rough: 0.3, rim: 0.25 }));
    for (const x of places) addWheel(x, radius);
  } else if (kind === 'engine') {
    const [red, dark, gold] = [index % 2 ? '#2d6fb8' : '#d6362f', '#262b36', '#f0c04a'];
    car.add(new Mesh(merge(
      box(3.5, 0.22, 1.5, 0.05).move(0, 0.92, 0).paint(dark),
      cylinder(0.56, 0.56, 2.05, 24).turn('z', Math.PI / 2).move(0.55, 1.58, 0).paint(red),
      cylinder(0.6, 0.6, 0.14, 24).turn('z', Math.PI / 2).move(1.58, 1.58, 0).paint(dark), cylinder(0.3, 0.3, 0.16, 18).turn('z', Math.PI / 2).move(1.62, 1.58, 0).paint(gold),
      [-0.1, 0.6, 1.25].map((x) => cylinder(0.575, 0.575, 0.07, 24).turn('z', Math.PI / 2).move(x, 1.58, 0).paint(gold)),
      box(1.15, 1.45, 1.6, 0.06).move(-1.05, 1.72, 0).paint(red), box(1.4, 0.13, 1.85, 0.05).move(-1.05, 2.5, 0).paint(dark),
      [0.81, -0.81].map((z) => box(0.6, 0.55, 0.02).move(-1.05, 1.98, z).paint('#bfe6f5')),
      cylinder(0.21, 0.15, 0.62, 16).move(1.15, 2.35, 0).paint(dark), cylinder(0.25, 0.25, 0.1, 16).move(1.15, 2.66, 0).paint(gold),
      sphere(0.23, 14, 10).move(0.3, 2.14, 0).paint(gold), sphere(0.13, 12, 8).move(1.72, 2.12, 0).paint('#fff3c4'),
      box(0.42, 0.5, 1.45, 0.05).turn('z', 0.5).move(1.86, 0.72, 0).paint(gold),
    ), { rough: 0.32, rim: 0.25 }));
    for (const x of [-1.15, -0.1, 0.95]) addWheel(x, 0.38);
  } else {
    const paint = CARGO[index % 3];
    car.add(new Mesh(merge(
      box(3.1, 0.2, 1.5, 0.05).move(0, 0.92, 0).paint('#3a3f4b'), box(3, 0.85, 1.55, 0.06).move(0, 1.42, 0).paint(([x]) => (Math.abs(((x + 1.5) * 2) % 1) < 0.12 ? shade(paint, 0.7) : paint)),
      Array.from({ length: 11 }, (_, i) => sphere(0.27, 9, 7).move(-1.15 + (i % 6) * 0.46, 1.86 + noise(i, 2) * 0.14, i < 6 ? 0.36 : -0.34).paint(shade(['#6d4b33', '#e5803b', '#8fb84c'][index % 3], 0.8 + noise(i * 3, 4) * 0.4))),
    ), { rough: 0.45, rim: 0.2 }));
    for (const x of [-0.95, 0.95]) addWheel(x, 0.33);
  }
  car.roll = (by) => wheels.forEach(({ one, radius }) => (one.rotation[2] -= by / radius));
  return car;
}
