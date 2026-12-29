import { byId, el, startExplore } from '../shared/kidnet-explore.js';
import { specimenCard } from '../shared/museum.js';
import { LAND } from './coastlines.js';
import { BIOMES, CAPITALS, CONTINENTS, LANDMARKS, WILDLIFE } from './places.js';

/** Four units for every degree. The poles are cut a little, because there is only sea and ice. */
const UNITS = 4;
const WORLD = { width: 360 * UNITS, height: 700 };
const project = (lon, lat) => [(lon + 180) * UNITS, (87.5 - lat) * UNITS];
const MAX_ZOOM = 9;

function pathOf(ring) {
  const points = [];
  for (let i = 0; i < ring.length; i += 2) points.push(project(ring[i], ring[i + 1]).map((value) => value.toFixed(1)).join(' '));
  return `M${points.join('L')}z`;
}

const card = byId('card');
let chosen = null;

function choose(node, place, kind) {
  chosen?.classList.remove('is-chosen');
  chosen = node;
  node.classList.add('is-chosen');
  card.replaceChildren(el('p', { class: 'specimen-meaning' }, kind), specimenCard(place));
}

/** Set while the map is being dragged, so that letting go over a pin does not open it. */
let wasDragged = false;

function button(className, label, onPress, ...children) {
  return el(
    'g',
    {
      class: className,
      role: 'button',
      tabindex: '0',
      'aria-label': label,
      onclick: () => {
        if (!wasDragged) onPress();
      },
      onkeydown: (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onPress();
      },
    },
    ...children,
  );
}

// --- Drawing -------------------------------------------------------------------------

const lines = el('g');
for (const [lat, name] of [[66.6, ''], [23.4, ''], [0, 'is-equator'], [-23.4, ''], [-66.6, '']]) {
  const [, y] = project(0, lat);
  lines.append(el('line', { class: `grid-line ${name}`, x1: 0, x2: WORLD.width, y1: y, y2: y }));
}
for (let lon = -150; lon <= 150; lon += 30) {
  const [x] = project(lon, 0);
  lines.append(el('line', { class: 'grid-line', x1: x, x2: x, y1: 0, y2: WORLD.height }));
}

const allLand = Object.values(LAND).flat().map(pathOf).join('');
const continents = el('g');
for (const continent of CONTINENTS) {
  const node = button(
    'continent',
    continent.name,
    () => {
      if (visible.has('continents')) choose(node, continent, 'Continent');
    },
    el('path', { class: 'land', d: LAND[continent.id].map(pathOf).join(''), style: `--fill:${continent.fill}` }),
  );
  continents.append(node);
}

const biomeAreas = el('g', { class: 'biome-area', 'clip-path': 'url(#land-only)', 'pointer-events': 'none' });
for (const { areas, fill } of BIOMES) {
  for (const [lon, lat, rx, ry] of areas) {
    const [cx, cy] = project(lon, lat);
    biomeAreas.append(el('ellipse', { cx, cy, rx: rx * UNITS, ry: ry * UNITS, fill }));
  }
}

/** Pins and names keep their size on screen however far the map is zoomed. */
const fixedSize = [];
function pinned(node, { lon, lat }) {
  const [x, y] = project(lon, lat);
  fixedSize.push({ node, x, y });
  return node;
}

const SHAPES = {
  wildlife: (fill) => el('path', { class: 'dot', fill, d: 'M0-9Q9-9 9 0T0 9-9 0 0-9z' }),
  capitals: (fill) => el('path', { class: 'dot', fill, d: 'M0-10l3 6.5 7 1-5 5 1.2 7L0 6.3-6.2 9.5-5 2.5l-5-5 7-1z' }),
  landmarks: (fill) => el('path', { class: 'dot', fill, d: 'M0-10L10 8H-10z' }),
  biomes: (fill) => el('rect', { class: 'dot', fill, x: -8, y: -8, width: 16, height: 16, rx: 4 }),
};

function pinLayer(id, kind, places, colour) {
  const nodes = places.map((place) => {
    const node = button(
      'pin',
      place.name,
      () => choose(node, place, kind),
      el('circle', { class: 'hit', r: 20 }),
      SHAPES[id](place.fill ?? colour),
      el('text', { y: 26 }, place.name),
    );
    return pinned(node, place);
  });
  return el('g', {}, ...nodes);
}

const names = el(
  'g',
  {},
  ...CONTINENTS.map((continent) => pinned(el('g', {}, el('text', { class: 'continent-name' }, continent.name)), continent)),
);

const LAYERS = {
  continents: { label: 'Continents', colour: '#e58f7b', parts: [names], isOn: true },
  biomes: { label: 'Biomes', colour: '#2f7d4a', parts: [biomeAreas, pinLayer('biomes', 'Biome', BIOMES)], isOn: false },
  wildlife: { label: 'Wildlife', colour: '#8a4310', parts: [pinLayer('wildlife', 'Animal', WILDLIFE, '#8a4310')], isOn: true },
  capitals: { label: 'World capitals', colour: '#a3264a', parts: [pinLayer('capitals', 'Capital city', CAPITALS, '#a3264a')], isOn: false },
  landmarks: { label: 'Landmarks', colour: '#4c3a8c', parts: [pinLayer('landmarks', 'Landmark', LANDMARKS, '#4c3a8c')], isOn: false },
};
const visible = new Set();

const map = el(
  'svg',
  { role: 'group', 'aria-label': 'Map of the world', tabindex: '0' },
  el('defs', {}, el('clipPath', { id: 'land-only' }, el('path', { d: allLand }))),
  lines,
  continents,
  ...Object.values(LAYERS).flatMap(({ parts }) => parts).sort((a, b) => Number(b === biomeAreas) - Number(a === biomeAreas)),
);
byId('map').append(map);

function setLayer(id, isOn) {
  if (isOn) visible.add(id);
  else visible.delete(id);
  for (const part of LAYERS[id].parts) part.style.display = isOn ? '' : 'none';
  if (id !== 'continents') return;
  map.classList.toggle('show-continents', isOn);
  for (const node of continents.children) {
    node.setAttribute('tabindex', isOn ? '0' : '-1');
    node.setAttribute('aria-disabled', String(!isOn));
  }
}

byId('layers').append(
  ...Object.entries(LAYERS).map(([id, { label, colour, isOn }]) => {
    setLayer(id, isOn);
    return el(
      'button',
      {
        type: 'button',
        class: 'chip',
        'aria-pressed': String(isOn),
        onclick: ({ currentTarget }) => {
          const next = !visible.has(id);
          currentTarget.setAttribute('aria-pressed', String(next));
          setLayer(id, next);
        },
      },
      el('span', { class: 'key', style: `background:${colour}` }),
      label,
    );
  }),
);

// --- Moving around -------------------------------------------------------------------

/** The part of the world on screen. Its shape always matches the map's frame. */
const view = { x: 0, y: 0, width: WORLD.width, height: WORLD.height };
const frameShape = () => map.clientHeight / map.clientWidth || WORLD.height / WORLD.width;
/** The widest view that has no empty space above or below the map. */
const widest = () => Math.min(WORLD.width, WORLD.height / frameShape());

function draw() {
  view.width = Math.min(widest(), Math.max(WORLD.width / MAX_ZOOM / 2, view.width));
  view.height = view.width * frameShape();
  view.x = Math.min(WORLD.width - view.width, Math.max(0, view.x));
  view.y = Math.min(WORLD.height - view.height, Math.max(0, view.y));
  map.setAttribute('viewBox', `${view.x} ${view.y} ${view.width} ${view.height}`);
  const size = view.width / (map.clientWidth || WORLD.width);
  for (const { node, x, y } of fixedSize) node.setAttribute('transform', `translate(${x} ${y}) scale(${size})`);
  const isClose = size < 0.55;
  for (const { node } of fixedSize) node.classList.toggle('is-labelled', isClose);
  byId('zoom-out').disabled = view.width >= widest() - 0.5;
  byId('zoom-in').disabled = view.width <= WORLD.width / MAX_ZOOM / 2 + 0.5;
}

/** Zooms so that the point under `clientX, clientY` stays where it is. */
function zoom(factor, clientX, clientY) {
  const box = map.getBoundingClientRect();
  const fx = clientX === undefined ? 0.5 : (clientX - box.left) / box.width;
  const fy = clientY === undefined ? 0.5 : (clientY - box.top) / box.height;
  const x = view.x + view.width * fx;
  const y = view.y + view.height * fy;
  view.width = Math.min(widest(), Math.max(WORLD.width / MAX_ZOOM / 2, view.width / factor));
  view.height = view.width * frameShape();
  view.x = x - view.width * fx;
  view.y = y - view.height * fy;
  draw();
}

function pan(dx, dy) {
  view.x += dx;
  view.y += dy;
  draw();
}

const fingers = new Map();
map.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  if (fingers.size === 0) wasDragged = false;
  fingers.set(event.pointerId, { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY });
});
addEventListener('pointermove', (event) => {
  const finger = fingers.get(event.pointerId);
  if (!finger) return;
  if (!wasDragged) {
    if (fingers.size === 1 && Math.hypot(event.clientX - finger.startX, event.clientY - finger.startY) < 6) return;
    wasDragged = true;
    map.classList.add('is-dragging');
  }
  const unit = view.width / map.clientWidth;
  if (fingers.size === 2) {
    const other = [...fingers.values()].find((value) => value !== finger);
    const before = Math.hypot(finger.x - other.x, finger.y - other.y);
    const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
    if (before > 0 && after > 0) zoom(after / before, (event.clientX + other.x) / 2, (event.clientY + other.y) / 2);
  } else {
    pan((finger.x - event.clientX) * unit, (finger.y - event.clientY) * unit);
  }
  finger.x = event.clientX;
  finger.y = event.clientY;
});
for (const type of ['pointerup', 'pointercancel']) {
  addEventListener(type, (event) => {
    fingers.delete(event.pointerId);
    if (fingers.size === 0) map.classList.remove('is-dragging');
  });
}
map.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault();
    zoom(Math.exp(-event.deltaY * 0.0015), event.clientX, event.clientY);
  },
  { passive: false },
);
map.addEventListener('keydown', (event) => {
  const step = view.width / 8;
  const keys = {
    ArrowLeft: () => pan(-step, 0),
    ArrowRight: () => pan(step, 0),
    ArrowUp: () => pan(0, -step),
    ArrowDown: () => pan(0, step),
    '+': () => zoom(1.4),
    '=': () => zoom(1.4),
    '-': () => zoom(1 / 1.4),
  };
  if (!keys[event.key]) return;
  event.preventDefault();
  keys[event.key]();
});
byId('zoom-in').addEventListener('click', () => zoom(1.6));
byId('zoom-out').addEventListener('click', () => zoom(1 / 1.6));
byId('zoom-reset').addEventListener('click', () => {
  view.width = WORLD.width;
  view.x = (WORLD.width - widest()) / 2;
  view.y = 0;
  draw();
});
new ResizeObserver(draw).observe(map);
view.x = (WORLD.width - widest()) / 2;
draw();
card.append(el('h2', {}, 'Where to?'), el('p', {}, 'Tap a continent or a pin. Switch on more layers above the map to find habitats, capital cities and landmarks.'));

void startExplore({ slug: 'offline-atlas', title: 'Offline World Atlas' }).then((items) => {
  if (!items.some((item) => item.slug === 'world-atlas-pro')) return;
  byId('layers')?.after(
    el(
      'a',
      { class: 'pro-upgrade-link', href: '/apps/world-atlas-pro/' },
      'Want country borders, GDP, military stats & geo-games? Open World Atlas Pro →',
    ),
  );
});
