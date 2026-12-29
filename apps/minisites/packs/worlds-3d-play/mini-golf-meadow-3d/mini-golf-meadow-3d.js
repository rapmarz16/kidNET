import {
  Geometry, blob, box, clamp, cone, createOrbit, createWorld, customTexture, cylinder, damp, extrude, lathe, lerp, mixColor, outlineArea, plane, quat, rgb, rock, seeded, smooth, sphere, torus, triangulate, turnTo, v3,
} from '../shared/engine3d.js';
import { createGame, el, play } from '../shared/kidnet-3d.js';
import { clubhouse, icon } from './clubhouse.js';
import { ballSkin, landscape, themes, turf } from './landscape.js';
import { BALL, COURSES, CUP, HOLES, MILL_DEEP, MILL_GAP, NINE, STEP, launchSpeed, layHole } from './holes.js';

let scenery, overview, simTime, remainder, course, cupFloor, portalAnchors;
let preview, heldTime = 0, skyCourse = -1;
let lastPowerPct = -1, shownPowerBar = null, shownAiming = null, shownOverview = null;
const flags = new Map();
const trail = [];
const WOOD = '#b9773f';
const AIM_DANGER = rgb('#ff3c26');
const AIM_CUP = [1, 1, 1];
const PORTAL_SPARKLE = rgb('#eca6ff');
const OVERVIEW_RING = [1, 1, 1];

let hole, ball, marker, cloth, sails, ducks, putter, strokes, safe, aim, isMoving, dropping, moveTime, random;
let pull = null;
/** Strokes on each hole that has been finished. */
const card = HOLES.map(() => null);

const assetCache = new Map();
function getAssets(isSoftware) {
  let assets = assetCache.get(isSoftware);
  if (assets) return assets;
  const flagPole = new Geometry()
    .add(cylinder(0.03, 0.025, 2.2, 8), { pos: [0, 1.1, 0], color: '#fbfbfb' })
    .add(sphere(0.06, 10), { pos: [0, 2.24, 0], color: '#ffd23f' });
  for (let i = 0; i < 4; i++) {
    flagPole.add(cylinder(0.032, 0.032, 0.19, 8), { pos: [0, i * 0.38 + 0.11, 0], color: '#ef3b26' });
  }
  const bumperCaps = ['#f0483e', '#ff9a2e', '#d64fb0'].map((color, i) => {
    const top = lathe([[0, 0.3], [0.5, 0.34], [0.46, 0.52], [0.28, 0.68], [0, 0.74]], 24).paint(color);
    for (let dot = 0; dot < 7; dot++) {
      const angle = dot * 0.9 + i;
      top.add(sphere(0.07, 8, 5), { pos: [Math.cos(angle) * 0.36, 0.56 - (dot % 2) * 0.08, Math.sin(angle) * 0.36], scale: [1, 0.6, 1], color: '#ffffff' });
    }
    return top;
  });
  const duckGeo = new Geometry()
    .add(sphere(0.2, 16), { pos: [0, 0.11, 0], scale: [0.85, 0.7, 1.25], color: '#ffd84a' })
    .add(cone(0.1, 0.2, 8), { pos: [0, 0.17, -0.27], rot: [-1.9, 0, 0], color: '#ffc72e' })
    .add(sphere(0.125, 14), { pos: [0, 0.32, 0.15], color: '#ffe066' })
    .add(cone(0.05, 0.12, 8), { pos: [0, 0.31, 0.31], rot: [Math.PI / 2, 0, 0], color: '#ff8a2e' })
    .add(sphere(0.02, 6), { pos: [0.075, 0.36, 0.24], color: '#1c1c28' })
    .add(sphere(0.02, 6), { pos: [-0.075, 0.36, 0.24], color: '#1c1c28' });
  const putterGeo = new Geometry()
    .add(box(0.46, 0.15, 0.13, 0.03), { pos: [0, 0.1, 0], color: '#dfe6f2' })
    .add(cylinder(0.024, 0.024, 1.5, 8), { pos: [0.18, 0.84, 0], color: '#8892a8' })
    .add(cylinder(0.042, 0.036, 0.5, 10), { pos: [0.18, 1.6, 0], color: '#d9483b' });
  assets = {
    ballGeo: sphere(BALL, 32),
    putterGeo,
    postCap: sphere(0.19, 12),
    cupHole: cylinder(CUP, CUP, 0.02, 28),
    cupRim: torus(CUP, 0.028, 30, 6),
    flagPole,
    flagFabric: plane(1.02, 0.66, 14, 1).warp(([x, , z]) => [x + 0.51, Math.sin((x + 0.51) * 7) * 0.09, z]),
    bumperStem: cylinder(0.24, 0.2, 0.42, 16),
    bumperCaps,
    padPlane: plane(1.4, 1.4),
    portalBase: cylinder(0.54, 0.54, 0.03, 32),
    portalRings: [torus(0.31, 0.048, 28, 6), torus(0.55, 0.048, 28, 6)],
    lilyPad: cylinder(0.2, 0.2, 0.02, 12),
    rocks: Array.from({ length: 5 }, (_, i) => rock(1, i)),
    duckGeo,
  };
  assetCache.set(isSoftware, assets);
  return assets;
}

const game = createGame({
  title: 'Meadow Mini-Golf 3D',
  startScreen: (options) => clubhouse(options, card),
  accent: '#ffcf26',
  levels: HOLES.map(({ name }) => name),
  levelWord: 'Hole',
  isJourney: true,
  isYoung: true,
  load,
  start: () => {
    showChips();
    lineUp();
    orbit.settle();
    orbit.update(0);
    shownPowerBar = false;
    powerBar.hidden = false;
  },
  onPause: () => {
    if (pull) restoreAim();
    aim.isShown = false;
  },
});
const world = createWorld(game.stage, { label: 'A mini-golf hole in a flowery meadow' });
const orbit = createOrbit(world, { distance: 7.5, pitch: 0.49, nearest: 4, farthest: 55, lowest: 0.2, highest: 1.4, smoothing: 7, canDrag: ({ button }) => button === 2 });
game.button({ label: 'Turn the view left', mark: '↶', side: 'left', key: 'q', onPress: () => orbit.nudge(-0.5) });
game.button({ label: 'Turn the view right', mark: '↷', side: 'left', key: 'e', onPress: () => orbit.nudge(0.5) });
const mapButton = game.button({ label: 'See the whole hole', mark: icon('map'), key: 'v', onPress() {
  if (!canPutt() || pull) return;
  if (overview) lineUp();
  else {
    overview = true;
    frameHole();
  }
} }).node;
const powerFill = el('span');
const percent = el('strong');
const powerBar = el('div', { className: 'power', hidden: true },
  el('span', { className: 'hint' }, 'Drag back to putt'),
  el('div', { className: 'gauge' }, el('div', {}, powerFill), percent));
game.tray.append(powerBar);

function frameHole() {
  const bounds = [0, 1].map((i) => {
    const values = hole.outline.map((point) => point[i]);
    const high = Math.max(...values), low = Math.min(...values);
    return { span: high - low + 3, mid: (high + low) / 2 };
  });
  const [x, z] = bounds;
  orbit.pitch = 1.4;
  orbit.yaw = 0;
  orbit.target = [x.mid, 0, z.mid];
  orbit.distance = Math.max(z.span, x.span / world.aspect) * 1.36 / clamp(1.25 / world.aspect, 1, 2.1);
}
new ResizeObserver(() => { if (overview) frameHole(); }).observe(world.surface);

const showChips = () => {
  game.chip('par', `Hole ${game.level + 1}  ·  Par ${hole.par}`);
  game.chip('strokes', `${strokes} ${strokes === 1 ? 'putt' : 'putts'}`);
};

// --- Building a hole -----------------------------------------------------------------

function load(level) {
  hole = layHole(level);
  random = seeded(level * 17 + 5);
  world.clear();
  course = Math.floor(level / NINE);
  cupFloor = hole.ground(hole.cup[0], hole.cup[1]);
  portalAnchors = hole.portals.map(([px, pz]) => [px, hole.ground(px, pz) + 0.2, pz]);
  ducks = [];
  trail.length = 0;
  simTime = remainder = 0;
  lastPowerPct = -1;
  shownPowerBar = shownAiming = shownOverview = null;
  if (course !== skyCourse) {
    skyCourse = course;
    world.setSky({
      ground: '#a0d980', clouds: 0.26, fog: 0.014,
      sunDirection: [-0.62, 0.81, 0.38], sunLight: [2.4, 2.28, 1.92], ...themes[course],
    });
  }
  world.shadow.radius = 13;
  [strokes, isMoving, dropping, moveTime, pull] = [0, false, 0, 0, null];
  const assets = getAssets(world.isSoftware);
  buildGreen(assets);
  scenery = landscape(world, hole, course, random);
  buildThings(assets);

  const [x, z] = hole.start;
  ball = { pos: [x, hole.height(x, z) + BALL, z], velocity: [0, 0, 0], isResting: true, turn: quat.none() };
  ball.node = world.mesh(assets.ballGeo, { map: ballSkin, shine: 0.35, gloss: 70, rim: 0.12 });
  ball.shadow = world.root.add(blob(BALL * 1.7, 0.5));
  safe = [...ball.pos];
  putter = world.group();
  putter.mesh(assets.putterGeo, { shine: 1.2, mirror: 0.25 });
  putter.swing = 0;
  putter.pullBack = 0.5;
  putter.follow = -0.45;
  putter.baseY = ball.pos[1] - BALL;
  putter.heading = 0;
  putter.isVisible = false;
  lineUp();
  orbit.settle();
}

/** Turns the view and the aim towards the cup, or the next bend. */
function lineUp() {
  const [x, , z] = ball.pos;
  const [tx, tz] = hole.aimFrom([x, z]);
  const heading = Math.atan2(tx - x, tz - z);
  overview = false;
  preview = null;
  aim = { heading, power: clamp(Math.sqrt(Math.hypot(tx - x, tz - z)) * 0.205, 0.14, 0.68), isShown: false };
  orbit.pitch = 0.36;
  orbit.yaw += turnTo(orbit.yaw, heading + Math.PI);
  orbit.distance = 5.5;
  orbit.target = [x + Math.sin(heading) * 1.85, ball.pos[1] + 0.23, z + Math.cos(heading) * 1.85];
}

function buildGreen(assets) {
  const { outline, ground } = hole;
  const hasHills = hole.hills.length > 0;
  const points = outlineArea(outline.map(([x, z]) => [x, -z])) > 0 ? outline : [...outline].reverse();
  const flat = points.map(([x, z]) => [x, -z]);
  const indices = triangulate(flat);
  // Cuts large triangles up, so that hills come out round.
  const pieces = [];
  if (hasHills) {
    const maxLenSq = (world.isSoftware ? 1.5 : 0.62) ** 2;
    const split = (a, b, c) => {
      const ab = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
      const bc = (b[0] - c[0]) ** 2 + (b[1] - c[1]) ** 2;
      const ca = (c[0] - a[0]) ** 2 + (c[1] - a[1]) ** 2;
      if (ab < maxLenSq && bc < maxLenSq && ca < maxLenSq) {
        pieces.push([a, b, c]);
        return;
      }
      if (ab >= bc && ab >= ca) {
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        split(a, mid, c);
        split(mid, b, c);
      } else if (bc >= ca) {
        const mid = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2];
        split(b, mid, a);
        split(mid, c, a);
      } else {
        const mid = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2];
        split(c, mid, b);
        split(mid, a, b);
      }
    };
    for (let i = 0; i < indices.length; i += 3) split(points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]);
  } else {
    for (let i = 0; i < indices.length; i += 3) pieces.push([points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]]);
  }
  const green = new Geometry();
  const vertexByKey = new Map();
  const up = [0, 1, 0];
  const slope = (x, z) => v3.unit([ground(x - 0.05, z) - ground(x + 0.05, z), 0.1, ground(x, z - 0.05) - ground(x, z + 0.05)]);
  const addVertex = ([x, z]) => {
    const key = `${Math.round(x * 1000)},${Math.round(z * 1000)}`;
    let index = vertexByKey.get(key);
    if (index === undefined) {
      index = green.vertex([x, hasHills ? ground(x, z) : 0, z], hasHills ? slope(x, z) : up, [x / 2.3, z / 2.3]);
      vertexByKey.set(key, index);
    }
    return index;
  };
  for (let i = 0; i < pieces.length; i++) {
    const [a, b, c] = pieces[i];
    green.indices.push(addVertex(a), addVertex(b), addVertex(c));
  }
  world.mesh(green, { map: turf, shine: 0.005, rim: 0.01, castsShadow: false });

  // Wooden sides that follow the ground, down to the meadow.
  const wood = new Geometry();
  const posts = new Geometry();
  const plankBevel = world.isSoftware ? 0 : 0.05;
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
      wood.add(box(0.26, tall, v3.length(forward) + 0.04, plankBevel), { pos: [middle[0], middle[1] + 0.3 - tall / 2, middle[2]], rot: quat.look(v3.unit(forward)), color: part % 2 ? '#ffffff' : '#ecdccb' });
    }
    if (long < 1.5 && i % 5) return;
    const gy = ground(ax, az);
    posts.add(cylinder(0.2, 0.18, gy + 0.95, 10), { pos: [ax + ox, (gy + 0.95) / 2 - 0.4, az + oz] });
    posts.add(assets.postCap, { pos: [ax + ox, gy + 0.6, az + oz], color: ['#ff6b5e', '#ffd23f', '#4aa8ff'][i % 3] });
  });
  world.mesh(wood, { color: themes[course].rail, map: 'wood', uv: [0.7, 1.4], shine: 0.25 });
  world.mesh(posts, { color: '#fff3df', shine: 0.4 });

  if (hole.jump) {
    const { x0, x1, from, to, rise } = hole.jump;
    const wedge = extrude([[0, 0], [from - to, 0], [from - to, rise]], x1 - x0, 0.01);
    world.mesh(wedge, { color: '#ffb84d', map: 'wood', uv: [1, 1], shine: 0.4 }, { pos: [(x0 + x1) / 2, 0.005, from], rot: [0, Math.PI / 2, 0] });
    const chevrons = new Geometry();
    const strip = plane(0.8, 0.5);
    const tilt = [Math.atan2(rise, from - to), 0, 0];
    for (let i = 0; i < 3; i++) {
      const part = 0.25 + i * 0.25;
      chevrons.add(strip, { pos: [(x0 + x1) / 2, part * rise + 0.03, from - part * (from - to)], rot: tilt });
    }
    world.mesh(chevrons, { map: 'chevrons', castsShadow: false });
  }
}

function buildThings(assets) {
  const [cx, cz] = hole.cup;
  world.mesh(assets.cupHole, { color: '#0c1a12', isUnlit: true, castsShadow: false }, { pos: [cx, cupFloor + 0.012, cz] });
  world.mesh(assets.cupRim, { color: '#ffffff', shine: 0.6, castsShadow: false }, { pos: [cx, cupFloor + 0.02, cz], rot: [Math.PI / 2, 0, 0] });
  marker = world.group({ pos: [cx, cupFloor, cz] });
  marker.mesh(assets.flagPole, { shine: 0.8 });
  // A curved pennant that turns to stay readable from either side of the green.
  const number = game.level + 1;
  if (!flags.has(number)) flags.set(number, customTexture(128, (pen) => {
    pen.fillStyle = '#f62b26';
    pen.fillRect(0, 0, 128, 128);
    pen.fillStyle = '#fffcec';
    pen.font = '900 90px Arial';
    pen.textAlign = 'center';
    pen.fillText(String(number), 64, 96);
  }));
  cloth = marker.group({ pos: [0, 1.84, 0] });
  cloth.mesh(assets.flagFabric, { map: flags.get(number), isDoubleSided: true, shine: 0.04 }, { rot: [Math.PI / 2, 0, 0] });

  for (const pond of hole.ponds) buildPond(pond, assets);
  if (hole.bumpers.length) {
    const stems = new Geometry();
    hole.bumpers.forEach(([x, z], i) => {
      const y = hole.ground(x, z);
      stems.add(assets.bumperStem, { pos: [x, y + 0.2, z] });
      const cap = world.mesh(assets.bumperCaps[i % 3], { shine: 0.9, rim: 0.4 }, { pos: [x, y, z], rot: [0, i, 0] });
      hole.bumpers[i].node = { pos: [x, y, z], cap, squash: 0 };
    });
    world.mesh(stems, { color: '#fff1da', shine: 0.3 });
  }
  sails = hole.mills.map(buildMill);
  if (!sails.length) {
    const east = Math.max(...hole.outline.map(([x]) => x)) + 2.7;
    const north = Math.min(...hole.outline.map(([, z]) => z)) - 6.2;
    sails.push(buildMill({ x: east, z: north, reach: [east - 1.6, east + 1.6], pace: 0.48, scenic: true }));
  }
  if (hole.rails.length) {
    const rails = new Geometry();
    for (const [[x, z], [u, v]] of hole.rails) {
      const length = Math.hypot(u - x, v - z);
      const rot = [0, Math.atan2(u - x, v - z), 0];
      const mx = (x + u) / 2, mz = (z + v) / 2;
      rails.add(box(0.1, 0.32, length, world.isSoftware ? 0 : 0.04), { pos: [mx, 0.15, mz], rot, color: '#e95338' });
      rails.add(box(0.12, 0.08, length, world.isSoftware ? 0 : 0.02), { pos: [mx, 0.21, mz], rot, color: '#fff3ba' });
    }
    world.mesh(rails, { shine: 0.15 });
  }
  if (hole.pads.length) {
    const pads = new Geometry();
    for (const [x, z] of hole.pads) pads.add(assets.padPlane, { pos: [x, hole.ground(x, z) + 0.012, z] });
    world.mesh(pads, { map: 'chevrons', castsShadow: false });
  }
  if (hole.portals.length) {
    const bases = new Geometry();
    const rings = new Geometry();
    const flat = [Math.PI / 2, 0, 0];
    for (const [x, z] of hole.portals) {
      const y = hole.ground(x, z) + 0.025;
      bases.add(assets.portalBase, { pos: [x, y, z] });
      for (const ring of assets.portalRings) rings.add(ring, { pos: [x, y, z], rot: flat });
    }
    world.mesh(bases, { color: '#442080', castsShadow: false });
    world.mesh(rings, { color: '#b966ff', emissive: [0.5, 0.14, 1], castsShadow: false });
  }
}

function buildPond(pond, assets) {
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
      const r = 0.13 + random() * 0.07;
      rim.add(assets.rocks[i % assets.rocks.length], { pos: [x + Math.cos(angle) * pond.radius, y + 0.02, z + Math.sin(angle) * pond.radius], rot: [0, angle, 0], scale: [r * 1.2, r * 0.6, r * 1.2], color: mixColor('#b9b2a8', '#e6ded0', random()) });
    }
  } else {
    world.mesh(plane(pond.x1 - pond.x0, pond.z0 - pond.z1), water, { pos: [x, y + 0.02, z] });
    for (let i = 0; i < 44; i++) {
      const part = random();
      const [rx, rz] = i % 3 === 0 ? [pond.x1, lerp(pond.z0, pond.z1, part)] : [lerp(pond.x0, pond.x1, part), pond.z1];
      const r = 0.11 + random() * 0.06;
      rim.add(assets.rocks[i % assets.rocks.length], { pos: [rx, y + 0.02, rz], rot: [0, part * 6.28, 0], scale: [r * 1.2, r * 0.5, r * 1.2], color: mixColor('#b9b2a8', '#e6ded0', random()) });
    }
  }
  world.mesh(rim, { shine: 0.1, castsShadow: false });
  const pads = new Geometry();
  for (let i = 0; i < 3; i++) pads.add(assets.lilyPad, { pos: [x + (random() - 0.5) * 1.3, y + 0.04, z + (random() - 0.5) * 1.3], color: '#3f9e4d' });
  world.mesh(pads, { shine: 0.4, castsShadow: false });

  const duck = world.mesh(assets.duckGeo, { shine: 0.5, rim: 0.3 }, { pos: [x, y + 0.02, z], scale: 0.9 });
  ducks.push({ node: duck, x, y, z, reach: (isRound ? pond.radius : 1) * 0.55 });
}

function buildMill(mill) {
  const base = hole.ground(mill.x, mill.z);
  const node = world.group({ pos: [mill.x, base, mill.z] });
  if (mill.scenic) {
    node.scale = 1.38;
    node.turn(0, -0.45, 0);
  }
  const stone = new Geometry();
  for (const side of [-1, 1]) {
    const edge = side < 0 ? mill.reach[0] - mill.x : mill.reach[1] - mill.x;
    const wide = Math.abs(edge) - MILL_GAP;
    stone.add(box(wide, 1.1, MILL_DEEP * 2, 0.08), { pos: [side * (MILL_GAP + wide / 2), 0.5, 0] });
  }
  stone.add(box(MILL_GAP * 2 + 0.7, 0.4, MILL_DEEP * 2, 0.08), { pos: [0, 1.1, 0] });
  node.mesh(stone, { color: '#f6ead6', map: 'bricks', uv: [0.6, 0.6], shine: 0.15 });
  node.mesh(lathe([[1.02, 1.2], [0.66, 3.5], [0, 3.5]], 10, { isFlat: true }), { color: '#fff8ea', map: 'stone', uv: [2, 1], shine: 0.2 });
  const trim = new Geometry()
    .add(cone(0.95, 1.1, 10, { isFlat: true }), { pos: [0, 4.02, 0], color: '#e2553f' })
    .add(box(0.34, 0.5, 0.06, 0.03), { pos: [0, 2.6, 0.83], rot: [-0.15, 0, 0], color: '#5a89c9' });
  for (const side of [-1, 1]) trim.add(box(0.12, 1.02, 0.14, 0.03), { pos: [side * MILL_GAP, 0.5, MILL_DEEP + 0.02], color: WOOD });
  trim.add(box(MILL_GAP * 2 + 0.2, 0.14, 0.16, 0.03), { pos: [0, 1.02, MILL_DEEP + 0.02], color: WOOD });
  for (const y of [1.35, 3.45]) trim.add(cylinder(y > 2 ? 0.86 : 1.1, y > 2 ? 0.86 : 1.1, 0.13, 16), { pos: [0, y, 0], color: '#be4226' });
  trim.add(sphere(0.105, 12), { pos: [0, 4.6, 0], color: '#ffc315' });
  for (const side of [-1, 1]) trim.add(box(0.28, 0.43, 0.08), { pos: [0.59 * side, 1.95, 0.71], rot: [0, side * 0.65, 0], color: '#284a60' });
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
  const materials = [...node.children, ...hub.children].map((child) => child.material).filter(Boolean);
  return { hub, mill, materials, alpha: 1 };
}

// --- Putting -------------------------------------------------------------------------

const { surface } = world;
const canPutt = () => game.isPlaying() && !isMoving && dropping === 0;

surface.addEventListener('pointerdown', (event) => {
  if (!canPutt() || event.button !== 0 || pull) return;
  surface.setPointerCapture(event.pointerId);
  const { pos, target } = world.camera;
  pull = {
    previous: { ...aim },
    id: event.pointerId, x: event.clientX, y: event.clientY,
    yaw: Math.atan2(pos[0] - target[0], pos[2] - target[2]),
    length: clamp(surface.clientHeight - event.clientY - 24, 66, 190),
  };
  aim.isShown = false;
});
function drag(event) {
  if (pull?.id !== event.pointerId) return;
  const dx = event.clientX - pull.x, dy = event.clientY - pull.y;
  const far = Math.hypot(dx, dy);
  aim.isShown = far > 9;
  if (!aim.isShown) return;
  aim.power = clamp((far - 9) / pull.length, 0.035, 1);
  // Snap very small sideways slips to a straight putt.
  aim.heading = Math.PI + pull.yaw + (Math.abs(dx) < 3 ? (dy < 0 ? Math.PI : 0) : Math.atan2(dx, dy));
}
surface.addEventListener('pointermove', drag);
surface.addEventListener('pointerup', (event) => {
  if (pull?.id !== event.pointerId) return;
  drag(event);
  if (!aim.isShown || !canPutt()) return restoreAim();
  pull = null;
  putt();
});
function restoreAim() {
  aim = pull.previous;
  preview = null;
  pull = null;
}
function cancelDrag(event) {
  if (pull?.id === event.pointerId) restoreAim();
}
surface.addEventListener('pointercancel', cancelDrag);
surface.addEventListener('lostpointercapture', cancelDrag);
game.onKey(' ', () => {
  if (canPutt() && !pull) putt();
});

function aimWithKeys(seconds) {
  const [turn, more] = game.axis();
  if (pull || (!turn && !more)) {
    heldTime = 0;
    return;
  }
  heldTime += seconds;
  const delta = seconds * (0.24 + 0.76 * smooth(0.12, 0.55, heldTime));
  aim.isShown = true;
  aim.heading -= turn * delta * 1.6;
  aim.power = clamp(aim.power + more * delta * 0.62, 0.035, 1);
}

function launch() {
  const speed = launchSpeed(aim.power);
  return [Math.sin(aim.heading) * speed, 0, Math.cos(aim.heading) * speed];
}

function putt() {
  trail.length = 0;
  remainder = 0;
  ball.isResting = false;
  strokes += 1;
  safe = [...ball.pos];
  ball.velocity = launch();
  [isMoving, moveTime] = [true, 0];
  aim.isShown = false;
  putter.swing = 1;
  putter.pullBack = 0.34 + aim.power * 0.55;
  putter.follow = -0.35 - aim.power * 0.25;
  putter.baseY = ball.pos[1] - BALL;
  putter.heading = aim.heading;
  play('putt');
  world.burst({ pos: ball.pos, count: 8, colors: ['#8fdc6a', '#5faf45'], kind: 'confetti', speed: 1.6, up: 2, size: 0.04, life: 0.6 });
  showChips();
}

function roll(seconds) {
  remainder += seconds;
  while (remainder >= STEP && isMoving) {
    remainder -= STEP;
    simTime += STEP;
    moveTime += STEP;
    const speed = Math.hypot(ball.velocity[0], ball.velocity[2]);
    if (speed > 0.01) ball.turn = quat.unit(quat.mul(quat.axis([ball.velocity[2], 0, -ball.velocity[0]], (speed * STEP) / BALL), ball.turn));
    const event = hole.step(ball, STEP, simTime);
    if (event === 'portal' || event === 'boost') {
      play('spring');
      world.burst({ pos: ball.pos, count: 20, kind: 'sparkle', colors: [event === 'portal' ? '#e797ff' : '#ffce36', '#ffffff'], speed: 2.6 });
    }
    if (speed > 3) {
      trail.push({ pos: ball.pos, at: simTime });
      if (trail.length > 18) trail.shift();
    }
    if (event === 'wall' && speed > 0.6) {
      play('knock', speed / 6);
      if (speed > 5) world.shake(0.05);
    } else if (event === 'sail') {
      play('bump');
      world.shake(0.18);
      game.say('Blocked by a sail!');
    } else if (event === 'bumper') {
      play('spring');
      world.shake(0.13);
      let nearest = hole.bumpers[0].node;
      let best = Infinity;
      for (let i = 0; i < hole.bumpers.length; i++) {
        const candidate = hole.bumpers[i].node;
        const dx = candidate.pos[0] - ball.pos[0], dz = candidate.pos[2] - ball.pos[2];
        const d2 = dx * dx + dz * dz;
        if (d2 < best) { best = d2; nearest = candidate; }
      }
      nearest.squash = 1;
      world.burst({ pos: [nearest.pos[0], nearest.pos[1] + 0.6, nearest.pos[2]], count: 12, colors: ['#ffd23f', '#ffffff'], kind: 'sparkle', speed: 2.5, size: 0.2 });
    } else if (event === 'splash') return splash();
    else if (event === 'cup') return sink();
    if (ball.isResting) break;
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
  world.shake(0.18);
  world.burst({ pos: ball.pos, count: 40, colors: ['#e2f8ff', '#7fd6f5'], kind: 'ball', speed: 2.2, up: 5, size: 0.08, gravity: 12 });
  game.say('Splash! Try that putt again');
  ball.pos = [...safe];
  ball.inGate = ball.onPad = false;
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
  const roundComplete = (game.level + 1) % NINE === 0 && card.slice(course * NINE, game.level + 1).every((n) => n !== null);
  const milestone = card.every((n) => n !== null) ? 'All 36 holes complete!' :
    roundComplete ? COURSES[course] + ' complete!' : null;
  game.finish({
    score: Math.max(20, 100 + under * 25) + (strokes === 1 ? 75 : 0),
    heading: strokes === 1 ? 'Hole in one!' : under > 0 ? 'Birdie!' : under === 0 ? 'Right on par!' : 'In the hole!',
    stars: strokes <= Math.max(1, par - 1) ? 3 : strokes <= par ? 2 : 1,
    lines: [...(milestone ? [el('strong', {}, milestone)] : []), `🏌️ ${strokes} ${strokes === 1 ? 'putt' : 'putts'} · par ${par}`, scorecard()],
    meta: { putts: strokes },
  });
}

function scorecard() {
  const row = (label, values) => el('tr', {}, el('th', { scope: 'row' }, label), values.map((value) => el('td', {}, String(value ?? '·'))));
  const offset = course * NINE;
  const round = HOLES.slice(offset, offset + NINE);
  const done = card.filter((putts) => putts !== null);
  const total = done.reduce((sum, putts) => sum + putts, 0);
  return el('table', { className: 'scorecard', 'aria-label': 'Scorecard' },
    row('Hole', round.map((_, i) => offset + i + 1)), row('Par', round.map(({ par }) => par)), row('Putts', card.slice(offset, offset + NINE)),
    el('caption', {}, COURSES[course], el('br'), `${done.length} of ${HOLES.length} holes · ${total} ${total === 1 ? 'putt' : 'putts'}`));
}

/** Dots along the way the ball will go, found by rolling an invisible ball. */
function predict() {
  const ghost = { pos: ball.pos, velocity: launch(), inGate: ball.inGate, onPad: ball.onPad };
  const points = [];
  const { mills } = hole;
  let gap = 0;
  let touchesMill = false;
  for (let i = 1; i <= 520; i++) {
    const [bx, by, bz] = ghost.pos;
    const event = hole.step(ghost, STEP, simTime + i * STEP);
    const [gx, gy, gz] = ghost.pos;
    gap += Math.hypot(gx - bx, gy - by, gz - bz);
    if (!touchesMill && mills.length) {
      for (let m = 0; m < mills.length; m++) {
        const mill = mills[m];
        if (Math.abs(gz - mill.doorZ) < 0.65 && gx > mill.doorMinX - 0.5 && gx < mill.doorMaxX + 0.5) {
          touchesMill = true;
          break;
        }
      }
    }
    if (event === 'splash' || event === 'cup' || ghost.isResting) {
      points.push({ pos: ghost.pos, end: event || 'stop' });
      break;
    }
    if (gap > 0.36 || event) {
      points.push({ pos: ghost.pos, hit: event });
      gap = 0;
    }
    if (points.length >= 48) break;
  }
  return { points, power: aim.power, heading: aim.heading, at: simTime, touchesMill };
}

function drawAim(now) {
  if (!preview || preview.power !== aim.power || preview.heading !== aim.heading ||
      (preview.touchesMill && simTime - preview.at >= 0.05)) preview = predict();
  const color = mixColor('#fff89c', '#ff6328', aim.power ** 2);
  const { points } = preview;
  const last = Math.max(1, points.length - 1);
  const pulse = Math.sin(now * 6) * 0.025;
  for (let i = 0; i < points.length; i++) {
    const { pos, hit, end } = points[i];
    const danger = end === 'splash' || hit === 'sail';
    const size = end ? 0.30 + pulse : hit ? 0.135 : lerp(0.082, 0.056, i / last);
    world.sprite({ pos, size, kind: end ? 'ring' : 'ball',
      color: danger ? AIM_DANGER : end === 'cup' ? AIM_CUP : color, alpha: 0.98 });
  }
  const pct = Math.round(aim.power * 100);
  if (lastPowerPct !== pct) {
    lastPowerPct = pct;
    percent.textContent = `${pct}%`;
    powerFill.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
  }
}

// --- Every frame ---------------------------------------------------------------------

world.run((seconds) => {
  const playing = game.isPlaying();
  if (playing) {
    if (!isMoving) simTime += seconds;
    if (isMoving) roll(seconds);
    else if (dropping > 0) {
      dropping += seconds;
      const [cx, cz] = hole.cup;
      ball.pos = [damp(ball.pos[0], cx, 14, seconds), Math.max(cupFloor - 0.3, ball.pos[1] - seconds * 1.6), damp(ball.pos[2], cz, 14, seconds)];
      if (dropping > 1.1) finish();
    } else {
      aimWithKeys(seconds);
      if (aim.isShown) drawAim(world.time);
    }
    const hideBar = !canPutt();
    if (shownPowerBar !== hideBar) {
      shownPowerBar = hideBar;
      powerBar.hidden = hideBar;
    }
    if (shownAiming !== aim.isShown) {
      shownAiming = aim.isShown;
      powerBar.classList.toggle('aiming', aim.isShown);
    }
    if (shownOverview !== overview) {
      shownOverview = overview;
      mapButton.ariaPressed = String(overview);
    }
    while (trail.length && simTime - trail[0].at >= 0.15) trail.shift();
    for (let i = 0; i < trail.length; i++) {
      const point = trail[i];
      world.sprite({ pos: point.pos, size: 0.22, kind: 'ball', alpha: 0.45 * (1 - (simTime - point.at) / 0.15) });
    }
  }
  draw(seconds);
});

function draw(seconds) {
  const { time: now } = world;
  const ready = document.body.dataset.state === 'ready';
  ball.node.pos = ball.pos;
  ball.node.rot = ball.turn;
  ball.node.isVisible = dropping < 0.5;
  const [x, y, z] = ball.pos;
  const floor = hole.height(x, z);
  ball.shadow.pos = [x, floor + 0.03, z];
  ball.shadow.isVisible = dropping === 0;
  ball.shadow.material.alpha = 0.5 / (1 + Math.max(0, y - floor - BALL) * 2);

  if (putter.swing > 0) putter.swing = Math.max(0, putter.swing - seconds * 2.6);
  putter.isVisible = (aim.isShown && canPutt()) || putter.swing > 0;
  if (putter.isVisible) {
    const swinging = putter.swing > 0;
    const ease = swinging ? putter.swing * putter.swing : 0;
    const back = swinging ? lerp(putter.follow, putter.pullBack, ease) : 0.34 + aim.power * 0.55;
    const heading = swinging ? putter.heading : aim.heading;
    const from = swinging ? safe : ball.pos;
    const baseY = swinging ? putter.baseY : floor;
    putter.pos = [from[0] - Math.sin(heading) * back, baseY, from[2] - Math.cos(heading) * back];
    putter.rot = quat.mul(quat.axis([0, 1, 0], heading + Math.PI), quat.axis([1, 0, 0], back * 0.45));
  }

  const toEye = v3.sub(world.camera.pos, marker.pos);
  cloth.turn(0, Math.atan2(toEye[0], toEye[2]) + Math.sin(now * 3) * 0.16, Math.sin(now * 4) * 0.04);
  if (overview) {
    world.sprite({ pos: [x, y + 0.25, z], size: orbit.distance * 0.02, kind: 'ring', color: OVERVIEW_RING, alpha: 0.88 });
  }
  // The flag lifts out of the way when the ball comes close.
  const isNear = Math.hypot(x - hole.cup[0], z - hole.cup[1]) < 1.6 || dropping > 0;
  const flagY = cupFloor + (isNear ? 1.3 : 0);
  if (Math.abs(marker.pos[1] - flagY) > 0.001) {
    const nextY = damp(marker.pos[1], flagY, 5, seconds);
    marker.pos[1] = Math.abs(nextY - flagY) < 0.001 ? flagY : nextY;
  }
  // Each sail points straight down when the doorway is shut.
  const camDx = world.camera.pos[0] - x, camDz = world.camera.pos[2] - z;
  const camDistSq = camDx * camDx + camDz * camDz;
  const camSpan = 1.7 * Math.sqrt(camDistSq);
  for (let i = 0; i < sails.length; i++) {
    const entry = sails[i];
    const { hub, mill, materials } = entry;
    hub.turn(0, 0, (ready ? now : simTime) * mill.pace);
    if (mill.scenic) continue;
    const mx = mill.x - x, mz = mill.z - z;
    const behind = mx * camDx + mz * camDz;
    const blocks = !ready && behind > 0 && behind < camDistSq && Math.abs(mx * camDz - mz * camDx) < camSpan;
    const target = blocks ? 0.18 : 1;
    if (entry.alpha !== target) {
      const next = damp(entry.alpha, target, 12, seconds);
      entry.alpha = Math.abs(next - target) < 0.002 ? target : next;
      for (let m = 0; m < materials.length; m++) materials[m].alpha = entry.alpha;
    }
  }
  for (let i = 0; i < hole.bumpers.length; i++) {
    const { node } = hole.bumpers[i];
    if (node.squash === 0) continue;
    node.squash = Math.max(0, node.squash - seconds * 3);
    node.cap.scale = node.squash === 0 ? [1, 1, 1] : [1 + node.squash * 0.25, 1 - node.squash * 0.35, 1 + node.squash * 0.25];
  }
  if (ducks.length > 0) {
    const bob = Math.sin(now * 2.2);
    for (let i = 0; i < ducks.length; i++) {
      const duck = ducks[i];
      const angle = now * 0.35 + i * 2;
      duck.node.pos = [duck.x + Math.cos(angle) * duck.reach, duck.y + 0.02 + bob * 0.015, duck.z + Math.sin(angle) * duck.reach];
      duck.node.turn(0, -angle, bob * 0.05);
    }
  }

  scenery(now);
  for (let p = 0; p < portalAnchors.length; p++) {
    const [px, py, pz] = portalAnchors[p];
    for (let i = 0; i < 8; i++) {
      const a = now * 2 + i * Math.PI / 4;
      world.sprite({ pos: [px + Math.cos(a) * 0.5, py + Math.sin(a * 3) * 0.14, pz + Math.sin(a) * 0.5], size: 0.16, color: PORTAL_SPARKLE, kind: 'sparkle' });
    }
  }
  if (ready) {
    const wide = world.aspect > 1;
    const yaw = wide ? Math.min(0.38, world.aspect * 0.165) : 0.08;
    world.camera.pos = [hole.start[0], 1.1, hole.start[1] + (wide ? 2.65 : 2.1)];
    world.camera.target = [hole.start[0] - Math.tan(yaw) * 9, wide ? 0.62 : 2.36, world.camera.pos[2] - 9];
  } else {
    if (isMoving && !overview) orbit.target = [x + ball.velocity[0] * 0.15, y + 0.26, z + ball.velocity[2] * 0.15];
    orbit.update(seconds);
  }
  world.shadow.center = [x, y, z];
}
