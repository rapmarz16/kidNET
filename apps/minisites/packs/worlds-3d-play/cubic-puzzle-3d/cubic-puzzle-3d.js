import {
  Geometry, box, clamp, createOrbit, createWorld, crystal, cylinder, damp, extrude, glow, hitPlane, lathe, material, mixColor, quat, rgb, seeded, smooth, sphere, torus, turnTo, v3,
} from '../shared/engine3d.js';
import { createGame, hum, play } from '../shared/kidnet-3d.js';
import { FACES, next, readCube, trace, turned } from './circuit.js';
import { PUZZLES } from './puzzles.js';

const COLORS = { 1: '#ff4a4a', 2: '#3dff7a', 3: '#ffe03d', 4: '#4a8cff', 5: '#ff5ae0', 6: '#3df0ff', 7: '#fff6dc' };
const COLOR_NAMES = { 1: 'red', 2: 'green', 3: 'yellow', 4: 'blue', 5: 'pink', 6: 'cyan', 7: 'white' };
/** The cube is this wide, however many tiles it has. */
const WIDTH = 5;
/** How high the light runs above the tiles, in tiles. */
const LIFT = 0.3;
/** Tiles that new light passes in a second. */
const PACE = 16;
const TAP = 12;

let puzzle, cube, states, unit, light, nodes, cubeNode, moves, par, hints, cursor, isKeyboard, marked, flash, reach, solvedFor, sparks;
let press = null;

const game = createGame({
  title: '3D Cube Circuit',
  emblem: '🔷',
  accent: '#5ad1ff',
  how: [
    ['👆', 'Tap a mirror to turn it. Drag to turn the cube and see all six sides.'],
    ['⌨️', 'Or move with the arrow keys and press Space. Q and E turn the cube.'],
    ['💎', 'Send each crystal light of its own colour. Prisms split white light.'],
    ['💡', 'Stuck? Hints help a little more each time.'],
  ],
  levels: PUZZLES.map(({ name }) => name),
  levelWord: 'Cube',
  isJourney: true,
  load,
  start: () => {
    game.say(puzzle.name);
    showChips();
    game.chip('tip', '');
  },
  onPause: () => {
    press = null;
    beamHum.set(0, 0.4);
  },
});

const world = createWorld(game.stage, { label: 'A cube with mirrors and beams of light on every side' });
const orbit = createOrbit(world, { nearest: 7, farthest: 18, lowest: -1.4, highest: 1.4, smoothing: 8 });
const beamHum = hum({ from: 110, isTone: true });

game.button({ label: 'See the side on the left', mark: '⟲', key: 'q', side: 'left', onPress: () => lookAround(-1, 0) });
game.button({ label: 'See the side on the right', mark: '⟳', key: 'e', side: 'left', onPress: () => lookAround(1, 0) });
game.button({ label: 'See over the top, or underneath', mark: '⤒', key: 'z', side: 'left', onPress: () => lookAround(0, 1) });
game.button({ label: 'Hint', mark: '💡', key: 'h', onPress: hint });

function lookAround(turn, tilt) {
  orbit.yaw += (turn * Math.PI) / 2;
  if (tilt) orbit.pitch = orbit.pitch > 0.8 ? -0.45 : orbit.pitch < -0.8 ? 0.45 : orbit.pitch >= 0 ? 1.25 : -1.25;
}

// --- Building the cube ---------------------------------------------------------------

/** Turns a shape built on level ground, so that it stands on a tile with +X to the right and +Z down. */
const stand = ({ n, v }) => quat.look(v3.scale(v, -1), n);
/** Where a point above a tile is: `along` is a way in the world, in tiles. */
const above = (tile, high, along = [0, 0, 0]) => v3.scale(v3.add(v3.along(tile.pos, tile.n, high), along), unit);

function load(level) {
  puzzle = PUZZLES[level];
  cube = readCube(puzzle.faces);
  states = cube.tiles.map(({ state }) => state);
  unit = WIDTH / cube.size;
  [moves, hints, marked, flash, reach, solvedFor, isKeyboard] = [0, 0, null, 0, 0, 0, false];
  par = cube.turning.reduce((sum, tile, i) => {
    const goal = goalOf(i);
    let [state, taps] = [tile.state, 0];
    while (state !== goal) [state, taps] = [turned(tile, state), taps + 1];
    return sum + taps;
  }, 0);

  world.clear();
  world.setSky({
    top: '#0a0f2c', horizon: '#27306e', ground: '#0b0a24', sunColor: '#cfe4ff', sunDirection: [0.4, 0.75, 0.6], sunDisc: 0, sunGlow: 0.35, clouds: 0,
    stars: 0.7, nebula: ['#4a2fa0', '#1468a8'], nebulaAmount: 0.75,
    sunLight: [1.7, 1.75, 2], skyLight: [0.62, 0.7, 1.05], groundLight: [0.5, 0.42, 0.72], fog: 0, exposure: 0.6,
  });
  // The light hangs on the camera, so that no side of the cube is ever dark.
  world.shadow.strength = 0;
  cubeNode = world.group();
  buildBody();
  nodes = cube.tiles.map(buildTile);
  sparks = Array.from({ length: 34 }, seededSpark(level));
  buildRing();
  follow();
  cursor = cube.turning[0];

  // Starts by looking at the lamp.
  const lamp = cube.tiles.find(({ kind }) => kind === 'lamp');
  face(lamp);
  orbit.yaw += 0.5;
  orbit.pitch = clamp(orbit.pitch + 0.42, -1.2, 1.2);
  orbit.distance = 11;
  orbit.target = [0, 0, 0];
  orbit.settle();
}

const goalOf = (i) => puzzle.answer[i].replace('.', '');

const seededSpark = (level) => {
  const random = seeded(level + 3);
  return () => ({ far: 6 + random() * 7, angle: random() * 7, high: (random() - 0.5) * 9, pace: 0.05 + random() * 0.12, size: 0.04 + random() * 0.08 });
};

function buildBody() {
  cubeNode.mesh(box(WIDTH - 0.06, WIDTH - 0.06, WIDTH - 0.06, 0.12), { color: '#1a2350', shine: 1, mirror: 0.2, emissive: v3.scale(rgb('#2a55ff'), 0.1) });
  const plates = [new Geometry(), new Geometry()];
  const plate = box(unit * 0.94, unit * 0.09, unit * 0.94, unit * 0.04);
  for (const tile of cube.tiles) {
    plates[(tile.r + tile.c + tile.face) % 2].add(plate, { pos: v3.scale(tile.pos, unit), rot: stand(tile) });
  }
  const metal = { shine: 1.1, gloss: 40, mirror: 0.22, rim: 0.15 };
  cubeNode.mesh(plates[0], { ...metal, color: '#46549a' });
  cubeNode.mesh(plates[1], { ...metal, color: '#333f7c' });
  // Bright rails along the twelve edges.
  const rails = new Geometry();
  const half = WIDTH / 2 + 0.02;
  for (const a of [-half, half]) {
    for (const b of [-half, half]) {
      rails.add(box(WIDTH + 0.16, 0.12, 0.12, 0.04), { pos: [0, a, b] });
      rails.add(box(0.12, WIDTH + 0.16, 0.12, 0.04), { pos: [a, 0, b] });
      rails.add(box(0.12, 0.12, WIDTH + 0.16, 0.04), { pos: [a, b, 0] });
    }
  }
  cubeNode.rails = cubeNode.mesh(rails, material({ color: '#b98a3e', shine: 1.4, gloss: 50, mirror: 0.3, rim: 0.15 }));
}

function buildRing() {
  const ring = world.group();
  for (const [far, thick, color, tilt] of [[7.6, 0.035, '#5ad1ff', 0.3], [8.3, 0.022, '#b58aff', -0.42]]) {
    ring.mesh(torus(far, thick, 90, 6), { color, isUnlit: true, alpha: 0.4, isAdditive: true, castsShadow: false }, { rot: [Math.PI / 2 + tilt, 0, tilt] });
  }
}

const glass = (color, look = {}) => material({ color, alpha: 0.5, edge: 0.75, shine: 1.8, gloss: 90, mirror: 0.45, rim: 0.6, castsShadow: false, isDoubleSided: true, ...look });

function buildTile(tile) {
  const node = cubeNode.group({ pos: v3.scale(tile.pos, unit), rot: stand(tile), scale: unit });
  if (tile.canTurn) {
    // A round turntable shows what can be tapped.
    node.table = node.mesh(cylinder(0.43, 0.41, 0.07, 30), material({ color: tile.kind === 'splitter' ? '#3a7f9e' : tile.kind === 'socket' ? '#1c244c' : '#5f6a9c', shine: 1.2, mirror: 0.25 }), { pos: [0, 0.07, 0] });
    node.mesh(torus(0.42, 0.028, 30, 6), { color: tile.kind === 'socket' ? '#ffcf6a' : '#e8f0ff', shine: 1.2, emissive: tile.kind === 'socket' ? v3.scale(rgb('#ffb52e'), 0.35) : [0, 0, 0] }, { pos: [0, 0.105, 0], rot: [Math.PI / 2, 0, 0] });
    node.arm = node.group({ pos: [0, 0.1, 0] });
    if (tile.kind === 'splitter') {
      node.arm.mesh(box(0.92, 0.46, 0.05, 0.015), glass('#7fe9ff'), { pos: [0, 0.25, 0] });
      node.arm.mesh(new Geometry().add(box(0.06, 0.52, 0.1, 0.02), { pos: [-0.45, 0.25, 0] }).add(box(0.06, 0.52, 0.1, 0.02), { pos: [0.45, 0.25, 0] }), { color: '#bff6ff', shine: 1.4, mirror: 0.3 });
    } else {
      node.arm.mesh(box(0.86, 0.42, 0.035, 0.012), { color: '#9fb4d8', shine: 1.6, gloss: 100, mirror: 0.8, rim: 0.2 }, { pos: [0, 0.25, 0] });
      node.arm.mesh(new Geometry()
        .add(box(0.94, 0.05, 0.1, 0.02), { pos: [0, 0.02, 0] }).add(box(0.94, 0.05, 0.1, 0.02), { pos: [0, 0.48, 0] })
        .add(box(0.05, 0.5, 0.1, 0.02), { pos: [-0.45, 0.25, 0] }).add(box(0.05, 0.5, 0.1, 0.02), { pos: [0.45, 0.25, 0] }), { color: '#f09a2c', shine: 1.3, mirror: 0.25 });
    }
    node.angle = leanOf(tile.state) ?? 0;
    node.size = tile.state ? 1 : 0;
  } else if (tile.kind === 'lamp') {
    const [a, b] = [v3.dot(tile.way, tile.u), v3.dot(tile.way, tile.v)];
    const lamp = node.group({ rot: [0, Math.atan2(-a, -b), 0] });
    lamp.mesh(new Geometry()
      .add(cylinder(0.42, 0.36, 0.12, 8, { isFlat: true }), { pos: [0, 0.1, 0], color: '#3d4a86' })
      .add(box(0.44, 0.4, 0.5, 0.07), { pos: [0, 0.3, 0.08], color: '#e9eefc' })
      .add(lathe([[0.1, 0], [0.13, 0], [0.2, 0.22], [0.16, 0.22], [0.1, 0.02]], 18), { pos: [0, LIFT, -0.17], rot: [-Math.PI / 2, 0, 0], color: '#ffb84a' })
      .add(box(0.5, 0.06, 0.4, 0.02), { pos: [0, 0.52, 0.08], color: '#ffb84a' }), { shine: 1.3, mirror: 0.25 });
    lamp.mesh(sphere(0.1, 12), { color: '#ffffff', isUnlit: true, emissive: glow('#fff2c0', 1.4) }, { pos: [0, LIFT, -0.2] });
  } else if (tile.kind === 'crystal') {
    const color = COLORS[tile.wants];
    node.mesh(lathe([[0.44, 0.04], [0.42, 0.13], [0.3, 0.16], [0.26, 0.1]], 24), { color: '#e6ecff', shine: 1.5, mirror: 0.35 });
    node.mesh(torus(0.37, 0.035, 30, 6), { color, isUnlit: true }, { pos: [0, 0.16, 0], rot: [Math.PI / 2, 0, 0] });
    node.gem = node.mesh(crystal(0.21, 0.62, 6), material({ color: mixColor(color, '#10142c', 0.45), shine: 1.8, gloss: 70, mirror: 0.25, rim: 0.7 }), { pos: [0, 0.12, 0] });
    node.lit = 0;
  } else if (tile.kind === 'prism') {
    const side = [0, 1, 2].map((i) => [Math.sin((i / 3) * Math.PI * 2) * 0.44, Math.cos((i / 3) * Math.PI * 2) * 0.44]);
    node.mesh(cylinder(0.46, 0.44, 0.08, 6, { isFlat: true }), { color: '#dfe6ff', shine: 1.4, mirror: 0.3 }, { pos: [0, 0.08, 0] });
    node.gem = node.mesh(extrude(side, 0.46, 0.03), glass('#ffffff', { alpha: 0.42, mirror: 0.7 }), { pos: [0, 0.35, 0], rot: [Math.PI / 2, 0, 0] });
    const bands = new Geometry();
    [1, 3, 2, 6, 4, 5].forEach((each, i) => bands.add(torus(0.3 + i * 0.026, 0.013, 30, 5), { color: COLORS[each] }));
    node.mesh(bands, { isUnlit: true }, { pos: [0, 0.125, 0], rot: [Math.PI / 2, 0, 0] });
  }
  return node;
}

/** `/` as seen from outside, as a turn about the way up. */
const leanOf = (state) => ({ '/': Math.PI / 4, '\\': -Math.PI / 4 })[state];

// --- Light ---------------------------------------------------------------------------

/** Works out where the light goes now, as short straight pieces to draw. */
function follow() {
  const result = trace(cube, states);
  const pieces = [];
  for (const { tile, from, to, light: tone, step } of result.crossings) {
    const middle = above(tile, LIFT);
    if (from) {
      const way = v3.scale(from, -0.5);
      pieces.push({ a: above(tile, LIFT, way), b: middle, tone, step });
    }
    if (to) {
      const edge = above(tile, LIFT, v3.scale(to, 0.5));
      pieces.push({ a: middle, b: edge, tone, step: step + 0.5 });
      const there = next(cube, tile, to);
      // Round an edge, the light crosses a small gap between the two faces.
      if (there.tile.face !== tile.face) {
        const corner = v3.along(edge, to, LIFT * unit);
        const start = above(there.tile, LIFT, v3.scale(there.way, -0.5));
        pieces.push({ a: edge, b: corner, tone, step: step + 0.8 }, { a: corner, b: start, tone, step: step + 0.9 });
      }
    }
  }
  const last = Math.max(...pieces.map(({ step }) => step));
  light = { ...result, pieces, last };
}

function drawLight(seconds) {
  reach = Math.min(light.last + 1, reach + seconds * PACE);
  const flicker = 0.92 + Math.sin(world.time * 23) * 0.05;
  for (const { a, b, tone, step } of light.pieces) {
    if (step > reach) continue;
    const color = COLORS[tone];
    world.sprite({ pos: a, to: b, size: unit * 0.16, color, alpha: 0.42 * flicker, kind: 'beam' });
    world.sprite({ pos: a, to: b, size: unit * 0.05, color: mixColor(color, '#ffffff', 0.55), alpha: 1, kind: 'beam' });
    // Pulses of energy run along the beam.
    const at = (world.time * 3.2 - step) % 3;
    const part = (at < 0 ? at + 3 : at) / 0.5;
    if (part < 1) world.sprite({ pos: v3.lerp(a, b, part), size: unit * 0.17, color: mixColor(color, '#ffffff', 0.4), alpha: 0.9 });
  }
  for (const tile of cube.tiles) {
    const node = nodes[tile.index];
    if (tile.kind === 'prism') node.gem.rot = quat.euler(Math.PI / 2, 0, world.time * 0.4);
    if (tile.kind !== 'crystal') continue;
    const got = light.got.get(tile.index) ?? 0;
    const arrives = light.crossings.filter((crossing) => crossing.tile === tile).every(({ step }) => step <= reach);
    const isRight = got === tile.wants && arrives;
    if (isRight && node.lit === 0) node.isNew = true;
    if (isRight && node.isNew) {
      node.isNew = false;
      if (game.isPlaying()) {
        play('gem');
        world.burst({ pos: above(tile, 0.5), count: 22, colors: [COLORS[tile.wants], '#ffffff'], kind: 'sparkle', speed: 2.6, size: 0.24, life: 0.9, gravity: 0 });
      }
    }
    node.lit = isRight ? Math.min(1, node.lit + seconds * 4) : Math.max(0, node.lit - seconds * 4);
    const color = COLORS[tile.wants];
    node.gem.turn(0, world.time * (0.4 + node.lit * 1.4), 0);
    node.gem.material.emissive = v3.scale(rgb(color), 0.12 + node.lit * 0.95);
    if (node.lit > 0) world.sprite({ pos: above(tile, 0.45), size: unit * (0.75 + Math.sin(world.time * 4) * 0.06), color, alpha: node.lit * 0.6 });
    // The wrong colour makes a crystal flicker with what it gets.
    else if (got && arrives) world.sprite({ pos: above(tile, 0.45), size: unit * 0.42, color: COLORS[got], alpha: 0.25 + Math.random() * 0.25 });
  }
}

// --- Playing -------------------------------------------------------------------------

const mirrorsUsed = () => cube.turning.filter(({ index, kind }) => kind === 'socket' && states[index]).length;

function showChips() {
  const crystals = cube.tiles.filter(({ kind }) => kind === 'crystal');
  game.chip('crystals', `💎 ${crystals.filter(({ index, wants }) => light.got.get(index) === wants).length} / ${crystals.length}`);
  game.chip('moves', `👆 ${moves}`);
  game.chip('mirrors', puzzle.mirrors > 0 ? `🪞 ${puzzle.mirrors - mirrorsUsed()} left` : '');
  game.setScore(points());
}

const points = () => Math.max(20, 100 + game.level * 10 - hints * 12 - Math.max(0, moves - par * 2) * 2);

function tap(tile, { isHint = false } = {}) {
  if (solvedFor > 0) return;
  if (!tile.canTurn) {
    play('tap');
    const got = light.got.get(tile.index);
    if (tile.kind === 'crystal') game.say(`Wants ${COLOR_NAMES[tile.wants]} light${got && got !== tile.wants ? `, but gets ${COLOR_NAMES[got]}` : ''}`);
    else if (tile.kind === 'prism') game.say('Red left, green straight on, blue right');
    return;
  }
  let state = isHint ? goalOf(cube.turning.indexOf(tile)) : turned(tile, states[tile.index]);
  if (tile.kind === 'socket' && !states[tile.index] && state && mirrorsUsed() >= puzzle.mirrors) {
    if (!isHint) {
      play('oops');
      return game.say('No mirrors left. Take one back first');
    }
    // A hint may need a mirror that is in the wrong socket.
    const spare = cube.turning.find(({ index, kind }, i) => kind === 'socket' && states[index] && !goalOf(i));
    if (spare) states[spare.index] = '';
    else state = states[tile.index];
  }
  states[tile.index] = state;
  if (!isHint) moves += 1;
  if (marked === tile) marked = null;
  play('turn');
  const { crossings } = light;
  const met = crossings.filter((crossing) => crossing.tile === tile).map(({ step }) => step);
  follow();
  // New light starts from the tile that was turned.
  if (met.length > 0) reach = Math.min(...met);
  showChips();
  if (light.isSolved) solvedFor = 0.001;
}

/** First a tip, then a tile to look at, then that tile is turned. */
function hint() {
  if (solvedFor > 0) return;
  hints += 1;
  const wrong = cube.turning.filter(({ index }, i) => states[index] !== goalOf(i));
  if (hints === 1) game.say('Read the tip below');
  else if (!marked) {
    // The first wrong tile that light meets helps the most.
    marked = light.crossings.map(({ tile }) => tile).find((tile) => wrong.includes(tile)) ?? wrong[0];
    face(marked);
    game.say('Look at the glowing tile');
  } else {
    const tile = marked;
    face(tile);
    tap(tile, { isHint: true });
    game.say('That is one in place');
  }
  play('snap');
  game.chip('tip', hints > 0 ? `💡 ${puzzle.tip}` : '');
  showChips();
}

/** Turns the cube so that a tile is in view. */
function face(tile) {
  const [x, y, z] = v3.unit(v3.along(tile.pos, tile.n, 0.8));
  if (Math.abs(y) < 0.9) orbit.yaw += turnTo(orbit.yaw, Math.atan2(x, z));
  orbit.pitch = clamp(Math.asin(y), -1.3, 1.3);
}

// --- Fingers and keys ----------------------------------------------------------------

const { surface } = world;
surface.addEventListener('pointerdown', (event) => {
  if (game.isPlaying() && event.button === 0) press = { id: event.pointerId, x: event.clientX, y: event.clientY };
});
addEventListener('pointerup', (event) => {
  if (press?.id !== event.pointerId) return;
  const isTap = Math.hypot(event.clientX - press.x, event.clientY - press.y) < TAP;
  press = null;
  if (!isTap || !game.isPlaying()) return;
  const tile = tileUnder(event);
  if (!tile) return;
  isKeyboard = false;
  cursor = tile;
  tap(tile);
});

/** Things stand up from the cube, so the ray is met a little above the tiles. */
function tileUnder(event) {
  const ray = world.ray(event);
  let best = null;
  for (const { n, u, v } of FACES) {
    if (v3.dot(n, ray.way) >= 0) continue;
    const point = hitPlane(ray, v3.scale(n, WIDTH / 2 + unit * 0.16), n);
    if (!point) continue;
    const [c, r] = [v3.dot(point, u), v3.dot(point, v)].map((part) => Math.floor(part / unit + cube.size / 2));
    if (c < 0 || r < 0 || c >= cube.size || r >= cube.size) continue;
    const far = v3.distance(point, ray.from);
    if (!best || far < best.far) best = { far, tile: cube.tiles.find((tile) => FACES[tile.face].n === n && tile.r === r && tile.c === c) };
  }
  return best?.tile ?? null;
}

for (const [key, x, y] of [['ArrowLeft', -1, 0], ['ArrowRight', 1, 0], ['ArrowUp', 0, -1], ['ArrowDown', 0, 1]]) {
  game.onKey(key, () => {
    isKeyboard = true;
    // The neighbour that looks most like the arrow on the screen.
    const [ox, oy] = world.project(above(cursor, 0));
    const ways = [cursor.u, cursor.v, v3.scale(cursor.u, -1), v3.scale(cursor.v, -1)].map((way) => {
      const [px, py] = world.project(above(cursor, 0, v3.scale(way, 0.5)));
      return { way, match: ((px - ox) * x + (py - oy) * y) / (Math.hypot(px - ox, py - oy) || 1) };
    });
    cursor = next(cube, cursor, ways.reduce((best, each) => (each.match > best.match ? each : best)).way).tile;
    face(cursor);
    play('tap');
  });
}
for (const key of [' ', 'Enter']) {
  game.onKey(key, () => {
    isKeyboard = true;
    tap(cursor);
  });
}

// --- Every frame ---------------------------------------------------------------------

world.run((seconds) => {
  if (!game.isPlaying()) {
    if (solvedFor === 0) orbit.yaw += seconds * 0.16;
  } else if (solvedFor > 0) {
    solvedFor += seconds;
    if (reach > light.last && flash === 0) {
      flash = 1;
      play('win');
      world.burst({ pos: [0, 0, 0], count: 120, colors: ['#5ad1ff', '#ffffff', '#ffe27a', '#ff8ad8'], kind: 'sparkle', speed: 9, spread: 3.6, size: 0.34, life: 1.6, gravity: 0 });
    }
    orbit.yaw += seconds * 1.5;
    orbit.pitch = damp(orbit.pitch, Math.sin(solvedFor * 1.4) * 0.7, 2, seconds);
    if (flash > 0 && solvedFor > 2.8 + light.last / PACE) finish();
  }
  beamHum.set(game.isPlaying() ? 0.05 + (flash > 0 ? 0.12 : 0) : 0, 1 + [...light.got.values()].length * 0.25);
  drawTiles(seconds);
  drawLight(seconds);
  orbit.update(seconds);
  world.sky.sunDirection = v3.unit(v3.add(v3.unit(world.camera.pos), [0.35, 0.55, 0.2]));
});

function drawTiles(seconds) {
  for (const tile of cube.turning) {
    const node = nodes[tile.index];
    const state = states[tile.index];
    if (state) node.angle = damp(node.angle, leanOf(state), 14, seconds);
    node.size = damp(node.size, state ? 1 : 0, 16, seconds);
    node.arm.isVisible = node.size > 0.04;
    node.arm.turn(0, node.angle, 0);
    node.arm.scale = Math.max(0.05, node.size);
    const isMarked = marked === tile;
    node.table.material.emissive = isMarked ? v3.scale(rgb('#ffd23f'), 0.6 + Math.sin(world.time * 7) * 0.4) : [0, 0, 0];
    if (isMarked) world.sprite({ pos: above(tile, 0.3), size: unit * (0.8 + Math.sin(world.time * 7) * 0.1), color: '#ffd23f', alpha: 0.7, kind: 'ring' });
  }
  if (isKeyboard && game.isPlaying()) {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => above(cursor, 0.14, v3.add(v3.scale(cursor.u, a * 0.48), v3.scale(cursor.v, b * 0.48))));
    corners.forEach((corner, i) => world.sprite({ pos: corner, to: corners[(i + 1) % 4], size: 0.07, color: '#ffffff', alpha: 1, kind: 'beam' }));
  }
  const shine = smooth(0, 1, flash) * (0.5 + Math.sin(world.time * 8) * 0.2);
  cubeNode.rails.material.emissive = v3.scale(rgb('#ffcf6a'), 0.12 + shine);
  for (const { far, angle, high, pace, size } of sparks) {
    const turn = angle + world.time * pace;
    world.sprite({ pos: [Math.cos(turn) * far, high, Math.sin(turn) * far], size, color: '#9fd8ff', alpha: 0.6 });
  }
}

function finish() {
  game.finish({
    score: points(),
    heading: game.level === PUZZLES.length - 1 ? 'The whole cube shines!' : 'Circuit complete!',
    stars: hints === 0 && moves <= par * 2 ? 3 : hints <= 2 ? 2 : 1,
    lines: [`👆 ${moves} ${moves === 1 ? 'turn' : 'turns'} · par ${par}`, hints === 0 ? '💡 No hints!' : `💡 ${hints} ${hints === 1 ? 'hint' : 'hints'}`],
    meta: { moves, hints },
  });
}
