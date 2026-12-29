import {
  Geometry, box, clamp, cone, createOrbit, createWorld, cylinder, damp, dampAngle, extrude, hitPlane, lerp, material, mixColor, plane, quat, rgb, rock, seeded, smooth, sphere, starOutline, torus, v3,
} from '../shared/engine3d.js';
import { createGame, el, hum, play } from '../shared/kidnet-3d.js';
import { painted } from '../shared/scenery.js';
import { BASE, BASE_TOP, SHAPES, land, makePiece, weakest } from './balance.js';

/** `gust` is how hard the strongest wind pushes, and `papers` is how many pieces reach the top. */
const GAMES = [
  { name: 'Calm Garden', papers: 12, gust: 0, drift: 0, sky: { top: '#5fb3e8', horizon: '#ffe9d6', ground: '#cfe6c4' } },
  { name: 'Breezy Lake', papers: 16, gust: 0.026, drift: 0.12, sky: { top: '#5a7fd6', horizon: '#ffd2c2', ground: '#e8c7c0', sunColor: '#ffdca8' } },
  { name: 'Storm Peak', papers: 20, gust: 0.042, drift: 0.26, sky: { top: '#3c4a86', horizon: '#d9b8d6', ground: '#9c93bd', sunColor: '#ffd7c2' } },
];
const PAPERS = ['#ff7d6b', '#ffc24a', '#58c4a7', '#5a9cf0', '#b58af2', '#ff94bd', '#8fd05a'];
const ORDER = ['cube', 'sheet', 'hexagon', 'beam', 'lantern', 'bridge', 'wedge', 'corner'];
/** This much room, or more, fills the stability meter. */
const SAFE = 0.8;
const HOVER = 2.1;
const FALL = 16;
const HEARTS = 3;

let level, tower, nodes, hand, ghost, falling, tipping, debris, star, stars, hearts, wind, meter, crane, flock, pinwheel, random, bag, base, ending, placedCount, points;
let grab = null;

const game = createGame({
  title: '3D Origami Tower',
  emblem: '🏯',
  accent: '#ff9d8a',
  how: [
    ['👆', 'Drag the paper block, or use the arrow keys. Drag the background to look around.'],
    ['↻', 'Turn it with R. Drop it with Space.'],
    ['⚖️', 'Keep the dot inside the shape: that is the middle of the weight above the weakest fold.'],
    ['⭐', 'Reach out for stars, then balance the other side. Watch for wind!'],
  ],
  levels: GAMES.map(({ name }) => name),
  levelWord: 'Garden',
  load,
  start: () => {
    game.say(`${level.papers} papers to the top!`);
    showChips();
    nextPiece();
  },
  onPause: () => {
    grab = null;
    howl.set(0, 0.3);
  },
});

const world = createWorld(game.stage, { label: 'A tower of folded paper blocks in a garden' });
const orbit = createOrbit(world, {
  nearest: 6, farthest: 24, lowest: -0.05, highest: 1.4, canDrag: (event) => !game.isPlaying() || !isNearHand(event),
});
const howl = hum({ from: 180, sharp: 0.7 });

game.button({ label: 'Look from the left', mark: '⟲', key: 'q', side: 'left', onPress: () => orbit.nudge(-0.6) });
game.button({ label: 'Look from the right', mark: '⟳', key: 'e', side: 'left', onPress: () => orbit.nudge(0.6) });
game.button({ label: 'Turn the paper', mark: '↻', key: 'r', onPress: turnHand });
game.button({ label: 'Drop the paper', mark: '⬇', key: ' ', className: 'wide', onPress: drop });

// --- The balance panel ---------------------------------------------------------------

const SVG = 'http://www.w3.org/2000/svg';
const draw2d = (tag, props) => {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(props)) node.setAttribute(name, value);
  return node;
};
const scope = draw2d('svg', { viewBox: '-50 -50 100 100' });
const scopeBand = draw2d('polygon', { fill: 'rgb(255 255 255 / 20%)', stroke: '#fff', 'stroke-width': 2, 'stroke-linejoin': 'round' });
const scopeLine = draw2d('line', { stroke: '#fff', 'stroke-width': 1.5, 'stroke-dasharray': '3 3', x1: 0, y1: 0 });
const scopeDot = draw2d('circle', { r: 5.5, stroke: '#14182a', 'stroke-width': 2 });
const scopeWind = draw2d('path', { d: 'M0 -48 L7 -35 L2.500 -35 L2.500 -26 L-2.500 -26 L-2.500 -35 L-7 -35 Z', fill: '#9fe0ff' });
scope.append(draw2d('circle', { r: 48, fill: 'rgb(10 18 40 / 45%)', stroke: 'rgb(255 255 255 / 25%)' }), scopeBand, scopeLine, scopeDot, scopeWind);
const meterFill = el('i');
const meterMark = el('b');
const windText = el('span', {}, '');
game.stage.append(el('div', { className: 'balance', role: 'img', 'aria-label': 'Balance of the tower' }, scope, el('div', { className: 'meter' }, meterFill, meterMark), windText));

const moodOf = (part) => (part > 0.5 ? '#6fe08a' : part > 0.22 ? '#ffd24a' : '#ff6a5a');

/** Shows the weakest joint from above, turned the way the camera looks. */
function showBalance(seconds, forecast) {
  const joint = weakest(tower, wind.push);
  const part = joint.room === Infinity ? 1 : clamp(joint.room / SAFE, 0, 1);
  meter = damp(meter, part, 8, seconds);
  meterFill.style.width = `${meter * 100}%`;
  meterFill.style.background = moodOf(meter);
  meterMark.style.left = `${clamp((forecast ?? meter * SAFE) / SAFE, 0, 1) * 100}%`;
  meterMark.style.visibility = forecast === null ? 'hidden' : 'visible';
  const [c, s] = [Math.cos(orbit.yaw), Math.sin(orbit.yaw)];
  const seen = ([x, z]) => [(x * c - z * s) * 19, (x * s + z * c) * 19];
  const isAny = joint.room !== Infinity;
  for (const node of [scopeBand, scopeDot, scopeLine]) node.style.display = isAny ? '' : 'none';
  if (isAny) {
    const [mx, mz] = joint.band.reduce(([x, z], [px, pz]) => [x + px / joint.band.length, z + pz / joint.band.length], [0, 0]);
    const local = ([x, z]) => seen([x - mx, z - mz]);
    scopeBand.setAttribute('points', joint.band.map((point) => local(point).map((n) => n.toFixed(1)).join()).join(' '));
    const [x, y] = local(joint.middle);
    const far = Math.max(1, Math.hypot(x, y) / 42);
    for (const [name, value] of [['cx', x / far], ['cy', y / far]]) scopeDot.setAttribute(name, value.toFixed(1));
    for (const [name, value] of [['x2', x / far], ['y2', y / far]]) scopeLine.setAttribute(name, value.toFixed(1));
    scopeDot.setAttribute('fill', moodOf(part));
  }
  const [wx, wy] = seen(wind.way);
  scopeWind.setAttribute('transform', `rotate(${(Math.atan2(wx, -wy) * 180) / Math.PI})`);
  scopeWind.style.opacity = level.gust === 0 ? 0 : wind.phase === 'calm' ? 0.18 : 0.45 + wind.force * 0.55;
  windText.textContent = level.gust === 0 ? '🍃 No wind' : wind.phase === 'warn' ? '💨 Gust coming!' : wind.phase === 'blow' ? `🌬️ Wind ${Math.ceil(wind.force * 5)}` : '🍃 Calm';
}

function showChips() {
  game.setScore(points);
  game.chip('papers', `📄 ${placedCount} / ${level.papers}`);
  game.chip('stars', `⭐ ${stars}`);
  game.chip('hearts', '❤️'.repeat(hearts) + '🤍'.repeat(HEARTS - hearts));
}

// --- Folding paper -------------------------------------------------------------------

/**
 * A box of folded paper. Every side is creased towards its middle, so that light catches each fold
 * in a different way.
 */
function foldedBox(outline, low, high, color, fold = 0.07) {
  const shape = new Geometry();
  const [light, dark] = [mixColor(color, '#ffffff', 0.28), mixColor(color, '#3a2048', 0.16)];
  const up = [...outline].reverse();
  const [mx, mz] = outline.reduce(([x, z], [px, pz]) => [x + px / outline.length, z + pz / outline.length], [0, 0]);
  outline.forEach(([ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length];
    const long = Math.hypot(bx - ax, bz - az);
    const inward = [-(bz - az) / long, (bx - ax) / long];
    const parts = Math.max(1, Math.round(long / 1.2));
    for (let part = 0; part < parts; part++) {
      const [p, q] = [part / parts, (part + 1) / parts].map((t) => [lerp(ax, bx, t), lerp(az, bz, t)]);
      const middle = [(p[0] + q[0]) / 2 + inward[0] * fold, (low + high) / 2, (p[1] + q[1]) / 2 + inward[1] * fold];
      const corners = [[p[0], low, p[1]], [p[0], high, p[1]], [q[0], high, q[1]], [q[0], low, q[1]]];
      corners.forEach((corner, k) => shape.face([corner, corners[(k + 1) % 4], middle], rgb([light, color, dark, mixColor(color, '#ffffff', 0.1)][k])));
    }
  });
  up.forEach(([ax, az], i) => {
    const [bx, bz] = up[(i + 1) % up.length];
    const [hx, hz] = [(ax + bx) / 2, (az + bz) / 2];
    const middle = [mx, high - fold * 0.5, mz];
    shape.face([[ax, high, az], [hx, high, hz], middle], rgb(light));
    shape.face([[hx, high, hz], [bx, high, bz], middle], rgb(mixColor(color, '#ffffff', 0.08)));
  });
  shape.face(outline.map(([x, z]) => [x, low, z]), rgb(dark));
  return shape;
}

const paperLook = (look = {}) => material({ map: 'paper', uv: [0.7, 0.7], shine: 0.7, gloss: 18, rim: 0.32, mirror: 0.07, ...look });

/** A piece's shape around its own middle, resting on Y = 0. */
function foldPiece(shape, color) {
  const all = new Geometry();
  for (const { outline, low, high } of SHAPES[shape].parts) all.add(foldedBox(outline, low, high, color));
  return all;
}

/** A paper crane with wings that can flap. It flies towards +Z. */
function makeCrane(parent, color, scale) {
  const node = parent.group({ scale });
  const [light, dark] = [mixColor(color, '#ffffff', 0.4), mixColor(color, '#40305a', 0.2)];
  const body = new Geometry();
  const both = (points, tone) => {
    body.face(points, rgb(tone));
    body.face([...points].reverse(), rgb(mixColor(tone, '#000000', 0.12)));
  };
  const [front, back, belly] = [[0, 0.12, 0.42], [0, 0.12, -0.42], [0, -0.22, 0]];
  for (const side of [-1, 1]) {
    const hip = [side * 0.2, 0.1, 0];
    both([front, hip, belly], side > 0 ? light : color);
    both([back, belly, hip], side > 0 ? color : dark);
    both([front, [0, 0.3, 0], hip], light);
    both([back, hip, [0, 0.3, 0]], color);
    both([[side * 0.055, 0.02, 0.32], [0, 0.95, 1.02], [0, 0.18, 0.46]], light);
    both([[side * 0.055, 0.02, -0.32], [0, 0.85, -1.12], [0, 0.18, -0.46]], dark);
  }
  both([[0, 0.95, 1.02], [0.03, 0.74, 1.34], [0, 0.82, 0.92]], '#ffd9a0');
  const look = paperLook({ emissive: v3.scale(rgb(color), 0.22), rim: 0.1, shine: 0.3 });
  node.mesh(body, look);
  node.wings = [-1, 1].map((side) => {
    const wing = node.group({ pos: [side * 0.05, 0.16, 0] });
    const sheet = new Geometry();
    const fold = (points, tone) => {
      sheet.face(points, rgb(tone));
      sheet.face([...points].reverse(), rgb(mixColor(tone, '#000000', 0.14)));
    };
    fold([[0, 0, 0.4], [side * 0.72, 0.06, 0.16], [0, 0, -0.02]], light);
    fold([[side * 0.72, 0.06, 0.16], [side * 1.5, 0.02, -0.22], [0, 0, -0.02]], color);
    fold([[0, 0, -0.02], [side * 1.5, 0.02, -0.22], [0, 0, -0.38]], light);
    wing.mesh(sheet, look);
    return wing;
  });
  node.flap = (angle) => node.wings.forEach((wing, i) => wing.turn(0, 0, (i ? 1 : -1) * angle));
  return node;
}

// --- The garden ----------------------------------------------------------------------

function load(index) {
  level = GAMES[index];
  random = seeded(index * 31 + 11 + Math.floor(Math.random() * 1000));
  world.clear();
  world.setSky({ clouds: 0.42, fog: 0.009, sunDirection: [0.5, 0.66, 0.42], sunLight: [2.45, 2.2, 1.85], ...level.sky });
  buildGarden(seeded(index + 5));
  tower = [{ ...BASE, restsOn: [], band: null }];
  nodes = [null];
  [hand, ghost, falling, tipping, debris, star, stars, hearts, meter, crane, bag, ending, placedCount, points] = [null, null, null, null, [], null, 0, HEARTS, 1, null, [], 0, 0, 0];
  wind = { phase: 'calm', left: 9, force: 0, way: [1, 0], push: [0, 0] };
  orbit.yaw = 0.6;
  orbit.pitch = 0.36;
  orbit.distance = 11;
  orbit.target = [0, 2, 0];
  orbit.settle();
}

function buildGarden(roll) {
  base = world.group();
  base.mesh(new Geometry()
    .add(foldedBox(BASE.parts[0].outline, 0, BASE_TOP, '#e9dcc4', 0.03)), paperLook());
  base.mesh(torus(1.82, 0.07, 40, 8), { color: '#d9574a', shine: 0.6 }, { pos: [0, 0.12, 0], rot: [Math.PI / 2, 0, 0] });

  const facets = world.isSoftware ? 16 : 34;
  const ground = plane(90, 90, facets, facets, (x, z) => smooth(9, 30, Math.hypot(x, z)) * (1.5 + Math.sin(x * 0.4) + Math.cos(z * 0.35) + roll() * 1.2)).facet();
  ground.paintBy(([x, y, z]) => mixColor(mixColor('#9ed38c', '#74b98a', roll()), '#e7f0c2', clamp(y * 0.16 + Math.sin(x + z) * 0.1, 0, 1)));
  world.mesh(ground, paperLook({ shine: 0.1, mirror: 0, rim: 0.05 }), { pos: [0, -0.02, 0] });

  // A pond of folded blue paper, with boats.
  const pond = [7.2, 0.05, -3.4];
  const water = new Geometry();
  for (let i = 0; i < 18; i++) {
    const [a, b] = [i, i + 1].map((step) => (step / 18) * Math.PI * 2);
    const far = (angle) => 3.3 + Math.sin(angle * 3) * 0.4;
    water.face([[0, 0, 0], [Math.cos(b) * far(b), 0, Math.sin(b) * far(b)], [Math.cos(a) * far(a), 0, Math.sin(a) * far(a)]], rgb(i % 2 ? '#6bbdf0' : '#8ad2f7'));
  }
  world.mesh(water, paperLook({ shine: 1.1, mirror: 0.35, castsShadow: false }), { pos: pond });
  const things = new Geometry();
  for (const [x, z, turn, color] of [[6.3, -3, 0.5, '#ffffff'], [8.4, -4.2, 2.2, '#ffc7bd']]) {
    const boat = new Geometry();
    boat.add(extrude([[-0.7, 0.35], [-0.42, 0], [0.42, 0], [0.7, 0.35], [0.3, 0.26], [0, 0.72], [-0.3, 0.26]], 0.3, 0.02)).paint(color);
    things.add(boat, { pos: [x, 0.08, z], rot: [0, turn, 0] });
  }

  // Trees and hills, each folded from one sheet.
  for (let i = 0; i < 40; i++) {
    const [angle, far] = [roll() * Math.PI * 2, 7 + roll() * 15];
    const [x, z] = [Math.cos(angle) * far, Math.sin(angle) * far];
    if (Math.hypot(x - pond[0], z - pond[2]) < 4.4) continue;
    const y = smooth(9, 30, far) * 1.4;
    const size = 0.8 + roll() * 0.9;
    if (i % 5 === 0) things.add(rock(0.4 * size, i), { pos: [x, y, z], color: mixColor('#b9b0cf', '#f0e8f2', roll()) });
    else {
      const leaf = ['#ff9fb8', '#5fbf8e', '#86cf74', '#ffb68a', '#4aa88f'][i % 5];
      things.add(cylinder(0.1, 0.08, 0.7, 5, { isFlat: true }), { pos: [x, y + 0.3, z], color: '#a9714b' });
      for (let tier = 0; tier < 3; tier++) {
        things.add(cone((0.85 - tier * 0.2) * size, 0.95 * size, 6, { isFlat: true }).paintBy(([, , pz]) => mixColor(leaf, pz > 0 ? '#ffffff' : '#3b3a62', 0.16)), { pos: [x, y + 0.85 * size + tier * 0.52 * size, z], rot: [0, tier * 0.5 + i, 0] });
      }
    }
  }
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2 + roll() * 0.3;
    const far = 32 + roll() * 9;
    const [wide, tall] = [7 + roll() * 5, 8 + roll() * 9];
    const tone = mixColor('#7f8fce', '#c9a3cf', roll());
    const hill = cone(wide, tall, 7, { isFlat: true }).paintBy(([, y], [nx]) => (y > tall * 0.24 ? '#fdf8ff' : mixColor(tone, '#ffffff', 0.12 + nx * 0.14)));
    things.add(hill, { pos: [Math.cos(angle) * far, tall / 2 - 0.6, Math.sin(angle) * far], rot: [0, roll() * 3, 0] });
  }
  // A red gate, and lanterns on the path to it.
  const gate = new Geometry();
  for (const side of [-1, 1]) gate.add(cylinder(0.19, 0.15, 3.4, 8), { pos: [side * 1.5, 1.7, 0], rot: [0, 0, side * 0.04], color: '#e2503f' });
  gate.add(box(4.5, 0.26, 0.42, 0.05), { pos: [0, 3.45, 0], color: '#3c3350' }).add(box(4.1, 0.24, 0.32, 0.04), { pos: [0, 3.2, 0], color: '#e2503f' }).add(box(3.3, 0.2, 0.22, 0.03), { pos: [0, 2.6, 0], color: '#e2503f' });
  things.add(gate, { pos: [-5.6, 0, -6.6], rot: [0, 0.7, 0] });
  world.mesh(things, painted({ shine: 0.2, rim: 0.25, map: 'paper', uv: [1, 1] }));

  const clouds = new Geometry();
  for (let i = 0; i < 9; i++) {
    const angle = roll() * Math.PI * 2;
    for (let puff = 0; puff < 4; puff++) clouds.add(sphere(1.3 - Math.abs(puff - 1.5) * 0.35, 7, 5).facet(), { pos: [Math.cos(angle) * 24 + puff * 1.3, 9 + roll() * 7, Math.sin(angle) * 24], scale: [1, 0.62, 0.8] });
  }
  world.mesh(clouds, { color: '#ffffff', shine: 0.05, rim: 0.4, castsShadow: false });

  // The pinwheel turns with the wind.
  pinwheel = world.group({ pos: [-3.6, 0, 1.8] });
  pinwheel.mesh(cylinder(0.05, 0.04, 2.6, 8), { color: '#fff4e0', shine: 0.4 }, { pos: [0, 1.3, 0] });
  pinwheel.head = pinwheel.group({ pos: [0, 2.6, 0] });
  pinwheel.rotor = pinwheel.head.group({ pos: [0, 0, 0.12] });
  const blades = new Geometry();
  for (let i = 0; i < 4; i++) {
    const turn = quat.axis([0, 0, 1], (i * Math.PI) / 2);
    const at = (point) => quat.turn(turn, point);
    const tone = PAPERS[i];
    for (const [points, color] of [[[[0, 0, 0], [0.78, 0.1, 0], [0.5, 0.6, 0.12]], tone], [[[0, 0, 0], [0.5, 0.6, 0.12], [0.12, 0.42, 0.22]], mixColor(tone, '#ffffff', 0.4)]]) {
      blades.face(points.map(at), rgb(color)).face(points.map(at).reverse(), rgb(color));
    }
  }
  blades.add(sphere(0.09, 10), { pos: [0, 0, 0.14], color: '#ffffff' });
  pinwheel.rotor.mesh(blades, paperLook());

  flock = Array.from({ length: 4 }, (_, i) => Object.assign(makeCrane(world, ['#ffffff', '#ffc7bd', '#bfe0ff', '#fff0b8'][i], 0.5), { far: 7 + i * 1.7, high: 4.5 + i * 1.3, pace: 0.2 + i * 0.03, late: i * 1.8 }));
}

// --- The piece in the air ------------------------------------------------------------

const topOf = () => Math.max(...tower.map((piece) => piece.y + piece.height));

function nextPiece() {
  if (hand || game.isPlaying() === false) return;
  if (bag.length === 0) {
    // Every shape comes once before any comes again. The first few are easy to stand on.
    const isFirst = placedCount === 0;
    bag = [...ORDER];
    for (let i = bag.length - 1; i > (isFirst ? 3 : 0); i--) {
      const other = (isFirst ? 3 : 0) + Math.floor(random() * (i + 1 - (isFirst ? 3 : 0)));
      [bag[i], bag[other]] = [bag[other], bag[i]];
    }
  }
  const shape = bag.shift();
  const color = PAPERS[(placedCount * 3 + 1) % PAPERS.length];
  const geometry = foldPiece(shape, color);
  const high = topOf() + HOVER;
  hand = { shape, color, at: [0, 0], turn: 0, seenTurn: 0, node: world.mesh(geometry, paperLook(), { pos: [0, high + 3, 0] }) };
  ghost = world.mesh(geometry, material({ color: '#ffffff', alpha: 0.34, rim: 0.6, edge: 0.5, castsShadow: false, isUnlit: true }));
  play('paper');
  orbit.target = [0, Math.max(1.6, topOf() + 0.2), 0];
  if (placedCount % 3 === 2 && !star) hangStar();
}

/** Stars hang beside the tower, where only a brave overhang can reach them. */
function hangStar() {
  const angle = random() * Math.PI * 2;
  const far = 1.75 + random() * 0.45;
  const pos = [Math.cos(angle) * far, topOf() + 1.1, Math.sin(angle) * far];
  star = { pos, node: world.mesh(extrude(starOutline(0.36, 0.17), 0.14, 0.04), { color: '#ffd23f', shine: 1.4, emissive: v3.scale(rgb('#ffb52e'), 0.5), rim: 0.6 }, { pos }) };
}

function turnHand() {
  if (!hand || falling) return;
  hand.turn += Math.PI / 4;
  play('turn');
}

/** Where the piece is now, with the wind swinging it on its thread. */
function handAt() {
  const swing = level.drift * (0.25 + wind.force);
  return [hand.at[0] + Math.sin(world.time * 1.3) * swing, hand.at[1] + Math.cos(world.time * 1.05) * swing];
}

function isNearHand(event) {
  if (!hand || falling) return false;
  const frame = world.surface.getBoundingClientRect();
  const [x, y] = world.project(hand.node.pos);
  return Math.hypot(event.clientX - frame.left - x, event.clientY - frame.top - y) < Math.max(95, Math.min(frame.width, frame.height) * 0.17);
}

const { surface } = world;
const pointAt = (event) => hitPlane(world.ray(event), [0, hand.node.pos[1], 0], [0, 1, 0]);
surface.addEventListener('pointerdown', (event) => {
  if (!game.isPlaying() || event.button !== 0 || grab || !isNearHand(event)) return;
  const point = pointAt(event);
  if (!point) return;
  surface.setPointerCapture(event.pointerId);
  grab = { id: event.pointerId, off: [hand.at[0] - point[0], hand.at[1] - point[2]] };
});
surface.addEventListener('pointermove', (event) => {
  if (grab?.id !== event.pointerId || !hand || falling) return;
  const point = pointAt(event);
  if (point) hand.at = [clamp(point[0] + grab.off[0], -4, 4), clamp(point[2] + grab.off[1], -4, 4)];
});
for (const type of ['pointerup', 'pointercancel']) surface.addEventListener(type, (event) => grab?.id === event.pointerId && (grab = null));

function moveWithKeys(seconds) {
  const [x, y] = game.axis();
  if (x === 0 && y === 0) return;
  const [c, s] = [Math.cos(orbit.yaw), Math.sin(orbit.yaw)];
  const pace = seconds * 2.2;
  hand.at = [clamp(hand.at[0] + (x * c - y * s) * pace, -4, 4), clamp(hand.at[1] + (-x * s - y * c) * pace, -4, 4)];
}

function drop() {
  if (!hand || falling || tipping) return;
  const piece = makePiece(hand.shape, handAt(), hand.turn);
  falling = { piece, landed: land(tower, piece), speed: 0, turn: hand.turn };
  grab = null;
  ghost.isVisible = false;
  play('whoosh', 0.5);
}

function arrive() {
  const { landed } = falling;
  const { node } = hand;
  falling = null;
  hand = null;
  ghost.parent.remove(ghost);
  ghost = null;
  if (!landed) {
    // It fluttered past the tower.
    debris.push({ node, velocity: [0, -2, 0], spin: [1, 0.3, 0.6], left: 1.4 });
    loseHeart('Missed the tower!');
    return;
  }
  node.pos = [landed.at[0], landed.y, landed.at[1]];
  node.squash = 1;
  tower.push(landed);
  nodes.push(node);
  play('land');
  play('paper');
  world.burst({ pos: node.pos, count: 14, colors: ['#ffffff', '#ffe9d0'], kind: 'puff', speed: 1.8, up: 0.2, spread: 0.8, size: 0.3, life: 0.6, gravity: 0 });
  if (weakest(tower, wind.push).room < 0) return;
  placedCount += 1;
  points += 10;
  catchStar(landed);
  showChips();
  if (placedCount >= level.papers) {
    ending = 0.001;
    crane = makeCrane(world, '#ff9db5', 1.05);
    crane.pos = [9, topOf() + 5, 3];
    play('gem');
  } else nextPiece();
}

function catchStar(piece) {
  if (!star) return;
  const [x, y, z] = star.pos;
  const isIn = y > piece.y - 0.35 && y < piece.y + piece.height + 0.35 && piece.parts.some(({ outline }) =>
    outline.every(([ax, az], i) => {
      const [bx, bz] = outline[(i + 1) % outline.length];
      return ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / Math.hypot(bx - ax, bz - az) > -0.3;
    }));
  if (isIn) {
    stars += 1;
    points += 25;
    play('coin');
    game.say('Star! +25');
    world.burst({ pos: star.pos, count: 24, colors: ['#ffe680', '#ffffff', '#ffb52e'], kind: 'sparkle', speed: 3, size: 0.3, life: 1 });
  } else if (topOf() < y + 1.6) return;
  star.node.parent.remove(star.node);
  star = null;
}

// --- Falling down --------------------------------------------------------------------

/** The stack above a joint tips over its edge. */
function tip({ index, edge, stack, foot }) {
  const [[ax, az], [bx, bz]] = edge;
  tipping = {
    index, stack: new Set(stack), angle: 0, speed: 0.35,
    pivot: [(ax + bx) / 2, foot, (az + bz) / 2],
    // The band goes anticlockwise, so its outside is on the right of each edge.
    axis: v3.unit([-(bx - ax), 0, -(bz - az)]),
    from: stack.map((each) => ({ each, pos: [...nodes[each].pos], rot: nodes[each].rot })),
  };
  play('fall');
  game.say('Timber!');
}

function tipOver(seconds) {
  tipping.speed += seconds * (2.2 + tipping.angle * 5);
  tipping.angle += tipping.speed * seconds;
  const turn = quat.axis(tipping.axis, tipping.angle);
  for (const { each, pos, rot } of tipping.from) {
    nodes[each].pos = v3.add(tipping.pivot, quat.turn(turn, v3.sub(pos, tipping.pivot)));
    nodes[each].rot = quat.mul(turn, rot);
  }
  if (tipping.angle < 0.85) return;
  const { stack, axis, speed, pivot } = tipping;
  for (const each of stack) {
    const node = nodes[each];
    debris.push({ node, velocity: v3.scale(v3.cross(axis, v3.sub(node.pos, pivot)), speed * 0.8), spin: v3.scale(axis, speed * (0.7 + Math.random() * 0.8)), left: 2.6 });
  }
  // What is left keeps its order, so the numbers of the pieces underneath stay right.
  const keep = tower.map((_, i) => i).filter((i) => !stack.has(i));
  const renamed = new Map(keep.map((old, now) => [old, now]));
  const lost = tower.length - keep.length;
  nodes = keep.map((i) => nodes[i]);
  tower = keep.map((i) => ({ ...tower[i], restsOn: tower[i].restsOn.map((under) => renamed.get(under)) }));
  tipping = null;
  placedCount = tower.length - 1;
  loseHeart(lost > 1 ? `${lost} papers fell!` : 'It slipped off!');
}

function loseHeart(text) {
  hearts -= 1;
  play(hearts > 0 ? 'oops' : 'crash');
  world.shake(0.25);
  game.say(text);
  showChips();
  if (hearts <= 0) ending = -0.001;
  else nextPiece();
}

function moveDebris(seconds) {
  debris = debris.filter((bit) => {
    bit.left -= seconds;
    bit.velocity = [bit.velocity[0] * (1 - seconds * 0.6), Math.max(-7, bit.velocity[1] - seconds * 9), bit.velocity[2] * (1 - seconds * 0.6)];
    bit.node.pos = v3.along(bit.node.pos, bit.velocity, seconds);
    if (bit.node.pos[1] < 0.2) {
      bit.node.pos[1] = 0.2;
      if (bit.velocity[1] < -2.5) play('paper');
      bit.velocity = [bit.velocity[0] * 0.5, Math.abs(bit.velocity[1]) * 0.25, bit.velocity[2] * 0.5];
      bit.spin = v3.scale(bit.spin, 0.5);
    }
    const fast = v3.length(bit.spin);
    if (fast > 0.01) bit.node.rot = quat.unit(quat.mul(quat.axis(bit.spin, fast * seconds), bit.node.rot));
    bit.node.scale = Math.min(1, bit.left * 2.5);
    if (bit.left > 0) return true;
    bit.node.parent.remove(bit.node);
    return false;
  });
}

// --- Wind ----------------------------------------------------------------------------

function blow(seconds) {
  if (level.gust === 0) return;
  wind.left -= seconds;
  if (wind.left <= 0) {
    if (wind.phase === 'calm') {
      const angle = random() * Math.PI * 2;
      Object.assign(wind, { phase: 'warn', left: 2.4, way: [Math.cos(angle), Math.sin(angle)] });
      game.say('A gust is coming!');
      play('whoosh', 0.4);
    } else if (wind.phase === 'warn') Object.assign(wind, { phase: 'blow', left: 4 + random() * 2, peak: 0.55 + random() * 0.45 });
    else Object.assign(wind, { phase: 'calm', left: 7 + random() * 6 });
  }
  wind.force = damp(wind.force, wind.phase === 'blow' ? wind.peak : 0, 1.6, seconds);
  wind.push = wind.way.map((part) => part * wind.force * level.gust);
  if (wind.force > 0.05 && Math.random() < seconds * 60 * wind.force) {
    const [x, z] = wind.way;
    const side = (Math.random() - 0.5) * 12;
    const from = [-x * 8 - z * side, topOf() + (Math.random() - 0.6) * 6, -z * 8 + x * side];
    world.burst({ pos: from, count: 1, colors: [['#ffffff', '#ffb3c6', '#ffe08a'][Math.floor(Math.random() * 3)]], kind: 'confetti', speed: 9 * wind.force + 3, direction: [x, 0.05, z], cone: 0.08, size: 0.1, life: 2.4, gravity: 0.3, drag: 0 });
  }
}

// --- Every frame ---------------------------------------------------------------------

world.run((seconds) => {
  let forecast = null;
  if (game.isPlaying()) {
    if (!ending) blow(seconds);
    if (tipping) tipOver(seconds);
    else if (!ending && !falling) {
      const joint = weakest(tower, wind.push);
      if (joint.room < 0) tip(joint);
    }
    if (hand) forecast = moveHand(seconds);
    if (ending) finale(seconds);
    showBalance(seconds, forecast);
    howl.set(wind.force * 0.5, 0.8 + wind.force);
  } else if (!ending) orbit.yaw += seconds * 0.1;
  moveDebris(seconds);
  draw(seconds);
  orbit.update(seconds);
  world.shadow.center = [0, Math.max(1, topOf() - 2), 0];
  world.shadow.radius = 9;
});

function moveHand(seconds) {
  const { node } = hand;
  hand.seenTurn = dampAngle(hand.seenTurn, hand.turn, 14, seconds);
  if (falling) {
    falling.speed += FALL * seconds;
    node.pos[1] -= falling.speed * seconds;
    node.pos[0] = damp(node.pos[0], falling.piece.at[0], 30, seconds);
    node.pos[2] = damp(node.pos[2], falling.piece.at[1], 30, seconds);
    node.rot = quat.axis([0, 1, 0], -falling.turn);
    if (node.pos[1] <= (falling.landed?.y ?? 0.3)) arrive();
    return null;
  }
  moveWithKeys(seconds);
  const at = handAt();
  node.pos = v3.damp(node.pos, [at[0], topOf() + HOVER, at[1]], 12, seconds);
  node.rot = quat.mul(quat.axis([0, 1, 0], -hand.seenTurn), quat.axis([1, 0, 0], Math.sin(world.time * 1.7) * 0.03));
  // The thread that holds it.
  const hook = v3.add(node.pos, [0, SHAPES[hand.shape].parts.at(-1).high, 0]);
  world.sprite({ pos: hook, to: v3.add(hook, [0, 9, 0]), size: 0.03, color: '#fff3d8', alpha: 0.8, kind: 'beam' });

  const landed = land(tower, makePiece(hand.shape, at, hand.turn));
  ghost.isVisible = landed !== null;
  if (!landed) return 0;
  const { room } = weakest([...tower, landed], wind.push);
  ghost.pos = [at[0], landed.y + 0.01, at[1]];
  ghost.rot = quat.axis([0, 1, 0], -hand.turn);
  ghost.material.color = rgb(room < 0 ? '#ff3b30' : moodOf(room / SAFE));
  for (const [x, z] of landed.band) world.sprite({ pos: [x, landed.y + 0.02, z], size: 0.12, color: '#ffffff', alpha: 0.8 });
  return Math.max(0, room);
}

function finale(seconds) {
  if (ending < 0) {
    ending -= seconds;
    if (ending < -2.4) finish(false);
    return;
  }
  ending += seconds;
  const highest = tower.reduce((best, piece) => (piece.y + piece.height > best.y + best.height ? piece : best));
  const goal = [highest.middle[0], topOf() + 0.25, highest.middle[1]];
  crane.pos = v3.damp(crane.pos, goal, 1.7, seconds);
  const way = v3.sub(goal, crane.pos);
  crane.turn(0, v3.length(way) > 0.7 ? Math.atan2(way[0], way[2]) : orbit.yaw, 0);
  crane.flap(v3.length(way) > 0.3 ? Math.sin(world.time * 11) * 0.6 + 0.2 : 0.35 + Math.sin(world.time * 2) * 0.1);
  orbit.yaw += seconds * 0.5;
  orbit.target = v3.add(goal, [0, 0.4, 0]);
  orbit.distance = damp(orbit.distance, 7.5, 1, seconds);
  orbit.pitch = damp(orbit.pitch, 0.42, 1, seconds);
  if (ending > 1.6 && Math.random() < seconds * 9) world.burst({ pos: v3.add(goal, [0, 1.4, 0]), count: 12, colors: PAPERS, kind: 'confetti', speed: 3, up: 3, size: 0.09, life: 2, gravity: 4 });
  if (ending > 4.6) finish(true);
}

function finish(isWin) {
  const height = topOf() - BASE_TOP;
  if (isWin) points += 50 + hearts * 20;
  if (isWin) play('win');
  game.finish({
    score: points,
    heading: isWin ? 'The crane has landed!' : 'What a pile of paper!',
    isWin,
    stars: isWin ? hearts : placedCount >= level.papers / 2 ? 1 : 0,
    lines: [`📄 ${placedCount} of ${level.papers} papers · ⭐ ${stars}`, `📏 ${(height * 10).toFixed(0)} cm tall`],
    meta: { papers: placedCount, stars },
  });
}

function draw(seconds) {
  const { time: now } = world;
  // The tower leans a little with the wind, more when it is less steady.
  const lean = tipping ? 0 : wind.force * level.gust * (0.5 + (1 - meter) * 1.4);
  nodes.forEach((node, i) => {
    if (i === 0 || tipping?.stack.has(i)) return;
    const { at, y, turn } = tower[i];
    const high = y - BASE_TOP;
    const sway = lean * high * (0.8 + Math.sin(now * 3.4) * 0.35);
    node.squash = Math.max(0, (node.squash ?? 0) - seconds * 4);
    node.scale = [1 + node.squash * 0.05, 1 - node.squash * 0.12, 1 + node.squash * 0.05];
    node.pos = [at[0] + wind.way[0] * sway, y, at[1] + wind.way[1] * sway];
    node.rot = quat.mul(quat.axis([wind.way[1], 0, -wind.way[0]], lean * 0.8), quat.axis([0, 1, 0], -turn));
  });
  if (star) {
    star.node.turn(0, now * 1.6, 0);
    star.node.pos[1] = star.pos[1] + Math.sin(now * 2.2) * 0.06;
    world.sprite({ pos: star.node.pos, size: 0.75, color: '#ffc83d', alpha: 0.35 });
  }
  pinwheel.head.turn(0, Math.atan2(wind.way[0], wind.way[1]), 0);
  pinwheel.angle = (pinwheel.angle ?? 0) + seconds * (0.5 + wind.force * 16);
  pinwheel.rotor.turn(0, 0, pinwheel.angle);
  for (const bird of flock) {
    const angle = now * bird.pace + bird.late;
    const bob = Math.sin(now * 0.8 + bird.late);
    bird.pos = [Math.cos(angle) * bird.far, bird.high + bob * 0.6 + Math.max(0, topOf() - 4) * 0.6, Math.sin(angle) * bird.far];
    bird.turn(0, -angle, 0.18);
    bird.flap(Math.sin(now * 5 + bird.late) * 0.45 + 0.15);
  }
}
