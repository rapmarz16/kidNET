import { byId, drawing, el, lookUp, pressOnly, startExplore } from '../../shared/kidnet-explore.js';
import { quiz, specimenCard } from '../../shared/museum.js';
import { CONSTELLATIONS, WORLDS } from './worlds.js';

/** Makes an SVG group work like a button, for a finger, a mouse or a keyboard. */
function svgButton(className, label, onPress, ...children) {
  return el(
    'g',
    {
      class: className,
      role: 'button',
      tabindex: '0',
      'aria-label': label,
      onclick: onPress,
      onkeydown: (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onPress();
      },
    },
    ...children,
  );
}

const twinkles = (count, width, height) =>
  Array.from({ length: count }, (_, i) => {
    const at = (seed, max) => (((Math.sin(seed * 91.7) * 9871.13) % 1 + 1) % 1 * max).toFixed(0);
    return `<circle cx="${at(i + 1, width)}" cy="${at(i + 50, height)}" r="${0.7 + (i % 3) * 0.5}" fill="#ffffff" opacity=".55"/>`;
  }).join('');

// --- Solar System --------------------------------------------------------------------

const VIEW = { width: 760, height: 480 };
/** Orbits are drawn tilted, so that all eight fit. */
const TILT = 0.62;

function worldArt({ r, colors: [main, dark], bands, ring, name }) {
  return (
    `<circle r="${r}" fill="${main}"/>` +
    (name === 'Earth' ? `<path d="M-7-6q6-5 9 0t-3 8-9-3zM3 5q5-3 6 1t-6 3z" fill="${dark}"/>` : '') +
    (bands ? `<path d="M${-r * 0.94} ${-r * 0.3}H${r * 0.94}M${-r * 0.94} ${r * 0.35}H${r * 0.94}" stroke="${dark}" stroke-width="${r * 0.2}"/>` : '') +
    (ring ? `<ellipse rx="${r * 1.8}" ry="${r * 0.45}" fill="none" stroke="#f6e3b4" stroke-width="4" transform="rotate(-14)"/>` : '')
  );
}

function scalePicture(world) {
  if (world.name === 'Earth') return drawing('<circle cx="80" cy="50" r="34" fill="#4a8fc4"/><path d="M56 34q18-14 28 0t-10 22-26-6zM88 60q14-8 16 2t-16 10z" fill="#5fae72"/>', '0 0 160 100', 'Earth');
  const biggest = Math.max(1, world.size);
  const radius = (size) => Math.max(0.5, (size / biggest) * 42);
  const big = radius(world.size);
  const small = radius(1);
  const y = 50;
  return drawing(
    `<circle cx="50" cy="${y}" r="${big}" fill="${world.colors[0]}"/><circle cx="${112 + small / 2}" cy="${y}" r="${small}" fill="#4a8fc4"/>` +
      `<text x="50" y="99" font-size="8" fill="#f4f1e4" text-anchor="middle">${world.name}</text><text x="${112 + small / 2}" y="99" font-size="8" fill="#f4f1e4" text-anchor="middle">Earth</text>`,
    '0 0 160 102',
    `${world.name} is ${world.size} times as wide as Earth`,
  );
}

function compare({ name, size }) {
  if (name === 'Earth') return 'Our measuring stick';
  return size >= 1 ? `${size} × Earth` : `${Math.round(size * 100)}% of Earth`;
}

const system = drawing(`${twinkles(70, VIEW.width, VIEW.height)}${WORLDS.slice(1)
  .map(({ orbit }) => `<ellipse cx="380" cy="240" rx="${orbit * 1.12}" ry="${orbit * TILT}" fill="none" stroke="#3e477d" stroke-width="1.5"/>`)
  .join('')}`, `0 0 ${VIEW.width} ${VIEW.height}`);
system.removeAttribute('aria-hidden');
system.setAttribute('role', 'group');
system.setAttribute('aria-label', 'The Sun and its eight planets');

const worldNodes = WORLDS.map((world, index) => {
  const art = el('g');
  art.innerHTML = worldArt(world);
  return svgButton(
    'world',
    world.name,
    () => visit(index),
    el('circle', { class: 'hit', r: Math.max(24, world.r + 6) }),
    art,
    el('circle', { class: 'ring-mark', r: world.r + 6 }),
    el('text', { y: world.r + 20 }, world.name),
  );
});
system.append(...worldNodes);
byId('orbits').append(system);

function visit(index) {
  worldNodes.forEach((node, i) => node.classList.toggle('is-chosen', i === index));
  const world = WORLDS[index];
  const card = specimenCard({ ...world, facts: [['Size', compare(world)], ...world.facts] });
  card.prepend(el('div', { class: 'specimen-art' }, scalePicture(world)));
  byId('planet').replaceChildren(card);
}

/** Inner planets really do go round faster, but everything here is sped up. */
let turn = 0;
function placeWorlds() {
  WORLDS.forEach(({ orbit, year }, i) => {
    const angle = orbit === 0 ? 0 : i * 2.4 + turn / Math.sqrt(year);
    const x = 380 + Math.cos(angle) * orbit * 1.12;
    const y = 240 + Math.sin(angle) * orbit * TILT;
    worldNodes[i].setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
  });
}

const spin = byId('spin');
let isMoving = !matchMedia('(prefers-reduced-motion: reduce)').matches;
let lastFrame = 0;
function frame(now) {
  if (!isMoving) return;
  // A page that was in the background carries on from where it was.
  turn += Math.min(100, now - lastFrame) * 0.0016;
  lastFrame = now;
  placeWorlds();
  requestAnimationFrame(frame);
}
function setMoving(value) {
  isMoving = value;
  spin.setAttribute('aria-pressed', String(value));
  lastFrame = performance.now();
  if (value) requestAnimationFrame(frame);
}
spin.addEventListener('click', () => setMoving(!isMoving));
placeWorlds();
setMoving(isMoving);
visit(3);

// --- Moon ----------------------------------------------------------------------------

const MONTH = 29.53;
const PHASES = [
  [1, 'New moon', 'The sunny side is facing away from us, so we can hardly see the Moon at all.'],
  [6.4, 'Waxing crescent', 'A thin slice of light, growing a little every night. Look for it just after sunset.'],
  [8.4, 'First quarter', 'Half of the face is lit. The Moon has gone a quarter of the way around Earth.'],
  [13.8, 'Waxing gibbous', 'More than half, and still growing. “Gibbous” is an old word for humped.'],
  [15.8, 'Full moon', 'We see the whole sunny side. It rises around sunset and stays up all night.'],
  [21.1, 'Waning gibbous', 'Now the light begins to shrink. This moon rises later every evening.'],
  [23.1, 'Last quarter', 'The other half is lit. Look for it in the morning sky.'],
  [28.5, 'Waning crescent', 'A last thin slice, just before sunrise.'],
  [Infinity, 'New moon', 'And we are back where we started. One trip takes about 29 and a half days.'],
];

function showMoon() {
  const day = Number(byId('moon-day').value);
  const phase = (day / MONTH) * 2 * Math.PI;
  const isWaxing = phase < Math.PI;
  // The edge of the shadow is half an ellipse, and its width follows the Moon's angle.
  const edge = Math.cos(phase) * 90;
  const limb = isWaxing ? 1 : 0;
  const bulge = (edge > 0) === isWaxing ? 0 : 1;
  const lit = `M100 10A90 90 0 0 ${limb} 100 190A${Math.abs(edge).toFixed(1)} 90 0 0 ${bulge} 100 10z`;
  const percent = Math.round(((1 - Math.cos(phase)) / 2) * 100);
  const [, name, text] = PHASES.find(([until]) => day < until);
  const craters =
    '<g fill="#cfc8b0"><circle cx="70" cy="62" r="19"/><circle cx="122" cy="52" r="12"/><circle cx="132" cy="96" r="21"/><circle cx="80" cy="112" r="11"/><circle cx="104" cy="152" r="13"/><circle cx="50" cy="100" r="8"/></g>';
  const picture = drawing(
    `<defs><clipPath id="lit"><path d="${lit}"/></clipPath></defs><circle cx="100" cy="100" r="90" fill="#2c3159"/><g clip-path="url(#lit)"><circle cx="100" cy="100" r="90" fill="#f4efd9"/>${craters}</g>`,
    '0 0 200 200',
    `${name}, ${percent}% lit`,
  );
  byId('moon-picture').replaceChildren(picture);
  byId('moon-name').textContent = `${name} (${percent}% lit)`;
  byId('moon-text').textContent = text;
  byId('moon-day').setAttribute('aria-valuetext', `Day ${day}, ${name}`);
}
byId('moon-day').addEventListener('input', showMoon);
showMoon();

// --- Constellations ------------------------------------------------------------------

function showConstellation({ name, nickname, text, stars, lines, term }) {
  pressOnly(starTabs, starTabs.find((tab) => tab.textContent === name));
  const sky = drawing(twinkles(90, 600, 400), '0 0 600 400');
  sky.removeAttribute('aria-hidden');
  sky.setAttribute('role', 'group');
  sky.setAttribute('aria-label', `The stars of ${name}`);
  const fact = el('p', {}, 'Tap a star to learn its name.');
  sky.append(
    el('g', { class: 'constellation-lines' }, ...lines.map(([a, b]) => el('line', { x1: stars[a][1], y1: stars[a][2], x2: stars[b][1], y2: stars[b][2] }))),
  );
  const nodes = stars.map(([star, x, y, r, fill, about]) => {
    const node = svgButton(
      'star',
      star,
      () => {
        for (const other of nodes) other.classList.toggle('is-chosen', other === node);
        fact.replaceChildren(el('strong', {}, `${star}. `), about);
      },
      el('circle', { class: 'hit', cx: x, cy: y, r: 26 }),
      el('circle', { cx: x, cy: y, r, fill }),
      el('circle', { class: 'ring-mark', cx: x, cy: y, r: r + 7 }),
    );
    return node;
  });
  sky.append(...nodes);
  byId('sky').replaceChildren(sky);
  byId('star-card').replaceChildren(el('h3', {}, name), el('p', { class: 'specimen-meaning' }, nickname), el('p', {}, text), fact, lookUp(term));
}

const starTabs = CONSTELLATIONS.map((constellation) =>
  el('button', { type: 'button', class: 'chip', onclick: () => showConstellation(constellation) }, constellation.name),
);
byId('star-tabs').append(...starTabs);
showConstellation(CONSTELLATIONS[0]);

byId('lines').addEventListener('click', ({ currentTarget }) => {
  const isOn = currentTarget.getAttribute('aria-pressed') !== 'true';
  currentTarget.setAttribute('aria-pressed', String(isOn));
  document.querySelector('.stars').classList.toggle('no-lines', !isOn);
});

// --- Tips and quiz -------------------------------------------------------------------

const TIPS = [
  ['Let your eyes get used to the dark', 'It takes about 20 minutes. Every bright screen starts the clock again.'],
  ['Use a red light', 'Cover a torch with red paper. Red light hardly spoils your night eyes.'],
  ['Pick a night without much Moon', 'A full moon is lovely, but it washes out the faint stars.'],
  ['Is it a planet?', 'Stars twinkle. Planets usually shine with a steady light.'],
  ['Get comfortable', 'Bring a blanket, a warm hat and a grown-up. Lie back and look up.'],
  ['Never look at the Sun', 'It can hurt your eyes for good, even through sunglasses.'],
];
byId('tips').append(...TIPS.map(([title, text]) => el('li', {}, el('h3', {}, title), el('p', {}, text))));

quiz(
  byId('quiz'),
  [
    { ask: 'Which is the biggest planet?', choices: ['Saturn', 'Jupiter', 'Earth'], answer: 'Jupiter', because: 'It is more than 11 times as wide as Earth.' },
    { ask: 'Where does moonlight come from?', choices: ['The Sun', 'Inside the Moon', 'Other stars'], answer: 'The Sun', because: 'The Moon is a rock that reflects sunlight.' },
    { ask: 'What are Saturn’s rings made of?', choices: ['Solid gold', 'Clouds', 'Ice and rock'], answer: 'Ice and rock', because: 'There are countless pieces, all circling the planet.' },
    { ask: 'Which planet is the hottest?', choices: ['Mercury', 'Venus', 'Mars'], answer: 'Venus', because: 'Mercury is closer to the Sun, but the clouds of Venus keep the heat in.' },
    { ask: 'Which stars point to the North Star?', choices: ['Two in the Big Dipper', 'Orion’s belt', 'The Southern Cross'], answer: 'Two in the Big Dipper', because: 'They are called Merak and Dubhe.' },
  ],
  { finished: 'You are a true backyard astronomer!' },
);

void startExplore({ slug: 'pocket-museum-space', title: 'Backyard Space Observatory' });
