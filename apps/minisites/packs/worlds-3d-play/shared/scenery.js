/** Trees, islands and clouds that several of the outdoor games share. */
import {
  Geometry, Node, box, cone, cylinder, lathe, material, mixColor, plane, rock, seeded, sphere, v3,
} from './engine3d.js';

const LEAVES = ['#4fae3f', '#6cc24a', '#3d9950', '#8fd05a'];
const FLOWERS = ['#ff6f91', '#ffd23f', '#ffffff', '#b57bff', '#ff9d3b'];

/** Paint for shapes that carry their own colours, corner by corner. */
export const painted = (look = {}) => material({ shine: 0.08, rim: 0.16, ...look });

export function roundTree(size = 1, seed = 1) {
  const random = seeded(seed);
  const tree = new Geometry().add(cylinder(0.13, 0.08, 0.9, 8).at([0, 0.45, 0]), { color: '#8a5a34' });
  const leaf = LEAVES[seed % LEAVES.length];
  for (const [x, y, z, r] of [[0, 1.25, 0, 0.62], [0.36, 1.02, 0.12, 0.42], [-0.34, 1.05, -0.1, 0.44], [0.05, 1.05, -0.36, 0.4], [-0.05, 1.68, 0.05, 0.4]]) {
    const puff = sphere(r, 12, 8).warp((p) => v3.scale(p, 0.93 + random() * 0.05));
    tree.add(puff.paintBy((p) => mixColor(mixColor(leaf, '#1f5b34', 0.45), mixColor(leaf, '#f3ff9a', 0.3), (p[1] / r + 1) / 2)), { pos: [x, y, z] });
  }
  return new Geometry().add(tree, { scale: size, rot: [0, seed, 0] });
}

export function pineTree(size = 1, seed = 1) {
  const tree = new Geometry().add(cylinder(0.12, 0.09, 0.6, 8).at([0, 0.3, 0]), { color: '#7a4c2c' });
  [[0.72, 0.9, 0.75], [0.56, 0.8, 1.25], [0.38, 0.75, 1.72]].forEach(([radius, height, y]) => {
    const tier = cone(radius, height, 9, { isFlat: true });
    tree.add(tier.paintBy((p) => mixColor('#1f6b4a', '#79c86a', (p[1] / height + 0.5) * 0.9)), { pos: [0, y, 0], rot: [0, y * 3, 0] });
  });
  return new Geometry().add(tree, { scale: size, rot: [0, seed, 0] });
}

export function flower(seed = 1, size = 1) {
  const bloom = new Geometry().add(cylinder(0.015, 0.015, 0.22, 4).at([0, 0.11, 0]), { color: '#4d9a3c' });
  const color = FLOWERS[seed % FLOWERS.length];
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + seed;
    bloom.add(sphere(0.05, 6, 4), { pos: [Math.cos(angle) * 0.06, 0.24, Math.sin(angle) * 0.06], scale: [1, 0.6, 1], color });
  }
  bloom.add(sphere(0.038, 6, 4), { pos: [0, 0.265, 0], color: color === '#ffd23f' ? '#ff8a1f' : '#ffd23f' });
  return new Geometry().add(bloom, { scale: size });
}

/** A floating island, with its grassy top at Y = 0. Adds itself to `parent`. */
export function floatingIsland(parent, pos, radius, seed = 1, { trees = 3, clearing = 0 } = {}) {
  const random = seeded(seed * 91 + 7);
  const island = parent.group({ pos });
  const wobble = Array.from({ length: 24 }, () => 0.88 + random() * 0.2);
  const around = (angle) => {
    const at = ((angle / (Math.PI * 2)) * 24 + 48) % 24;
    const i = Math.floor(at);
    return wobble[i % 24] + (wobble[(i + 1) % 24] - wobble[i % 24]) * (at - i);
  };
  const shape = (profile) => lathe(profile, 24).warp(([x, y, z]) => {
    const wide = around(Math.atan2(z, x));
    return [x * wide, y, z * wide];
  });
  island.mesh(shape([[radius * 0.94, -0.5], [radius, -0.22], [radius * 0.95, 0], [0, 0.04]]), { color: '#7ccb52', map: 'grass', uv: [6, 2], shine: 0.03, rim: 0.05 });
  const deep = radius * (1.1 + random() * 0.4);
  const under = shape([[0, -deep], [radius * 0.2, -deep * 0.82], [radius * 0.42, -deep * 0.55], [radius * 0.74, -deep * 0.28], [radius * 0.93, -0.45]]).facet();
  under.paintBy((p) => mixColor('#7b5a52', '#d9a878', Math.max(0, 1 + p[1] / deep)));
  island.mesh(under, { map: 'stone', uv: [4, 3], shine: 0.05 });

  const plants = new Geometry();
  for (let i = 0; i < trees; i++) {
    const angle = random() * Math.PI * 2;
    const far = clearing + (radius * 0.82 - clearing) * (0.35 + random() * 0.65);
    const place = { pos: [Math.cos(angle) * far, 0, Math.sin(angle) * far] };
    plants.add(random() > 0.45 ? roundTree(0.8 + random() * 0.5, seed + i) : pineTree(0.8 + random() * 0.6, seed + i), place);
  }
  for (let i = 0; i < radius * 5; i++) {
    const angle = random() * Math.PI * 2;
    const far = clearing * 0.9 + (radius * 0.9 - clearing * 0.9) * random();
    const pos = [Math.cos(angle) * far, 0, Math.sin(angle) * far];
    plants.add(random() > 0.25 ? flower(Math.floor(random() * 5), 1 + random()) : rock(0.08 + random() * 0.14, i).paint('#b9b4c0'), { pos });
  }
  island.mesh(plants, painted());
  return island;
}

/** Soft clouds made of many see-through puffs. Call `draw(time)` every frame. */
export function cloudBank(world, { count = 10, near = 18, far = 60, low = -14, high = -5, seed = 3, color = '#ffffff', center = () => [0, 0, 0] } = {}) {
  const random = seeded(seed);
  const clouds = Array.from({ length: count }, () => {
    const angle = random() * Math.PI * 2;
    const away = near + (far - near) * Math.sqrt(random());
    const size = 2.5 + random() * 4;
    return {
      pos: [Math.cos(angle) * away, low + (high - low) * random(), Math.sin(angle) * away],
      drift: 0.15 + random() * 0.3,
      puffs: Array.from({ length: 6 }, (_, i) => ({
        pos: [(i - 2.5) * size * 0.42 + random() * size * 0.3, random() * size * 0.34, (random() - 0.5) * size * 0.6],
        size: size * (0.55 + random() * 0.4),
      })),
    };
  });
  return {
    draw() {
      const [cx, cy, cz] = center();
      for (const cloud of clouds) {
        const x = ((((cloud.pos[0] + world.time * cloud.drift + far) % (far * 2)) + far * 2) % (far * 2)) - far;
        for (const puff of cloud.puffs) {
          world.sprite({
            pos: [cx + x + puff.pos[0], cy + cloud.pos[1] + puff.pos[1], cz + cloud.pos[2] + puff.pos[2]],
            size: puff.size * 1.25, kind: 'puff', color, alpha: 0.8,
          });
        }
      }
    },
  };
}

/** A hot-air balloon with coloured panels. */
export function balloon(parent, pos, size, colors) {
  const top = lathe([[0.18, -1.15], [0.55, -0.72], [0.93, -0.1], [1, 0.3], [0.82, 0.78], [0.45, 1.06], [0, 1.15]], 24)
    .paintBy((p, n) => colors[Math.floor(((Math.atan2(n[2], n[0]) / Math.PI + 1) * 6 + 0.25)) % colors.length]);
  const node = parent.group({ pos, scale: size });
  node.mesh(top, painted({ shine: 0.3, rim: 0.3 }));
  const basket = new Geometry().add(box(0.34, 0.26, 0.34, 0.04), { pos: [0, -1.75, 0], color: '#b0723c' });
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    basket.add(cylinder(0.012, 0.012, 0.55, 4), { pos: [x * 0.155, -1.4, z * 0.155], color: '#6b4a2a' });
  }
  node.mesh(basket, painted());
  return node;
}

/** The lit doorway or flag at the end of a level: an arch with a checked banner. */
export function finishArch(parent, pos, yaw, width = 3) {
  const arch = parent.group({ pos, rot: [0, yaw, 0] });
  for (const side of [-1, 1]) {
    arch.mesh(cylinder(0.13, 0.11, 2.6, 12), { color: '#fff4dc', shine: 0.5, rim: 0.2 }, { pos: [(side * width) / 2, 1.3, 0] });
    arch.mesh(sphere(0.2, 14), { color: '#ffc93c', shine: 0.9, mirror: 0.4 }, { pos: [(side * width) / 2, 2.72, 0] });
  }
  arch.mesh(plane(width, 0.62), { map: 'checks', uv: [2.5, 0.5], isDoubleSided: true, rim: 0 }, { pos: [0, 2.3, 0], rot: [Math.PI / 2, 0, 0] });
  return arch;
}

export { Node };
