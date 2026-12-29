import {
  Geometry, blob, box, clamp, cone, createOrbit, createWorld, cylinder, damp, extrude, lathe, lerp, mixColor, outlineArea, plane, quat, rock, rgb, seeded, smooth, sphere, torus, triangulate, turnTo, v3,
} from '../shared/engine3d.js';
import { createGame, el, play } from '../shared/kidnet-3d.js';
import { flower, painted, pineTree, roundTree } from '../shared/scenery.js';
import { BALL, CUP, HOLES, MILL_DEEP, MILL_GAP, TOP_SPEED, layHole } from './holes.js';

const STEP = 1 / 120;
const PULL = 190;
const WOOD = '#b9773f';

let hole, ball, marker, cloth, sails, ducks, putter, strokes, safe, aim, isMoving, dropping, moveTime, random;
let pull = null;
/** Strokes on each hole that has been finished. */
const card = HOLES.map(() => null);

const game = createGame({
  title: 'Meadow Mini-Golf 3D',
  emblem: '⛳',
  accent: '#7ddc5a',
  how: [
    ['👆', 'Pull back anywhere on the picture, like a slingshot. Let go to putt.'],
    ['⌨️', 'Or aim with ← →, set the power with ↑ ↓ and press Space.'],
    ['🎯', 'The dots show where the ball will roll. Fewer putts score more.'],
  ],
  levels: HOLES.map(({ name }) => name),
  levelWord: 'Hole',
  isJourney: true,
  isYoung: true,
  load,
  start: () => {
    game.say(hole.name);
    showChips();
  },
});
const world = createWorld(game.stage, { label: 'A mini-golf hole in a flowery meadow' });
const orbit = createOrbit(world, { distance: 7.5, pitch: 0.62, nearest: 4, farthest: 20, lowest: 0.2, highest: 1.4, smoothing: 4, canDrag: ({ button }) => button === 2 });
game.button({ label: 'Turn the view left', mark: '↶', side: 'left', key: 'q', onPress: () => orbit.nudge(-0.5) });
game.button({ label: 'Turn the view right', mark: '↷', side: 'left', key: 'e', onPress: () => orbit.nudge(0.5) });
game.button({ label: 'See the whole hole', mark: '🔭', key: 'v', onPress: () => (orbit.distance = orbit.distance > 11 ? 7.5 : 16) });

const showChips = () => {
  game.chip('par', `⛳ Hole ${game.level + 1} · Par ${hole.par}`);
  game.chip('strokes', `🏌️ ${strokes} ${strokes === 1 ? 'putt' : 'putts'}`);
};

// --- Building a hole -----------------------------------------------------------------

function load(level) {
  hole = layHole(level);
  random = seeded(level * 17 + 5);
  world.clear();
  world.setSky({
    top: '#2f8de4', horizon: '#d6f1ff', ground: '#9ed080', clouds: 0.52, fog: 0.009,
    sunDirection: [0.55, 0.62, 0.35], sunLight: [2.6, 2.35, 1.85],
    ...(level === 8 && { top: '#5a5fc0', horizon: '#ffd3a0', ground: '#c0a070', sunColor: '#ffcf8a', cloudColor: '#ffe4cc', sunDirection: [0.7, 0.36, 0.3], sunLight: [2.9, 2, 1.25] }),
  });
  world.shadow.radius = 13;
  [strokes, isMoving, dropping, moveTime, pull] = [0, false, 0, 0, null];
  buildGreen();
  buildMeadow();
  buildThings();

  const [x, z] = hole.start;
  ball = { pos: [x, hole.height(x, z) + BALL, z], velocity: [0, 0, 0], isResting: true, turn: quat.none() };
  ball.node = world.mesh(sphere(BALL, 22), { color: '#ffffff', shine: 1.4, gloss: 70, rim: 0.3, mirror: 0.06 });
  const dimples = new Geometry();
  for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) dimples.add(sphere(0.045, 8, 5), { pos: v3.scale([dx, dy, dz], BALL * 0.86), color: '#ff7a4a' });
  ball.node.mesh(dimples, {});
  ball.shadow = world.root.add(blob(BALL * 1.7, 0.5));
  safe = [...ball.pos];
  putter = world.group();
  putter.mesh(new Geometry()
    .add(box(0.46, 0.15, 0.13, 0.03), { pos: [0, 0.1, 0], color: '#dfe6f2' })
    .add(cylinder(0.024, 0.024, 1.5, 8), { pos: [0.18, 0.84, 0], color: '#8892a8' })
    .add(cylinder(0.042, 0.036, 0.5, 10), { pos: [0.18, 1.6, 0], color: '#d9483b' }), { shine: 1.2, mirror: 0.25 });
  putter.swing = 0;
  putter.isVisible = false;
  lineUp();
  orbit.settle();
}

/** Turns the view and the aim towards the cup, or the next bend. */
function lineUp() {
  const [x, , z] = ball.pos;
  const [tx, tz] = hole.aimFrom([x, z]);
  const heading = Math.atan2(tx - x, tz - z);
  aim = { heading, power: 0.45, isShown: false };
  orbit.yaw += turnTo(orbit.yaw, heading + Math.PI);
  orbit.distance = 7.5;
  orbit.target = [x + Math.sin(heading) * 1.4, ball.pos[1] + 0.4, z + Math.cos(heading) * 1.4];
}

function buildGreen() {
  const { outline, ground } = hole;
  const points = outlineArea(outline.map(([x, z]) => [x, -z])) > 0 ? outline : [...outline].reverse();
  const flat = points.map(([x, z]) => [x, -z]);
  const indices = triangulate(flat);
  // Cuts large triangles up, so that hills come out round.
  const pieces = [];
  const split = (a, b, c) => {
    const sides = [[a, b, c], [b, c, a], [c, a, b]].map(([p, q, r]) => ({ p, q, r, long: Math.hypot(p[0] - q[0], p[1] - q[1]) }));
    const longest = sides.reduce((best, side) => (side.long > best.long ? side : best));
    if (longest.long < (world.isSoftware ? 1.5 : 0.62)) return pieces.push([a, b, c]);
    const middle = [(longest.p[0] + longest.q[0]) / 2, (longest.p[1] + longest.q[1]) / 2];
    split(longest.p, middle, longest.r);
    split(middle, longest.q, longest.r);
  };
  for (let i = 0; i < indices.length; i += 3) split(...[0, 1, 2].map((k) => points[indices[i + k]]));
  const green = new Geometry();
  const slope = (x, z) => v3.unit([ground(x - 0.05, z) - ground(x + 0.05, z), 0.1, ground(x, z - 0.05) - ground(x, z + 0.05)]);
  for (const corners of pieces) {
    const [cx, cz] = [0, 1].map((axis) => corners.reduce((sum, corner) => sum + corner[axis], 0) / 3);
    // Mown in stripes, like a real green.
    const stripe = (Math.floor((cz + 100) / 1.2) + Math.floor((cx + 100) / 1.2)) % 2 ? '#5cc458' : '#4aae48';
    const first = corners.map(([x, z]) => green.vertex([x, ground(x, z), z], slope(x, z), [x * 0.9, z * 0.9], rgb(stripe)))[0];
    green.indices.push(first, first + 1, first + 2);
  }
  world.mesh(green, { map: 'grass', shine: 0.04, rim: 0.05 });

  // Wooden sides that follow the ground, down to the meadow.
  const wood = new Geometry();
  const posts = new Geometry();
  points.forEach(([ax, az], i) => {
    const [bx, bz] = points[(i + 1) % points.length];
    const long = Math.hypot(bx - ax, bz - az);
    const parts = Math.max(1, Math.round(long / 0.7));
    const [ox, oz] = [((bz - az) / long) * -0.13, ((bx - ax) / long) * 0.13];
    for (let part = 0; part < parts; part++) {
      const ends = [part, part + 1].map((step) => {
        const [x, z] = [lerp(ax, bx, step / parts), lerp(az, bz, step / parts)];
        return [x + ox, ground(x, z), z + oz];
      });
      const middle = v3.lerp(...ends, 0.5);
      const forward = v3.sub(ends[1], ends[0]);
      const tall = middle[1] + 0.65;
      wood.add(box(0.26, tall, v3.length(forward) + 0.04, 0.05), { pos: [middle[0], middle[1] + 0.3 - tall / 2, middle[2]], rot: quat.look(v3.unit(forward)), color: part % 2 ? '#ffffff' : '#ecdccb' });
    }
    posts.add(cylinder(0.2, 0.18, ground(ax, az) + 0.95, 10), { pos: [ax + ox, (ground(ax, az) + 0.95) / 2 - 0.4, az + oz] });
    posts.add(sphere(0.19, 12), { pos: [ax + ox, ground(ax, az) + 0.6, az + oz], color: ['#ff6b5e', '#ffd23f', '#4aa8ff'][i % 3] });
  });
  world.mesh(wood, { color: WOOD, map: 'wood', uv: [0.7, 1.4], shine: 0.25 });
  world.mesh(posts, { color: '#fff3df', shine: 0.4 });

  if (hole.jump) {
    const { x0, x1, from, to, rise } = hole.jump;
    const wedge = extrude([[0, 0], [from - to, 0], [from - to, rise]], x1 - x0, 0.01);
    world.mesh(wedge, { color: '#ffb84d', map: 'wood', uv: [1, 1], shine: 0.4 }, { pos: [(x0 + x1) / 2, 0.005, from], rot: [0, Math.PI / 2, 0] });
    for (let i = 0; i < 3; i++) {
      const part = 0.25 + i * 0.25;
      world.mesh(plane(0.8, 0.5), { map: 'chevrons', castsShadow: false }, { pos: [(x0 + x1) / 2, part * rise + 0.03, from - part * (from - to)], rot: [Math.atan2(rise, from - to), 0, 0] });
    }
  }
}

function buildMeadow() {
  const { outline } = hole;
  const xs = outline.map(([x]) => x);
  const zs = outline.map(([, z]) => z);
  const [cx, cz] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
  const nearTrack = (x, z) => Math.min(...hole.lines.map(([[ax, az], [bx, bz]]) => {
    const t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2), 0, 1);
    return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t);
  }));
  const inside = (x, z) => outline.reduce((isIn, [ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length];
    return (az > z) !== (bz > z) && x < ax + ((z - az) / (bz - az)) * (bx - ax) ? !isIn : isIn;
  }, false);
  const roll = (x, z) => {
    const far = Math.hypot(x, z);
    return -0.32 + smooth(15, 42, far) * (3 + Math.sin(x * 0.13) * 1.8 + Math.cos(z * 0.11 + x * 0.05) * 2);
  };
  const cells = world.isSoftware ? 22 : 56;
  world.mesh(plane(130, 130, cells, cells, roll).paintBy(([x, , z]) => mixColor('#4f9c3f', '#7fbb4c', Math.sin(x * 0.35) * Math.cos(z * 0.29) * 0.5 + 0.5)), { map: 'grass', uv: [44, 44], shine: 0.02, rim: 0.03 }, { pos: [cx, 0, cz] });

  const plants = new Geometry();
  const trees = new Geometry();
  for (let i = 0; i < (world.isSoftware ? 150 : 420); i++) {
    const [x, z] = [(random() - 0.5) * 44, (random() - 0.5) * 44];
    const near = nearTrack(x + cx, z + cz);
    if (near < 0.6 || inside(x + cx, z + cz)) continue;
    const pos = [x + cx, roll(x, z), z + cz];
    if (i % 16 === 0 && near > 3.4) trees.add(random() > 0.4 ? roundTree(1 + random() * 0.7, i) : pineTree(1 + random() * 0.8, i), { pos });
    else if (i % 11 === 0) plants.add(rock(0.15 + random() * 0.25, i).paint(mixColor('#a7a3ad', '#d4cdc6', random())), { pos });
    else if (random() > 0.35) plants.add(flower(Math.floor(random() * 5), 1.1 + random()), { pos });
    else for (let blade = 0; blade < 4; blade++) plants.add(cone(0.03, 0.3 + random() * 0.2, 4), { pos: v3.add(pos, [blade * 0.06, 0.15, (blade % 2) * 0.08]), rot: [random() * 0.4 - 0.2, 0, random() * 0.5 - 0.25], color: '#58a83e' });
  }
  for (let i = 0; i < 26; i++) {
    const angle = (i / 26) * Math.PI * 2 + random() * 0.2;
    const far = 24 + random() * 16;
    const [x, z] = [Math.cos(angle) * far, Math.sin(angle) * far];
    trees.add(i % 3 ? roundTree(1.7 + random(), i) : pineTree(1.9 + random(), i), { pos: [x + cx, roll(x, z) - 0.1, z + cz] });
  }
  world.mesh(plants, painted());
  world.mesh(trees, painted());
}

function buildThings() {
  const [cx, cz] = hole.cup;
  const floor = hole.ground(cx, cz);
  world.mesh(cylinder(CUP, CUP, 0.02, 28), { color: '#0c1a12', isUnlit: true, castsShadow: false }, { pos: [cx, floor + 0.012, cz] });
  world.mesh(torus(CUP, 0.028, 30, 6), { color: '#ffffff', shine: 0.6 }, { pos: [cx, floor + 0.02, cz], rot: [Math.PI / 2, 0, 0] });
  marker = world.group({ pos: [cx, floor, cz] });
  marker.mesh(cylinder(0.03, 0.025, 2.2, 8), { color: '#fbfbfb', shine: 0.8 }, { pos: [0, 1.1, 0] });
  marker.mesh(sphere(0.06, 10), { color: '#ffd23f', shine: 1 }, { pos: [0, 2.24, 0] });
  // The flag is cut into strips that swing one after another.
  cloth = Array.from({ length: 6 }, (_, i) =>
    marker.mesh(plane(0.17, 0.52 - i * 0.05), { color: i % 2 ? '#ff5a4a' : '#ff7466', isDoubleSided: true, shine: 0.1 }, { pos: [0.1 + i * 0.165, 1.92, 0], rot: [Math.PI / 2, 0, 0] }));
  marker.number = game.level + 1;

  for (const pond of hole.ponds) buildPond(pond);
  hole.bumpers.forEach(([x, z], i) => {
    const node = world.group({ pos: [x, hole.ground(x, z), z] });
    node.mesh(cylinder(0.24, 0.2, 0.42, 16), { color: '#fff1da', shine: 0.3 }, { pos: [0, 0.2, 0] });
    const top = lathe([[0, 0.3], [0.5, 0.34], [0.46, 0.52], [0.28, 0.68], [0, 0.74]], 24).paint(['#f0483e', '#ff9a2e', '#d64fb0'][i % 3]);
    for (let dot = 0; dot < 7; dot++) {
      const angle = dot * 0.9 + i;
      top.add(sphere(0.07, 8, 5), { pos: [Math.cos(angle) * 0.36, 0.56 - (dot % 2) * 0.08, Math.sin(angle) * 0.36], scale: [1, 0.6, 1], color: '#ffffff' });
    }
    node.cap = node.mesh(top, { shine: 0.9, rim: 0.4 });
    node.squash = 0;
    hole.bumpers[i].node = node;
  });
  sails = hole.mills.map(buildMill);
}

function buildPond(pond) {
  const isRound = Boolean(pond.radius);
  const [x, z] = isRound ? [pond.x, pond.z] : [(pond.x0 + pond.x1) / 2, (pond.z0 + pond.z1) / 2];
  const y = hole.ground(x, z);
  const water = { color: '#2fa9d8', map: 'water', ripple: 1, uv: isRound ? [1, 1] : [1, 0.6], shine: 1.5, gloss: 80, mirror: 0.6, castsShadow: false, rim: 0 };
  const rim = new Geometry();
  if (isRound) {
    const surface = new Geometry();
    const middle = surface.vertex([0, 0, 0], [0, 1, 0], [0.5, 0.5]);
    for (let i = 0; i <= 32; i++) {
      const [c, s] = [Math.cos((i / 32) * Math.PI * 2), Math.sin((i / 32) * Math.PI * 2)];
      surface.vertex([c * pond.radius, 0, s * pond.radius], [0, 1, 0], [0.5 + c * 0.5, 0.5 + s * 0.5]);
      if (i > 0) surface.indices.push(middle, middle + i + 1, middle + i);
    }
    world.mesh(surface, water, { pos: [x, y + 0.02, z] });
    for (let i = 0; i < pond.radius * 14; i++) {
      const angle = (i / (pond.radius * 14)) * Math.PI * 2;
      rim.add(rock(0.13 + random() * 0.07, i), { pos: [x + Math.cos(angle) * pond.radius, y + 0.02, z + Math.sin(angle) * pond.radius], scale: [1.2, 0.6, 1.2], color: mixColor('#b9b2a8', '#e6ded0', random()) });
    }
  } else {
    world.mesh(plane(pond.x1 - pond.x0, pond.z0 - pond.z1), water, { pos: [x, y + 0.02, z] });
    for (let i = 0; i < 44; i++) {
      const part = random();
      const [rx, rz] = i % 3 === 0 ? [pond.x1, lerp(pond.z0, pond.z1, part)] : [lerp(pond.x0, pond.x1, part), pond.z1];
      rim.add(rock(0.11 + random() * 0.06, i), { pos: [rx, y + 0.02, rz], scale: [1.2, 0.5, 1.2], color: mixColor('#b9b2a8', '#e6ded0', random()) });
    }
  }
  world.mesh(rim, { shine: 0.1 });
  const pads = new Geometry();
  for (let i = 0; i < 3; i++) pads.add(cylinder(0.2, 0.2, 0.02, 12), { pos: [x + (random() - 0.5) * 1.3, y + 0.04, z + (random() - 0.5) * 1.3], color: '#3f9e4d' });
  world.mesh(pads, { shine: 0.4 });

  if (!ducks || strokes === 0) ducks = [];
  const duck = world.group({ pos: [x, y + 0.02, z], scale: 0.9 });
  duck.mesh(new Geometry()
    .add(sphere(0.2, 16), { pos: [0, 0.11, 0], scale: [0.85, 0.7, 1.25], color: '#ffd84a' })
    .add(cone(0.1, 0.2, 8), { pos: [0, 0.17, -0.27], rot: [-1.9, 0, 0], color: '#ffc72e' })
    .add(sphere(0.125, 14), { pos: [0, 0.32, 0.15], color: '#ffe066' })
    .add(cone(0.05, 0.12, 8), { pos: [0, 0.31, 0.31], rot: [Math.PI / 2, 0, 0], color: '#ff8a2e' })
    .add(sphere(0.02, 6), { pos: [0.075, 0.36, 0.24], color: '#1c1c28' })
    .add(sphere(0.02, 6), { pos: [-0.075, 0.36, 0.24], color: '#1c1c28' }), { shine: 0.5, rim: 0.3 });
  ducks.push({ node: duck, x, y, z, reach: (isRound ? pond.radius : 1) * 0.55 });
}

function buildMill(mill) {
  const base = hole.ground(mill.x, mill.z);
  const node = world.group({ pos: [mill.x, base, mill.z] });
  const stone = new Geometry();
  for (const side of [-1, 1]) {
    const edge = side < 0 ? mill.reach[0] - mill.x : mill.reach[1] - mill.x;
    const wide = Math.abs(edge) - MILL_GAP;
    stone.add(box(wide, 1.1, MILL_DEEP * 2, 0.08), { pos: [side * (MILL_GAP + wide / 2), 0.5, 0] });
  }
  stone.add(box(MILL_GAP * 2 + 0.7, 0.4, MILL_DEEP * 2, 0.08), { pos: [0, 1.1, 0] });
  node.mesh(stone, { color: '#f6ead6', map: 'bricks', uv: [0.6, 0.6], shine: 0.15 });
  node.mesh(lathe([[1.02, 1.2], [0.66, 3.5], [0, 3.5]], 10, { isFlat: true }), { color: '#fff8ea', map: 'stone', uv: [2, 1], shine: 0.2 });
  node.mesh(cone(0.95, 1.1, 10, { isFlat: true }), { color: '#e2553f', shine: 0.4 }, { pos: [0, 4.02, 0] });
  const trim = new Geometry().add(box(0.34, 0.5, 0.06, 0.03), { pos: [0, 2.6, 0.83], rot: [-0.15, 0, 0], color: '#5a89c9' });
  for (const side of [-1, 1]) trim.add(box(0.12, 1.02, 0.14, 0.03), { pos: [side * MILL_GAP, 0.5, MILL_DEEP + 0.02], color: WOOD });
  trim.add(box(MILL_GAP * 2 + 0.2, 0.14, 0.16, 0.03), { pos: [0, 1.02, MILL_DEEP + 0.02], color: WOOD });
  node.mesh(trim, { shine: 0.4 });
  const hub = node.group({ pos: [0, 2.35, MILL_DEEP + 0.3] });
  const arms = new Geometry().add(sphere(0.17, 14), { color: '#ffd23f' });
  for (let i = 0; i < 4; i++) {
    const turn = quat.axis([0, 0, 1], (i * Math.PI) / 2);
    arms.add(box(0.09, 2.15, 0.07, 0.02), { pos: quat.turn(turn, [0, -1.12, 0]), rot: turn, color: WOOD });
    arms.add(box(0.5, 1.35, 0.03, 0.01), { pos: quat.turn(turn, [0.24, -1.4, 0.02]), rot: turn, color: i % 2 ? '#ff8f6b' : '#fff6e6' });
    for (let slat = 0; slat < 4; slat++) arms.add(box(0.52, 0.04, 0.05), { pos: quat.turn(turn, [0.24, -0.85 - slat * 0.37, 0.03]), rot: turn, color: WOOD });
  }
  hub.mesh(arms, { shine: 0.3 });
  return { hub, mill };
}

// --- Putting -------------------------------------------------------------------------

const { surface } = world;
const canPutt = () => game.isPlaying() && !isMoving && dropping === 0;

surface.addEventListener('pointerdown', (event) => {
  if (!canPutt() || event.button !== 0 || pull) return;
  surface.setPointerCapture(event.pointerId);
  pull = { id: event.pointerId, x: event.clientX, y: event.clientY };
});
surface.addEventListener('pointermove', (event) => {
  if (pull?.id !== event.pointerId) return;
  const [dx, dy] = [event.clientX - pull.x, event.clientY - pull.y];
  const far = Math.hypot(dx, dy);
  aim.isShown = far > 14;
  if (!aim.isShown) return;
  aim.power = clamp((far - 14) / PULL, 0.04, 1);
  // The ball goes the opposite way to the pull, as seen on the screen.
  const { yaw } = orbit;
  aim.heading = Math.atan2(-dx * Math.cos(yaw) - dy * Math.sin(yaw), dx * Math.sin(yaw) - dy * Math.cos(yaw));
});
surface.addEventListener('pointerup', (event) => {
  if (pull?.id !== event.pointerId) return;
  pull = null;
  if (aim.isShown && canPutt()) putt();
});
surface.addEventListener('pointercancel', () => {
  pull = null;
  aim.isShown = false;
});
game.onKey(' ', () => {
  if (!canPutt()) return;
  if (aim.isShown) putt();
  else aim.isShown = true;
});

function aimWithKeys(seconds) {
  const [turn, more] = game.axis();
  if (turn === 0 && more === 0) return;
  aim.isShown = true;
  aim.heading -= turn * seconds * 1.1;
  aim.power = clamp(aim.power + more * seconds * 0.6, 0.05, 1);
}

const launch = () => {
  const speed = 1.2 + aim.power ** 1.25 * (TOP_SPEED - 1.2);
  return [Math.sin(aim.heading) * speed, 0, Math.cos(aim.heading) * speed];
};

function putt() {
  strokes += 1;
  safe = [...ball.pos];
  ball.velocity = launch();
  [isMoving, moveTime] = [true, 0];
  aim.isShown = false;
  putter.swing = 1;
  play('putt');
  world.burst({ pos: ball.pos, count: 8, colors: ['#8fdc6a', '#5faf45'], kind: 'confetti', speed: 1.6, up: 2, size: 0.04, life: 0.6 });
  showChips();
}

function roll(seconds) {
  moveTime += seconds;
  let left = seconds;
  while (left > 1e-6 && isMoving) {
    const part = Math.min(STEP, left);
    left -= part;
    const speed = Math.hypot(ball.velocity[0], ball.velocity[2]);
    if (speed > 0.01) ball.turn = quat.unit(quat.mul(quat.axis([ball.velocity[2], 0, -ball.velocity[0]], (speed * part) / BALL), ball.turn));
    const event = hole.step(ball, part, world.time);
    if (event === 'wall' && speed > 0.6) play('knock', speed / 6);
    else if (event === 'sail') {
      play('bump');
      game.say('Blocked by a sail!');
    } else if (event === 'bumper') {
      play('spring');
      const node = hole.bumpers.map((bumper) => bumper.node).sort((a, b) => v3.distance(a.pos, ball.pos) - v3.distance(b.pos, ball.pos))[0];
      node.squash = 1;
      world.burst({ pos: v3.add(node.pos, [0, 0.6, 0]), count: 12, colors: ['#ffd23f', '#ffffff'], kind: 'sparkle', speed: 2.5, size: 0.2 });
    } else if (event === 'splash') return splash();
    else if (event === 'cup') return sink();
  }
  // A ball that will not settle is helped to stop.
  if (ball.isResting || moveTime > 14) {
    isMoving = false;
    ball.velocity = [0, 0, 0];
    lineUp();
  }
}

function splash() {
  play('splash');
  world.burst({ pos: ball.pos, count: 40, colors: ['#e2f8ff', '#7fd6f5'], kind: 'ball', speed: 2.2, up: 5, size: 0.08, gravity: 12 });
  game.say('Splash! Try that putt again');
  ball.pos = [...safe];
  ball.velocity = [0, 0, 0];
  isMoving = false;
  lineUp();
}

function sink() {
  isMoving = false;
  dropping = 0.001;
  play('cup');
  world.burst({ pos: v3.add(ball.pos, [0, 0.4, 0]), count: 80, colors: ['#ff5a5f', '#ffd23f', '#3a86ff', '#59e3a7', '#ffffff'], kind: 'confetti', speed: 3.4, up: 5, size: 0.06, life: 2, gravity: 6 });
}

function finish() {
  const { par } = hole;
  card[game.level] = strokes;
  play('win');
  const under = par - strokes;
  game.finish({
    score: Math.max(20, 100 + under * 25) + (strokes === 1 ? 75 : 0),
    heading: strokes === 1 ? 'Hole in one!' : under > 0 ? 'Birdie!' : under === 0 ? 'Right on par!' : 'In the hole!',
    stars: strokes <= Math.max(1, par - 1) ? 3 : strokes <= par ? 2 : 1,
    lines: [`🏌️ ${strokes} ${strokes === 1 ? 'putt' : 'putts'} · par ${par}`, scorecard()],
    meta: { putts: strokes },
  });
}

function scorecard() {
  const row = (label, values) => el('tr', {}, el('th', { scope: 'row' }, label), values.map((value) => el('td', {}, String(value ?? '·'))));
  const done = card.filter((putts) => putts !== null);
  return el('table', { className: 'scorecard', 'aria-label': 'Scorecard' },
    row('Hole', HOLES.map((_, i) => i + 1)), row('Par', HOLES.map(({ par }) => par)), row('Putts', card),
    el('caption', {}, `${done.length} of 9 holes · ${done.reduce((sum, putts) => sum + putts, 0)} putts`));
}

/** Dots along the way the ball will go, found by rolling an invisible ball. */
function drawAim() {
  const ghost = { pos: [...ball.pos], velocity: launch(), isResting: false };
  const color = mixColor(mixColor('#7dff6a', '#ffe14a', Math.min(1, aim.power * 2)), '#ff4a3a', Math.max(0, aim.power * 2 - 1));
  let gone = 0;
  let next = 0.42;
  const reach = 2.2 + aim.power * 6;
  for (let i = 0; i < 260 && gone < reach; i++) {
    const before = ghost.pos;
    // The sails keep turning, so they are left out: a gap now may be shut when the ball arrives.
    const event = hole.step(ghost, 1 / 90, Math.PI / 4 / (hole.mills[0]?.pace ?? 1));
    gone += v3.distance(before, ghost.pos);
    if (gone > next) {
      next += 0.42;
      world.sprite({ pos: v3.add(ghost.pos, [0, 0.03, 0]), size: 0.125 * (1.15 - (gone / reach) * 0.55), color, kind: 'ball', alpha: 0.95 });
    }
    if (event === 'splash' || event === 'cup' || ghost.isResting) break;
  }
  world.sprite({ pos: ball.pos, size: 0.5 + aim.power * 0.4, color, alpha: 0.7 });
}

// --- Every frame ---------------------------------------------------------------------

world.run((seconds) => {
  if (game.isPlaying()) {
    if (isMoving) roll(seconds);
    else if (dropping > 0) {
      dropping += seconds;
      const [cx, cz] = hole.cup;
      ball.pos = [damp(ball.pos[0], cx, 14, seconds), Math.max(hole.ground(cx, cz) - 0.3, ball.pos[1] - seconds * 1.6), damp(ball.pos[2], cz, 14, seconds)];
      if (dropping > 1.1) finish();
    } else {
      aimWithKeys(seconds);
      if (aim.isShown) drawAim();
    }
  } else if (dropping === 0) orbit.yaw += seconds * 0.12;
  draw(seconds);
});

function draw(seconds) {
  const { time: now } = world;
  ball.node.pos = ball.pos;
  ball.node.rot = ball.turn;
  ball.node.isVisible = dropping < 0.5;
  const [x, y, z] = ball.pos;
  const floor = hole.height(x, z);
  ball.shadow.pos = [x, floor + 0.03, z];
  ball.shadow.isVisible = dropping === 0;
  ball.shadow.material.alpha = 0.5 / (1 + Math.max(0, y - floor - BALL) * 2);

  putter.swing = Math.max(0, putter.swing - seconds * 2.6);
  putter.isVisible = (aim.isShown && canPutt()) || putter.swing > 0;
  const back = putter.swing > 0 ? lerp(-0.5, 0.35, putter.swing) : 0.34 + aim.power * 0.55;
  const from = putter.swing > 0 ? safe : ball.pos;
  putter.pos = [from[0] - Math.sin(aim.heading) * back, hole.height(from[0], from[2]), from[2] - Math.cos(aim.heading) * back];
  putter.rot = quat.mul(quat.axis([0, 1, 0], aim.heading + Math.PI), quat.axis([1, 0, 0], back * 0.45));

  cloth.forEach((strip, i) => {
    strip.pos[2] = Math.sin(now * 4 - i * 0.8) * 0.035 * i;
    strip.turn(Math.PI / 2, 0, Math.cos(now * 4 - i * 0.8) * 0.05 * i);
  });
  // The flag lifts out of the way when the ball comes close.
  const isNear = Math.hypot(x - hole.cup[0], z - hole.cup[1]) < 1.6 || dropping > 0;
  marker.pos[1] = damp(marker.pos[1], hole.ground(...hole.cup) + (isNear ? 1.3 : 0), 5, seconds);
  // Each sail points straight down when the doorway is shut.
  for (const { hub, mill } of sails) hub.turn(0, 0, now * mill.pace);
  for (const { node } of hole.bumpers) {
    node.squash = Math.max(0, node.squash - seconds * 3);
    node.cap.scale = [1 + node.squash * 0.25, 1 - node.squash * 0.35, 1 + node.squash * 0.25];
  }
  if (hole.ponds.length > 0) {
    ducks.forEach((duck, i) => {
      const angle = now * 0.35 + i * 2;
      duck.node.pos = [duck.x + Math.cos(angle) * duck.reach, duck.y + 0.02 + Math.sin(now * 2.2) * 0.015, duck.z + Math.sin(angle) * duck.reach];
      duck.node.turn(0, -angle, Math.sin(now * 2.2) * 0.05);
    });
  }

  if (isMoving) orbit.target = [x, y + 0.3, z];
  orbit.update(seconds);
  world.shadow.center = [x, y, z];
}
