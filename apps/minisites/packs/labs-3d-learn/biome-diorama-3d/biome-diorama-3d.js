import { Lines, Mesh, Node, Points, box, clamp, cylinder, glowTexture, lerp3, merge, mix, noise, randomFrom, rgb, sheet, smooth, sphere, woodTexture } from '../shared/engine3d.js';
import { choices, el, slider, startLab } from '../shared/kidnet-lab3d.js';
import { WORLDS } from './worlds.js';

const WEATHER = [['sun', 0, '☀️'], ['rain', 50, '🌧️'], ['night', 100, '🌙']];

let world = null;
let built = null;
let weather = 0; // 0 is sunny, 1 is rainy and 2 is night, with everything in between.
let wanted = 0;
let near = null;
const found = new Set();

const lab = startLab({
  slug: 'biome-diorama-3d', wing: 'explore', title: '3D Living Biome Terrarium', look: 'day', mood: 'nature', bigTargets: true,
  helpText: 'Drag to spin · Pinch to zoom · Tap an animal',
  stage: {
    camera: { yaw: 0.62, pitch: 0.46, distance: 8.3, minDistance: 2, maxDistance: 13, minPitch: 0.03, maxPitch: 1.35, target: [0, 0.45, 0], spin: 0.07 },
    world: { shadow: { center: [0, 0.4, 0], radius: 3.7, detail: 2048 }, fog: { color: '#d8ece8', density: 0.012 } },
  },
  missions: [
    { ask: 'Find the tree frog!', hints: ['Look in the rainforest, near the water.', 'It sits on a big leaf. Tap the 🐸 button.'], on: { found: (id) => id === 'frog' || 'Nice find! Now look for something small and green.' }, done: 'You found it! Its sticky toes hold on to wet leaves.' },
    { ask: 'Make it rain!', hints: ['Look for the weather slider.', 'Tap the little rain cloud 🌧️.'], on: { weather: (name) => name === 'rain' }, done: 'Drip, drop! It rains almost every day in a rainforest. That is how it got its name.' },
    { ask: 'Who comes out at night? Find the jaguar.', hints: ['Go to the rainforest and tap the moon 🌙.', 'Tap the 🐆 button.'], on: { found: (id) => id === 'jaguar' }, done: 'Shhh! Many animals sleep by day and wake up at night. They are called nocturnal.' },
    { ask: 'Dive into the coral reef. Whose house can sting?', hints: ['Tap “Coral reef”.', 'Look for the orange fish with white stripes.'], on: { found: (id) => id === 'clownfish' || 'Good looking! But this one lives in something with soft pink arms.' }, done: 'The clownfish lives in an anemone. The stings keep big fish away.' },
    { ask: 'Find the sea animal with a very long tooth.', hints: ['It lives where it is icy cold.', 'Go to the Arctic and look in the water for the narwhal 🐋.'], on: { found: (id) => id === 'narwhal' || 'Wow, but its teeth are not that long! Try somewhere cold.' }, done: 'The narwhal! Its long, twisted tusk is really a tooth.' },
    { ask: 'Which animal does NOT live in the Arctic?', choices: ['Polar bear', 'Penguin', 'Snowy owl'], answer: 1, wrong: { 0: 'Polar bears do live there. Look in the snow!', 2: 'The snowy owl lives there. Can you see it on its rock?' }, hints: ['Go to the Arctic. Who can you find there, and who is missing?'], done: 'Penguins live in the south, on the other side of the world. They never meet a polar bear!' },
    { ask: 'Make the desert bloom!', hints: ['Go to the desert. What do seeds need to wake up?', 'Tap the rain cloud 🌧️ and wait a moment. Then tap the 🌸.'], on: { found: (id) => id === 'flowers' && world.id === 'desert' }, done: 'The seeds were waiting in the sand all along. A little rain woke them up.' },
    { ask: 'What does a camel keep in its hump?', choices: ['Water', 'Sand', 'Fat'], answer: 2, wrong: { 0: 'Lots of people think so! Find the camel and read its card.', 1: 'That would be heavy! Find the camel and read its card.' }, hints: ['Go to the desert and tap the camel 🐪.'], done: 'Yes, fat! It is like a packed lunch for long walks.' },
  ],
});
const { stage, audio } = lab;

// --- The table and the sky ----------------------------------------------------------------

const table = stage.add(new Mesh(cylinder(1, 1, 1, 48).stretch(9, 0.3, 9), { map: woodTexture('#d9b181', '#b98552'), color: '#efe0cc', rough: 0.7, fog: true }, { position: [0, -1.62, 0], order: -3 }));
table.isPickable = false;
{
  // The top of the table gets even planks instead of a stretched ring.
  const { positions: p, uvs } = table.geometry;
  for (let i = 0; i < p.length / 3; i++) [uvs[i * 2], uvs[i * 2 + 1]] = [p[i * 3] * 0.14, p[i * 3 + 2] * 0.14];
  table.geometry.touch();
}
const tray = stage.add(new Mesh(merge(
  box(4.5, 0.34, 4.5, 0.09).move(0, -1.24, 0).paint('#8a5a33'), box(4.24, 0.12, 4.24, 0.05).move(0, -1.05, 0).paint('#a87443'),
  [[2, 2], [-2, 2], [2, -2], [-2, -2]].map(([x, z]) => cylinder(0.13, 0.1, 0.12, 14).move(x, -1.42, z).paint('#5d3a20')),
), { rough: 0.42, rim: 0.1 }, { order: -2 }));
tray.isPickable = false;

const sun = stage.add(new Node());
const sunBall = new Mesh(sphere(0.3, 24, 16), { effect: 'sun', casts: false, receives: false, fog: false });
const sunGlow = new Mesh(sheet(2.3, 2.3).turn('x', Math.PI / 2), { map: glowTexture('#ffd873', 1.1), unlit: true, additive: true, casts: false, fog: false }, { order: 7 });
sunGlow.facesCamera = true;
sun.add(sunBall, sunGlow);
const moon = stage.add(new Node());
const moonBall = new Mesh(sphere(0.29, 24, 16).paint(([x, y, z]) => (noise(x * 9, y * 9, z * 9) > 0.62 ? '#c4c9d6' : '#f3f1e4')), { emissive: '#8d90a0', casts: false, fog: false, rough: 1 });
const moonGlow = new Mesh(sheet(1.5, 1.5).turn('x', Math.PI / 2), { map: glowTexture('#a9c4ff', 0.9), unlit: true, additive: true, casts: false, fog: false }, { order: 7 });
moonGlow.facesCamera = true;
moon.add(moonBall, moonGlow);

const random = randomFrom(77);
const stars = stage.add(new Points(Array.from({ length: 420 }, () => {
  const a = random() * Math.PI * 2;
  const y = random() * 0.95 - 0.12;
  const r = Math.sqrt(1 - Math.max(0, y) ** 2) * 42;
  return { at: [Math.sin(a) * r, y * 42, Math.cos(a) * r], size: 1 + random() * 2.2, color: ['#ffffff', '#cfe0ff', '#fff0cf'][Math.floor(random() * 3)] };
}), { attenuate: false, twinkle: 0.7, soft: 0.4, order: -5 }));

const clouds = [[-0.95, 3.05, -0.55, 0.62], [0.75, 3.25, 0.2, 0.74], [-0.1, 2.95, 1.0, 0.5]].map(([x, y, z, size], i) => {
  const cloud = stage.add(new Mesh(merge(Array.from({ length: 7 }, (_, k) => {
    const s = size * (0.42 + noise(k * 3, i, 2) * 0.34);
    return sphere(1, 16, 11).stretch(s, s * 0.72, s).move((k - 3) * size * 0.31, noise(k * 5, i) * size * 0.28, (noise(k * 7, i, 5) - 0.5) * size * 0.8);
  })), { rough: 1, shine: 0, rim: 0.25, opacity: 0.99 }, { order: 5 }));
  cloud.isPickable = false;
  cloud.origin = [x, y, z];
  return cloud;
});

// --- Rain and snow -------------------------------------------------------------------------------

const TOP = 2.95;
const drops = Array.from({ length: 150 }, () => ({ x: (random() - 0.5) * 3.9, z: (random() - 0.5) * 3.9, t: random(), pace: 0.8 + random() * 0.4 }));
const rainLines = stage.add(new Lines([], { width: 1.6, order: 6 }));
const snowFlakes = stage.add(new Points(drops.map(({ x, z }) => ({ at: [x, TOP, z], size: 0.055, color: '#ffffff', opacity: 0.95 })), { additive: false, soft: 0.5, order: 6 }));

function fall(seconds, time, amount) {
  const { snows, floor } = built;
  rainLines.visible = amount > 0.03 && !snows;
  snowFlakes.visible = amount > 0.03 && Boolean(snows);
  if (amount <= 0.03) return;
  for (const drop of drops) {
    drop.t += seconds * drop.pace * (snows ? 0.2 : 1.35);
    if (drop.t > 1) drop.t -= 1;
  }
  if (snows) {
    drops.forEach(({ x, z, t }, i) => {
      snowFlakes.positions.set([x + Math.sin(time + i) * 0.12, mix(TOP, floor(x, z), t), z + Math.cos(time * 0.8 + i) * 0.12], i * 3);
    });
    snowFlakes.opacity = amount;
    snowFlakes.touch();
    return;
  }
  rainLines.opacity = amount * 0.75;
  rainLines.set(drops.map(({ x, z, t }) => {
    const low = floor(x, z);
    const y = mix(TOP, low, t);
    return { from: [x, Math.max(low, y - 0.2), z], to: [x + 0.012, y, z], color: '#d9f0ff' };
  }));
}

// --- Weather -----------------------------------------------------------------------------------------

const amounts = () => ({ rain: Math.max(0, 1 - Math.abs(weather - 1)) ** 0.8, night: smooth(1.1, 1.9, weather) });
const nameOf = (value) => (value < 28 ? 'sun' : value < 72 ? 'rain' : 'night');

function light() {
  const { rain, night } = amounts();
  const { day, rain: wet, night: dark } = world.sky;
  const blend = (a, b, c) => lerp3(lerp3(rgb(a), rgb(b), rain * (weather <= 1 ? 1 : 1 - night)), rgb(c), night);
  const sky = [0, 1, 2].map((i) => blend(day[i], wet[i], dark[i]));
  // The Sun goes down on one side while the Moon comes up on the other.
  const down = smooth(0.75, 1.45, weather);
  const sunAt = [1.9 + down * 3, 3.15 - down * 6, -1.7 - down];
  const moonAt = [-2.7, mix(-3.2, 2.7, night), -0.9];
  sun.position = sunAt;
  moon.position = moonAt;
  sun.visible = down < 0.98;
  moon.visible = night > 0.02;
  const isDark = night > 0.5;
  const strength = isDark ? (night - 0.5) * 1.5 : 1.55 * (1 - rain * 0.55) * (1 - night * 2);
  stage.setWorld({
    sky: { top: sky[0], middle: sky[1], bottom: sky[2] },
    light: {
      position: isDark ? [-5, 8, 1.5] : [5, 9, 4.2], strength: Math.max(0.02, strength), color: isDark ? '#a9c0ff' : '#fff0d0',
      ambient: mix(mix(0.62, 0.68, rain), 0.62, night), sky: lerp3(rgb('#d9efff'), rgb('#5a78c8'), night), ground: lerp3(rgb('#c9b48f'), rgb('#3a4470'), night),
    },
    fog: { color: sky[1], density: 0.012 },
  });
  stars.opacity = night;
  stars.visible = night > 0.02;
  clouds.forEach((cloud, i) => {
    const size = smooth(0.08 + i * 0.12, 0.6 + i * 0.12, rain);
    cloud.visible = size > 0.02;
    cloud.size = Math.max(0.02, size);
    cloud.material.color = lerp3(rgb('#ffffff'), rgb(night > 0.3 ? '#57668c' : '#a7b4c2'), rain);
  });
}

const weatherSlider = slider('Weather', {
  min: 0, max: 100, value: 0, show: () => labelOf(wanted), onInput: (value) => setWeather(value / 50, false),
});
const weatherButtons = choices('Weather', WEATHER.map(([key, , mark]) => [key, key === 'night' ? 'Night' : key === 'sun' ? 'Sunny' : 'Rainy', mark]), 'sun', (key) => {
  setWeather(WEATHER.find(([one]) => one === key)[1] / 50, true);
}, 'even stacked');
function labelOf(value) {
  const name = nameOf(value * 50);
  return name === 'sun' ? 'Sunny' : name === 'night' ? 'Night' : world?.rainName ?? 'Rainy';
}

let lastWeather = 'sun';
let lastSignal = 'sun';
function setWeather(next, isButton) {
  wanted = next;
  if (isButton) weatherSlider.set(Math.round(next * 50));
  const name = nameOf(next * 50);
  weatherButtons.mark(name);
  if (name === lastWeather) return;
  lastWeather = name;
  audio.play(name === 'rain' ? 'splash' : name === 'night' ? 'hint' : 'whoosh');
  showFinds();
}

// --- Worlds and discoveries ---------------------------------------------------------------------------------

const cache = new Map();
let labels = [];
const key = (spot) => `${world.id}/${spot.id}`;
const isAround = (spot) => !spot.when || (spot.when === 'night' ? amounts().night > 0.4 : weather > 0.45 && weather < 1.5);
const findsList = el('div', { class: 'finds' });
const findsText = el('p', { role: 'status' });
const aboutText = el('p', {});

function showFinds() {
  const count = built.spots.filter((spot) => found.has(key(spot))).length;
  findsText.textContent = count === built.spots.length ? 'You found everything here. Super explorer!' : `You found ${count} of ${built.spots.length}. Tap one to find it.`;
  findsList.replaceChildren(...built.spots.map((spot) => {
    const isFound = found.has(key(spot));
    const isOut = !spot.when || spot.when === lastWeather;
    return el('button', {
      type: 'button', class: `find ${isFound ? 'is-found' : ''} ${isOut ? '' : 'is-away'}`,
      onclick: () => {
        if (!isOut) {
          const when = spot.when === 'night' ? 'when it is dark. Tap the moon!' : 'when it rains. Tap the rain cloud!';
          lab.toast(`${spot.name}: comes out ${when}`);
          audio.play('hint');
          return;
        }
        discover(spot);
      },
    }, el('span', { class: 'find-mark', 'aria-hidden': 'true' }, spot.mark), el('span', {}, spot.name), !isOut && el('span', { class: 'find-when' }, spot.when === 'night' ? '🌙' : '🌧️'));
  }));
}

/** The side to look from to see a face, without going behind the trees and cliffs at the back. */
function faceOf(node) {
  const front = stage.camera.home.yaw;
  const wanted = node.rotation[1] + 0.55 - front;
  return front + clamp(Math.atan2(Math.sin(wanted), Math.cos(wanted)), -0.75, 0.75);
}

function discover(spot) {
  const isNew = !found.has(key(spot));
  found.add(key(spot));
  near = spot;
  const isNode = spot.at instanceof Node;
  // Things that walk about are followed, and seen from the front.
  stage.camera.flyTo({
    follow: isNode ? spot.at : null, target: isNode ? null : spot.at(), distance: 3.3, pitch: 0.4, ...(isNode && { yaw: faceOf(spot.at) }), ...(spot.id === 'aurora' && { distance: 7, pitch: 0.05, yaw: 0.05 }),
  }, 1.4);
  audio.play(isNew ? 'success' : 'select');
  lab.showCard({ title: spot.name, badge: spot.mark, text: spot.text, facts: spot.facts, more: spot.more });
  showFinds();
  for (const { label, spot: one } of labels) label.element.classList.toggle('is-found', found.has(key(one)));
  lab.signal('found', spot.id);
  if (isNew && built.spots.every((one) => found.has(key(one)))) {
    audio.play('fanfare');
    lab.celebrate();
    lab.toast(`You found everything in the ${world.noun}!`);
  }
}

function openWorld(id) {
  if (world?.id === id) return;
  world = WORLDS.find((one) => one.id === id);
  if (built) built.root.visible = false;
  if (!cache.has(id)) {
    const made = world.build();
    for (const spot of made.spots) for (const node of [spot.at, ...(spot.tap ?? [])]) if (node instanceof Node) node.tap = spot;
    stage.add(made.root);
    cache.set(id, made);
  }
  built = cache.get(id);
  built.root.visible = true;
  near = null;
  lab.hideCard();
  for (const { label } of labels) label.remove();
  labels = built.spots.map((spot) => {
    const label = stage.addLabel(spot.at, spot.mark, {
      className: `spot ${found.has(key(spot)) ? 'is-found' : ''}`, onTap: () => discover(spot), priority: 1,
      lift: (depth) => 38 + stage.pixels(0.16, depth), isShown: () => near !== spot && isAround(spot),
    });
    label.element.setAttribute('aria-label', spot.name);
    return { label, spot };
  });
  aboutText.textContent = world.about;
  weatherButtons.buttons[1].lastChild.textContent = world.rainName;
  weatherButtons.buttons[1].firstChild.textContent = built.snows ? '🌨️' : '🌧️';
  weatherSlider.set(Math.round(wanted * 50));
  showFinds();
  light();
  // The new world pops up like a page in a pop-up book.
  void stage.tween(0.9, (t) => {
    built.root.size = 0.6 + t * 0.4;
    built.root.rotation[1] = (1 - t) * -1.1;
  });
}

lab.onCardClosed = () => {
  if (!near) return;
  near = null;
  if (!stage.camera.flight) stage.camera.goHome();
};
lab.onReset = () => {
  near = null;
  lab.hideCard();
};
stage.onTap = ({ target }) => {
  if (target?.id && isAround(target)) discover(target);
  else audio.play('tap');
};

lab.section('Pick a world', choices('World', WORLDS.map(({ id, name, mark }) => [id, name, mark]), 'rainforest', (id) => {
  if (world.id === id) return;
  audio.play('whoosh');
  stage.camera.goHome(0.9);
  openWorld(id);
  lab.signal('world', id);
}, 'even stacked worlds').element, aboutText);
lab.section('', weatherSlider.element, weatherButtons.element);
lab.section('Who lives here?', findsText, findsList);

let lit = -1;
stage.onFrame((seconds, time) => {
  weather += Math.sign(wanted - weather) * Math.min(Math.abs(wanted - weather), seconds * 0.95);
  if (weather !== lit) {
    lit = weather;
    light();
  }
  // A mission about the weather counts what can be seen, so it waits for the first drops.
  const seen = nameOf(weather * 50);
  if (seen !== lastSignal && Math.abs(weather - wanted) < 0.25) {
    lastSignal = seen;
    lab.signal('weather', seen);
  }
  const now = amounts();
  fall(seconds, time, now.rain);
  clouds.forEach((cloud, i) => (cloud.position = [cloud.origin[0] + Math.sin(time * 0.2 + i * 2) * 0.16, cloud.origin[1], cloud.origin[2]]));
  sunGlow.size = 1 + Math.sin(time * 1.4) * 0.05;
  built.move(time, now, seconds);
});

openWorld('rainforest');
lab.begin();
