import {
  Mesh, Node, Points, box, clamp, computed, cone, cylinder, fbm, glowTexture, lathe, merge, mix, noise, prefersCalm, randomFrom, rgb, shade, sheet, smooth,
  sphere, tube,
} from '../shared/engine3d.js';
import { cellOf, widthOf } from './truss.js';

/** The land round a bridge. The left bank ends at x = 0 and the right one starts at the bridge's width. */

export const TRACK_WIDTH = 1.5;
const DAY = { sun: '#fff0d2', strength: 1.5, ambient: 0.66, over: '#dceeff', under: '#b9a184', glow: '#fff2c4', cloud: '#ffffff' };
const LOOKS = {
  meadow: { ground: ['#79b852', '#5d9a45'], rock: ['#a58d6c', '#8b7356', '#c0a67d'], water: '#3f9fc4', sky: ['#4ba3e3', '#b4def2', '#eef2d9'], hill: 2.2, trees: 'round', count: 26, ridge: '#7fb48a', flowers: ['#ffffff', '#ffd23e', '#f27ba5'] },
  autumn: { ground: ['#b9a848', '#93903f'], rock: ['#9a8468', '#84705a', '#b39c7c'], water: '#3a8fae', sky: ['#5c9fd0', '#f0d9b0', '#f8e6c4'], hill: 2.6, trees: 'round', leaf: ['#e0762c', '#d9a52e', '#c2482c', '#9fa63f'], count: 30, ridge: '#c39a68', flowers: ['#f0a63c', '#d9573a'], air: 'leaves' },
  forest: { ground: ['#4d8c4b', '#38733f'], rock: ['#7e7d78', '#696a68', '#93918a'], water: '#3b8fa3', sky: ['#68abc9', '#cfe6df', '#e8edd4'], hill: 3.6, trees: 'pine', count: 54, ridge: '#5f9482', flowers: ['#e8f0ff', '#b48be0'] },
  jungle: { ground: ['#5da84a', '#43893f'], rock: ['#7d8468', '#697258', '#949a78'], water: '#23a3a8', sky: ['#38a8d8', '#bff0e4', '#f3f6d2'], hill: 3, trees: 'palm', count: 34, ridge: '#4fa386', flowers: ['#ff6a8a', '#ffb02e', '#ffffff'] },
  coast: { ground: ['#a9bf62', '#86a552'], rock: ['#d9c39a', '#c7ab7b', '#ead9b4'], water: '#1f93d2', sky: ['#3fa4ea', '#bfe8f7', '#fdf0d4'], hill: 1.6, trees: 'palm', count: 16, hasBoats: true, ridge: '#8fc3c9', flowers: ['#ffffff', '#ff9f6b'] },
  storm: { ground: ['#7f9a5a', '#667f4c'], rock: ['#9a948a', '#837e76', '#aea89c'], water: '#3d6f8c', sky: ['#4a6076', '#93a7b4', '#c4ccca'], hill: 2, trees: 'round', count: 14, ridge: '#6f8590', flowers: ['#dfe6d2'], air: 'rain', sun: '#dfe8f0', strength: 0.95, ambient: 0.85, over: '#c3d2de', cloud: '#8d9aa6', glow: null },
  desert: { ground: ['#e0aa6b', '#cd8f53'], rock: ['#c8703f', '#a9552f', '#e09a62', '#d98350'], water: '#3d9aa0', sky: ['#4c9fdc', '#f2d9ae', '#f7c48a'], hill: 3.2, trees: 'cactus', count: 14, ridge: '#d48f66' },
  canyon: { ground: ['#d99a5e', '#b9743f'], rock: ['#b5502f', '#d97c4a', '#8f3d27', '#e8a66c', '#c4623a'], water: '#3c8f8c', sky: ['#4d86c9', '#f3b98d', '#f8d49a'], hill: 4.5, trees: 'cactus', count: 18, ridge: '#c06a4a', sun: '#ffdcae' },
  snow: { ground: ['#f3f8fc', '#dce9f2'], rock: ['#7f8b9a', '#6b7787', '#9aa6b3'], water: '#5aa3c4', sky: ['#6fa5da', '#d9e8f4', '#f5eae6'], hill: 7, trees: 'snowpine', count: 34, ridge: '#a9c0d6', air: 'snow' },
  aurora: { ground: ['#a9c0de', '#8ba5c9'], rock: ['#4d5a75', '#414d68', '#5d6b88'], water: '#24527e', sky: ['#070d2b', '#16305c', '#2b5a78'], hill: 6, trees: 'snowpine', count: 34, ridge: '#22406a', air: 'snow', isNight: true, sun: '#b9d2ff', strength: 0.95, ambient: 0.8, over: '#7d9be0', under: '#3c4a78', cloud: '#33507e', glow: '#dfeaff' },
  volcano: { ground: ['#5b4a4a', '#483b3e'], rock: ['#4a3b3d', '#3a2f33', '#5e4844'], water: '#ff6a1a', sky: ['#2c1a33', '#a2452f', '#f28a3c'], hill: 6, trees: 'dead', count: 14, ridge: '#5a2c33', air: 'embers', hasLava: true, sun: '#ffc79a', strength: 1.15, ambient: 0.8, over: '#d99a8a', under: '#ff7a3a', cloud: '#5d4049', glow: '#ff9a4a' },
};
for (const [name, look] of Object.entries(LOOKS)) LOOKS[name] = { ...DAY, ...look };
export const lookOf = (level) => LOOKS[level.look];

function pine(x, y, z, size, isSnowy) {
  const green = shade(isSnowy ? '#3f6e62' : '#2f6e46', 0.85 + noise(x, z) * 0.35);
  return [
    cylinder(size * 0.05, size * 0.08, size * 0.4, 7).move(x, y + size * 0.15, z).paint('#6b4a30'),
    [0, 1, 2].map((k) => cone(size * (0.34 - k * 0.075), size * 0.46, 10).move(x, y + size * (0.45 + k * 0.25), z)
      .paint(([, py], n) => (isSnowy && n[1] > 0.3 && py > y + size * (0.33 + k * 0.25) ? '#f7fbff' : green))),
  ];
}
function roundTree(x, y, z, size, leaf = ['#5fa544']) {
  const green = shade(leaf[Math.floor(noise(x * 7, z * 5) * leaf.length * 0.999)], 0.8 + noise(x * 2, z * 2) * 0.45);
  return [
    cylinder(size * 0.06, size * 0.09, size * 0.5, 7).move(x, y + size * 0.22, z).paint('#7a5637'),
    sphere(1, 12, 9).stretch(size * 0.36, size * 0.33, size * 0.36).bump((at) => (fbm(at[0] * 2, at[1] * 2, at[2] * 2, 2) - 0.5) * size * 0.25).move(x, y + size * 0.68, z).paint((at, n) => shade(green, 0.72 + (n[1] + 1) * 0.2)),
  ];
}
function palm(x, y, z, size) {
  const lean = (noise(x * 2, z) - 0.5) * size * 0.5;
  const top = [x + lean, y + size * 1.15, z];
  const green = shade('#4f9f3f', 0.85 + noise(x * 3, z) * 0.35);
  return [
    tube([[x, y - 0.1, z], [x + lean * 0.3, y + size * 0.6, z], top], (t) => size * (0.075 - t * 0.03), 7).paint(([, h]) => (Math.floor(h * 6) % 2 ? '#a98557' : '#93714a')),
    Array.from({ length: 7 }, (_, i) => leafBlade(size).turn('y', (i / 7) * Math.PI * 2 + x).move(...top).paint(shade(green, 0.85 + (i % 3) * 0.12))),
    [0, 2, 4].map((a) => sphere(size * 0.06, 8, 6).move(top[0] + Math.cos(a) * size * 0.08, top[1] - size * 0.06, z + Math.sin(a) * size * 0.08).paint('#6b4a30')),
  ];
}
/** A palm leaf: a strip that arches over. */
function leafBlade(size) {
  const strip = sheet(1, 1, 5, 2);
  const p = strip.positions;
  for (let i = 0; i < p.length; i += 3) {
    const t = p[i] + 0.5;
    const across = p[i + 2] * 2;
    const wide = Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI) * 0.13;
    [p[i], p[i + 1], p[i + 2]] = [t * size * 0.68, size * (0.16 * Math.sin(t * 2.4) - 0.26 * t * t - Math.abs(across) * 0.05), across * wide * size];
  }
  return strip.smooth();
}
function deadTree(x, y, z, size) {
  const branch = (turn, h, length) => tube([[x, y + size * h, z], [x + Math.cos(turn) * length * size, y + size * (h + 0.22), z + Math.sin(turn) * length * size]], (t) => size * 0.035 * (1.1 - t), 6);
  return [tube([[x, y - 0.1, z], [x + size * 0.04, y + size * 0.5, z], [x, y + size * 0.95, z]], (t) => size * (0.08 - t * 0.06), 7), branch(x, 0.42, 0.3), branch(x + 2.2, 0.55, 0.26), branch(x + 4, 0.66, 0.2)].map((part) => part.paint('#2f2628'));
}

function cactus(x, y, z, size) {
  const green = shade('#5c8f4c', 0.85 + noise(x * 3, z) * 0.3);
  const arm = (side, h) => tube([[x, y + size * h, z], [x + side * size * 0.2, y + size * h, z], [x + side * size * 0.22, y + size * (h + 0.1), z], [x + side * size * 0.22, y + size * (h + 0.32), z]], size * 0.06, 8).paint(green);
  return [tube([[x, y, z], [x, y + size * 0.5, z], [x, y + size * 0.96, z], [x, y + size, z]], (t) => size * (t > 0.9 ? 0.045 : 0.085), 9).paint(green), arm(1, 0.35), size > 1.6 && arm(-1, 0.5)];
}

/** A stone gate that the track runs through, with cable anchors at the top. */
function tower(x, top, foot) {
  const legs = [2.3, -2.3].flatMap((z) => [
    box(0.95, top - foot + 0.5, 0.8, 0.08).move(x, (top + foot) / 2 + 0.1, z), box(1.25, 0.5, 1.05, 0.08).move(x, foot + 0.3, z), box(1.15, 0.24, 1, 0.06).move(x, top + 0.42, z),
    cone(0.62, 0.7, 4).turn('y', Math.PI / 4).move(x, top + 0.88, z),
  ]);
  return merge(legs, box(0.8, 0.5, 4.6, 0.08).move(x, top - 0.02, 0), foot < -2 ? box(0.8, 0.5, 4.6, 0.08).move(x, -0.62, 0) : null);
}

/** A little station on the left and a village on the right, so the train has somewhere to go. */
function buildings(width, look) {
  const wall = look.isNight ? '#8d93b8' : '#f3e4c8';
  const glass = look.isNight ? '#ffd98a' : '#bfe6f5';
  const house = (x, z, size, roof) => [
    box(size * 1.3, size, size, 0.04).move(x, size / 2 - 0.15, z).paint(wall),
    [1, -1].map((side) => box(size * 1.5, 0.09, size * 0.86).turn('x', side * 0.72).move(x, size * 1.13, z + side * size * 0.3).paint(roof)),
    [1, -1].map((side) => cone(size * 0.6, size * 0.56, 3).turn('y', Math.PI / 2).stretch(0.02, 1, 0.9).move(x + side * size * 0.64, size * 1.08, z).paint(wall)),
    box(size * 0.24, size * 0.5, 0.04).move(x, size * 0.12, z + size / 2).paint('#7a4e2d'), [-0.4, 0.4].map((at) => box(size * 0.24, size * 0.24, 0.04).move(x + at * size, size * 0.45, z + size / 2).paint(glass)),
    box(size * 0.17, size * 0.5, size * 0.17).move(x + size * 0.36, size * 1.36, z - size * 0.12).paint('#9a5a44'),
  ];
  return merge(
    box(4.6, 0.42, 1.2, 0.05).move(-4.3, 0.05, -2.35).paint('#c9bfae'), box(4.6, 0.05, 0.14).move(-4.3, 0.28, -1.86).paint('#ffd23e'), house(-4.6, -3.7, 1.5, '#c8493c'),
    [-6.1, -2.5].map((x) => cylinder(0.05, 0.05, 1.7, 8).move(x, 1, -2.2).paint('#5b6672')), box(4.2, 0.08, 1.15).turn('x', 0.12).move(-4.3, 1.85, -2.35).paint('#3f7f63'),
    house(width + 3.6, -3.9, 1.4, '#3f77b5'), house(width + 6.2, -4.5, 1.7, '#c8743c'), house(width + 4.9, -6.3, 1.5, '#6b8f4a'),
    // A signal that shows green, and a flagpole at the finish.
    cylinder(0.06, 0.06, 2.5, 8).move(-1.7, 1.1, -1.95).paint('#3a3f4b'), box(0.34, 0.8, 0.24, 0.04).move(-1.7, 2.4, -1.95).paint('#262b36'), sphere(0.11, 10, 8).move(-1.7, 2.22, -1.8).paint('#5dff9a'), sphere(0.11, 10, 8).move(-1.7, 2.56, -1.8).paint('#5a2020'),
    cylinder(0.05, 0.05, 3.2, 8).move(width + 1.9, 1.4, -1.95).paint('#d9dfe5'), sphere(0.1, 10, 8).move(width + 1.9, 3.05, -1.95).paint('#f0c04a'),
  );
}

/** Far hills in three layers, paler the further away they are. */
function ridges(width, depth, look, back) {
  return merge([2, 1, 0].map((layer) => {
    const strip = sheet(1, 1, 90, 1);
    const [z, half] = [back - 5 - layer * width * 0.5, width * (2.4 + layer)];
    const p = strip.positions;
    for (let i = 0; i < p.length; i += 3) {
      const u = p[i] * 2;
      const isTop = p[i + 2] < 0;
      const rough = look.hill > 5 ? 1 - Math.abs(fbm(u * 5 + layer * 9, layer * 3, 2, 4) - 0.5) * 3.4 : fbm(u * 4.4 + layer * 9, layer * 3, 2, 4);
      [p[i], p[i + 1], p[i + 2]] = [width / 2 + u * half, isTop ? width * (0.03 + layer * 0.075) + rough * width * (0.1 + layer * 0.07 + look.hill * 0.012) : -depth * 2 - width * (0.6 + layer * 0.5), z];
    }
    const color = rgb(look.ridge);
    const haze = 0.16 + layer * 0.26;
    return strip.paint(([, y]) => rgb(look.sky[1]).map((part, i) => mix(color[i] * (y < 0 ? 0.92 : 1), part, haze)));
  }));
}

function cloud(seed) {
  const random = randomFrom(seed);
  return merge(Array.from({ length: 6 }, (_, i) => {
    const size = 0.55 + random() * 0.6 - Math.abs(i - 2.5) * 0.12;
    return sphere(1, 12, 9).stretch(size * 1.25, size * 0.72, size * 0.8).move((i - 2.5) * 0.62, size * 0.36 + random() * 0.12, (random() - 0.5) * 0.5);
  }));
}

/** Snow, rain, leaves or sparks that drift through the whole scene. */
const AIR = {
  snow: { count: 170, color: () => '#ffffff', size: 0.16, fall: 0.9, drift: 0.5, opacity: 0.9 },
  rain: { count: 230, color: () => '#d8e8f2', size: 0.09, fall: 13, drift: 5, opacity: 0.65 },
  leaves: { count: 40, color: (i) => ['#e0762c', '#d9a52e', '#c2482c'][i % 3], size: 0.24, fall: 0.8, drift: 1.1, opacity: 0.95 },
  embers: { count: 90, color: (i) => (i % 3 ? '#ff9a3a' : '#ffd97a'), size: 0.15, fall: -1.2, drift: 0.5, opacity: 0.9 },
};
function air(kind, width, height, back, front) {
  const { count, color, size, fall, drift, opacity } = AIR[kind];
  const random = randomFrom(count);
  const seeds = Array.from({ length: count }, () => [random(), random(), random(), random()]);
  const span = [width * 1.7, height * 2.2, front - back];
  const points = new Points(seeds.map((_, i) => ({ at: [0, 0, 0], color: color(i), size: size * (0.7 + seeds[i][3] * 0.6), opacity })), { soft: 0.4, additive: kind === 'embers', order: 7 });
  const loop = (value) => value - Math.floor(value);
  points.flow = (time) => {
    seeds.forEach(([a, b, c, d], i) => {
      points.positions[i * 3] = (loop(a + (time * drift * (0.6 + d * 0.8)) / span[0]) - 0.5) * span[0] + width / 2 + Math.sin(time * 1.3 + d * 20) * 0.3;
      points.positions[i * 3 + 1] = (loop(b - (time * fall * (0.7 + d * 0.6)) / span[1]) - 0.42) * span[1];
      points.positions[i * 3 + 2] = back + c * span[2];
    });
    points.touch();
  };
  points.flow(0);
  return points;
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
  const liquid = look.hasLava
    ? { color: '#5a1206', emissive: '#ff4d08', glow: 0.62, shine: 0.2, rim: 0, effect: 'lava', rough: 0.6, casts: false, receives: false }
    : { color: look.water, opacity: 0.86, effect: 'water', rough: 0.1, casts: false };
  // The lava pattern follows the mesh's own size, so a small sheet made large gives big, slow swirls.
  const water = new Mesh(sheet(4, 4, 16, 16), liquid, { order: -1, position: [width / 2, waterTop, (front + back) / 2], size: [(width * 1.02) / 4, 1, (front - back) / 4] });
  const cut = new Mesh(sheet(width * 0.9, waterTop - bed(width / 2, front), 1, 1).turn('x', Math.PI / 2).move(width / 2, (waterTop + bed(width / 2, front)) / 2, front + 0.01), { color: look.hasLava ? '#ff5a14' : look.water, emissive: look.hasLava ? '#c22c06' : '#000000', opacity: look.hasLava ? 1 : 0.55, casts: false }, { order: -1 });

  // Stone blocks where the bridge rests, on both banks and wherever the rock helps.
  const stone = (at3) => shade('#b9b2a6', 0.82 + noise(at3[0] * 3, at3[1] * 3, at3[2] * 3) * 0.32);
  const blocks = [];
  for (const [x, side] of [[0, -1], [width, 1]]) blocks.push(box(1.5, 1.5, 4.1, 0.1).move(x + side * 0.72, -0.98, 0), box(1.1, 0.5, 4.4, 0.08).move(x + side * 0.62, -0.38, 0));
  for (const key of Object.keys(level.supports)) {
    const [column, row] = cellOf(key);
    if (row === 0) continue;
    const [x, y] = [column * level.step, row * level.step];
    if (row > 0) {
      const isOnBank = column === 0 || column === level.panels;
      blocks.push(tower(x, y, isOnBank ? -0.9 : -depth - 0.8));
      continue;
    }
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
    // Leaves room for the station and the village.
    if (z < -1.5 && z > (isLeft ? -5 : -7.4) && (isLeft ? x > -7.2 : x < width + 7.6)) continue;
    // Only bushes and saplings in front, so nothing hides the train.
    const size = (1.5 + random() * 1.6) * (z > 0 ? 0.42 : 1);
    const y = plateau(x, z) - 0.05;
    plants.push({
      pine: () => pine(x, y, z, size * 1.15, false), snowpine: () => pine(x, y, z, size * 1.15, true), cactus: () => cactus(x, y, z, size * 0.8),
      palm: () => palm(x, y, z, size), dead: () => deadTree(x, y, z, size), round: () => roundTree(x, y, z, size, look.leaf),
    }[look.trees]());
  }
  // Small things close to the ground: rocks, grass and flowers.
  for (let i = 0; i < 130; i++) {
    const isLeft = random() < 0.5;
    const x = isLeft ? -1.4 - random() * (reach - 2) : width + 1.4 + random() * (reach - 2);
    const z = random() < 0.62 ? 1.9 + random() * (front - 2.2) : -5 + random() * 3;
    if (Math.abs(z) < 1.8 || (isLeft ? x > edge(0, z, 1) - 0.4 : x < width - edge(0, z, 2) + 0.4)) continue;
    const y = plateau(x, z);
    const size = 0.5 + random() * 0.8;
    if (i % 9 === 0) plants.push(sphere(1, 7, 5).stretch(size * 0.42, size * 0.28, size * 0.36).bump((p) => (noise(p[0] * 5, p[1] * 5, p[2] * 5) - 0.5) * 0.14).move(x, y, z).paint(shade(look.rock[i % look.rock.length], 1.05)));
    else if (look.flowers && i % 3 === 0) plants.push(cylinder(0.02, 0.02, 0.26 * size, 5).move(x, y + 0.13 * size, z).paint('#4d8c3f'), sphere(1, 8, 6).stretch(0.1 * size, 0.07 * size, 0.1 * size).move(x, y + 0.28 * size, z).paint(look.flowers[i % look.flowers.length]));
    else if (look.flowers) plants.push([-0.5, 0, 0.5].map((lean) => cone(0.04 * size, 0.36 * size, 4).turn('z', lean).move(x - lean * 0.14, y + 0.14 * size, z).paint(shade(look.ground[0], 0.8 + random() * 0.3))));
  }
  root.add(new Mesh(merge(plants), { rough: 0.9, shine: 0.3, doubleSided: true }), new Mesh(buildings(width, look), { rough: 0.7, emissive: look.isNight ? '#2a2440' : '#000000' }));
  const flag = new Mesh(sheet(1.05, 0.62, 10, 3).turn('x', Math.PI / 2).paint(([x, y]) => ((Math.floor((x + 0.525) / 0.21) + Math.floor((y + 0.31) / 0.207)) % 2 ? '#ffffff' : '#232833')), { doubleSided: true, rough: 0.8 }, { position: [width + 2.45, 2.65, -1.95] });
  const flagRest = [...flag.geometry.positions];
  root.add(flag);

  // Far away: hills, clouds, birds and lights in the sky.
  const isCalm = prefersCalm();
  const far = new Node();
  far.isPickable = false;
  far.add(new Mesh(ridges(width, depth, look, back), { unlit: true, casts: false, fog: false, doubleSided: true }, { order: -8 }));
  if (look.glow) {
    const glow = new Mesh(sheet(1, 1).turn('x', Math.PI / 2), { map: glowTexture(look.glow, 1.1), unlit: true, additive: true, casts: false, fog: false, opacity: 0.85 }, { order: -9, position: [width * 1.05, width * 0.72, back - width * 1.3], size: width * (look.isNight ? 0.42 : 0.7) });
    glow.facesCamera = true;
    far.add(glow, new Mesh(sphere(1, 24, 16), { color: look.isNight ? '#f2f5ff' : '#fffbe8', unlit: true, casts: false, fog: false }, { order: -9, position: [width * 1.05, width * 0.72, back - width * 1.32], size: width * 0.042 }));
  }
  if (look.isNight) {
    const stars = Array.from({ length: 260 }, () => ({ at: [width * (random() * 6 - 2.5), width * (random() * 1.9 - 0.05), back - width * 1.6], size: width * (0.008 + random() * 0.012), color: random() < 0.3 ? '#bcd2ff' : '#ffffff' }));
    far.add(new Points(stars, { twinkle: 0.6, order: -10 }));
    const curtain = computed(256, 64, (u, v) => {
      const ray = 0.45 + noise(u * 34, 1) * 0.35 + noise(u * 9, 4) * 0.4;
      const strength = clamp(smooth(0, 0.8, v) * smooth(1, 0.86, v) * ray * smooth(0, 0.2, u) * smooth(1, 0.8, u));
      return [mix(0.55, 0.15, v) * strength, mix(0.25, 1, v) * strength, mix(0.9, 0.55, v) * strength];
    });
    for (const i of [0, 1, 2]) {
      const ribbon = sheet(1, 1, 40, 1).turn('x', Math.PI / 2);
      const p = ribbon.positions;
      for (let k = 0; k < p.length; k += 3) {
        const u = p[k];
        p[k + 1] = p[k + 1] * 0.42 + Math.sin(u * 7 + i * 2) * 0.1;
        p[k + 2] = Math.cos(u * 9 + i) * 0.06;
      }
      far.add(new Mesh(ribbon.touch(), { map: curtain, unlit: true, additive: true, doubleSided: true, casts: false, fog: false, opacity: 0.8 }, { order: -9, position: [width * (0.1 + i * 0.45), width * (0.62 + i * 0.1), back - width * (1.2 + i * 0.1)], size: width * (1.5 - i * 0.2) }));
    }
  }
  const clouds = Array.from({ length: look.air === 'rain' ? 9 : 6 }, (_, i) => new Mesh(cloud(i * 17 + 3), { color: look.cloud, rough: 1, shine: 0, rim: 0, emissive: look.isNight ? '#0a1226' : shade(look.cloud, 0.5), casts: false, receives: false, fog: false }, { position: [0, width * (0.46 + ((i * 0.37) % 0.3)), back - width * (0.1 + (i % 3) * 0.25)], size: width * (0.075 + (i % 3) * 0.022) }));
  far.add(clouds);
  const hasBirds = !['snow', 'rain', 'embers'].includes(look.air);
  const wing = (side) => {
    const shape = sheet(0.9, 0.34, 3, 1);
    const p = shape.positions;
    for (let i = 0; i < p.length; i += 3) p[i + 2] = p[i + 2] * (0.75 - p[i] * 0.7) - p[i] * 0.16;
    return shape.move(0.45, 0, 0).stretch(1, 1, side).turn('y', side > 0 ? -Math.PI / 2 : Math.PI / 2);
  };
  const birds = hasBirds ? Array.from({ length: 5 }, (_, i) => {
    const bird = new Node({ size: 0.5 });
    const look3 = { color: '#3c4654', doubleSided: true, rough: 0.9, casts: false };
    const wings = [1, -1].map((side) => new Mesh(wing(side), look3));
    bird.add(new Mesh(sphere(1, 8, 6).stretch(0.32, 0.09, 0.1), look3), wings);
    bird.flap = (time) => {
      const lift = Math.sin(time * 6 + i * 1.7) * 0.5 * (Math.sin(time * 0.6 + i) > -0.2 ? 1 : 0.15);
      wings[0].rotation[0] = -lift;
      wings[1].rotation[0] = lift;
    };
    far.add(bird);
    return bird;
  }) : [];
  const weather = look.air && !(isCalm && look.air === 'rain') ? air(look.air, width, depth + level.up * level.step + 4, back + 2, front) : null;
  if (weather) root.add(weather);
  root.add(far);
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
    /** Moves everything that lives here. The hills hide when the camera goes round behind them. */
    move(time, eye) {
      far.visible = eye[2] > -width * 0.3;
      if (!isCalm || time < 1) weather?.flow(time);
      clouds.forEach((one, i) => (one.position[0] = (((i * 0.197 + time * 0.0016 * (1 + (i % 3) * 0.4) * (level.wind ? 6 : 1)) % 1) * 3.4 - 1.2) * width));
      birds.forEach((bird, i) => {
        const t = ((time * 0.022) % 1) * 2.6 - 0.8;
        bird.position = [width * t - Math.abs(i - 2) * 1.1, width * 0.4 + Math.sin(time * 0.5 + i) * 0.3 + (i % 2) * 0.3, back * 0.5 + (i - 2) * 0.9];
        bird.flap(time);
      });
      if (!isCalm) {
        const p = flag.geometry.positions;
        const gust = level.wind ? 9 : 4;
        for (let i = 0; i < p.length; i += 3) p[i + 2] = Math.sin(flagRest[i] * 5 - time * gust) * 0.1 * (flagRest[i] + 0.525);
        flag.geometry.touch();
      }
      boats.forEach((boat, i) => {
        const t = ((time * 0.028 + i * 0.5) % 1) * 2 - 1;
        boat.position = [width * (level.keepOut ? 0.43 + i * 0.14 : 0.34 + i * 0.32), waterTop + 0.12 + Math.sin(time * 1.6 + i) * 0.06, mix(back + 2, front - 1.6, (i ? -t : t) * 0.5 + 0.5)];
        boat.rotation = [Math.sin(time * 1.3 + i) * 0.04, i ? Math.PI : 0, Math.sin(time + i) * 0.06];
      });
    },
  };
}
