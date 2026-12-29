import {
  Lines, Mesh, Node, Points, TAU, clamp, computed, cone, fbm, merge, mix, normalize, onGlobe, ramp, randomFrom, ring, smooth, sphere,
} from '../shared/engine3d.js';
import { earthTexture } from '../shared/earth-texture.js';
import { button, choices, el, slider, startLab } from '../shared/kidnet-lab3d.js';
import { PLATE_EDGES, VOLCANOES } from './plates.js';
import { CORE, EARTH_KM, INNER, layerAt, pressureAt, quakeRays, temperatureAt } from './seismic.js';

const UPPER = 1 - 660 / EARTH_KM;
/** The crust is really thinner than an apple's skin. It is drawn thicker here so that it can be seen. */
const CRUST = 0.972;
const WIDEST = 1.02;

const LAYERS = {
  crust: {
    name: 'Crust', color: '#a9744a', state: 'Solid rock', thick: '5 to 70 km', badge: '🏔️',
    text: 'The thin rocky skin we live on. Under the oceans it is only about 7 km thick, and under big mountains it can reach 70 km.',
    more: 'If the Earth were an apple, the crust would be thinner than its skin. We drew it extra thick so you can see it.',
  },
  upper: {
    name: 'Upper mantle', color: '#e8622c', state: 'Solid, but it flows', thick: 'about 620 km', badge: '🌋',
    text: 'Hot rock that is solid but can flow very, very slowly, like stiff clay. Volcano lava starts out near the top of it.',
    more: 'It moves about as fast as your fingernails grow, and carries the plates along with it.',
  },
  lower: {
    name: 'Lower mantle', color: '#b93a1f', state: 'Solid, but it flows', thick: 'about 2,230 km', badge: '🔥',
    text: 'The biggest layer. Hot rock creeps upwards, cools and sinks again in giant slow loops called convection.',
    more: 'The whole mantle makes up about 84% of everything inside the Earth.',
  },
  outer: {
    name: 'Outer core', color: '#ffab2e', state: 'Liquid metal', thick: 'about 2,260 km', badge: '🧲',
    text: 'An ocean of melted iron and nickel. As it swirls it makes the Earth’s magnetic field, which turns compass needles.',
    more: 'That magnetic field also shields us from dangerous particles that stream from the Sun.',
  },
  inner: {
    name: 'Inner core', color: '#fff0b0', state: 'Solid metal', thick: 'a ball 2,440 km wide', badge: '⚪',
    text: 'A solid ball of iron and nickel, about as hot as the surface of the Sun. It is squeezed so hard that it cannot melt.',
    more: 'It is about two thirds as wide as the Moon, and it grows by around a millimeter every year.',
  },
};

let mode = 'layers';
let openness = 0;
let probeDepth = 0;
let selected = null;

const lab = startLab({
  slug: 'earth-layers-3d', wing: 'learn', title: '3D Inside Planet Earth', look: 'night', mood: 'earth',
  helpText: 'Drag to turn · Tap a layer to find out about it',
  stage: {
    camera: { yaw: 0.35, pitch: 0.26, distance: 4.1, minDistance: 1.3, maxDistance: 9, far: 300 },
    world: {
      sky: { top: '#060914', middle: '#131a3a', bottom: '#070a18', glow: [0, 0, 1.15, 0.5], glowColor: '#3a1c2c' },
      light: { position: [3, 4, 7], color: '#fff2df', strength: 1.45, ambient: 0.5, sky: '#b9cdff', ground: '#7a5a58' },
    },
  },
  missions: [
    {
      ask: 'Slice the Earth open to see what is inside.',
      hints: ['Find the slider called “Open the Earth”.', 'Drag it all the way to the right.'],
      on: { open: (value) => value > 0.7 },
      done: 'Wow! Nobody has ever been down there. We know about these layers from earthquakes.',
    },
    {
      ask: 'Tap the solid ball right in the very middle.',
      hints: ['It is the palest, brightest part.', 'You can also press “Inner core” in the list.'],
      on: { layer: (id) => id === 'inner' || `That is the ${LAYERS[id].name.toLowerCase()}. Go deeper, right to the center!` },
      done: 'The inner core! It is about as hot as the surface of the Sun.',
    },
    {
      ask: 'Drop the probe until everything around it turns to liquid.',
      hints: ['Use the “Probe depth” slider and watch the readout.', 'The liquid layer starts about 2,900 km down.'],
      on: { probe: (id) => id === 'outer' },
      done: 'You reached the outer core, an ocean of melted metal nearly 3,000 km under your feet.',
    },
    {
      ask: 'The inner core is the hottest part of all. So why is it solid?',
      choices: ['It is made of ice', 'It is squeezed too hard to melt', 'It is too small to melt'],
      answer: 1,
      wrong: { 0: 'At over 5,000 °C? No ice there!', 2: 'It is wider than Pluto. Try looking at the pressure.' },
      hints: ['Move the probe right down and read the pressure.'],
      done: 'Exactly. The weight of the whole Earth pushes in on it, so the metal atoms are locked together.',
    },
    {
      ask: 'Go to the Quake lab and set off an earthquake.',
      hints: ['Press “Quake lab” at the top of the panel.', 'Then press “Shake!”, or tap the edge of the Earth.'],
      on: { quake: () => true },
      done: 'See the waves spread? The blue P waves race ahead, and the pink S waves follow.',
    },
    {
      ask: 'Watch the pink S waves. What do they do at the outer core?',
      choices: ['They speed up', 'They stop', 'They turn blue'],
      answer: 1,
      wrong: { 0: 'Shake again, and watch the pink ones when they meet the core.', 2: 'The blue ones are P waves, a different kind.' },
      hints: ['Press “Shake!” again and keep your eye on the pink curve.'],
      done: 'They stop, because S waves cannot travel through a liquid. That is how scientists knew the outer core is melted!',
    },
    {
      ask: 'Find a volcano on the Pacific Ring of Fire.',
      hints: ['Press “Plates” at the top of the panel, then turn the globe.', 'Look round the edge of the Pacific Ocean: Japan, Indonesia or South America.'],
      on: { volcano: (id) => ['fuji', 'andes', 'krakatoa'].includes(id) || 'Great volcano, but it is not on the edge of the Pacific Ocean. Turn the globe and look again.' },
      done: 'Yes! About three quarters of the world’s volcanoes sit around the Pacific, where ocean plates dive down.',
    },
    {
      ask: 'What happens where two plates pull apart?',
      choices: ['Hot rock rises and makes new crust', 'A hole goes right through the Earth', 'Nothing at all'],
      answer: 0,
      wrong: { 1: 'Luckily not! Visit the volcano in Iceland to see.', 2: 'Something does. Visit the volcano in Iceland.' },
      hints: ['Tap the volcano in Iceland, on the yellow line.'],
      done: 'Right! New sea floor is being made in the middle of the Atlantic at this very moment.',
    },
  ],
});
const { stage, audio } = lab;

// --- Stars ------------------------------------------------------------------------------

{
  const random = randomFrom(5);
  stage.add(new Points(Array.from({ length: 900 }, () => ({
    at: onGlobe(random() * 360, (Math.asin(random() * 2 - 1) * 180) / Math.PI, 120),
    color: random() < 0.7 ? '#ffffff' : '#ffd9b5', size: 0.7 + random() ** 5 * 2.4, opacity: 0.35 + random() * 0.5,
  })), { attenuate: false, twinkle: 0.4, order: -2 }));
}

// --- The Earth -----------------------------------------------------------------------------

const earth = stage.add(new Node());
const surfaceMesh = new Mesh(sphere(1, 96, 60), { map: earthTexture(), rough: 0.55, bump: 0.008 });
surfaceMesh.tap = 'crust';
const air = new Mesh(sphere(1.045, 72, 44), { effect: 'air', color: '#7cc0ff' });
air.isPickable = false;
earth.add(surfaceMesh, air);

const rockTexture = computed(256, 256, (u, v) => {
  const colors = ramp([[0.2, '#4a2c1c'], [0.45, '#8a5a38'], [0.7, '#c08a58'], [0.95, '#e0b684']]);
  return colors(fbm(u * 26, v * 5, 2, 4));
}, { repeat: true });

/** What each layer is made to look like, on its ball and on its cut faces. */
const lookOf = {
  crust: { map: rockTexture, color: '#ffffff', rough: 0.95, emissive: '#1a0c06' },
  upper: { color: '#ee6a30', effect: 'lava', rough: 0.8, emissive: '#b33a0c' },
  lower: { color: '#96290f', effect: 'lava', rough: 0.85, emissive: '#5c1204' },
  outer: { color: '#ffa526', effect: 'lava', rough: 0.4, emissive: '#d86a08' },
  inner: { color: '#fff0b4', rough: 0.32, emissive: '#c79a3c' },
};

/** Half a flat ring, standing up along the axis: one layer as you see it on a cut. */
function slice(inner, outer) {
  const flat = ring(inner, outer, 144);
  const { positions: p, uvs } = flat;
  const half = [];
  for (let i = 0; i < flat.indices.length; i += 3) {
    const corners = [0, 1, 2].map((k) => flat.indices[i + k]);
    if (corners.every((k) => p[k * 3] > -1e-6)) half.push(...corners);
  }
  flat.indices = half;
  flat.simpler = null;
  for (let i = 1; i < uvs.length; i += 2) uvs[i] *= 6;
  return flat.turn('x', -Math.PI / 2);
}

const BANDS = { crust: [CRUST, 1], upper: [UPPER, CRUST], lower: [CORE, UPPER], outer: [INNER, CORE], inner: [0.001, INNER] };
const cuts = [];
const partsOf = Object.fromEntries(Object.keys(LAYERS).map((id) => [id, []]));
for (const side of [1, -1]) {
  const cut = new Node();
  for (const [id, [inner, outer]] of Object.entries(BANDS)) {
    const mesh = new Mesh(slice(inner, outer), { ...lookOf[id], doubleSided: true });
    mesh.tap = id;
    partsOf[id].push(mesh);
    cut.add(mesh);
  }
  earth.add(cut);
  cuts.push({ cut, side });
}
// The core is cut less deeply than the mantle, so that it stands out like the stone in a peach.
const coreCuts = cuts.map(({ side }) => {
  const cut = new Node();
  const mesh = new Mesh(slice(INNER, CORE), { ...lookOf.outer, doubleSided: true });
  mesh.tap = 'outer';
  partsOf.outer.push(mesh);
  cut.add(mesh);
  earth.add(cut);
  return { cut, side };
});
const outerBall = new Mesh(sphere(CORE, 72, 44), { ...lookOf.outer, rim: 0.5, rimColor: '#ffe08a' });
outerBall.tap = 'outer';
const innerBall = new Mesh(sphere(INNER, 48, 30), { ...lookOf.inner, rim: 0.7, rimColor: '#ffffff' });
innerBall.tap = 'inner';
partsOf.outer.push(outerBall);
partsOf.inner.push(innerBall);
earth.add(outerBall, innerBall);
const baseLook = new Map(Object.values(partsOf).flat().map((mesh) => [mesh, { emissive: mesh.material.emissive, color: mesh.material.color }]));
let dim = 1;

/** Bits of rock drifting round in the mantle: up where it is hot, down where it has cooled. */
const CELLS = 5;
const drifters = Array.from({ length: 150 }, (_, i) => ({ cell: i % CELLS, size: 0.35 + ((i * 7) % 11) / 17, phase: (i * 0.618) % 1, side: i % 2 }));
const drift = cuts.map(({ cut }) => {
  const points = new Points(drifters.map(() => ({ at: [0, 0, 0], size: 0.03 })), { soft: 0.6, additive: true, opacity: 0.9 });
  cut.add(points);
  return points;
});

function moveRock(time) {
  drift.forEach((points, k) => {
    if (!points.visible) return;
    drifters.forEach(({ cell, size, phase }, i) => {
      const way = cell % 2 ? 1 : -1;
      const a = (phase + time * 0.035) * TAU;
      const middle = ((cell + 0.5) / CELLS) * Math.PI;
      const theta = middle + way * Math.cos(a) * size * (Math.PI / CELLS) * 0.46;
      const r = 0.76 + Math.sin(a) * size * 0.19;
      const rising = Math.cos(a);
      const z = (k === 0 ? -1 : 1) * 0.006;
      points.positions.set([Math.sin(theta) * r, Math.cos(theta) * r, z], i * 3);
      points.colors.set(rising > 0 ? [1, 0.86, 0.42] : [0.62, 0.5, 0.95], i * 3);
      points.details.set([0.02 + 0.012 * size, phase, 0.5 + 0.5 * Math.abs(rising)], i * 3);
    });
    points.touch();
  });
}

// --- Opening and closing -------------------------------------------------------------------------

function cutTo(half) {
  const isOpen = half > 0.012;
  const isFlat = mode === 'quake';
  const coreHalf = isFlat ? half : half * 0.52;
  surfaceMesh.material.clip = air.material.clip = isOpen ? half : 0;
  outerBall.material.clip = isOpen ? coreHalf : 0;
  for (const { cut, side } of cuts) {
    cut.visible = isOpen;
    cut.rotation = [0, side * half - Math.PI / 2, 0];
    cut.children[3].visible = cut.children[4].visible = isFlat;
  }
  for (const { cut, side } of coreCuts) {
    cut.visible = isOpen && !isFlat;
    cut.rotation = [0, side * coreHalf - Math.PI / 2, 0];
  }
}

const openSlider = slider('Open the Earth', {
  min: 0, max: 100, value: 0, show: (value) => (value === 0 ? 'Closed' : value === 100 ? 'Wide open' : `${value}%`),
  onInput: (value) => {
    openness = value / 100;
    cutTo(openness * WIDEST);
    if (value % 10 === 0) audio.play('creak');
    lab.signal('open', openness);
  },
});

function openTo(value, seconds = 1.4) {
  const from = openness;
  audio.play('rumble');
  return stage.tween(seconds, (t) => {
    openness = mix(from, value, t);
    cutTo(mode === 'quake' ? mix(from * WIDEST, Math.PI / 2, t) : openness * WIDEST);
    openSlider.set(Math.round(openness * 100));
  }).then(() => lab.signal('open', openness));
}

// --- Layers ------------------------------------------------------------------------------------------

const layerButtons = new Map();
function showLayer(id) {
  selected = id;
  const layer = LAYERS[id];
  for (const [key, element] of layerButtons) element.setAttribute('aria-pressed', String(key === id));
  if (mode === 'layers' && openness < 0.5 && id !== 'crust') void openTo(1);
  audio.play('select', Object.keys(LAYERS).indexOf(id));
  lab.showCard({
    title: layer.name, badge: layer.badge, color: layer.color, text: layer.text, more: layer.more,
    facts: [['It is', layer.state], ['How thick', layer.thick]],
  });
  lab.signal('layer', id);
}
lab.onCardClosed = () => {
  selected = null;
  for (const element of layerButtons.values()) element.setAttribute('aria-pressed', 'false');
};

/** Label spots: how far down from the pole, and how far out from the center. */
const SPOTS = { crust: [0.62, 1], upper: [0.98, (UPPER + CRUST) / 2], lower: [1.3, 0.72], outer: [1.72, 0.42], inner: [1.57, 0] };
for (const [id, [theta, r]] of Object.entries(SPOTS)) {
  stage.addLabel(() => {
    const half = openness * WIDEST;
    const around = id === 'outer' ? half * 0.52 : half;
    return [Math.sin(around) * Math.sin(theta) * r, Math.cos(theta) * r, Math.cos(around) * Math.sin(theta) * r + (id === 'inner' ? INNER : 0)];
  }, LAYERS[id].name, { onTap: () => showLayer(id), priority: 1, isShown: () => mode === 'layers' && openness > 0.6 });
}

// --- The probe -------------------------------------------------------------------------------------------

const probe = new Node({ visible: false });
probe.add(new Mesh(sphere(0.028, 20, 14), { color: '#bff3ff', emissive: '#38b6e0', rough: 0.2, rim: 0.6 }));
const wire = new Lines([], { width: 3, additive: true, soft: 1 });
earth.add(probe, wire);
const readout = {
  layer: el('strong', {}, 'Crust'), heat: el('dd', {}, ''), squeeze: el('dd', {}, ''), state: el('dd', {}, ''),
};
const bars = { heat: el('i', {}), squeeze: el('i', {}) };

function moveProbe(depth) {
  probeDepth = depth;
  const id = layerAt(depth);
  const heat = temperatureAt(depth);
  const squeeze = pressureAt(depth);
  readout.layer.textContent = LAYERS[id].name;
  readout.heat.textContent = `${depth === 0 ? 15 : (Math.round(heat / 50) * 50).toLocaleString('en')} °C`;
  readout.squeeze.textContent = depth === 0 ? 'Normal air' : `${Math.round(squeeze * 9870 / 1000).toLocaleString('en')},000 × air`;
  readout.state.textContent = LAYERS[id].state;
  bars.heat.style.width = `${(heat / 5200) * 100}%`;
  bars.squeeze.style.width = `${(squeeze / 364) * 100}%`;
}

function placeProbe() {
  const isShown = mode === 'layers' && probeDepth > 0 && openness > 0.25;
  probe.visible = wire.visible = isShown;
  if (!isShown) return;
  const half = openness * WIDEST;
  // The thin upper layers are drawn a little thicker than they are, so the probe follows the drawing.
  const real = 1 - probeDepth / EARTH_KM;
  const r = probeDepth < 35 ? mix(1, CRUST, probeDepth / 35) : probeDepth < 660 ? mix(CRUST, UPPER, (probeDepth - 35) / 625) : real;
  const around = r < CORE ? half * 0.52 : half;
  const at = (size, angle) => {
    const lift = 0.05;
    return [Math.sin(-angle + lift) * size * 0.97, size * 0.24, Math.cos(-angle + lift) * size * 0.97];
  };
  probe.position = r < INNER + 0.02 ? [-0.02, Math.max(0.02, r * 0.4), INNER + 0.03] : at(r, around);
  wire.set([{ from: at(1.06, half), to: probe.position, color: '#7fe4ff' }]);
}

const probeSlider = slider('Probe depth', {
  min: 0, max: EARTH_KM, step: 1, value: 0, show: (value) => `${value.toLocaleString('en')} km`,
  onInput: (value) => {
    const before = layerAt(probeDepth);
    if (openness < 0.5) void openTo(1, 0.9);
    moveProbe(value);
    const now = layerAt(value);
    if (now !== before) audio.play('note', Object.keys(LAYERS).indexOf(now));
    lab.signal('probe', now);
  },
});

// --- The quake lab ------------------------------------------------------------------------------------------

const quakeRoot = new Node({ position: [0, 0, 0.012], visible: false });
const fronts = new Lines([], { width: 7, soft: 0.25, depthTest: false, order: 2 });
const trails = new Lines([], { width: 1.6, depthTest: false, opacity: 0.45, order: 1 });
const stations = new Points([], { soft: 0.4, additive: false });
const epicenter = new Points([], { soft: 1 });
quakeRoot.add(trails, fronts, stations, epicenter);
earth.add(quakeRoot);
const waves = [...quakeRays('P', 91), ...quakeRays('S', 71)];
const WAVE_COLORS = { P: '#59c8ff', S: '#ff6fae' };
const STATIONS = Array.from({ length: 24 }, (_, i) => ((i + 0.5) / 24) * TAU);
const quakeText = el('p', { role: 'status' }, 'Tap the edge of the Earth, or press the button.');
let quake = null;

function shake(angle = Math.random() * TAU) {
  if (mode !== 'quake') return;
  quake = { angle, time: 0, felt: STATIONS.map(() => new Set()) };
  audio.play('rumble');
  quakeText.textContent = 'P waves push and pull. S waves shake from side to side.';
}

/** A place in the cut, from its distance to the center and its angle round from the earthquake. */
const inCut = ([r, turn]) => [Math.sin(quake.angle + turn) * r, Math.cos(quake.angle + turn) * r, 0];

function runQuake(seconds) {
  if (!quake) return;
  quake.time += seconds * 185;
  const frontLines = [];
  const trailLines = [];
  let previous = null;
  for (const wave of waves) {
    const { places, kind, step, end } = wave;
    const i = Math.floor(quake.time / step);
    const isMoving = i < places.length - 1;
    const color = WAVE_COLORS[kind];
    if (isMoving) {
      const t = quake.time / step - i;
      const [a, b] = [places[i], places[i + 1]];
      const now = { kind, at: [mix(a[0], b[0], t), mix(a[1], b[1], t)] };
      const here = inCut(now.at);
      if (previous?.kind === kind) {
        const gap = Math.hypot(previous.here[0] - here[0], previous.here[1] - here[1]);
        if (gap < 0.16) frontLines.push({ from: previous.here, to: here, color, opacity: 1 - smooth(0.07, 0.16, gap) });
      }
      previous = { kind, here };
    } else {
      previous = null;
      if (end === 'surface') {
        const turn = (((quake.angle + places.at(-1)[1]) % TAU) + TAU) % TAU;
        quake.felt[Math.floor((turn / TAU) * STATIONS.length) % STATIONS.length].add(kind);
      }
    }
    if (waves.indexOf(wave) % 5 === 0) {
      for (let k = 0; k < Math.min(i, places.length - 1); k += 4) {
        trailLines.push({ from: inCut(places[k]), to: inCut(places[Math.min(k + 4, i, places.length - 1)]), color });
      }
    }
  }
  fronts.set(frontLines);
  trails.set(trailLines);
  const pulse = 0.5 + 0.5 * Math.sin(quake.time * 0.06);
  epicenter.set([{ at: inCut([1, 0]), color: '#ffe27a', size: 0.16 + pulse * 0.12 }]);
  if (quake.time > 1450 && !quake.isDone) {
    quake.isDone = true;
    quakeText.textContent = 'Blue dots felt only P waves. Purple dots felt both. Gray dots felt nothing: they are in the shadow of the core!';
    lab.signal('quake');
  } else if (quake.time > 700 && !quake.isToldOfCore) {
    quake.isToldOfCore = true;
    quakeText.textContent = 'Look! S waves stop at the liquid outer core. P waves bend and carry on.';
  }
}

function drawStations() {
  const colorOf = (felt) => (felt.has('P') && felt.has('S') ? '#c08bff' : felt.has('P') ? WAVE_COLORS.P : felt.has('S') ? WAVE_COLORS.S : '#8c95ad');
  stations.set(STATIONS.map((turn, i) => ({
    at: [Math.sin(turn) * 1.05, Math.cos(turn) * 1.05, 0], color: quake ? colorOf(quake.felt[i]) : '#8c95ad', size: 0.045,
  })));
}

// --- Plates and volcanoes ----------------------------------------------------------------------------------------

const plates = new Node({ visible: false });
const EDGE_COLORS = { apart: '#ffd84d', together: '#ff5f57', slide: '#8fe388' };
for (const kind of Object.keys(EDGE_COLORS)) {
  const lines = [];
  for (const { line } of PLATE_EDGES.filter((edge) => edge.kind === kind)) {
    for (let i = 0; i + 3 < line.length; i += 2) {
      // Bends each stretch over the curve of the ball.
      const [a, b] = [onGlobe(line[i], line[i + 1]), onGlobe(line[i + 2], line[i + 3])];
      const steps = 6;
      const at = (t) => normalize([mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]).map((part) => part * 1.006);
      for (let k = 0; k < steps; k++) lines.push({ from: at(k / steps), to: at((k + 1) / steps), color: EDGE_COLORS[kind] });
    }
  }
  plates.add(new Lines(lines, { width: 5, soft: 0.35 }));
}
const mountain = merge(
  cone(0.034, 0.05, 16).move(0, 0.022, 0).paint(([, y]) => (y > 0.03 ? '#ff7a2a' : '#5b4037')),
);
const spots = VOLCANOES.map((volcano) => {
  const [lon, lat] = volcano.at;
  const holder = new Node({ rotation: [((90 - lat) * Math.PI) / 180, (lon * Math.PI) / 180, 0] });
  const peak = new Mesh(mountain, { rough: 0.8 }, { position: [0, 1, 0], size: 1.25 });
  peak.tap = `volcano:${volcano.id}`;
  const glow = new Points([{ at: [0, 1.065, 0], color: '#ff8a3a', size: 0.09 }], { twinkle: 0.7 });
  holder.add(peak, glow);
  plates.add(holder);
  stage.addLabel(peak, volcano.name, { onTap: () => erupt(volcano.id), lift: 24, isShown: () => mode === 'plates' && isFacing(peak.place) });
  return { ...volcano, holder, peak };
});
earth.add(plates);
const isFacing = (place) => {
  const { eye } = stage.camera;
  return place[0] * eye[0] + place[1] * eye[1] + place[2] * eye[2] > 1.02;
};

const lava = new Points([], { soft: 0.8 });
let sparks = [];
function erupt(id) {
  const volcano = spots.find((spot) => spot.id === id);
  const [lon, lat] = volcano.at;
  volcano.holder.add(lava);
  sparks = Array.from({ length: 130 }, () => {
    const turn = Math.random() * TAU;
    const wide = Math.random() * 0.1;
    return { at: [0, 1.06, 0], go: [Math.cos(turn) * wide, 0.24 + Math.random() * 0.26, Math.sin(turn) * wide], wait: Math.random() * 1.8, age: 0 };
  });
  stage.camera.flyTo({ yaw: (lon * Math.PI) / 180 + 0.25, pitch: clamp((lat * Math.PI) / 180 + 0.12, -1.3, 1.3), distance: 2.7 }, 1.3);
  audio.play('rumble');
  lab.showCard({ title: volcano.name, badge: '🌋', text: volcano.text });
  lab.signal('volcano', id);
}
function moveSparks(seconds) {
  if (sparks.length === 0) return;
  for (const spark of sparks) {
    if ((spark.wait -= seconds) > 0) continue;
    spark.age += seconds;
    spark.go[1] -= seconds * 0.42;
    spark.at = spark.at.map((part, i) => part + spark.go[i] * seconds);
  }
  sparks = sparks.filter((spark) => spark.age < 1.9 && spark.at[1] > 0.985);
  lava.set(sparks.filter((spark) => spark.wait <= 0).map(({ at, age }) => ({
    at, size: 0.03, color: age < 0.5 ? '#fff0a0' : age < 1.1 ? '#ff9a3a' : '#c23a1e', opacity: 1 - age / 2,
  })));
}

// --- The three rooms of the lab ----------------------------------------------------------------------------------------

const VIEWS = {
  layers: { yaw: 0.35, pitch: 0.26, distance: 4.1 },
  quake: { yaw: 0, pitch: 0, distance: 3.7 },
  plates: { yaw: 2.6, pitch: 0.3, distance: 3.8 },
};
const modeSections = {};
function setMode(next) {
  if (next === mode) return;
  const wasFlat = mode === 'quake';
  mode = next;
  lab.hideCard();
  for (const [key, section] of Object.entries(modeSections)) section.hidden = key !== mode;
  quake = null;
  fronts.set([]);
  trails.set([]);
  epicenter.set([]);
  quakeRoot.visible = mode === 'quake';
  plates.visible = mode === 'plates';
  for (const points of drift) points.visible = mode === 'layers' && flowButton.getAttribute('aria-pressed') === 'true';
  if (wasFlat) openness = 1;
  void openTo(mode === 'plates' ? 0 : 1, 1.2);
  stage.camera.home = { ...stage.camera.home, ...VIEWS[mode] };
  stage.camera.flyTo({ target: [0, 0, 0], ...VIEWS[mode] }, 1.5);
}

stage.onTap = ({ target, hit }) => {
  if (target?.startsWith?.('volcano:')) erupt(target.slice(8));
  else if (mode === 'quake' && hit) {
    const [x, y] = hit.point;
    if (Math.hypot(x, y) > 0.8) shake(Math.atan2(x, y));
    else if (target) showLayer(target);
  } else if (mode === 'layers' && target) showLayer(target);
};

stage.onFrame((seconds, time) => {
  moveRock(time);
  placeProbe();
  if (mode === 'quake') {
    runQuake(seconds);
    drawStations();
  }
  moveSparks(seconds);
  // The waves are easier to follow in a dimmer Earth.
  dim = mix(dim, mode === 'quake' ? 0.34 : 1, 1 - Math.exp(-seconds * 3));
  for (const [id, meshes] of Object.entries(partsOf)) {
    const boost = selected === id ? 1.5 + 0.35 * Math.sin(time * 4) : 1;
    for (const mesh of meshes) {
      const { emissive, color } = baseLook.get(mesh);
      mesh.material.emissive = emissive.map((part) => part * boost * dim + (selected === id ? 0.08 : 0));
      mesh.material.color = color.map((part) => part * mix(0.55, 1, dim));
    }
  }
});

// --- Panel -----------------------------------------------------------------------------------------------------------------

lab.section('', choices('Room', [['layers', 'Layers', '🍑'], ['quake', 'Quake lab', '〰️'], ['plates', 'Plates', '🌋']], 'layers', setMode, 'even stacked').element);
const flowButton = button('Show the slow flow of hot rock', () => {
  const isOn = flowButton.getAttribute('aria-pressed') !== 'true';
  flowButton.setAttribute('aria-pressed', String(isOn));
  for (const points of drift) points.visible = isOn;
}, { 'aria-pressed': 'true' });
modeSections.layers = el('div', { class: 'earth-room' },
  lab.section('', openSlider.element, flowButton),
  lab.section('Drop the probe', probeSlider.element,
    el('div', { class: 'probe' },
      el('p', {}, 'Now in: ', readout.layer),
      el('dl', {},
        el('div', {}, el('dt', {}, 'Heat'), readout.heat, el('span', { class: 'probe-bar heat' }, bars.heat)),
        el('div', {}, el('dt', {}, 'Pressure'), readout.squeeze, el('span', { class: 'probe-bar' }, bars.squeeze)),
        el('div', {}, el('dt', {}, 'It is'), readout.state)))),
  lab.section('Layers', el('div', { class: 'chips even' }, Object.entries(LAYERS).map(([id, { name, color }]) => {
    const element = button('', () => showLayer(id), { 'aria-pressed': 'false' });
    element.append(el('span', { class: 'chip-dot', style: `background:${color}` }), name);
    layerButtons.set(id, element);
    return element;
  }))));
modeSections.quake = el('div', { class: 'earth-room' },
  lab.section('Earthquake waves', button('Shake!', () => shake(), { class: 'chip primary' }), quakeText,
    el('ul', { class: 'key' },
      el('li', {}, el('i', { style: `background:${WAVE_COLORS.P}` }), 'P waves: fast, go through everything'),
      el('li', {}, el('i', { style: `background:${WAVE_COLORS.S}` }), 'S waves: slower, only go through solids')),
    el('p', { class: 'note' }, 'The dots round the edge are earthquake detectors. The waves here take seconds, but in real life they need about 20 minutes to cross the Earth.')));
modeSections.plates = el('div', { class: 'earth-room' },
  lab.section('Where plates meet',
    el('ul', { class: 'key' },
      el('li', {}, el('i', { style: `background:${EDGE_COLORS.apart}` }), 'Pulling apart'),
      el('li', {}, el('i', { style: `background:${EDGE_COLORS.together}` }), 'Pushing together'),
      el('li', {}, el('i', { style: `background:${EDGE_COLORS.slide}` }), 'Sliding past each other')),
    el('p', { class: 'note' }, 'The crust is broken into giant plates that drift a few centimeters a year.')),
  lab.section('Volcanoes', el('div', { class: 'chips' }, VOLCANOES.map(({ id, name }) => button(name.split(',')[0], () => erupt(id))))));
for (const [key, section] of Object.entries(modeSections)) {
  section.hidden = key !== mode;
  lab.panel.append(section);
}

drawStations();
moveProbe(0);
cutTo(0);
lab.begin();
setTimeout(() => {
  if (openness === 0 && mode === 'layers') void openTo(0.45, 1.8);
}, 700);
