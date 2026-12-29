/** Four dinosaur skeletons, each cut into the bones to find. They face +X and stand on Y = 0. */
import { Geometry, cone, curve, extrude, sphere, tube } from '../shared/geometry.js';
import { lerp, quat, v3 } from '../shared/math3d.js';

const IVORY = '#f6e7c6';
const SHADE = '#d8bd8c';
const HOLLOW = '#4a3526';
const HORN = '#c9a878';

// --- Bones ---------------------------------------------------------------------------

/** A long bone with a knob at each end. */
function longBone(from, to, radius) {
  const spots = [0, 0.05, 0.13, 0.3, 0.5, 0.7, 0.87, 0.95, 1];
  const wide = [1.05, 1.6, 1.45, 0.95, 0.85, 0.95, 1.4, 1.6, 1.05];
  return tube(spots.map((t) => v3.lerp(from, to, t)), (t) => radius * wide[Math.round(t * 8)], 9).paint(IVORY);
}

/** A row of back bones along a curve. `size(t)` and `fin(t)` give their thickness and height. */
function backbone(points, count, size, fin) {
  const path = curve(points, count * 2);
  const row = new Geometry();
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const [a, middle, b] = [path[i * 2], path[i * 2 + 1], path[i * 2 + 2]];
    const forward = v3.unit(v3.sub(b, a));
    const long = v3.distance(a, b);
    const turn = quat.look(forward);
    const radius = size(t);
    row.add(tube([-0.46, -0.3, 0, 0.3, 0.46].map((part) => [0, 0, part * long]), (part) => radius * (0.8 + Math.abs(part - 0.5) * 0.5), 8), { pos: middle, rot: turn, color: i % 2 ? IVORY : '#efdcb4' });
    const tall = fin(t);
    if (tall > 0.02) {
      row.add(extrude([[-long * 0.2, 0], [long * 0.26, 0], [long * 0.34, tall], [long * 0.06, tall]], radius * 0.42, 0.01), { pos: v3.along(middle, [0, 1, 0], radius * 0.6), color: SHADE });
      for (const side of [-1, 1]) row.add(cone(radius * 0.32, tall * 0.8 + radius, 6), { pos: v3.add(middle, [0, radius * 0.2, side * radius * 1.05]), rot: [side * 1.35, 0, 0], color: SHADE });
    }
  }
  return row;
}

/** Curved ribs on both sides, hanging below the backbone from `from` to `to`. */
function ribCage(from, to, count, width, depth, radius = 0.055) {
  const cage = new Geometry();
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const [x, y] = v3.lerp(from, to, t);
    const full = 0.62 + 0.38 * Math.sin(Math.PI * (0.18 + t * 0.74));
    const [w, d] = [width * full, depth * full];
    for (const side of [-1, 1]) {
      const path = curve([[x, y, side * 0.06], [x - 0.06, y + 0.02, side * w * 0.72], [x - 0.08, y - d * 0.42, side * w], [x + 0.02, y - d * 0.82, side * w * 0.72], [x + 0.14, y - d, side * w * 0.22]], 12);
      cage.add(tube(path, (part) => radius * (1.1 - part * 0.4), 7), { color: i % 2 ? IVORY : '#ecd8ae' });
    }
  }
  return cage;
}

/** One leg from the hip to the toes. `points` are the hip, the knee, the ankle and the ball of the foot. */
function leg(points, radius, toes = 3) {
  const [hip, knee, ankle, ball] = points;
  const limb = new Geometry().add(longBone(hip, knee, radius)).add(longBone(knee, ankle, radius * 0.76)).add(longBone(ankle, ball, radius * 0.72));
  limb.add(sphere(radius * 1.35, 10, 7), { pos: knee, color: SHADE });
  for (let i = 0; i < toes; i++) {
    const spread = (i - (toes - 1) / 2) * 0.42;
    const tip = v3.add(ball, [Math.cos(spread) * radius * 3.6, -ball[1] + radius * 0.5, Math.sin(spread) * radius * 3.6]);
    limb.add(tube([ball, v3.lerp(ball, tip, 0.55), tip], (t) => radius * (0.72 - t * 0.34), 7), { color: IVORY });
    limb.add(cone(radius * 0.42, radius * 1.2, 7), { pos: v3.add(tip, [Math.cos(spread) * radius * 0.4, 0, Math.sin(spread) * radius * 0.4]), rot: quat.between([0, 1, 0], v3.unit([Math.cos(spread), -0.25, Math.sin(spread)])), color: '#7b6047' });
  }
  return limb;
}

/** The same limb on both sides, the far one a small step ahead. */
function pair(points, apart, radius, { toes = 3, step = 0.5 } = {}) {
  const side = (z, ahead) => points.map(([x, y], i) => [x + ahead * (i / (points.length - 1)), y, z]);
  return new Geometry().add(leg(side(apart, 0), radius, toes)).add(leg(side(-apart, step), radius, toes));
}

/** Wide, flat hip bones. */
const hips = ([x, y], size, apart) => {
  const both = new Geometry();
  for (const side of [-1, 1]) {
    both.add(extrude([[-0.95, 0.05], [-0.5, -0.3], [-0.1, -0.22], [0.1, -0.95], [0.32, -0.9], [0.24, -0.2], [0.8, 0], [0.72, 0.5], [0, 0.66], [-0.7, 0.48]], 0.14, 0.04), { pos: [x, y, side * apart], scale: size, color: '#ecd8ae' });
  }
  return both;
};

/** A row of pointed teeth from `from` to `to`, up or down. */
function teeth(from, to, count, long, way, z) {
  const row = new Geometry();
  for (let i = 0; i < count; i++) {
    const size = long * (0.75 + ((i * 7) % 4) * 0.13);
    for (const side of [-1, 1]) {
      row.add(cone(long * 0.24, size, 6), { pos: v3.add(v3.lerp(from, to, i / Math.max(1, count - 1)), [0, (way * size) / 2, side * z]), rot: [way < 0 ? Math.PI : 0, 0, 0], color: '#fffaf0' });
    }
  }
  return row;
}

/** A head shape cut from its side view, narrower towards the nose. */
function headShape(outline, thick, long, narrow = 0.5) {
  return extrude(outline, thick, thick * 0.2).warp(([x, y, z]) => [x, y, z * lerp(1, narrow, Math.max(0, Math.min(1, x / long)))]).facet().paint(IVORY);
}

const holes = (list, z) => list.reduce((all, [x, y, r, tall = 1, near = z]) => {
  for (const side of [-1, 1]) all.add(sphere(r, 12, 8), { pos: [x, y, side * near], scale: [1, tall, 0.35], color: HOLLOW });
  return all;
}, new Geometry());

// --- The dinosaurs -------------------------------------------------------------------

/**
 * `parts` are in the order they are laid out. `shape()` builds a part in its place on the
 * skeleton, and `fact` is shown when a child has put it there.
 */
export const DINOSAURS = [
  {
    name: 'Tyrannosaurus rex',
    short: 'T. rex',
    meaning: 'Its name means “tyrant lizard king”.',
    lived: 'It lived about 67 million years ago, in North America.',
    wow: 'T. rex lived closer in time to you than to Stegosaurus!',
    parts: [
      {
        name: 'Skull', fact: 'T. rex could bite harder than almost any land animal that ever lived.',
        shape: () => new Geometry()
          .add(headShape([[-0.1, 0.02], [0.35, -0.06], [0.7, 0.06], [1.75, -0.02], [1.95, 0.18], [1.86, 0.5], [1.4, 0.72], [0.85, 0.8], [0.6, 0.98], [0.1, 0.92], [-0.18, 0.55]], 0.86, 1.95, 0.52))
          .add(holes([[0.42, 0.6, 0.17, 1.2, 0.41], [0.92, 0.42, 0.17, 0.9, 0.34], [0.08, 0.42, 0.13, 1.6, 0.43], [1.7, 0.4, 0.07, 0.8, 0.25]], 0.4))
          .add(teeth([0.8, 0.05, 0], [1.74, 0, 0], 8, 0.27, -1, 0.2)).at([2.35, 4.25, 0]),
      },
      {
        name: 'Jaw', fact: 'About 60 teeth! Some were as long as a banana.',
        shape: () => new Geometry()
          .add(headShape([[-0.1, 0], [0.1, -0.3], [0.7, -0.4], [1.55, -0.3], [1.74, -0.12], [1.6, -0.02], [0.75, -0.08], [0.35, 0.08], [0.05, 0.16]], 0.7, 1.75, 0.5))
          .add(holes([[0.42, -0.13, 0.09, 0.8, 0.3]], 0.3))
          .add(teeth([0.8, -0.1, 0], [1.56, -0.05, 0], 7, 0.2, 1, 0.16)).at([2.36, 3.92, 0], [0, 0, -0.2]),
      },
      {
        name: 'Neck', fact: 'A short, strong neck held up that heavy head.',
        shape: () => backbone([[1.35, 3.35, 0], [1.75, 3.7, 0], [2, 4.15, 0], [2.4, 4.6, 0]], 7, (t) => 0.2 - t * 0.03, () => 0.24),
      },
      {
        name: 'Ribs', fact: 'Ribs are a cage that keeps the heart and lungs safe. You have them too!',
        shape: () => new Geometry()
          .add(backbone([[-0.5, 3.25, 0], [0.4, 3.4, 0], [1.4, 3.35, 0]], 9, () => 0.19, () => 0.3))
          .add(ribCage([-0.2, 3.32, 0], [1.35, 3.3, 0], 8, 0.62, 1.35)),
      },
      {
        name: 'Arms', fact: 'T. rex’s arms were tiny, but as long as yours or longer, and very strong.',
        shape: () => {
          const arms = new Geometry();
          for (const side of [-1, 1]) {
            const [shoulder, elbow, wrist] = [[1.42, 2.55, side * 0.55], [1.25, 2.12, side * 0.6], [1.62, 1.92, side * 0.52]];
            arms.add(longBone([0.95, 3, side * 0.5], shoulder, 0.07)).add(longBone(shoulder, elbow, 0.075)).add(longBone(elbow, wrist, 0.06));
            for (const lean of [-0.12, 0.12]) arms.add(tube([wrist, v3.add(wrist, [0.16, -0.06, lean]), v3.add(wrist, [0.24, -0.22, lean])], (t) => 0.05 - t * 0.035, 7), { color: IVORY });
          }
          return arms;
        },
      },
      {
        name: 'Legs', fact: 'T. rex walked on its two huge back legs, a bit like a giant bird.',
        shape: () => new Geometry().add(hips([-0.5, 3.05], 0.95, 0.28)).add(pair([[-0.45, 2.95], [0.05, 1.85], [-0.62, 0.95], [-0.32, 0.22]], 0.55, 0.15, { step: 0.55 })),
      },
      {
        name: 'Tail', fact: 'The long tail balanced the big head, like a see-saw.',
        shape: () => backbone([[-0.6, 3.25, 0], [-1.8, 3.1, 0], [-3, 3.15, 0], [-4.4, 3.5, 0]], 17, (t) => 0.19 * (1 - t * 0.82), (t) => 0.3 * (1 - t)),
      },
    ],
  },
  {
    name: 'Triceratops',
    short: 'Triceratops',
    meaning: 'Its name means “three-horned face”.',
    lived: 'It lived about 67 million years ago, next door to T. rex.',
    wow: 'Its skull could be longer than a grown-up is tall!',
    parts: [
      {
        name: 'Skull', fact: 'A beak like a parrot’s snipped off tough leaves.',
        shape: () => new Geometry()
          .add(headShape([[-0.35, 0.05], [0.2, -0.32], [0.95, -0.45], [1.45, -0.62], [1.7, -0.42], [1.55, -0.05], [1.05, 0.22], [0.55, 0.5], [0, 0.72], [-0.4, 0.6]], 0.85, 1.7, 0.32))
          .add(holes([[0.42, 0.2, 0.15, 1.1, 0.36], [1.18, -0.12, 0.13, 0.8, 0.24]], 0.36)).at([2.5, 2.3, 0]),
      },
      {
        name: 'Horns', fact: 'The horns above its eyes could grow about one metre long.',
        shape: () => {
          const horns = new Geometry();
          for (const side of [-1, 1]) horns.add(tube(curve([[2.8, 2.86, side * 0.3], [3.15, 3.3, side * 0.42], [3.75, 3.62, side * 0.44]], 10), (t) => 0.15 * (1 - t) + 0.012, 10), { color: HORN });
          return horns.add(tube(curve([[3.75, 2.32, 0], [3.92, 2.52, 0], [4.02, 2.78, 0]], 6), (t) => 0.13 * (1 - t) + 0.012, 10), { color: HORN });
        },
      },
      {
        name: 'Frill', fact: 'The big frill was solid bone. It may have been for showing off!',
        shape: () => {
          const frill = new Geometry();
          const edge = Array.from({ length: 15 }, (_, i) => {
            const angle = -0.35 + (i / 14) * (Math.PI + 0.7);
            return [Math.cos(angle) * 1.08, Math.sin(angle) * 1.12];
          });
          frill.add(extrude(edge, 0.14, 0.05).paint('#eedbb2'));
          for (const [x, y] of edge) frill.add(cone(0.13, 0.24, 7), { pos: [x * 1.04, y * 1.04, 0], rot: [0, 0, Math.atan2(y, x) - Math.PI / 2], color: SHADE });
          for (const side of [-1, 1]) frill.add(sphere(0.22, 12, 8), { pos: [side * 0.45, 0.5, 0], scale: [1, 1.3, 0.42], color: '#cfae78' });
          return new Geometry().add(frill, { pos: [2.24, 2.75, 0], rot: quat.mul(quat.axis([0, 0, 1], 0.5), quat.axis([0, 1, 0], Math.PI / 2)) });
        },
      },
      {
        name: 'Ribs', fact: 'A big round belly gave plenty of room for digesting plants.',
        shape: () => new Geometry()
          .add(backbone([[-1.6, 2.5, 0], [-0.4, 2.8, 0], [0.9, 2.6, 0], [2, 2.3, 0]], 14, () => 0.18, () => 0.26))
          .add(ribCage([-1, 2.66, 0], [1.15, 2.5, 0], 9, 0.95, 1.6, 0.06)),
      },
      {
        name: 'Front legs', fact: 'Strong front legs held up one of the heaviest heads of any land animal.',
        shape: () => new Geometry()
          .add(longBone([0.75, 2.6, 0.72], [1.3, 1.85, 0.8], 0.12)).add(longBone([0.75, 2.6, -0.72], [1.3, 1.85, -0.8], 0.12))
          .add(pair([[1.3, 1.85], [1.05, 1.1], [1.25, 0.42], [1.32, 0.18]], 0.8, 0.13, { toes: 4, step: 0.35 })),
      },
      {
        name: 'Back legs', fact: 'Triceratops walked on four legs, and weighed as much as an elephant.',
        shape: () => new Geometry().add(hips([-1.5, 2.45], 0.95, 0.35)).add(pair([[-1.45, 2.35], [-1.15, 1.4], [-1.55, 0.55], [-1.42, 0.18]], 0.68, 0.16, { toes: 4, step: -0.35 })),
      },
      {
        name: 'Tail', fact: 'Its tail was short, because it did not need one to balance.',
        shape: () => backbone([[-1.7, 2.45, 0], [-2.5, 2.15, 0], [-3.2, 1.65, 0], [-3.9, 1.25, 0]], 13, (t) => 0.18 * (1 - t * 0.8), (t) => 0.24 * (1 - t)),
      },
    ],
  },
  {
    name: 'Stegosaurus',
    short: 'Stegosaurus',
    meaning: 'Its name means “roof lizard”.',
    lived: 'It lived about 150 million years ago, long before T. rex.',
    wow: 'It was nearly as long as a bus, but its brain was as small as a lime!',
    parts: [
      {
        name: 'Skull', fact: 'Such a small head! It nibbled ferns close to the ground.',
        shape: () => new Geometry()
          .add(headShape([[-0.1, 0], [0.2, -0.16], [0.95, -0.2], [1.1, -0.08], [1.02, 0.12], [0.5, 0.34], [0.1, 0.4], [-0.15, 0.25]], 0.4, 1.1, 0.42))
          .add(holes([[0.32, 0.14, 0.085, 1, 0.17], [0.84, 0.02, 0.05, 0.9, 0.11]], 0.17)).at([3, 1.45, 0], [0, 0, -0.18]),
      },
      {
        name: 'Neck', fact: 'Little bony lumps under its throat worked like armour.',
        shape: () => backbone([[1.55, 1.95, 0], [2.1, 1.8, 0], [2.6, 1.7, 0], [3, 1.62, 0]], 8, (t) => 0.14 - t * 0.04, () => 0.12),
      },
      {
        name: 'Ribs', fact: 'Its back made a tall arch, highest over the hips.',
        shape: () => new Geometry()
          .add(backbone([[-1.2, 2.95, 0], [-0.2, 2.98, 0], [0.8, 2.55, 0], [1.6, 1.95, 0]], 13, () => 0.16, () => 0.18))
          .add(ribCage([-0.7, 2.9, 0], [1.2, 2.2, 0], 9, 0.72, 1.45)),
      },
      {
        name: 'Plates', fact: 'The plates may have changed colour, or helped it warm up in the sun.',
        shape: () => {
          const plates = new Geometry();
          const back = curve([[2.3, 2, 0], [1.2, 2.55, 0], [0.1, 3.22, 0], [-1.1, 3.28, 0], [-2.3, 2.6, 0], [-3.2, 2.1, 0]], 40);
          for (let i = 0; i < 10; i++) {
            const at = Math.round(1 + i * 4.1);
            const [x, y] = back[at];
            const size = 0.42 + 0.72 * Math.sin(Math.PI * ((i + 0.8) / 10.6));
            const [ahead, behind] = [back[Math.max(0, at - 2)], back[Math.min(40, at + 2)]];
            const plate = extrude([[-0.2, 0], [0.2, 0], [0.5, 0.42], [0.28, 0.86], [-0.02, 1.16], [-0.36, 0.8], [-0.48, 0.38]], 0.11, 0.045);
            plate.paintBy(([, py]) => v3.lerp([0.85, 0.52, 0.32], [1, 0.86, 0.62], py));
            plates.add(plate, { pos: [x, y, i % 2 ? 0.16 : -0.16], rot: [i % 2 ? 0.16 : -0.16, 0, Math.atan2(ahead[1] - behind[1], ahead[0] - behind[0])], scale: [size, size, 1] });
          }
          return plates;
        },
      },
      {
        name: 'Front legs', fact: 'Its front legs were much shorter than its back legs.',
        shape: () => pair([[1.15, 1.85], [0.9, 1.12], [1.15, 0.42], [1.22, 0.16]], 0.6, 0.11, { toes: 4, step: 0.3 }),
      },
      {
        name: 'Back legs', fact: 'With such long back legs, it could not run very fast.',
        shape: () => new Geometry().add(hips([-1.1, 2.75], 0.9, 0.3)).add(pair([[-1.05, 2.65], [-0.75, 1.55], [-1.1, 0.55], [-0.98, 0.18]], 0.58, 0.14, { step: -0.4 })),
      },
      {
        name: 'Tail spikes', fact: 'Four sharp spikes made a tail that nobody wanted to bump into!',
        shape: () => {
          const tail = backbone([[-1.3, 2.9, 0], [-2.3, 2.25, 0], [-3.3, 1.7, 0], [-4.3, 1.6, 0]], 15, (t) => 0.16 * (1 - t * 0.7), (t) => 0.2 * (1 - t));
          for (const [x, y] of [[-3.65, 1.66], [-4.1, 1.62]]) {
            for (const side of [-1, 1]) tail.add(tube(curve([[x, y, side * 0.05], [x - 0.22, y + 0.3, side * 0.42], [x - 0.6, y + 0.5, side * 0.78]], 8), (t) => 0.085 * (1 - t) + 0.01, 8), { color: HORN });
          }
          return tail;
        },
      },
    ],
  },
  {
    name: 'Brachiosaurus',
    short: 'Brachiosaurus',
    meaning: 'Its name means “arm lizard”.',
    lived: 'It lived about 150 million years ago, in forests of tall trees.',
    wow: 'It could have looked in through a window on the fourth floor!',
    parts: [
      {
        name: 'Skull', fact: 'It swallowed leaves whole, without chewing them at all.',
        shape: () => new Geometry()
          .add(headShape([[-0.1, 0], [0.18, -0.12], [0.85, -0.2], [1, -0.06], [0.88, 0.12], [0.55, 0.2], [0.42, 0.5], [0.1, 0.52], [-0.15, 0.28]], 0.42, 1, 0.55))
          .add(holes([[0.16, 0.2, 0.08, 1.1, 0.19], [0.36, 0.34, 0.07, 1, 0.17]], 0.18))
          .add(teeth([0.45, -0.14, 0], [0.86, -0.18, 0], 5, 0.1, -1, 0.1)).at([3.35, 6.35, 0], [0, 0, -0.15]),
      },
      {
        name: 'Neck', fact: 'The neck had only 13 bones, but some were longer than your arm!',
        shape: () => backbone([[1.35, 3.45, 0], [2.2, 4.3, 0], [2.75, 5.4, 0], [3.35, 6.5, 0]], 13, (t) => 0.2 - t * 0.09, (t) => 0.2 - t * 0.1),
      },
      {
        name: 'Ribs', fact: 'Its longest ribs were taller than a grown-up.',
        shape: () => new Geometry()
          .add(backbone([[-1.4, 2.75, 0], [-0.3, 3.05, 0], [0.7, 3.3, 0], [1.45, 3.5, 0]], 11, () => 0.2, () => 0.26))
          .add(ribCage([-0.9, 2.86, 0], [1.15, 3.32, 0], 9, 0.85, 1.65, 0.065)),
      },
      {
        name: 'Shoulders', fact: 'Shoulder blades joined the giant front legs to the body.',
        shape: () => {
          const blades = new Geometry();
          for (const side of [-1, 1]) {
            blades.add(extrude([[-0.2, -0.5], [0.24, -0.42], [0.2, 0.1], [0.34, 0.95], [0, 1.1], [-0.3, 0.98], [-0.12, 0.1]], 0.13, 0.04), { pos: [1.05, 2.75, side * 0.92], rot: [side * -0.12, 0, 0.5], color: '#ecd8ae' });
          }
          return blades;
        },
      },
      {
        name: 'Front legs', fact: 'Its front legs were longer than its back legs, like a giraffe’s.',
        shape: () => pair([[1.3, 2.5], [1.08, 1.4], [1.28, 0.45], [1.34, 0.18]], 0.82, 0.16, { toes: 4, step: 0.4 }),
      },
      {
        name: 'Back legs', fact: 'Legs like tree trunks carried as much weight as several elephants.',
        shape: () => new Geometry().add(hips([-1.3, 2.55], 0.9, 0.36)).add(pair([[-1.25, 2.4], [-0.98, 1.35], [-1.3, 0.5], [-1.2, 0.18]], 0.68, 0.17, { toes: 4, step: -0.4 })),
      },
      {
        name: 'Tail', fact: 'Many of its bones were full of air pockets, which made them light.',
        shape: () => backbone([[-1.5, 2.7, 0], [-2.4, 2.2, 0], [-3.3, 1.75, 0], [-4.3, 1.6, 0]], 16, (t) => 0.19 * (1 - t * 0.8), (t) => 0.22 * (1 - t)),
      },
    ],
  },
];
