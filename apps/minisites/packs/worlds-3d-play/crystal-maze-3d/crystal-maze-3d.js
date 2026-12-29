import {
  Geometry, blob, box, clamp, cone, createWorld, crystal, cylinder, damp, dampAngle, gem, glow, lerp, mixColor, plane, rgb, seeded, sphere, torus, v3,
} from '../shared/engine3d.js';
import { clockText, createGame, el, play } from '../shared/kidnet-3d.js';
import { FLOORS, buildFloor } from './floors.js';

const BLOCK = 2.6;
const TALL = 2.7;
const EYE = 1.4;
const BODY = 0.42;
const WALK = 3.9;
const TURN = 2.3;
const KEY_COLORS = ['#ff4f7b', '#ffd23f', '#39e6ff', '#7dff8a'];
const KEY_NAMES = ['ruby', 'amber', 'sapphire', 'emerald'];
const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches;

let look, floor, walls, me, avatar, gate, keys, shards, torches, seen, time, found, got, height, random, lamp, fireflies;
let isAbove = false;
let isMap = true;

const game = createGame({
  title: 'Crystal Labyrinth 3D',
  emblem: '💠',
  accent: '#a98bff',
  how: [
    ['🕹️', 'Walk with the stick, the arrow keys or WASD. Drag the picture to look around.'],
    ['🔑', 'Find the key gems. They open the gate to the next floor.'],
    ['🦅', 'Lost? Fly up for a view from above, or switch between map and compass.'],
  ],
  levels: FLOORS.map(({ name }) => name),
  levelWord: 'Floor',
  isJourney: true,
  load,
  start: () => {
    game.say(look.name);
    showChips();
  },
});
const world = createWorld(game.stage, { label: 'A maze of crystal and stone at night' });
world.camera.near = 0.06;
const compass = el('canvas', { className: 'compass is-map', role: 'img', 'aria-label': 'Map of where you have been' });
compass.width = 220;
compass.height = 220;
const pen = compass.getContext('2d');
game.stage.append(compass);
game.stick({ label: 'Walk and turn' });
const mapButton = game.button({ label: 'Map or compass', mark: '🧭', key: 'c', onPress: toggleMap });
const viewButton = game.button({ label: 'View from above', mark: '🦅', key: 'v', onPress: toggleView });

function toggleMap() {
  isMap = !isMap;
  compass.classList.toggle('is-map', isMap);
  compass.setAttribute('aria-label', isMap ? 'Map of where you have been' : 'Compass pointing to the next goal');
  mapButton.node.firstChild.textContent = isMap ? '🧭' : '🗺️';
  play('tap');
}

function toggleView() {
  isAbove = !isAbove;
  viewButton.node.firstChild.textContent = isAbove ? '👁️' : '🦅';
  viewButton.node.setAttribute('aria-label', isAbove ? 'View from the ground' : 'View from above');
  viewButton.node.title = viewButton.node.getAttribute('aria-label');
  play('whoosh');
}

const showChips = () => {
  game.chip('keys', `🔑 ${found} / ${keys.length}`);
  game.chip('shards', `✨ ${got} / ${shards.length}`);
  game.chip('time', `⏱ ${clockText(time)}`);
};

// --- Building a floor ----------------------------------------------------------------

/** Deeply saturated linear light so glowing crystals keep rich color instead of washing out pale. */
const deepGlow = (hex, power) => v3.scale(rgb(hex).map((part) => part ** 2.6), power);

const spot = (x, z) => [x * BLOCK, 0, z * BLOCK];

function load(level) {
  look = FLOORS[level];
  floor = buildFloor(level);
  random = seeded(look.seed * 3);
  world.clear();
  world.setSky({
    top: '#0a0f34', horizon: '#3a2f78', ground: '#0a0a20', sunColor: '#dfe8ff', sunDirection: [-0.35, 0.62, 0.45],
    clouds: 0.42, cloudColor: '#4a4a92', stars: 1, nebula: ['#5b2fa0', '#1f5fae'], nebulaAmount: 0.45, sunGlow: 0.8,
    sunLight: [0.62, 0.72, 1.15], skyLight: [0.3, 0.32, 0.62], groundLight: [0.16, 0.14, 0.27], fog: 0.02, exposure: 0.95,
  });
  world.shadow.radius = 13;
  world.shadow.strength = 0.7;
  [time, found, got] = [0, 0, 0];
  seen = new Set();
  buildWalls();
  buildGround();
  buildTorches();

  keys = floor.keys.map(([x, z], i) => {
    const pos = v3.add(spot(x, z), [0, 1.05, 0]);
    const color = KEY_COLORS[i];
    world.mesh(cylinder(0.42, 0.34, 0.5, 8, { isFlat: true }), { color: '#a49cc4', map: 'stone', shine: 0.2 }, { pos: v3.add(spot(x, z), [0, 0.25, 0]) });
    const node = world.mesh(gem(0.27, 0.72, 8), { color: mixColor(color, '#12102c', 0.14), emissive: deepGlow(color, 0.42), shine: 1.0, gloss: 96, mirror: 0.25, rim: 0.45 }, { pos });
    const light = { pos, color: v3.scale(rgb(color), 1.35), range: 6 };
    world.lights.push(light);
    return { pos, node, light, color, cell: [x, z], isFound: false };
  });
  const shard = gem(0.12, 0.32, 5);
  shards = floor.shards.map(([x, z]) => {
    const pos = v3.add(spot(x, z), [(random() - 0.5) * 0.6, 0.55, (random() - 0.5) * 0.6]);
    const color = look.glow[Math.floor(random() * 2)];
    return { pos, color, node: world.mesh(shard, { color: mixColor(color, '#12102c', 0.16), emissive: deepGlow(color, 0.45), shine: 0.9, gloss: 90, rim: 0.35, castsShadow: false }, { pos }), isFound: false };
  });
  buildGate();
  buildAvatar();
  fireflies = Array.from({ length: world.isSoftware ? 14 : 34 }, () => ({ home: [random() * floor.size * BLOCK, 0.7 + random() * 2.2, random() * floor.size * BLOCK], beat: random() * 9 }));

  const [sx, sz] = floor.start;
  const way = [[1, 0], [0, 1], [-1, 0], [0, -1]].find(([dx, dz]) => floor.isOpen(sx + dx, sz + dz));
  me = { pos: spot(sx, sz), yaw: Math.atan2(-way[0], -way[1]), pitch: 0, stride: 0, speed: 0, facing: Math.atan2(way[0], way[1]) };
  lamp = { pos: [0, 0, 0], color: [1.15, 0.84, 0.48], range: 6.2 };
  world.lights.push(lamp);
  height = isAbove ? 1 : 0;
}

function buildWalls() {
  const { size, isOpen } = floor;
  const stone = new Geometry();
  const caps = new Geometry();
  const crystals = [new Geometry(), new Geometry()];
  const vines = new Geometry();
  const cap = box(BLOCK + 0.14, 0.24, BLOCK + 0.14, 0.06);
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      if (isOpen(x, z)) continue;
      const [cx, , cz] = spot(x, z);
      const h = BLOCK / 2;
      const sides = [
        [[1, 0], [[h, 0, h], [h, 0, -h], [h, TALL, -h], [h, TALL, h]]],
        [[-1, 0], [[-h, 0, -h], [-h, 0, h], [-h, TALL, h], [-h, TALL, -h]]],
        [[0, 1], [[-h, 0, h], [h, 0, h], [h, TALL, h], [-h, TALL, h]]],
        [[0, -1], [[h, 0, -h], [-h, 0, -h], [-h, TALL, -h], [h, TALL, -h]]],
      ];
      for (const [[dx, dz], corners] of sides) {
        const isEdge = x + dx < 0 || z + dz < 0 || x + dx >= size || z + dz >= size;
        if (!isEdge && !isOpen(x + dx, z + dz)) continue;
        const first = corners.map((corner, i) => stone.vertex(
          v3.add([cx, 0, cz], corner), [dx, 0, dz], [i === 1 || i === 2 ? 1 : 0, i > 1 ? 1 : 0],
          rgb(mixColor(look.tint, i > 1 ? '#ffffff' : '#141428', i > 1 ? 0.12 : 0.5))))[0];
        stone.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
        if (isEdge) continue;
        const face = [cx + dx * h, 0, cz + dz * h];
        const along = [dz, 0, dx];
        if (random() < 0.42) hangVine(vines, face, along, [dx, 0, dz]);
        if (random() < 0.3) growCrystals(crystals, v3.along(face, along, (random() - 0.5) * 1.7), [dx * 0.5, 1, dz * 0.5], 0.55 + random() * 0.4);
      }
      caps.add(cap, { pos: [cx, TALL + 0.08, cz] });
      if (random() < 0.3) growCrystals(crystals, [cx + (random() - 0.5), TALL + 0.18, cz + (random() - 0.5)], [(random() - 0.5) * 0.5, 1, (random() - 0.5) * 0.5], 0.8 + random() * 0.8);
    }
  }
  walls = world.group();
  walls.mesh(stone, { map: 'bricks', shine: 0.25, gloss: 20 });
  walls.mesh(caps, { color: mixColor(look.tint, '#58b07c', 0.5), map: 'grass', uv: [0.6, 0.6], shine: 0.1 });
  walls.mesh(vines, { shine: 0.1, rim: 0.2, isDoubleSided: true, castsShadow: false });
  crystals.forEach((shape, i) => walls.mesh(shape, { color: '#949eb8', emissive: deepGlow(look.glow[i], 0.24), shine: 0.42, gloss: 96, mirror: 0.16, rim: 0.12 }));
}

/** A cluster of three to five crystals leaning out from one spot. */
function growCrystals(into, pos, lean, size) {
  const pick = random() < 0.6 ? 0 : 1;
  const rootColor = mixColor(look.glow[pick], '#0b0e2e', 0.68);
  for (let i = 0; i < 4; i++) {
    const tilt = [lean[2] * 0.6 + (random() - 0.5) * 0.9, random() * 6, -lean[0] * 0.6 + (random() - 0.5) * 0.9];
    const tall = size * (i === 0 ? 1 : 0.35 + random() * 0.45);
    const tipColor = mixColor(look.glow[pick], '#141542', 0.16 + random() * 0.26);
    const spire = crystal(0.09 + tall * 0.1, tall).paintBy(([, y], [nx, , nz]) => {
      const rise = clamp(y / tall, 0, 1);
      const facetShade = 0.86 + 0.14 * (0.5 + 0.5 * (nx * 0.6 + nz * 0.8));
      return v3.scale(rgb(mixColor(rootColor, tipColor, rise ** 0.85)), facetShade);
    });
    into[pick].add(spire, { pos: v3.add(pos, [(random() - 0.5) * 0.22, -0.05, (random() - 0.5) * 0.22]), rot: tilt });
  }
}

function hangVine(into, face, along, out) {
  for (let strand = 0; strand < 3; strand++) {
    const side = (random() - 0.5) * 2;
    const long = 0.6 + random() * 1.5;
    for (let down = 0; down < long; down += 0.17) {
      const size = 0.11 + random() * 0.08;
      const at = v3.along(v3.along(v3.add(face, [0, TALL - down, 0]), along, side + Math.sin(down * 4) * 0.1), out, 0.03 + random() * 0.05);
      into.face([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => v3.add(v3.along(at, along, (a * 0.7 + b * 0.5) * size), [0, (b - a * 0.4) * size, 0])), rgb(mixColor('#1f6b4c', '#69c46d', random())));
    }
  }
}

function buildGround() {
  const wide = floor.size * BLOCK;
  const middle = wide / 2 - BLOCK / 2;
  world.mesh(plane(wide, wide, 20, 20), { color: mixColor(look.tint, '#46506c', 0.45), map: 'stone', uv: [floor.size, floor.size], shine: 0.7, gloss: 28, mirror: 0.1, castsShadow: false }, { pos: [middle, 0, middle] });
  world.mesh(plane(300, 300), { color: '#141a33', castsShadow: false }, { pos: [middle, -0.05, middle] });
  const sprouts = new Geometry();
  for (let z = 1; z < floor.size; z++) {
    for (let x = 1; x < floor.size; x++) {
      if (!floor.isOpen(x, z) || random() < 0.35) continue;
      for (let i = 0; i < 3; i++) {
        const pos = v3.add(spot(x, z), [(random() < 0.5 ? -1 : 1) * (0.85 + random() * 0.3), 0, (random() - 0.5) * 2]);
        if (random() < 0.5) {
          sprouts.add(cylinder(0.03, 0.025, 0.16, 5), { pos: v3.add(pos, [0, 0.08, 0]), color: '#e9dfc8' });
          sprouts.add(cone(0.1, 0.1, 8), { pos: v3.add(pos, [0, 0.19, 0]), color: look.glow[1] });
        } else for (let blade = 0; blade < 4; blade++) sprouts.add(cone(0.025, 0.2 + random() * 0.18, 4), { pos: v3.add(pos, [blade * 0.05, 0.1, (blade % 2) * 0.05]), rot: [random() * 0.5, 0, random() * 0.5 - 0.25], color: '#3f9a74' });
      }
    }
  }
  world.mesh(sprouts, { emissive: [0.02, 0.03, 0.04], rim: 0.4, castsShadow: false });
}

function buildTorches() {
  const { size, isOpen } = floor;
  torches = [];
  const iron = new Geometry();
  for (let z = 1; z < size - 1; z++) {
    for (let x = 1; x < size - 1; x++) {
      if (!isOpen(x, z)) continue;
      const wall = [[1, 0], [0, 1], [-1, 0], [0, -1]].filter(([dx, dz]) => !isOpen(x + dx, z + dz));
      const isCrowded = torches.some(({ pos }) => Math.hypot(pos[0] - x * BLOCK, pos[2] - z * BLOCK) < BLOCK * 2.4);
      if (wall.length === 0 || isCrowded) continue;
      const [dx, dz] = wall[Math.floor(random() * wall.length)];
      const pos = v3.add(spot(x, z), [dx * (BLOCK / 2 - 0.24), 1.75, dz * (BLOCK / 2 - 0.24)]);
      iron.add(cylinder(0.05, 0.085, 0.5, 8), { pos: v3.add(pos, [dx * 0.05, -0.3, dz * 0.05]), rot: [dz * 0.3, 0, -dx * 0.3], color: '#7a4c2c' });
      iron.add(torus(0.085, 0.022, 12, 5), { pos: v3.add(pos, [0, -0.08, 0]), rot: [Math.PI / 2, 0, 0], color: '#c79a4e' });
      const light = { pos: v3.add(pos, [-dx * 0.25, 0.15, -dz * 0.25]), color: [2.2, 1.15, 0.42], range: 7.5 };
      world.lights.push(light);
      torches.push({ pos, light, beat: random() * 10 });
    }
  }
  world.mesh(iron, { shine: 0.6 });
}

function buildGate() {
  const [x, z] = floor.exit;
  const [dx, dz] = [[1, 0], [0, 1], [-1, 0], [0, -1]].find(([ax, az]) => floor.isOpen(x + ax, z + az));
  const node = world.group({ pos: spot(x, z), rot: [0, Math.atan2(dx, dz), 0] });
  const frame = new Geometry();
  for (const side of [-1, 1]) {
    frame.add(cylinder(0.24, 0.2, 2.4, 8, { isFlat: true }), { pos: [side * 0.86, 1.2, 0] });
    frame.add(crystal(0.16, 0.7), { pos: [side * 0.86, 2.36, 0], color: look.glow[0] });
  }
  frame.add(box(2, 0.26, 0.36, 0.06), { pos: [0, 2.3, 0] });
  node.mesh(frame, { color: '#c9c0e6', map: 'marble', shine: 0.7, mirror: 0.12, rim: 0.4 });
  const veil = node.mesh(plane(1.45, 2.2), { color: '#8fe9ff', map: 'water', emissive: glow('#6a7cff', 0.5), alpha: 0.35, isUnlit: true, isDoubleSided: true, isAdditive: true, castsShadow: false }, { pos: [0, 1.12, 0], rot: [Math.PI / 2, 0, 0] });
  const bars = new Geometry();
  for (let i = -2; i <= 2; i++) bars.add(cylinder(0.04, 0.04, 2.2, 6), { pos: [i * 0.29, 1.1, 0] });
  for (const y of [0.5, 1.6]) bars.add(box(1.45, 0.07, 0.07), { pos: [0, y, 0] });
  const lock = node.mesh(bars, { color: '#c8a65a', shine: 1.2, mirror: 0.3 });
  gate = { node, veil, lock, isOpen: false, pos: spot(x, z), rise: 0 };
}

/** The small hooded explorer that is seen from above. */
function buildAvatar() {
  avatar = world.group();
  const cloak = new Geometry()
    .add(cylinder(0.36, 0.14, 0.86, 14), { pos: [0, 0.45, 0], color: '#c43f6b' })
    .add(sphere(0.22, 16), { pos: [0, 1.0, 0.03], color: '#e0a878' })
    .add(sphere(0.255, 16), { pos: [0, 1.04, -0.05], color: '#a92f58' })
    .add(cone(0.17, 0.34, 10), { pos: [0, 1.27, -0.12], rot: [-0.6, 0, 0], color: '#a92f58' })
    .add(sphere(0.03, 6), { pos: [-0.08, 1.02, 0.24], color: '#26263a' })
    .add(sphere(0.03, 6), { pos: [0.08, 1.02, 0.24], color: '#26263a' });
  avatar.mesh(cloak, { rim: 0.5 });
  avatar.mesh(sphere(0.1, 10), { color: '#ffd98a', emissive: glow('#ffb347', 1.6) }, { pos: [0.34, 0.62, 0.22] });
  avatar.add(Object.assign(blob(0.45, 0.6), { pos: [0, 0.02, 0] }));
}

// --- Walking -------------------------------------------------------------------------

const finger = { id: null, x: 0, y: 0 };
world.surface.addEventListener('pointerdown', (event) => Object.assign(finger, { id: event.pointerId, x: event.clientX, y: event.clientY }));
addEventListener('pointermove', (event) => {
  if (event.pointerId !== finger.id) return;
  if (game.isPlaying() && !isAbove) {
    me.yaw -= (event.clientX - finger.x) * 0.0055;
    me.pitch = clamp(me.pitch - (event.clientY - finger.y) * 0.004, -0.7, 0.8);
  }
  Object.assign(finger, { x: event.clientX, y: event.clientY });
});
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (event) => event.pointerId === finger.id && (finger.id = null));

function walk(seconds) {
  const [side, ahead] = game.axis();
  let move;
  if (isAbove) move = [side * WALK, -ahead * WALK];
  else {
    me.yaw -= side * TURN * seconds;
    if (finger.id === null) me.pitch = damp(me.pitch, 0, 1.2, seconds);
    move = [-Math.sin(me.yaw) * ahead * WALK, -Math.cos(me.yaw) * ahead * WALK];
  }
  const amount = Math.hypot(...move);
  if (amount > 0.3) {
    me.facing = isAbove ? dampAngle(me.facing, Math.atan2(move[0], move[1]), 12, seconds) : me.yaw + Math.PI;
    if (isAbove) me.yaw = me.facing + Math.PI;
  } else if (!isAbove) me.facing = me.yaw + Math.PI;
  me.stride += amount * seconds * 2.6;
  me.speed = amount;
  // One direction at a time, so that walls can be slid along.
  for (const [axis, step] of [[0, move[0] * seconds], [2, move[1] * seconds]]) {
    const next = [...me.pos];
    next[axis] += step;
    if (isFree(next)) me.pos = next;
  }
}

function isFree([x, , z]) {
  return [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([dx, dz]) => floor.isOpen(Math.round((x + dx * BODY) / BLOCK), Math.round((z + dz * BODY) / BLOCK)));
}

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

function meetThings() {
  const [cx, cz] = [Math.round(me.pos[0] / BLOCK), Math.round(me.pos[2] / BLOCK)];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) seen.add((cz + dz) * floor.size + cx + dx);
  for (const key of keys) {
    if (key.isFound || flat(key.pos, me.pos) > 1) continue;
    key.isFound = true;
    key.node.isVisible = false;
    world.lights = world.lights.filter((light) => light !== key.light);
    found += 1;
    play('gem', found * 2);
    game.say(found === keys.length ? 'The gate is open!' : `You found the ${KEY_NAMES[keys.indexOf(key)]} key!`);
    world.burst({ pos: key.pos, count: 44, colors: [key.color, '#ffffff'], kind: 'sparkle', speed: 4.5, size: 0.34, gravity: 2 });
    if (found === keys.length) openGate();
  }
  for (const shard of shards) {
    if (shard.isFound || flat(shard.pos, me.pos) > 0.8) continue;
    shard.isFound = true;
    shard.node.isVisible = false;
    got += 1;
    play('coin', got % 8);
    world.burst({ pos: shard.pos, count: 14, colors: [shard.color, '#ffffff'], kind: 'sparkle', speed: 2.4, size: 0.2, gravity: 2 });
  }
  if (gate.isOpen && flat(gate.pos, me.pos) < 0.9) win();
}

function openGate() {
  gate.isOpen = true;
  gate.veil.material.alpha = 0.9;
  world.lights.push({ pos: v3.add(gate.pos, [0, 1.4, 0]), color: [0.6, 1.5, 2.2], range: 9 });
  play('win');
}

const points = () => found * 50 + got * 10;

function win() {
  play('win');
  const bonus = Math.max(0, Math.round(look.par - time)) * 2;
  game.finish({
    score: points() + 120 + game.level * 40 + bonus,
    heading: game.level === FLOORS.length - 1 ? 'You reached the heart!' : 'Through the gate!',
    stars: 1 + (got === shards.length) + (time <= look.par),
    lines: [`✨ ${got} of ${shards.length} shards · ⏱ ${clockText(time)}`],
    meta: { shards: got, seconds: Math.round(time) },
  });
}

// --- Map and compass -----------------------------------------------------------------

function drawCompass() {
  const size = compass.width;
  pen.clearRect(0, 0, size, size);
  const goals = gate.isOpen ? [{ pos: gate.pos, color: '#8fe9ff' }] : keys.filter(({ isFound }) => !isFound);
  if (isMap) {
    const step = (size - 24) / floor.size;
    const place = (value) => 12 + (value / BLOCK + 0.5) * step;
    for (let z = 0; z < floor.size; z++) {
      for (let x = 0; x < floor.size; x++) {
        if (!seen.has(z * floor.size + x)) continue;
        pen.fillStyle = floor.isOpen(x, z) ? '#6f7fd0' : '#262b52';
        pen.fillRect(12 + x * step, 12 + z * step, step + 0.6, step + 0.6);
      }
    }
    const isSeen = ({ pos }) => seen.has(Math.round(pos[2] / BLOCK) * floor.size + Math.round(pos[0] / BLOCK));
    for (const goal of [...goals, { pos: gate.pos, color: gate.isOpen ? '#8fe9ff' : '#c8a65a' }].filter(isSeen)) {
      pen.fillStyle = goal.color;
      pen.beginPath();
      pen.arc(place(goal.pos[0]), place(goal.pos[2]), step * 0.42, 0, Math.PI * 2);
      pen.fill();
    }
    drawArrow(place(me.pos[0]), place(me.pos[2]), -me.yaw, Math.max(8, step * 0.62), '#ffffff');
    return;
  }
  // The needle points to the nearest thing to find, as the crow flies.
  const near = [...goals].sort((a, b) => flat(a.pos, me.pos) - flat(b.pos, me.pos))[0];
  pen.save();
  pen.translate(size / 2, size / 2);
  pen.rotate(isAbove ? 0 : me.yaw);
  pen.font = '700 26px system-ui, sans-serif';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  ['N', 'E', 'S', 'W'].forEach((letter, i) => {
    pen.fillStyle = i === 0 ? '#ff7a8f' : '#cdd6ff';
    pen.fillText(letter, Math.sin((i * Math.PI) / 2) * 84, -Math.cos((i * Math.PI) / 2) * 84);
  });
  if (near) drawArrow(0, 0, Math.atan2(near.pos[0] - me.pos[0], -(near.pos[2] - me.pos[2])), 52, near.color);
  pen.restore();
}

function drawArrow(x, y, angle, size, color) {
  pen.save();
  pen.translate(x, y);
  pen.rotate(angle);
  pen.fillStyle = color;
  pen.beginPath();
  [[0, -1], [0.7, 0.8], [0, 0.4], [-0.7, 0.8]].forEach(([px, py]) => pen.lineTo(px * size, py * size));
  pen.fill();
  pen.restore();
}

// --- Every frame ---------------------------------------------------------------------

let mapWait = 0;
world.run((seconds) => {
  if (game.isPlaying()) {
    time += seconds;
    walk(seconds);
    meetThings();
    game.setScore(points());
    showChips();
    mapWait -= seconds;
    if (mapWait < 0) {
      mapWait = 0.08;
      drawCompass();
    }
  }
  draw(seconds);
});

function draw(seconds) {
  const { time: now } = world;
  const isResting = !game.isPlaying();
  height = damp(height, isAbove || isResting ? 1 : 0, 4.5, seconds);
  walls.scale = [1, lerp(1, 0.5, height), 1];

  const bob = isCalm || isAbove ? 0 : Math.sin(me.stride * 2) * 0.035 * Math.min(1, me.speed);
  const ground = v3.add(me.pos, [0, EYE + bob, 0]);
  const forward = [-Math.sin(me.yaw) * Math.cos(me.pitch), Math.sin(me.pitch), -Math.cos(me.yaw) * Math.cos(me.pitch)];
  const middle = (floor.size - 1) * BLOCK * 0.5;
  const focus = isResting ? v3.lerp(me.pos, [middle, 0, middle], 0.7) : me.pos;
  const spin = isResting ? now * 0.12 : 0;
  const away = isResting ? floor.size * 1.5 : 7;
  const sky = v3.add(focus, [Math.sin(spin) * away, isResting ? away * 0.85 : 12, Math.cos(spin) * away]);
  world.camera.pos = v3.lerp(ground, sky, height);
  world.camera.target = v3.lerp(v3.add(ground, forward), v3.add(focus, [0, 0.4, 0]), height);
  world.camera.fov = lerp(1.15, 0.95, height);
  avatar.isVisible = height > 0.35;
  avatar.pos = v3.add(me.pos, [0, Math.abs(Math.sin(me.stride * 2)) * 0.05, 0]);
  avatar.turn(0, me.facing, 0);
  lamp.pos = v3.add(me.pos, [Math.sin(me.facing) * 0.5, 1.1, Math.cos(me.facing) * 0.5]);
  world.shadow.center = me.pos;

  for (const torch of torches) {
    const flicker = 0.82 + Math.sin(now * 11 + torch.beat) * 0.09 + Math.sin(now * 23 + torch.beat * 3) * 0.09;
    torch.light.color = [2.2 * flicker, 1.12 * flicker, 0.4 * flicker];
    // From above the walls are lower, and so are the torches on them.
    const at = [torch.pos[0], torch.pos[1] * lerp(1, 0.75, height), torch.pos[2]];
    if (v3.distance(at, world.camera.pos) > 34) continue;
    world.sprite({ pos: v3.add(at, [0, 0.12, 0]), size: 0.72 * flicker, color: '#ff8a2a', alpha: 0.6 });
    for (let i = 0; i < 4; i++) {
      const rise = (now * 1.7 + i / 4 + torch.beat) % 1;
      world.sprite({ pos: v3.add(at, [Math.sin(now * 8 + i * 2) * 0.03, rise * 0.34, 0]), size: 0.2 * (1 - rise * 0.75), color: rise < 0.45 ? '#ffd76a' : '#ff7a2a', alpha: 0.9 * (1 - rise) });
    }
  }
  keys.forEach((key, i) => {
    if (key.isFound) return;
    key.node.turn(0, now * 1.4 + i, 0);
    key.node.pos[1] = key.pos[1] + Math.sin(now * 2 + i) * 0.07;
    world.sprite({ pos: key.node.pos, size: 1.15, color: key.color, alpha: 0.5 });
    world.sprite({ pos: v3.add(key.pos, [0, 0.4, 0]), to: v3.add(key.pos, [0, 5, 0]), size: 0.2, color: key.color, alpha: 0.4, kind: 'beam' });
  });
  shards.forEach((shard, i) => {
    if (shard.isFound) return;
    shard.node.turn(0, now * 2 + i, 0.2);
    world.sprite({ pos: shard.pos, size: 0.42, color: shard.color, alpha: 0.45 });
  });
  gate.rise = damp(gate.rise, gate.isOpen ? 1 : 0, 2, seconds);
  gate.lock.pos[1] = -gate.rise * 2.3;
  gate.veil.material.uv = [1.2, 1.6, now * 0.06, now * 0.16];
  if (gate.isOpen) world.sprite({ pos: v3.add(gate.pos, [0, 1.2, 0]), size: 2.4, color: '#5fc8ff', alpha: 0.4 });
  for (const fly of fireflies) {
    const pos = v3.add(fly.home, [Math.sin(now * 0.5 + fly.beat) * 1.2, Math.sin(now * 0.9 + fly.beat * 2) * 0.4, Math.cos(now * 0.4 + fly.beat) * 1.2]);
    world.sprite({ pos, size: 0.13, color: '#e4ff9a', alpha: 0.35 + Math.max(0, Math.sin(now * 2 + fly.beat * 5)) * 0.6 });
  }
}

