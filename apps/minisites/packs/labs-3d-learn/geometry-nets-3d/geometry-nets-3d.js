import {
  Geometry, Lines, Mesh, Node, add, addScaled, alignY, clamp, computed, cylinder, fbm, mix, normalize, path, rgb, scale, shade, sheet, sphere, sub,
  transformPoint,
} from '../shared/engine3d.js';
import { button, choices, el, slider, startLab } from '../shared/kidnet-lab3d.js';
import { PUZZLES, SOLIDS, foldMatrices, foldPuzzle, makesCube, puzzleSolid } from './solids.js';

const FACE_COLORS = ['#ff7a59', '#ffb938', '#4cc38a', '#3fa7e8', '#8d7bf0', '#f27bb1', '#38c5c0', '#c5d64a'];
const THICK = 0.035;
const KINDS = { F: ['faces', 'face'], E: ['edges', 'edge'], V: ['corners', 'corner'] };

let solid = SOLIDS[0];
let fold = 1;
let counting = null;
let isDetective = false;

const lab = startLab({
  slug: 'geometry-nets-3d', wing: 'learn', title: '3D Geometry & Folding Nets', look: 'day', mood: 'calm',
  helpText: 'Drag to turn · Slide to fold',
  stage: {
    camera: { yaw: 0.6, pitch: 0.62, distance: 7.6, minDistance: 3, maxDistance: 16, minPitch: 0.05, target: [0, 0.75, 0] },
    world: {
      sky: { top: '#a9dbe3', middle: '#d8efee', bottom: '#f3ead6' },
      light: { position: [4, 9, 5], color: '#fff4df', strength: 1.35, ambient: 0.5, sky: '#e4f3ff', ground: '#c9b99a' },
      shadow: { center: [0, 0.8, 0], radius: 5.2, detail: 2048 },
      fog: { color: '#dcece8', density: 0.028 },
    },
  },
  missions: [
    {
      ask: 'Unfold the cube until it is completely flat.',
      hints: ['Use the “Fold” slider, or press “Unfold”.', 'Slide it all the way to the left.'],
      on: { fold: ([id, amount]) => id === 'cube' && amount < 0.03 },
      done: 'A flat shape that folds up into a solid is called a net. This net is a cross made of 6 squares.',
    },
    {
      ask: 'Count the corners of the cube. Tap every one!',
      hints: ['Press “Corners” under “Touch and count”.', 'Turn the cube round to find the ones at the back and the bottom.'],
      on: { counted: ([id, kind]) => id === 'cube' && kind === 'V' },
      done: 'Eight corners! In mathematics a corner is called a vertex, and two or more are vertices.',
    },
    {
      ask: 'Find the shape with exactly 2 triangles and 3 rectangles.',
      hints: ['It looks like a tent or a slice of cheese.', 'Try the triangular prism.'],
      on: { shape: (id) => id === 'triangular-prism' || 'Good guess! Unfold it and check: are there 2 triangles and 3 rectangles?' },
      done: 'The triangular prism. A prism has the same shape at both ends and rectangles in between.',
    },
    {
      ask: 'Use Euler’s formula: count the vertices, edges and faces of any solid.',
      hints: ['Type your counts under “Euler’s formula”, then press “Check”.', 'The tetrahedron is quick: 4 vertices, 6 edges and 4 faces.'],
      on: { euler: () => true },
      done: 'V − E + F = 2. Leonhard Euler noticed this around 1750, and it works for every solid with flat faces and no holes.',
    },
    {
      ask: 'Now try Euler’s formula on a shape with 8 faces.',
      hints: ['Two of our shapes have 8 faces: one is a gem, and one is a honeycomb cell.', 'Octahedron: 6 − 12 + 8. Hexagonal prism: 12 − 18 + 8.'],
      on: { euler: (id) => ['octahedron', 'hexagonal-prism'].includes(id) || 'That one works too! But we are looking for a shape with 8 faces.' },
      done: 'Still 2! The numbers changed, but the answer did not.',
    },
    {
      ask: 'Unroll the cylinder. What shape does its curved side turn into?',
      choices: ['A circle', 'A rectangle', 'A triangle'],
      answer: 1,
      wrong: { 0: 'The circles are its ends. Look at the part in between.', 2: 'Choose the cylinder and unfold it to see.' },
      hints: ['Choose the cylinder and press “Unfold”.'],
      done: 'A rectangle! Its long side is the distance round the circle: the width of the can times pi.',
    },
    {
      ask: 'Be a net detective: solve 3 cube puzzles.',
      hints: ['Press “Net detective”.', 'Imagine one square as the floor and fold the others up. Would two land in the same place?'],
      on: { solved: (count) => count >= 3 },
      done: 'Case closed! Of all 35 ways to join six squares, only 11 can fold into a cube.',
    },
  ],
});
const { stage, audio } = lab;

// --- The table ----------------------------------------------------------------------------

{
  const mat = computed(512, 512, (u, v) => {
    const line = (value, count, width) => Math.min((value * count) % 1, 1 - ((value * count) % 1)) < width;
    const isBold = line(u, 4, 0.006) || line(v, 4, 0.006);
    const isThin = line(u, 20, 0.018) || line(v, 20, 0.018);
    const grain = 0.94 + fbm(u * 40, v * 40, 2, 3) * 0.1;
    return (isBold ? [0.55, 0.8, 0.73] : isThin ? [0.33, 0.62, 0.55] : [0.21, 0.5, 0.45]).map((part) => part * grain);
  }, { softWidth: 6 });
  const table = stage.add(new Mesh(sheet(60, 60, 12, 12), { color: '#ecdcbd', rough: 0.95, shine: 0.2 }, { position: [0, -0.07, 0], order: -3 }));
  const board = stage.add(new Mesh(sheet(13, 13, 14, 14), { ...(stage.isSoft ? { color: '#36806f' } : { map: mat }), rough: 0.8, shine: 0.5 }, { position: [0, -0.03, 0], order: -2 }));
  if (stage.isSoft) {
    // One color a triangle is too coarse for a grid, so here the grid is drawn as real lines.
    const rules = Array.from({ length: 21 }, (_, i) => {
      const at = (i / 20 - 0.5) * 13;
      const look = i % 5 === 0 ? { color: '#a5dccb', opacity: 0.8 } : { color: '#7dbfab', opacity: 0.45 };
      return [{ from: [at, -0.03, -6.5], to: [at, -0.03, 6.5], ...look }, { from: [-6.5, -0.03, at], to: [6.5, -0.03, at], ...look }];
    });
    stage.add(new Lines(rules.flat(), { width: 1.4, order: -1 }));
  }
  table.isPickable = board.isPickable = false;
}

// --- The model ------------------------------------------------------------------------------

const model = stage.add(new Node());
let parts = [];
let edgeParts = [];
let cornerParts = [];
const marks = new Set();

/** A thin colored tile for one face, with its outside on the outside. */
function tile(points, normal) {
  const positions = [];
  const normals = [];
  const indices = [];
  const sheetOf = (offset, n, isFlipped) => {
    const start = positions.length / 3;
    for (const point of points) {
      positions.push(...addScaled(point, normal, offset));
      normals.push(...n);
    }
    for (let i = 1; i + 1 < points.length; i++) indices.push(start, start + (isFlipped ? i + 1 : i), start + (isFlipped ? i : i + 1));
  };
  sheetOf(0, normal, false);
  sheetOf(-THICK, scale(normal, -1), true);
  points.forEach((from, i) => {
    const to = points[(i + 1) % points.length];
    const along = normalize(sub(to, from));
    const out = [along[1] * normal[2] - along[2] * normal[1], along[2] * normal[0] - along[0] * normal[2], along[0] * normal[1] - along[1] * normal[0]];
    const start = positions.length / 3;
    positions.push(...from, ...addScaled(from, normal, -THICK), ...addScaled(to, normal, -THICK), ...to);
    for (let k = 0; k < 4; k++) normals.push(...out);
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  });
  return new Geometry({ positions, normals, indices });
}

const isSide = (i) => solid.isRound && i < 40;
const colorOf = (i) => (solid.isRound ? (isSide(i) ? FACE_COLORS[3] : FACE_COLORS[0]) : FACE_COLORS[i % FACE_COLORS.length]);

function build(next) {
  solid = next;
  model.clear();
  parts = solid.faces.map((face, i) => {
    const points = face.map((k) => solid.corners[k]);
    const holder = new Node();
    const mesh = new Mesh(tile(points, solid.normals[i]), { color: colorOf(i), rough: 0.42, rim: 0.12 });
    mesh.tap = { kind: 'F', index: isSide(i) ? 0 : i };
    const outline = new Lines([], { width: 3 });
    if (!solid.isRound) {
      outline.set([0.002, -THICK - 0.002].flatMap((offset) => path(points.map((point) => addScaled(point, solid.normals[i], offset)), { color: shade(colorOf(i), 0.5) }, true)));
    }
    holder.add(mesh, outline);
    model.add(holder);
    return { holder, mesh };
  });
  if (solid.isRound) {
    // Neighbors share their shading, so the side looks round and not like a fifty-pence piece.
    for (let i = 0; i < 40; i++) {
      const { geometry } = parts[i].mesh;
      const face = solid.faces[i];
      face.forEach((k, j) => {
        const [x, , z] = solid.corners[k];
        geometry.normals.splice(j * 3, 3, ...normalize([x, 0, z]));
      });
      geometry.touch();
    }
  }
  const edges = solid.isPuzzle || solid.isRound ? [] : solid.edges;
  edgeParts = edges.map(([a, b], index) => {
    const bar = new Mesh(cylinder(1, 1, 1, 10), { color: '#24404a', rough: 0.35 });
    bar.matrix = alignY(solid.corners[a], solid.corners[b], 0.034);
    bar.tap = { kind: 'E', index };
    model.add(bar);
    return bar;
  });
  cornerParts = (solid.isPuzzle || solid.isRound ? [] : solid.corners).map((position, index) => {
    const ball = new Mesh(sphere(0.085, 18, 12), { color: '#24404a', rough: 0.25 }, { position });
    ball.tap = { kind: 'V', index };
    model.add(ball);
    return ball;
  });
  clearMarks();
  foldTo(fold);
}

const matricesAt = (amount) => (solid.isPuzzle ? foldPuzzle(solid, amount) : foldMatrices(solid, amount));

function foldTo(amount) {
  fold = amount;
  const matrices = matricesAt(amount);
  let low = Infinity;
  const middle = [[Infinity, -Infinity], [Infinity, -Infinity], [Infinity, -Infinity]];
  // The cylinder unrolls lying down and stands up as it closes.
  const lean = solid.isRound ? smoothStep(amount) : 0;
  const [c, s] = [Math.cos((1 - lean) * Math.PI / 2), Math.sin((1 - lean) * Math.PI / 2)];
  // Its first side faces the front, so tipping it backwards lays that side on the table.
  const pose = solid.isRound ? new Float32Array([1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1]) : null;
  solid.faces.forEach((face, i) => {
    for (const k of face) {
      let at = transformPoint(matrices[i], solid.corners[k]);
      if (pose) at = transformPoint(pose, at);
      low = Math.min(low, at[1]);
      for (const axis of [0, 1, 2]) {
        middle[axis][0] = Math.min(middle[axis][0], at[axis]);
        middle[axis][1] = Math.max(middle[axis][1], at[axis]);
      }
    }
  });
  matrices.forEach((matrix, i) => (parts[i].holder.matrix = matrix));
  const offset = [-(middle[0][0] + middle[0][1]) / 2, -low + 0.005, -(middle[2][0] + middle[2][1]) / 2];
  if (pose) {
    pose.set(offset, 12);
    model.matrix = pose;
  } else {
    model.matrix = null;
    model.position = offset;
  }
  const isClosed = amount > 0.985;
  for (const part of [...edgeParts, ...cornerParts]) part.visible = isClosed;
  foldSlider.set(Math.round(amount * 100));
  foldButton.querySelector('span').textContent = amount > 0.5 ? 'Unfold' : 'Fold up';
}
const smoothStep = (t) => t * t * (3 - 2 * t);

let foldRun = 0;
function animateFold(to, seconds = 2.2) {
  const from = fold;
  const run = ++foldRun;
  audio.play('whoosh');
  return stage.tween(seconds, (t) => {
    if (run === foldRun) foldTo(mix(from, to, t));
  }).then(() => {
    if (run !== foldRun) return;
    audio.play('snap');
    lab.signal('fold', [solid.id, fold]);
  });
}

// --- Touch and count ------------------------------------------------------------------------------

const countText = el('p', { role: 'status', class: 'count-text' });
const totalOf = (kind) => (solid.isRound ? { F: 3, E: 2, V: 0 }[kind] : solid.counts[kind]);

function clearMarks() {
  marks.clear();
  paint();
}

function paint() {
  solid.faces.forEach((_, i) => {
    const mesh = parts[i]?.mesh;
    if (!mesh) return;
    const isMarked = counting === 'F' && marks.has(isSide(i) ? 0 : i);
    mesh.material.color = counting && !isMarked ? shade(colorOf(i), 0.92).map((part) => mix(part, 0.82, 0.55)) : rgb(colorOf(i));
    mesh.material.emissive = isMarked ? shade(colorOf(i), 0.35) : [0, 0, 0];
  });
  const show = (list, kind) => list.forEach((mesh, i) => {
    const isMarked = counting === kind && marks.has(i);
    mesh.material.color = rgb(isMarked ? '#ffd23e' : counting === kind ? '#ffffff' : '#24404a');
    mesh.material.emissive = isMarked ? [0.5, 0.32, 0] : [0, 0, 0];
    mesh.isPickable = !counting || counting === kind;
  });
  show(edgeParts, 'E');
  show(cornerParts, 'V');
  if (!counting) countText.textContent = 'Choose what to count, then tap each one on the shape.';
  else if (solid.isRound && counting !== 'F') {
    countText.textContent = counting === 'V' ? 'A cylinder has no corners at all!' : 'A cylinder has 2 curved edges, one round each end.';
  } else {
    const total = totalOf(counting);
    countText.textContent = marks.size === total
      ? `You found all ${total} ${KINDS[counting][0]}!`
      : `${marks.size} ${KINDS[counting][marks.size === 1 ? 1 : 0]} so far. Turn the shape to find the rest.`;
  }
}

stage.onTap = ({ target }) => {
  if (!target || isDetective) return;
  if (!counting) {
    if (target.kind === 'F') {
      const names = { 3: 'triangle', 4: 'four-sided face', 6: 'hexagon' };
      const isWall = isSide(target.index) || (solid.isRound && target.index === 0);
      lab.toast(isWall ? 'The curved side.' : solid.isRound ? 'A circle.' : `This face is a ${solid.id === 'cube' ? 'square' : names[solid.faces[target.index].length]}.`);
      audio.play('tap');
    }
    return;
  }
  if (target.kind !== counting || marks.has(target.index)) return;
  marks.add(target.index);
  audio.play('note', marks.size - 1);
  paint();
  if (marks.size === totalOf(counting)) {
    audio.play('success');
    lab.signal('counted', [solid.id, counting]);
  }
};

const countButtons = choices('Touch and count', [['V', 'Corners'], ['E', 'Edges'], ['F', 'Faces'], [null, 'Off']], null, (kind) => {
  counting = kind;
  if (kind && fold < 0.985) void animateFold(1, 1);
  clearMarks();
}, 'even');

// --- Euler ------------------------------------------------------------------------------------------------

const guess = { V: 0, E: 0, F: 0 };
const eulerText = el('p', { role: 'status', class: 'euler-text' }, 'V − E + F = ?');
const steppers = Object.entries({ V: 'Vertices (corners)', E: 'Edges', F: 'Faces' }).map(([key, name]) => {
  const value = el('output', {}, '0');
  const change = (by) => {
    guess[key] = clamp(guess[key] + by, 0, 30);
    value.textContent = guess[key];
    eulerText.textContent = `${guess.V} − ${guess.E} + ${guess.F} = ${guess.V - guess.E + guess.F}`.replace('= -', '= −');
    eulerText.className = 'euler-text';
    audio.play('tap');
  };
  return el('div', { class: 'stepper' },
    el('span', {}, name),
    button('', () => change(-1), { icon: 'minus', 'aria-label': `One fewer: ${name}` }),
    value,
    button('', () => change(1), { icon: 'plus', 'aria-label': `One more: ${name}` }));
});
function checkEuler() {
  if (solid.isRound) {
    eulerText.textContent = 'Euler’s formula is only for solids with flat faces and straight edges. Pick another shape!';
    return;
  }
  const wrong = Object.keys(guess).filter((key) => guess[key] !== solid.counts[key]);
  if (wrong.length > 0) {
    audio.play('tryAgain');
    eulerText.className = 'euler-text is-close';
    eulerText.textContent = `So close! Count the ${wrong.map((key) => KINDS[key][0]).join(' and the ')} again.`;
    return;
  }
  audio.play('success');
  eulerText.className = 'euler-text is-good';
  eulerText.textContent = `${guess.V} − ${guess.E} + ${guess.F} = 2. It works for the ${solid.name.toLowerCase()}!`;
  lab.signal('euler', solid.id);
}

// --- Net detective ---------------------------------------------------------------------------------------------

let puzzle = 0;
let solved = 0;
const puzzleText = el('p', { role: 'status' });
const puzzleButtons = [
  button('Yes, a cube!', () => void judge(true), { class: 'chip primary' }),
  button('No, it can’t', () => void judge(false)),
];
const nextPuzzle = button('Next net', () => showPuzzle(puzzle + 1), { hidden: true, class: 'chip primary' });

function showPuzzle(i) {
  puzzle = i % PUZZLES.length;
  foldRun++;
  fold = 0;
  build(puzzleSolid(PUZZLES[puzzle]));
  puzzleText.textContent = 'Will this net fold into a closed cube? Picture it in your head first.';
  for (const one of puzzleButtons) one.hidden = false;
  nextPuzzle.hidden = true;
}

async function judge(answer) {
  const truth = makesCube(PUZZLES[puzzle]);
  for (const one of puzzleButtons) one.hidden = true;
  puzzleText.textContent = 'Let’s fold it and see…';
  await animateFold(1, 2.6);
  if (!isDetective) return;
  if (answer === truth) {
    solved++;
    audio.play('success');
    lab.celebrate();
  } else audio.play('tryAgain');
  puzzleText.textContent = `${answer === truth ? 'You’re right!' : 'Tricky one!'} ${truth ? 'It closes up into a perfect cube.' : 'Two squares land on the same side, so another side stays open.'} Solved: ${solved}.`;
  nextPuzzle.hidden = false;
  if (answer === truth) lab.signal('solved', solved);
}

// --- Panel ------------------------------------------------------------------------------------------------------------

const foldSlider = slider('Fold', {
  min: 0, max: 100, value: 100, show: (value) => (value === 0 ? 'Flat net' : value === 100 ? 'Solid' : `${value}%`),
  onInput: (value) => {
    foldRun++;
    foldTo(value / 100);
    if (value === 0 || value === 100) {
      audio.play('snap');
      lab.signal('fold', [solid.id, fold]);
    }
  },
});
const foldButton = button('Unfold', () => void animateFold(fold > 0.5 ? 0 : 1), { icon: 'play', class: 'chip primary' });
const info = el('div', { class: 'shape-info' });

function chooseShape(id) {
  const next = SOLIDS.find((one) => one.id === id);
  foldRun++;
  fold = 1;
  build(next);
  audio.play('place', SOLIDS.indexOf(next));
  info.replaceChildren(
    el('h3', {}, next.name),
    el('p', {}, `Made of ${next.faceNames}.`),
    el('p', {}, el('strong', {}, 'Spot it: '), next.seen),
    el('p', {}, el('strong', {}, 'Did you know? '), next.fact),
  );
  lab.signal('shape', id);
}

const rooms = {};
function setRoom(room) {
  isDetective = room === 'detective';
  rooms.shapes.hidden = isDetective;
  rooms.detective.hidden = !isDetective;
  counting = null;
  countButtons.mark(null);
  if (isDetective) showPuzzle(puzzle);
  else chooseShape(SOLIDS.includes(solid) ? solid.id : shapeButtons.current ?? 'cube');
}
const shapeButtons = choices('Shape', SOLIDS.map(({ id, name, mark }) => [id, name, mark]), 'cube', (id) => {
  shapeButtons.current = id;
  chooseShape(id);
}, 'even stacked');

lab.section('', choices('Room', [['shapes', 'Shapes', '🧊'], ['detective', 'Net detective', '🔍']], 'shapes', setRoom, 'even').element);
rooms.shapes = el('div', { class: 'geo-room' },
  lab.section('Fold and unfold', foldSlider.element, foldButton),
  lab.section('Pick a shape', shapeButtons.element, info),
  lab.section('Touch and count', countButtons.element, countText),
  lab.section('Euler’s formula', el('p', { class: 'note' }, 'Count each one, then check: vertices minus edges plus faces.'), steppers, eulerText, button('Check', checkEuler, { class: 'chip primary' })));
rooms.detective = el('div', { class: 'geo-room', hidden: true },
  lab.section('Net detective', puzzleText, el('div', { class: 'chips' }, puzzleButtons, nextPuzzle)));
lab.panel.append(rooms.shapes, rooms.detective);

for (const [kind, list] of [['V', () => cornerParts], ['E', () => edgeParts], ['F', () => parts]]) {
  // Number tags on everything counted so far.
  for (let i = 0; i < 24; i++) {
    stage.addLabel(() => {
      const item = list()[i];
      if (!item) return null;
      if (kind !== 'F') return item.place;
      const { faces, corners, normals } = solid;
      const points = faces[i].map((k) => corners[k]);
      return transformPoint(item.holder.world, addScaled(scale(points.reduce(add), 1 / points.length), normals[i], 0.02));
    }, String(i + 1), {
      className: 'count-tag', isShown: () => counting === kind && marks.has(i) && !solid.isRound,
      lift: kind === 'F' ? 0 : 20,
    }).setText('✓');
  }
}

chooseShape('cube');
lab.begin();
