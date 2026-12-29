import {
  Mesh, Node, box, clamp, computed, cone, cylinder, fbm, lathe, merge, mix, noise, randomFrom, rgb, shade, sheet, smooth, sphere, tube,
} from '../shared/engine3d.js';
import { cellOf, widthOf } from './truss.js';

/** The land round a bridge. The left bank ends at x = 0 and the right one starts at the bridge's width. */

export const TRACK_WIDTH = 1.5;
const LOOKS = {
  meadow: { ground: ['#79b852', '#5d9a45'], rock: ['#a58d6c', '#8b7356', '#c0a67d'], water: '#3f9fc4', sky: ['#69b9ea', '#c5e9f3', '#eef2d9'], hill: 2.2, trees: 'round', count: 26 },
  forest: { ground: ['#4d8c4b', '#38733f'], rock: ['#7e7d78', '#696a68', '#93918a'], water: '#3b8fa3', sky: ['#7bb7cf', '#cfe6df', '#e8edd4'], hill: 3.6, trees: 'pine', count: 54 },
  coast: { ground: ['#a9bf62', '#86a552'], rock: ['#d9c39a', '#c7ab7b', '#ead9b4'], water: '#2a93c9', sky: ['#5cb4ee', '#bfe8f7', '#fdf0d4'], hill: 1.6, trees: 'round', count: 16, hasBoats: true },
  desert: { ground: ['#e0aa6b', '#cd8f53'], rock: ['#c8703f', '#a9552f', '#e09a62', '#d98350'], water: '#3d9aa0', sky: ['#5aa9df', '#f2d9ae', '#f7c48a'], hill: 3.2, trees: 'cactus', count: 14 },
  snow: { ground: ['#f3f8fc', '#dce9f2'], rock: ['#7f8b9a', '#6b7787', '#9aa6b3'], water: '#5aa3c4', sky: ['#7faedb', '#d9e8f4', '#f5eae6'], hill: 7, trees: 'snowpine', count: 34 },
  canyon: { ground: ['#d99a5e', '#b9743f'], rock: ['#b5502f', '#d97c4a', '#8f3d27', '#e8a66c', '#c4623a'], water: '#3c8f8c', sky: ['#4d86c9', '#f3b98d', '#f8d49a'], hill: 4.5, trees: 'cactus', count: 18 },
};
export const lookOf = (level) => LOOKS[level.look];

function pine(x, y, z, size, isSnowy) {
  const green = shade(isSnowy ? '#3f6e62' : '#2f6e46', 0.85 + noise(x, z) * 0.35);
  return [
    cylinder(size * 0.05, size * 0.08, size * 0.4, 7).move(x, y + size * 0.15, z).paint('#6b4a30'),
    [0, 1, 2].map((k) => cone(size * (0.34 - k * 0.075), size * 0.46, 10).move(x, y + size * (0.45 + k * 0.25), z)
      .paint(([, py], n) => (isSnowy && n[1] > 0.3 && py > y + size * (0.33 + k * 0.25) ? '#f7fbff' : green))),
  ];
}
function roundTree(x, y, z, size) {
  const green = shade('#5fa544', 0.8 + noise(x * 2, z * 2) * 0.45);
  return [
    cylinder(size * 0.06, size * 0.09, size * 0.5, 7).move(x, y + size * 0.22, z).paint('#7a5637'),
    sphere(1, 12, 9).stretch(size * 0.36, size * 0.33, size * 0.36).bump((at) => (fbm(at[0] * 2, at[1] * 2, at[2] * 2, 2) - 0.5) * size * 0.25).move(x, y + size * 0.68, z).paint((at, n) => shade(green, 0.72 + (n[1] + 1) * 0.2)),
  ];
}
function cactus(x, y, z, size) {
  const green = shade('#5c8f4c', 0.85 + noise(x * 3, z) * 0.3);
  const arm = (side, h) => tube([[x, y + size * h, z], [x + side * size * 0.2, y + size * h, z], [x + side * size * 0.22, y + size * (h + 0.1), z], [x + side * size * 0.22, y + size * (h + 0.32), z]], size * 0.06, 8).paint(green);
  return [tube([[x, y, z], [x, y + size * 0.5, z], [x, y + size * 0.96, z], [x, y + size, z]], (t) => size * (t > 0.9 ? 0.045 : 0.085), 9).paint(green), arm(1, 0.35), size > 1.6 && arm(-1, 0.5)];
}

/** The whole landscape for one level, cut open at the front like a slice of cake. */
export function canyon(level) {
  const look = lookOf(level);
  const width = widthOf(level);
  const { depth } = level;
  const root = new Node();
  const reach = width * 0.62 + 5;
  const [back, front] = [-width * 0.75 - 4, width * 0.2 + 3.2];
  const bottom = -depth - 1.6;
  const steps = { plateau: 16, cliff: 14, bed: 10, deep: 34 };
  const columns = steps.plateau * 2 + steps.cliff * 2 + steps.bed;

  const plateau = (x, z) => {
    const away = smooth(2.2, 6, Math.abs(z + 0.4));
    const hill = z < 0 ? smooth(-3, back, z) * look.hill * (0.55 + fbm(x * 0.13, z * 0.13, 5, 3) * 1.1) : -smooth(2.4, front, z) * 0.7;
    return -0.24 + away * (hill + (fbm(x * 0.32, z * 0.32, 1, 3) - 0.5) * 0.9);
  };
  const edge = (y, z, side) => {
    const t = clamp(-y / depth);
    const jag = (fbm(z * 0.32, y * 0.4, side * 9, 4) - 0.25) * (1.1 + width * 0.05);
    const ledge = Math.abs(((y / depth) * 5) % 1) * 0.32;
    return -0.5 - Math.max(0, jag) * smooth(0.6, 3.4, Math.abs(z)) - Math.max(0, jag) * 0.35 + t ** 2 * width * 0.09 + ledge * t;
  };
  const bed = (x, z) => -depth + 0.9 * ((x / width) * 2 - 1) ** 6 - 0.5 + (noise(x * 0.8, z * 0.8) - 0.5) * 0.35;
  const at = (u, z) => {
    const i = u * columns;
    if (i <= steps.plateau) {
      const x = mix(-reach, edge(0, z, 1), i / steps.plateau);
      return [x, plateau(x, z)];
    }
    if (i <= steps.plateau + steps.cliff) {
      const top = plateau(edge(0, z, 1), z);
      const y = mix(top, -depth - 0.2, (i - steps.plateau) / steps.cliff);
      return [edge(Math.min(0, y), z, 1), y];
    }
    if (i < steps.plateau + steps.cliff + steps.bed) {
      const x = mix(edge(-depth, z, 1), width - edge(-depth, z, 2), (i - steps.plateau - steps.cliff) / steps.bed);
      return [x, bed(x, z)];
    }
    const j = columns - i;
    if (j >= steps.plateau) {
      const top = plateau(width - edge(0, z, 2), z);
      const y = mix(top, -depth - 0.2, (j - steps.plateau) / steps.cliff);
      return [width - edge(Math.min(0, y), z, 2), y];
    }
    const x = mix(width + reach, width - edge(0, z, 2), j / steps.plateau);
    return [x, plateau(x, z)];
  };

  const rockAt = (x, y, z) => {
    const band = Math.floor((y + (noise(x * 0.3, z * 0.3) - 0.5) * 0.7) * (look.rock.length > 3 ? 1.1 : 0.7) + 60);
    return shade(look.rock[band % look.rock.length], 0.8 + fbm(x * 0.9, y * 2.2, z * 0.9, 3) * 0.42);
  };
  const surface = (columnCount, rowCount) => {
    const mesh = sheet(1, 1, columnCount, rowCount);
    const p = mesh.positions;
    for (let i = 0; i < p.length; i += 3) {
      const z = mix(back, front, p[i + 2] + 0.5);
      const [x, y] = at(p[i] + 0.5, z);
      [p[i], p[i + 1], p[i + 2]] = [x, y, z];
    }
    mesh.smooth().paint(([x, y, z], n) => {
      if (n[1] < 0.72 || y < -depth + 0.4) return y < -depth + 0.2 ? shade(look.rock[0], 0.62) : rockAt(x, y, z);
      return shade(look.ground[noise(x * 0.9, z * 0.9) > 0.5 ? 0 : 1], 0.88 + fbm(x * 1.4, z * 1.4, 3, 3) * 0.26);
    });
    // The cut faces at the front, the back and both ends.
    const walls = [];
    const wall = (list, normal) => {
      const strip = sheet(1, 1, list.length - 1, 9);
      const q = strip.positions;
      for (let i = 0; i < q.length / 3; i++) {
        const [x, y, z] = list[i % list.length];
        const row = Math.floor(i / list.length) / 9;
        [q[i * 3], q[i * 3 + 1], q[i * 3 + 2]] = [x, mix(y, bottom, row), z];
        strip.normals.splice(i * 3, 3, ...normal);
      }
      walls.push(strip.flipIfInside().paint(([x, y, z]) => rockAt(x, y, z)));
    };
    const line = Array.from({ length: columnCount + 1 }, (_, i) => i / columnCount);
    wall(line.map((u) => [at(u, front)[0], at(u, front)[1], front]), [0, 0, 1]);
    wall(line.map((u) => [at(u, back)[0], at(u, back)[1], back]), [0, 0, -1]);
    for (const u of [0, 1]) {
      wall(Array.from({ length: 21 }, (_, i) => {
        const z = mix(back, front, i / 20);
        return [at(u, z)[0], at(u, z)[1], z];
      }), [u ? 1 : -1, 0, 0]);
    }
    return merge(mesh, walls);
  };
  const ground = surface(columns, steps.deep);
  ground.simpler = () => surface(37, 14);
  const land = new Mesh(ground, { rough: 0.95, shine: 0.3, rim: 0.04 }, { order: -2 });

  const waterTop = -depth + 0.35;
  const water = new Mesh(sheet(width * 1.02, front - back, 16, 16).move(width / 2, waterTop, (front + back) / 2), { color: look.water, opacity: 0.86, effect: 'water', rough: 0.1, casts: false }, { order: -1 });
  const cut = new Mesh(sheet(width * 0.9, waterTop - bed(width / 2, front), 1, 1).turn('x', Math.PI / 2).move(width / 2, (waterTop + bed(width / 2, front)) / 2, front + 0.01), { color: look.water, opacity: 0.55, casts: false }, { order: -1 });

  // Stone blocks where the bridge rests, on both banks and wherever the rock helps.
  const stone = (at3) => shade('#b9b2a6', 0.82 + noise(at3[0] * 3, at3[1] * 3, at3[2] * 3) * 0.32);
  const blocks = [];
  for (const [x, side] of [[0, -1], [width, 1]]) blocks.push(box(1.5, 1.5, 4.1, 0.1).move(x + side * 0.72, -0.98, 0), box(1.1, 0.5, 4.4, 0.08).move(x + side * 0.62, -0.38, 0));
  for (const key of Object.keys(level.supports)) {
    const [column, row] = cellOf(key);
    if (row === 0) continue;
    const [x, y] = [column * level.step, row * level.step];
    if (column === 0 || column === level.panels) {
      const side = column === 0 ? -1 : 1;
      blocks.push(box(1.7, 0.6, 4.2, 0.1).move(x + side * 0.65, y - 0.42, 0), box(1.3, 1.1, 3.6, 0.1).move(x + side * 0.75, y - 1.15, 0));
    } else {
      const tall = depth + y;
      const pillar = lathe([[2.5, -tall - 0.8], [2.1, -tall * 0.7], [1.75, -tall * 0.4], [1.9, -tall * 0.2], [1.7, -0.6], [1.9, -0.55]], 26).bump(([a, b, c]) => (fbm(a * 0.7, b * 0.6, c * 0.7, 3) - 0.5) * 0.9)
        .move(x, y, 0).paint((p) => rockAt(...p));
      root.add(new Mesh(pillar, { rough: 0.95, shine: 0.3 }));
      blocks.push(box(2.8, 0.42, 4.2, 0.1).move(x, y - 0.42, 0));
    }
  }
  root.add(land, water, cut, new Mesh(merge(blocks).paint(stone), { rough: 0.9 }));

  // Track on both banks.
  const track = [];
  for (const [from, to] of [[-reach, -0.05], [width + 0.05, width + reach]]) {
    const [middle, length] = [(from + to) / 2, to - from];
    track.push(box(length, 0.26, 2.7, 0.06).move(middle, -0.07, 0).paint((p) => shade('#9b9189', 0.75 + noise(p[0] * 9, p[1] * 9, p[2] * 9) * 0.5)));
    for (const z of [-0.62, 0.62]) track.push(box(length, 0.11, 0.1).move(middle, 0.29, z).paint('#8b95a1'));
    for (let x = from + 0.3; x < to; x += 0.62) track.push(box(0.24, 0.1, 1.9).move(x, 0.13, 0).paint(shade('#6e4e34', 0.85 + noise(x * 5, 1) * 0.4)));
  }
  root.add(new Mesh(merge(track), { rough: 0.75 }));

  const random = randomFrom(level.panels * 31 + depth);
  const plants = [];
  for (let i = 0; i < look.count * 6 && plants.length < look.count; i++) {
    const isLeft = random() < 0.5;
    const x = isLeft ? -0.9 - random() * (reach - 1.6) : width + 0.9 + random() * (reach - 1.6);
    const z = random() < 0.24 ? 2.6 + random() * (front - 3.2) : -2.8 + random() * (back + 3.6);
    const u = isLeft ? edge(0, z, 1) - 0.7 : width - edge(0, z, 2) + 0.7;
    if (isLeft ? x > u : x < u) continue;
    const size = 1.5 + random() * 1.6;
    const y = plateau(x, z) - 0.05;
    plants.push(look.trees === 'pine' || look.trees === 'snowpine' ? pine(x, y, z, size * 1.15, look.trees === 'snowpine') : look.trees === 'cactus' ? cactus(x, y, z, size * 0.8) : roundTree(x, y, z, size));
  }
  root.add(new Mesh(merge(plants), { rough: 0.9, shine: 0.3 }));
  const boats = look.hasBoats ? [0, 1].map((i) => {
    const boat = new Node();
    boat.add(new Mesh(merge(
      sphere(1, 18, 10).stretch(0.62, 0.34, 1.5).paint(([, y]) => (y > 0.02 ? '#f3e8d2' : i ? '#d8433b' : '#2f6fb5')),
      cylinder(0.045, 0.045, 2.7, 8).move(0, 1.45, 0.1).paint('#8a6340'),
      sheet(1, 1).turn('x', Math.PI / 2).turn('y', Math.PI / 2).stretch(1, 2, 1.4).move(0, 1.7, -0.65).paint('#ffffff'),
      sheet(1, 1).turn('x', Math.PI / 2).turn('y', Math.PI / 2).stretch(1, 1.5, 0.7).move(0, 1.4, 0.55).paint(i ? '#ffd58a' : '#bfe0ff'),
    ), { doubleSided: true, rough: 0.6 }));
    root.add(boat);
    return boat;
  }) : [];
  return {
    root, look, waterTop,
    move(time) {
      boats.forEach((boat, i) => {
        const t = ((time * 0.028 + i * 0.5) % 1) * 2 - 1;
        boat.position = [width * (0.34 + i * 0.32), waterTop + 0.12 + Math.sin(time * 1.6 + i) * 0.06, mix(back + 2, front - 1.6, (i ? -t : t) * 0.5 + 0.5)];
        boat.rotation = [Math.sin(time * 1.3 + i) * 0.04, i ? Math.PI : 0, Math.sin(time + i) * 0.06];
      });
    },
  };
}

// --- The train -----------------------------------------------------------------------------------

const wheel = (radius) => merge(
  cylinder(radius, radius, 0.13, 20).turn('x', Math.PI / 2).paint('#2b2f38'), cylinder(radius * 0.74, radius * 0.74, 0.15, 16).turn('x', Math.PI / 2).paint('#c9423a'),
  [0, 1, 2].map((i) => box(radius * 1.5, 0.08, 0.17).turn('z', (i / 3) * Math.PI).paint('#f1d9a0')), cylinder(0.08, 0.08, 0.22, 10).turn('x', Math.PI / 2).paint('#f1d9a0'),
);
const CARGO = ['#f2b632', '#3f9d6b', '#4d7fd0'];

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
  if (kind === 'engine') {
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

/** Wood grain and rolled steel, drawn light so that beams can be tinted by their load. */
export const beamSkins = () => ({
  wood: computed(128, 64, (u, v) => {
    const grain = 0.84 + noise(u * 4, v * 26, 2) * 0.16 - (noise(u * 2, v * 60, 7) > 0.74 ? 0.1 : 0);
    return [grain, grain * 0.985, grain * 0.96];
  }, { softWidth: 2 }),
  steel: computed(128, 64, (u, v) => {
    const isBolt = Math.hypot(((u * 8) % 1) - 0.5, (((v * 2) % 1) - 0.5) * 0.8) < 0.13;
    const value = isBolt ? 0.72 : 0.93 + noise(u * 30, v * 30) * 0.05;
    return [value, value, value];
  }, { softWidth: 2 }),
});
export const tint = (from, to, t) => {
  const [a, b] = [rgb(from), rgb(to)];
  return a.map((part, i) => mix(part, b[i], t));
};
