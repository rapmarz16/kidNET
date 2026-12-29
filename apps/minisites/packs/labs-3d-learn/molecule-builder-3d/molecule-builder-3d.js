import {
  Lines, Mesh, Node, Points, add, addScaled, alignY, cone, cross, cylinder, distance, identity, length, lerp3, mix, normalize, onGlobe, randomFrom,
  ring, scale, sphere, sub, torus,
} from '../shared/engine3d.js';
import { button, choices, el, startLab } from '../shared/kidnet-lab3d.js';
import {
  ELEMENTS, KNOWN, attach, copy, cycleBond, empty, fillWithHydrogen, formulaOf, freeBonds, identify, isComplete, join, massOf, neighborsOf,
  parse, polarityOf, relaxStep, remove, shapeAround, angleBetween, tidy,
} from './chemistry.js';

const BALL = 0.46;
const MOST_ATOMS = 60;

let molecule = empty();
let element = 'O';
let tool = 'build';
let fullness = 0;
let isShowingPairs = false;
let isShowingPull = false;
let calmSteps = 0;
let found = null;
const past = [];

const wants = (id) => ({
  on: {
    molecule: (known) => known?.id === id || (known ? `You made ${known.name.toLowerCase()}! Great, but not the one we need.` : false),
  },
});

const lab = startLab({
  slug: 'molecule-builder-3d', wing: 'learn', title: '3D Molecule Studio', look: 'night', mood: 'calm',
  helpText: 'Tap a glowing spot to add an atom · Tap a bond to make it stronger',
  stage: {
    camera: { yaw: 0.5, pitch: 0.24, distance: 8, minDistance: 3, maxDistance: 26, spin: 0.12 },
    world: {
      sky: { top: '#0c1433', middle: '#1c2f63', bottom: '#0a1230', glow: [0, 0.05, 0.95, 0.34], glowColor: '#3d5fb8' },
      light: { position: [4, 7, 6], color: '#fff6e8', strength: 1.7, ambient: 0.62, sky: '#c6d8ff', ground: '#4a4f86' },
    },
  },
  missions: [
    {
      ask: 'Build water: one oxygen holding two hydrogens.',
      hints: ['Start with an oxygen. Oxygen can make 2 bonds.', 'Choose hydrogen, then tap both glowing spots.'],
      ...wants('water'), done: 'H₂O! It is bent, not straight, because oxygen’s spare electron pairs push the hydrogens together.',
    },
    {
      ask: 'Build carbon dioxide, the gas in fizzy drinks.',
      hints: ['Put one carbon in the middle, with an oxygen on each side.', 'Tap each bond once to make it a double bond. Carbon always wants 4 bonds in all.'],
      ...wants('carbon-dioxide'), done: 'CO₂! With two double bonds and nothing else around the carbon, it is perfectly straight.',
    },
    {
      ask: 'Build methane: a carbon with four hydrogens.',
      hints: ['Start with carbon.', '“Fill with hydrogen” does the rest in one go.'],
      ...wants('methane'), done: 'CH₄! The four hydrogens sit as far apart as they can. That shape is called a tetrahedron.',
    },
    {
      ask: 'Build ammonia. It has one nitrogen.',
      hints: ['Nitrogen makes 3 bonds.', 'Start with nitrogen, then fill it with hydrogen.'],
      ...wants('ammonia'), done: 'NH₃! Turn on “Electron pairs” to see what pushes the hydrogens down into a pyramid.',
    },
    {
      ask: 'Water is polar: one end is slightly minus. Which of these is not polar?',
      choices: ['Ammonia', 'Carbon dioxide', 'Ethanol'],
      answer: 1,
      wrong: { 0: 'All three hydrogens are on one side, so its ends are different.', 2: 'Its oxygen end pulls harder than its carbon end.' },
      hints: ['Load each one from the library and turn on “Electron pull”.'],
      done: 'Right. Each oxygen pulls just as hard, but in opposite directions, so the pulls cancel out.',
    },
    {
      ask: 'Build ethanol: two carbons in a row, then an oxygen.',
      hints: ['Start with carbon, add another carbon, then add an oxygen to that.', 'C–C–O, and then fill with hydrogen.'],
      ...wants('ethanol'), done: 'C₂H₅OH! The –OH end loves water, which is why ethanol mixes with it so well.',
    },
    {
      ask: 'Finish this glucose. Two carbons are missing their oxygen!',
      setUp: () => load(parse('CC1OC(O)CC(O)C1O'), false),
      hints: ['Every carbon in glucose sits next to an oxygen. Look for two gray atoms with no red neighbor.', 'One is in the ring, and one sticks out from it. Add an oxygen to each, then fill with hydrogen.'],
      ...wants('glucose'), done: 'C₆H₁₂O₆! That sugar is powering your brain at this very moment.',
    },
    {
      ask: 'Turn this into caffeine: put a carbon on each nitrogen that has room.',
      setUp: () => load(parse('N1C=NC2=C1C(=O)NC(=O)N2'), false),
      hints: ['Nitrogens are blue. Three of them have a glowing spot.', 'Add 3 carbons to the blue atoms, then fill with hydrogen.'],
      ...wants('caffeine'), done: 'Caffeine! It fits into the same places in your brain as the molecule that makes you feel sleepy, and blocks them.',
    },
  ],
});
const { stage, audio } = lab;

// --- Surroundings ------------------------------------------------------------------------------

{
  const random = randomFrom(9);
  const dust = Array.from({ length: 160 }, () => ({
    at: onGlobe(random() * 360, random() * 160 - 80, 6 + random() * 16), color: '#8fb0ff', size: 0.04 + random() * 0.09, opacity: 0.12 + random() * 0.3,
  }));
  stage.add(new Points(dust, { twinkle: 0.5, order: -2 }));
  const stand = stage.add(new Node({ position: [0, -4.1, 0] }));
  for (const [radius, opacity] of [[3.4, 0.5], [2.5, 0.3], [1.5, 0.2]]) {
    const hoop = new Mesh(torus(radius, 0.018, 72, 6), { color: '#6f9bff', unlit: true, opacity, additive: true });
    hoop.isPickable = false;
    stand.add(hoop);
  }
  const plate = new Mesh(ring(0.01, 3.4, 72), { color: '#4568d8', opacity: 0.12, unlit: true });
  plate.isPickable = false;
  stand.add(plate);
}

// --- Drawing the molecule -----------------------------------------------------------------------------

const model = stage.add(new Node());
const ballShape = sphere(1, 36, 22);
const smallShape = sphere(1, 20, 14);
const rod = cylinder(1, 1, 1, 14);
let drawnAtoms = [];
let drawnBonds = [];
let drawnSpots = [];
let drawnPairs = [];
const pullArrow = stage.add(new Node({ visible: false }));
{
  const look = { color: '#ffd34d', emissive: '#7a4d00', rough: 0.3 };
  pullArrow.add(
    new Mesh(cylinder(0.055, 0.055, 1, 14).move(0, 0.5, 0), look),
    new Mesh(cone(0.17, 0.36, 20).move(0, 1.12, 0), look),
    new Mesh(cylinder(0.04, 0.04, 0.34, 10).turn('z', Math.PI / 2).move(0, 0.14, 0), look),
  );
  for (const mesh of pullArrow.children) mesh.isPickable = false;
}

/** Makes new balls and rods after a change. Places are filled in for every picture. */
function redraw() {
  model.clear();
  drawnAtoms = molecule.atoms.map(({ el: kind }, i) => {
    const mesh = new Mesh(ballShape, { color: ELEMENTS[kind].color, rough: 0.24, rim: 0.32 });
    mesh.tap = { atom: i };
    model.add(mesh);
    return mesh;
  });
  drawnBonds = molecule.bonds.map((bond, i) => {
    const strands = [];
    for (let k = 0; k < bond.order; k++) {
      const halves = [bond.a, bond.b].map((atom) => {
        const mesh = new Mesh(rod, { color: ELEMENTS[molecule.atoms[atom].el].color, rough: 0.34, rim: 0.25 });
        mesh.matrix = identity();
        mesh.tap = { bond: i };
        model.add(mesh);
        return mesh;
      });
      strands.push(halves);
    }
    return { bond, strands };
  });
  drawnSpots = molecule.atoms.flatMap(({ open }, i) => open.map((_, k) => {
    const mesh = new Mesh(smallShape, { color: '#9fe8ff', effect: 'glass', opacity: 2 });
    mesh.tap = { spot: [i, k] };
    const stem = new Lines([], { width: 2, opacity: 0.55 });
    model.add(mesh, stem);
    return { mesh, stem, atom: i, k };
  }));
  drawnPairs = molecule.atoms.flatMap(({ lone }, i) => lone.map((_, k) => {
    const lobe = new Mesh(smallShape, { color: '#c08bff', opacity: 0.4, rough: 0.3, emissive: '#3a1c66' });
    lobe.matrix = identity();
    lobe.isPickable = false;
    const dots = new Points([], { soft: 0.4 });
    model.add(lobe, dots);
    return { lobe, dots, atom: i, k };
  }));
  calmSteps = 0;
}

const radiusOf = (kind) => mix(ELEMENTS[kind].size * BALL + 0.13, ELEMENTS[kind].reach * 0.88, fullness);

function placeEverything(time) {
  const { atoms } = molecule;
  atoms.forEach(({ el: kind, at }, i) => {
    const mesh = drawnAtoms[i];
    mesh.position = at;
    mesh.born = Math.min(1, (mesh.born ?? 0.2) + 0.09);
    mesh.size = radiusOf(kind) * mesh.born;
  });
  const { eye, target } = stage.camera;
  const view = normalize(sub(target, eye));
  for (const { bond, strands } of drawnBonds) {
    const [a, b] = [atoms[bond.a], atoms[bond.b]];
    const along = normalize(sub(b.at, a.at));
    // Double and triple bonds always turn their flat side to you.
    const side = normalize(cross(along, view));
    // The colors meet halfway between the two surfaces.
    const [ra, rb] = [radiusOf(a.el), radiusOf(b.el)];
    const size = distance(a.at, b.at);
    const middle = addScaled(a.at, along, (ra + (size - rb)) / 2);
    strands.forEach(([first, second], k) => {
      const shift = scale(side, (k - (strands.length - 1) / 2) * 0.2);
      const thick = strands.length > 1 ? 0.062 : 0.09;
      const [from, center, to] = [a.at, middle, b.at].map((point) => add(point, shift));
      first.matrix = alignY(from, center, thick);
      second.matrix = alignY(center, to, thick);
      first.visible = second.visible = fullness < 0.9;
    });
  }
  const pulse = 0.17 + Math.sin(time * 3.4) * 0.022;
  for (const { mesh, stem, atom, k } of drawnSpots) {
    const { at, open, el: kind } = atoms[atom];
    const out = radiusOf(kind);
    mesh.position = addScaled(at, open[k], out + 0.62);
    mesh.size = pulse;
    mesh.visible = stem.visible = tool === 'build' && fullness < 0.5;
    stem.set([{ from: addScaled(at, open[k], out), to: addScaled(at, open[k], out + 0.45), color: '#9fe8ff' }]);
  }
  for (const { lobe, dots, atom, k } of drawnPairs) {
    const { at, lone, el: kind } = atoms[atom];
    lobe.visible = dots.visible = isShowingPairs && fullness < 0.5;
    if (!lobe.visible) continue;
    const start = radiusOf(kind) * 0.7;
    const matrix = alignY(addScaled(at, lone[k], start), addScaled(at, lone[k], start + 0.62), 0.24);
    // The ball is 2 high, so half the length fills the gap.
    for (const i of [4, 5, 6]) matrix[i] *= 0.5;
    lobe.matrix = matrix;
    const across = scale(normalize(cross(lone[k], view)), 0.09);
    const middle = addScaled(at, lone[k], start + 0.4);
    dots.set([1, -1].map((way) => ({ at: addScaled(middle, across, way), color: '#f0e2ff', size: 0.13 })));
  }
  const { arrow, isPolar } = polarityOf(molecule);
  pullArrow.visible = isShowingPull && isPolar && atoms.length > 1;
  if (pullArrow.visible) {
    const widest = Math.max(...atoms.map(({ at }) => length(at)));
    const along = normalize(arrow);
    const from = add(scale(along, -0.6 * Math.min(1.6, length(arrow))), [0, widest * 0.6 + 1.1, 0]);
    pullArrow.matrix = alignY(from, addScaled(from, along, Math.min(1.9, 0.8 + length(arrow) * 0.55)), 1);
    // `alignY` centers things, but this arrow starts at its foot.
    for (let i = 0; i < 3; i++) pullArrow.matrix[12 + i] = from[i];
  }
}

stage.onFrame((_, time) => {
  if (calmSteps < 240 && molecule.atoms.length > 0) {
    for (let i = 0; i < 3; i++) relaxStep(molecule, 0.7);
    calmSteps++;
  }
  placeEverything(time);
});

// --- Changing it -----------------------------------------------------------------------------------------

function remember() {
  past.push(copy(molecule));
  if (past.length > 60) past.shift();
  undoButton.disabled = false;
}

function changed() {
  redraw();
  describe();
  clearButton.disabled = fillButton.disabled = molecule.atoms.length === 0;
}

function load(next, isFramed = true) {
  remember();
  molecule = next;
  // Taking something from the library is not the same as building it, so missions do not count it.
  found = identify(next)?.id ?? null;
  changed();
  const reach = Math.max(2.2, ...molecule.atoms.map(({ at }) => length(at) + 1.2));
  stage.camera.flyTo({ target: [0, 0, 0], distance: reach * (isFramed ? 2.6 : 2.75) }, 1.1);
}

function addAtom(to = -1, spot = 0) {
  if (molecule.atoms.length >= MOST_ATOMS) return lab.toast('That is a very big molecule! There is no room for more atoms.');
  if (to >= 0 && freeBonds(molecule, to) < 1) {
    audio.play('tryAgain');
    const { name, bonds } = ELEMENTS[molecule.atoms[to].el];
    return lab.toast(`This ${name.toLowerCase()} is full. ${name} can make ${bonds} bond${bonds === 1 ? '' : 's'}.`);
  }
  remember();
  attach(molecule, element, to, spot);
  audio.play('place', molecule.atoms.length);
  changed();
  const reach = Math.max(...molecule.atoms.map(({ at }) => length(at)));
  if (stage.camera.goal.distance < reach * 3 + 4) stage.camera.goal.distance = reach * 2.4 + 5;
  return undefined;
}

stage.onTap = ({ target }) => {
  if (!target) return;
  if (target.spot && tool === 'build') addAtom(...target.spot);
  else if (target.atom !== undefined) {
    if (tool === 'erase') {
      remember();
      remove(molecule, target.atom);
      audio.play('remove');
      changed();
    } else addAtom(target.atom, 0);
  } else if (target.bond !== undefined) {
    const bond = molecule.bonds[target.bond];
    const before = copy(molecule);
    if (tool === 'erase') {
      lab.toast('Tap an atom to take it away.');
      return;
    }
    if (cycleBond(molecule, bond)) {
      past.push(before);
      undoButton.disabled = false;
      audio.play('snap');
      changed();
      lab.toast(['', 'Single bond: 2 shared electrons.', 'Double bond: 4 shared electrons.', 'Triple bond: 6 shared electrons.'][bond.order]);
    } else {
      audio.play('tryAgain');
      lab.toast('Both atoms need a free spot before this bond can get stronger.');
    }
  }
};

/** Dragging from one atom to another joins them, which is how rings are made. */
stage.onGrab = (point) => {
  const start = stage.pick(point.x, point.y)?.node.tap?.atom;
  if (start === undefined || tool !== 'build' || freeBonds(molecule, start) < 1) return null;
  const rope = stage.add(new Lines([], { width: 5, soft: 0.6, additive: true, depthTest: false }));
  const from = drawnAtoms[start];
  return {
    move: ({ x, y }) => {
      const { origin, direction } = stage.ray(x, y);
      const t = distance(stage.camera.eye, from.place) / length(direction);
      rope.set([{ from: from.place, to: addScaled(origin, direction, t), color: '#9fe8ff' }]);
    },
    end: ({ x, y }) => {
      stage.root.remove(rope);
      const over = stage.targetAt(x, y).target?.atom;
      if (over === undefined || over === start) return;
      const before = copy(molecule);
      if (join(molecule, start, over)) {
        past.push(before);
        undoButton.disabled = false;
        audio.play('snap');
        changed();
      } else {
        audio.play('tryAgain');
        lab.toast('Both atoms need a free spot to be joined.');
      }
    },
    cancel: () => stage.root.remove(rope),
  };
};

// --- What is it? ---------------------------------------------------------------------------------------------

const SUBSCRIPTS = '₀₁₂₃₄₅₆₇₈₉';
const small = (count) => (count === 1 ? '' : [...String(count)].map((digit) => SUBSCRIPTS[digit]).join(''));
const formulaText = (one) => formulaOf(one).map(([kind, count]) => kind + small(count)).join('');
const nameBox = el('div', { class: 'molecule-name', role: 'status' });

function describe() {
  const { atoms } = molecule;
  if (atoms.length === 0) {
    found = null;
    nameBox.replaceChildren(el('p', {}, 'Pick an atom below to start building.'));
    startRow.hidden = false;
    return;
  }
  startRow.hidden = true;
  const known = identify(molecule);
  const open = atoms.reduce((sum, _, i) => sum + freeBonds(molecule, i), 0);
  const facts = [['Formula', formulaText(molecule)], ['Weight', `${massOf(molecule).toFixed(1)} u`]];
  // The busiest atom gives the molecule its shape, as long as there is only one such atom.
  const centers = atoms.map((_, i) => i).filter((i) => neighborsOf(molecule, i).length > 1);
  if (open === 0 && centers.length === 1) {
    const [center] = centers;
    const [first, second] = neighborsOf(molecule, center);
    const shapeOf = copy(molecule);
    for (let i = 0; i < 300; i++) relaxStep(shapeOf);
    facts.push(['Shape', shapeAround(molecule, center)], ['Angle', `about ${Math.round(angleBetween(shapeOf, first.at, center, second.at))}°`]);
  }
  if (open === 0 && atoms.length > 1) facts.push(['Polar?', polarityOf(settled()).isPolar ? 'Yes: one side pulls more' : 'No: the pulls cancel out']);
  nameBox.replaceChildren(
    el('h2', {}, known?.name ?? (open > 0 ? 'Still building…' : 'Your own molecule!')),
    el('p', {}, known?.text ?? (open > 0 ? `${open} free spot${open === 1 ? '' : 's'} left to fill.` : 'Every bond is used, so it could hold together. It is not in our library.')),
    el('dl', {}, facts.map(([name, value]) => el('div', {}, el('dt', {}, name), el('dd', {}, value)))),
  );
  if (isComplete(molecule) && known?.id !== found) {
    found = known?.id ?? null;
    if (known) audio.play('success');
    lab.signal('molecule', known);
  } else if (!known) found = null;
}
/** The molecule once it has stopped moving, so that its answers do not change while it wobbles. */
function settled() {
  const still = copy(molecule);
  for (let i = 0; i < 300; i++) relaxStep(still);
  return still;
}

// --- Panel -------------------------------------------------------------------------------------------------------

const atomChips = Object.entries(ELEMENTS).map(([symbol, { name, bonds, color }]) => {
  const chip = button('', () => {
    element = symbol;
    for (const one of atomChips) one.setAttribute('aria-pressed', String(one === chip));
    if (tool !== 'build') toolButtons.choose('build');
    audio.play('tap');
    if (molecule.atoms.length === 0) addAtom();
  }, { class: 'chip atom-chip', 'aria-pressed': String(symbol === element), 'aria-label': `${name}, makes ${bonds} bond${bonds === 1 ? '' : 's'}` });
  chip.append(
    el('span', { class: 'atom-ball', style: `--atom:${color};color:${symbol === 'H' ? '#1d2b36' : '#ffffff'}` }, symbol),
    el('small', {}, `${bonds} bond${bonds === 1 ? '' : 's'}`));
  return chip;
});
const startRow = el('p', { class: 'note' }, 'Your first atom goes in the middle. Every glowing spot is a place for another one.');
const toolButtons = choices('Tool', [['build', 'Build', '✋'], ['erase', 'Take away', '✖️']], 'build', (value) => {
  tool = value;
}, 'even');
const undoButton = button('Undo', () => {
  if (past.length === 0) return;
  molecule = tidy(past.pop());
  undoButton.disabled = past.length === 0;
  audio.play('remove');
  changed();
}, { icon: 'undo', disabled: true });
const clearButton = button('Clear', () => {
  remember();
  molecule = empty();
  audio.play('remove');
  changed();
  stage.camera.goHome();
}, { disabled: true });
const fillButton = button('Fill with hydrogen', () => {
  remember();
  fillWithHydrogen(molecule);
  audio.play('select', 3);
  changed();
}, { class: 'chip primary', disabled: true });

const switchFor = (text, set, isOn = false) => {
  const chip = button(text, () => {
    const next = chip.getAttribute('aria-pressed') !== 'true';
    chip.setAttribute('aria-pressed', String(next));
    set(next);
  }, { 'aria-pressed': String(isOn) });
  return chip;
};

lab.panel.append(nameBox);
lab.section('Atoms', startRow, el('div', { class: 'atom-row', role: 'group', 'aria-label': 'Atoms' }, atomChips), toolButtons.element, fillButton,
  el('div', { class: 'chips' }, undoButton, clearButton),
  el('p', { class: 'note' }, 'Drag from one atom to another to close a ring.'));
lab.section('Look',
  choices('Style', [['sticks', 'Ball and stick'], ['full', 'Space-filling']], 'sticks', (style) => {
    const from = fullness;
    audio.play('whoosh');
    void stage.tween(0.8, (t) => {
      fullness = mix(from, style === 'full' ? 1 : 0, t);
    });
  }, 'even').element,
  el('div', { class: 'chips' },
    switchFor('Electron pairs', (isOn) => {
      isShowingPairs = isOn;
    }),
    switchFor('Electron pull', (isOn) => {
      isShowingPull = isOn;
      if (isOn && molecule.atoms.length > 1 && !polarityOf(settled()).isPolar) lab.toast('No arrow: the pulls in this molecule cancel out.');
    })));
lab.section('Library', el('div', { class: 'chips' }, KNOWN.map((known) =>
  button(known.name, () => {
    audio.play('whoosh');
    const next = fillWithHydrogen(parse(known.line));
    load(next);
  }))));

/** One ghostly place to start, so an empty studio still has something to tap. */
const starter = stage.add(new Mesh(smallShape, { color: '#9fe8ff', effect: 'glass', opacity: 1.6 }, { size: 0.6 }));
starter.tap = 'start';
stage.addLabel(starter, 'Tap to place your first atom', { onTap: () => addAtom(), lift: -56, isShown: () => starter.visible });
stage.onFrame((_, time) => {
  starter.visible = molecule.atoms.length === 0;
  starter.size = 0.55 + Math.sin(time * 2.6) * 0.05;
});
const tapped = stage.onTap;
stage.onTap = (tap) => (tap.target === 'start' ? addAtom() : tapped(tap));

for (const [i, symbol] of Object.keys(ELEMENTS).entries()) {
  for (let k = 0; k < 14; k++) {
    // Letters on the first few atoms of each kind keep small molecules easy to read.
    stage.addLabel(() => {
      const mine = drawnAtoms.filter((_, n) => molecule.atoms[n].el === symbol);
      return mine[k] ? lerp3(mine[k].place, stage.camera.eye, 0.02) : null;
    }, symbol, { className: `atom-letter is-${symbol.toLowerCase()}`, priority: -i, isShown: () => molecule.atoms.length <= 26 && fullness < 0.5 });
  }
}

describe();
lab.begin();
