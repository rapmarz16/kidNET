import {
  Mesh, Node, Points, TAU, box, cone, cylinder, fbm, glowTexture, merge, mix, noise, randomFrom, shade, sheet, sphere, tube,
} from '../shared/engine3d.js';

/** A quiet camp in the hills, far from any street lamp. North is towards −z. */
export function camp() {
  const root = new Node();
  const height = (x, z) => {
    const away = Math.hypot(x, z);
    return Math.max(0, away - 7) * 0.045 * fbm(x * 0.08 + 3, z * 0.08, 1, 3) * 2 - 0.02 + (noise(x * 0.5, z * 0.5) - 0.5) * 0.16;
  };
  const ground = sheet(130, 130, 54, 54, height).paint(([x, , z]) => shade('#3a5346', 0.7 + fbm(x * 0.3, z * 0.3, 2, 3) * 0.6));
  ground.simpler = () => sheet(130, 130, 14, 14, height).paint('#33493f');
  root.add(new Mesh(ground, { rough: 1, shine: 0, rim: 0 }, { order: -2 }));

  // Two rows of hills all the way round hide the stars that are below the horizon.
  const hills = (radius, low, high, color, seed) => {
    const steps = 150;
    const mesh = sheet(1, 1, steps, 1);
    const p = mesh.positions;
    for (let i = 0; i < p.length / 3; i++) {
      const a = ((i % (steps + 1)) / steps) * TAU;
      const rise = low + high * fbm(Math.sin(a) * 2.6 + seed, Math.cos(a) * 2.6, seed, 5);
      [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]] = [Math.sin(a) * radius, i > steps ? -5 : rise, Math.cos(a) * radius];
    }
    return new Mesh(mesh.paint(([, y]) => shade(color, y < 0 ? 0.75 : 1.1)), { unlit: true, doubleSided: true, fog: false });
  };
  const far = hills(56, 0.4, 5.4, '#1d2c4d', 4);
  const near = hills(46, -0.6, 5.2, '#14213a', 11);
  [far.order, near.order] = [-4, -3];
  root.add(far, near);

  const random = randomFrom(8);
  const trees = [];
  for (let i = 0; i < 62; i++) {
    const a = random() * TAU;
    const r = 15 + random() * 26;
    const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
    const size = 1.8 + random() * 2.4;
    const y = height(x, z) - 0.1;
    trees.push([0, 1, 2].map((k) => cone(size * (0.3 - k * 0.065), size * 0.46, 8).move(x, y + size * (0.34 + k * 0.24), z).paint(shade('#1f4038', 0.7 + random() * 0.5))));
  }
  root.add(new Mesh(merge(trees), { rough: 1, shine: 0, rim: 0.03 }));

  // The tent with a lamp inside, a camp fire and a telescope.
  const tent = new Node({ position: [-4.6, 0, -5.4], rotation: [0, 0.7, 0] });
  const wall = (side) => sheet(2.7, 1.95, 6, 4).turn('x', side * 0.94).move(0, 0.79, side * 0.58);
  tent.add(new Mesh(merge(wall(1), wall(-1)).paint(([, y]) => shade('#ff9d3c', 0.75 + y * 0.35)), { emissive: '#d9661a', glow: 0.85, doubleSided: true, rough: 0.9 }));
  const fire = new Node({ position: [3.4, 0, -6.2] });
  fire.add(new Mesh(merge(Array.from({ length: 9 }, (_, i) => sphere(0.14, 9, 7).stretch(1, 0.7, 1).move(Math.sin((i / 9) * TAU) * 0.55, 0.06, Math.cos((i / 9) * TAU) * 0.55).paint('#5a6070')),
    [0, 1, 2].map((i) => cylinder(0.07, 0.08, 0.85, 8).turn('z', 1.15).turn('y', i * 2.1).move(0, 0.2, 0).paint('#6b4128')))));
  const flames = [0, 1, 2].map((i) => {
    const flame = new Mesh(cone(0.24 - i * 0.06, 0.85 - i * 0.2, 9).move(0, 0.42 - i * 0.1, 0), { unlit: true, color: ['#ff6a1f', '#ffac2e', '#fff0a8'][i], opacity: 0.86, casts: false, fog: false }, { order: 2 + i });
    fire.add(flame);
    return flame;
  });
  const glow = new Mesh(sheet(5, 5).turn('x', Math.PI / 2), { map: glowTexture('#ff9a3a', 1), unlit: true, additive: true, opacity: 0.5, casts: false, fog: false }, { position: [0, 0.5, 0], order: 6 });
  glow.facesCamera = true;
  fire.add(glow);
  const sparks = new Points(Array.from({ length: 14 }, (_, i) => ({ at: [0, i * 0.2, 0], size: 0.07, color: '#ffb35a' })), { order: 7 });
  fire.add(sparks);
  const scope = new Node({ position: [5.4, 0, 3.6], rotation: [0, -2.4, 0] });
  scope.add(new Mesh(merge(
    [0, 1, 2].map((i) => tube([[0, 1.2, 0], [Math.sin((i / 3) * TAU) * 0.55, 0, Math.cos((i / 3) * TAU) * 0.55]], 0.035, 7).paint('#8a93a8')),
    cylinder(0.16, 0.14, 1.5, 18).turn('x', 1.0).move(0, 1.45, 0.05).paint('#dfe6f5'), cylinder(0.18, 0.18, 0.12, 18).turn('x', 1.0).move(0, 1.86, 0.68).paint('#39445e'),
  ), { rough: 0.4 }));
  const log = new Mesh(cylinder(0.24, 0.24, 1.9, 12).turn('z', Math.PI / 2).turn('y', 0.5).move(2.0, 0.2, -4.9).paint('#5c4030'), { rough: 1 });
  root.add(tent, fire, scope, log, new Mesh(box(0.5, 0.42, 0.4, 0.06).move(-2.9, 0.2, -4.5).paint('#5f7fa8')));
  root.isPickable = false;
  return {
    root,
    move(time) {
      flames.forEach((flame, i) => (flame.size = [1 + Math.sin(time * 9 + i) * 0.12, 1 + Math.sin(time * 11 + i * 2) * 0.17, 1 + Math.cos(time * 8 + i) * 0.12]));
      glow.material.opacity = 0.46 + noise(time * 4, 1) * 0.2;
      for (let i = 0; i < sparks.count; i++) {
        const t = (time * 0.35 + noise(i * 3, 2) * 5) % 1;
        sparks.positions.set([Math.sin(i * 5 + time) * 0.22 * t, mix(0.5, 2.8, t), Math.cos(i * 3 + time * 0.8) * 0.22 * t], i * 3);
        sparks.details[i * 3 + 2] = 1 - t;
      }
      sparks.touch();
    },
  };
}
