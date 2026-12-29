/**
 * Solid shapes and how to unfold them. Plain mathematics with no drawing in it.
 *
 * A solid is a list of corners and a list of faces, each going round counter-clockwise as seen from
 * outside. Every face except the first is hinged to a parent face along the edge they share, and
 * unfolding turns it round that hinge until it lies flat with its parent.
 */
import {
  TAU, cross, dot, identity, multiply, normalize, rotationAbout, scale, sub, transformPoint, add,
} from '../shared/math3d.js';

const middleOf = (points) => scale(points.reduce(add), 1 / points.length);
const sharedEdge = (a, b) => {
  for (let i = 0; i < a.length; i++) {
    const [from, to] = [a[i], a[(i + 1) % a.length]];
    const j = b.indexOf(to);
    if (j >= 0 && b[(j + 1) % b.length] === from) return [from, to];
  }
  return null;
};

function makeSolid({ corners, faces, hinges = null, ...info }) {
  const center = middleOf(corners);
  // Faces may be listed either way round, so turn the ones that point inwards.
  const rings = faces.map((face) => {
    const [a, b, c] = face.map((i) => corners[i]);
    const isInward = dot(cross(sub(b, a), sub(c, a)), sub(a, center)) < 0;
    return isInward ? [...face].reverse() : face;
  });
  const normals = rings.map((face) => {
    const [a, b, c] = face.map((i) => corners[i]);
    return normalize(cross(sub(b, a), sub(c, a)));
  });
  const parents = [null];
  if (hinges) hinges.forEach((parent, i) => (parents[i] = parent));
  else {
    // Spreads out from the first face, one ring of neighbors after another.
    const queue = [0];
    const seen = new Set([0]);
    while (queue.length > 0) {
      const at = queue.shift();
      rings.forEach((ring, i) => {
        if (seen.has(i) || !sharedEdge(rings[at], ring)) return;
        seen.add(i);
        parents[i] = at;
        queue.push(i);
      });
    }
  }
  const order = [];
  const place = (i) => {
    if (order.includes(i)) return;
    if (parents[i] !== null) place(parents[i]);
    order.push(i);
  };
  rings.forEach((_, i) => place(i));
  const folds = rings.map((ring, i) => {
    if (parents[i] === null) return null;
    const [from, to] = sharedEdge(rings[parents[i]], ring).map((k) => corners[k]);
    const axis = normalize(sub(to, from));
    const [n, parent] = [normals[i], normals[parents[i]]];
    return { point: from, axis, angle: Math.atan2(dot(cross(n, parent), axis), dot(n, parent)) };
  });
  const edges = [];
  for (const ring of rings) {
    ring.forEach((from, k) => {
      const to = ring[(k + 1) % ring.length];
      if (!edges.some(([a, b]) => (a === from && b === to) || (a === to && b === from))) edges.push([from, to]);
    });
  }
  return { corners, faces: rings, normals, parents, order, folds, edges, counts: { V: corners.length, E: edges.length, F: rings.length }, ...info };
}

/** One matrix for each face. `amount` is 0 for flat and 1 for a closed solid. */
export function foldMatrices({ faces, parents, order, folds }, amount) {
  const matrices = new Array(faces.length);
  for (const i of order) {
    if (parents[i] === null) {
      matrices[i] = identity();
      continue;
    }
    const { point, axis, angle } = folds[i];
    matrices[i] = multiply(matrices[parents[i]], rotationAbout(point, axis, angle * (1 - amount)));
  }
  return matrices;
}

export const facePoints = (solid, matrices, i) => solid.faces[i].map((k) => transformPoint(matrices[i], solid.corners[k]));

// --- The shapes ---------------------------------------------------------------------------

/** A prism or a cylinder. With `isLying`, the first face is a side, and the rest unroll from it. */
function prism(sides, radius, height, info, isLying = false) {
  const at = (i, y) => {
    const angle = ((i + 0.5) / sides) * TAU;
    return [Math.sin(angle) * radius, y, Math.cos(angle) * radius];
  };
  const corners = [];
  for (const y of [0, height]) for (let i = 0; i < sides; i++) corners.push(at(i, y));
  const loop = Array.from({ length: sides }, (_, i) => i);
  const side = (i) => [i, (i + 1) % sides, sides + ((i + 1) % sides), sides + i];
  if (!isLying) {
    return makeSolid({
      corners, faces: [loop, ...loop.map(side), loop.map((i) => i + sides)], hinges: [null, ...loop.map(() => 0), 1], ...info,
    });
  }
  // Half of the sides unroll to the left of the first one and half to the right.
  const half = Math.floor(sides / 2);
  const faces = [...loop.map(side), loop, loop.map((i) => i + sides)];
  const hinges = loop.map((i) => (i === 0 ? null : i <= half ? i - 1 : (i + 1) % sides));
  return makeSolid({ corners, faces, hinges: [...hinges, 0, 0], ...info });
}

const box = 1.7;
export const SOLIDS = [
  prism(4, box / Math.SQRT2, box, {
    id: 'cube', name: 'Cube', mark: '🎲', faceNames: '6 squares',
    seen: 'Dice, sugar lumps and moving boxes.', fact: 'There are exactly 11 different nets that fold into a cube.',
  }),
  makeSolid({
    id: 'tetrahedron', name: 'Tetrahedron', mark: '🔺', faceNames: '4 triangles',
    corners: [[0, 0, 1.3], [1.126, 0, -0.65], [-1.126, 0, -0.65], [0, 1.838, 0]],
    faces: [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]],
    seen: 'Some tea bags and juice cartons.', fact: 'It is the solid with the fewest faces. You cannot close a shape with only three flat sides.',
  }),
  makeSolid({
    id: 'pyramid', name: 'Square pyramid', mark: '⛺', faceNames: '1 square and 4 triangles',
    corners: [[-0.95, 0, 0.95], [0.95, 0, 0.95], [0.95, 0, -0.95], [-0.95, 0, -0.95], [0, 1.6, 0]],
    faces: [[0, 3, 2, 1], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]],
    seen: 'The Great Pyramid of Giza.', fact: 'The Great Pyramid was the tallest building in the world for more than 3,800 years.',
  }),
  makeSolid({
    id: 'octahedron', name: 'Octahedron', mark: '💎', faceNames: '8 triangles',
    corners: (() => {
      // Standing on one of its faces.
      const r = 1.1;
      const h = r * Math.SQRT2;
      const ring = (turn, y) => [0, 1, 2].map((i) => [Math.sin(((i + turn) / 3) * TAU) * r, y, Math.cos(((i + turn) / 3) * TAU) * r]);
      return [...ring(0, 0), ...ring(0.5, h)];
    })(),
    faces: [[0, 1, 2], [0, 1, 3], [1, 2, 4], [2, 0, 5], [3, 4, 1], [4, 5, 2], [5, 3, 0], [3, 4, 5]],
    seen: 'Diamond crystals and eight-sided dice.', fact: 'Join up the middles of a cube’s six faces and you get an octahedron.',
  }),
  prism(3, 1.15, 1.9, {
    id: 'triangular-prism', name: 'Triangular prism', mark: '🍫', faceNames: '2 triangles and 3 rectangles',
    seen: 'Tents, roofs and some chocolate bars.', fact: 'A glass triangular prism splits white light into a rainbow.',
  }),
  prism(6, 1.02, 1.6, {
    id: 'hexagonal-prism', name: 'Hexagonal prism', mark: '🐝', faceNames: '2 hexagons and 6 rectangles',
    seen: 'Honeycomb cells, pencils and nuts for bolts.', fact: 'Bees build hexagons because they fit together with no gaps and use very little wax.',
  }),
  prism(40, 0.72, 1.9, {
    id: 'cylinder', name: 'Cylinder', mark: '🥫', faceNames: '2 circles and 1 curved surface', isRound: true,
    seen: 'Cans, drums and rolls of paper.', fact: 'Unroll the label of a can and it is a rectangle, exactly as long as the distance round the can.',
  }, true),
];

// --- Net detective ----------------------------------------------------------------------------

/** Six squares on a grid. Some fold into a cube, and some leave a hole. */
export const PUZZLES = [
  ['.X.', 'XXX', '.X.', '.X.'],
  ['XXX', 'XXX'],
  ['X..', 'XXX', '..X', '..X'],
  ['XX..', '.XX.', '..XX'],
  ['XXXX', 'X..X'],
  ['XXX..', '..XXX'],
  ['XXXXX', '..X..'],
  ['X...', 'XXXX', '..X.'],
  ['XX.', '.XX', '.XX'],
  ['XXXX', 'XX..'],
  ['X..', 'XXX', '.X.', '.X.'],
];

/** Turns a drawing of six squares into something `foldMatrices` can fold up into a cube. */
export function puzzleSolid(rows, side = 1.1) {
  const cells = rows.flatMap((row, z) => [...row].flatMap((mark, x) => (mark === 'X' ? [[x, z]] : [])));
  // Starts from the square with the most neighbors, so the net folds up around it.
  const isNext = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;
  const neighbors = (cell) => cells.filter((other) => isNext(cell, other)).length;
  cells.sort((a, b) => neighbors(b) - neighbors(a));
  const [ox, oz] = cells[0];
  const corners = [];
  const faces = cells.map(([x, z]) => {
    const start = corners.length;
    for (const [dx, dz] of [[-0.5, 0.5], [-0.5, -0.5], [0.5, -0.5], [0.5, 0.5]]) corners.push([(x - ox + dx) * side, 0, (z - oz + dz) * side]);
    return [start, start + 1, start + 2, start + 3];
  });
  const parents = [null];
  const order = [0];
  const folds = [null];
  for (const at of order) {
    cells.forEach((cell, i) => {
      if (order.includes(i) || !isNext(cells[at], cell)) return;
      const [dx, dz] = [cell[0] - cells[at][0], cell[1] - cells[at][1]];
      const from = [(cells[at][0] - ox + dx / 2) * side, 0, (cells[at][1] - oz + dz / 2) * side];
      parents[i] = at;
      // A quarter turn upwards.
      folds[i] = { point: from, axis: normalize([dz, 0, -dx]), up: -Math.PI / 2 };
      order.push(i);
    });
  }
  const normals = faces.map(() => [0, -1, 0]);
  return { corners, faces, normals, parents, order, folds, edges: [], isPuzzle: true };
}

export function foldPuzzle({ faces, parents, order, folds }, amount) {
  const matrices = new Array(faces.length);
  for (const i of order) {
    matrices[i] = parents[i] === null
      ? identity()
      : multiply(matrices[parents[i]], rotationAbout(folds[i].point, folds[i].axis, folds[i].up * amount));
  }
  return matrices;
}

/** A net makes a cube when no two of its squares end up in the same place. */
export function makesCube(rows) {
  const solid = puzzleSolid(rows);
  const matrices = foldPuzzle(solid, 1);
  const places = solid.faces.map((_, i) => middleOf(facePoints(solid, matrices, i)).map((part) => Math.round(part * 100) / 100 + 0).join());
  return solid.faces.length === 6 && new Set(places).size === 6;
}
