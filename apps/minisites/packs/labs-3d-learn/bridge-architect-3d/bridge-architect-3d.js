import {
  Lines, Mesh, Node, Points, clamp, mix, normalize, prefersCalm, rgb, sphere,
} from '../shared/engine3d.js';
import { api, button, choices, el, slider, startLab } from '../shared/kidnet-lab3d.js';
import { LOOKS, SWATCHES, beamShapes, beamSkins, crossShape, pinShape, surfaceOf, tint } from './beams.js';
import { TRACK_WIDTH, canyon } from './canyon.js';
import { Collapse } from './collapse.js';
import { GUIDES, stepFor } from './guides.js';
import { coach, finishCard, levelMap, money, strengthCheck } from './hud.js';
import { LEVELS, PLAYGROUND, TRAINS } from './levels.js';
import { makeCar } from './trains.js';
import {
  CARS, MATERIALS, beamsBetween, carsAt, cellOf, isOnGrid, isShaken, keyOf, lengthOf, limitOf, loadsAt, mirrored, sidewaysAt,
  starsFor, suggestFix, testBridge, trainLength, widthOf,
} from './truss.js';

const REACH_PX = 36;
/** The train waits a little way back from the edge. */
const START = -1.6;
const [PUSH, PULL, CALM] = ['#1c62ff', '#ff2f22', '#e9edf0'];
const HEAT = [[0, '#3fae68'], [0.55, '#9ccb45'], [0.8, '#f6c02f'], [0.97, '#f08a24'], [1, '#e8392b']];
const BUILD_VIEW = { yaw: 0, pitch: 0.055, fieldOfView: 0.42 };

let level = LEVELS[0];
let beams = {};
let tool = 'wood';
let isMirrored = false;
let isBlueprint = false;
let isFlat = true;
let isFast = false;
/** What the colors on the beams mean: `strength`, `forces` or `plain`. */
let paint = 'strength';
/** `build`, `run`, `fall` or `done`. */
let mode = 'build';
let front = START;
let speed = 0;
let bridge = null;
/** The whole test, worked out again after every change, before any train leaves. */
let check = null;
let forces = null;
let fall = null;
let fallTime = 0;
let shake = 0;
let past = [];
let future = [];
let fix = null;
let isGuided = false;
let trainKind = 'medium';
/** The dot a beam starts from: chosen with a tap or the keyboard. */
let start = null;
let cursor = null;
let isDragging = false;
let saved = { stars: {}, best: {}, designs: {}, seen: [] };
let saveName = null;

const lab = startLab({
  slug: 'bridge-architect-3d', wing: 'learn', title: '3D Bridge & Truss Lab', look: 'day', mood: 'workshop', helpText: '',
  stage: {
    camera: { ...BUILD_VIEW, distance: 40, minDistance: 4, maxDistance: 200, minPitch: -0.12, maxPitch: 1.35, near: 0.4, far: 700 },
    world: { shadow: { center: [0, 0, 0], radius: 9, detail: 2048 }, fog: { color: '#d8ebf2', density: 0.002 } },
  },
});
const { stage, audio } = lab;
const isCalm = prefersCalm();

// --- Saving ---------------------------------------------------------------------------------------

/** Progress stays on this device, apart for every child. */
async function loadProgress() {
  try {
    const { profile } = await api('/api/session/me', { timeout: 4000 });
    saveName = `kidnet-bridges-${profile.id}`;
    const found = JSON.parse(localStorage.getItem(saveName) ?? 'null');
    if (!found) return;
    const pick = (value) => (value && typeof value === 'object' ? value : {});
    saved = { stars: pick(found.stars), best: pick(found.best), designs: {}, seen: Array.isArray(found.seen) ? found.seen : [] };
    // A design from an older version may not fit its canyon any more.
    for (const one of [...LEVELS, PLAYGROUND]) {
      const fits = Object.entries(pick(found.designs)[one.id] ?? {}).filter(([id, kind]) => one.materials.includes(kind) && beamsBetween(one, ...id.split('|'), kind)?.includes(id));
      if (fits.length > 0) saved.designs[one.id] = Object.fromEntries(fits);
    }
  } catch {
    // Without a session or storage the game still works. It just forgets.
  }
}
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 400);
}
function saveNow() {
  clearTimeout(saveTimer);
  if (!saveName) return;
  try {
    localStorage.setItem(saveName, JSON.stringify(saved));
  } catch {
    // Storage is full or switched off.
  }
}
addEventListener('pagehide', saveNow);

// --- Things in the scene ----------------------------------------------------------------------

const place = stage.add(new Node());
const skins = beamSkins();
let land = null;
let cars = [];
const beamNodes = new Map();
const pins = new Map();
const structure = new Node();
const dots = new Points([], { attenuate: true, soft: 0.08, additive: false, order: 6 });
const alarms = new Points([], { attenuate: true, soft: 0.9, additive: false, order: 5 });
const preview = new Lines([], { width: 9, order: 7, depthTest: false });
const plan = new Lines([], { width: 6, order: 6, depthTest: false });
const keepOut = new Lines([], { width: 3, order: 4, opacity: 0.85 });
const chosen = new Mesh(sphere(0.36, 18, 12), { color: '#ffd23e', emissive: '#a86a00', casts: false }, { visible: false });
const puffs = new Points([], { attenuate: true, soft: 1, additive: false, order: 8 });
const splashes = new Points([], { attenuate: true, soft: 0.5, additive: false, order: 8 });

const sideNow = () => (stage.camera.eye[2] >= 0 ? 1 : -1);
const pointOf = (key, z = sideNow() * TRACK_WIDTH) => {
  const [column, row] = cellOf(key);
  return [column * level.step, row * level.step, z];
};
const inScene = ([x, y, z]) => [x - widthOf(level) / 2, y, z];
const isBusy = () => mode === 'run' || mode === 'fall';
const allDots = () => {
  const list = [];
  for (let column = 0; column <= level.panels; column++) {
    for (let row = -level.down; row <= level.up; row++) if (isOnGrid(level, [column, row])) list.push(keyOf(column, row));
  }
  return list;
};

// --- The camera -----------------------------------------------------------------------------------

/** Far enough back to see the whole gap, with room for the controls. */
function buildView() {
  const { aspect } = stage.camera;
  const tall = Math.tan(BUILD_VIEW.fieldOfView / 2) / clamp(aspect, 0.55, 1);
  const width = widthOf(level);
  const top = Math.max(level.up * level.step + 1, 3.8);
  const low = -Math.max(level.down * level.step + 1.2, Math.min(level.depth, 4) * 0.8);
  // Bix talks at the top and the deck lies at the bottom, so the bridge gets the middle of the picture.
  const { height = 700 } = stage;
  const [above, below] = [Math.min(190, height * 0.27), Math.min(170, height * 0.25)];
  const distance = Math.max((width / 2 + 2.6) / (tall * aspect), (top - low) / 2 / (tall * (1 - (above + below) / height))) + TRACK_WIDTH;
  const seen = tall * distance * 2;
  return { ...BUILD_VIEW, distance, target: [0, (top + low) / 2 + ((above - below) / 2 / height) * seen, 0] };
}
function aim(seconds = 0.9) {
  const { camera } = stage;
  camera.home = buildView();
  Object.assign(camera, { minDistance: camera.home.distance * 0.3, maxDistance: camera.home.distance * 1.7 });
  camera.goHome(seconds);
}
function setFlat(next, seconds = 0.9) {
  isFlat = next;
  viewButton.setAttribute('aria-pressed', String(!isFlat));
  if (isFlat) aim(seconds);
  else stage.camera.flyTo({ ...buildView(), yaw: 0.55, pitch: 0.24 }, seconds);
}
new ResizeObserver(() => requestAnimationFrame(() => {
  if (land && isFlat && !isBusy()) aim(0.01);
})).observe(lab.view);

// --- The design -------------------------------------------------------------------------------------

function remember() {
  past.push({ ...beams });
  if (past.length > 100) past.shift();
  future = [];
}
function step(from, to) {
  if (from.length === 0 || isBusy()) return;
  to.push({ ...beams });
  beams = from.pop();
  audio.play('snap');
  redesign();
}

/** Call after every change to the beams. */
function redesign() {
  const wasAway = mode !== 'build';
  mode = 'build';
  fall = null;
  fix = null;
  forces = null;
  front = START;
  speed = 0;
  saved.designs[level.id] = beams;
  save();
  check = testBridge(level, beams);
  bridge = check.bridge;
  rebuild();
  trainSlider.set(0);
  finish.hide();
  if (wasAway && isFlat) aim();
  showNumbers();
  guide();
}

function rebuild() {
  structure.clear();
  beamNodes.clear();
  pins.clear();
  for (const { id, kind } of bridge.members) {
    const mesh = new Mesh(beamShapes[kind], { map: skins[kind] ?? null, color: LOOKS[kind], rough: surfaceOf(kind), rim: 0.1 });
    beamNodes.set(id, mesh);
    structure.add(mesh);
  }
  for (const { key, fixed } of bridge.joints) {
    const [column, row] = cellOf(key);
    const pin = new Mesh(pinShape, { color: fixed ? '#f2f5f7' : '#4d5a68', rough: 0.35 });
    pins.set(key, pin);
    structure.add(pin);
    // Bars between the two sides, wherever the train does not need the space.
    if (row !== 0 && (row < 0 || row * level.step >= 3.9) && column >= 0) pin.add(new Mesh(crossShape, { color: '#7d8c9a', rough: 0.4 }));
  }
  drawDots();
  drawPlan();
  showWarnings();
}

/** Every place a beam can go. Once one end is chosen, only the dots it can reach stay bright. */
function drawDots() {
  if (mode !== 'build') {
    dots.set([]);
    return;
  }
  const only = guidedDots();
  const size = clamp(widthOf(level) * 0.022, 0.24, 0.62);
  dots.set(allDots().map((key) => {
    const isJoint = bridge.jointOf(key) !== undefined;
    const canReach = !start || key === start || planned(start, key)?.length > 0;
    const isWanted = only?.includes(key);
    const isShown = canReach && (!only || isWanted);
    return {
      at: pointOf(key, sideNow() * (TRACK_WIDTH + 0.34)),
      size: size * (isWanted ? 1.7 : start && canReach ? 1.45 : isJoint ? 1.05 : 0.85),
      color: isWanted || level.supports[key] ? '#ffd23e' : isJoint ? '#ffffff' : '#eef6ff', opacity: isShown ? (isJoint || start ? 1 : 0.82) : 0.22,
    };
  }));
}

/** Dotted lines for the blueprint, for a lesson and for a tip. */
const dashed = (id, color, opacity = 1) => {
  const [a, b] = id.split('|').map((key) => pointOf(key, sideNow() * (TRACK_WIDTH + 0.3)));
  const count = Math.max(3, Math.round(lengthOf(level, id) / 0.55));
  return Array.from({ length: count }, (_, i) => {
    const at = (t) => a.map((part, k) => mix(part, b[k], t));
    return { from: at((i + 0.18) / count), to: at((i + 0.72) / count), color, opacity };
  });
};
function drawPlan() {
  const lines = [];
  if (mode === 'build') {
    const lesson = lessonStep();
    if (isBlueprint && level.example) lines.push(...Object.entries(level.example).filter(([id, kind]) => beams[id] !== kind).flatMap(([id, kind]) => dashed(id, tint(LOOKS[kind], '#ffffff', 0.35))));
    if (lesson?.missing) lines.push(...lesson.missing.flatMap((id) => dashed(id, '#ffd23e')));
    if (fix) lines.push(...dashed(fix.id, '#3dff9a'));
  }
  plan.visible = lines.length > 0;
  if (plan.visible) plan.set(lines);
}

// --- Warnings in the scene ---------------------------------------------------------------------------

/** The three beams in most trouble get a label, so nobody has to tell red from green. */
let troubled = [];
const warnings = [0, 1, 2].map((i) => stage.addLabel(() => troubled[i]?.at ?? null, '', { className: 'beam-warning', lift: 20, priority: 3 - i, isShown: () => Boolean(troubled[i]) }));
function showWarnings() {
  const isShown = mode === 'build' && check.isStable;
  const list = isShown ? bridge.members.map((member) => ({ member, ratio: check.worst[member.id].ratio })).filter(({ ratio }) => ratio > 1).sort((a, b) => b.ratio - a.ratio).slice(0, 3) : [];
  troubled = list.map(({ member: { a, b } }) => {
    const [p, q] = [bridge.joints[a], bridge.joints[b]];
    return { at: inScene([(p.x + q.x) / 2, (p.y + q.y) / 2, TRACK_WIDTH]) };
  });
  list.forEach(({ ratio }, i) => warnings[i].setText(`⚠ ${Math.min(999, Math.round(ratio * 100))}%`));
}
function ringLoose(time) {
  const isShown = mode === 'build' && !check.isStable && check.looseJoints.length > 0;
  alarms.visible = isShown;
  if (!isShown) return;
  const size = clamp(widthOf(level) * 0.05, 0.8, 1.5) * (1 + (isCalm ? 0 : Math.sin(time * 5) * 0.18));
  alarms.set(check.looseJoints.map((key) => {
    const [x, y] = spots[bridge.jointOf(key)];
    return { at: [x, y, sideNow() * (TRACK_WIDTH + 0.28)], size, color: '#ff8a1f', opacity: 0.85 };
  }));
}

// --- Drawing the bridge where it is now --------------------------------------------------------------

let spots = [];
/** Real bending is far too small to see, so it is drawn larger. */
const GROWN = 20;
const heatOf = (ratio) => {
  const next = HEAT.findIndex(([at]) => at >= ratio);
  if (next <= 0) return rgb(HEAT.at(next).at(1));
  const [[from, low], [to, high]] = [HEAT[next - 1], HEAT[next]];
  return tint(low, high, (ratio - from) / (to - from));
};

function findSpots(time) {
  if (fall) return bridge.joints.map((_, i) => [fall.points[i].x, fall.points[i].y]);
  // A bridge that is not finished swings the way it would fold.
  const swing = !bridge.isStable && !isDragging && mode !== 'done' ? level.step * (mode === 'run' ? 0.16 : 0.055) * (isCalm ? 0 : 1) : 0;
  const shifts = bridge.joints.map((_, i) => {
    if (forces) return forces.shift[i].map((part) => part * GROWN);
    return bridge.loose.reduce(([x, y], move, k) => {
      const now = Math.sin(time * (2.6 + k * 0.23) + k * 1.9) * swing;
      return [x + move[i][0] * now, y + move[i][1] * now];
    }, [0, 0]);
  });
  // Loose ends go along with whatever they hang on.
  for (const { a, b } of bridge.members.filter(({ isIdle }) => isIdle)) {
    if (bridge.joints[a].isIdle && !bridge.joints[b].isIdle) shifts[a] = shifts[b];
    if (bridge.joints[b].isIdle && !bridge.joints[a].isIdle) shifts[b] = shifts[a];
  }
  return bridge.joints.map(({ x, y }, i) => [x + shifts[i][0], y + shifts[i][1]]);
}

function colorBeam(node, member, i, time) {
  const { material } = node;
  const base = rgb(LOOKS[member.kind]);
  material.emissive = [0, 0, 0];
  if (member.kind === 'road' || fall || !check.isStable || paint === 'plain') {
    material.color = base;
    return;
  }
  const { ratio, force } = forces ? { ratio: forces.ratios[i], force: forces.forces[i] } : check.worst[member.id];
  if (paint === 'forces') {
    const amount = clamp(ratio) ** 0.62;
    material.color = tint(CALM, force < 0 ? PUSH : PULL, amount);
    material.emissive = material.color.map((part) => part * (0.1 + amount * 0.24));
  } else {
    const heat = heatOf(Math.min(1, ratio));
    material.color = tint(base, heat, 0.78);
    material.emissive = heat.map((part) => part * 0.16);
  }
  // A beam that is close to breaking flickers.
  if (ratio > 0.9 && !isCalm) material.emissive = material.emissive.map((part) => part + 0.16 * Math.max(0, Math.sin(time * (mode === 'run' ? 22 : 6))));
}

function pose(time) {
  spots = findSpots(time);
  bridge.joints.forEach(({ key }, i) => (pins.get(key).position = [...spots[i], 0]));
  const loose = new Map(fall?.loose.map((piece) => [piece.id, piece]));
  bridge.members.forEach((member, i) => {
    const node = beamNodes.get(member.id);
    const piece = loose.get(member.id);
    const [[ax, ay], [bx, by]] = [spots[member.a], spots[member.b]];
    if (piece) {
      node.position = [piece.x, piece.y, 0];
      node.rotation[2] = piece.angle;
    } else {
      node.position = [(ax + bx) / 2, (ay + by) / 2, 0];
      node.rotation[2] = Math.atan2(by - ay, bx - ax);
      node.size = [Math.hypot(bx - ax, by - ay), 1, 1];
    }
    colorBeam(node, member, i, time);
  });
  const height = (x) => {
    if (x <= 0 || x >= widthOf(level)) return 0;
    const i = Math.min(level.panels - 1, Math.floor(x / level.step));
    const [p, q] = [spots[bridge.jointOf(keyOf(i, 0))], spots[bridge.jointOf(keyOf(i + 1, 0))]];
    return mix(p[1], q[1], x / level.step - i);
  };
  const list = fall ? fall.cars : carsAt(level, front).map(({ middle, length }) => {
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

/** How hard the wind or the ground pushes at this moment, from -1 to 1. */
const pushAt = (time) => (level.quake ? Math.sin(time * 13) : level.wind ? Math.sin(time * 1.7) : 0);
function apply(at, side = 0) {
  front = at;
  if (!bridge.isStable) return;
  const loads = loadsAt(bridge, front);
  forces = bridge.solve(loads, sidewaysAt(bridge, loads, side));
}

function send() {
  if (isBusy()) {
    redesign();
    return;
  }
  lab.hideCard();
  finish.hide();
  if (mode === 'done') redesign();
  mode = 'run';
  fall = fix = forces = null;
  stopDrawing();
  front = START;
  speed = 0;
  drawDots();
  drawPlan();
  showWarnings();
  guide();
  audio.play('train');
  const home = buildView();
  stage.camera.flyTo({ yaw: 0.42, pitch: 0.15, distance: home.distance * 0.86, target: [-widthOf(level) * 0.12, home.target[1], 0], fieldOfView: home.fieldOfView }, 1.5);
  showNumbers();
}

function breakDown(broken) {
  mode = 'fall';
  fallTime = 0;
  fall = new Collapse(bridge, { broken, cars: carsAt(level, front), speed: Math.max(speed, 2.4), floor: -level.depth + 0.4 });
  fall.first = broken[0] ?? null;
  forces = null;
  shake = isCalm ? 0 : 0.35;
  for (const id of broken) {
    const { a, b, kind } = bridge.members.find((member) => member.id === id);
    const [x, y] = [0, 1].map((axis) => (spots[a][axis] + spots[b][axis]) / 2);
    for (let i = 0; i < 26; i++) drops.push({ x, y, z: (i % 2 ? 1 : -1) * TRACK_WIDTH, vx: (Math.random() - 0.5) * 7, vy: Math.random() * 6 - 1, vz: (Math.random() - 0.5) * 6, age: 0, color: kind === 'road' ? '#6e4e34' : LOOKS[kind], size: 0.22 });
    stage.camera.flyTo({ yaw: 0.3, pitch: 0.12, distance: buildView().distance * 0.72, target: inScene([x, y * 0.5 - level.depth * 0.18, 0]) }, 0.9);
  }
  audio.play('snap');
  audio.play('rumble');
}

function crossed() {
  mode = 'done';
  const count = starsFor(level, check);
  const isFirst = !saved.stars[level.id];
  if (!level.isFree) {
    saved.stars[level.id] = Math.max(saved.stars[level.id] ?? 0, count);
    saved.best[level.id] = Math.min(saved.best[level.id] ?? Infinity, check.cost);
    save();
  }
  audio.play(count === 3 || level.isFree ? 'fanfare' : 'success');
  lab.celebrate();
  const next = LEVELS[LEVELS.indexOf(level) + 1];
  const hasNext = next && !level.isFree;
  finish.won({
    level, check, count, best: saved.best[level.id] ?? check.cost,
    buttons: [
      hasNext && button('Next bridge', () => openLevel(next.id), { class: 'chip primary' }),
      button(count === 3 || level.isFree ? 'Keep building' : 'Improve it', redesign, { class: hasNext ? 'chip' : 'chip primary' }),
      button('Map', openMap),
    ].filter(Boolean),
  });
  if (isFirst) isGuided = false;
  showNumbers();
}

function failed() {
  mode = 'done';
  showNumbers();
  audio.play('tryAgain');
  finish.lost({
    title: fall?.first ? 'Snap! It broke.' : bridge.isStable ? 'The cables went slack!' : 'It folded up!',
    text: `${fall?.reason ?? (bridge.isStable ? 'Cables can only pull. Add beams that can push as well.' : 'Something could still swing. Join the beams into triangles from one bank to the other.')} Every engineer learns from a crash. Try again!`,
    buttons: [
      button('Fix the bridge', redesign, { class: 'chip primary' }),
      button('Help me fix it', () => {
        redesign();
        helpFix();
      }, { icon: 'hint' }),
    ],
  });
}

const reasonFor = (member, force) => {
  const what = member.kind === 'road' ? 'The road' : `A ${MATERIALS[member.kind].name.toLowerCase()} beam`;
  if (force >= 0) return `${what} was pulled apart.${member.kind === 'stone' ? ' Stone hates being pulled.' : ''}`;
  return member.slender > 1.3 && member.kind !== 'stone' ? `${what} was squashed until it buckled, because it is long and thin.` : `${what} was squashed too hard.`;
};

/** The check already knows where the bridge gives way. This finds what breaks there. */
function giveWay() {
  const loads = loadsAt(bridge, check.breaksAt);
  front = check.breaksAt;
  for (const side of isShaken(level) ? [0, -1, 1] : [0]) {
    const now = bridge.solve(loads, sidewaysAt(bridge, loads, side));
    if (now.isFloppy) return breakDown([]);
    const worst = now.ratios.reduce((most, ratio, i) => (ratio > now.ratios[most] ? i : most), 0);
    if (now.ratios[worst] <= 1) continue;
    const reason = reasonFor(bridge.members[worst], now.forces[worst]);
    breakDown([bridge.members[worst].id]);
    fall.reason = reason;
    return undefined;
  }
  return breakDown([]);
}

let chuff = 0;
function drive(seconds, time) {
  const total = widthOf(level) + trainLength(level) + 1.5;
  speed = Math.min(speed + seconds * 5, 2.4 + widthOf(level) * 0.14);
  const next = front + speed * seconds;
  if (!bridge.isStable) {
    front = next;
    if (front > 0.7) breakDown([]);
  } else if (!check.isSafe && next >= check.breaksAt) giveWay();
  else {
    apply(next, pushAt(time));
    if (front >= total) crossed();
    else if (check.stress > 0.75 && Math.random() < seconds * 0.6) audio.play('creak');
  }
  if ((chuff += seconds * speed) > 2.2) {
    chuff = 0;
    audio.play('train');
  }
  if (level.quake && !isCalm) shake = Math.max(shake, 0.05);
  if (mode === 'run' && !stage.camera.flight) {
    const wanted = clamp(front - trainLength(level) / 2, 0, widthOf(level)) - widthOf(level) / 2;
    stage.camera.goal.target[0] = mix(stage.camera.goal.target[0], wanted * 0.6, Math.min(1, seconds * 2));
  }
  trainSlider.set(clamp(Math.round(((front - START) / (total - START)) * 100), 0, 100));
}

stage.onFrame((seconds, time) => {
  if (!land) return;
  land.move(time, stage.camera.eye);
  if (isFlat && !isBusy() && mode !== 'done' && !stage.camera.flight) Object.assign(stage.camera.goal, { yaw: BUILD_VIEW.yaw, pitch: BUILD_VIEW.pitch });
  if (mode === 'run') for (let i = 0; i < (isFast ? 3 : 1) && mode === 'run'; i++) drive(seconds, time);
  else if (mode === 'fall') {
    // The first moment is in slow motion, so it is easy to see what gave way.
    const pace = seconds * (fallTime < 1.1 && !isFast ? 0.35 : 1);
    // Small steps keep the falling beams from stretching.
    for (let i = 0; i < 3; i++) fall.step(Math.min(pace, 0.04) / 3);
    fall.cars.forEach((car) => {
      if (car.hasLanded && !car.hasSplashed) {
        car.hasSplashed = true;
        audio.play('splash');
        splashAt(car.x);
      }
    });
    if ((fallTime += seconds) > 4) failed();
  }
  shake = Math.max(0, shake - seconds * 0.5);
  place.position = [-widthOf(level) / 2 + Math.sin(time * 61) * shake * 0.4, Math.sin(time * 73) * shake * 0.4, 0];
  pose(time);
  ringLoose(time);
  steam(seconds);
  moveHand(time);
});

// --- Steam, splinters and splashes ----------------------------------------------------------------------

let clouds = [];
let drops = [];
function steam(seconds) {
  if (mode === 'run' && level.train[0] === 'engine' && Math.random() < seconds * 9) {
    const [x, y] = cars[0].position;
    clouds.push({ x: x + 1.15, y: y + 2.85, z: 0, age: 0, drift: Math.random() - 0.5 });
  }
  clouds = clouds.filter((cloud) => (cloud.age += seconds) < 2.4);
  puffs.visible = clouds.length > 0;
  if (puffs.visible) puffs.set(clouds.map(({ x, y, z, age, drift }) => ({ at: [x - age * 0.9, y + age * 1.1, z + drift * age], size: 0.6 + age * 1.1, color: '#ffffff', opacity: 0.62 * (1 - age / 2.4) })));
  drops = drops.filter((drop) => (drop.age += seconds) < 1.3);
  splashes.visible = drops.length > 0;
  if (splashes.visible) splashes.set(drops.map(({ x, y, z, vx, vy, vz, age, color, size }) => ({ at: [x + vx * age, y + vy * age - 5 * age * age, z + vz * age], size, color, opacity: 1 - age / 1.3 })));
}
function splashAt(x) {
  const color = land.look.hasLava ? '#ffb04a' : '#e4f8ff';
  for (let i = 0; i < 46; i++) drops.push({ x, y: land.waterTop, z: 0, vx: (Math.random() - 0.5) * 6, vy: 3 + Math.random() * 5, vz: (Math.random() - 0.5) * 6, age: 0, color, size: 0.34 });
}

// --- Building by hand --------------------------------------------------------------------------------------------

function nearestDot(point, reach = REACH_PX, accept = () => true) {
  const only = guidedDots();
  let best = null;
  for (const key of allDots()) {
    if ((only && !only.includes(key)) || !accept(key)) continue;
    const at = stage.project(inScene(pointOf(key)));
    const away = at ? Math.hypot(at.x - point.x, at.y - point.y) : Infinity;
    if (away < reach && (!best || away < best.away)) best = { key, away };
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
function planned(from, to, kind = tool === 'erase' ? level.materials[0] : tool) {
  const list = from && to && from !== to ? beamsBetween(level, from, to, kind) : null;
  if (!list) return null;
  if (!isMirrored) return list;
  const other = beamsBetween(level, ...[from, to].map((key) => keyOf(level.panels - cellOf(key)[0], cellOf(key)[1])), kind) ?? [];
  return [...new Set([...list, ...other])];
}
function add(list, kind = tool) {
  const fresh = list.filter((id) => beams[id] !== kind);
  if (fresh.length === 0) return;
  const before = check.looseJoints.length;
  remember();
  beams = { ...beams, ...Object.fromEntries(fresh.map((id) => [id, kind])) };
  audio.play('place', fresh.length);
  redesign();
  if (before > 0 && check.isStable) audio.play('success');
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
  if (key) chosen.position = pointOf(key);
}
function stopDrawing() {
  start = cursor = null;
  isDragging = false;
  choose(null);
  preview.visible = false;
  tag.hidden = true;
}

/** A price tag that follows the beam being drawn, or says why it cannot go there. */
const tag = el('div', { class: 'beam-tag', hidden: true, 'aria-hidden': 'true' });
lab.view.append(tag);
function showTag(point, text, isBad = false) {
  tag.hidden = !text;
  if (!text) return;
  tag.textContent = text;
  tag.classList.toggle('is-bad', isBad);
  tag.style.transform = `translate(${Math.round(clamp(point.x, 70, stage.width - 70))}px, ${Math.round(Math.max(point.y - 62, 8))}px) translateX(-50%)`;
}
/** Where a finger points, on the side of the bridge that faces the child. */
function onPlane({ x, y }) {
  const { origin, direction } = stage.ray(x, y);
  const t = (sideNow() * TRACK_WIDTH - origin[2]) / (direction[2] || 1e-6);
  return [origin[0] + direction[0] * t + widthOf(level) / 2, origin[1] + direction[1] * t, sideNow() * TRACK_WIDTH];
}
function showPlan(from, to, point = null) {
  const list = planned(from, to) ?? [];
  const lines = list.map((id) => {
    const [a, b] = id.split('|').map((key) => pointOf(key));
    return { from: a, to: b, color: tint(LOOKS[tool] ?? '#ffffff', '#ffffff', 0.35) };
  });
  if (lines.length === 0 && point) {
    const end = onPlane(point);
    const reach = MATERIALS[tool].reach * level.step;
    const [x, y] = pointOf(from);
    const isTooLong = Math.hypot(end[0] - x, end[1] - y) > reach * 1.08;
    lines.push({ from: pointOf(from), to: end, color: isTooLong ? '#ff5a48' : '#ffffff', opacity: isTooLong ? 0.9 : 0.6 });
    showTag(point, isTooLong ? `Too long for ${MATERIALS[tool].name.toLowerCase()}` : '', true);
  } else if (point) {
    const cost = list.reduce((sum, id) => sum + lengthOf(level, id) * MATERIALS[tool].price, 0);
    showTag(point, `${money(Math.round(cost))} · ${list.reduce((sum, id) => sum + lengthOf(level, id), 0).toFixed(1)} m`);
  }
  preview.visible = lines.length > 0;
  if (preview.visible) preview.set(lines);
}

/** Drags the picture along in the flat view, where turning would only confuse. */
function pan(point) {
  let last = point;
  return {
    move: (next) => {
      const { camera } = stage;
      const scale = 1 / stage.pixels(1, camera.distance);
      camera.flight = null;
      const width = widthOf(level);
      camera.goal.target = [
        clamp(camera.goal.target[0] - (next.x - last.x) * scale, -width * 0.6, width * 0.6),
        clamp(camera.goal.target[1] + (next.y - last.y) * scale, -level.depth, level.up * level.step + 2), 0,
      ];
      last = next;
    },
  };
}

stage.onGrab = (point) => {
  if (isBusy()) return null;
  const free = () => (isFlat && mode === 'build' ? pan(point) : null);
  if (tool === 'erase') {
    const first = beamAt(point);
    if (!first) return free();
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
  if (!from) return free();
  let to = null;
  const stop = () => {
    isDragging = false;
    stopDrawing();
    drawDots();
  };
  return {
    isExclusive: true,
    move: (next) => {
      if (mode === 'done') redesign();
      if (!isDragging) {
        isDragging = true;
        start = from;
        lab.hideCard();
        choose(from);
        drawDots();
      }
      const target = nearestDot(next, REACH_PX * 1.4, (key) => planned(from, key)?.length > 0);
      if (target !== to) {
        to = target;
        if (to) audio.play('tap');
      }
      showPlan(from, to, next);
    },
    end: () => {
      // A tap ends here too, and has its own way of drawing.
      if (!isDragging) return;
      const list = planned(from, to);
      stop();
      if (list?.length > 0) add(list);
    },
    cancel: stop,
    tap: tapAt,
  };
};
stage.onTap = tapAt;

/** Tap a dot and then another to join them. The next beam goes on from there. */
function tapAt(point) {
  if (isBusy() || tool === 'erase') return;
  if (mode === 'done') redesign();
  if (start) {
    const to = nearestDot(point, REACH_PX * 1.2, (key) => key !== start && planned(start, key)?.length > 0);
    if (to) {
      const list = planned(start, to);
      stopDrawing();
      add(list);
      // Goes on from here, unless a lesson has its own idea of what comes next.
      if (!guidedDots()) begin(to);
      return;
    }
    stopDrawing();
    drawDots();
    return;
  }
  const onBeam = beamAt(point, 13);
  const dot = nearestDot(point, onBeam ? 17 : REACH_PX);
  if (dot) begin(dot);
  else inspect(onBeam ?? beamAt(point));
}
function begin(key) {
  start = key;
  lab.hideCard();
  choose(key);
  audio.play('tap');
  drawDots();
}

/** Tells what one beam feels, at its hardest moment or with the train where it is now. */
function inspect(id) {
  if (!id || isBusy()) return;
  const i = bridge.members.findIndex((member) => member.id === id);
  const member = bridge.members[i];
  const { name, price, about } = MATERIALS[member.kind];
  const { ratio, force } = forces ? { ratio: forces.ratios[i], force: forces.forces[i] } : check.worst[id];
  const state = !check.isStable ? 'Not tested yet' : Math.abs(force) <= 1 ? 'Resting' : force > 0 ? 'Pulled (tension)' : 'Squashed (compression)';
  const span = lengthOf(level, id) / level.step;
  const swaps = level.materials.filter((kind) => kind !== member.kind && MATERIALS[kind].reach >= span);
  audio.play('select');
  lab.showCard({
    title: `${name} beam`,
    color: SWATCHES[member.kind],
    text: member.isIdle ? 'This one has a loose end, so it carries nothing. Join its other end to something.' : ratio > 1 ? `Too weak! ${force < 0 && member.slender > 1.3 ? 'Long, thin beams buckle when they are squashed. Use something stronger, or split it with a triangle.' : 'Use something stronger here, or add beams to share the load.'}` : about,
    facts: [['It is', state], ...(check.isStable ? [['Works at', `${Math.round(ratio * 100)}% of its strength`], ['Force', `${Math.round(Math.abs(force))} kN`], ['Can take', `${Math.round(limitOf(member, force))} kN`]] : []), ['Length', `${member.length.toFixed(1)} m`], ['Price', money(Math.round(member.length * price))]],
    actions: [
      ...swaps.map((kind) => {
        const one = button(MATERIALS[kind].name, () => {
          lab.hideCard();
          add(withMirror(id), kind);
        }, { 'aria-label': `Change to ${MATERIALS[kind].name}` });
        one.prepend(el('i', { class: 'swatch', style: `background:${SWATCHES[kind]}` }));
        return one;
      }),
      button('Remove', () => {
        lab.hideCard();
        remember();
        erase(withMirror(id));
      }),
    ],
  });
}

// Building with the keyboard: arrows move a marker, Enter starts a beam and Enter again ends it.
stage.onKey = (event) => {
  if (event.shiftKey || isBusy()) return false;
  const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
  if (moves[event.key]) {
    if (mode === 'done') redesign();
    const [column, row] = cellOf(cursor ?? start ?? '0,0');
    const isMoving = cursor || start;
    const next = [column + (isMoving ? moves[event.key][0] * sideNow() : 0), row + (isMoving ? moves[event.key][1] : 0)];
    if (isOnGrid(level, next)) cursor = keyOf(...next);
    if (start) showPlan(start, cursor);
  } else if ((event.key === 'Enter' || event.key === ' ') && cursor) {
    const here = cursor;
    const list = start && planned(start, here);
    if (list?.length && tool === 'erase') {
      remember();
      erase(list);
    } else if (list?.length) add(list);
    // The next beam goes on from here, which makes long rows quick.
    start = start === here ? null : here;
    cursor = here;
    preview.visible = false;
    drawDots();
  } else if (event.key === 'Escape' && (start || cursor)) {
    stopDrawing();
    drawDots();
  } else return false;
  choose(cursor);
  event.preventDefault();
  return true;
};
addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey) || isBusy() || !map.element.hidden) return;
  const key = event.key.toLowerCase();
  if (key === 'z' && !event.shiftKey) step(past, future);
  else if (key === 'y' || key === 'z') step(future, past);
  else return;
  event.preventDefault();
});

// --- Bix: lessons and tips --------------------------------------------------------------------------------

const helper = coach();
const hand = el('div', { class: 'hand', 'aria-hidden': 'true', hidden: true }, '👆');
lab.view.append(helper.element, hand);

const lessonStep = () => (isGuided && mode === 'build' ? stepFor(level, { beams, check, tool }) : null);
function guidedDots() {
  const lesson = lessonStep();
  return lesson?.only ? lesson.missing.flatMap((id) => id.split('|')) : null;
}

/** Shows what comes next: a lesson, a tip, or nothing. */
function guide() {
  const lesson = lessonStep();
  for (const [name, one] of [['go', goButton], ...materialButtons]) one.classList.toggle('is-calling', lesson?.point === name);
  if (mode !== 'build') helper.hide();
  else if (lesson) {
    helper.say(lesson.say, [button('I’ll do it myself', () => {
      isGuided = false;
      guide();
      drawDots();
      drawPlan();
    }, { class: 'chip quiet' })]);
  } else if (fix) {
    helper.say(fixText(), [
      button('Add it for me', () => add([fix.id], fix.kind), { class: 'chip primary' }),
      button('No, thanks', () => {
        fix = null;
        guide();
        drawPlan();
      }),
    ]);
  } else if (Object.keys(beams).length === 0) helper.say(level.about);
  else helper.hide();
}
function fixText() {
  const name = MATERIALS[fix.kind].name.toLowerCase();
  if (fix.was) return `This ${MATERIALS[fix.was].name.toLowerCase()} beam works too hard. ${MATERIALS[fix.kind].name} would hold it!`;
  if (!check.isStable) return `The bridge can still swing. A ${name} beam on the green line would help to hold it.`;
  return `A ${name} beam on the green line would share the load.`;
}
function helpFix() {
  if (isBusy()) return;
  if (mode === 'done') redesign();
  stopDrawing();
  isGuided = false;
  if (check.isSafe) {
    guide();
    helper.say(check.cost > level.budget ? 'It holds! To save money, swap the dark green beams for something cheaper.' : 'It holds! There is nothing to fix. Press GO!');
    return;
  }
  fix = suggestFix(level, beams);
  audio.play('hint');
  guide();
  if (!fix) helper.say('This shape is hard to save. Switch on the blueprint and compare it with your bridge.');
  drawDots();
  drawPlan();
  checkSection.scrollIntoView({ block: 'nearest' });
}

/** A hand that shows the next drag, over and over. */
function moveHand(time) {
  const lesson = isDragging || start ? null : lessonStep();
  const id = lesson?.missing[0];
  const box = lesson?.point && (lesson.point === 'go' ? goButton : materialButtons.get(lesson.point))?.getBoundingClientRect();
  hand.hidden = !id && !box;
  if (hand.hidden) return;
  const t = isCalm ? 1 : (time * 0.55) % 1;
  let at;
  if (id) {
    // Always starts at something that is already there.
    const ends = id.split('|').sort((a, b) => (bridge.jointOf(b) !== undefined) - (bridge.jointOf(a) !== undefined));
    const [from, to] = ends.map((key) => stage.project(inScene(pointOf(key))));
    if (!from || !to) return;
    const move = clamp((t - 0.2) / 0.55);
    const eased = move * move * (3 - 2 * move);
    at = [mix(from.x, to.x, eased), mix(from.y, to.y, eased)];
    hand.style.opacity = t < 0.08 ? t / 0.08 : t > 0.88 ? (1 - t) / 0.12 : 1;
  } else {
    const view = lab.view.getBoundingClientRect();
    at = [box.left + box.width / 2 - view.left, box.top + box.height * 0.6 - view.top + Math.abs(Math.sin(time * 4)) * (isCalm ? 0 : 10)];
    hand.style.opacity = 1;
  }
  hand.style.transform = `translate(${at[0].toFixed(1)}px, ${at[1].toFixed(1)}px)`;
}

// --- Controls over the view -------------------------------------------------------------------------------

const undoButton = button('', () => step(past, future), { icon: 'undo', 'aria-label': 'Undo', title: 'Undo' });
const redoButton = button('', () => step(future, past), { icon: 'redo', 'aria-label': 'Redo', title: 'Redo' });
const goButton = button('GO!', send, { icon: 'play', class: 'go' });
const fastButton = button('Faster', () => {
  isFast = !isFast;
  fastButton.setAttribute('aria-pressed', String(isFast));
}, { 'aria-pressed': 'false', class: 'chip fast', hidden: true });
const eraseButton = button('Erase', () => pickTool('erase'), { 'aria-pressed': 'false' });
eraseButton.prepend(el('span', { class: 'chip-mark', 'aria-hidden': 'true' }, '🧽'));
const mirrorButton = button('Mirror', () => {
  isMirrored = !isMirrored;
  mirrorButton.setAttribute('aria-pressed', String(isMirrored));
  audio.play('select');
  if (isMirrored) lab.toast('Mirror is on: whatever you build on one side also appears on the other.');
}, { 'aria-pressed': 'false' });
mirrorButton.prepend(el('span', { class: 'chip-mark', 'aria-hidden': 'true' }, '🦋'));
const materialButtons = new Map();
const materialRow = el('div', { class: 'materials', role: 'group', 'aria-label': 'Material' });
function pickTool(next) {
  tool = next;
  lab.hideCard();
  stopDrawing();
  audio.play('tap');
  showTools();
  drawDots();
  guide();
}
function showTools() {
  for (const [kind, one] of materialButtons) one.setAttribute('aria-pressed', String(kind === tool));
  eraseButton.setAttribute('aria-pressed', String(tool === 'erase'));
}
function stockMaterials() {
  materialButtons.clear();
  for (const kind of level.materials) {
    const { name, price, about } = MATERIALS[kind];
    materialButtons.set(kind, el('button', { type: 'button', class: 'material', title: about, onclick: () => pickTool(kind) },
      el('i', { class: 'swatch', style: `background:${SWATCHES[kind]}` }), el('b', {}, name), el('span', {}, `$${price}/m`)));
  }
  materialRow.replaceChildren(...materialButtons.values());
  if (tool !== 'erase' && !level.materials.includes(tool)) tool = level.materials[0];
  showTools();
}
const levelPill = el('div', { class: 'level-pill' });
const budgetText = el('b', {});
const budgetBar = el('i', {});
const budgetPill = el('div', { class: 'budget', role: 'status', 'aria-label': 'Money spent' }, budgetText, el('div', { class: 'budget-bar', 'aria-hidden': 'true' }, budgetBar));
lab.view.append(
  el('div', { class: 'hud-top' }, button('Map', () => openMap(), { class: 'chip' }), levelPill, budgetPill),
  el('div', { class: 'deck' }, el('div', { class: 'deck-tools' }, eraseButton, mirrorButton, undoButton, redoButton, fastButton), materialRow, goButton),
);
const viewButton = button('3D', () => setFlat(!isFlat), { 'aria-pressed': 'false', 'aria-label': 'Look around in 3D', title: 'Look around in 3D' });
lab.tools.prepend(viewButton);
lab.onReset = () => setFlat(true);

// --- Panel ------------------------------------------------------------------------------------------------------------

const checker = strengthCheck();
const fixButton = button('Help me fix it', helpFix, { icon: 'hint', class: 'chip' });
const trainSlider = slider('Try it by hand: move the train', {
  min: 0, max: 100, value: 0, show: (value) => (value === 0 ? 'Waiting' : value >= 100 ? 'Across' : `${value}%`),
  onInput: (value) => {
    if (isBusy()) return;
    if (!bridge.isStable) {
      trainSlider.set(0);
      lab.toast('This bridge would fold up. Join the beams into triangles from bank to bank first.');
      return;
    }
    if (mode === 'done') {
      redesign();
      trainSlider.set(value);
    }
    const total = widthOf(level) + trainLength(level) + 1.5;
    apply(mix(START, total, value / 100));
    if (value === 0) forces = null;
  },
});
const legend = el('div', { class: 'legend' });
function showLegend() {
  legend.hidden = paint === 'plain';
  legend.dataset.paint = paint;
  legend.replaceChildren(el('span', {}, paint === 'forces' ? 'Squashed' : 'Relaxed'), el('i', { 'aria-hidden': 'true' }), el('span', {}, paint === 'forces' ? 'Pulled' : 'Breaks'));
}
const paintButtons = choices('Beam colors', [['strength', 'Strength'], ['forces', 'Push & pull'], ['plain', 'Material']], paint, (next) => {
  paint = next;
  showLegend();
  audio.play('tap');
}, 'paints');
showLegend();
const blueprintButton = button('Blueprint', () => {
  isBlueprint = !isBlueprint;
  blueprintButton.setAttribute('aria-pressed', String(isBlueprint));
  if (mode === 'done') redesign();
  drawPlan();
  audio.play('hint');
}, { 'aria-pressed': 'false' });
const lessonButton = button('Show me how', () => {
  if (isBusy()) return;
  if (Object.keys(beams).length > 0) remember();
  beams = {};
  isGuided = true;
  stopDrawing();
  pickTool(level.materials[0]);
  redesign();
});
const clearButton = button('Start over', () => {
  if (isBusy() || Object.keys(beams).length === 0) return;
  remember();
  erase(Object.keys(beams));
  lab.toast('All cleared. Undo brings it back.');
});
const levelTip = el('p', {});
const trainText = el('p', { class: 'note' });
const trainButtons = choices('Train', TRAINS.map(({ id, name, mark }) => [id, name, mark]), trainKind, (next) => {
  trainKind = next;
  level = { ...PLAYGROUND, train: TRAINS.find(({ id }) => id === next).train };
  bringTrain();
  redesign();
});
const checkSection = lab.section('Strength check', checker.element, el('div', { class: 'chips' }, fixButton));
const freeSection = lab.section('Your train', trainButtons.element);
lab.section('See the forces', paintButtons.element, legend, trainSlider.element);
lab.section('Bix’s tip', levelTip, trainText, el('div', { class: 'chips' }, blueprintButton, lessonButton, clearButton));
lab.section('How to build', el('ul', { class: 'how' },
  el('li', {}, 'Drag from dot to dot, or tap one dot and then the next.'),
  el('li', {}, 'Tap a beam to see what it feels, or to swap its material.'),
  el('li', {}, 'Yellow dots are held by rock or by a tower.'),
  el('li', {}, 'Drag the sky to move the picture. Press 3D to look around.'),
  el('li', {}, 'Keyboard: arrows move the marker, Enter starts and ends a beam.')),
el('p', { class: 'note' }, 'Bending is drawn 20 times larger than it really is.'));

function showNumbers() {
  const isOver = check.cost > level.budget;
  budgetText.textContent = level.isFree ? money(check.cost) : `${money(check.cost)} of ${money(level.budget)}`;
  budgetBar.style.width = level.isFree ? '0' : `${clamp(check.cost / level.budget) * 100}%`;
  budgetPill.classList.toggle('is-over', isOver);
  checker.show(level, check);
  undoButton.disabled = past.length === 0 || isBusy();
  redoButton.disabled = future.length === 0 || isBusy();
  goButton.querySelector('span').textContent = isBusy() ? 'Stop' : 'GO!';
  goButton.setAttribute('aria-label', isBusy() ? 'Stop the test' : check.isSafe ? 'Send the train' : 'Send the train. The bridge is not ready');
  goButton.dataset.state = isBusy() ? 'stop' : check.isSafe ? 'ready' : 'risky';
  fastButton.hidden = !isBusy();
  fixButton.hidden = isBusy() || check.isSafe;
  lab.view.classList.toggle('is-running', isBusy());
}

// --- Levels ----------------------------------------------------------------------------------------------------------

const finish = finishCard();
lab.view.append(finish.element);
const map = levelMap({ onChoose: (id) => openLevel(id), onClose: closeMap });
document.querySelector('.lab').append(map.element);
lab.panel.querySelector('.lab-mission-slot').remove();

function setMapOpen(isOpen) {
  lab.view.inert = lab.panel.inert = isOpen;
  stage.isPaused = isOpen;
}
function openMap() {
  if (isBusy()) redesign();
  lab.hideCard();
  map.open(saved, Boolean(land));
  setMapOpen(true);
}
function closeMap() {
  map.close();
  setMapOpen(false);
  stage.canvas.focus({ preventScroll: true });
}

function bringTrain() {
  place.children.filter((node) => cars.includes(node)).forEach((node) => place.remove(node));
  cars = level.train.map((kind, i) => makeCar(kind, i));
  place.add(cars);
  const weight = level.train.reduce((sum, kind) => sum + CARS[kind].load, 0);
  trainText.textContent = `Train: ${level.train.join(' + ')}. It weighs about ${Math.round(weight / 9.8)} tons.`;
}

function drawKeepOut() {
  const z = 0;
  keepOut.set((level.keepOut ?? []).flatMap(([left, low, right, high]) => {
    const [x1, x2, y1, y2] = [left * level.step + 0.35, right * level.step - 0.35, Math.max(low * level.step, -level.depth + 0.5), high * level.step - 0.75];
    const lines = [[[x1, y1], [x1, y2]], [[x1, y2], [x2, y2]], [[x2, y2], [x2, y1]]].map(([a, b]) => ({ from: [...a, z], to: [...b, z], color: '#ff5a48' }));
    for (let x = x1 + 1.2; x < x2; x += 1.6) lines.push({ from: [x, y2, z], to: [x - 0.7, y2 - 0.7, z], color: '#ff5a48', opacity: 0.8 });
    return lines;
  }));
}

function openLevel(id) {
  closeMap();
  finish.hide();
  lab.hideCard();
  stopDrawing();
  level = [...LEVELS, PLAYGROUND].find((one) => one.id === id);
  if (level.isFree) level = { ...level, train: TRAINS.find((one) => one.id === trainKind).train };
  place.clear();
  const width = widthOf(level);
  land = canyon(level);
  place.add(land.root, structure, dots, alarms, preview, plan, keepOut, chosen, puffs, splashes);
  bringTrain();
  drawKeepOut();
  [clouds, drops] = [[], []];
  const { look } = land;
  const sun = normalize([0.55, 0.85, 0.62]);
  stage.setWorld({
    sky: { top: look.sky[0], middle: look.sky[1], bottom: look.sky[2] },
    light: { position: sun.map((part) => part * 60), color: look.sun, strength: look.strength, ambient: look.ambient, sky: look.over, ground: look.under },
    shadow: { center: [0, -level.depth * 0.2, 0], radius: width * 0.78 + 2, detail: 2048 },
    fog: { color: look.sky[1], density: 0.04 / width },
  });
  beams = saved.designs[id] ?? {};
  [past, future] = [[], []];
  isGuided = Boolean(GUIDES[id]) && !saved.stars[id] && Object.keys(beams).length === 0;
  tool = isGuided ? level.materials[0] : level.gift ?? level.materials[0];
  isBlueprint = false;
  blueprintButton.setAttribute('aria-pressed', 'false');
  blueprintButton.hidden = freeSection.hidden = false;
  if (level.isFree) blueprintButton.hidden = true;
  else freeSection.hidden = true;
  lessonButton.hidden = !GUIDES[id];
  levelTip.textContent = level.tip;
  levelPill.replaceChildren(...[level.isFree ? null : el('b', {}, String(LEVELS.indexOf(level) + 1)), el('span', {}, level.name)].filter(Boolean));
  stockMaterials();
  mode = 'build';
  redesign();
  setFlat(true, 0.01);
  if (level.gift && !saved.seen.includes(level.gift)) showGift(level.gift);
}
function showGift(kind) {
  const { name, about, pull, push, price } = MATERIALS[kind];
  helper.hide();
  audio.play('success');
  finish.gift(name, about, kind, [['Pull', Math.min(1, pull / 500)], ['Push', Math.min(1, push / 500)], ['Price', price / 40]], () => {
    saved.seen.push(kind);
    save();
    finish.hide();
    guide();
  });
}

// Dots and plans sit on whichever side faces the child.
let shownSide = 1;
stage.onFrame(() => {
  if (!land || sideNow() === shownSide) return;
  shownSide = sideNow();
  drawDots();
  drawPlan();
});

await loadProgress();
if (Object.values(saved.stars).length > 0) openMap();
else openLevel('hop');
lab.begin();
