import {
  Lines, Mesh, Node, Points, box, clamp, cylinder, glowTexture, merge, mix, normalize, rgb, sheet, sphere,
} from '../shared/engine3d.js';
import { button, choices, el, slider, startLab } from '../shared/kidnet-lab3d.js';
import { TRACK_WIDTH, beamSkins, canyon, makeCar, tint } from './canyon.js';
import { Collapse } from './collapse.js';
import { LEVELS } from './levels.js';
import {
  MATERIALS, beamsBetween, carsAt, cellOf, costOf, isOnGrid, keyOf, limitOf, loadsAt, mirrored, prepare, sagLimit, starsFor,
  trainLength, widthOf,
} from './truss.js';

const REACH_PX = 34;
/** The train waits a little way back from the edge. */
const START = -1.6;
const LOOKS = { wood: '#dca96c', steel: '#93a7b8' };
const [PUSH, PULL, CALM] = ['#1c62ff', '#ff2f22', '#e9edf0'];

let level = LEVELS[0];
let beams = {};
let tool = 'wood';
let isMirrored = false;
let isBlueprint = false;
/** `build`, `run`, `fall` or `done`. */
let mode = 'build';
let front = START;
let speed = 0;
let bridge = null;
let forces = null;
let fall = null;
let fallTime = 0;
let peak = { stress: 0, sag: 0 };
let past = [];
let future = [];
const designs = new Map();
const stars = new Map();

const lab = startLab({
  slug: 'bridge-architect-3d', wing: 'learn', title: '3D Bridge & Truss Lab', look: 'day', mood: 'workshop',
  helpText: 'Drag from dot to dot to add a beam · Drag the background to turn',
  stage: {
    camera: { yaw: 0.3, pitch: 0.17, distance: 14, minDistance: 4, maxDistance: 60, minPitch: -0.12, maxPitch: 1.35, target: [0, 0, 0], far: 260 },
    world: { shadow: { center: [0, 0, 0], radius: 9, detail: 2048 }, fog: { color: '#d8ebf2', density: 0.002 } },
  },
  missions: [
    { ask: 'Get the train safely across Little Creek.', hints: ['Drag from dot to dot to add beams, then press “Send the train”.', 'Make triangles above the road: up, along, and down again.', 'Press “Blueprint” to see a design that works.'], on: { crossed: ({ id }) => id === 'creek' }, done: 'Your first bridge! Engineers call this frame of triangles a truss.' },
    { ask: 'Why do bridges have so many triangles?', choices: ['They look nice', 'A triangle cannot change shape', 'They are cheaper than squares'], answer: 1, wrong: { 0: 'They do! But there is a stronger reason.', 2: 'Think of a square made of four sticks. Push on a corner. What happens?' }, hints: ['Push a square and it leans over. Push a triangle and it stays put.'], done: 'A square can lean over, but a triangle can only change if a side breaks or bends.' },
    { ask: 'Find a beam that is being pulled, and tap it.', hints: ['Send a train across, or move the “Train” slider.', 'Pulled beams glow red.'], on: { beam: (force) => force > 1 || (force < -1 ? 'That one is blue, so it is being squashed. Look for a red one.' : 'That beam is resting. Move the train and look for red.') }, done: 'Pulling is called tension. Even a thin steel rod is very good at it.' },
    { ask: 'Now tap a beam that is being squashed.', hints: ['Squashed beams glow blue.', 'Look at the top of the truss.'], on: { beam: (force) => force < -1 || (force > 1 ? 'That one is red, so it is being pulled. Look for a blue one.' : 'That beam is resting. Move the train and look for blue.') }, done: 'Squashing is called compression. Long, thin beams buckle under it, so short ones are better.' },
    { ask: 'Earn all 3 stars on any bridge.', hints: ['Stay inside the budget, and keep the road from sagging too far.', 'Use steel for the dark beams and wood for the pale ones.'], on: { crossed: ({ count }) => count === 3 || 'It holds! Now read which star is missing, and change a few beams.' }, done: 'Safe, affordable and stiff. That is what a real engineer aims for.' },
    { ask: 'Cross Echo Canyon by building under the road.', hints: ['Choose Echo Canyon.', 'Lean on the ledges in the rock on both sides.'], on: { crossed: ({ id }) => id === 'echo' }, done: 'You used the canyon itself to help. Arch bridges have done that for over 2,000 years.' },
    { ask: 'Take the Grand Canyon Express across.', hints: ['Make the truss tall in the middle.', 'Press “Blueprint” if you get stuck, then improve it.'], on: { crossed: ({ id }) => id === 'grand' }, done: 'Incredible! You are a true bridge architect.' },
  ],
});
const { stage, audio } = lab;

// --- Things in the scene ----------------------------------------------------------------------

const place = stage.add(new Node());
const skins = beamSkins();
const beamShapes = {
  wood: merge([1, -1].map((side) => box(1, 0.3, 0.26).move(0, 0, side * TRACK_WIDTH))),
  steel: merge([1, -1].map((side) => [box(1, 0.07, 0.3).move(0, 0.13, side * TRACK_WIDTH), box(1, 0.07, 0.3).move(0, -0.13, side * TRACK_WIDTH), box(1, 0.2, 0.1).move(0, 0, side * TRACK_WIDTH)])),
  road: merge(
    box(1, 0.16, 2.9).move(0, 0.03, 0).paint('#8d949c'), [1, -1].map((side) => box(1, 0.3, 0.22).move(0, -0.02, side * TRACK_WIDTH).paint('#75808c')),
    [0.62, -0.62].map((z) => box(1, 0.11, 0.1).move(0, 0.29, z).paint('#aeb8c3')),
    [-0.375, -0.125, 0.125, 0.375].map((x) => box(0.1, 0.1, 1.9).move(x, 0.15, 0).paint('#6e4e34'))),
};
const pinShape = merge([1, -1].map((side) => [cylinder(0.24, 0.24, 0.42, 16).turn('x', Math.PI / 2).move(0, 0, side * TRACK_WIDTH), cylinder(0.11, 0.11, 0.5, 10).turn('x', Math.PI / 2).move(0, 0, side * TRACK_WIDTH).paint('#f0c04a')]));
const crossShape = box(0.15, 0.15, TRACK_WIDTH * 2);

let land = null;
let cars = [];
const beamNodes = new Map();
const pins = new Map();
const structure = new Node();
const dots = new Points([], { attenuate: true, soft: 0.08, additive: false, order: 6 });
const preview = new Lines([], { width: 7, order: 7, depthTest: false });
const blueprint = new Lines([], { width: 4, order: 6, opacity: 0.85 });
const chosen = new Mesh(sphere(0.36, 18, 12), { color: '#ffd23e', emissive: '#a86a00', casts: false }, { visible: false });
const puffs = new Points([], { attenuate: true, soft: 1, additive: false, order: 8 });
const splashes = new Points([], { attenuate: true, soft: 0.6, additive: false, order: 8 });
const sunGlow = new Mesh(sheet(1, 1).turn('x', Math.PI / 2), { map: glowTexture('#fff2c4', 1.2), unlit: true, additive: true, casts: false, fog: false, opacity: 0.7 }, { order: -9 });
sunGlow.facesCamera = true;
sunGlow.isPickable = false;

const sideNow = () => (stage.camera.eye[2] >= 0 ? 1 : -1);
const pointOf = (key, z = sideNow() * TRACK_WIDTH) => {
  const [column, row] = cellOf(key);
  return [column * level.step, row * level.step, z];
};
const inScene = ([x, y, z]) => [x - widthOf(level) / 2, y, z];

// --- The design -------------------------------------------------------------------------------------

function remember() {
  past.push({ ...beams });
  if (past.length > 100) past.shift();
  future = [];
}
function step(from, to) {
  if (from.length === 0) return;
  to.push({ ...beams });
  beams = from.pop();
  audio.play('snap');
  redesign();
}

/** Call after every change to the beams. */
function redesign() {
  mode = 'build';
  fall = null;
  front = START;
  forces = null;
  peak = { stress: 0, sag: 0 };
  designs.set(level.id, beams);
  bridge = prepare(level, beams);
  rebuild();
  trainSlider.set(0);
  showNumbers();
}

function rebuild() {
  structure.clear();
  beamNodes.clear();
  pins.clear();
  for (const { id, kind } of bridge.members) {
    const mesh = new Mesh(beamShapes[kind], { map: kind === 'road' ? null : skins[kind], color: LOOKS[kind] ?? '#ffffff', rough: kind === 'steel' ? 0.35 : 0.75, rim: 0.1 });
    mesh.tap = { beam: id };
    beamNodes.set(id, mesh);
    structure.add(mesh);
  }
  for (const { key, fixed } of bridge.joints) {
    const [column, row] = cellOf(key);
    const pin = new Mesh(pinShape, { color: fixed ? '#f2f5f7' : '#4d5a68', rough: 0.35 });
    pins.set(key, pin);
    structure.add(pin);
    // Bars between the two sides, wherever the train does not need the space.
    if (row !== 0 && (row < 0 || row * level.step >= 3.9) && column >= 0) {
      const bar = new Mesh(crossShape, { color: '#7d8c9a', rough: 0.4 });
      pin.add(bar);
    }
  }
  drawDots();
  drawBlueprint();
}

function drawDots() {
  const list = [];
  if (mode === 'build') {
    for (let column = 0; column <= level.panels; column++) {
      for (let row = -level.down; row <= level.up; row++) {
        const key = keyOf(column, row);
        const isJoint = bridge.jointOf(key) !== undefined;
        list.push({ at: pointOf(key, sideNow() * (TRACK_WIDTH + 0.3)), size: widthOf(level) * (isJoint ? 0.026 : 0.019), color: level.supports[key] ? '#ffd23e' : isJoint ? '#ffffff' : '#fdf6d8', opacity: isJoint ? 1 : 0.85 });
      }
    }
  }
  dots.set(list);
}
function drawBlueprint() {
  blueprint.visible = isBlueprint && mode === 'build';
  if (!blueprint.visible) return;
  blueprint.set(Object.entries(level.example).filter(([id, kind]) => beams[id] !== kind).map(([id, kind]) => {
    const [from, to] = id.split('|').map((key) => pointOf(key, sideNow() * (TRACK_WIDTH + 0.25)));
    return { from, to, color: kind === 'steel' ? '#ffffff' : '#ffd98a' };
  }));
}

/** Puts every part where it is now. Real bending is far too small to see, so it is drawn larger. */
function pose() {
  const grown = 20;
  const spots = bridge.joints.map(({ x, y }, i) => {
    if (fall) return [fall.points[i].x, fall.points[i].y];
    const [dx, dy] = forces?.shift[i] ?? [0, 0];
    return [x + dx * grown, y + dy * grown];
  });
  bridge.joints.forEach(({ key }, i) => (pins.get(key).position = [...spots[i], 0]));
  const loose = new Map(fall?.loose.map((piece) => [piece.id, piece]));
  bridge.members.forEach(({ id, a, b, kind }, i) => {
    const node = beamNodes.get(id);
    const piece = loose.get(id);
    const [[ax, ay], [bx, by]] = [spots[a], spots[b]];
    if (piece) {
      node.position = [piece.x, piece.y, 0];
      node.rotation[2] = piece.angle;
    } else {
      node.position = [(ax + bx) / 2, (ay + by) / 2, 0];
      node.rotation[2] = Math.atan2(by - ay, bx - ax);
      node.size = [Math.hypot(bx - ax, by - ay), 1, 1];
    }
    const { material } = node;
    if (!forces || kind === 'road') {
      material.color = rgb(LOOKS[kind] ?? '#ffffff');
      material.emissive = [0, 0, 0];
      return;
    }
    const amount = clamp(forces.ratios[i]) ** 0.62;
    const heat = tint(CALM, forces.forces[i] < 0 ? PUSH : PULL, amount);
    material.color = heat;
    // A beam that is close to breaking flickers.
    const alarm = forces.ratios[i] > 0.86 && mode === 'run' ? 0.25 + Math.sin(stage.world.time * 22) * 0.2 : 0;
    material.emissive = heat.map((part) => part * (0.1 + amount * 0.24 + alarm));
  });
  const height = (x) => {
    if (x <= 0 || x >= widthOf(level)) return 0;
    const i = Math.min(level.panels - 1, Math.floor(x / level.step));
    const [p, q] = [spots[bridge.jointOf(keyOf(i, 0))], spots[bridge.jointOf(keyOf(i + 1, 0))]];
    return mix(p[1], q[1], x / level.step - i);
  };
  const list = fall ? fall.cars.map(({ x, y, angle }) => ({ x, y, angle })) : carsAt(level, front).map(({ middle, length }) => {
    const [back, nose] = [height(middle - length * 0.3), height(middle + length * 0.3)];
    return { x: middle, y: (back + nose) / 2, angle: Math.atan2(nose - back, length * 0.6) };
  });
  list.forEach(({ x, y, angle }, i) => {
    const car = cars[i];
    car.roll(x - car.position[0]);
    car.position = [x, y, 0];
    car.rotation = [0, 0, angle];
  });
}

// --- Testing ----------------------------------------------------------------------------------------------

function apply(at) {
  front = at;
  if (!bridge.isStable) return;
  forces = bridge.solve(loadsAt(bridge, front));
}

function send() {
  if (mode === 'run' || mode === 'fall') return;
  lab.hideCard();
  mode = 'run';
  fall = null;
  forces = null;
  peak = { stress: 0, sag: 0 };
  front = START;
  speed = 0;
  results.hidden = true;
  drawDots();
  drawBlueprint();
  audio.play('train');
  stage.camera.goHome(1);
  showNumbers();
}

function breakDown(broken) {
  mode = 'fall';
  fallTime = 0;
  fall = new Collapse(bridge, { broken, cars: carsAt(level, front), speed: Math.max(speed, 2.4), floor: -level.depth + 0.4 });
  forces = null;
  audio.play('rumble');
}

function crossed() {
  mode = 'done';
  const cost = costOf(level, beams);
  const count = starsFor(level, { isSafe: true, cost, sag: peak.sag });
  stars.set(level.id, Math.max(stars.get(level.id) ?? 0, count));
  audio.play(count === 3 ? 'fanfare' : 'success');
  if (count === 3) lab.celebrate();
  showResults(count, cost);
  showLevels();
  showNumbers();
  lab.signal('crossed', { id: level.id, count });
}

function failed() {
  mode = 'done';
  showNumbers();
  audio.play('tryAgain');
  results.hidden = false;
  results.className = 'results is-close';
  results.replaceChildren(
    el('h3', {}, bridge.isStable ? 'Snap! It broke.' : 'It folded up!'),
    el('p', {}, bridge.isStable
      ? `${fall.reason} Make that spot stronger: use steel, add a triangle, or build taller.`
      : 'Something could still swing freely. Join the beams into triangles that reach from one bank to the other.'),
    el('div', { class: 'chips' }, button('Fix the bridge', redesign, { class: 'chip primary' }), button('Show a blueprint', () => {
      if (!isBlueprint) toggleBlueprint();
      redesign();
    })));
}

const reasonFor = (member, force) => {
  const what = member.kind === 'road' ? 'The road' : `A ${MATERIALS[member.kind].name.toLowerCase()} beam`;
  if (force >= 0) return `${what} was pulled apart.`;
  return member.slender > 1.3 ? `${what} was squashed until it buckled, because it is long and thin.` : `${what} was squashed too hard.`;
};

stage.onFrame((seconds, time) => {
  land?.move(time);
  if (mode === 'run') {
    const total = widthOf(level) + trainLength(level) + 1.5;
    speed = Math.min(speed + seconds * 5, 2.2 + widthOf(level) * 0.13);
    const next = front + speed * seconds;
    if (!bridge.isStable) {
      front = next;
      if (front > 0.7) breakDown([]);
    } else {
      apply(next);
      peak.sag = Math.max(peak.sag, forces.sag);
      const worst = forces.ratios.reduce((most, ratio, i) => (ratio > forces.ratios[most] ? i : most), 0);
      peak.stress = Math.max(peak.stress, forces.ratios[worst]);
      showNumbers();
      if (forces.ratios[worst] > 1) {
        const reason = reasonFor(bridge.members[worst], forces.forces[worst]);
        breakDown([bridge.members[worst].id]);
        fall.reason = reason;
      } else if (front >= total) crossed();
      else if (Math.random() < seconds * 0.5 && peak.stress > 0.7) audio.play('creak');
    }
    trainSlider.set(clamp(Math.round(((front - START) / (total - START)) * 100), 0, 100));
  } else if (mode === 'fall') {
    // Small steps keep the falling beams from stretching.
    for (let i = 0; i < 3; i++) fall.step(Math.min(seconds, 0.04) / 3);
    fall.cars.forEach((car) => {
      if (car.hasLanded && !car.hasSplashed) {
        car.hasSplashed = true;
        audio.play('splash');
        splashAt(car.x);
      }
    });
    if ((fallTime += seconds) > 3.4) failed();
  }
  pose();
  steam(seconds);
});

// --- Steam and splashes --------------------------------------------------------------------------------------

let clouds = [];
let drops = [];
function steam(seconds) {
  const engine = cars[0];
  if (mode === 'run' && Math.random() < seconds * 9) {
    clouds.push({ x: engine.position[0] + 1.15, y: engine.position[1] + 2.85, z: 0, age: 0, drift: Math.random() - 0.5 });
  }
  clouds = clouds.filter((cloud) => (cloud.age += seconds) < 2.4);
  puffs.visible = clouds.length > 0;
  if (puffs.visible) {
    puffs.set(clouds.map(({ x, y, z, age, drift }) => ({ at: [x - age * 0.9, y + age * 1.1, z + drift * age], size: 0.6 + age * 1.1, color: '#ffffff', opacity: 0.62 * (1 - age / 2.4) })));
  }
  drops = drops.filter((drop) => (drop.age += seconds) < 1.3);
  splashes.visible = drops.length > 0;
  if (splashes.visible) {
    splashes.set(drops.map(({ x, vx, vy, vz, age }) => ({ at: [x + vx * age, land.waterTop + vy * age - 5 * age * age, vz * age], size: 0.34, color: '#e4f8ff', opacity: 1 - age / 1.3 })));
  }
}
function splashAt(x) {
  for (let i = 0; i < 40; i++) drops.push({ x, vx: (Math.random() - 0.5) * 6, vy: 3 + Math.random() * 5, vz: (Math.random() - 0.5) * 6, age: 0 });
}

// --- Building by hand --------------------------------------------------------------------------------------------

function nearestDot(point, reach = REACH_PX, accept = () => true) {
  let best = null;
  for (let column = 0; column <= level.panels; column++) {
    for (let row = -level.down; row <= level.up; row++) {
      const key = keyOf(column, row);
      const at = accept(key) && stage.project(inScene(pointOf(key)));
      const away = at ? Math.hypot(at.x - point.x, at.y - point.y) : Infinity;
      if (away < reach && (!best || away < best.away)) best = { key, away };
    }
  }
  return best?.key ?? null;
}

/** The beam under a finger. Beams are thin, so close by is good enough. */
function beamAt(point, reach = 17) {
  let best = null;
  for (const { id, kind, a, b } of bridge.members) {
    if (kind === 'road') continue;
    for (const z of [TRACK_WIDTH, -TRACK_WIDTH]) {
      const [p, q] = [a, b].map((i) => stage.project(inScene([bridge.joints[i].x, bridge.joints[i].y, z])));
      if (!p || !q) continue;
      const [dx, dy] = [q.x - p.x, q.y - p.y];
      const t = clamp(((point.x - p.x) * dx + (point.y - p.y) * dy) / (dx * dx + dy * dy || 1), 0.12, 0.88);
      const away = Math.hypot(p.x + dx * t - point.x, p.y + dy * t - point.y) + mix(p.depth, q.depth, t) * 0.01;
      if (away < reach && (!best || away < best.away)) best = { id, away };
    }
  }
  return best?.id ?? null;
}

/** Everything one drag would add, on both sides when mirroring. */
function planned(from, to) {
  const list = from && to && from !== to ? beamsBetween(level, from, to) : null;
  if (!list) return null;
  return isMirrored ? [...new Set([...list, ...list.map((id) => mirrored(level, id))])] : list;
}
function add(list, kind = tool) {
  const fresh = list.filter((id) => beams[id] !== kind);
  if (fresh.length === 0) return;
  remember();
  beams = { ...beams, ...Object.fromEntries(fresh.map((id) => [id, kind])) };
  audio.play('place', fresh.length);
  redesign();
  lab.signal('built', Object.keys(beams).length);
}
function erase(ids) {
  const gone = ids.filter((id) => beams[id]);
  if (gone.length === 0) return;
  beams = Object.fromEntries(Object.entries(beams).filter(([id]) => !gone.includes(id)));
  audio.play('remove');
  redesign();
}
const withMirror = (id) => (isMirrored ? [id, mirrored(level, id)] : [id]);

function choose(key) {
  chosen.visible = Boolean(key);
  if (key) chosen.position = pointOf(key, sideNow() * TRACK_WIDTH);
}
function showPlan(from, to) {
  const list = planned(from, to) ?? [];
  preview.visible = list.length > 0;
  if (preview.visible) {
    preview.set(list.map((id) => {
      const [a, b] = id.split('|').map((key) => pointOf(key));
      return { from: a, to: b, color: tool === 'steel' ? '#cfe4f5' : '#ffcf83' };
    }));
  }
}

stage.onGrab = (point) => {
  if (mode === 'run' || mode === 'fall') return null;
  if (tool === 'erase') {
    const first = beamAt(point);
    if (!first) return null;
    if (mode === 'done') redesign();
    remember();
    erase(withMirror(first));
    return {
      isExclusive: true,
      move: (next) => {
        const id = beamAt(next, 11);
        if (id) erase(withMirror(id));
      },
    };
  }
  const from = nearestDot(point);
  if (!from) return null;
  let to = null;
  return {
    isExclusive: true,
    move: (next) => {
      if (mode === 'done') redesign();
      choose(from);
      const target = nearestDot(next, REACH_PX * 1.4, (key) => planned(from, key)?.length > 0);
      if (target !== to) {
        to = target;
        if (to) audio.play('tap');
      }
      showPlan(from, to);
    },
    end: () => {
      choose(null);
      preview.visible = false;
      const list = planned(from, to);
      if (list) add(list);
    },
    cancel: () => {
      choose(null);
      preview.visible = false;
    },
    tap: (spot) => inspect(beamAt(spot)),
  };
};
stage.onTap = (point) => {
  if (tool !== 'erase') inspect(beamAt(point));
};

/** Tells what one beam feels right now. */
function inspect(id) {
  if (!id || mode === 'run' || mode === 'fall') return;
  const i = bridge.members.findIndex((member) => member.id === id);
  const member = bridge.members[i];
  const { name, price } = MATERIALS[member.kind];
  const force = forces?.forces[i];
  const other = member.kind === 'wood' ? 'steel' : 'wood';
  const state = force === undefined ? 'Resting' : Math.abs(force) <= 1 ? 'Resting' : force > 0 ? 'Pulled: tension' : 'Squashed: compression';
  audio.play('select');
  lab.showCard({
    title: `${name} beam`,
    color: force === undefined ? LOOKS[member.kind] : `#${tint(CALM, force < 0 ? PUSH : PULL, clamp(forces.ratios[i]) ** 0.62).map((part) => Math.round(part * 255).toString(16).padStart(2, '0')).join('')}`,
    text: force === undefined ? 'Move the “Train” slider or send the train to see what this beam feels.' : force > 1 ? 'The load tries to stretch this beam.' : force < -1 ? 'The load tries to shorten this beam. Long ones bend out sideways and buckle.' : 'This beam carries almost nothing here. It may be needed when the train moves on.',
    facts: [['It is', state], ...(force === undefined ? [] : [['Force', `${Math.round(Math.abs(force))} kN`], ['Uses', `${Math.round(forces.ratios[i] * 100)}% of its strength`]]), ['Length', `${member.length.toFixed(1)} m`], ['Price', `$${Math.round(member.length * price)}`], ['Can take', `${Math.round(limitOf(member, force ?? 1))} kN`]],
    actions: [
      button(`Change to ${other}`, () => {
        lab.hideCard();
        add(withMirror(id), other);
      }),
      button('Remove', () => {
        lab.hideCard();
        remember();
        erase(withMirror(id));
      }),
    ],
  });
  if (force !== undefined) lab.signal('beam', force);
}

// Building with the keyboard: arrows move a marker, Enter starts a beam and Enter again ends it.
let cursor = null;
let start = null;
stage.onKey = (event) => {
  if (event.shiftKey || mode === 'run' || mode === 'fall') return false;
  const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
  if (moves[event.key]) {
    const [column, row] = cellOf(cursor ?? '0,0');
    const next = [column + moves[event.key][0] * (cursor ? sideNow() : 0), row + (cursor ? moves[event.key][1] : 0)];
    if (isOnGrid(level, next)) cursor = keyOf(...next);
    if (start) showPlan(start, cursor);
  } else if ((event.key === 'Enter' || event.key === ' ') && cursor) {
    const list = start && planned(start, cursor);
    if (list && tool === 'erase') {
      remember();
      erase(list);
    } else if (list) add(list);
    // The next beam goes on from here, which makes long rows quick.
    start = start === cursor ? null : cursor;
    preview.visible = false;
  } else if (event.key === 'Escape') {
    start = null;
    cursor = null;
    preview.visible = false;
  } else return false;
  choose(cursor);
  event.preventDefault();
  return true;
};
addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey) || mode === 'run' || mode === 'fall') return;
  const key = event.key.toLowerCase();
  if (key === 'z' && !event.shiftKey) step(past, future);
  else if (key === 'y' || key === 'z') step(future, past);
  else return;
  event.preventDefault();
});

// --- Panel ------------------------------------------------------------------------------------------------------------

/** A bar that fills up, with its limit at the right end. */
function meter(name) {
  const value = el('span', {});
  const bar = el('i');
  const element = el('div', { class: 'meter' }, el('div', { class: 'meter-text' }, el('strong', {}, name), value), el('div', { class: 'meter-bar', 'aria-hidden': 'true' }, bar));
  return {
    element,
    show(text, amount, isOver = amount > 1) {
      value.textContent = text;
      bar.style.width = `${clamp(amount) * 100}%`;
      element.classList.toggle('is-over', isOver);
      element.classList.toggle('is-near', !isOver && amount > 0.8);
    },
  };
}
const meters = { cost: meter('Budget'), stress: meter('Hardest working beam'), sag: meter('Road sags') };
const undoButton = button('', () => step(past, future), { icon: 'undo', 'aria-label': 'Undo', title: 'Undo' });
const redoButton = button('', () => step(future, past), { icon: 'redo', 'aria-label': 'Redo', title: 'Redo' });
const results = el('div', { class: 'results', role: 'status', hidden: true });
const levelText = el('p', {});
const levelTip = el('p', { class: 'note' });

function showNumbers() {
  const cost = costOf(level, beams);
  meters.cost.show(`$${cost.toLocaleString('en')} of $${level.budget.toLocaleString('en')}`, cost / level.budget);
  const [stress, sag] = [Math.max(peak.stress, forces ? Math.max(...forces.ratios) : 0), Math.max(peak.sag, forces?.sag ?? 0)];
  meters.stress.show(stress ? `${Math.round(stress * 100)}% of its strength` : 'Send the train to test', stress);
  meters.sag.show(sag ? `${(sag * 1000).toFixed(1)} mm (star: up to ${(sagLimit(level) * 1000).toFixed(0)})` : `Star: up to ${(sagLimit(level) * 1000).toFixed(0)} mm`, sag / sagLimit(level));
  undoButton.disabled = past.length === 0;
  redoButton.disabled = future.length === 0;
  sendButton.disabled = mode === 'run' || mode === 'fall';
  if (mode === 'build') results.hidden = true;
}

function showResults(count, cost) {
  const line = (isWon, text) => el('li', { class: isWon ? 'is-won' : '' }, el('span', { 'aria-hidden': 'true' }, isWon ? '★' : '☆'), text);
  const next = LEVELS[LEVELS.indexOf(level) + 1];
  results.hidden = false;
  results.className = 'results is-good';
  results.replaceChildren(
    el('h3', {}, count === 3 ? 'Perfect bridge!' : 'The train made it!'),
    el('ul', {},
      line(true, 'The bridge holds'),
      line(cost <= level.budget, cost <= level.budget ? 'Inside the budget' : `$${cost - level.budget} over the budget`),
      line(peak.sag <= sagLimit(level), peak.sag <= sagLimit(level) ? 'Stiff: the road hardly sags' : 'The road sags too far. Build taller, or use more steel')),
    el('div', { class: 'chips' }, next && button('Next canyon', () => openLevel(next.id), { class: 'chip primary' }), button('Improve it', redesign)));
}

const levelButtons = choices('Canyon', LEVELS.map(({ id, name, mark }) => [id, name, mark]), level.id, (id) => openLevel(id), 'even stacked levels');
const levelStars = levelButtons.buttons.map((one) => {
  const text = el('span', { class: 'level-stars' });
  one.append(text);
  return text;
});
function showLevels() {
  LEVELS.forEach(({ id }, i) => {
    const count = stars.get(id) ?? 0;
    levelStars[i].textContent = '★'.repeat(count) + '☆'.repeat(3 - count);
    levelStars[i].setAttribute('aria-label', `${count} of 3 stars`);
  });
}

function openLevel(id) {
  if (land) land.root.parent.remove(land.root);
  level = LEVELS.find((one) => one.id === id);
  levelButtons.mark(id);
  lab.hideCard();
  place.clear();
  const width = widthOf(level);
  place.position = [-width / 2, 0, 0];
  land = canyon(level);
  cars = level.train.map((kind, i) => makeCar(kind, i));
  for (const car of cars) car.isPickable = false;
  place.add(land.root, structure, cars, dots, preview, blueprint, chosen, puffs, splashes, sunGlow);
  preview.visible = false;
  chosen.visible = false;
  cursor = start = null;
  [clouds, drops] = [[], []];
  const { sky } = land.look;
  const sun = normalize([0.55, 0.85, 0.62]);
  stage.setWorld({
    sky: { top: sky[0], middle: sky[1], bottom: sky[2] },
    light: { position: sun.map((part) => part * 60), color: '#fff0d2', strength: 1.5, ambient: 0.66, sky: '#dceeff', ground: '#b9a184' },
    shadow: { center: [0, -level.depth * 0.2, 0], radius: width * 0.78 + 2, detail: 2048 },
    fog: { color: sky[1], density: 0.05 / width },
  });
  sunGlow.position = [width * 0.1, width * 1.1, -width * 2.4];
  sunGlow.size = width * 1.7;
  const { camera } = stage;
  Object.assign(camera, { minDistance: width * 0.35, maxDistance: width * 2.6 });
  camera.home = { target: [0, (level.up - level.down) * level.step * 0.25 - 0.4, 0], yaw: 0.3, pitch: 0.17, distance: width * 1.22 + 3.4, fieldOfView: camera.fieldOfView };
  camera.goHome(1);
  beams = designs.get(id) ?? {};
  [past, future] = [[], []];
  levelText.textContent = level.about;
  levelTip.textContent = level.tip;
  showLevels();
  redesign();
}

const trainSlider = slider('Train', {
  min: 0, max: 100, value: 0, show: (value) => (value === 0 ? 'On the left bank' : value >= 100 ? 'Across' : `${value}% of the way`),
  onInput: (value) => {
    if (mode === 'run' || mode === 'fall') return;
    if (!bridge.isStable) {
      trainSlider.set(0);
      lab.toast('This bridge would fold up. Join the beams into triangles from bank to bank first.');
      return;
    }
    if (fall) redesign();
    mode = 'build';
    const total = widthOf(level) + trainLength(level) + 1.5;
    apply(mix(START, total, value / 100));
    if (value === 0) forces = null;
    showNumbers();
    trainSlider.set(value);
  },
});
const sendButton = button('Send the train', send, { icon: 'play', class: 'chip primary' });
const toolButtons = choices('Material', [['wood', 'Wood', '🪵'], ['steel', 'Steel', '🔩'], ['erase', 'Eraser', '🧽']], tool, (next) => {
  tool = next;
  audio.play('tap');
}, 'tools-row');
const mirrorButton = button('Mirror', () => {
  isMirrored = !isMirrored;
  mirrorButton.setAttribute('aria-pressed', String(isMirrored));
  audio.play('select');
}, { 'aria-pressed': 'false' });
const blueprintButton = button('Blueprint', () => {
  toggleBlueprint();
  audio.play('hint');
}, { icon: 'hint', 'aria-pressed': 'false' });
function toggleBlueprint() {
  isBlueprint = !isBlueprint;
  blueprintButton.setAttribute('aria-pressed', String(isBlueprint));
  drawBlueprint();
}
const clearButton = button('Clear', () => {
  if (Object.keys(beams).length === 0) return;
  remember();
  erase(Object.keys(beams));
});

lab.section('Test it', el('div', { class: 'send-row' }, sendButton), results, trainSlider.element,
  el('div', { class: 'heat', 'aria-label': 'Colors: blue beams are squashed, red beams are pulled' }, el('span', {}, 'Squashed'), el('i'), el('span', {}, 'Pulled')),
  meters.stress.element, meters.sag.element, meters.cost.element);
lab.section('Canyon', levelButtons.element, levelText, levelTip);
lab.section('Help', el('div', { class: 'chips' }, blueprintButton, clearButton),
  el('p', { class: 'note' }, `Wood is $${MATERIALS.wood.price} a meter and light. Steel is $${MATERIALS.steel.price} a meter and much stronger. Bending is drawn 20 times larger than it is.`),
  el('p', { class: 'note' }, 'Keyboard: arrows move the marker, Enter starts and ends a beam, Shift and arrows turn the view.'));
lab.view.append(el('div', { class: 'lab-dock' }, toolButtons.element, mirrorButton, undoButton, redoButton));

// Dots and plans sit on whichever side faces the child.
let shownSide = 1;
stage.onFrame(() => {
  if (sideNow() === shownSide) return;
  shownSide = sideNow();
  drawDots();
  drawBlueprint();
});

openLevel('creek');
lab.begin();
