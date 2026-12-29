import {
  Geometry, blob, box, clamp, createOrbit, createWorld, customTexture, cylinder, damp, dampAngle, gem, glow, mixColor, plane, rgb, seeded, torus, turnTo, v3,
} from '../shared/engine3d.js';
import { clockText, createGame, play } from '../shared/kidnet-3d.js';
import { ISLANDS, SEA, SIZE, buildIsland } from './islands.js';

const GRAVITY = 24;
const WALK = 5.2;
const HOP = 7.6;
const JUMP = 9.6;
const FLIGHT = 1.25;
const REACH = 0.27;
const GEM_COLORS = ['#3fe0ff', '#ff6fd0', '#ffd23f', '#7dff8a', '#a98bff', '#ff9148'];

const SKIES = {
  day: { top: '#2b8ae6', horizon: '#c9eeff', ground: '#4db6d8', clouds: 0.5, sunDirection: [0.5, 0.75, 0.4], fog: 0.0055 },
  golden: {
    top: '#37409b', horizon: '#ffb673', ground: '#a8607a', sunColor: '#ffca7a', cloudColor: '#ffd3ad', clouds: 0.54, fog: 0.007,
    sunDirection: [0.75, 0.3, 0.45], sunLight: [2.9, 1.75, 0.95], skyLight: [0.55, 0.5, 0.86], groundLight: [0.46, 0.3, 0.3],
  },
};

let island, land, hero, me, crystals, friends, pads, portal, water, clouds, time, isGolden, isSolid, hintUntil, found, met, random;

const game = createGame({
  title: 'Voxel Island Quest 3D',
  emblem: '🏝️',
  accent: '#45d17f',
  how: [
    ['🕹️', 'Walk with the stick, the arrow keys or WASD. Drag the picture to look around.'],
    ['💎', 'Find every glowing crystal. Then step into the light at the gate.'],
    ['🟢', 'Jump pads fly you over the sea. Say hello to the bouncy Boings!'],
  ],
  levels: ISLANDS.map(({ name }) => name),
  levelWord: 'Island',
  isJourney: true,
  isYoung: true,
  load,
  start: () => {
    game.say(island.name);
    showChips();
  },
});
const world = createWorld(game.stage, { label: 'A small explorer on islands made of blocks' });
const orbit = createOrbit(world, { distance: 10, pitch: 0.55, yaw: 0, nearest: 5, farthest: 18, lowest: 0.12, highest: 1.3, smoothing: 7 });
game.stick({ label: 'Walk' });
game.button({ label: 'Show me a crystal', mark: '💡', key: 'h', onPress: () => (hintUntil = world.time + 4) });
const lightButton = game.button({ label: 'Golden hour', mark: '🌅', key: 'g', onPress: () => setLight(!isGolden) });
game.button({ label: 'Jump', mark: '⤴', key: ' ', className: 'wide', onPress: jump });

const showChips = () => {
  game.chip('gems', `💎 ${found} / ${crystals.length}`);
  game.chip('time', `⏱ ${clockText(time)}`);
};

function setLight(golden) {
  isGolden = golden;
  world.setSky(SKIES[golden ? 'golden' : 'day']);
  lightButton.node.firstChild.textContent = golden ? '☀️' : '🌅';
  lightButton.node.setAttribute('aria-label', golden ? 'Daylight' : 'Golden hour');
  lightButton.node.title = golden ? 'Daylight' : 'Golden hour';
  if (game.isPlaying()) play('whoosh');
}

// --- Blocks --------------------------------------------------------------------------

/** One block's worth of soft edges and speckles, used for every block. */
const blockTexture = customTexture(64, (pen, size) => {
  pen.fillStyle = '#f4f4f4';
  pen.fillRect(0, 0, size, size);
  const speckle = seeded(5);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      pen.fillStyle = `rgb(${speckle() > 0.5 ? '255 255 255' : '150 150 160'} / ${speckle() * 26}%)`;
      pen.fillRect(x * 8, y * 8, 8, 8);
    }
  }
  pen.fillStyle = 'rgb(255 255 255 / 70%)';
  pen.fillRect(0, 0, size, 3);
  pen.fillStyle = 'rgb(80 80 110 / 26%)';
  pen.fillRect(0, size - 3, size, 3);
  pen.fillRect(size - 2, 0, 2, size);
});

const FACES = [
  { way: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { way: [1, 0, 0], corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { way: [-1, 0, 0], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { way: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { way: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
  { way: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
];
const CORNER_UVS = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** Draws only the block faces that can be seen, darker where blocks meet in a corner. */
class Blocks {
  shape = new Geometry();

  constructor(isSolid) {
    this.isSolid = isSolid;
  }

  add([x, y, z], color, { top = color, skipBottom = true } = {}) {
    const shade = 0.93 + random() * 0.12;
    for (const { way, corners } of FACES) {
      if ((skipBottom && way[1] < 0) || this.isSolid(x + way[0], y + way[1], z + way[2])) continue;
      const tint = rgb(way[1] > 0 ? top : color).map((part) => Math.min(1, part * shade));
      const open = corners.map((corner) => {
        const side = way.map((part, axis) => (part !== 0 ? part : corner[axis] * 2 - 1));
        const axes = [0, 1, 2].filter((axis) => way[axis] === 0);
        const near = axes.map((axis) => side.map((part, i) => (i === axis || way[i] !== 0 ? part : 0)));
        const [a, b, both] = [...near, side].map((step) => this.isSolid(x + step[0], y + step[1], z + step[2]));
        return a && b ? 0.52 : 1 - (a + b + both) * 0.16;
      });
      const first = corners.map((corner, i) => this.shape.vertex(v3.add([x, y, z], corner), way, CORNER_UVS[i], tint.map((part) => part * open[i])))[0];
      // Cuts the square along its brighter diagonal, which keeps the shading smooth.
      const order = open[0] + open[2] >= open[1] + open[3] ? [0, 1, 2, 0, 2, 3] : [1, 2, 3, 1, 3, 0];
      this.shape.indices.push(...order.map((i) => first + i));
    }
  }
}

const TREES = {
  palm(x, y, z, put) {
    const lean = random() > 0.5 ? 1 : 0;
    for (let i = 0; i < 5; i++) put(x + (i > 2 ? lean : 0), y + i, z, i % 2 ? '#a9763f' : '#96642f');
    const [cx, top] = [x + lean, y + 5];
    put(cx, top, z, '#58b848');
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      put(cx + dx, top, z + dz, '#4cae44');
      put(cx + dx * 2, top, z + dz * 2, '#63c552');
      put(cx + dx * 3, top - 1, z + dz * 3, '#7ad75f');
    }
    put(cx + 1, top - 1, z + 1, '#8a4b24');
  },
  maple(x, y, z, put) {
    const leaves = [['#e8662f', '#f2913a'], ['#d9412f', '#ee6a3c'], ['#f0b13a', '#ffd25c']][Math.floor(random() * 3)];
    for (let i = 0; i < 3; i++) put(x, y + i, z, '#84553a');
    for (let dy = 0; dy < 3; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          const far = Math.abs(dx) + Math.abs(dz) + dy;
          if (far < 4 && !(far === 3 && random() > 0.72)) put(x + dx, y + 3 + dy, z + dz, leaves[random() > 0.5 ? 1 : 0]);
        }
      }
    }
  },
  pine(x, y, z, put) {
    put(x, y, z, '#6d4a3a');
    [2, 1, 2, 1, 1, 0].forEach((wide, i) => {
      for (let dx = -wide; dx <= wide; dx++) {
        for (let dz = -wide; dz <= wide; dz++) {
          if (Math.abs(dx) + Math.abs(dz) > wide + (wide === 1 ? 0 : 0.5)) continue;
          put(x + dx, y + 1 + i, z + dz, Math.abs(dx) + Math.abs(dz) === wide ? '#e9f4ff' : '#2f7f68');
        }
      }
    });
    put(x, y + 7, z, '#ffffff');
  },
  ember(x, y, z, put) {
    for (let i = 0; i < 4; i++) put(x, y + i, z, '#3d2f38');
    for (const [dx, dy, dz] of [[1, 3, 0], [-1, 2, 0], [0, 4, 0], [0, 3, 1], [0, 2, -1], [1, 4, 0], [-1, 3, 0], [0, 4, 1]]) put(x + dx, y + dy, z + dz, random() > 0.4 ? '#ff7a3a' : '#ffb347');
  },
};

function load(level) {
  island = ISLANDS[level];
  land = buildIsland(level);
  random = seeded(level + 40);
  world.clear();
  world.shadow.radius = 17;
  setLight(false);
  [time, found, met, hintUntil] = [0, 0, 0, 0];

  // Trees first, because they also shade the ground around them.
  const extras = new Map();
  const place = (x, y, z) => `${x},${y},${z}`;
  for (const [x, z] of island.planted) {
    if (land.isBlocked(x, z)) TREES[island.trees](x, land.height(x, z), z, (...at) => extras.set(place(...at.slice(0, 3)), at));
  }
  isSolid = (x, y, z) => (y < land.height(x, z) && y >= 0) || extras.has(place(x, y, z));
  const blocks = new Blocks(isSolid);
  const { ground } = island;
  for (let z = 0; z < SIZE; z++) {
    for (let x = 0; x < SIZE; x++) {
      const height = land.height(x, z);
      for (let y = 0; y < height; y++) {
        const isTop = y === height - 1;
        const isLava = island.hasLava && Math.hypot(x - 22, z - 22) < 2.6;
        if (isLava && isTop) continue;
        const top = height === 1 ? ground.sand : height <= 3 ? ground.grass : height <= 5 ? ground.high : height <= 7 ? ground.rock : ground.peak;
        const under = height === 1 ? mixColor(ground.sand, '#8a6a4a', 0.3) : y >= height - 1 && height <= 5 ? mixColor(top, '#8a5a3c', 0.55) : mixColor(ground.rock, '#6b5a66', 0.25 + (y % 2) * 0.12);
        blocks.add([x, y, z], under, { top });
      }
    }
  }
  for (const [x, y, z, color] of extras.values()) blocks.add([x, y, z], color, { skipBottom: false });
  world.mesh(blocks.shape, { map: blockTexture, shine: 0.06, gloss: 12, rim: 0.05 });
  if (island.hasLava) {
    world.mesh(cylinder(3, 3, 0.3, 12), { color: '#ff8a2a', map: 'water', uv: [3, 3], emissive: glow('#ff5a12', 1.6), isUnlit: true }, { pos: [22.5, 6.9, 22.5] });
    world.lights.push({ pos: [22.5, 9, 22.5], color: [2.6, 0.9, 0.25], range: 13 });
  }

  addPlants();
  addBridges();
  water = world.mesh(plane(260, 260), { color: isGolden ? '#5a86b8' : '#1fa8cf', map: 'water', uv: [64, 64], ripple: 1.1, alpha: 0.82, shine: 1.4, gloss: 90, mirror: 0.55, castsShadow: false, rim: 0 }, { pos: [SIZE / 2, 0.62, SIZE / 2] });
  world.mesh(plane(260, 260), { color: '#1b6f96', castsShadow: false }, { pos: [SIZE / 2, -1.4, SIZE / 2] });
  addClouds();

  pads = island.pads.map(([from, to]) => {
    const node = world.group({ pos: topOf(from) });
    node.mesh(cylinder(0.46, 0.4, 0.16, 20), { color: '#2ee08a', emissive: glow('#1fd97a', 0.7), shine: 0.8 }, { pos: [0, 0.08, 0] });
    const ring = node.mesh(torus(0.55, 0.05, 24, 6), { color: '#eafff4', emissive: glow('#7dffc0', 0.8) }, { rot: [Math.PI / 2, 0, 0] });
    return { from: topOf(from), to: topOf(to), ring };
  });
  crystals = island.crystals.map((at, i) => {
    const color = GEM_COLORS[i % GEM_COLORS.length];
    const pos = v3.add(topOf(at), [0, 0.72, 0]);
    const node = world.mesh(gem(0.27, 0.72), { color, emissive: glow(color, 0.5), shine: 2, gloss: 70, mirror: 0.35, rim: 0.7 }, { pos });
    const light = { pos, color: v3.scale(rgb(color), 1.1), range: 4 };
    world.lights.push(light);
    return { pos, node, light, color, isFound: false };
  });
  friends = island.friends.map(addFriend);
  addPortal();
  addHero();
  orbit.target = v3.add(me.pos, [0, 1, 0]);
  orbit.yaw = Math.atan2(me.pos[0] - SIZE / 2, me.pos[2] - SIZE / 2);
  orbit.pitch = 0.6;
  orbit.distance = 10;
  orbit.settle();
}

const topOf = ([x, z]) => [x + 0.5, land.floor(x, z), z + 0.5];

function addPlants() {
  const plants = new Geometry();
  const blooms = { palm: ['#ff7aa8', '#ffe27a'], maple: ['#ffffff', '#ffb84d'], pine: ['#9fd0ff', '#ffffff'], ember: ['#ff8a4a', '#ffd06a'] }[island.trees];
  for (let i = 0; i < 260; i++) {
    const [x, z] = [Math.floor(random() * SIZE), Math.floor(random() * SIZE)];
    const height = land.height(x, z);
    if (height < 2 || height > 5 || land.isBlocked(x, z) || land.decks.has(land.index(x, z))) continue;
    const pos = [x + 0.2 + random() * 0.6, height, z + 0.2 + random() * 0.6];
    if (random() > 0.4) {
      for (let blade = 0; blade < 3; blade++) {
        const tall = 0.16 + random() * 0.2;
        plants.add(box(0.06, tall, 0.06), { pos: v3.add(pos, [(blade - 1) * 0.1, tall / 2, random() * 0.12]), color: mixColor(island.ground.grass, '#3d8a35', 0.35) });
      }
    } else {
      plants.add(box(0.05, 0.26, 0.05), { pos: v3.add(pos, [0, 0.13, 0]), color: '#4a9440' });
      plants.add(box(0.17, 0.12, 0.17), { pos: v3.add(pos, [0, 0.3, 0]), color: blooms[i % 2] });
    }
  }
  world.mesh(plants, { rim: 0.05, shine: 0.02 });
}

function addBridges() {
  const planks = new Geometry();
  for (const [at, height] of land.decks) {
    const [x, z] = [at % SIZE, Math.floor(at / SIZE)];
    const isAlongX = land.decks.has(at + 1) && land.decks.has(at - 1);
    for (let i = 0; i < 3; i++) {
      const along = (i + 0.5) / 3;
      const color = mixColor('#c98d4e', '#8f5c2e', random() * 0.6);
      planks.add(isAlongX ? box(0.3, 0.12, 1, 0.02) : box(1, 0.12, 0.3, 0.02), { pos: [x + (isAlongX ? along : 0.5), height - 0.06, z + (isAlongX ? 0.5 : along)], color });
    }
    for (const step of isAlongX ? [-SIZE, SIZE] : [-1, 1]) {
      if (land.decks.has(at + step)) continue;
      const side = Math.sign(step) * 0.46 + 0.5;
      const [px, pz] = isAlongX ? [x + 0.5, z + side] : [x + side, z + 0.5];
      planks.add(box(0.12, 0.9, 0.12, 0.02), { pos: [px, height + 0.35, pz], color: '#7a4c28' });
      planks.add(isAlongX ? box(1, 0.07, 0.07) : box(0.07, 0.07, 1), { pos: [px, height + 0.66, pz], color: '#e6cf9d' });
      planks.add(box(0.14, height + 1, 0.14), { pos: [px, height / 2 - 0.6, pz], color: '#6b4426' });
    }
  }
  if (planks.count > 0) world.mesh(planks, { map: 'wood', shine: 0.08 });
}

function addClouds() {
  clouds = Array.from({ length: 9 }, (_, i) => {
    const shape = new Geometry();
    for (let part = 0; part < 7; part++) shape.add(box(1.5 + random() * 3, 0.7 + random() * 0.7, 1.5 + random() * 2), { pos: [(random() - 0.5) * 5, random() * 0.7, (random() - 0.5) * 3] });
    const angle = (i / 9) * Math.PI * 2;
    return world.mesh(shape, { color: '#ffffff', alpha: 0.86, emissive: [0.22, 0.24, 0.28], castsShadow: false, isFogFree: true }, { pos: [SIZE / 2 + Math.cos(angle) * (24 + random() * 22), 15 + random() * 6, SIZE / 2 + Math.sin(angle) * (24 + random() * 22)] });
  });
}

/** A round, blinking cube that is glad to see you. */
function addFriend(at, i) {
  const color = ['#ff9ec7', '#8fe3ff', '#ffd66b', '#b9f28a', '#c9a8ff'][i % 5];
  const node = world.group({ pos: topOf(at) });
  const body = node.group();
  body.mesh(box(0.7, 0.62, 0.7, 0.14), { color, shine: 0.7, gloss: 40, rim: 0.5 }, { pos: [0, 0.31, 0] });
  const face = new Geometry();
  for (const side of [-1, 1]) {
    face.add(box(0.1, 0.16, 0.04), { pos: [side * 0.16, 0.38, 0.35], color: '#232538' });
    face.add(box(0.04, 0.05, 0.02), { pos: [side * 0.16 + 0.02, 0.42, 0.375], color: '#ffffff' });
    face.add(box(0.1, 0.05, 0.03), { pos: [side * 0.26, 0.27, 0.35], color: '#ff7f9c' });
    face.add(box(0.12, 0.26, 0.1, 0.03), { pos: [side * 0.2, 0.72, 0], color });
  }
  face.add(box(0.1, 0.04, 0.03), { pos: [0, 0.27, 0.355], color: '#232538' });
  body.mesh(face, {});
  world.root.add(Object.assign(blob(0.45, 0.4), { pos: v3.add(topOf(at), [0, 0.03, 0]) }));
  return { node, body, home: topOf(at), beat: i * 0.7, isMet: false, wait: 0 };
}

function addPortal() {
  const node = world.group({ pos: topOf(island.portal) });
  const stones = new Geometry();
  for (const side of [-1, 1]) {
    for (let y = 0; y < 3; y++) stones.add(box(0.5, 0.9, 0.6, 0.07), { pos: [side * 1.05, 0.45 + y * 0.88, 0], rot: [0, side * y * 0.06, 0], color: y % 2 ? '#b8b2c8' : '#a39cb8' });
  }
  stones.add(box(2.9, 0.5, 0.75, 0.08), { pos: [0, 2.95, 0], color: '#c9c3d8' });
  stones.add(box(2.6, 0.14, 1.5, 0.04), { pos: [0, 0.02, 0], color: '#938cab' });
  node.mesh(stones, { map: 'stone', shine: 0.15 });
  const veil = node.mesh(box(1.6, 2.5, 0.06), { color: '#9ff5ff', map: 'water', alpha: 0.12, emissive: glow('#3fd8ff', 0.4), isUnlit: true, isAdditive: true, castsShadow: false }, { pos: [0, 1.35, 0] });
  portal = { node, veil, pos: topOf(island.portal), isOpen: false };
}

function addHero() {
  hero = world.group();
  const skin = '#c98a5e';
  hero.body = hero.group();
  const middle = new Geometry()
    .add(box(0.4, 0.42, 0.26, 0.04), { pos: [0, 0.62, 0], color: '#f25c3b' })
    .add(box(0.42, 0.08, 0.28, 0.02), { pos: [0, 0.45, 0], color: '#6b4426' })
    .add(box(0.34, 0.36, 0.18, 0.05), { pos: [0, 0.66, -0.2], color: '#3f7fd6' })
    .add(box(0.2, 0.12, 0.08, 0.02), { pos: [0, 0.6, -0.31], color: '#ffd23f' });
  hero.body.mesh(middle, { rim: 0.3 });
  const head = new Geometry()
    .add(box(0.42, 0.38, 0.4, 0.05), { pos: [0, 1.04, 0], color: skin })
    .add(box(0.6, 0.06, 0.62, 0.02), { pos: [0, 1.22, 0.02], color: '#ecca7f' })
    .add(box(0.42, 0.18, 0.42, 0.05), { pos: [0, 1.32, 0], color: '#f2d893' })
    .add(box(0.44, 0.06, 0.44, 0.01), { pos: [0, 1.27, 0], color: '#f25c3b' })
    .add(box(0.44, 0.16, 0.12, 0.03), { pos: [0, 1.08, -0.17], color: '#4a2f22' });
  for (const side of [-1, 1]) head.add(box(0.06, 0.1, 0.03), { pos: [side * 0.1, 1.04, 0.2], color: '#20222f' });
  head.add(box(0.12, 0.03, 0.02), { pos: [0, 0.93, 0.2], color: '#8a4a38' });
  hero.body.mesh(head, { rim: 0.3 });
  const limb = (width, height, color) => box(width, height, width, 0.03).at([0, -height / 2, 0]).paint(color);
  hero.limbs = [[-0.11, 0.42, '#34508c', 1], [0.11, 0.42, '#34508c', -1], [-0.27, 0.8, skin, -1], [0.27, 0.8, skin, 1]].map(([x, y, color, swing]) => {
    const joint = hero.body.group({ pos: [x, y, 0] });
    joint.mesh(limb(y > 0.5 ? 0.13 : 0.17, y > 0.5 ? 0.38 : 0.42, color), { rim: 0.3 });
    return { joint, swing };
  });
  hero.shadow = world.root.add(blob(0.42, 0.5));
  me = { pos: topOf(island.start), velocity: [0, 0, 0], facing: Math.PI, stride: 0, isOnGround: true, safe: topOf(island.start), flight: null, squash: 0 };
}

// --- Walking -------------------------------------------------------------------------

/** The highest floor under the explorer's feet, or a wall if a tree is in the way. */
function floorAt(x, z) {
  let highest = SEA;
  for (const [dx, dz] of [[-REACH, -REACH], [REACH, -REACH], [-REACH, REACH], [REACH, REACH]]) {
    const [cx, cz] = [Math.floor(x + dx), Math.floor(z + dz)];
    highest = Math.max(highest, land.isBlocked(cx, cz) ? 99 : land.floor(cx, cz));
  }
  return highest;
}

function jump() {
  if (!me.isOnGround || me.flight) return;
  me.velocity[1] = JUMP;
  me.isOnGround = false;
  play('jump');
}

function walk(seconds) {
  const [side, ahead] = game.axis();
  const amount = Math.min(1, Math.hypot(side, ahead));
  const { yaw } = orbit;
  let move = [side * Math.cos(yaw) - ahead * Math.sin(yaw), -side * Math.sin(yaw) - ahead * Math.cos(yaw)];
  if (amount > 0.05) {
    const heading = Math.atan2(move[0], move[1]);
    me.facing = dampAngle(me.facing, heading, 14, seconds);
    // The camera swings gently round behind, unless a finger is turning it.
    if (!orbit.isDragging && Math.abs(turnTo(yaw + Math.PI, heading)) < 2.4) orbit.yaw += turnTo(yaw + Math.PI, heading) * 0.7 * seconds;
  }
  move = move.map((part) => part * WALK);
  if (me.flight) return fly(seconds);

  const pos = me.pos;
  for (const [axis, step] of [[0, move[0] * seconds], [2, move[1] * seconds]]) {
    const next = [...pos];
    next[axis] = clamp(next[axis] + step, -3, SIZE + 3);
    const floor = floorAt(next[0], next[2]);
    if (floor <= pos[1] + 0.02) pos[axis] = next[axis];
    // Hops up a single block without being asked.
    else if (me.isOnGround && floor - pos[1] <= 1.05) {
      me.velocity[1] = HOP;
      me.isOnGround = false;
    }
  }
  me.velocity[1] -= GRAVITY * seconds;
  pos[1] += me.velocity[1] * seconds;
  const floor = floorAt(pos[0], pos[2]);
  if (floor > SEA && floor < 90 && pos[1] <= floor && me.velocity[1] <= 0) {
    if (me.velocity[1] < -9) {
      play('land');
      me.squash = 0.3;
      world.burst({ pos: [pos[0], floor, pos[2]], count: 8, kind: 'puff', colors: ['#fff6df'], speed: 1.4, size: 0.24, gravity: 0, life: 0.5 });
    }
    pos[1] = floor;
    me.velocity[1] = 0;
    me.isOnGround = true;
    const here = [Math.floor(pos[0]), Math.floor(pos[2])];
    if (land.floor(...here) > SEA) me.safe = topOf(here);
  } else if (pos[1] < floor - 0.3 || floor === SEA) me.isOnGround = false;
  me.stride = me.isOnGround && amount > 0.05 ? me.stride + seconds * 12 * amount : 0;
  if (pos[1] < 0.2) splash();

  // A pad also catches an explorer who is hopping up onto it, so nobody sails over it into the sea.
  const pad = pads.find(({ from }) => Math.hypot(from[0] - pos[0], from[2] - pos[2]) < 0.6 && pos[1] > from[1] - 0.6 && pos[1] < from[1] + 1.4);
  if (pad) {
    me.flight = { from: [...pos], to: pad.to, passed: 0 };
    me.facing = Math.atan2(pad.to[0] - pos[0], pad.to[2] - pos[2]);
    play('spring');
    world.burst({ pos, count: 26, colors: ['#7dffc0', '#ffffff'], up: 4, speed: 3, size: 0.16 });
  }
}

/** Sails from a jump pad to its landing place. */
function fly(seconds) {
  const { flight } = me;
  flight.passed = Math.min(FLIGHT, flight.passed + seconds);
  const part = flight.passed / FLIGHT;
  me.pos = v3.lerp(flight.from, flight.to, part);
  me.pos[1] += Math.sin(part * Math.PI) * 5;
  if (random() > 0.4) world.burst({ pos: v3.add(me.pos, [0, 0.5, 0]), count: 1, colors: ['#bfffe0'], kind: 'sparkle', speed: 0.5, size: 0.26, gravity: 1 });
  if (part < 1) return;
  me.flight = null;
  me.velocity = [0, 0, 0];
  me.isOnGround = true;
  me.squash = 0.4;
  play('land');
}

function splash() {
  play('splash');
  world.burst({ pos: [me.pos[0], 0.7, me.pos[2]], count: 34, colors: ['#dff8ff', '#7fdcf5'], kind: 'ball', up: 5, speed: 2.6, size: 0.1, gravity: 13 });
  game.say('Splash! Back to dry land');
  me.pos = [...me.safe];
  me.velocity = [0, 0, 0];
  me.isOnGround = true;
}

function meetThings() {
  const body = v3.add(me.pos, [0, 0.7, 0]);
  for (const crystal of crystals) {
    if (crystal.isFound || Math.abs(crystal.pos[1] - body[1]) > 1.4 || Math.hypot(crystal.pos[0] - body[0], crystal.pos[2] - body[2]) > 0.85) continue;
    crystal.isFound = true;
    crystal.node.isVisible = false;
    world.lights = world.lights.filter((light) => light !== crystal.light);
    found += 1;
    play('gem', found);
    world.burst({ pos: crystal.pos, count: 34, colors: [crystal.color, '#ffffff'], kind: 'sparkle', speed: 4, size: 0.34, gravity: 3 });
    if (found === crystals.length) openPortal();
  }
  for (const friend of friends) {
    if (friend.wait > 0 || v3.distance(v3.add(friend.node.pos, [0, 0.35, 0]), v3.add(me.pos, [0, 0.4, 0])) > 0.85) continue;
    friend.wait = 2;
    if (!friend.isMet) {
      friend.isMet = true;
      met += 1;
      game.say('You made a friend! +25');
    }
    play('giggle');
    me.velocity[1] = 7;
    me.isOnGround = false;
    world.burst({ pos: v3.add(friend.node.pos, [0, 0.9, 0]), count: 14, colors: ['#ff7aa8', '#ffd1e0'], kind: 'ball', up: 2.5, speed: 1.5, size: 0.09, gravity: 2 });
  }
  if (portal.isOpen && Math.hypot(portal.pos[0] - me.pos[0], portal.pos[2] - me.pos[2]) < 0.9 && Math.abs(portal.pos[1] - me.pos[1]) < 1) win();
}

function openPortal() {
  portal.isOpen = true;
  portal.veil.material.alpha = 0.7;
  world.lights.push({ pos: v3.add(portal.pos, [0, 1.6, 0.6]), color: [0.5, 1.7, 2.1], range: 9 });
  play('win');
  game.say('All crystals found! Go to the gate');
}

const points = () => found * 60 + met * 25;

function win() {
  play('win');
  world.burst({ pos: v3.add(portal.pos, [0, 1.5, 0]), count: 90, colors: GEM_COLORS, kind: 'confetti', speed: 5, up: 4, size: 0.09, life: 2, gravity: 5 });
  const bonus = Math.max(0, Math.round(island.par - time)) * 3;
  game.finish({
    score: points() + 150 + bonus,
    heading: 'Island explored!',
    stars: 1 + (met === friends.length) + (time <= island.par),
    lines: [`💎 ${found} crystals · 🐾 ${met} of ${friends.length} Boings met · ⏱ ${clockText(time)}`],
    meta: { friends: met, seconds: Math.round(time) },
  });
}

// --- Every frame ---------------------------------------------------------------------

world.run((seconds) => {
  if (game.isPlaying()) {
    time += seconds;
    walk(seconds);
    meetThings();
    game.setScore(points());
    showChips();
  } else orbit.yaw += seconds * 0.06;
  draw(seconds);
});

function draw(seconds) {
  const { time: now } = world;
  me.squash = Math.max(0, me.squash - seconds * 1.6);
  hero.pos = me.pos;
  hero.turn(0, me.facing, 0);
  hero.body.scale = [1 + me.squash * 0.5, 1 - me.squash, 1 + me.squash * 0.5];
  hero.body.pos[1] = Math.abs(Math.sin(me.stride)) * 0.06;
  const isUp = !me.isOnGround || me.flight;
  for (const { joint, swing } of hero.limbs) joint.turn(isUp ? swing * 0.7 : Math.sin(me.stride) * 0.75 * swing, 0, 0);
  if (me.flight) hero.limbs.slice(2).forEach(({ joint }, i) => joint.turn(-2.7, 0, i ? 0.3 : -0.3));
  const floor = Math.max(...[land.floor(Math.floor(me.pos[0]), Math.floor(me.pos[2])), 0.64]);
  hero.shadow.pos = [me.pos[0], floor + 0.03, me.pos[2]];
  hero.shadow.material.alpha = clamp(0.55 - (me.pos[1] - floor) * 0.08, 0.12, 0.55);

  crystals.forEach((crystal, i) => {
    if (crystal.isFound) return;
    crystal.node.turn(0, now * 1.6 + i, 0);
    crystal.node.pos[1] = crystal.pos[1] + Math.sin(now * 2 + i) * 0.1;
    world.sprite({ pos: crystal.node.pos, size: 0.95 + Math.sin(now * 3 + i) * 0.1, color: crystal.color, alpha: 0.55 });
  });
  if (now < hintUntil && !portal.isOpen) {
    const near = crystals.filter(({ isFound }) => !isFound).sort((a, b) => v3.distance(a.pos, me.pos) - v3.distance(b.pos, me.pos))[0];
    if (near) showBeam(near.pos, near.color);
  }
  if (portal.isOpen) {
    showBeam(portal.pos, '#7fefff');
    if (Math.random() > 0.6) world.burst({ pos: v3.add(portal.pos, [Math.random() * 1.4 - 0.7, 0.3, 0]), count: 1, colors: ['#bff8ff'], kind: 'sparkle', speed: 0.3, up: 1.6, gravity: -1, size: 0.22 });
  }
  portal.veil.material.uv = [1, 1.5, now * 0.05, now * 0.22];
  pads.forEach(({ ring, from }, i) => {
    const beat = (now * 0.9 + i * 0.3) % 1;
    ring.pos[1] = 0.2 + beat * 0.8;
    ring.material.alpha = 1 - beat * 0.98;
    ring.scale = 1 - beat * 0.35;
    world.sprite({ pos: v3.add(from, [0, 0.3, 0]), size: 0.9, color: '#3dffa0', alpha: 0.35 });
  });
  for (const friend of friends) {
    friend.wait = Math.max(0, friend.wait - seconds);
    friend.beat += seconds * (friend.wait > 0 ? 9 : 4.2);
    const up = Math.max(0, Math.sin(friend.beat));
    friend.node.pos[1] = friend.home[1] + up * (friend.wait > 0 ? 0.8 : 0.42);
    const flat = up === 0 ? Math.sin(-friend.beat) * 0.22 : 0;
    friend.body.scale = [1 + Math.abs(flat), 1 - Math.abs(flat), 1 + Math.abs(flat)];
    friend.body.turn(0, Math.atan2(me.pos[0] - friend.home[0], me.pos[2] - friend.home[2]), 0);
  }
  clouds.forEach((cloud, i) => {
    cloud.pos[0] += seconds * (0.25 + (i % 3) * 0.1);
    if (cloud.pos[0] > SIZE + 30) cloud.pos[0] = -30;
  });
  water.material.uv[3] = Math.sin(now * 0.1) * 0.1;
  if (island.hasLava && Math.random() > 0.85) world.burst({ pos: [22 + Math.random() * 2, 7.3, 22 + Math.random() * 2], count: 2, colors: ['#ffb347', '#ff6a2a'], up: 5, speed: 1.2, size: 0.14, gravity: 5 });

  orbit.target = v3.add(me.pos, [0, 0.9, 0]);
  orbit.update(seconds);
  keepInSight(seconds);
  world.shadow.center = me.pos;
}

/** Brings the camera in front of any hill or tree that would hide the explorer. */
let clearance = 20;
function keepInSight(seconds) {
  const { camera } = world;
  const back = v3.sub(camera.pos, camera.target);
  const distance = v3.length(back);
  const way = v3.unit(back);
  let free = distance;
  for (let far = 1; far < distance; far += 0.3) {
    if (!isSolid(...v3.along(camera.target, way, far).map(Math.floor))) continue;
    free = Math.max(3.2, far - 0.7);
    break;
  }
  clearance = Math.min(distance, damp(clearance, free, free < clearance ? 12 : 2.5, seconds));
  camera.pos = v3.along(camera.target, way, clearance);
  camera.pos[1] = Math.max(camera.pos[1], 1.4);
}

function showBeam(pos, color) {
  world.sprite({ pos, to: v3.add(pos, [0, 16, 0]), size: 0.42, color, alpha: 0.75, kind: 'beam' });
  world.sprite({ pos, size: 1.6, color, alpha: 0.7 });
}
