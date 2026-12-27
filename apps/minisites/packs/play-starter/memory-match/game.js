import { createGame, el, shuffle } from '../shared/kidnet-play.js';

const PICTURES = [
  ['🦊', 'fox'], ['🐼', 'panda'], ['🐸', 'frog'], ['🦉', 'owl'], ['🐙', 'octopus'], ['🦋', 'butterfly'],
  ['🐢', 'turtle'], ['🦁', 'lion'], ['🐳', 'whale'], ['🐝', 'bee'], ['🦄', 'unicorn'], ['🐧', 'penguin'],
  ['🐘', 'elephant'], ['🦔', 'hedgehog'], ['🐞', 'ladybird'],
];
/** Columns and rows for each level. */
const LAYOUTS = [[4, 3], [4, 4], [6, 5]];
const LOOK_MS = 900;

let cards = [];
let open = [];
let found = 0;
let turns = 0;
let size = LAYOUTS[0];

const grid = el('div', { className: 'grid', role: 'group', 'aria-label': 'Cards' });

const game = createGame({
  title: 'Memory Match',
  how: 'Turn over two cards. If they match, they stay up. Can you find every pair?',
  levels: ['6 pairs', '8 pairs', '15 pairs'],
  start(level) {
    size = LAYOUTS[level];
    const pairs = (size[0] * size[1]) / 2;
    open = [];
    found = 0;
    turns = 0;
    grid.style.setProperty('--columns', size[0]);
    grid.style.setProperty('--rows', size[1]);
    const deck = shuffle(PICTURES).slice(0, pairs);
    cards = shuffle([...deck, ...deck]).map(([picture, name], index) => {
      const button = el('button', { type: 'button', onclick: () => turn(card) });
      const card = { picture, name, button, place: index + 1, isUp: false };
      face(card, false);
      return card;
    });
    grid.replaceChildren(...cards.map((card) => card.button));
    cards[0].button.focus({ preventScroll: true });
  },
});
game.stage.append(grid);

grid.addEventListener('keydown', (event) => {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -size[0], ArrowDown: size[0] }[event.key];
  if (!step) return;
  event.preventDefault();
  const from = cards.findIndex((card) => card.button === document.activeElement);
  cards[from + step]?.button.focus();
});

function face(card, isUp) {
  card.isUp = isUp;
  card.button.textContent = isUp ? card.picture : '';
  card.button.style.background = isUp ? '#fff' : '#2f9e8f';
  card.button.setAttribute('aria-label', `Card ${card.place}${isUp ? `: ${card.name}` : ''}`);
}

function turn(card) {
  if (!game.isPlaying() || card.isUp) return;
  // A quick player does not have to wait for the last pair to turn back.
  if (open.length === 2) hideOpen();
  face(card, true);
  open.push(card);
  if (open.length < 2) return;

  turns += 1;
  game.setInfo(`${turns} ${turns === 1 ? 'turn' : 'turns'}`);
  const [first, second] = open;
  if (first.name !== second.name) {
    const pair = open;
    setTimeout(() => open === pair && hideOpen(), LOOK_MS);
    return;
  }
  for (const each of open) each.button.style.background = '#cdeccf';
  open = [];
  found += 1;
  const pairs = cards.length / 2;
  game.setScore(found * 10);
  game.say(`You found the ${card.name} pair!`);
  if (found < pairs) return;
  // Most of the points are for finding the pairs, so a slow finish still feels good.
  const bonus = Math.max(0, pairs * 3 - turns) * 10;
  game.over({ score: pairs * 10 + bonus, message: `All ${pairs} pairs!`, meta: { turns } });
}

function hideOpen() {
  for (const card of open) face(card, false);
  open = [];
}
