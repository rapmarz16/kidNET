import {
  Lines, Mesh, Node, Points, TAU, clamp, glowTexture, card, lerp3, mix, onGlobe, path, randomFrom, ring, sphere,
} from '../shared/engine3d.js';
import { cloudTexture, earthTexture } from '../shared/earth-texture.js';
import { button, choices, el, slider, startLab } from '../shared/kidnet-lab3d.js';
import { planetTextures, ringTexture } from './planet-textures.js';
import { DAY_MS, MOON, PLANETS, SUN, angleOf, daysSince2000 } from './planets.js';

/** Days that pass in one second, for each step of the time slider. */
const SPEEDS = [[0, 'Paused'], [1, '1 day a second'], [7, '1 week a second'], [30, '1 month a second'], [120, '4 months a second'], [365, '1 year a second'], [1500, '4 years a second']];
/** The Earth's radius when every planet has its true size. */
const TRUE_EARTH = 0.17;
const LINE_UP_VIEW = { target: [2.1, 0, 0], yaw: 0, pitch: 0.1, distance: 20 };

let days = daysSince2000(Date.now());
let speed = 3;
let lineUp = 0;
let selected = null;
let isLinedUp = false;
let earthStart = days;

const lab = startLab({
  slug: 'solar-orrery-3d', wing: 'explore', title: '3D Solar System Orrery', look: 'night', mood: 'space',
  helpText: 'Drag to turn · Pinch or scroll to zoom · Tap a planet to fly there',
  stage: {
    camera: { yaw: 0.5, pitch: 0.52, distance: 27, minDistance: 0.7, maxDistance: 60, spin: 0, far: 400 },
    world: {
      sky: { top: '#050814', middle: '#0a1030', bottom: '#070a1c', glow: [0.55, 0.5, 1.1, 0.5], glowColor: '#1c1a4a' },
      light: { position: [0, 0, 0], isLamp: true, color: '#fff1d8', strength: 2.1, ambient: 0.13, sky: '#a8bcff', ground: '#5a5f90', exposure: 1.05 },
    },
  },
  missions: [
    {
      ask: 'Fly to our home planet.',
      hints: ['Look for a blue world with white clouds.', 'Its name starts with E. You can also use the planet buttons.'],
      on: { visit: (id) => id === 'earth' || `That is ${nameOf(id)}. Our home is blue, green and white.` },
      done: 'That’s the Earth! Three quarters of it is covered with water, which is why it looks so blue.',
    },
    {
      ask: 'Which planet wears the widest, brightest rings? Fly there.',
      hints: ['It is far from the Sun, past Jupiter.', 'It is a pale golden color, and its name is Saturn.'],
      on: { visit: (id) => id === 'saturn' || `${nameOf(id)} is lovely, but look for the wide golden rings.` },
      done: 'Saturn! The rings look solid, but they are billions of bits of ice, all going round together.',
    },
    {
      ask: 'Line the planets up to compare their true sizes.',
      hints: ['Look for the “View” buttons in the panel.', 'Press “True sizes”.'],
      on: { view: (view) => view === 'sizes' },
      done: 'Now the sizes are fair. Look how tiny the Earth is next to Jupiter, and how huge the Sun is behind them!',
    },
    {
      ask: 'Which planet is the biggest of all? Tap it.',
      hints: ['“True sizes” makes this easy.', 'It has stripes and a big red spot.'],
      on: { visit: (id) => id === 'jupiter' || (id === 'sun' ? 'The Sun is the biggest, but it is a star. Which planet is biggest?' : `${nameOf(id)} is smaller. Keep looking!`) },
      done: 'Jupiter! It is 11 times as wide as the Earth.',
    },
    {
      ask: 'Speed up time until the Earth has gone right round the Sun once.',
      hints: ['Press “Orbits” first, then move the time slider to the right.', 'Try “1 month a second” and watch the blue planet. One lap is one year.'],
      setUp: () => {
        earthStart = days;
      },
      on: { lap: () => true },
      done: 'One lap of the Sun is exactly what we call a year. You are as old as the number of laps you have been on!',
    },
    {
      ask: 'Watch the planets race. Who finishes a lap first?',
      choices: ['The planets close to the Sun', 'The planets far from the Sun', 'They all take the same time'],
      answer: 0,
      wrong: { 1: 'Look again: Neptune hardly moves at all.', 2: 'Look again: Mercury zooms round while Jupiter ambles.' },
      hints: ['Set time to “4 months a second” and compare Mercury with Saturn.'],
      done: 'Right! Close planets have a shorter path, and the Sun’s stronger pull makes them go faster too.',
    },
    {
      ask: 'One planet has tipped right over and rolls along on its side. Find it.',
      hints: ['It is one of the two icy blue planets far away.', 'It is the pale green-blue one: Uranus.'],
      on: { visit: (id) => id === 'uranus' || `${nameOf(id)} is more upright than the one we want. Try the far, icy ones.` },
      done: 'Uranus! Something huge may have crashed into it long ago and knocked it over.',
    },
    {
      ask: 'Which planet is the hottest?',
      choices: ['Mercury, because it is closest', 'Venus, because of its thick air', 'Mars, because it is red'],
      answer: 1,
      wrong: { 0: 'Good thinking! But Mercury has almost no air to hold the heat in.', 2: 'Mars is red from rust. It is actually freezing cold.' },
      hints: ['Visit Venus and read its card.'],
      done: 'Yes, Venus: about 465 °C, day and night. That is hot enough to melt lead.',
    },
  ],
});
const { stage, audio } = lab;
const worlds = new Map();
function nameOf(id) {
  return worlds.get(id)?.info.name ?? id;
}

// --- Stars ----------------------------------------------------------------------------

{
  const random = randomFrom(77);
  const tints = ['#ffffff', '#cfe0ff', '#ffe9c9', '#ffd3b0', '#a9c4ff'];
  const stars = [];
  for (let i = 0; i < 2600; i++) {
    // Half of them crowd into a band: our galaxy, seen from inside.
    const isBand = i % 2 === 0;
    const lat = isBand ? (random() + random() + random() - 1.5) * 26 : (Math.asin(random() * 2 - 1) * 180) / Math.PI;
    const [x, y, z] = onGlobe(random() * 360, lat, 170);
    stars.push({
      at: [x, y * 0.72 - z * 0.69, y * 0.69 + z * 0.72], color: tints[Math.floor(random() * tints.length)],
      size: isBand ? 0.7 + random() * 0.7 : 0.8 + random() ** 6 * 3.4, opacity: isBand ? 0.25 + random() * 0.35 : 0.45 + random() * 0.55,
    });
  }
  stage.add(new Points(stars, { attenuate: false, twinkle: 0.45, order: -2 }));
}

// --- The Sun and the planets ----------------------------------------------------------------

const orbits = stage.add(new Node());

const sunNode = stage.add(new Node({ name: 'sun' }));
sunNode.tap = 'sun';
sunNode.add(new Mesh(sphere(1, 180, 100), { effect: 'sun', color: '#ffb52e' }));
const glows = [[4.6, '#ff9a2e', 0.5], [2.9, '#ffd27a', 0.62]].map(([size, color, opacity]) => {
  const glow = new Mesh(card(1, 1), { map: glowTexture(color, 1.1), unlit: true, additive: true, opacity, fog: false }, { size, order: -1 });
  glow.facesCamera = true;
  glow.isPickable = false;
  sunNode.add(glow);
  return glow;
});
worlds.set('sun', { info: SUN, node: sunNode, shown: 1.55, trueSize: TRUE_EARTH * SUN.size });

const looks = {
  mercury: { rough: 0.9, bump: 0.02 },
  venus: { rough: 0.7 },
  earth: { rough: 0.5, bump: 0.006 },
  mars: { rough: 0.9, bump: 0.014 },
  jupiter: { rough: 0.75, rim: 0.2, rimColor: '#ffd9a8' },
  saturn: { rough: 0.75, rim: 0.2, rimColor: '#ffe9b8' },
  uranus: { rough: 0.45, rim: 0.4, rimColor: '#c9ffff' },
  neptune: { rough: 0.45, rim: 0.4, rimColor: '#8fb4ff' },
};
const air = { venus: ['#ffe2a0', 0.8], earth: ['#7cc0ff', 1], mars: ['#ffb58a', 0.45], uranus: ['#c4fbff', 0.6], neptune: ['#86aaff', 0.7] };

for (const info of PLANETS) {
  // The outer node goes round the Sun, the middle one leans over and the ball itself spins.
  const node = stage.add(new Node({ name: info.id }));
  node.tap = info.id;
  const lean = new Node({ rotation: [0, 0, (-info.tilt * Math.PI) / 180] });
  const ball = new Mesh(sphere(1, 48, 28), {
    map: info.id === 'earth' ? earthTexture() : planetTextures[info.id](), ...looks[info.id],
  });
  lean.add(ball);
  node.add(lean);
  if (air[info.id]) {
    const [color, opacity] = air[info.id];
    const shell = new Mesh(sphere(1.055, 40, 24), { effect: 'air', color, opacity });
    shell.isPickable = false;
    node.add(shell);
  }
  let clouds = null;
  if (info.id === 'earth') {
    clouds = new Mesh(sphere(1.018, 40, 24), { map: cloudTexture(), opacity: 0.95, rough: 0.9 });
    clouds.isPickable = false;
    lean.add(clouds);
  }
  if (info.id === 'saturn') {
    lean.add(new Mesh(ring(1.24, 2.27, 128), { map: ringTexture(), unlit: true, doubleSided: true, opacity: 0.94, color: '#fff3dc', depthWrite: true }));
  }
  if (info.id === 'uranus') {
    const thin = new Mesh(ring(1.62, 1.66, 96), { color: '#cfeef2', unlit: true, doubleSided: true, opacity: 0.35 });
    thin.isPickable = false;
    lean.add(thin);
  }
  worlds.set(info.id, { info, node, ball, clouds, shown: info.show, trueSize: TRUE_EARTH * info.size, turn: 0 });

  const circle = Array.from({ length: 160 }, (_, i) => [Math.sin((i / 160) * TAU) * info.orbit, 0, Math.cos((i / 160) * TAU) * info.orbit]);
  orbits.add(new Lines(path(circle, { color: info.color }, true), { width: 2, opacity: 0.42, order: -1 }));
}

const moonNode = stage.add(new Node({ name: 'moon' }));
moonNode.tap = 'moon';
moonNode.add(new Mesh(sphere(1, 28, 18), { map: planetTextures.moon(), rough: 0.95, bump: 0.02 }));
worlds.set('moon', { info: MOON, node: moonNode, shown: 0.125, trueSize: TRUE_EARTH * MOON.size });

/** The asteroid belt: rocks between Mars and Jupiter. */
const belt = stage.add(new Points([], { soft: 0.2, additive: false, order: -1 }));
{
  const random = randomFrom(12);
  belt.set(Array.from({ length: 1100 }, () => {
    const angle = random() * TAU;
    const r = 9.75 + (random() + random() - 1) * 0.85;
    return {
      at: [Math.sin(angle) * r, (random() - 0.5) * 0.32, Math.cos(angle) * r],
      color: ['#a99682', '#8d7c6c', '#c4b39b'][Math.floor(random() * 3)], size: 0.012 + random() ** 4 * 0.034, opacity: 0.85,
    };
  }));
}

for (const { info, node } of worlds.values()) {
  stage.addLabel(node, info.name, {
    onTap: () => visit(info.id), lift: (depth) => Math.min(stage.pixels(node.size, depth) + 16, stage.height * 0.42), priority: info.id === 'moon' ? -1 : info.size > 3 ? 1 : 0,
    isShown: () => info.id !== 'moon' || lineUp > 0.5 || selected === 'earth' || selected === 'moon',
  });
}

// --- The true-size line-up ---------------------------------------------------------------------

/** Where each world stands in the line, left to right after the edge of the Sun. */
const spots = new Map([['sun', [-6.4 - TRUE_EARTH * SUN.size, 0, 0]]]);
{
  let x = -5.9;
  for (const { id, size } of PLANETS) {
    const half = TRUE_EARTH * size * (id === 'saturn' ? 2.1 : 1);
    x += half + 0.27;
    spots.set(id, [x, 0, 0]);
    x += half + 0.16;
    if (id === 'earth') {
      spots.set('moon', [x + 0.03, 0.02, 0]);
      x += 0.12;
    }
  }
}

function setView(view) {
  isLinedUp = view === 'sizes';
  viewButtons.mark(view);
  selected = null;
  lab.hideCard();
  audio.play('whoosh');
  const from = lineUp;
  void stage.tween(1.9, (t) => {
    lineUp = mix(from, isLinedUp ? 1 : 0, t);
  });
  stage.setWorld({
    light: isLinedUp
      ? { position: [-5, 5, 10], isLamp: false, strength: 1.5, ambient: 0.3 }
      : { position: [0, 0, 0], isLamp: true, strength: 2.1, ambient: 0.13 },
  });
  const camera = isLinedUp ? LINE_UP_VIEW : { ...stage.camera.home };
  stage.camera.flyTo(camera, 1.9);
  lab.signal('view', view);
}
lab.onReset = () => {
  selected = null;
  lab.hideCard();
  if (isLinedUp) stage.camera.flyTo(LINE_UP_VIEW);
};

// --- Moving ---------------------------------------------------------------------------------------

const speedSlider = slider('Time', {
  min: 0, max: SPEEDS.length - 1, value: speed, show: (value) => SPEEDS[value][1],
  onInput: (value) => {
    speed = value;
    audio.play('tap');
  },
});
const dateText = el('output', { class: 'orrery-date' });
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function placeAll(seconds) {
  days += SPEEDS[speed][0] * seconds;
  if (Math.abs(days) > 180_000) days = daysSince2000(Date.now());
  for (const [id, world] of worlds) {
    const { info, node } = world;
    let at = [0, 0, 0];
    if (info.orbit) {
      const angle = angleOf(info, days);
      at = [Math.cos(angle) * info.orbit, 0, -Math.sin(angle) * info.orbit];
    } else if (id === 'moon') {
      const home = worlds.get('earth').node.position;
      const angle = (days / 27.32) * TAU;
      at = [home[0] + Math.cos(angle) * 0.86, home[1] + 0.06 * Math.sin(angle), home[2] - Math.sin(angle) * 0.86];
    }
    node.position = lerp3(at, spots.get(id), lineUp);
    node.size = mix(world.shown, world.trueSize, lineUp);
    if (!world.ball) continue;
    // Real spins would be a blur, so every planet turns gently, the quick ones a little faster.
    world.turn += seconds * Math.sign(info.day) * clamp((24 / Math.abs(info.day)) ** 0.35, 0.1, 1.4) * 0.22;
    world.ball.rotation[1] = world.turn;
    if (id === 'saturn') world.ball.parent.rotation[0] = 0.32 * lineUp;
    if (world.clouds) world.clouds.rotation[1] = world.turn * 1.12;
  }
  for (const glow of glows) glow.visible = lineUp < 0.6;
  orbits.visible = belt.visible = lineUp < 0.5;
  for (const line of orbits.children) line.opacity = 0.42 * (1 - lineUp * 2);
  belt.opacity = 1 - lineUp * 2;
  belt.rotation[1] = (days / 1700) * TAU;
}

let shownDate = '';
stage.onFrame((seconds) => {
  placeAll(seconds);
  const text = dateFormat.format(new Date(days * DAY_MS + Date.UTC(2000, 0, 1, 12)));
  if (text !== shownDate) dateText.textContent = shownDate = text;
  if (days - earthStart >= 365.26) {
    earthStart = days;
    lab.signal('lap');
  }
});

// --- Visiting ---------------------------------------------------------------------------------------

const planetButtons = new Map();

function visit(id) {
  const { info, node } = worlds.get(id);
  selected = id;
  for (const [key, element] of planetButtons) element.setAttribute('aria-pressed', String(key === id));
  const radius = mix(worlds.get(id).shown, worlds.get(id).trueSize, isLinedUp ? 1 : 0);
  const wide = id === 'saturn' ? 8.2 : 5.4;
  const place = node.position;
  // Arrive on the sunny side, a little to one side of it.
  const yaw = isLinedUp || id === 'sun' ? stage.camera.yaw : Math.atan2(-place[0], -place[2]) + 0.85;
  const isHuge = isLinedUp && id === 'sun';
  stage.camera.flyTo(isHuge
    ? { target: [-3, 0, 0], yaw: 0.5, pitch: 0.12, distance: 26 }
    : { follow: node, yaw: isLinedUp ? 0.15 : yaw, pitch: 0.24, distance: Math.max(0.75, radius * wide) }, 1.8);
  audio.play('select', [...worlds.keys()].indexOf(id));
  audio.play('whoosh');
  const facts = [];
  if (info.year) {
    facts.push(
      ['Width', id === 'earth' ? '12,756 km' : `${info.size < 1 ? Math.round(info.size * 100) + '% of the Earth’s' : `${info.size.toFixed(1)} Earths`}`],
      ['One lap of the Sun', info.year > 1000 ? `${Math.round(info.year / 365.26)} years` : `${Math.round(info.year)} days`],
      ['One spin', Math.abs(info.day) > 48 ? `${Math.round(Math.abs(info.day) / 24)} days` : `${Math.abs(info.day).toFixed(1)} hours`],
      ['Moons', info.moons],
      ['From the Sun', `${info.away} times as far as us`],
      ['Lean', `${Math.round(info.tilt)}°`],
    );
    if (id === 'earth') facts.splice(4, 1, ['From the Sun', '150 million km']);
  } else if (id === 'sun') facts.push(['Width', '109 Earths'], ['Surface', 'about 5,500 °C']);
  else facts.push(['Width', '27% of the Earth’s'], ['From the Earth', '384,400 km']);
  lab.showCard({ title: info.name, color: info.color, text: info.about, more: info.more, facts });
  lab.signal('visit', id);
}
lab.onCardClosed = () => {
  for (const element of planetButtons.values()) element.setAttribute('aria-pressed', 'false');
};
stage.onTap = ({ target }) => {
  if (target) visit(target);
};

// --- Panel -------------------------------------------------------------------------------------------

const viewButtons = choices('View', [['orbits', 'Orbits', '🪐'], ['sizes', 'True sizes', '📏']], 'orbits', setView, 'even');
lab.section('View', viewButtons.element);
lab.section('Time machine',
  speedSlider.element,
  el('div', { class: 'orrery-clock' }, dateText, button('Today', () => {
    days = earthStart = daysSince2000(Date.now());
    audio.play('snap');
  })));
lab.section('Fly to',
  el('div', { class: 'chips even' }, [...worlds].map(([id, { info }]) => {
    const element = button('', () => visit(id), { 'aria-pressed': 'false' });
    element.append(el('span', { class: 'chip-dot', style: `background:${info.color}` }), info.name.replace('The ', ''));
    planetButtons.set(id, element);
    return element;
  })),
  el('p', { class: 'note' }, 'In “Orbits”, planets are drawn big and close together so you can see them all. In “True sizes”, their sizes are fair. The space between them never is: it would not fit on any screen!'));

placeAll(0);
lab.begin();
