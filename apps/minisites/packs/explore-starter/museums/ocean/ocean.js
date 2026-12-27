import { byId, drawing, el, openDialog, startExplore } from '../../shared/kidnet-explore.js';
import { quiz, specimenCard } from '../../shared/museum.js';
import { SUBMARINE, ZONES } from './creatures.js';

/** Average open-ocean water at some depths, in °C. Real places differ, most of all near the surface. */
const TEMPERATURES = [[0, 20], [200, 14], [1000, 5], [4000, 2], [10935, 2]];

function temperatureAt(depth) {
  const next = TEMPERATURES.findIndex(([d]) => d >= depth);
  if (next <= 0) return TEMPERATURES[0][1];
  const [d0, t0] = TEMPERATURES[next - 1];
  const [d1, t1] = TEMPERATURES[next];
  return t0 + ((depth - d0) / (d1 - d0)) * (t1 - t0);
}

const LIGHT = { sunlight: 'Bright', twilight: 'Dim blue', midnight: 'None', abyss: 'None', hadal: 'None' };

/** Each 10 m of water presses down about as much as all of the air above us. */
function feeling(depth) {
  const extra = Math.round(depth / 10);
  if (extra === 0) return 'Bobbing on the waves. Ready to dive?';
  return `The water presses on every fingernail-sized spot like ${(extra).toLocaleString('en')} kg.`;
}

// --- The sea -------------------------------------------------------------------------

/** The same specks every time, so the sea does not jump about. */
const speck = (seed) => ((Math.sin(seed * 127.1) * 43758.5453) % 1 + 1) % 1;

function scenery(id) {
  const specks = (count, colour, size) =>
    Array.from({ length: count }, (_, i) =>
      `<circle cx="${(speck(i + 1) * 1000).toFixed(0)}" cy="${(speck(i + 77) * 760).toFixed(0)}" r="${(size * (0.5 + speck(i + 9))).toFixed(1)}" fill="${colour}"/>`,
    ).join('');
  const weed = (x, height) =>
    `<path d="M${x} 760q-22-${height / 4} 0-${height / 2}t0-${height / 2}" fill="none" stroke="#1f6b52" stroke-width="13" stroke-linecap="round"/>`;
  return {
    sunlight:
      '<path d="M0 0h1000v22q-42 20-84 0t-84 0-84 0-84 0-84 0-84 0-84 0-84 0-84 0-84 0-84 0-76 0z" fill="#dff3f8"/>' +
      `<path d="M180 30L60 620h120L260 30zM520 30l-60 560h130l0-560zM800 30l90 520h90L870 30z" fill="#fff" opacity=".13"/>${weed(70, 190)}${weed(120, 130)}${weed(905, 210)}${weed(955, 150)}${specks(26, '#ffffff88', 4)}`,
    twilight: specks(40, '#cfe8f366', 3),
    midnight:
      `${specks(60, '#d6fbff66', 2.5)}<g fill="#33507a"><path d="M560 760v-70l60-34 230 10 74 40v54z"/><path d="M640 666v-60h26v62zM720 670v-70h26v70zM800 672v-50h26v52z"/></g><g fill="#0a2243"><circle cx="650" cy="712" r="6"/><circle cx="700" cy="714" r="6"/><circle cx="750" cy="716" r="6"/><circle cx="800" cy="718" r="6"/></g>`,
    abyss: `${specks(46, '#d6fbff44', 2.2)}<path d="M0 700q160-34 340-8t340-10 320 6v72H0z" fill="#2a2f3f"/><path d="M0 730q200-20 420 0t580-6v36H0z" fill="#3a3a44"/>`,
    hadal: `<path d="M0 0l150 130 40 220 90 190 60 220H0zM1000 0L850 150l-30 200-100 200-50 210h330z" fill="#02070f"/>${specks(30, '#d6fbff44', 2)}<path d="M300 760q190-40 400 0z" fill="#3a3a44"/>`,
  }[id];
}

const metres = (value) => `${value.toLocaleString('en')} m`;

const sections = ZONES.map((zone) => {
  const backdrop = drawing(scenery(zone.id), '0 0 1000 760');
  backdrop.setAttribute('preserveAspectRatio', 'none');
  return el(
    'section',
    { class: 'zone', 'data-zone': zone.id, 'aria-labelledby': `zone-${zone.id}` },
    el('div', { class: 'scenery' }, backdrop),
    el(
      'div',
      { class: 'zone-sign' },
      el('h2', { id: `zone-${zone.id}` }, zone.name),
      el('p', { class: 'zone-range' }, `${metres(zone.top)} to ${metres(zone.bottom)}`),
      el('p', {}, zone.sign),
    ),
    ...zone.creatures.map((creature) =>
      el(
        'button',
        {
          type: 'button',
          class: 'creature',
          style: `left:${creature.x}%;top:${creature.y}%`,
          onclick: () =>
            openDialog(
              `Found in the ${zone.name}`,
              specimenCard({ ...creature, facts: [['Depth', creature.depth], ...creature.facts] }),
            ),
        },
        drawing(creature.art, '0 0 160 100'),
        creature.name,
        el('span', { class: 'depth-label' }, creature.depth),
      ),
    ),
    zone.place && el('p', { class: 'place' }, zone.place),
  );
});
byId('sea').append(...sections);
byId('sub').append(drawing(SUBMARINE, '0 0 160 92'));

// --- The dials -----------------------------------------------------------------------

const dial = byId('dial');
/** The point on screen that counts as the submarine. It slides down so that both ends can be reached. */
function eyeLine(progress) {
  return innerHeight * (0.2 + progress * 0.7);
}

function seaProgress() {
  const { top, height } = byId('sea').getBoundingClientRect();
  // How far through the scroll we are, and then where the eye line falls at that point.
  const start = top + scrollY - eyeLine(0);
  const end = top + scrollY + height - eyeLine(1);
  return Math.min(1, Math.max(0, (scrollY - start) / (end - start)));
}

function showDepth(progress) {
  const position = progress * ZONES.length;
  const index = Math.min(ZONES.length - 1, Math.floor(position));
  const zone = ZONES[index];
  const depth = Math.round(zone.top + (position - index) * (zone.bottom - zone.top));
  byId('depth').textContent = metres(depth);
  byId('temperature').textContent = `${Math.round(temperatureAt(depth))} °C`;
  byId('pressure').textContent = `${Math.round(1 + depth / 10).toLocaleString('en')} × air`;
  byId('light').textContent = LIGHT[zone.id];
  byId('feels').textContent = feeling(depth);
  // Set only when it changes, because screen readers announce it.
  if (byId('zone').textContent !== zone.name) byId('zone').textContent = zone.name;
  dial.setAttribute('aria-valuetext', `${metres(depth)}, ${zone.name}`);
}

function onScroll() {
  const progress = seaProgress();
  if (document.activeElement !== dial || !dial.matches(':active')) dial.value = Math.round(progress * 1000);
  showDepth(progress);
}

dial.addEventListener('input', () => {
  const { top, height } = byId('sea').getBoundingClientRect();
  const start = top + scrollY - eyeLine(0);
  const end = top + scrollY + height - eyeLine(1);
  scrollTo({ top: start + (dial.value / 1000) * (end - start), behavior: 'instant' });
  showDepth(dial.value / 1000);
});
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', onScroll);
onScroll();

quiz(
  byId('quiz'),
  [
    { ask: 'Why do no plants grow in the Midnight Zone?', choices: ['There is no sunlight', 'It is too salty', 'Fish eat them all'], answer: 'There is no sunlight', because: 'Plants and seaweed need light to make their food.' },
    { ask: 'What makes the anglerfish’s lure glow?', choices: ['A tiny battery', 'Bacteria', 'Moonlight'], answer: 'Bacteria', because: 'They get a safe home, and the fish gets a lamp.' },
    { ask: 'What happens to the pressure as you dive deeper?', choices: ['It gets lower', 'It stays the same', 'It gets higher'], answer: 'It gets higher', because: 'More water above you means more weight pressing down.' },
    { ask: 'Which of these animals must come up to breathe?', choices: ['Sperm whale', 'Snailfish', 'Moon jelly'], answer: 'Sperm whale', because: 'Whales are mammals with lungs, like us.' },
    { ask: 'Where is the deepest place in the sea?', choices: ['Loch Ness', 'The Mariana Trench', 'The Red Sea'], answer: 'The Mariana Trench', because: 'Its deepest point is called Challenger Deep.' },
  ],
  { finished: 'Welcome back to the surface, Captain!' },
);

void startExplore({ slug: 'pocket-museum-ocean', title: 'Deep Ocean Trench' });
