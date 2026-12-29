import {
  Mesh, Node, capsule, clamp, cone, extrude, merge, mix, noise, rgb, shade, sphere, torus, tube,
} from '../shared/engine3d.js';

/** Animals built from simple solids. Every one faces +z, stands on y = 0 and has a `move(time, speed)`. */

export const blob = (x, y, z, sx, sy, sz, color, columns = 16) => sphere(1, columns, 11).stretch(sx, sy, sz).move(x, y, z).paint(color);
const eye = (x, y, z, size = 0.035, iris = '#1c1a1a') => [
  sphere(size, 10, 8).move(x, y, z).paint(iris),
  sphere(size * 0.36, 8, 6).move(x + Math.sign(x) * size * 0.35, y + size * 0.42, z + size * 0.72).paint('#ffffff'),
];
const eyes = (x, y, z, size, iris) => [eye(x, y, z, size, iris), eye(-x, y, z, size, iris)];
const solid = (geometry, look = {}) => new Mesh(geometry, { rough: 0.72, rim: 0.16, ...look });
const joint = (x, y, z, geometry, look) => {
  const node = new Node({ position: [x, y, z] });
  node.add(solid(geometry, look));
  return node;
};

/** Anything that walks on four legs. */
export function walker({
  body = '#c98d4a', belly = body, leg = body, long = 0.5, tall = 0.3, wide = 0.22, legs = 0.32, legWide = 0.065, head = 0.19, neck = 0.12, neckUp = 0.1,
  snout = 0.12, snoutColor = belly, ears = 'round', earSize = 0.07, tail = 0.3, tailWide = 0.045, tailTip = body, hump = 0, coat = null, nose = '#2a2022',
}) {
  const animal = new Node();
  const paint = (color) => coat ?? color;
  const y = legs + tall * 0.75;
  const trunk = [
    blob(0, y, 0, wide, tall, long, paint(([, py]) => (py < y - tall * 0.45 ? belly : body)), 20),
    blob(0, y + tall * 0.06, long * 0.52, wide * 0.94, tall * 0.92, long * 0.42, paint(body)),
  ];
  if (hump) trunk.push(blob(0, y + tall * 0.95, -long * 0.08, wide * 0.62, hump, long * 0.38, shade(body, 0.94)));
  animal.add(solid(merge(trunk)));

  const skull = new Node({ position: [0, y + tall * 0.3, long * 0.8] });
  const parts = [
    tube([[0, -0.03, -0.1], [0, neckUp * 0.45, neck * 0.5], [0, neckUp, neck]], head * 0.62, 10).paint(paint(body)),
    blob(0, neckUp + head * 0.25, neck + head * 0.3, head * 0.86, head * 0.84, head, paint(body)),
    blob(0, neckUp + head * 0.05, neck + head * 0.98, head * 0.5, head * 0.42, snout + head * 0.18, snoutColor),
    blob(0, neckUp + head * 0.2, neck + head * 1.02 + snout, head * 0.2, head * 0.14, head * 0.14, nose),
    eyes(head * 0.5, neckUp + head * 0.48, neck + head * 0.98, head * 0.16),
  ];
  for (const side of [1, -1]) {
    if (ears === 'round') parts.push(blob(side * head * 0.62, neckUp + head * 0.98, neck + head * 0.12, earSize, earSize, earSize * 0.5, paint(body), 10));
    else {
      parts.push(cone(earSize * 0.62, earSize * 2, 10).stretch(1, 1, 0.45).turn('z', -side * 0.26).move(side * head * 0.54, neckUp + head * 0.92 + earSize * 0.8, neck + head * 0.18).paint(body));
      parts.push(cone(earSize * 0.38, earSize * 1.5, 8).stretch(1, 1, 0.4).turn('z', -side * 0.26).move(side * head * 0.54, neckUp + head * 0.92 + earSize * 0.74, neck + head * 0.18 + earSize * 0.16).paint('#f0b7a4'));
    }
  }
  skull.add(solid(merge(parts)));
  animal.add(skull);

  const feet = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([side, end]) =>
    joint(side * wide * 0.62, legs + tall * 0.25, end * long * 0.62, merge(
      capsule(legWide, legs - legWide * 0.4, 10).move(0, -legs * 0.5 - tall * 0.05, 0).paint(leg),
      blob(0, -legs - tall * 0.25 + legWide * 0.55, legWide * 0.5, legWide * 1.15, legWide * 0.6, legWide * 1.5, shade(leg, 0.9), 10),
    )));
  const brush = joint(0, y + tall * 0.3, -long * 0.92, merge(
    tube([[0, 0, 0], [0, tail * 0.18, -tail * 0.45], [0, tail * 0.42, -tail]], (t) => tailWide * (0.8 + Math.sin(t * 3) * 0.45), 9)
      .paint(([, , z]) => (z < -tail * 0.72 ? tailTip : body)),
    blob(0, tail * 0.42, -tail, tailWide * 0.9, tailWide * 0.9, tailWide * 1.2, tailTip, 10),
  ));
  animal.add(feet, brush);
  animal.move = (time, speed = 1) => {
    feet.forEach((foot, i) => (foot.rotation[0] = Math.sin(time * 7 + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.5 * speed));
    brush.rotation[1] = Math.sin(time * 2.4) * 0.4;
    skull.rotation[0] = Math.sin(time * 1.7) * 0.07;
    skull.rotation[1] = Math.sin(time * 0.6) * 0.3 * (1 - speed);
  };
  return animal;
}

/** Anything with a body like a fish. `paint` colors it by position, from tail (-1) to nose (1). */
export function swimmer({ long = 0.3, tall = 0.16, wide = 0.085, paint = () => '#ff8c2e', fin = '#ff8c2e', back = 0.12, eyeAt = 0.62, eyeSize = 0.028, flat = false, horn = 0 }) {
  const fish = new Node();
  const skin = sphere(1, 26, 16);
  const p = skin.positions;
  for (let i = 0; i < p.length; i += 3) {
    // Narrows towards the tail.
    const slim = mix(0.32, 1, clamp((p[i + 2] + 1) / 1.15)) * (p[i + 2] > 0.5 ? mix(1, 0.8, (p[i + 2] - 0.5) * 2) : 1);
    p[i] *= slim;
    p[i + 1] *= slim;
  }
  const colors = skin.smooth();
  colors.simpler = null;
  const parts = [
    colors.paint((at) => paint(at[2], at[1])).stretch(wide, tall, long),
    eyes(wide * 0.78, tall * 0.2, long * eyeAt, eyeSize),
    extrude([[-0.7, 0], [0.55, 0], [-0.1, 1]], 0.05).turn('y', -Math.PI / 2).stretch(0.6, back, long * 0.6).move(0, tall * 0.8, 0).paint(fin),
  ];
  for (const side of [1, -1]) {
    parts.push(blob(side * wide * 1.35, -tall * 0.3, long * 0.2, wide * 0.75, 0.012, long * 0.24, fin, 10));
  }
  if (horn) parts.push(cone(0.026, horn, 10).turn('x', Math.PI / 2).move(0, tall * 0.12, long + horn * 0.42).paint(([, , z]) => (Math.floor(z * 22) % 2 ? '#f6eedb' : '#ddcda8')));
  fish.add(solid(merge(parts), { rough: 0.38, rim: 0.3 }));
  const fan = extrude([[0, 0.12], [-0.9, 1], [-0.6, 0], [-0.9, -1], [0, -0.12]], 0.07);
  const tail = joint(0, 0, -long * 0.9, (flat ? fan.stretch(long * 0.5, wide * 1.7, 0.35).turn('x', Math.PI / 2) : fan.stretch(long * 0.5, tall * 0.95, 0.35))
    .turn('y', -Math.PI / 2).paint(fin), { doubleSided: true });
  fish.add(tail);
  fish.move = (time, speed = 1) => {
    tail.rotation[flat ? 0 : 1] = Math.sin(time * 8 * speed) * 0.5;
    fish.children[0].rotation[1] = flat ? 0 : Math.sin(time * 8 * speed + 1) * 0.07;
  };
  return fish;
}

export function bird({ body = '#1d1d22', chest = '#fff3da', beak = '#ff9a1f', beakSize = 0.1, wing = body, face = body, iris = '#1c1a1a', size = 1 }) {
  const animal = new Node({ size });
  animal.add(solid(merge(
    blob(0, 0.2, 0, 0.13, 0.17, 0.15, ([, y, z]) => (z > 0.05 && y < 0.27 ? chest : body), 18),
    blob(0, 0.4, 0.06, 0.115, 0.11, 0.115, ([, , z]) => (z > 0.09 ? face : body), 16),
    blob(0, 0.385, 0.16 + beakSize, 0.034, 0.045, beakSize, ([, , z]) => (z > 0.16 + beakSize * 1.5 ? '#2b1a14' : beak), 12),
    eyes(0.068, 0.43, 0.135, 0.028, iris),
    blob(0, 0.13, -0.2, 0.05, 0.022, 0.15, wing, 10),
  )));
  const wings = [1, -1].map((side) => joint(side * 0.1, 0.27, 0, merge(
    blob(side * 0.15, -0.02, -0.02, 0.18, 0.02, 0.1, wing, 12), blob(side * 0.26, -0.03, -0.06, 0.1, 0.014, 0.075, shade(wing, 0.8), 10))));
  animal.add(wings);
  animal.move = (time, speed = 1) => {
    // Flaps in the air, folds its wings on a branch.
    wings.forEach((one, i) => (one.rotation[2] = (i ? -1 : 1) * (speed > 0.5 ? Math.sin(time * 9) * 0.75 : -1.25)));
  };
  return animal;
}

export function frog() {
  const animal = new Node();
  const green = '#4ed13e';
  animal.add(solid(merge(
    blob(0, 0.09, 0, 0.1, 0.075, 0.14, ([, y]) => (y < 0.06 ? '#f6f1d2' : green), 16),
    [1, -1].map((side) => [
      sphere(0.043, 14, 10).move(side * 0.066, 0.165, 0.075).paint('#e02a1c'),
      sphere(0.02, 8, 6).stretch(0.5, 1, 0.8).move(side * 0.094, 0.17, 0.095).paint('#160a08'),
      blob(side * 0.11, 0.05, -0.05, 0.035, 0.045, 0.085, green, 10),
      blob(side * 0.105, 0.075, 0.0, 0.012, 0.045, 0.09, '#2f7de0', 8),
      tube([[side * 0.08, 0.07, 0.09], [side * 0.14, 0.05, 0.12], [side * 0.15, 0.01, 0.16]], 0.016, 7).paint(green),
      [0, 1, 2].map((k) => sphere(0.017, 7, 5).move(side * (0.125 + k * 0.024), 0.012, 0.175 - k * 0.012).paint('#ff8d1f')),
      [0, 1, 2].map((k) => sphere(0.017, 7, 5).move(side * (0.13 + k * 0.022), 0.012, -0.02 - k * 0.02).paint('#ff8d1f')),
    ]),
  ), { rough: 0.25, rim: 0.3 }));
  animal.move = (time) => {
    const beat = (time * 0.45) % 1;
    animal.children[0].position = [0, beat < 0.16 ? Math.sin((beat / 0.16) * Math.PI) * 0.16 : 0, 0];
    animal.children[0].size = [1, 1 + Math.sin(time * 5) * 0.025, 1];
  };
  return animal;
}

export function butterfly(color = '#2f8dff', size = 1) {
  const animal = new Node({ size });
  animal.add(solid(merge(capsule(0.011, 0.1, 8).turn('x', Math.PI / 2).paint('#1c1420'), sphere(0.016, 8, 6).move(0, 0, 0.07).paint('#1c1420'))));
  const shape = [[0, 0.02], [0.13, 0.13], [0.17, 0.05], [0.1, -0.01], [0.12, -0.1], [0.05, -0.12], [0, -0.03]];
  const wings = [1, -1].map((side) => {
    const flat = extrude(side > 0 ? [...shape].reverse() : shape.map(([x, y]) => [-x, y]), 0.004)
      .turn('x', Math.PI / 2).paint(([x, , z]) => (Math.abs(x) > 0.12 || Math.abs(z) > 0.105 ? '#141a30' : color));
    const wing = joint(0, 0, 0, flat, { doubleSided: true, rough: 0.35, emissive: shade(color, 0.22) });
    animal.add(wing);
    return wing;
  });
  animal.move = (time) => wings.forEach((wing, i) => (wing.rotation[2] = (i ? -1 : 1) * (0.25 + Math.sin(time * 13) * 0.85)));
  return animal;
}

export function sloth() {
  const animal = new Node();
  const fur = (at) => shade('#9b8262', 0.82 + noise(at[0] * 22, at[1] * 22, at[2] * 22) * 0.4);
  animal.add(solid(merge(
    blob(0, -0.26, 0, 0.13, 0.12, 0.23, fur, 18),
    blob(0, -0.24, 0.26, 0.1, 0.1, 0.1, fur, 14),
    blob(0, -0.24, 0.325, 0.074, 0.072, 0.05, '#e9d8b5', 14),
    [1, -1].map((side) => [
      blob(side * 0.04, -0.235, 0.366, 0.03, 0.017, 0.014, '#4b3826', 10),
      eye(side * 0.036, -0.232, 0.376, 0.013),
      [0.17, -0.17].map((z) => tube([[side * 0.08, -0.22, z], [side * 0.1, -0.08, z * 1.06], [side * 0.02, 0.05, z]], 0.034, 8).paint(fur)),
    ]),
    blob(0, -0.262, 0.378, 0.02, 0.013, 0.014, '#2a2022', 8),
    torus(0.026, 0.006, 12, 6, 2.6).turn('z', 0.27).turn('x', Math.PI / 2).turn('z', Math.PI).move(0, -0.27, 0.372).paint('#5b4028'),
  )));
  animal.move = (time) => (animal.rotation[2] = Math.sin(time * 0.7) * 0.1);
  return animal;
}

export function turtle() {
  const animal = new Node();
  const skin = '#7fae6a';
  const shell = sphere(1, 26, 16).stretch(0.27, 0.15, 0.33).paint(([x, y, z]) => {
    if (y < -0.02) return '#f0dfa8';
    const cell = Math.abs(Math.sin(x * 17) * Math.cos(z * 14));
    return cell < 0.24 ? '#4e3a1e' : shade('#a8783a', 0.75 + cell * 0.45);
  });
  animal.add(solid(merge(
    shell, blob(0, 0.0, 0.42, 0.075, 0.07, 0.1, skin, 14), blob(0, -0.02, 0.33, 0.05, 0.05, 0.1, skin, 10), eyes(0.052, 0.025, 0.465, 0.02),
    blob(0, -0.02, -0.35, 0.03, 0.02, 0.07, skin, 8),
  ), { rough: 0.4 }));
  const flippers = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([side, end]) => {
    const wide = end > 0 ? 0.27 : 0.13;
    const one = joint(side * 0.2, -0.03, end * 0.2, blob(side * wide * 0.8, 0, -0.05 * end, wide, 0.02, 0.085, ([x, , z]) =>
      (noise(x * 30, z * 30, 2) > 0.52 ? skin : '#4f7d44'), 14));
    animal.add(one);
    return { one, side, end };
  });
  animal.move = (time) => flippers.forEach(({ one, side, end }) => {
    one.rotation[2] = side * Math.sin(time * 2.1 + (end > 0 ? 0 : 1.4)) * (end > 0 ? 0.62 : 0.25);
    one.rotation[1] = side * Math.cos(time * 2.1) * 0.22;
  });
  return animal;
}

export function octopus() {
  const animal = new Node();
  const pink = '#e0578a';
  animal.add(solid(merge(
    blob(0, 0.34, -0.03, 0.17, 0.21, 0.17, (at) => shade(pink, 0.85 + noise(at[0] * 24, at[1] * 24, at[2] * 24) * 0.35), 20),
    blob(0, 0.16, 0, 0.12, 0.1, 0.12, pink, 14),
    [1, -1].map((side) => [blob(side * 0.09, 0.24, 0.11, 0.045, 0.05, 0.045, '#fff2d0', 12), blob(side * 0.095, 0.24, 0.146, 0.03, 0.014, 0.015, '#1b1018', 8)]),
  ), { rough: 0.35, rim: 0.4 }));
  const arms = Array.from({ length: 8 }, (_, i) => {
    const arm = joint(0, 0.13, 0, tube(
      Array.from({ length: 9 }, (__, k) => {
        const t = k / 8;
        return [Math.sin(t * 5 + i) * 0.03, -0.11 * Math.min(1, t * 2.4) + Math.max(0, t - 0.7) * 0.4, 0.06 + t * 0.4];
      }), (t) => 0.044 * (1 - t * 0.78), 8).paint(pink), { rough: 0.35, rim: 0.4 });
    arm.rotation[1] = (i / 8) * Math.PI * 2;
    animal.add(arm);
    return arm;
  });
  animal.move = (time) => arms.forEach((arm, i) => {
    arm.rotation[0] = Math.sin(time * 1.6 + i * 1.7) * 0.1;
    arm.rotation[1] = (i / 8) * Math.PI * 2 + Math.sin(time * 1.1 + i) * 0.13;
  });
  return animal;
}

export function jellyfish() {
  const animal = new Node();
  const bell = sphere(1, 26, 14);
  bell.simpler = null;
  for (let i = 1; i < bell.positions.length; i += 3) if (bell.positions[i] < 0) bell.positions[i] *= 0.16;
  const dome = solid(bell.smooth().stretch(0.2, 0.19, 0.2).paint('#ffb5e6'), { opacity: 0.62, rough: 0.2, rim: 1.1, rimColor: '#ffd9ff', emissive: '#7a2a78' });
  const inside = solid(merge([0, 1, 2, 3].map((i) => blob(Math.cos(i * 1.57) * 0.07, 0.05, Math.sin(i * 1.57) * 0.07, 0.04, 0.02, 0.04, '#ff6fc0', 8))), { emissive: '#8a1f68' });
  animal.add(inside, dome);
  const strands = joint(0, 0, 0, merge(Array.from({ length: 11 }, (_, i) => {
    const a = (i / 11) * Math.PI * 2;
    const r = i % 2 ? 0.14 : 0.07;
    return tube(Array.from({ length: 8 }, (__, k) => [Math.cos(a) * r + Math.sin(k * 0.9 + i) * 0.02, -k * 0.075, Math.sin(a) * r]), 0.008, 5).paint('#ffc4ec');
  })), { emissive: '#7a2a78', opacity: 0.8 });
  animal.add(strands);
  animal.move = (time) => {
    const beat = Math.sin(time * 2.2);
    dome.size = [1 + beat * 0.1, 1 - beat * 0.09, 1 + beat * 0.1];
    strands.size = [1 + beat * 0.12, 1 - beat * 0.06, 1 + beat * 0.12];
  };
  return animal;
}

export function seal() {
  const animal = new Node();
  const gray = (at) => (noise(at[0] * 14, at[1] * 14, at[2] * 14) > 0.62 ? '#6f7c88' : '#a9b6c0');
  animal.add(solid(merge(
    blob(0, 0.15, -0.05, 0.17, 0.15, 0.38, gray, 20), blob(0, 0.23, 0.28, 0.115, 0.12, 0.13, gray, 16),
    blob(0, 0.205, 0.39, 0.06, 0.045, 0.045, '#d5dde2', 12), blob(0, 0.225, 0.43, 0.02, 0.014, 0.014, '#20191b', 8), eyes(0.062, 0.265, 0.372, 0.026),
    [1, -1].map((side) => [blob(side * 0.18, 0.05, 0.12, 0.09, 0.018, 0.06, '#7f8d98', 10), blob(side * 0.06, 0.11, -0.46, 0.05, 0.016, 0.1, '#7f8d98', 10).turn('y', side * 0.1)]),
  ), { rough: 0.32, rim: 0.3 }));
  animal.move = (time) => {
    animal.children[0].rotation[0] = -Math.max(0, Math.sin(time * 0.9)) * 0.12;
    animal.children[0].rotation[2] = Math.sin(time * 0.6) * 0.08;
  };
  return animal;
}

export function snake() {
  const animal = new Node();
  const body = new Mesh(tube([[0, 0, 0], [0, 0, 1]], 0.05), { rough: 0.6, rim: 0.12 });
  const head = solid(merge(
    blob(0, 0.05, 0.05, 0.062, 0.04, 0.085, '#c99a5a', 14), eyes(0.042, 0.078, 0.09, 0.013),
    [1, -1].map((side) => cone(0.011, 0.055, 7).move(side * 0.036, 0.11, 0.07).paint('#8a5f30')),
  ));
  animal.add(body, head);
  animal.move = (time) => {
    const steps = 26;
    const at = (t) => [Math.sin(t * 11 - time * 2.6) * 0.14 * Math.min(1, 0.25 + (1 - t)), 0.045, -t * 1.05];
    const points = Array.from({ length: steps + 1 }, (_, i) => at(i / steps));
    const next = tube(points, (t) => 0.046 * (1 - t ** 3 * 0.85), 8)
      .paint(([, y, z]) => (Math.floor(z * 17) % 3 === 0 && y > 0.05 ? '#8a5f30' : '#d9ac6c'));
    Object.assign(body.geometry, { positions: next.positions, normals: next.normals, uvs: next.uvs, colors: next.colors, indices: next.indices });
    body.geometry.touch();
    head.position = [points[0][0], 0, 0];
  };
  animal.move(0);
  return animal;
}

export function scorpion() {
  const animal = new Node();
  const color = '#b8702c';
  animal.add(solid(merge(
    blob(0, 0.07, 0, 0.08, 0.045, 0.13, color, 14), eyes(0.02, 0.112, 0.08, 0.009),
    [1, -1].map((side) => [
      tube([[side * 0.05, 0.06, 0.1], [side * 0.15, 0.06, 0.17], [side * 0.12, 0.06, 0.26]], 0.016, 7).paint(color),
      blob(side * 0.11, 0.06, 0.3, 0.032, 0.025, 0.055, shade(color, 1.15), 10),
      [0, 1, 2, 3].map((k) => tube([[side * 0.05, 0.06, 0.06 - k * 0.045], [side * 0.14, 0.1, 0.07 - k * 0.06], [side * 0.2, 0.0, 0.08 - k * 0.075]], 0.009, 6).paint(shade(color, 0.85))),
    ]),
  )));
  const tail = joint(0, 0.08, -0.11, merge(
    tube([[0, 0, 0], [0, 0.03, -0.12], [0, 0.14, -0.19], [0, 0.26, -0.15], [0, 0.31, -0.05]], (t) => 0.028 - t * 0.008, 8).paint(color),
    cone(0.018, 0.07, 8).turn('x', 1.9).move(0, 0.3, 0.0).paint('#5b2c10')));
  animal.add(tail);
  animal.move = (time) => (tail.rotation[0] = Math.sin(time * 1.4) * 0.14);
  return animal;
}

/** A dung beetle and the ball it is pushing. */
export function beetle() {
  const animal = new Node();
  const shell = '#26324d';
  animal.add(solid(merge(
    blob(0, 0.07, -0.02, 0.07, 0.06, 0.095, shell, 14), blob(0, 0.065, 0.085, 0.05, 0.042, 0.04, '#1a2238', 10), blob(0, 0.125, -0.03, 0.004, 0.012, 0.08, '#10172a', 6),
    [1, -1].map((side) => [0, 1, 2].map((k) => tube([[side * 0.05, 0.05, 0.05 - k * 0.055], [side * 0.11, 0.07, 0.06 - k * 0.07], [side * 0.13, 0.0, 0.07 - k * 0.08]], 0.008, 5).paint('#10172a'))),
  ), { rough: 0.2, rim: 0.5, rimColor: '#8fb4ff' }));
  const ball = joint(0, 0.13, 0.25, sphere(0.13, 18, 12).bump((at) => (noise(at[0] * 26, at[1] * 26, at[2] * 26) - 0.5) * 0.03).paint((at) => shade('#6b4a2a', 0.8 + noise(at[0] * 30, at[1] * 30, at[2] * 30) * 0.5)));
  animal.add(ball);
  animal.move = (time) => (ball.rotation[0] = time * 1.9);
  return animal;
}

export const spots = (base, mark) => {
  const [light, dark] = [rgb(base), rgb(mark)];
  return (at) => {
    if (at[1] < 0.34) return at[1] < 0.3 ? shade(base, 1.18) : light;
    const value = noise(at[0] * 15 + 3, at[1] * 15, at[2] * 13);
    return value > 0.42 && value < 0.55 ? light : value > 0.55 ? dark : light;
  };
};
