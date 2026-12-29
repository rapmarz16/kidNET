import {
  Geometry, box, clamp, cone, customTexture, cylinder, lathe, mixColor, plane, rgb, seeded, smooth, sphere, v3,
} from '../shared/engine3d.js';
import { painted, pineTree } from '../shared/scenery.js';

export const themes = [
  { top: '#008bf2', horizon: '#7adfff', lawn: '#87cd39', leaf: '#53bb2d', rail: '#e98a38', peak: '#4a9eaf' },
  { top: '#5089ff', horizon: '#ffd6e4', lawn: '#85cf72', leaf: '#ff88ae', rail: '#cc525e', peak: '#9181c3' },
  { top: '#4a7dd3', horizon: '#ffcf86', lawn: '#d5b542', leaf: '#ff7a18', rail: '#ad5833', peak: '#a25c5e',
    sunDirection: [-0.74, 0.5, 0.4], sunLight: [3.2, 2, 1.2], cloudColor: '#ffe7be' },
  { top: '#171151', horizon: '#a273de', lawn: '#32878a', leaf: '#8563e1', rail: '#5961ac', peak: '#393373',
    sunLight: [1.1, 1.25, 2], skyLight: [0.45, 0.55, 1], stars: 1, clouds: 0.1, cloudColor: '#a399ea' },
];

const FIREFLY_COLOR = rgb('#fff995');

// World-space checks stay straight even where the terrain triangles meet at an angle.
export const turf = customTexture(256, (pen, size) => {
  const rand = seeded(70);
  pen.fillStyle = '#66d43d';
  pen.fillRect(0, 0, size, size);
  pen.fillStyle = '#4abd3c';
  for (const x of [0, 128]) pen.fillRect(x, x, 128, 128);
  for (const shade of ['#efffba21', '#1849281c']) {
    pen.fillStyle = shade;
    for (let i = 0; i < 11000; i++) pen.fillRect(rand() * size, rand() * size, 1, 1 + rand() * 2);
  }
});

export const ballSkin = customTexture(512, (pen) => {
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, 512, 512);
  const dent = pen.createLinearGradient(0, -11, 0, 11);
  dent.addColorStop(0, '#95aaba');
  dent.addColorStop(0.9, '#fff');
  pen.fillStyle = dent;
  for (let row = 1; row < 18; row++) {
    const count = Math.round(35 * Math.sin(row * Math.PI / 18));
    for (let i = 0; i < count; i++) {
      pen.save();
      pen.translate((i + (row % 2) * 0.5) * 512 / count, row * 512 / 18);
      pen.scale(18 / count, 1);
      pen.beginPath();
      pen.arc(0, 0, 11, 0, 2 * Math.PI);
      pen.fill();
      pen.restore();
    }
  }
});

function balloon(color) {
  const silk = lathe([[0.23, -1.4], [0.41, -1], [0.85, -0.4], [1, 0.1], [0.91, 0.58], [0.58, 0.94], [0, 1.08]], 24);
  silk.paintBy(([x, y, z]) => mixColor(color, '#fff6d9', y < -0.9 || Math.cos(Math.atan2(z, x) * 5) > 0.3 ? 1 : 0));
  silk.add(box(0.43, 0.36, 0.43), { pos: [0, -1.91, 0], color: '#ae6233' });
  for (const x of [-0.17, 0.17]) silk.add(cylinder(0.02, 0.02, 0.5, 4), { pos: [x, -1.6, 0], color: '#5c3631' });
  return silk;
}

const propCache = new Map();
function getProps(isSoftware) {
  let props = propCache.get(isSoftware);
  if (props) return props;
  const bush = sphere(1, 8, 5);
  const colors = ['#ff5078', '#ffcc18', '#fffcec', '#ff8140', '#bb77fa'];
  const petals = colors.map((color) => {
    const bloom = new Geometry();
    for (let i = 0; i < 5; i++) {
      const a = i * 2 * Math.PI / 5;
      bloom.add(cone(0.055, 0.06, 5), { pos: [Math.cos(a) * 0.062, Math.sin(a) * 0.062, 0], rot: [-Math.PI / 2, 0, 0], color });
    }
    return bloom.add(bush, { scale: 0.045, pos: [0, 0, 0.03], color: '#ffb817' });
  });
  props = {
    bush,
    pine: pineTree(),
    trunk: cylinder(0.21, 0.14, 2.1, 7),
    petals,
    fencePost: box(0.14, 0.88, 0.14, isSoftware ? 0 : 0.02),
    fenceRail: box(1.46, 0.13, 0.08),
    balloons: ['#ff4538', '#ffc518', '#31d9ce'].map(balloon),
  };
  propCache.set(isSoftware, props);
  return props;
}

export function landscape(world, hole, course, random) {
  const theme = themes[course];
  const { outline } = hole;
  const { bush, pine, trunk, petals, fencePost, fenceRail, balloons } = getProps(world.isSoftware);
  const midpoint = (values) => (Math.min(...values) + Math.max(...values)) / 2;
  const cx = midpoint(outline.map(([x]) => x));
  const cz = midpoint(outline.map(([, z]) => z));
  const radius = Math.max(...outline.map(([x, z]) => Math.hypot(x - cx, z - cz)));
  const roll = (x, z) => -0.32 + smooth(radius + 1, radius + 19, Math.hypot(x, z)) *
    (3 + Math.sin(x * 0.3) * 1.7 + Math.cos(z * 0.24 + x * 0.15) * 1.8);
  const cells = world.isSoftware ? 24 : 52;
  world.mesh(plane(115, 115, cells, cells, roll), { color: theme.lawn, map: 'grass', uv: [33, 33], shine: 0, rim: 0, castsShadow: false }, { pos: [cx, 0, cz] });
  const hills = new Geometry();
  const trees = new Geometry();
  const beds = new Geometry();
  const canopy = (shape, pos, size, leaf) => {
    shape.add(bush, { pos, scale: [size, size * 1.14, size], color: leaf });
    for (const sign of [-1, 1]) shape.add(bush, {
      pos: v3.add(pos, [sign * size * 0.68, -size * 0.26, sign * size * 0.16]), scale: size * 0.72,
      color: mixColor(leaf, '#fff979', sign === 1 ? 0.15 : 0.04),
    });
  };
  for (let i = 0; i < 28; i++) {
    const angle = i * Math.PI / 14;
    const x = Math.cos(angle), z = Math.sin(angle);
    const peak = 7 + random() * 12;
    const mountain = lathe([[10, -2], [3, peak * 0.7], [0.5, peak]], 7, { isFlat: true });
    mountain.paintBy(([, y]) => y > peak * 0.8 ? '#fbffff' : mixColor(theme.peak, '#c8f3ff', random() * 0.14));
    hills.add(mountain, { pos: [cx + x * 49, -1, cz + z * 49] });
    if (i % 3 === 1 && course !== 3) {
      const altitude = 7 + random() * 6;
      for (let j = -2; j <= 2; j++) {
        hills.add(bush, { pos: [cx + x * 34 + j * z * 1.8, altitude, cz + z * 34 - j * x * 1.8],
          scale: [2.4, 1 + random() * (3 - Math.abs(j)), 2.1], color: theme.cloudColor || '#ffffff' });
      }
    }
  }
  world.mesh(hills, painted({ castsShadow: false, shine: 0 }));
  for (let i = 0; i < (world.isSoftware ? 44 : 88); i++) {
    const angle = i * 2.4;
    const far = radius + 3.6 + random() * 15;
    const x = Math.cos(angle) * far, z = Math.sin(angle) * far;
    const pos = [cx + x, roll(x, z) - 0.24, cz + z];
    if (z < -radius && Math.abs(x) < 7) continue;
    const size = 0.7 + random() * 0.94;
    if (i % 3 === 0) trees.add(pine, { pos, scale: size * 1.3 });
    else {
      trees.add(trunk, { pos: v3.add(pos, [0, size * 0.76, 0]), scale: size * 0.8, color: '#935435' });
      canopy(trees, v3.add(pos, [0, size * 1.85, 0]), size * 0.95, mixColor(theme.leaf, '#ffed57', random() * 0.4));
    }
  }
  world.mesh(trees, painted({ shine: 0.02, rim: 0.07 }));
  // Keep the near planting low so the camera can turn freely behind the tee.
  let length = 0;
  for (let i = 0; i < outline.length; i++) {
    const [ax, az] = outline[i], [bx, bz] = outline[(i + 1) % outline.length];
    const dx = bx - ax, dz = bz - az, side = Math.hypot(dx, dz);
    for (; length < side; length += world.isSoftware ? 1.25 : 0.68) {
      const width = 0.8 + random() * 0.55;
      const x = ax + (dx * length - dz * width) / side, z = az + (dz * length + dx * width) / side;
      if (outline.some(([u, v], k) => {
        const [p, q] = outline[(k + 1) % outline.length];
        const t = clamp(((x - u) * (p - u) + (z - v) * (q - v)) / ((p - u) ** 2 + (q - v) ** 2), 0, 1);
        return Math.hypot(x - u - t * (p - u), z - v - t * (q - v)) < 0.68;
      })) continue;
      const size = 0.38 + random() * 0.32;
      const leaf = mixColor('#1b9849', '#a5d627', random());
      beds.add(bush, { pos: [x, -0.18, z], scale: [size, size, size], color: leaf });
      for (let j = 0; j < 3; j++) {
        const a = random() * 6.28;
        beds.add(petals[Math.floor(random() * petals.length)], {
          pos: [x + Math.sin(a) * 0.25, size - 0.23, z + Math.cos(a) * 0.25],
          scale: 1 + random() * 0.65, rot: [-1.05, a, 0],
        });
      }
    }
    length -= side;
  }
  world.mesh(beds, painted({ shine: 0.05 }));
  // A white ranch fence frames the course behind the flag.
  const fence = new Geometry();
  const north = Math.min(...outline.map(([, z]) => z)) - 2.2;
  for (let i = -12; i <= 12; i++) {
    const x = cx + i * 1.4;
    const y = roll(x - cx, north - cz);
    fence.add(fencePost, { pos: [x, y + 0.4, north] });
    if (i === 12) break;
    const rise = roll(x + 1.4 - cx, north - cz) - y;
    const tilt = [0, 0, Math.atan2(rise, 1.4)];
    for (const height of [0.28, 0.63]) {
      fence.add(fenceRail, { pos: [x + 0.7, y + height + rise / 2, north], rot: tilt });
    }
  }
  world.mesh(fence, { color: '#fff6db' });
  const sky = balloons.map((shape, i) => {
    const y = [6.2, 5.4, 8][i];
    const node = world.mesh(shape, { shine: 0.12, castsShadow: false, emissive: [0.04, 0.02, 0.02] },
      { pos: [cx + [-3, -7, 13][i], y, cz - [13, 18, 22][i]], scale: [1.1, 0.76, 1.3][i] });
    return { node, y };
  });
  const fireflyCount = course === 3 ? (world.isSoftware ? 36 : 72) : 0;
  const fireflies = Array.from({ length: fireflyCount }, (_, i) => [
    cx + Math.sin(i * 7) * (radius + 2), 0, cz + Math.cos(i * 5) * (radius + 2),
  ]);
  return (time) => {
    for (let i = 0; i < sky.length; i++) sky[i].node.pos[1] = sky[i].y + Math.sin(time * 0.6 + i) * 0.26;
    for (let i = 0; i < fireflies.length; i++) {
      const pos = fireflies[i];
      pos[1] = 1 + Math.sin(time + i);
      world.sprite({ pos, kind: 'sparkle', size: 0.14 + Math.sin(time * 2 + i) * 0.1, color: FIREFLY_COLOR });
    }
  };
}
