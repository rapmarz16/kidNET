import {
  Geometry, clamp, createWorld, cylinder, damp, extrude, glow, hitPlane, lathe, quat, rock, seeded, sphere, torus, v3,
} from '../shared/engine3d.js';
import { createGame, hum, pickOne, play } from '../shared/kidnet-3d.js';

/** How far the ship can move away from the middle of the course. */
const REACH = [7, 4.6];
const VIEW = 230;
const WAVE_LENGTH = 1000;
const RING_GAP = 34;
const SAFE_SECONDS = 1.8;
const COLORS = ['#39e6ff', '#ff5fd2', '#ffd23f', '#7dff8a', '#a98bff'];
const RANKS = [
  { name: 'Cadet', wave: 1, shields: 5 },
  { name: 'Pilot', wave: 3, shields: 4 },
  { name: 'Ace', wave: 5, shields: 3 },
];

let ship, state, things, trail, keys, lookAt, planet, stars, random;
let pointer = null;

const game = createGame({
  title: 'Nebula Ring Racer 3D',
  emblem: '🚀',
  accent: '#39d8ff',
  how: [
    ['🎮', 'Drag anywhere, or use the arrow keys or WASD, to fly.'],
    ['⭕', 'Fly through the rings. A long run raises your combo.'],
    ['⚡', 'Rings fill the boost. Hold the button or Space to use it.'],
    ['☄️', 'Keep clear of the asteroids. Green orbs mend your shield.'],
  ],
  levels: RANKS.map(({ name }) => name),
  levelWord: 'Rank',
  load,
  start: () => game.say(`Wave ${state.wave}`),
  onPause: () => engine.set(0),
});
const world = createWorld(game.stage, { label: 'A starfighter flying through a bright nebula' });
const engine = hum({ from: 90, isTone: true, sharp: 2 });
const boostButton = game.button({ label: 'Boost', mark: '⚡', key: ' ', className: 'wide' });
world.camera.far = 900;
world.camera.fov = 1.05;

// --- The course ----------------------------------------------------------------------

/** The middle of the course, `far` along it: a long line with gentle bends. */
const middle = (far) => [
  Math.sin(far * 0.006) * 34 + Math.sin(far * 0.0137) * 11,
  Math.sin(far * 0.0083 + 1) * 13 + Math.sin(far * 0.0191) * 4,
  -far,
];
const heading = (far) => v3.unit(v3.sub(middle(far + 2), middle(far - 2)));
/** A place `x` across and `y` above the middle. */
function placeAt(far, x, y) {
  const forward = heading(far);
  const side = v3.unit(v3.cross(forward, [0, 1, 0]));
  return v3.along(v3.along(middle(far), side, x), v3.cross(side, forward), y);
}
/** Where the line of rings runs. It swings wider in later waves. */
const ringLine = (far, wave) => {
  const wide = Math.min(1, 0.4 + wave * 0.1);
  return [Math.sin(far * 0.021 + wave) * REACH[0] * 0.8 * wide, Math.sin(far * 0.0157 + wave * 2) * REACH[1] * 0.75 * wide];
};

const shapes = {
  ring: torus(1, 0.075, 40, 8),
  halo: torus(1, 0.15, 48, 8),
  rocks: [1, 2, 3, 4].map((seed) => rock(1, seed * 13, 0.42)),
  orb: sphere(0.55, 20),
};

function load(level) {
  const rank = RANKS[level];
  random = seeded(Date.now() % 100000);
  world.clear();
  world.shadow.strength = 0;
  world.setSky({
    top: '#0b0a2a', horizon: '#1d1650', ground: '#090820', sunColor: '#ffe2b8', sunDirection: [-0.5, 0.35, -0.8],
    clouds: 0, stars: 1, nebula: ['#c23bb0', '#1c79d9'], nebulaAmount: 0.95, sunGlow: 0.9, fog: 0,
    sunLight: [2.6, 2.3, 2.1], skyLight: [0.62, 0.5, 1.05], groundLight: [0.34, 0.16, 0.5], exposure: 0.72,
  });
  state = {
    far: 0, x: 0, y: 0, vx: 0, vy: 0, wave: rank.wave, waveEnds: WAVE_LENGTH, shields: rank.shields, most: rank.shields,
    combo: 0, best: 0, rings: 0, score: 0, energy: 0.35, boost: 0, safe: 2, nextRing: 90, nextRock: 130, nextBig: 40, time: 0,
  };
  things = [];
  trail = [];
  lookAt = middle(20);
  buildShip();
  planet = world.group();
  planet.mesh(sphere(1, 48), { color: '#ffb27a', map: 'marble', uv: [1, 3], shine: 0.1, rim: 0.9, isFogFree: true });
  planet.mesh(torus(1.7, 0.2, 64, 4), { color: '#ffd9b0', alpha: 0.5, map: 'marble', uv: [1, 8], isDoubleSided: true, isFogFree: true }, { rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.05] });
  planet.turn(0.45, 0, 0.35);
  planet.scale = 70;
  stars = Array.from({ length: world.isSoftware ? 40 : 110 }, () => ({ far: random() * VIEW, angle: random() * Math.PI * 2, away: 9 + random() * 34 }));
  while (state.nextRing < VIEW || state.nextRock < VIEW || state.nextBig < VIEW) fillCourse();
  showChips();
}

function buildShip() {
  const hull = lathe([[0, -1.5], [0.2, -1.42], [0.34, -0.9], [0.4, -0.1], [0.34, 0.7], [0.2, 1.4], [0.06, 1.95], [0, 2]], 20);
  const wing = extrude([[0.25, -0.9], [2.15, -1.25], [2.3, -0.85], [1.5, -0.35], [0.3, 0.75]], 0.09, 0.03);
  const fin = extrude([[0, -1.3], [0.75, -1.5], [0.8, -1.15], [0.1, -0.2]], 0.07, 0.02);
  const nose = [-Math.PI / 2, 0, 0];
  const body = new Geometry().add(hull, { rot: nose, scale: [1, 1, 0.8], color: '#f2f5ff' });
  const paint = new Geometry();
  for (const side of [1, -1]) {
    const flip = side > 0 ? 0 : Math.PI;
    body.add(wing, { rot: quat.mul(quat.axis([0, 0, 1], flip), quat.axis([1, 0, 0], -Math.PI / 2)), pos: [0, -0.05, 0], color: '#dfe6fa' });
    paint.add(extrude([[1.75, -1.2], [2.2, -1.28], [2.36, -0.82], [1.95, -0.6]], 0.11, 0.02), { rot: quat.mul(quat.axis([0, 0, 1], flip), quat.axis([1, 0, 0], -Math.PI / 2)), pos: [0, -0.05, 0], color: '#ff6a2e' });
    paint.add(fin, { rot: quat.mul(quat.axis([0, 0, 1], Math.PI / 2 - side * 0.4), quat.axis([1, 0, 0], -Math.PI / 2)), pos: [side * 0.2, 0.15, 0], color: '#ff6a2e' });
    body.add(cylinder(0.2, 0.24, 1.3, 14), { rot: [Math.PI / 2, 0, 0], pos: [side * 0.62, -0.08, 0.85], color: '#aeb9d8' });
    paint.add(cylinder(0.05, 0.05, 1, 8), { rot: [Math.PI / 2, 0, 0], pos: [side * 1.55, -0.02, -0.1], color: '#39456b' });
  }
  ship = world.group();
  ship.body = ship.group();
  ship.body.mesh(body, { map: 'metal', shine: 1, gloss: 50, mirror: 0.22, rim: 0.5 });
  ship.body.mesh(paint, { shine: 0.9, gloss: 40, mirror: 0.15, rim: 0.4 });
  ship.body.mesh(sphere(0.27, 20), { color: '#3ac6ff', shine: 2, gloss: 90, mirror: 0.8, emissive: glow('#1a7fd0', 0.3) }, { pos: [0, 0.24, -0.45], scale: [0.85, 0.75, 2] });
  ship.shield = ship.mesh(sphere(1.9, 24), { color: '#7fe6ff', alpha: 0.05, edge: 0.7, emissive: glow('#49d6ff', 0.35), isDoubleSided: false, castsShadow: false });
}

function fillCourse() {
  const { wave } = state;
  if (state.nextRing < state.far + VIEW + 40) {
    const [x, y] = ringLine(state.nextRing, wave);
    const color = COLORS[Math.floor(state.nextRing / (RING_GAP * 6)) % COLORS.length];
    addThing('ring', state.nextRing, x, y, clamp(2.75 - wave * 0.09, 1.9, 2.7), color);
    if (random() < 0.1 && state.shields < state.most) addThing('orb', state.nextRing + RING_GAP / 2, -x, -y, 0.55);
    state.nextRing += RING_GAP;
  }
  if (state.nextRock < state.far + VIEW + 40) {
    const [lx, ly] = ringLine(state.nextRock, wave);
    const size = 0.8 + random() * (0.9 + Math.min(wave, 8) * 0.1);
    const [x, y] = [(random() * 2 - 1) * (REACH[0] + 1.5), (random() * 2 - 1) * (REACH[1] + 1.2)];
    // Never on the line of the rings, so there is always a way through.
    if (Math.hypot(x - lx, y - ly) > size + 2.6) addThing('rock', state.nextRock, x, y, size);
    state.nextRock += Math.max(5, 24 - wave * 2.2) * (0.6 + random() * 0.8);
  }
  if (state.nextBig < state.far + VIEW + 40) {
    const angle = random() * Math.PI * 2;
    const size = 5 + random() * 11;
    const away = 24 + size + random() * 40;
    addThing('scenery', state.nextBig, Math.cos(angle) * away, Math.sin(angle) * away * 0.8, size);
    state.nextBig += 14 + random() * 16;
  }
}

function addThing(kind, far, x, y, size, color) {
  const pos = placeAt(far, x, y);
  let node;
  if (kind === 'ring') {
    node = world.group({ pos, scale: size, rot: quat.look(heading(far)) });
    node.mesh(shapes.ring, { color, emissive: glow(color, 0.95), shine: 1 });
    node.halo = node.mesh(shapes.halo, { color, emissive: glow(color, 0.8), alpha: 0.32, isUnlit: true, isAdditive: true });
  } else if (kind === 'orb') {
    node = world.mesh(shapes.orb, { color: '#5dffa8', emissive: glow('#29e07f', 0.9), shine: 1.5, rim: 1 }, { pos });
  } else {
    node = world.mesh(pickOne(shapes.rocks), { color: pickOne(['#b9a2b8', '#a08fb5', '#c7a79a', '#8f8fb0']), map: 'meteor', uv: [2, 1], shine: 0.15, rim: 0.45 }, { pos, scale: size });
    node.axis = [random() - 0.5, random() - 0.5, random() - 0.5];
    node.pace = (random() - 0.5) * (kind === 'rock' ? 2.6 : 0.3);
  }
  things.push({ kind, far, x, y, size, color, node, isDone: false, fade: 0 });
}

const showChips = () => {
  game.chip('shield', state.shields > 0 ? `🛡️ ${'●'.repeat(state.shields)}${'○'.repeat(state.most - state.shields)}` : '🛡️ Last chance!');
  game.chip('combo', multiplier() > 1 ? `🔥 ×${multiplier()} · ${state.combo} rings` : '');
  game.chip('boost', `⚡ ${Math.round(state.energy * 100)}%`);
  game.chip('wave', `🌊 Wave ${state.wave}`);
};
const multiplier = () => Math.min(5, 1 + Math.floor(state.combo / 5));

// --- Flying --------------------------------------------------------------------------

world.surface.addEventListener('pointerdown', (event) => {
  world.surface.setPointerCapture(event.pointerId);
  pointer = event;
});
world.surface.addEventListener('pointermove', (event) => {
  if (pointer?.pointerId === event.pointerId) pointer = event;
});
for (const type of ['pointerup', 'pointercancel']) world.surface.addEventListener(type, () => (pointer = null));

function fly(seconds) {
  state.time += seconds;
  const wantsBoost = boostButton.isDown() && state.energy > 0.02;
  if (wantsBoost && state.boost < 0.1) play('boost');
  state.boost = damp(state.boost, wantsBoost ? 1 : 0, 5, seconds);
  state.energy = wantsBoost ? Math.max(0, state.energy - seconds * 0.24) : state.energy;
  const speed = Math.min(74, 34 + state.wave * 4) * (1 + state.boost * 0.65);
  state.far += speed * seconds;

  keys = game.axis();
  let [tx, ty] = [keys[0] * 15, keys[1] * 12];
  if (pointer) {
    const spot = hitPlane(world.ray(pointer), placeAt(state.far, 0, 0), heading(state.far));
    if (spot) {
      const forward = heading(state.far);
      const side = v3.unit(v3.cross(forward, [0, 1, 0]));
      const away = v3.sub(spot, middle(state.far));
      tx = clamp((clamp(v3.dot(away, side), -REACH[0], REACH[0]) - state.x) * 6, -19, 19);
      ty = clamp((clamp(v3.dot(away, v3.cross(side, forward)), -REACH[1], REACH[1]) - state.y) * 6, -16, 16);
    }
  }
  state.vx = damp(state.vx, tx, 7, seconds);
  state.vy = damp(state.vy, ty, 7, seconds);
  state.x = clamp(state.x + state.vx * seconds, -REACH[0], REACH[0]);
  state.y = clamp(state.y + state.vy * seconds, -REACH[1], REACH[1]);
  state.safe -= seconds;
  engine.set(0.05 + state.boost * 0.05, 1 + speed / 60 + Math.abs(state.vx) * 0.01);

  for (const thing of things) if (!thing.isDone) meet(thing);
  state.score += (speed * seconds) / 12;
  if (state.far > state.waveEnds) {
    state.wave += 1;
    state.waveEnds += WAVE_LENGTH + state.wave * 60;
    state.score += 100;
    game.say(`Wave ${state.wave}! Faster!`);
    play('win');
  }
  game.setScore(state.score);
  showChips();
}

function meet(thing) {
  const pos = shipPlace();
  if (thing.kind === 'ring') {
    if (state.far < thing.far) return;
    thing.isDone = true;
    const off = Math.hypot(thing.x - state.x, thing.y - state.y);
    if (off > thing.size * 1.05) {
      if (state.combo >= 5) game.say('Combo lost', { isQuiet: true });
      state.combo = 0;
      return;
    }
    thing.fade = 1;
    state.combo += 1;
    state.rings += 1;
    state.best = Math.max(state.best, state.combo);
    state.energy = Math.min(1, state.energy + 0.09);
    const isBullseye = off < 0.75;
    state.score += (20 + (isBullseye ? 10 : 0)) * multiplier() * (state.boost > 0.5 ? 2 : 1);
    play('coin', Math.min(9, state.combo % 12));
    if (state.combo % 5 === 0 && multiplier() > 1) game.say(state.combo <= 20 ? `Combo ×${multiplier()}!` : `${state.combo} in a row!`);
    world.burst({ pos, count: 26, colors: [thing.color, '#ffffff'], kind: 'sparkle', speed: 9, size: 0.5, gravity: 0, life: 0.7 });
    return;
  }
  if (thing.kind === 'scenery') return;
  const gap = v3.distance(thing.node.pos, pos);
  if (gap > thing.size * 0.92 + 0.75) return;
  if (thing.kind === 'orb') {
    thing.isDone = true;
    thing.node.isVisible = false;
    state.shields = Math.min(state.most, state.shields + 1);
    play('gem');
    game.say('Shield mended!');
    world.burst({ pos, count: 30, colors: ['#5dffa8', '#ffffff'], speed: 7, size: 0.3, gravity: 0 });
  } else if (state.safe <= 0) crash(thing, pos);
}

function crash(thing, pos) {
  state.shields -= 1;
  state.safe = SAFE_SECONDS;
  state.combo = 0;
  thing.isDone = true;
  thing.node.isVisible = false;
  play('crash');
  world.shake(0.9);
  world.burst({ pos: thing.node.pos, count: 40, colors: ['#ffb347', '#ff6a2e', '#ffffff'], speed: 13, size: 0.4, gravity: 0, life: 0.8 });
  world.burst({ pos, count: 26, colors: ['#7fe6ff', '#ffffff'], kind: 'sparkle', speed: 9, size: 0.45, gravity: 0, life: 0.6 });
  world.burst({ pos: thing.node.pos, count: 14, colors: ['#8d7f95', '#5d5470'], kind: 'puff', speed: 6, size: 1, gravity: 0, life: 1 });
  if (state.shields >= 0) return;
  ship.isVisible = false;
  game.finish({
    score: state.score,
    heading: 'What a flight!',
    stars: (state.rings >= 10) + (state.rings >= 40) + (state.rings >= 100),
    lines: [`⭕ ${state.rings} rings · 🔥 best run ${state.best} · 🌊 wave ${state.wave}`],
    meta: { rings: state.rings, combo: state.best, wave: state.wave },
  });
}

const shipPlace = () => placeAt(state.far, state.x, state.y);

// --- Every frame ---------------------------------------------------------------------

world.run((seconds) => {
  if (game.isPlaying()) fly(seconds);
  else if (ship.isVisible) {
    state.far += seconds * 14;
    [state.x, state.y] = [Math.sin(world.time * 0.7) * 2, Math.sin(world.time) * 1];
    [state.vx, state.vy] = [Math.cos(world.time * 0.7) * 3, 0];
  }
  fillCourse();
  draw(seconds);
});

function draw(seconds) {
  const pos = shipPlace();
  const forward = heading(state.far);
  const bend = heading(state.far + 25)[0] - forward[0];
  ship.pos = pos;
  ship.rot = quat.look(forward);
  ship.body.turn(clamp(state.vy * 0.03, -0.45, 0.45), -state.vx * 0.022, clamp(-state.vx * 0.065 - bend * 0.8, -1.1, 1.1));
  ship.shield.isVisible = state.safe > 0;
  ship.shield.material.alpha = 0.04 + Math.max(0, Math.sin(world.time * 14)) * 0.07;

  things = things.filter((thing) => {
    if (thing.far > state.far - 14 && thing.node.isVisible) return true;
    if (thing.kind === 'scenery' && thing.far > state.far - 60) return true;
    world.root.remove(thing.node);
    return false;
  });
  for (const thing of things) {
    const { node } = thing;
    if (thing.kind === 'ring') {
      if (thing.fade > 0) {
        thing.fade = Math.max(0.001, thing.fade - seconds * 2.4);
        node.scale = thing.size * (1 + (1 - thing.fade) * 0.9);
        node.halo.material.alpha = thing.fade * 0.22;
        node.children[0].material.alpha = thing.fade * 0.99;
      } else {
        node.halo.material.alpha = 0.26 + Math.sin(world.time * 5 + thing.far) * 0.1;
        const near = clamp(1 - (thing.far - state.far) / VIEW, 0, 1);
        world.sprite({ pos: node.pos, size: thing.size * 2.1, color: thing.color, alpha: 0.12 + near * 0.12 });
      }
    } else if (thing.kind === 'orb') {
      node.scale = 1 + Math.sin(world.time * 6) * 0.12;
      world.sprite({ pos: node.pos, size: 2, color: '#4dffa0', alpha: 0.6 });
    } else node.rot = quat.unit(quat.mul(quat.axis(node.axis, node.pace * seconds), node.rot));
  }
  drawEngines(seconds);
  for (const star of stars) {
    if (star.far < state.far - 10) star.far += VIEW;
    const at = v3.add(middle(star.far), [Math.cos(star.angle) * star.away, Math.sin(star.angle) * star.away, 0]);
    const long = 0.6 + state.boost * 9;
    world.sprite({ pos: at, to: v3.add(at, [0, 0, -long]), size: 0.05 + state.boost * 0.03, color: '#cfe6ff', alpha: 0.75, kind: 'beam' });
  }

  // The camera leans a little into every turn.
  const behind = 8.2 + state.boost * 2;
  const spot = placeAt(state.far - behind, state.x * 0.72, state.y * 0.68 + 1.9);
  world.camera.pos = spot;
  lookAt = v3.damp(lookAt, placeAt(state.far + 26, state.x * 0.6, state.y * 0.55), 16, seconds);
  world.camera.target = v3.distance(lookAt, pos) > 60 ? placeAt(state.far + 26, 0, 0) : lookAt;
  const side = v3.unit(v3.cross(forward, [0, 1, 0]));
  world.camera.up = v3.unit(v3.along([0, 1, 0], side, clamp(state.vx * 0.012 + bend * 0.5, -0.3, 0.3)));
  world.camera.fov = damp(world.camera.fov, 1.05 + state.boost * 0.28, 5, seconds);
  planet.pos = v3.add(spot, [210, 60, -420]);
}

/** Flames, and a ribbon of light behind each engine. */
function drawEngines(seconds) {
  if (!ship.isVisible) return;
  const power = 0.75 + Math.random() * 0.25 + state.boost * 0.9;
  const color = state.boost > 0.3 ? '#ffb04a' : '#3fc8ff';
  const nozzles = [-0.62, 0.62].map((x) => ship.body.toWorld([x, -0.08, 1.55]));
  trail.unshift(nozzles);
  if (trail.length > 16) trail.pop();
  nozzles.forEach((pos, side) => {
    world.sprite({ pos, size: 0.85 * power, color, alpha: 0.9 });
    for (let i = 1; i < trail.length; i++) {
      const fade = 1 - i / trail.length;
      world.sprite({ pos: trail[i][side], to: trail[i - 1][side], size: 0.2 * fade * power + 0.03, color, alpha: fade * 0.65, kind: 'beam' });
    }
  });
  if (state.boost > 0.4 && seconds > 0) world.burst({ pos: pickOne(nozzles), count: 1, colors: ['#ffd27a', '#ff7a2e'], speed: 3, size: 0.4, gravity: 0, life: 0.5 });
}

