import {
  Geometry, blob, box, createWorld, clamp, damp, dampAngle, extrude, glow, material, quat, seeded, sphere, starOutline, texture, torus, plane, v3,
} from '../shared/engine3d.js';
import { clockText, createGame, hum, play } from '../shared/kidnet-3d.js';
import { balloon, cloudBank, finishArch, floatingIsland } from '../shared/scenery.js';
import { COURSES, layCourse, stepOf, yawOf } from './courses.js';

const RADIUS = 0.45;
const GRAVITY = 17;
const PUSH = 13;
const TOP_SPEED = 9;
const BOOST_SPEED = 13.5;
const STEP = 1 / 120;
const BALLOONS = [['#ff5a5f', '#fff1d6'], ['#3a86ff', '#ffd23f'], ['#8f5bff', '#ffffff'], ['#28a98c', '#fff1d6']];

let track, solids, stars, marble, shadow, ball, clouds, balloons, time, score, collected, checkpoint, camera, padWait, falls;

const game = createGame({
  title: 'Marble Sky Run 3D',
  emblem: '🔮',
  accent: '#ffb02e',
  how: [
    ['🕹️', 'Roll with the stick, the arrow keys or WASD.'],
    ['⭐', 'Collect star rings, ride the moving bridges and zoom over speed pads.'],
    ['☁️', 'Fell off? You float back to the last island.'],
  ],
  levels: COURSES.map((course) => course.name),
  levelWord: 'Course',
  isJourney: true,
  isYoung: true,
  load,
  start() {
    game.say(`Course ${game.level + 1}: ${COURSES[game.level].name}`);
    showChips();
  },
  onPause: () => rolling.set(0),
});
const world = createWorld(game.stage, { label: 'A glass marble on a track in the sky' });
const rolling = hum({ from: 260, sharp: 0.8 });
game.stick({ label: 'Roll the marble' });

const showChips = () => {
  game.chip('stars', `⭐ ${collected} / ${stars.length}`);
  game.chip('time', `⏱ ${clockText(time)}`);
};

// --- Building a course ---------------------------------------------------------------

function load(level) {
  const look = COURSES[level];
  world.clear();
  world.setSky({ hasCloudsBelow: true, ...look.sky });
  track = layCourse(level);
  [time, score, collected, padWait, falls] = [0, 0, 0, 0, 0];

  const slabs = { track: new Geometry(), corner: new Geometry(), rail: new Geometry() };
  const trim = new Geometry();
  solids = track.pieces.map((piece) => {
    const rot = quat.mul(quat.axis([0, 1, 0], yawOf(piece.way)), quat.axis([1, 0, 0], piece.tilt));
    const solid = { ...piece, rot, back: quat.inverse(rot), half: piece.size.map((side) => side / 2), home: piece.pos, speed: [0, 0, 0] };
    const [width, height, length] = piece.size;
    if (piece.kind === 'bridge') {
      solid.node = world.group({ pos: piece.pos, rot });
      solid.node.mesh(box(width, height, length, 0.08), { color: '#f0c48a', map: 'wood', uv: [0.5, 0.5], shine: 0.3 });
      for (const side of [-1, 1]) solid.node.mesh(box(0.16, 0.16, length, 0.04), { color: look.trim, shine: 0.5, emissive: glow(look.trim, 0.25) }, { pos: [side * (width / 2 + 0.02), 0.1, 0] });
    } else {
      slabs[piece.kind].add(box(width, height, length, piece.kind === 'rail' ? 0.07 : 0.06), { pos: piece.pos, rot });
      if (piece.kind !== 'rail') trim.add(box(width + 0.14, height * 0.4, length - 0.04, 0.05), { pos: v3.add(piece.pos, quat.turn(rot, [0, -0.14, 0])), rot });
    }
    return solid;
  });
  world.mesh(slabs.track, { color: look.color, map: 'marble', uv: [0.4, 0.4], shine: 0.55, gloss: 60, mirror: 0.12 });
  world.mesh(slabs.corner, { color: '#fffaf0', map: 'stone', uv: [0.4, 0.4], shine: 0.2 });
  world.mesh(slabs.rail, { color: look.trim, shine: 0.7, gloss: 50, mirror: 0.12, rim: 0.3 });
  world.mesh(trim, { color: look.trim, shine: 0.4 });

  // Islands hold up the start, the corners and the finish.
  const stops = [{ pos: [0, 0, 0] }, ...track.corners, { pos: track.finish.pos }];
  stops.forEach(({ pos }, i) => floatingIsland(world, v3.add(pos, [0, -0.56, 0]), 4.6 + (i % 3) * 0.5, level * 10 + i + 1, { trees: 5, clearing: 3.4 }));
  const middle = v3.scale(track.finish.pos, 0.5);
  const spots = openSpots(level, middle);
  spots.slice(0, 6).forEach(({ pos, size }, i) => floatingIsland(world, pos, size, level * 20 + i + 40, { trees: 8 }));
  balloons = spots.slice(6, 10).map(({ pos }, i) => balloon(world, v3.add(pos, [0, 6, 0]), 1.7, BALLOONS[i]));
  clouds = cloudBank(world, { count: world.isSoftware ? 5 : 13, center: () => [middle[0], Math.min(0, middle[1]), middle[2]], seed: level + 3, near: 10, far: 55, color: look.sky.cloudColor });

  for (const pad of track.pads) {
    pad.node = world.mesh(plane(...pad.size), material({ map: texture('chevrons'), emissive: glow('#ff9d2e', 0.9), castsShadow: false, uv: [1, 1.5] }), { pos: pad.pos, rot: [0, yawOf(pad.way), 0] });
  }
  const gold = material({ color: '#ffc53d', shine: 1, gloss: 70, mirror: 0.45, emissive: glow('#a85a00', 0.35), rim: 0.4 });
  const [hoop, badge] = [torus(0.5, 0.055, 28, 8), extrude(starOutline(0.3, 0.14), 0.14, 0.03)];
  stars = track.stars.map((pos) => {
    const node = world.group({ pos });
    node.mesh(hoop, gold);
    node.mesh(badge, gold);
    return { pos, node, isTaken: false };
  });
  finishArch(world, track.finish.pos, yawOf(track.finish.way), 3.6);

  marble = world.group();
  marble.mesh(sphere(RADIUS * 0.94, 32), { map: 'swirl', shine: 0.4, emissive: glow('#ffffff', 0.12) });
  // Clear glass over the colours: see-through in the middle and mirror-like round the edge.
  marble.shell = world.mesh(sphere(RADIUS, 36), { color: '#dff1ff', alpha: 0.12, edge: 0.75, shine: 2.2, gloss: 140, mirror: 0.9, castsShadow: false });
  shadow = world.root.add(blob(RADIUS * 1.5, 0.5));
  checkpoint = { pos: [0, 0, 0], way: 0 };
  // The start square is behind the first piece, so give it somewhere to stand.
  addStartPad(look);
  ball = { pos: [0, RADIUS + 0.4, 0], velocity: [0, 0, 0], turn: quat.none(), ground: null, way: 0 };
  camera = { yaw: yawOf(0), pos: [0, 5, 8], target: [0, 0.5, 0] };
  moveSolids(0);
}

/** Places for scenery that are well away from the track and the camera behind it. */
function openSpots(level, middle) {
  const random = seeded(level * 31 + 5);
  const spots = [];
  for (let tries = 0; tries < 400 && spots.length < 10; tries++) {
    const size = 3.5 + random() * 3;
    const pos = v3.add(middle, [(random() - 0.5) * 90, (random() - 0.6) * 10, (random() - 0.5) * 90]);
    const isClear = (other, room) => Math.hypot(other[0] - pos[0], other[2] - pos[2]) > size + room;
    if (track.pieces.every((piece) => isClear(piece.pos, 11)) && spots.every((spot) => isClear(spot.pos, spot.size + 2))) spots.push({ pos, size });
  }
  return spots;
}

function addStartPad(look) {
  const size = [4.4, 0.5, 3];
  const pos = [0, -0.25, 1.5];
  world.mesh(box(...size, 0.06), { color: '#fffaf0', map: 'stone', uv: [0.4, 0.4] }, { pos });
  solids.push({ kind: 'corner', way: 0, pos, home: pos, rot: quat.none(), back: quat.none(), half: v3.scale(size, 0.5), speed: [0, 0, 0] });
  for (const [x, z, w, l] of [[0, 2.9, 4.4, 0.24], [-2.1, 1.5, 0.24, 3], [2.1, 1.5, 0.24, 3]]) {
    world.mesh(box(w, 0.42, l, 0.07), { color: look.trim, shine: 0.7 }, { pos: [x, 0.2, z] });
    solids.push({ kind: 'rail', way: 0, pos: [x, 0.2, z], home: [x, 0.2, z], rot: quat.none(), back: quat.none(), half: [w / 2, 0.21, l / 2], speed: [0, 0, 0] });
  }
}

// --- Moving --------------------------------------------------------------------------

let bridgeTime = 0;
function moveSolids(seconds) {
  bridgeTime += seconds;
  for (const solid of solids) {
    if (!solid.move) continue;
    const { side = 0, forward = 0, up = 0, pace } = solid.move;
    const [dx, dz] = stepOf(solid.way);
    // Waits for a moment at each end, so that there is time to roll on.
    const wave = clamp(Math.sin(bridgeTime * pace) * (side ? 1 : 1.35), -1, 1);
    const next = v3.add(solid.home, [dx * forward * wave - dz * side * wave, up * wave, dz * forward * wave + dx * side * wave]);
    if (seconds > 0) solid.speed = v3.scale(v3.sub(next, solid.pos), 1 / seconds);
    solid.pos = next;
    solid.node.pos = next;
  }
}

function rollBall(seconds) {
  const [steer, drive] = game.axis();
  const forward = [-Math.sin(camera.yaw), 0, -Math.cos(camera.yaw)];
  const across = [Math.cos(camera.yaw), 0, -Math.sin(camera.yaw)];
  const push = v3.add(v3.scale(forward, drive), v3.scale(across, steer));
  const grip = ball.ground ? 1 : 0.3;
  let velocity = v3.along(ball.velocity, push, PUSH * grip * seconds);
  velocity[1] -= GRAVITY * seconds;
  const flat = Math.hypot(velocity[0], velocity[2]);
  // Rolls on for a while when nobody steers, and never faster than the track can take.
  const slow = (steer || drive ? 0.35 : 1.3) * grip + (flat > TOP_SPEED ? 1.6 * grip : 0);
  const keep = Math.exp(-slow * seconds);
  velocity = [velocity[0] * keep, velocity[1], velocity[2] * keep];
  let pos = v3.along(ball.pos, velocity, seconds);

  const before = ball.ground;
  ball.ground = null;
  for (const solid of solids) {
    if (Math.abs(pos[0] - solid.pos[0]) > 9 || Math.abs(pos[2] - solid.pos[2]) > 9) continue;
    const local = quat.turn(solid.back, v3.sub(pos, solid.pos));
    const near = local.map((part, axis) => clamp(part, -solid.half[axis], solid.half[axis]));
    const out = v3.sub(local, near);
    const away = v3.length(out);
    if (away >= RADIUS || away < 1e-6) continue;
    const normal = quat.turn(solid.rot, v3.scale(out, 1 / away));
    pos = v3.along(pos, normal, RADIUS - away);
    const moving = v3.sub(velocity, solid.speed);
    const into = v3.dot(moving, normal);
    if (into < 0) {
      const isWall = normal[1] < 0.5;
      const bounce = isWall ? 0.45 : into < -4 ? 0.25 : 0;
      velocity = v3.along(velocity, normal, -into * (1 + bounce));
      if (into < -1.6) play(isWall ? 'knock' : 'bump', -into / 7);
    }
    if (normal[1] > 0.5) {
      ball.ground = solid;
      if (solid.kind !== 'rail') ball.way = solid.way;
    }
  }
  // A moving bridge carries the marble along.
  if (ball.ground?.move) pos = v3.along(pos, [ball.ground.speed[0], 0, ball.ground.speed[2]], seconds);
  if (before && !ball.ground && velocity[1] > 2) play('whoosh');

  const rolled = [velocity[0], 0, velocity[2]];
  const distance = v3.length(rolled) * seconds;
  if (distance > 1e-5) ball.turn = quat.unit(quat.mul(quat.axis([rolled[2], 0, -rolled[0]], distance / RADIUS), ball.turn));
  ball.pos = pos;
  ball.velocity = velocity;
}

function checkSpots(seconds) {
  for (const star of stars) {
    if (star.isTaken || v3.distance(star.pos, ball.pos) > 0.95) continue;
    star.isTaken = true;
    star.node.isVisible = false;
    collected += 1;
    play('coin', collected);
    world.burst({ pos: star.pos, count: 26, colors: ['#ffd23f', '#fff3b0', '#ff9d2e'], kind: 'sparkle', speed: 4, size: 0.3, gravity: 3 });
  }
  padWait -= seconds;
  for (const pad of track.pads) {
    const [dx, dz] = stepOf(pad.way);
    const [x, , z] = v3.sub(ball.pos, pad.pos);
    const isOver = Math.abs(x * dx + z * dz) < 1.2 && Math.abs(x * dz - z * dx) < 1.1 && Math.abs(ball.pos[1] - pad.pos[1]) < 1;
    if (!isOver || padWait > 0) continue;
    padWait = 0.8;
    ball.velocity = [dx * BOOST_SPEED, ball.velocity[1], dz * BOOST_SPEED];
    play('boost');
    world.burst({ pos: ball.pos, count: 24, colors: ['#ffd23f', '#ff7a1f'], direction: [-dx, 0.4, -dz], cone: 0.6, speed: 7, size: 0.26, gravity: 0 });
  }
  for (const corner of track.corners) {
    if (corner === checkpoint || corner.isReached || v3.distance(corner.pos, ball.pos) > 1.9) continue;
    corner.isReached = true;
    checkpoint = corner;
    play('snap');
    world.burst({ pos: v3.add(corner.pos, [0, 0.3, 0]), count: 18, colors: ['#8ff0c0', '#ffffff'], up: 3, speed: 2, size: 0.16 });
  }

  const floor = Math.min(ball.ground?.pos[1] ?? Infinity, checkpoint.pos[1], track.finish.pos[1]) - 7;
  if (ball.pos[1] < floor) {
    falls += 1;
    play('oops');
    game.say('Whoops! Try again');
    ball.pos = v3.add(checkpoint.pos, [0, RADIUS + 1.4, 0]);
    ball.velocity = [0, 0, 0];
    ball.way = checkpoint.way;
    world.burst({ pos: ball.pos, count: 20, colors: ['#ffffff', '#bfe6ff'], kind: 'puff', speed: 2, size: 0.4, gravity: 0 });
  }
  if (v3.distance(track.finish.pos, ball.pos) < 1.35) win();
}

function win() {
  const { par } = COURSES[game.level];
  play('win');
  for (const side of [-1.6, 0, 1.6]) {
    world.burst({ pos: v3.add(track.finish.pos, [side, 1.6, 0]), count: 60, colors: ['#ff5a5f', '#ffd23f', '#3a86ff', '#59e3a7', '#ffffff'], kind: 'confetti', speed: 5, up: 4, size: 0.09, life: 2.2, gravity: 5 });
  }
  const bonus = Math.max(0, Math.round(par - time)) * 4;
  const share = collected / stars.length;
  game.finish({
    score: 200 + collected * 50 + bonus,
    heading: 'Rolled it!',
    stars: 1 + (share >= 0.6) + (share === 1),
    lines: [`⭐ ${collected} of ${stars.length} star rings · ⏱ ${clockText(time)}${falls === 0 ? ' · no falls!' : ''}`],
    meta: { stars: collected, seconds: Math.round(time) },
  });
}

// --- Every frame ---------------------------------------------------------------------

let spare = 0;
world.run((seconds) => {
  if (game.isPlaying()) {
    time += seconds;
    spare += seconds;
    while (spare >= STEP) {
      spare -= STEP;
      moveSolids(STEP);
      rollBall(STEP);
    }
    checkSpots(seconds);
    score = collected * 50;
    game.setScore(score);
    showChips();
    const speed = Math.hypot(ball.velocity[0], ball.velocity[2]);
    rolling.set(ball.ground ? clamp(speed / 40, 0, 0.16) : 0, 0.7 + speed / 7);
    if (speed > TOP_SPEED + 1) world.sprite({ pos: ball.pos, size: 1.1, color: '#ffb040', alpha: 0.5 });
  } else moveSolids(seconds * 0.6);
  draw(seconds);
});

function draw(seconds) {
  marble.pos = ball.pos;
  marble.rot = ball.turn;
  marble.shell.pos = ball.pos;
  stars.forEach((star, i) => {
    star.node.turn(0, world.time * 1.8 + i, 0);
    star.node.pos[1] = star.pos[1] + Math.sin(world.time * 2 + i) * 0.08;
    if (!star.isTaken) world.sprite({ pos: star.node.pos, size: 0.85, color: '#ffb52e', alpha: 0.35 });
  });
  track.pads.forEach((pad) => (pad.node.material.uv[3] = -world.time * 1.4));
  balloons.forEach((node, i) => (node.pos[1] += Math.sin(world.time * 0.6 + i * 2) * 0.004));
  clouds.draw();

  // The drop shadow sits on whatever is straight below, which shows where the marble will land.
  let ground = -Infinity;
  for (const solid of solids) {
    const [x, , z] = quat.turn(solid.back, v3.sub(ball.pos, solid.pos));
    if (Math.abs(x) > solid.half[0] || Math.abs(z) > solid.half[2] || solid.kind === 'rail') continue;
    const top = v3.add(solid.pos, quat.turn(solid.rot, [x, solid.half[1], z]))[1];
    if (top < ball.pos[1] && top > ground) {
      ground = top;
      shadow.rot = solid.rot;
    }
  }
  shadow.isVisible = ground > -Infinity;
  const height = ball.pos[1] - RADIUS - ground;
  shadow.pos = [ball.pos[0], ground + 0.03, ball.pos[2]];
  shadow.scale = 1 + clamp(height, 0, 4) * 0.25;
  shadow.material.alpha = 0.55 / (1 + Math.max(0, height));

  const isResting = !game.isPlaying();
  camera.yaw = dampAngle(camera.yaw, yawOf(ball.way) + (isResting ? Math.sin(world.time * 0.25) * 0.5 : 0), 2.6, seconds);
  const back = [Math.sin(camera.yaw), 0, Math.cos(camera.yaw)];
  const wide = isResting ? 9 : 6.6;
  const wanted = v3.add(ball.pos, [back[0] * wide, isResting ? 5.4 : 4, back[2] * wide]);
  camera.pos = [damp(camera.pos[0], wanted[0], 6, seconds), damp(camera.pos[1], wanted[1], 4, seconds), damp(camera.pos[2], wanted[2], 6, seconds)];
  camera.target = v3.damp(camera.target, v3.add(ball.pos, [-back[0] * 2.4, 0.4, -back[2] * 2.4]), 9, seconds);
  world.camera.pos = camera.pos;
  world.camera.target = camera.target;
  world.shadow.center = ball.pos;
}
