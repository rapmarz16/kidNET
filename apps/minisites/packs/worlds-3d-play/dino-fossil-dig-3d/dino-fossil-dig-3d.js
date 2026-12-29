import {
  Geometry, Node, box, clamp, cone, createOrbit, createWorld, cylinder, damp, dampAngle, extrude, hitPlane, lathe, lerp, material, mixColor, plane, quat, rgb, rock, seeded, smooth, sphere, tube, v3,
} from '../shared/engine3d.js';
import { createGame, el, hum, play } from '../shared/kidnet-3d.js';
import { painted } from '../shared/scenery.js';
import { DINOSAURS } from './dinosaurs.js';

/** The block of sandstone, in cells: across, deep and high. */
const [ACROSS, DEEP, HIGH] = [9, 6, 3];
const CELLS = ACROSS * DEEP * HIGH;
/** From the bottom up: old layers are at the bottom, as in real rock. */
const STRATA = ['#a85c48', '#cf7a45', '#e5a558'];
const LAYERS = ['bottom', 'middle', 'top'];
const SOFT = '#f7dfa6';
/** Seconds of holding a tool still until it strikes again. */
const PACE = { chisel: 0.2, brush: 0.09 };
const TRAY_Z = 4.3;
const QUARTER = Math.PI / 2;

let dino, phase, cells, bones, tool, digging, strokeTime, care, tidy, radar, stage3d, held, chosen, party, factTimer, idle;

const game = createGame({
  title: '3D Fossil Dig & Assemble',
  emblem: '🦕',
  accent: '#ffb347',
  how: [
    ['🔨', 'Chip away hard rock with the chisel.'],
    ['🖌️', 'Pale sand means a bone is near. Brush it gently!'],
    ['🦴', 'Then drag each bone onto the skeleton. Turn it if it does not fit.'],
    ['👆', 'Drag the background to look around.'],
  ],
  levels: DINOSAURS.map(({ short }) => short),
  levelWord: 'Dig',
  isJourney: true,
  isYoung: true,
  load,
  start: () => showPhase(),
  onPause: () => {
    digging = null;
    scrape.set(0, 0.4);
  },
});

const world = createWorld(game.stage, { label: 'A block of sandstone with dinosaur bones inside' });
const orbit = createOrbit(world, {
  nearest: 6, farthest: 22, lowest: 0.05, highest: 1.4, canDrag: (event) => !game.isPlaying() || !touchesSomething(event),
});
const scrape = hum({ from: 240, sharp: 1.2 });

// --- Controls ------------------------------------------------------------------------

game.button({ label: 'Look from the left', mark: '⟲', key: 'q', side: 'left', onPress: () => orbit.nudge(-0.7) });
game.button({ label: 'Look from the right', mark: '⟳', key: 'e', side: 'left', onPress: () => orbit.nudge(0.7) });
const toolButtons = {
  chisel: game.button({ label: 'Chisel, for hard rock', mark: '🔨', key: 'c', onPress: () => takeTool('chisel') }).node,
  brush: game.button({ label: 'Brush, for soft sand', mark: '🖌️', key: 'b', onPress: () => takeTool('brush') }).node,
};
const radarButton = game.button({ label: 'Find a bone', mark: '📡', key: 'f', onPress: ping }).node;
const turnButton = game.button({ label: 'Turn the bone', mark: '↻', key: 'r', className: 'wide', onPress: turnBone }).node;
const hintButton = game.button({ label: 'Show me where it goes', mark: '💡', key: 'h', onPress: () => hint() }).node;
const factCard = el('p', { className: 'fact', hidden: true });
game.tray.append(factCard);

function takeTool(name) {
  tool = name;
  for (const [each, node] of Object.entries(toolButtons)) node.setAttribute('aria-pressed', String(each === name));
}

function showPhase() {
  const isDig = phase === 'dig';
  for (const node of [...Object.values(toolButtons), radarButton]) node.hidden = !isDig;
  for (const node of [turnButton, hintButton]) node.hidden = isDig;
  showChips();
}

function showChips() {
  const done = bones.filter((bone) => (phase === 'dig' ? bone.isFound : bone.isPlaced)).length;
  game.chip('bones', `🦴 ${done} / ${bones.length}`);
  game.chip('care', phase === 'dig' ? `💛 Care ${Math.round(care)}%` : '');
  game.setScore(points());
}

const points = () =>
  bones.reduce((sum, bone) => sum + (bone.isFound ? 10 : 0) + (bone.isPlaced ? 10 : 0), 0) + (phase === 'dig' ? 0 : Math.round(care / 2) + tidy * 5);

function tell(heading, text, seconds = 7) {
  factCard.replaceChildren(el('span', {}, el('b', {}, heading), text));
  factCard.hidden = false;
  clearTimeout(factTimer);
  factTimer = setTimeout(() => (factCard.hidden = true), seconds * 1000);
  game.say(`${heading}. ${text}`, { isQuiet: true });
}

// --- The dig -------------------------------------------------------------------------

const at = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= ACROSS || y >= HIGH || z >= DEEP ? null : cells[x + ACROSS * (z + DEEP * y)]);
const middleOf = (x, y, z) => [x - ACROSS / 2 + 0.5, y + 0.5, z - DEEP / 2 + 0.5];
const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

function load(level) {
  dino = DINOSAURS[level];
  world.clear();
  factCard.hidden = true;
  [phase, digging, strokeTime, care, tidy, radar, held, chosen, party, idle] = ['dig', null, 0, 100, 0, null, null, null, 0, 0];
  takeTool('chisel');
  const random = seeded(level * 97 + 13);
  world.setSky({
    top: '#3f8fdc', horizon: '#ffe3b8', ground: '#e0b27a', sunColor: '#ffe2a8', sunDirection: [0.5, 0.62, 0.42], clouds: 0.36,
    sunLight: [2.7, 2.25, 1.6], skyLight: [0.62, 0.7, 0.88], groundLight: [0.55, 0.42, 0.28], fog: 0.012,
  });
  world.shadow.radius = 11;
  world.shadow.center = [0, 1, 0];
  stage3d = world.group();
  buildDesert(random);
  buryBones(random);
  buildBlock(random);
  orbit.target = [0, 1.1, 0];
  orbit.distance = 12.5;
  orbit.yaw = 0.55;
  orbit.pitch = 0.72;
  orbit.settle();
}

/** A bone's shape, moved so that it turns around its own middle. */
function makeBone(part) {
  const shape = part.shape();
  const { low, high } = shape.data;
  const middle = v3.lerp(low, high, 0.5);
  return { ...part, shape: shape.at(v3.scale(middle, -1)), home: middle, size: v3.sub(high, low), isFound: false, isPlaced: false, turn: 0, misses: 0 };
}

const fossil = { color: '#f3dcae', shine: 0.35, gloss: 24, rim: 0.2 };

/** Lays every bone flat in its own space inside the block. */
function buryBones(random) {
  bones = dino.parts.map(makeBone);
  const taken = new Set();
  const byRoom = [...bones].sort((a, b) => b.size[0] * b.size[1] - a.size[0] * a.size[1]);
  byRoom.forEach((bone, index) => {
    const [long, tall] = [bone.size[0], bone.size[1]];
    const biggest = Math.max(long, tall);
    const span = clamp(biggest * 1.05, 2, 4);
    const isTurned = random() > 0.5;
    const sides = [Math.max(1, Math.round((long / biggest) * span)), Math.max(1, Math.round((tall / biggest) * span))].map((side) => Math.min(side, 4));
    let room = isTurned ? [sides[1], sides[0]] : sides;
    for (let tries = 0; ; tries++) {
      if (tries === 200) room = [Math.max(1, room[0] - 1), Math.max(1, room[1] - 1)];
      if (tries === 400) room = [1, 1];
      const y = tries < 60 ? (index + 2) % HIGH : Math.floor(random() * HIGH);
      const x = Math.floor(random() * (ACROSS - room[0] + 1));
      const z = Math.floor(random() * (DEEP - room[1] + 1));
      const own = [];
      for (let i = 0; i < room[0]; i++) for (let k = 0; k < room[1]; k++) own.push(x + i + ACROSS * (z + k + DEEP * y));
      if (own.some((cell) => taken.has(cell))) continue;
      own.forEach((cell) => taken.add(cell));
      bone.own = own;
      const place = middleOf(x + (room[0] - 1) / 2, y, z + (room[1] - 1) / 2);
      const across = isTurned ? [room[1], room[0]] : room;
      const scale = Math.min((across[0] * 0.94) / long, (across[1] * 0.94) / tall);
      bone.node = stage3d.group({ pos: v3.add(place, [0, -0.12, 0]), scale: [scale, scale, Math.min(scale, 0.7 / bone.size[2])] });
      bone.node.rot = quat.mul(quat.axis([0, 1, 0], isTurned ? QUARTER : 0), quat.axis([1, 0, 0], -QUARTER));
      bone.node.mesh(bone.shape, fossil);
      break;
    }
  });
}

function buildBlock(random) {
  const sand = new Set(bones.flatMap(({ own }) => own));
  const shapes = Array.from({ length: 4 }, () => box(0.99, 0.99, 0.99, 0.075).warp((p) => v3.along(p, [random() - 0.5, random() - 0.5, random() - 0.5], 0.05)).facet());
  const softShapes = Array.from({ length: 2 }, () => box(0.97, 0.97, 0.97, 0.2).warp((p) => v3.along(p, [random() - 0.5, random() - 0.5, random() - 0.5], 0.06)));
  const looks = STRATA.map((color) => [0, 1, 2].map((shade) => material({ color: mixColor(color, shade === 1 ? '#fff0d0' : '#5a2f2a', shade * 0.09), map: 'sandstone', uv: [0.5, 0.5], shine: 0.06, rim: 0.08 })));
  const softLook = material({ color: SOFT, map: 'sandstone', uv: [0.8, 0.8], shine: 0.03, rim: 0.2 });
  cells = Array.from({ length: CELLS }, (_, i) => {
    const [x, z, y] = [i % ACROSS, Math.floor(i / ACROSS) % DEEP, Math.floor(i / (ACROSS * DEEP))];
    const isSoft = sand.has(i);
    const node = stage3d.mesh(isSoft ? softShapes[i % 2] : shapes[Math.floor(random() * 4)], isSoft ? softLook : looks[y][Math.floor(random() * 3)], { pos: middleOf(x, y, z), rot: isSoft ? null : [0, Math.floor(random() * 4) * QUARTER, 0] });
    return { x, y, z, node, isSoft, isGone: false, strength: isSoft ? 3 : 2, full: isSoft ? 3 : 2, jolt: 0 };
  });
  hideInside();
}

/** Cells with rock on every side cannot be seen, so they are not drawn. */
function hideInside() {
  for (const cell of cells) {
    cell.node.isVisible = !cell.isGone && SIDES.some(([dx, dy, dz]) => {
      if (cell.y + dy < 0) return false;
      const next = at(cell.x + dx, cell.y + dy, cell.z + dz);
      return !next || next.isGone;
    });
  }
}

function buildDesert(random) {
  const cellsAcross = world.isSoftware ? 20 : 48;
  const dune = (x, z) => smooth(9, 26, Math.hypot(x, z)) * (Math.sin(x * 0.22) + Math.cos(z * 0.19 + x * 0.1) + 1.2) * 1.1;
  world.mesh(plane(110, 110, cellsAcross, cellsAcross, dune), { color: '#efc78a', map: 'sandstone', uv: [26, 26], shine: 0.02, rim: 0.03 }, { pos: [0, -0.06, 0] });
  world.mesh(box(ACROSS + 1.4, 0.3, DEEP + 1.4, 0.06), { color: '#8b5a3c', map: 'sandstone', uv: [0.3, 0.3], shine: 0.05 }, { pos: [0, -0.14, 0] });

  const things = new Geometry();
  // Posts and string mark the dig, as on a real one.
  const [px, pz] = [ACROSS / 2 + 1.1, DEEP / 2 + 1.1];
  const posts = [[-px, -pz], [0, -pz], [px, -pz], [px, 0], [px, pz], [0, pz], [-px, pz], [-px, 0]];
  posts.forEach(([x, z], i) => {
    things.add(cylinder(0.07, 0.06, 1.1, 8), { pos: [x, 0.5, z], color: '#a9713f' }).add(sphere(0.09, 8), { pos: [x, 1.06, z], color: '#ff6b4a' });
    const [nx, nz] = posts[(i + 1) % posts.length];
    if (i !== 4 && i !== 5) things.add(tube([[x, 0.9, z], [(x + nx) / 2, 0.8, (z + nz) / 2], [nx, 0.9, nz]], 0.018, 5), { color: '#fff3d0' });
  });
  // A tent, crates and buckets.
  const tent = extrude([[-1.7, 0], [1.7, 0], [0, 2.3]], 3.2, 0.02).paint('#f3f0e2');
  tent.add(extrude([[-0.62, 0], [0.62, 0], [0, 1.7]], 0.05), { pos: [0, 0.01, 1.62], color: '#6b5a48' });
  for (const z of [-1.62, 0, 1.62]) tent.add(tube([[-1.75, 0, z], [0, 2.36, z], [1.75, 0, z]], 0.05, 6), { color: '#d9783f' });
  things.add(tent, { pos: [-8.6, 0, -5.4], rot: [0, 0.75, 0] });
  for (const [x, z, y, turn] of [[-6.8, -1.6, 0.4, 0.3], [-7.4, -0.5, 0.4, -0.2], [-7.1, -1.1, 1.2, 0.7]]) {
    things.add(box(0.8, 0.8, 0.8, 0.04), { pos: [x, y, z], rot: [0, turn, 0], color: '#c08a52' });
    for (const side of [-0.3, 0.3]) things.add(box(0.86, 0.1, 0.86, 0.02), { pos: [x, y + side, z], rot: [0, turn, 0], color: '#94632f' });
  }
  things.add(lathe([[0, 0.04], [0.22, 0], [0.32, 0.5], [0.27, 0.48], [0.2, 0.08], [0, 0.08]], 16), { pos: [6.6, 0, 2.6], color: '#4aa3df' });
  for (let i = 0; i < 9; i++) {
    const angle = 0.5 + i * 0.7 + random() * 0.3;
    const far = 9.5 + random() * 9;
    const [x, z] = [Math.cos(angle) * far, Math.sin(angle) * far];
    if (Math.hypot(x + 8.6, z + 5.4) < 3.4) continue;
    const tall = 1.4 + random() * 1.6;
    const cactus = new Geometry().add(tube([[0, 0, 0], [0, tall * 0.5, 0], [0, tall, 0]], 0.26, 10)).add(sphere(0.26, 10), { pos: [0, tall, 0] });
    for (const side of [-1, 1]) {
      const from = tall * (0.35 + random() * 0.2);
      cactus.add(tube([[0, from, 0], [side * 0.5, from + 0.04, 0], [side * 0.62, from + 0.25, 0], [side * 0.62, from + 0.7, 0]], 0.15, 8)).add(sphere(0.15, 8), { pos: [side * 0.62, from + 0.7, 0] });
    }
    cactus.paintBy((p) => mixColor('#3f7f45', '#8cc665', clamp(p[1] / tall, 0, 1)));
    cactus.add(sphere(0.1, 8), { pos: [0.08, tall + 0.24, 0], color: '#ff6fa5' });
    things.add(cactus, { pos: [x, dune(x, z), z], rot: [0, random() * 3, 0] });
  }
  for (let i = 0; i < 30; i++) {
    const [angle, far] = [random() * Math.PI * 2, 7.6 + random() * 16];
    const [x, z] = [Math.cos(angle) * far, Math.sin(angle) * far];
    things.add(rock(0.16 + random() * 0.4, i), { pos: [x, dune(x, z), z], scale: [1.2, 0.7, 1], color: mixColor('#c98d58', '#f0cf9c', random()) });
  }
  world.mesh(things, painted({ shine: 0.1 }));

  // Striped hills in the distance.
  const hills = new Geometry();
  for (let i = 0; i < 11; i++) {
    const angle = (i / 11) * Math.PI * 2 + random() * 0.3;
    const far = 36 + random() * 14;
    const [wide, tall] = [4 + random() * 5, 6 + random() * 7];
    const profile = [[wide * 1.35, 0], [wide * 1.1, tall * 0.35], [wide * 0.95, tall * 0.4], [wide * 0.85, tall * 0.75], [wide * 0.78, tall], [0, tall * 1.02]];
    const hill = lathe(profile, 13).warp((p) => [p[0] * (0.88 + random() * 0.2), p[1], p[2] * (0.88 + random() * 0.2)]).facet();
    hill.paintBy(([, y]) => ['#b3654a', '#d98d5a', '#c4704c', '#eab27c'][Math.floor((y / tall) * 5.9) % 4]);
    hills.add(hill, { pos: [Math.cos(angle) * far, -0.5, Math.sin(angle) * far], rot: [0, random() * 3, 0] });
  }
  world.mesh(hills, painted({ shine: 0.02, castsShadow: false }));
}

/** The first cell on a ray, found by walking through the block. */
function cellUnder(event) {
  const { from, way } = world.ray(event);
  let near = 0;
  let far = Infinity;
  const [low, high] = [[-ACROSS / 2, 0, -DEEP / 2], [ACROSS / 2, HIGH, DEEP / 2]];
  for (let axis = 0; axis < 3; axis++) {
    if (Math.abs(way[axis]) < 1e-9) {
      if (from[axis] < low[axis] || from[axis] > high[axis]) return null;
      continue;
    }
    const [a, b] = [(low[axis] - from[axis]) / way[axis], (high[axis] - from[axis]) / way[axis]];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  for (let along = near + 0.01; along < far; along += 0.04) {
    const point = v3.along(from, way, along);
    const cell = at(Math.floor(point[0] + ACROSS / 2), Math.floor(point[1]), Math.floor(point[2] + DEEP / 2));
    if (cell && !cell.isGone) return { cell, point };
  }
  return null;
}

/** One strike of the chisel, or one stroke of the brush. */
function strike({ cell, point }) {
  const isRight = cell.isSoft === (tool === 'brush');
  cell.jolt = 1;
  idle = 0;
  play(tool === 'chisel' ? 'chip' : 'brush', 0.7);
  const colors = cell.isSoft ? [SOFT, '#fff3cf'] : [STRATA[cell.y], '#f3d3a4'];
  const out = v3.unit(v3.sub(world.camera.pos, point));
  world.burst({ pos: point, count: 5, colors, kind: 'puff', speed: 0.9, up: 0.5, size: 0.24, life: 0.8, gravity: -0.2, direction: out, cone: 0.8 });
  if (tool === 'chisel') world.burst({ pos: point, count: 6, colors, kind: 'ball', speed: 3, up: 1.6, size: 0.055, life: 0.8, gravity: 10, direction: out, cone: 0.9 });
  if (isRight) cell.strength -= 1;
  else {
    cell.strength -= 0.34;
    if (cell.isSoft) care = Math.max(0, care - 1.5);
    if (cell.strength > 0) game.say(cell.isSoft ? 'Careful! Soft sand needs the brush 🖌️' : 'Hard rock! Use the chisel 🔨');
    showChips();
  }
  if (cell.strength <= 0.01) breakCell(cell);
}

function breakCell(cell) {
  if (cell.isGone) return;
  cell.isGone = true;
  const colors = cell.isSoft ? [SOFT, '#fff3cf'] : [STRATA[cell.y], '#f3d3a4', '#8b4c3a'];
  world.burst({ pos: cell.node.pos, count: 12, colors, kind: 'puff', speed: 1.4, up: 0.6, spread: 0.4, size: 0.4, life: 1, gravity: -0.1 });
  if (!cell.isSoft) {
    play('crash', 0.35);
    world.burst({ pos: cell.node.pos, count: 14, colors, kind: 'confetti', speed: 3, up: 3, spread: 0.4, size: 0.1, life: 1, gravity: 12 });
  }
  hideInside();
  const index = cells.indexOf(cell);
  const bone = bones.find(({ own }) => own.includes(index));
  if (bone && !bone.isFound) {
    const left = bone.own.filter((own) => !cells[own].isGone);
    // The last grains fall off by themselves.
    if (left.length <= Math.floor(bone.own.length * 0.25)) free(bone, left);
  }
}

function free(bone, left) {
  bone.isFound = true;
  bone.lift = 0;
  for (const index of left) breakCell(cells[index]);
  play('gem');
  world.burst({ pos: bone.node.pos, count: 26, colors: ['#ffe9a8', '#ffffff', '#ffc34d'], kind: 'sparkle', speed: 3, up: 1.5, size: 0.3, life: 1.1, gravity: 1 });
  const layer = LAYERS[cells[bone.own[0]].y];
  tell(`You found the ${bone.name.toLowerCase()}!`, `It was in the ${layer} layer. The deeper the layer, the older the rock.`, 5);
  showChips();
  if (bones.every(({ isFound }) => isFound)) party = 1.9;
}

/** Shows where the nearest hidden bone is. */
function ping() {
  const hidden = bones.filter(({ isFound }) => !isFound).sort((a, b) => b.node.pos[1] - a.node.pos[1]);
  if (hidden.length === 0) return;
  radar = { bone: hidden[0], left: 3.2 };
  idle = 0;
  play('snap');
  game.say('Dig where it glows!');
}

// --- The museum ----------------------------------------------------------------------

function openMuseum() {
  phase = 'build';
  world.clear();
  world.setSky({
    top: '#141a3c', horizon: '#3a3560', ground: '#241f3c', sunColor: '#fff0d0', sunDirection: [0.35, 0.8, 0.5], sunDisc: 0, sunGlow: 0.2, clouds: 0, stars: 0.35,
    sunLight: [2.5, 2.2, 1.8], skyLight: [0.62, 0.66, 0.95], groundLight: [0.42, 0.34, 0.36], fog: 0.012, exposure: 0.72,
  });
  world.shadow.radius = 9;
  world.shadow.center = [0, 2, 0];
  buildHall();
  stage3d = world.group();
  let [low, high] = [[Infinity, Infinity], [-Infinity, -Infinity]];
  for (const { home, size } of bones) {
    low = low.map((part, i) => Math.min(part, home[i] - size[i] / 2));
    high = high.map((part, i) => Math.max(part, home[i] + size[i] / 2));
  }
  // Tall skeletons are made smaller, so that every dinosaur fits the hall.
  const fit = Math.min(8.4 / (high[0] - low[0]), 4.6 / high[1]);
  const across = -((low[0] + high[0]) / 2) * fit;
  const gap = Math.min(1.5, 10.4 / bones.length);
  // Laid out in a mixed-up order.
  const order = bones.map((_, i) => (i * 3 + 1) % bones.length);
  bones.forEach((bone, i) => {
    const home = [bone.home[0] * fit + across, bone.home[1] * fit + 0.5, 0];
    const small = Math.min(1.25 / Math.max(...bone.size), fit);
    const slot = [(order.indexOf(i) - (bones.length - 1) / 2) * gap, 1.02, TRAY_Z];
    bone.ghost = stage3d.mesh(bone.shape, material({ color: '#8fd0ff', alpha: 0.3, edge: 0.8, rim: 0.7, shine: 0.3, castsShadow: false }), { pos: home, scale: fit });
    bone.node = stage3d.group({ pos: [slot[0], 4 + i * 0.4, slot[2]], scale: small });
    bone.mesh = bone.node.mesh(bone.shape, { ...fossil });
    Object.assign(bone, { place: home, fit, small, slot, turn: 1 + ((i + game.level) % 3), angle: 0, misses: 0, isWaiting: false, glowing: 0, landed: 0 });
    if (i % 3 === 0) bone.turn = 0;
    bone.angle = bone.turn * QUARTER;
  });
  held = null;
  chosen = null;
  orbit.target = [0, 2.35, 1];
  orbit.distance = 11.5;
  orbit.yaw = 0;
  orbit.pitch = 0.26;
  showPhase();
  tell('Now build the skeleton!', `Drag each bone to its place. ${dino.meaning}`, 8);
}

function buildHall() {
  world.mesh(plane(46, 46), { color: '#8b86b8', map: 'marble', uv: [9, 9], shine: 1, gloss: 60, mirror: 0.18, rim: 0 });
  world.mesh(new Geometry()
    .add(cylinder(5.6, 5.4, 0.3, 48), { pos: [0, 0.15, 0], color: '#5a4a86' })
    .add(cylinder(5.15, 5.05, 0.2, 48), { pos: [0, 0.4, 0], color: '#d8b46a' }), { shine: 0.8, mirror: 0.12 });
  world.mesh(cylinder(4.95, 4.95, 0.06, 48), { color: '#e6c48e', map: 'sandstone', uv: [5, 1], shine: 0.05 }, { pos: [0, 0.49, 0] });
  world.mesh(box(12, 0.7, 1.7, 0.1), { color: '#7a4a30', map: 'wood', uv: [0.4, 1.4], shine: 0.6 }, { pos: [0, 0.35, TRAY_Z] });
  world.mesh(box(11.6, 0.06, 1.4, 0.02), { color: '#3c5fa8', shine: 0.1, rim: 0.3 }, { pos: [0, 0.73, TRAY_Z] });
  const columns = new Geometry();
  for (let i = 0; i < 9; i++) {
    const angle = Math.PI * (0.98 + (i / 8) * 1.04);
    const pos = [Math.cos(angle) * 12.5, 0, Math.sin(angle) * 12.5];
    columns.add(lathe([[0.95, 0], [0.95, 0.4], [0.7, 0.6], [0.6, 1], [0.55, 6.4], [0.8, 6.9], [0.95, 7.1], [0.95, 7.5]], 18), { pos, color: '#f0e6f5' });
    columns.add(box(5.2, 0.8, 1.1, 0.06), { pos: [Math.cos(angle + 0.065) * 12.5, 7.9, Math.sin(angle + 0.065) * 12.5], rot: [0, -angle + QUARTER, 0], color: '#d9c8e6' });
  }
  world.mesh(columns, { map: 'marble', uv: [1, 1], shine: 0.4, rim: 0.2 });
  const banners = new Geometry();
  for (let i = 0; i < 8; i++) {
    const angle = Math.PI * (0.98 + ((i + 0.5) / 8) * 1.04);
    banners.add(extrude([[-0.75, 0], [0, 0.5], [0.75, 0], [0.75, 4], [-0.75, 4]], 0.06), { pos: [Math.cos(angle) * 12.3, 3, Math.sin(angle) * 12.3], rot: [0, -angle - QUARTER, 0], color: ['#e2574c', '#3f9f8f', '#e6a23c', '#5a78d6'][i % 4] });
  }
  world.mesh(banners, { shine: 0.1, rim: 0.2 });
  world.lights = [
    { pos: [-3.5, 5.5, 4], color: [7, 5, 3], range: 11 }, { pos: [4, 5.5, 3.5], color: [4, 5, 8], range: 11 }, { pos: [0, 3, -7], color: [6, 3, 7], range: 10 },
  ];
}

const waitingBones = () => bones.filter(({ isPlaced }) => !isPlaced);

function boneUnder(event) {
  const hit = world.pick(event, waitingBones().map(({ node }) => node));
  if (hit) return waitingBones().find(({ node }) => node === hit.node);
  // Thin bones are hard to hit, so close is good enough.
  let best = null;
  const frame = world.surface.getBoundingClientRect();
  for (const bone of waitingBones()) {
    const [x, y] = world.project(bone.node.pos);
    const far = Math.hypot(event.clientX - frame.left - x, event.clientY - frame.top - y);
    if (far < 44 && (!best || far < best.far)) best = { bone, far };
  }
  return best?.bone ?? null;
}

function touchesSomething(event) {
  if (phase === 'dig') return cellUnder(event) !== null;
  return phase === 'build' && (boneUnder(event) !== null || (chosen !== null && isNearHome(chosen, event)));
}

function isNearHome(bone, event) {
  const frame = world.surface.getBoundingClientRect();
  const [x, y] = world.project(bone.place);
  const [ex] = world.project(v3.add(bone.place, [(bone.size[0] * bone.fit) / 2, 0, 0]));
  const [, ey] = world.project(v3.add(bone.place, [0, (bone.size[1] * bone.fit) / 2, 0]));
  const reach = Math.max(64, Math.min(frame.width, frame.height) * 0.1);
  const [dx, dy] = [event.clientX - frame.left - x, event.clientY - frame.top - y];
  return Math.abs(dx) < Math.max(reach, Math.abs(ex - x)) && Math.abs(dy) < Math.max(reach, Math.abs(ey - y));
}

function drop(bone, event) {
  if (isNearHome(bone, event)) return settle(bone);
  bone.misses += 1;
  play('oops');
  if (bone.misses >= 2) hint(bone);
  else game.say('Not there. Try again!');
}

/** The bone is in the right place, and fits if it is the right way round. */
function settle(bone) {
  bone.isWaiting = true;
  if (bone.turn % 4 !== 0) {
    play('snap');
    game.say('Right place! Now turn it ↻');
    return;
  }
  bone.isWaiting = false;
  bone.isPlaced = true;
  bone.landed = 1;
  if (bone.misses === 0) tidy += 1;
  chosen = null;
  play('land');
  play('coin');
  world.burst({ pos: bone.place, count: 30, colors: ['#ffe9a8', '#ffffff', '#9fd4ff'], kind: 'sparkle', speed: 3, up: 1, spread: 0.4, size: 0.28, life: 1, gravity: 1 });
  tell(bone.name, bone.fact, 9);
  showChips();
  if (waitingBones().length === 0) {
    party = 5.5;
    play('win');
    tell(dino.name, dino.wow, 12);
  }
}

function turnBone() {
  if (!chosen) return game.say('Choose a bone first');
  chosen.turn = (chosen.turn + 1) % 4;
  chosen.goal = (chosen.goal ?? chosen.angle) + QUARTER; // Always the same way round, even from the last quarter to the first.
  play('turn');
  if (chosen.isWaiting && chosen.turn === 0) settle(chosen);
}

function hint(bone = chosen ?? waitingBones()[0]) {
  if (!bone) return;
  choose(bone);
  bone.glowing = 3;
  bone.misses = Math.max(1, bone.misses);
  game.say(`${bone.name}: look for the glow!`);
}

function choose(bone) {
  if (chosen && chosen !== bone) chosen.isWaiting = false;
  if (chosen !== bone) game.say(bone.name, { isQuiet: true });
  chosen = bone;
}

// --- Fingers -------------------------------------------------------------------------

const { surface } = world;
surface.addEventListener('pointerdown', (event) => {
  if (!game.isPlaying() || event.button !== 0 || digging || held || party > 0) return;
  if (phase === 'dig') {
    const hit = cellUnder(event);
    if (!hit) return;
    surface.setPointerCapture(event.pointerId);
    digging = { id: event.pointerId, clientX: event.clientX, clientY: event.clientY, last: hit.cell };
    strokeTime = 0;
    strike(hit);
    return;
  }
  const bone = boneUnder(event);
  if (bone) {
    surface.setPointerCapture(event.pointerId);
    choose(bone);
    held = { id: event.pointerId, bone, x: event.clientX, y: event.clientY, hasMoved: false, pos: bone.node.pos };
    bone.isWaiting = false;
    play('tap');
  } else if (chosen && isNearHome(chosen, event)) drop(chosen, event);
});
surface.addEventListener('pointermove', (event) => {
  if (digging?.id === event.pointerId) Object.assign(digging, { clientX: event.clientX, clientY: event.clientY });
  if (held?.id !== event.pointerId) return;
  if (Math.hypot(event.clientX - held.x, event.clientY - held.y) > 9) held.hasMoved = true;
  if (!held.hasMoved) return;
  const facing = v3.unit(v3.sub(world.camera.pos, world.camera.target));
  // A little in front of the skeleton, so that it never hides behind other bones.
  held.pos = hitPlane(world.ray(event), v3.along([0, 2.4, 0], facing, 1.6), facing) ?? held.pos;
});
for (const type of ['pointerup', 'pointercancel']) {
  surface.addEventListener(type, (event) => {
    if (digging?.id === event.pointerId) digging = null;
    if (held?.id !== event.pointerId) return;
    const { bone, hasMoved } = held;
    held = null;
    if (hasMoved && type === 'pointerup' && game.isPlaying()) drop(bone, event);
  });
}

// --- Every frame ---------------------------------------------------------------------

const brushTool = new Node();
brushTool.mesh(new Geometry()
  .add(cylinder(0.09, 0.07, 1.1, 10), { pos: [0, 0.95, 0], color: '#d9783f' }).add(cylinder(0.12, 0.12, 0.2, 10), { pos: [0, 0.38, 0], color: '#cfd6e4' })
  .add(lathe([[0, 0], [0.16, 0.02], [0.2, 0.16], [0.12, 0.34]], 12), { color: '#fff0cf' }), { shine: 0.6 });
const chiselTool = new Node();
chiselTool.mesh(new Geometry()
  .add(cylinder(0.07, 0.07, 0.8, 8), { pos: [0, 0.62, 0], color: '#c9d2e2' }).add(cone(0.075, 0.26, 8), { pos: [0, 0.13, 0], rot: [Math.PI, 0, 0], color: '#eef3fb' })
  .add(cylinder(0.12, 0.12, 0.34, 10), { pos: [0, 0.98, 0], color: '#e2554a' }), { shine: 1, mirror: 0.2 });

world.run((seconds) => {
  if (game.isPlaying()) {
    if (phase === 'dig') dig(seconds);
    if (party > 0) {
      party -= seconds;
      if (party <= 0 && phase === 'dig') openMuseum();
      else if (party <= 0) finish();
    }
  } else if (phase === 'dig') orbit.yaw += seconds * 0.1;
  if (phase === 'build') showMuseum(seconds);
  else showDig(seconds);
  orbit.update(seconds);
});

function dig(seconds) {
  idle += seconds;
  if (idle > 14 && party <= 0) ping();
  if (digging) {
    const hit = cellUnder(digging);
    strokeTime += seconds;
    if (hit && (hit.cell !== digging.last || strokeTime > PACE[tool]) && strokeTime > PACE[tool] * 0.5) {
      strokeTime = 0;
      digging.last = hit.cell;
      strike(hit);
    }
    scrape.set(hit && tool === 'brush' ? 0.25 : 0, 1);
    digging.point = hit?.point ?? null;
  } else scrape.set(0, 1);
}

function showDig(seconds) {
  for (const [name, node] of [['brush', brushTool], ['chisel', chiselTool]]) {
    const isUsed = Boolean(digging?.point) && tool === name;
    if (isUsed) {
      if (node.parent !== stage3d) stage3d.add(node);
      const swing = name === 'brush' ? Math.sin(world.time * 22) * 0.2 : 0;
      const lift = name === 'chisel' ? Math.max(0, 0.22 - strokeTime * 1.6) : 0;
      const out = v3.unit(v3.sub(world.camera.pos, digging.point));
      node.rot = quat.between([0, 1, 0], v3.unit(v3.add(out, [0.3 + swing, 0.9, 0])));
      node.pos = v3.along(v3.add(digging.point, [swing, 0, 0]), out, 0.05 + lift);
    }
    node.isVisible = isUsed;
  }
  for (const cell of cells) {
    if (cell.isGone) continue;
    cell.jolt = Math.max(0, cell.jolt - seconds * 6);
    const worn = cell.strength / cell.full;
    cell.node.scale = lerp(0.8, 1, worn) * (1 - cell.jolt * 0.05);
  }
  for (const bone of bones) {
    if (!bone.isFound) continue;
    bone.lift = Math.min(1, bone.lift + seconds * 0.7);
    const rise = Math.sin(bone.lift * QUARTER);
    bone.node.pos[1] += rise * seconds * (bone.lift < 1 ? 3.4 : 0);
    bone.node.rot = quat.mul(quat.axis([0, 1, 0], seconds * 1.4), bone.node.rot);
    if (bone.lift >= 1) bone.node.scale = bone.node.scale.map((part) => part * Math.exp(-seconds * 4));
    bone.node.isVisible = bone.node.scale[0] > 0.02;
  }
  if (radar) {
    radar.left -= seconds;
    const beat = (world.time * 1.4) % 1;
    for (const index of radar.bone.own) {
      const { x, y, z } = cells[index];
      const pos = middleOf(x, y, z);
      // Marks shine through the rock: they are drawn on top of the block, straight above the bone.
      let top = HIGH - 1;
      while (top > y && at(x, top, z).isGone) top -= 1;
      world.sprite({ pos: [pos[0], top + 1.12, pos[2]], size: 0.35 + beat * 0.5, color: '#ffe27a', alpha: 1 - beat, kind: 'ring' });
      world.sprite({ pos: [pos[0], top + 1.15, pos[2]], size: 0.5, color: '#fff2b8', alpha: 0.55 });
    }
    if (radar.left <= 0 || radar.bone.isFound) radar = null;
  }
}

function showMuseum(seconds) {
  const isParty = party > 0 || waitingBones().length === 0;
  const beat = world.time * 5;
  bones.forEach((bone, i) => {
    const { node } = bone;
    const isHeld = held?.bone === bone && held.hasMoved;
    const isUp = bone === chosen;
    let goal = isUp ? v3.add(bone.slot, [0, 0.55, 0.1]) : bone.slot;
    let size = isUp ? bone.small * 1.15 : bone.small;
    if (isHeld) [goal, size] = [held.pos, bone.fit];
    if (bone.isWaiting) [goal, size] = [v3.add(bone.place, [0, 0, 1.2]), bone.fit];
    if (bone.isPlaced) [goal, size] = [bone.place, bone.fit];
    node.pos = v3.damp(node.pos, goal, isHeld ? 26 : 9, seconds);
    node.scale = damp(node.scale, size, 9, seconds);
    if (bone.goal !== undefined) bone.angle = damp(bone.angle, bone.goal, 12, seconds);
    else bone.angle = dampAngle(bone.angle, bone.turn * QUARTER, 12, seconds);
    const sway = isUp && !isHeld && !bone.isWaiting ? Math.sin(world.time * 2) * 0.35 : 0;
    // A finished skeleton comes to life for a little dance.
    const dance = isParty ? Math.sin(beat + i * 0.9) * 0.07 : 0;
    node.rot = quat.mul(quat.axis([0, 1, 0], sway), quat.axis([0, 0, 1], bone.angle + dance));
    if (isParty) node.pos[1] = bone.place[1] + Math.abs(Math.sin(beat * 0.5)) * 0.16;
    bone.landed = Math.max(0, bone.landed - seconds * 1.6);
    bone.mesh.material.emissive = v3.scale(rgb('#ffc34d'), bone.landed * 0.7 + (isUp ? 0.06 : 0));
    bone.glowing = Math.max(0, bone.glowing - seconds);
    bone.ghost.isVisible = !bone.isPlaced;
    const pulse = bone.glowing > 0 ? 0.55 + Math.sin(world.time * 9) * 0.35 : 0;
    bone.ghost.material.alpha = 0.3 + pulse * 0.4;
    bone.ghost.material.emissive = v3.scale(rgb('#ffc34d'), pulse);
    if (bone.glowing > 0) world.sprite({ pos: bone.place, size: 1.4, color: '#ffd76a', alpha: pulse * 0.4 });
  });
  if (isParty && Math.random() < seconds * 14) {
    world.burst({ pos: [(Math.random() - 0.5) * 9, 6, (Math.random() - 0.5) * 4], count: 7, colors: ['#ff5a5f', '#ffd23f', '#3a86ff', '#59e3a7', '#ffffff'], kind: 'confetti', speed: 1.6, size: 0.08, life: 2.4, gravity: 2.4 });
  }
  if (isParty) orbit.yaw = Math.sin(world.time * 0.7) * 0.55;
}

function finish() {
  const total = Math.round(care / 2) + tidy * 5;
  game.finish({
    score: points(),
    heading: `${dino.short} is complete!`,
    stars: total >= 72 ? 3 : total >= 50 ? 2 : 1,
    lines: [dino.meaning, dino.lived, `💛 Care ${Math.round(care)}% · 🦴 ${tidy} of ${bones.length} placed first time`],
    meta: { care: Math.round(care) },
  });
}
