import {
  Lines, Mesh, Node, Points, clamp, computed, fbm, glowTexture, mix, normalize, randomFrom, scale, sheet, smooth, sphere,
} from '../shared/engine3d.js';
import { earthTexture } from '../shared/earth-texture.js';
import { button, choices, el, slider, startLab } from '../shared/kidnet-lab3d.js';
import { camp } from './landscape.js';
import { COLORS, CONSTELLATIONS, LONERS, bestMonth, directionOf, highest, middleOf, skyHours, skyTurn, turned } from './stars.js';

const RADIUS = 90;
const RAD = Math.PI / 180;
const EYE = [0, 1.7, 0];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SEASONS = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];
const PLACES = { north: 45, equator: 0, south: -35 };

let month = 1;
let latitude = 45;
let clock = 21;
/** `camp`, `outside` or `depth`. */
let view = 'camp';
let chosen = null;
let showsLines = true;
let showsNames = true;
let isPlaying = false;
let quiz = null;

const lab = startLab({
  slug: 'constellation-dome-3d', wing: 'explore', title: '3D Night Sky Planetarium', look: 'night', mood: 'space',
  helpText: 'Drag to look around · Pinch or scroll to zoom · Tap a constellation',
  stage: {
    camera: { mode: 'look', target: EYE, yaw: Math.PI - 0.28, pitch: 0.52, fieldOfView: 1.12, minView: 0.3, maxView: 1.5, minPitch: -0.2, maxPitch: 1.54, near: 0.1, far: 420 },
    world: {
      sky: { top: '#04071a', middle: '#0c1a3c', bottom: '#22365f' },
      light: { position: [8, 14, -4], color: '#9fb8ff', strength: 0.55, ambient: 0.55, sky: '#6f8bd6', ground: '#1d2740' },
      shadow: null, fog: { color: '#0d1830', density: 0.006 },
    },
  },
  missions: [
    { ask: 'Find Orion and tap it.', hints: ['Look for three stars in a short, straight row. That is the belt.', 'It is January, so look south, about halfway up the sky.'], on: { found: (id) => id === 'orion' || 'Lovely! Now look for the hunter with a belt of three stars.' }, done: 'You found the hunter! His shoulder is red and his foot is blue, because blue stars are hotter.' },
    { ask: 'Find the North Star, Polaris.', hints: ['Drag until you see the N on the horizon.', 'Tap the Little Bear. Polaris is the end of its tail.'], on: { found: (id) => id === 'ursa-minor' || 'Not that one. Look north for the Little Bear.' }, done: 'Polaris stays in one place all night. Find it, and you know which way is north.' },
    { ask: 'Play the night. What does the whole sky turn around?', choices: ['The Moon', 'The North Star', 'The campfire'], answer: 1, wrong: { 0: 'The Moon moves across the sky too. Watch the stars in the north.', 2: 'It feels like that! But look north and find the star that stays still.' }, hints: ['Look north and press “Play the night”.'], done: 'Yes! But it is really Earth that turns, once every day.' },
    { ask: 'Travel to summer and find the Scorpion.', hints: ['Move the month to July.', 'Look low in the south for a red star with a curved tail.'], on: { found: (id) => id === 'scorpius' || 'Good spotting! Keep looking, low in the south, for a curved tail.' }, done: 'Orion and the Scorpion are never up at the same time. In stories, he is hiding from it.' },
    { ask: 'Why do we see other constellations in summer than in winter?', choices: ['Stars switch on and off', 'Earth goes round the Sun, so our nights look another way', 'Clouds cover them'], answer: 1, wrong: { 0: 'Stars shine all the time, even by day.', 2: 'Clouds come and go in one night. This takes months.' }, hints: ['At night we look away from the Sun. Where is that after half a year?'], done: 'Right. In half a year we are on the other side of the Sun, and our nights face the other half of the sky.' },
    { ask: 'Fly south and find the Southern Cross.', hints: ['Press “South”, then choose May.', 'Look south. It is small, but its four stars are bright.'], on: { found: (id) => id === 'crux' || 'That is a different one. Look for a small cross.' }, done: 'From Europe or the United States you can hardly ever see it. Earth itself is in the way!' },
    { ask: 'See a constellation from the side.', hints: ['Tap Orion, the Great Bear, Cassiopeia or the Southern Cross.', 'Press “Fly around it” on the card.'], on: { depth: () => true }, done: 'Surprise! The stars of a constellation are not neighbors at all. They only line up when you look from Earth.' },
    { ask: 'Win 3 rounds of “Spot the constellation”.', hints: ['Press “Start” under “Spot the constellation”.', 'Use the clue, and look for the shape. The lines are hidden!'], on: { spotted: (count) => count >= 3 }, done: 'You know your way around the night sky. Try it outside on the next clear night!' },
  ],
});
const { stage, audio } = lab;

// --- The sky -----------------------------------------------------------------------------------

/** Everything in here is fixed to the stars, and turns as a whole. */
const sky = stage.add(new Node({ position: EYE }));
const POLE = directionOf(192.86 / 15, 27.13);
const CENTER = directionOf(266.4 / 15, -28.94);
const along = (at, to) => at[0] * to[0] + at[1] * to[1] + at[2] * to[2];

const milkyMap = computed(1024, 512, (x, y, z) => {
  const b = Math.asin(clamp(along([x, y, z], POLE), -1, 1)) / RAD;
  const near = (along([x, y, z], CENTER) + 1) / 2;
  const cloud = fbm(x * 5, y * 5, z * 5, 5);
  const band = Math.exp(-((b / mix(8, 15, near)) ** 2)) * (0.35 + near * 0.95) * (0.42 + cloud * 1.05);
  // Dark lanes of dust run along the middle.
  const dust = Math.exp(-(((b + (cloud - 0.5) * 15) / 3.4) ** 2)) * smooth(0.42, 0.66, fbm(x * 9 + 4, y * 9, z * 9, 4)) * 0.85;
  const light = Math.max(0, band * (1 - dust));
  return [light * mix(0.42, 0.6, near), light * mix(0.46, 0.5, near), light * mix(0.68, 0.52, near)];
}, { globe: true, softWidth: 64 });
const milkyWay = new Mesh(sphere(RADIUS * 1.06, 48, 30), { map: milkyMap, unlit: true, additive: true, doubleSided: true, casts: false, fog: false, opacity: 0.95 }, { order: -9 });
milkyWay.isPickable = false;
if (stage.isSoft) {
  // The simple renderer gives every triangle one color, so it needs small ones.
  milkyWay.geometry.simpler = null;
  milkyWay.material.opacity = 0.6;
}

const random = randomFrom(4242);
const dust = [];
while (dust.length < 2600) {
  const at = normalize([random() - 0.5, random() - 0.5, random() - 0.5].map((part) => part * 2));
  const b = Math.asin(along(at, POLE)) / RAD;
  if (random() > 0.3 + Math.exp(-((b / 14) ** 2)) * 0.7) continue;
  dust.push({ at: scale(at, RADIUS), size: 0.9 + random() ** 4 * 1.7, color: ['#cfdcff', '#ffffff', '#ffe9cf'][Math.floor(random() * 3)], opacity: 0.28 + random() * 0.5 });
}
const faint = new Points(dust, { attenuate: false, twinkle: 0.35, soft: 0.3, order: -8 });

const sizeOf = (brightness) => clamp(10.5 - brightness * 2.05, 2.4, 13);
const asPoint = ([, hours, degrees, brightness, color]) => ({ at: directionOf(hours, degrees, RADIUS), size: sizeOf(brightness), color: COLORS[color], opacity: clamp(1.15 - brightness * 0.12) });
const bright = new Points([...CONSTELLATIONS.flatMap(({ stars }) => stars), ...LONERS].map(asPoint), { attenuate: false, twinkle: 0.4, soft: 0.75, order: -6 });
/** Little round cores keep the brightest stars crisp inside their glow. */
const cores = new Points([...CONSTELLATIONS.flatMap(({ stars }) => stars), ...LONERS].filter(([, , , brightness]) => brightness < 2.6)
  .map(([, hours, degrees, brightness]) => ({ at: directionOf(hours, degrees, RADIUS), size: sizeOf(brightness) * 0.36, color: '#ffffff' })), { attenuate: false, twinkle: 0.15, soft: 0.2, order: -5 });

for (const one of CONSTELLATIONS) {
  Object.assign(one, middleOf(one));
  one.reach = Math.max(...one.stars.map(([, hours, degrees]) => Math.sqrt(1 - Math.min(1, along(directionOf(hours, degrees), one.direction)) ** 2)));
  const join = ([a, b]) => {
    const [from, to] = [one.stars[a], one.stars[b]].map(([, hours, degrees]) => directionOf(hours, degrees));
    // Leaves a gap next to each star, so the stars themselves stay clear.
    const gap = Math.min(0.012, Math.hypot(...from.map((part, i) => part - to[i])) * 0.18);
    const way = normalize(to.map((part, i) => part - from[i]));
    return { from: from.map((part, i) => (part + way[i] * gap) * RADIUS), to: to.map((part, i) => (part - way[i] * gap) * RADIUS), color: '#8fc1ff' };
  };
  one.figure = new Lines(one.lines.map(join), { width: 2, additive: true, opacity: 0.4, order: -7 });
  one.amount = 0.4;
  sky.add(one.figure);
}
sky.add(milkyWay, faint, bright, cores);
const halo = new Mesh(sheet(1, 1).turn('x', Math.PI / 2), { map: glowTexture('#6fa8ff', 1), unlit: true, additive: true, opacity: 0, casts: false, fog: false }, { order: -8 });
halo.facesCamera = true;
halo.isPickable = false;
sky.add(halo);

// --- The camp, and Earth seen from outside ------------------------------------------------------------

const land = camp();
stage.add(land.root);
const earth = stage.add(new Mesh(sphere(7, 48, 32), { map: earthTexture(), rough: 0.7, rim: 0.7, rimColor: '#7fbaff', fog: false }, { visible: false }));
const equator = new Lines(Array.from({ length: 96 }, (_, i) => ({ from: directionOf(i / 4, 0, RADIUS), to: directionOf((i + 0.6) / 4, 0, RADIUS), color: '#ffcf7a' })), { width: 1.5, opacity: 0.55, order: -6 });
equator.visible = false;
sky.add(equator);
const meteor = stage.add(new Lines([], { width: 3, additive: true, order: -4 }));
let nextMeteor = 9;
let meteorAge = 9;
let meteorPath = null;

// --- One constellation in depth ---------------------------------------------------------------------------

const depth = stage.add(new Node({ visible: false }));
const NEAR = 9;
const SPREAD = 26;

function buildDepth(one) {
  depth.clear();
  const list = one.far.map((_, i) => one.stars[i]);
  const [low, high] = [Math.min(...one.far), Math.max(...one.far)];
  // Looks from Earth along −z, with north up.
  const m = one.direction;
  const right = normalize([m[2], 0, -m[0]]);
  const up = [m[1] * right[2] - m[2] * right[1], m[2] * right[0] - m[0] * right[2], m[0] * right[1] - m[1] * right[0]];
  const spots = list.map(([, hours, degrees], i) => {
    const at = directionOf(hours, degrees);
    const t = Math.log(one.far[i] / low) / Math.log(high / low || 2);
    const away = NEAR + t * SPREAD;
    return scale([-along(at, right), along(at, up), -along(at, m)], away);
  });
  const lines = one.lines.filter(([a, b]) => a < list.length && b < list.length);
  depth.add(
    new Lines(spots.map((to) => ({ from: [0, 0, 0], to, color: '#6d86c4' })), { width: 1.2, opacity: 0.45, order: 1 }),
    new Lines(lines.map(([a, b]) => ({ from: spots[a], to: spots[b], color: '#9fd0ff' })), { width: 3, opacity: 0.85, order: 2 }),
    new Points(spots.map((at, i) => ({ at, size: 2.1 + (3 - list[i][3]) * 0.35, color: COLORS[list[i][4]] })), { soft: 0.8, twinkle: 0.15, order: 3 }),
    new Points(spots.map((at) => ({ at, size: 0.55, color: '#ffffff' })), { soft: 0.2, order: 4 }),
  );
  const home = new Mesh(sphere(0.62, 28, 18), { map: earthTexture(), rough: 0.7, rim: 0.7, fog: false });
  depth.add(home);
  depthLabels.forEach((label) => label.remove());
  depthLabels = [
    stage.addLabel(home, 'You are here', { lift: 26, priority: 2, isShown: () => view === 'depth' }),
    ...spots.map((at, i) => stage.addLabel(() => at, `${list[i][0] || 'Star'} · ${one.far[i].toLocaleString('en')} light-years`, { lift: 22, isShown: () => view === 'depth' })),
  ];
}
let depthLabels = [];

// --- Choosing a view ------------------------------------------------------------------------------------------

let campView = null;
function setView(next) {
  if (next === view) return;
  const { camera } = stage;
  if (view === 'camp') campView = { yaw: camera.yaw, pitch: camera.pitch };
  view = next;
  const isCamp = next === 'camp';
  land.root.visible = isCamp;
  sky.visible = next !== 'depth';
  earth.visible = equator.visible = next === 'outside';
  depth.visible = next === 'depth';
  sky.position = isCamp ? EYE : [0, 0, 0];
  camera.flight = null;
  camera.follow = null;
  Object.assign(camera, isCamp
    ? { mode: 'look', minPitch: -0.2, maxPitch: 1.54, spin: 0 }
    : { mode: 'orbit', minPitch: -1.4, maxPitch: 1.4, minDistance: next === 'depth' ? 6 : 110, maxDistance: next === 'depth' ? 90 : 330, spin: next === 'outside' ? 0.05 : 0 });
  const start = isCamp ? { target: [...EYE], ...(campView ?? { yaw: Math.PI, pitch: 0.5 }), fieldOfView: 1.12, distance: 10 }
    : next === 'outside' ? { target: [0, 0, 0], yaw: 0.4, pitch: 0.3, distance: 240, fieldOfView: 0.8 }
      : { target: [0, 0, -NEAR - SPREAD * 0.4], yaw: 0, pitch: 0.02, distance: NEAR + SPREAD * 0.4 + 4, fieldOfView: 0.8 };
  Object.assign(camera, structuredClone(start));
  camera.goal = structuredClone(start);
  camera.home = structuredClone(isCamp ? { ...start, yaw: Math.PI, pitch: 0.5 } : start);
  viewButtons.mark(next);
  // From Earth the shape looks right. Then the view swings round and shows how far apart the stars are.
  if (next === 'depth') camera.flyTo({ ...start, yaw: 1.15, pitch: 0.28, distance: 46 }, 5);
  backButton.hidden = isCamp;
  help();
}
function help() {
  viewText.textContent = {
    camp: 'You are lying next to the tent, far from city lights.',
    outside: 'The sky looks like a big ball around Earth. The dashed line is above our equator.',
    depth: 'Here are the same stars at their real order of distance. Go back to Earth’s place, and they line up again.',
  }[view];
}

function flyAround(one) {
  if (quiz) stopQuiz();
  buildDepth(one);
  view = view === 'depth' ? 'camp' : view;
  setView('depth');
  audio.play('whoosh');
  lab.showCard({
    title: `${one.name} from the side`, badge: one.mark,
    text: 'From Earth these stars look like neighbors. In truth, some are many times farther away than others.',
    facts: [['Nearest', `${Math.min(...one.far)} light-years`], ['Farthest', `${Math.max(...one.far).toLocaleString('en')} light-years`]],
    more: 'A light-year is how far light travels in one year. Far stars are pulled closer together here, so that they all fit.',
    actions: [button('Look from Earth', () => stage.camera.flyTo({ target: [0, 0, -NEAR - SPREAD * 0.4], yaw: 0, pitch: 0.02, distance: NEAR + SPREAD * 0.4 + 0.6 }, 2.5)), button('From the side', () => stage.camera.flyTo({ yaw: 1.25, pitch: 0.28, distance: 46 }, 2.5))],
  });
  lab.signal('depth', one.id);
}

// --- Where things are now ----------------------------------------------------------------------------------------

let turn = skyTurn(latitude, skyHours(month, clock));
function turnSky() {
  turn = view === 'camp' ? skyTurn(latitude, skyHours(month, clock)) : [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const [a, b, c] = turn;
  sky.matrix = new Float32Array([...a, 0, ...b, 0, ...c, 0, ...sky.position, 1]);
}
const nowAt = (direction) => turned(turn, direction);
const heightNow = (direction) => Math.asin(clamp(nowAt(direction)[1], -1, 1)) / RAD;
const sceneAt = (direction) => nowAt(direction).map((part, i) => part * RADIUS + sky.position[i]);

const compass = ([x, , z]) => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round((((Math.atan2(x, -z) / RAD) + 360) % 360) / 45) % 8];
const heightWord = (degrees) => (degrees > 65 ? 'nearly overhead' : degrees > 35 ? 'halfway up the sky' : 'low above the horizon');

/** Moves the month and, only if it must, the place, until a constellation is well up. */
function travelTo(one) {
  setMonth(bestMonth(one.hours));
  setClock(21);
  if (highest(latitude, one.degrees) < 24) setLatitude(one.degrees < 0 ? PLACES.south : PLACES.north);
  turnSky();
}
function lookAtNow(one, seconds = 1.6) {
  const [x, y, z] = nowAt(one.direction);
  stage.camera.flyTo({ yaw: Math.atan2(x, -z), pitch: clamp(Math.asin(y) + 0.02, -0.1, 1.5), fieldOfView: 0.85 }, seconds);
}

function choose(one, { looks = true } = {}) {
  chosen = one;
  const isUp = view !== 'camp' || heightNow(one.direction) > 4;
  if (view === 'camp' && looks && isUp) lookAtNow(one);
  audio.play('select');
  const brightest = one.stars.filter(([name]) => name).sort((a, b) => a[3] - b[3])[0];
  lab.showCard({
    title: one.name, badge: one.mark, text: one.myth, more: one.science,
    facts: [['Means', one.means], ['Brightest star', brightest[0]], ['Best month', MONTHS[bestMonth(one.hours) - 1]], ['Right now', isUp && view === 'camp' ? `In the ${compass(nowAt(one.direction))}, ${heightWord(heightNow(one.direction))}` : view === 'camp' ? 'Below the horizon' : 'All around Earth']],
    actions: [
      !isUp && button('Take me there', () => {
        travelTo(one);
        choose(one);
      }, { class: 'chip primary' }),
      one.far && button('Fly around it', () => flyAround(one), { icon: 'spin', class: 'chip primary' }),
    ].filter(Boolean),
  });
  if (isUp) lab.signal('found', one.id);
}

/** The constellation under a finger: the nearest star or line wins. */
function constellationAt({ x, y }) {
  let best = null;
  for (const one of CONSTELLATIONS) {
    if (view === 'camp' && heightNow(one.direction) < -12) continue;
    const spots = one.stars.map(([, hours, degrees]) => {
      const direction = directionOf(hours, degrees);
      return view === 'camp' && nowAt(direction)[1] < 0.02 ? null : stage.project(sceneAt(direction));
    });
    const test = (away) => {
      if (away < 46 && (!best || away < best.away)) best = { one, away };
    };
    for (const spot of spots) if (spot) test(Math.hypot(spot.x - x, spot.y - y));
    for (const [a, b] of one.lines) {
      const [p, q] = [spots[a], spots[b]];
      if (!p || !q) continue;
      const [dx, dy] = [q.x - p.x, q.y - p.y];
      const t = clamp(((x - p.x) * dx + (y - p.y) * dy) / (dx * dx + dy * dy || 1));
      test(Math.hypot(p.x + dx * t - x, p.y + dy * t - y) + 4);
    }
  }
  return best?.one ?? null;
}
stage.onTap = (point) => {
  if (view === 'depth') return;
  const one = constellationAt(point);
  if (quiz) return guess(one);
  if (one) return choose(one, { looks: false });
  chosen = null;
  lab.hideCard();
  return undefined;
};
lab.onCardClosed = () => {
  if (view !== 'depth') chosen = null;
};

// --- Spot the constellation -----------------------------------------------------------------------------------------

const quizText = el('p', { role: 'status' });
const quizClue = el('p', { class: 'note' });
const quizStart = button('Start', () => (quiz ? stopQuiz() : startQuiz()), { class: 'chip primary' });
const quizHint = button('Show me where', () => {
  quiz.isHelped = true;
  lookAtNow(quiz.one);
  quizClue.textContent = `Look in the ${compass(nowAt(quiz.one.direction))}, ${heightWord(heightNow(quiz.one.direction))}.`;
  audio.play('hint');
}, { icon: 'hint', hidden: true });

function startQuiz() {
  setView('camp');
  setPlaying(false);
  lab.hideCard();
  quiz = { won: 0, asked: [], one: null, reveal: 0, isHelped: false };
  quizStart.querySelector('span').textContent = 'Stop';
  quizStart.classList.remove('primary');
  quizHint.hidden = false;
  stage.camera.flyTo({ fieldOfView: 1.15, pitch: 0.55 }, 1);
  ask();
}
function ask() {
  const isUp = (one) => heightNow(one.direction) > 14;
  if (CONSTELLATIONS.filter((one) => isUp(one) && !quiz.asked.includes(one.id)).length === 0) {
    // This sky is used up, so travel a few months.
    quiz.asked = [];
    setMonth(((month + 3) % 12) + 1);
    turnSky();
  }
  const open = CONSTELLATIONS.filter((one) => isUp(one) && !quiz.asked.includes(one.id));
  quiz.one = open[Math.floor(Math.random() * open.length)];
  quiz.asked.push(quiz.one.id);
  quiz.reveal = 0;
  quizText.textContent = `Round ${quiz.won + 1}: find ${quiz.one.name}, ${quiz.one.means}!`;
  quizClue.textContent = quiz.one.clue;
}
function guess(one) {
  if (quiz.reveal > 0) return;
  if (!one) {
    lab.toast('Only small stars there. Tap one of the brighter ones.');
    return;
  }
  if (one !== quiz.one) {
    audio.play('tryAgain');
    lab.toast(`That is ${one.name}, ${one.means}. Keep looking!`);
    one.flash = 1;
    return;
  }
  quiz.won++;
  quiz.reveal = 3.2;
  audio.play('success');
  lab.celebrate();
  quizText.textContent = `Yes, that is ${one.name}! You found ${quiz.won}.`;
  quizClue.textContent = one.science;
  lab.signal('spotted', quiz.won);
}
function stopQuiz() {
  quizText.textContent = quiz.won ? `Well done, you found ${quiz.won}. Play again?` : 'The lines and names disappear. Can you still find the shapes?';
  quizClue.textContent = '';
  quizHint.hidden = true;
  quizStart.querySelector('span').textContent = 'Start';
  quizStart.classList.add('primary');
  quiz = null;
}

// --- Labels -------------------------------------------------------------------------------------------------------------

for (const [text, x, z] of [['N', 0, -1], ['NE', 0.707, -0.707], ['E', 1, 0], ['SE', 0.707, 0.707], ['S', 0, 1], ['SW', -0.707, 0.707], ['W', -1, 0], ['NW', -0.707, -0.707]]) {
  stage.addLabel(() => [x * 40, 0.9, z * 40], text, { className: `compass ${text.length === 1 ? 'is-main' : ''}`, isShown: () => view === 'camp', priority: 3 });
}
for (const one of CONSTELLATIONS) {
  stage.addLabel(() => sceneAt(one.direction), one.name, {
    className: 'sky-name', onTap: () => choose(one), priority: 1,
    // Just under the figure, clear of its stars.
    lift: (depth) => -stage.pixels(RADIUS * one.reach, depth) * 0.8 - 14,
    isShown: () => view !== 'depth' && showsNames && !quiz && (view === 'outside' || heightNow(one.direction) > 3),
  });
  for (const [name, hours, degrees, brightness] of one.stars) {
    if (!name || brightness > 2.2) continue;
    const direction = directionOf(hours, degrees);
    stage.addLabel(() => sceneAt(direction), name, { className: 'star-name', lift: 17, isShown: () => view === 'camp' && chosen === one && !quiz && nowAt(direction)[1] > 0.02 });
  }
}

// --- Panel ----------------------------------------------------------------------------------------------------------------

const seasonOf = () => SEASONS[(month - 1 + (latitude < 0 ? 6 : 0)) % 12];
const monthText = (value) => (Math.abs(latitude) < 12 ? MONTHS[value - 1] : `${MONTHS[value - 1]}, ${SEASONS[(value - 1 + (latitude < 0 ? 6 : 0)) % 12]}`);
const placeText = (value) => (value === 0 ? 'On the equator' : `${Math.abs(value)}° ${value > 0 ? 'north' : 'south'}`);
const clockText = (value) => {
  const hours = Math.floor(value) % 24;
  const minutes = Math.round((value % 1) * 60);
  return `${((hours + 11) % 12) + 1}:${String(minutes).padStart(2, '0')} ${hours < 12 ? 'am' : 'pm'}`;
};
const monthSlider = slider('Month', { min: 1, max: 12, value: month, show: monthText, onInput: (value) => {
  month = value;
  moved();
} });
const placeSlider = slider('Place on Earth', { min: -60, max: 70, step: 5, value: latitude, show: placeText, onInput: (value) => {
  latitude = value;
  monthSlider.set(month);
  placeButtons.mark(Object.keys(PLACES).find((key) => PLACES[key] === value));
  moved();
} });
const clockSlider = slider('Time', { min: 18, max: 30, step: 0.25, value: clock, show: clockText, onInput: (value) => {
  clock = value;
  setPlaying(false);
  moved();
} });
const placeButtons = choices('Hemisphere', [['north', 'North', '🌲'], ['equator', 'Equator', '🌴'], ['south', 'South', '🐨']], 'north', (key) => {
  setLatitude(PLACES[key]);
  audio.play('whoosh');
  moved();
}, 'even stacked');
const playButton = button('Play the night', () => setPlaying(!isPlaying), { icon: 'play', 'aria-pressed': 'false' });

function setMonth(value) {
  month = value;
  monthSlider.set(value);
}
function setLatitude(value) {
  latitude = value;
  placeSlider.set(value);
  monthSlider.set(month);
  placeButtons.mark(Object.keys(PLACES).find((key) => PLACES[key] === value));
}
function setClock(value) {
  clock = value;
  clockSlider.set(value);
}
function setPlaying(value) {
  isPlaying = value;
  playButton.setAttribute('aria-pressed', String(value));
  playButton.querySelector('span').textContent = value ? 'Stop the night' : 'Play the night';
}
function moved() {
  if (view !== 'camp') setView('camp');
  lab.signal('moved', { month, latitude, season: seasonOf() });
}

const viewText = el('p', { class: 'note' });
const viewButtons = choices('View', [['camp', 'From the camp', '⛺'], ['outside', 'From outside', '🌐']], 'camp', (next) => {
  if (quiz && next !== 'camp') stopQuiz();
  lab.hideCard();
  audio.play('whoosh');
  setView(next);
}, 'even stacked');
const backButton = button('Back to the camp', () => {
  lab.hideCard();
  setView('camp');
  audio.play('whoosh');
}, { icon: 'back', class: 'chip primary', hidden: true });
const toggle = (name, get, set) => {
  const one = button(name, () => {
    set(!get());
    one.setAttribute('aria-pressed', String(get()));
    audio.play('tap');
  }, { 'aria-pressed': 'true' });
  return one;
};

quizText.textContent = 'The lines and names disappear. Can you still find the shapes?';
lab.section('When and where', monthSlider.element, placeButtons.element, placeSlider.element, clockSlider.element, playButton);
lab.section('Spot the constellation', quizText, quizClue, el('div', { class: 'chips' }, quizStart, quizHint));
lab.section('View', viewButtons.element, viewText,
  el('div', { class: 'chips' }, toggle('Lines', () => showsLines, (value) => (showsLines = value)), toggle('Names', () => showsNames, (value) => (showsNames = value))));
lab.section('All constellations', el('div', { class: 'sky-list' }, CONSTELLATIONS.map((one) => button(one.name, () => {
  if (quiz) stopQuiz();
  if (view === 'depth') setView('camp');
  if (view === 'camp' && heightNow(one.direction) < 12) {
    travelTo(one);
    lab.toast(`Off to ${MONTHS[month - 1]}, ${placeText(latitude)}.`);
  }
  choose(one);
}))), el('p', { class: 'note' }, 'The stars that make the shapes are in their real places. The faint dust of stars between them is painted in.'));
lab.view.append(el('div', { class: 'lab-dock' }, backButton));

// --- Every moment ------------------------------------------------------------------------------------------------------------

stage.onFrame((seconds, time) => {
  if (isPlaying && view === 'camp') setClock(clock + seconds * 0.55 > 30 ? 18 : clock + seconds * 0.55);
  turnSky();
  if (view === 'camp') land.move(time);
  if (view === 'outside') earth.rotation[1] = time * 0.12;
  if (quiz?.reveal > 0 && (quiz.reveal -= seconds) <= 0) ask();
  for (const one of CONSTELLATIONS) {
    one.flash = Math.max(0, (one.flash ?? 0) - seconds * 0.7);
    const isShown = quiz ? quiz.reveal > 0 && quiz.one === one : chosen === one;
    const wanted = isShown ? 1 : quiz ? one.flash : showsLines ? 0.42 : 0;
    one.amount += (wanted - one.amount) * Math.min(1, seconds * 6);
    one.figure.visible = one.amount > 0.02;
    one.figure.opacity = one.amount;
    one.figure.width = 1.8 + one.amount * 1.9;
  }
  const lit = quiz ? (quiz.reveal > 0 ? quiz.one : null) : chosen;
  halo.material.opacity += ((lit ? 0.2 : 0) - halo.material.opacity) * Math.min(1, seconds * 5);
  halo.visible = halo.material.opacity > 0.01;
  if (lit) {
    halo.position = scale(lit.direction, RADIUS * 0.99);
    halo.size = RADIUS * 0.62;
  }
  shootingStar(seconds);
});

function shootingStar(seconds) {
  meteorAge += seconds;
  if ((nextMeteor -= seconds) < 0 && view === 'camp') {
    nextMeteor = 8 + Math.random() * 14;
    meteorAge = 0;
    const yaw = stage.camera.yaw + (Math.random() - 0.5) * 1.4;
    const from = [Math.sin(yaw) * 60, 38 + Math.random() * 22, -Math.cos(yaw) * 60];
    const side = Math.random() < 0.5 ? 1 : -1;
    meteorPath = { from, by: [Math.cos(yaw) * 30 * side, -15, Math.sin(yaw) * 30 * side] };
  }
  const t = meteorAge / 0.75;
  meteor.visible = Boolean(meteorPath) && t < 1.3 && view === 'camp';
  if (!meteor.visible) return;
  const { from, by } = meteorPath;
  const at = (part) => from.map((value, i) => value + by[i] * clamp(part));
  meteor.set(Array.from({ length: 6 }, (_, i) => ({ from: at(t - 0.36 + i * 0.06), to: at(t - 0.3 + i * 0.06), color: '#dcecff', opacity: ((i + 1) / 6) * clamp(1.3 - t) })));
}

help();
turnSky();
lab.begin();
