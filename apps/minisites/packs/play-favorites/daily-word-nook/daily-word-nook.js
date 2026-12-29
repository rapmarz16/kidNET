import { mountSession, node, button } from '../shared/kidnet-play.js';
import * as audio from '../shared/audio.js';

const WORDS = {
  4: [
    ['BEAR', 'A big furry woodland animal that loves berries and honey.'],
    ['FROG', 'A green jumper that croaks beside a pond.'],
    ['STAR', 'A bright glowing ball shining in the night sky.'],
    ['MOON', 'Earth’s rocky neighbor that lights up the night.'],
    ['LEAF', 'The green solar panel growing on a tree branch.'],
    ['CAKE', 'A sweet frosted treat served at birthdays.'],
    ['KITE', 'A colorful diamond toy that dances in the wind.'],
    ['BOAT', 'A vessel that floats and glides across water.'],
    ['RAIN', 'Drops of water falling from gray sky clouds.'],
    ['SNOW', 'Fluffy frozen white crystals falling in winter.'],
    ['BIRD', 'A feathered animal that builds nests and sings.'],
    ['FISH', 'A scaly swimmer with fins and gills.'],
    ['NEST', 'A cozy woven home for baby chicks.'],
    ['SEED', 'A tiny plant package waiting for soil and water.'],
    ['DRUM', 'A musical instrument you tap to make a beat.'],
    ['BOOK', 'Pages bound together full of stories or facts.'],
    ['PEAR', 'A sweet green or yellow orchard fruit.'],
    ['PLUM', 'A juicy purple summer stone fruit.'],
    ['WOLF', 'A wild cousin of dogs that howls in packs.'],
    ['DEER', 'A swift forest animal with graceful antlers.'],
    ['CRAB', 'A beach critter that walks sideways with claws.'],
    ['SEAL', 'A playful ocean swimmer with whiskers and flippers.'],
    ['WAVE', 'A rolling crest of water on the sea.'],
    ['SAND', 'Tiny golden grains covering a sunny beach.'],
    ['POND', 'A calm little home for ducks and lily pads.'],
    ['GLOW', 'A soft steady light like a firefly’s tail.'],
    ['SHIP', 'A large sailing vessel that crosses oceans.'],
    ['JUMP', 'To spring up high off both feet.'],
  ],
  5: [
    ['ACORN', 'The little nut with a cap that grows into an oak tree.'],
    ['APPLE', 'A crisp red or green orchard fruit.'],
    ['CLOUD', 'A fluffy collection of tiny water droplets in the sky.'],
    ['CORAL', 'Colorful underwater reef homes built by tiny sea animals.'],
    ['CRANE', 'Either a tall graceful wading bird or a tall building machine.'],
    ['EARTH', 'Our blue-and-green home planet orbiting the Sun.'],
    ['FLUTE', 'A bright woodwind instrument played by blowing across a hole.'],
    ['FROST', 'Sparkling morning ice crystals painted on cold grass.'],
    ['GRAPE', 'A small round fruit that grows in bunches on vines.'],
    ['HONEY', 'Sweet golden nectar made by busy bees.'],
    ['IGLOO', 'A cozy dome shelter crafted from blocks of packed snow.'],
    ['LEMON', 'A bright yellow citrus fruit with a tangy zip.'],
    ['LIGHT', 'The fastest traveler in the universe—it fills our daytime sky.'],
    ['MAPLE', 'A tree famous for star-shaped autumn leaves and sweet syrup.'],
    ['MELON', 'A big juicy summer fruit like cantaloupe or watermelon.'],
    ['MUSIC', 'Melodies and rhythms woven together for our ears.'],
    ['OCEAN', 'A vast saltwater sea covering most of our planet.'],
    ['ORBIT', 'The curved path a moon or planet follows around another world.'],
    ['OTTER', 'A playful river mammal that floats on its back.'],
    ['PANDA', 'A gentle black-and-white bear that munches bamboo.'],
    ['PEACH', 'A fuzzy sweet orchard fruit with a bumpy pit.'],
    ['PIANO', 'A grand keyboard instrument with 88 black and white keys.'],
    ['PLANT', 'A living green grower that turns sunlight into food.'],
    ['PRISM', 'A glass triangle that splits white light into a rainbow.'],
    ['QUILT', 'A warm patchwork blanket stitched with care.'],
    ['RIVER', 'Flowing fresh water winding down toward the sea.'],
    ['ROBIN', 'A cheerful red-breasted songbird of spring.'],
    ['ROBOT', 'A programmable machine that can explore Mars or build cars.'],
    ['SHARK', 'A sleek ocean swimmer with cartilage instead of bones.'],
    ['SNAIL', 'A slow garden traveler carrying its spiral home on its back.'],
    ['SOLAR', 'Anything powered by or connected to our Sun.'],
    ['SPARK', 'A tiny bright flash of light or a clever new idea.'],
    ['STEAM', 'Warm misty vapor rising from boiling water.'],
    ['STORM', 'Rain, thunder, and gusty winds rolling across the sky.'],
    ['TIGER', 'A striped big cat that loves to swim.'],
    ['TRAIN', 'Connected cars gliding along gleaming steel rails.'],
    ['WHALE', 'The largest mammal ever to swim Earth’s oceans.'],
    ['ZEBRA', 'A swift savanna grazer wearing bold black-and-white stripes.'],
  ],
  6: [
    ['ALPACA', 'A fluffy mountain cousin of the llama with super-soft wool.'],
    ['AURORA', 'Glowing ribbons of northern lights dancing in the polar sky.'],
    ['BADGER', 'A burrowing woodland animal with bold white stripes on its face.'],
    ['BANANA', 'A curved yellow tropical fruit packed with potassium.'],
    ['BEETLE', 'A six-legged insect protected by shiny armored wing covers.'],
    ['BRIDGE', 'An engineered span carrying people or trains over a canyon.'],
    ['CACTUS', 'A prickly desert plant that stores precious rainwater inside.'],
    ['CASTLE', 'A stone fortress with towers, courtyards, and drawbridges.'],
    ['COMETS', 'Dusty ice travelers that grow bright tails near the Sun.'],
    ['DESERT', 'A dry sandy or rocky biome with very little rainfall.'],
    ['FOSSIL', 'Ancient footprints or bones turned to stone over millions of years.'],
    ['GALAXY', 'A giant island of billions of stars swirling through space.'],
    ['GARDEN', 'A tended patch of soil blooming with veggies and flowers.'],
    ['GIRAFF', 'Oops—skip'],
    ['GLIDER', 'A sleek engineless aircraft riding warm rising air currents.'],
    ['IGUANA', 'A leafy-green tropical lizard with a spiky crest.'],
    ['ISLAND', 'A piece of land surrounded on all sides by water.'],
    ['JUNGLE', 'A dense warm rainforest bursting with birds and vines.'],
    ['MAGNET', 'An object with north and south poles that pulls iron closer.'],
    ['NEBULA', 'A giant colorful cloud of cosmic dust where new stars are born.'],
    ['ORCHID', 'An intricate tropical flower with symmetrical petals.'],
    ['PLANET', 'A round world orbiting a star, like Mars or Jupiter.'],
    ['PUZZLE', 'A playful brain teaser solved by spotting clever patterns.'],
    ['QUARTZ', 'One of the most common sparkling crystals on Earth.'],
    ['RABBIT', 'A long-eared meadow hopper with a cotton-puff tail.'],
    ['ROCKET', 'A towering spacecraft launched skyward on bright flames.'],
    ['SATURN', 'The golden gas giant encircled by shimmering icy rings.'],
    ['TURTLE', 'A slow reptile carrying a sturdy protective shell.'],
    ['VIOLIN', 'A four-stringed wooden instrument played with a bow.'],
    ['WAFFLE', 'A crisp golden breakfast cake baked in a grid iron.'],
  ].filter(([w]) => w.length === 6 && w !== 'GIRAFF'),
};

const CONNECTIONS_BOARDS = [
  {
    title: 'Board 1 · Everyday Wonders',
    groups: [
      { name: 'Solar System Planets', color: '#ffe28a', words: ['MARS', 'VENUS', 'SATURN', 'EARTH'] },
      { name: 'Woodland Critters', color: '#89f0cf', words: ['FOX', 'OTTER', 'OWL', 'BADGER'] },
      { name: 'Musical Instruments', color: '#9ed6ff', words: ['VIOLIN', 'FLUTE', 'DRUM', 'HARP'] },
      { name: 'Things With Rings', color: '#d7b3ff', words: ['TREE TRUNK', 'BELL', 'OLYMPICS', 'KEYCHAIN'] },
    ],
  },
  {
    title: 'Board 2 · Nature & Kitchen',
    groups: [
      { name: 'Orchard Fruits', color: '#ffe28a', words: ['APPLE', 'PEAR', 'PEACH', 'PLUM'] },
      { name: 'Baking Essentials', color: '#89f0cf', words: ['FLOUR', 'SUGAR', 'BUTTER', 'YEAST'] },
      { name: 'Types of Weather', color: '#9ed6ff', words: ['HAIL', 'BREEZE', 'DRIZZLE', 'FROST'] },
      { name: 'Things That Melt', color: '#d7b3ff', words: ['GLACIER', 'CRAYON', 'CHEESE', 'ICICLE'] },
    ],
  },
  {
    title: 'Board 3 · Explorers & Sea',
    groups: [
      { name: 'Ocean Creatures', color: '#ffe28a', words: ['DOLPHIN', 'NARWHAL', 'OCTOPUS', 'TURTLE'] },
      { name: 'Camping Gear', color: '#89f0cf', words: ['TENT', 'COMPASS', 'LANTERN', 'CANTEEN'] },
      { name: 'Classic Board Games', color: '#9ed6ff', words: ['CHESS', 'CHECKERS', 'REVERSI', 'MANCALA'] },
      { name: 'Things With Scales', color: '#d7b3ff', words: ['DRAGON', 'PIANO', 'MAP', 'FISH'] },
    ],
  },
  {
    title: 'Board 4 · Science & Dinosaurs',
    groups: [
      { name: 'Dinosaurs', color: '#ffe28a', words: ['T-REX', 'STEGOSAURUS', 'TRICERATOPS', 'VELOCIRAPTOR'] },
      { name: 'States of Matter', color: '#89f0cf', words: ['SOLID', 'LIQUID', 'GAS', 'PLASMA'] },
      { name: 'Art Supplies', color: '#9ed6ff', words: ['EASEL', 'PASTEL', 'WATERCOLOR', 'CLAY'] },
      { name: 'Words Before "Star"', color: '#d7b3ff', words: ['SEA', 'SHOOTING', 'NORTH', 'SUPER'] },
    ],
  },
  {
    title: 'Board 5 · Adventure & Sports',
    groups: [
      { name: 'Ball Sports', color: '#ffe28a', words: ['SOCCER', 'TENNIS', 'BASKETBALL', 'GOLF'] },
      { name: 'Ways to Travel', color: '#89f0cf', words: ['TRAIN', 'BICYCLE', 'FERRY', 'GLIDER'] },
      { name: 'Parts of a Book', color: '#9ed6ff', words: ['COVER', 'CHAPTER', 'INDEX', 'SPINE'] },
      { name: 'Things With Wings', color: '#d7b3ff', words: ['DRAGONFLY', 'PENGUIN', 'AIRPLANE', 'STAGE'] },
    ],
  },
  {
    title: 'Board 6 · Cozy Home & Garden',
    groups: [
      { name: 'Garden Flowers', color: '#ffe28a', words: ['DAISY', 'TULIP', 'SUNFLOWER', 'LILAC'] },
      { name: 'Breakfast Favorites', color: '#89f0cf', words: ['WAFFLE', 'PANCAKE', 'OATMEAL', 'MUFFIN'] },
      { name: 'Geometric Shapes', color: '#9ed6ff', words: ['HEXAGON', 'PRISM', 'RHOMBUS', 'OVAL'] },
      { name: 'Things You Fold', color: '#d7b3ff', words: ['ORIGAMI', 'BLANKET', 'PAPER PLANE', 'MAP'] },
    ],
  },
];

function daySeed() {
  const now = new Date();
  return now.getFullYear() * 1000 + (now.getMonth() + 1) * 40 + now.getDate();
}

const main = node('main', '', 'wide');
const hud = node('div', '', 'hud');
const title = node('h1', 'Daily Word Nook');
const modeTabs = node('div', '', 'tabs');
const wordModeBtn = button(modeTabs, 'Word Guess', () => setMode('word'));
const connModeBtn = button(modeTabs, 'Category Sort', () => setMode('conn'));
hud.append(title, modeTabs);

const wrap = node('div', '', 'nook-wrap');
const boardCard = node('section', '', 'card board-card');
const side = node('aside');
const statusEl = node('div', '', 'status');
const controlsBox = node('div', '', 'row');
const extraBox = node('div', '', 'row');
const bestEl = node('div', '', 'best');
side.append(controlsBox, extraBox, statusEl, bestEl);
wrap.append(boardCard, side);
main.append(hud, wrap);

const live = mountSession(main, bestEl);

let mode = 'word';
let wordLen = 5;
let isDaily = true;
let secret = '';
let secretClue = '';
let guesses = [];
let currentGuess = '';
let wordDone = false;
let streak = 0;

// Category Sort state
let connIndex = daySeed() % CONNECTIONS_BOARDS.length;
let remainingTiles = [];
let solvedGroups = [];
let pickedTiles = [];
let mistakesLeft = 5;
let connDone = false;

function startWordPuzzle(daily = isDaily, len = wordLen) {
  isDaily = daily;
  wordLen = len;
  const list = WORDS[wordLen];
  const idx = daily ? (daySeed() + wordLen * 7) % list.length : Math.floor(Math.random() * list.length);
  [secret, secretClue] = list[idx];
  guesses = [];
  currentGuess = '';
  wordDone = false;
  statusEl.textContent = `${daily ? 'Daily' : 'Practice'} ${wordLen}-letter Word Guess! Type or tap letters below.`;
  render();
}

function evaluateGuess(guess, target) {
  const res = Array(target.length).fill('miss');
  const pool = target.split('');
  for (let i = 0; i < target.length; i++) {
    if (guess[i] === target[i]) {
      res[i] = 'hit';
      pool[i] = null;
    }
  }
  for (let i = 0; i < target.length; i++) {
    if (res[i] === 'hit') continue;
    const idx = pool.indexOf(guess[i]);
    if (idx !== -1) {
      res[i] = 'near';
      pool[idx] = null;
    }
  }
  return res;
}

function submitWordGuess() {
  if (wordDone) return;
  if (currentGuess.length !== wordLen) {
    audio.errorBuzz();
    statusEl.textContent = `Enter all ${wordLen} letters before checking!`;
    return;
  }
  const states = evaluateGuess(currentGuess, secret);
  guesses.push({ word: currentGuess, states });
  const won = currentGuess === secret;
  currentGuess = '';

  if (won) {
    wordDone = true;
    streak += 1;
    const pts = (7 - guesses.length) * 35 + wordLen * 15;
    audio.fanfare();
    statusEl.textContent = `Brilliant! You found ${secret} in ${guesses.length} ${guesses.length === 1 ? 'try' : 'tries'}! (${secretClue})`;
    live.submit(pts + streak * 10, `Word ${wordLen} · ${guesses.length} tries`);
  } else if (guesses.length >= 6) {
    wordDone = true;
    streak = 0;
    audio.errorBuzz();
    statusEl.textContent = `Good effort! The word was ${secret} — ${secretClue}`;
  } else {
    audio.pop(66, 1.2);
    statusEl.textContent = `Green = right spot · Gold = in the word, different spot. ${6 - guesses.length} tries left.`;
  }
  render();
}

function typeLetter(ch) {
  if (mode !== 'word' || wordDone || live.resting()) return;
  if (ch === 'BACK') {
    currentGuess = currentGuess.slice(0, -1);
    render();
  } else if (ch === 'ENTER') {
    submitWordGuess();
  } else if (/^[A-Z]$/.test(ch) && currentGuess.length < wordLen) {
    currentGuess += ch;
    audio.note(68, 0.06, audio.clock(), 0.14, 'triangle');
    render();
  }
}

function startConnBoard(index = connIndex) {
  connIndex = ((index % CONNECTIONS_BOARDS.length) + CONNECTIONS_BOARDS.length) % CONNECTIONS_BOARDS.length;
  const board = CONNECTIONS_BOARDS[connIndex];
  solvedGroups = [];
  pickedTiles = [];
  mistakesLeft = 5;
  connDone = false;
  remainingTiles = board.groups.flatMap((g, gi) => g.words.map((w) => ({ word: w, group: gi })));
  shuffleTiles();
  statusEl.textContent = `${board.title}: Pick 4 related words and tap Check Group!`;
  render();
}

function shuffleTiles() {
  for (let i = remainingTiles.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [remainingTiles[i], remainingTiles[j]] = [remainingTiles[j], remainingTiles[i]];
  }
}

function checkConnGroup() {
  if (connDone || pickedTiles.length !== 4) return;
  const board = CONNECTIONS_BOARDS[connIndex];
  const counts = new Map();
  for (const word of pickedTiles) {
    const item = remainingTiles.find((t) => t.word === word);
    if (!item) continue;
    counts.set(item.group, (counts.get(item.group) ?? 0) + 1);
  }
  let matchedGroup = -1;
  let maxCount = 0;
  for (const [g, c] of counts.entries()) {
    if (c > maxCount) {
      maxCount = c;
      matchedGroup = g;
    }
  }
  if (maxCount === 4) {
    solvedGroups.push(board.groups[matchedGroup]);
    remainingTiles = remainingTiles.filter((t) => t.group !== matchedGroup);
    pickedTiles = [];
    audio.flourish();
    if (remainingTiles.length === 0) {
      connDone = true;
      const pts = 180 + mistakesLeft * 30;
      audio.fanfare();
      statusEl.textContent = `All 4 categories sorted with ${mistakesLeft} tries to spare! (+${pts} pts)`;
      live.submit(pts, board.title);
    } else {
      statusEl.textContent = `Found: ${board.groups[matchedGroup].name}!`;
    }
  } else {
    mistakesLeft = Math.max(0, mistakesLeft - 1);
    audio.errorBuzz();
    if (mistakesLeft === 0) {
      connDone = true;
      for (let gi = 0; gi < board.groups.length; gi++) {
        if (!solvedGroups.includes(board.groups[gi])) solvedGroups.push(board.groups[gi]);
      }
      remainingTiles = [];
      pickedTiles = [];
      statusEl.textContent = 'Out of tries—here are all four groups! Try the next board!';
    } else {
      statusEl.textContent =
        maxCount === 3
          ? `So close—three of those belong together! (${mistakesLeft} tries left)`
          : `Not quite a matching set yet. (${mistakesLeft} tries left)`;
    }
  }
  render();
}

function renderWordBoard() {
  boardCard.replaceChildren();
  const grid = node('div', '', 'word-grid');
  for (let r = 0; r < 6; r++) {
    const row = node('div', '', 'word-row');
    row.style.gridTemplateColumns = `repeat(${wordLen}, auto)`;
    const g = guesses[r];
    for (let c = 0; c < wordLen; c++) {
      let ch = '';
      let cls = 'tile';
      if (g) {
        ch = g.word[c] ?? '';
        cls += ' ' + g.states[c];
      } else if (r === guesses.length) {
        ch = currentGuess[c] ?? '';
        if (ch) cls += ' filled';
      }
      row.append(node('div', ch, cls));
    }
    grid.append(row);
  }

  // Letter statuses for keyboard
  const keyRank = new Map();
  const rank = { miss: 1, near: 2, hit: 3 };
  for (const g of guesses) {
    for (let i = 0; i < g.word.length; i++) {
      const ch = g.word[i];
      const st = g.states[i];
      if ((rank[st] ?? 0) > (rank[keyRank.get(ch)] ?? 0)) keyRank.set(ch, st);
    }
  }

  const kb = node('div', '', 'kb');
  const rows = [
    ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
    ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
    ['ENTER', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', 'BACK'],
  ];
  for (const keys of rows) {
    const rEl = node('div', '', 'kb-row');
    for (const k of keys) {
      const cls = ['kb-key', k.length > 1 ? 'wide' : '', keyRank.get(k) ?? ''].filter(Boolean).join(' ');
      button(rEl, k === 'BACK' ? '⌫' : k === 'ENTER' ? 'Check' : k, () => typeLetter(k), cls);
    }
    kb.append(rEl);
  }
  boardCard.append(grid, kb);

  controlsBox.replaceChildren();
  for (const len of [4, 5, 6]) {
    const lbl = len === 4 ? 'Junior (4)' : len === 5 ? 'Classic (5)' : 'Master (6)';
    const b = button(controlsBox, lbl, () => startWordPuzzle(isDaily, len));
    b.setAttribute('aria-pressed', String(wordLen === len));
  }

  extraBox.replaceChildren();
  const dailyBtn = button(extraBox, 'Daily Puzzle', () => startWordPuzzle(true, wordLen));
  dailyBtn.setAttribute('aria-pressed', String(isDaily));
  button(extraBox, 'New Random Word', () => startWordPuzzle(false, wordLen), 'primary');
  button(extraBox, '💡 Clue', () => {
    audio.chime(74);
    statusEl.textContent = `Clue: ${secretClue}`;
  });
}

function renderConnBoard() {
  boardCard.replaceChildren();
  const board = CONNECTIONS_BOARDS[connIndex];
  boardCard.append(node('h2', `${board.title}  ·  Tries left: ${mistakesLeft}`));

  if (solvedGroups.length > 0) {
    const solvedWrap = node('div', '', 'conn-solved');
    for (const g of solvedGroups) {
      const ban = node('div', '', 'conn-banner');
      ban.style.background = g.color;
      ban.append(node('div', g.name), node('p', g.words.join(' · ')));
      solvedWrap.append(ban);
    }
    boardCard.append(solvedWrap);
  }

  if (remainingTiles.length > 0) {
    const grid = node('div', '', 'conn-grid');
    for (const item of remainingTiles) {
      const isPicked = pickedTiles.includes(item.word);
      const b = button(
        grid,
        item.word,
        () => {
          if (connDone) return;
          if (isPicked) {
            pickedTiles = pickedTiles.filter((w) => w !== item.word);
          } else if (pickedTiles.length < 4) {
            pickedTiles.push(item.word);
            audio.note(70, 0.06, audio.clock(), 0.14, 'triangle');
          }
          render();
        },
        isPicked ? 'conn-tile picked' : 'conn-tile',
      );
      b.setAttribute('aria-pressed', String(isPicked));
    }
    boardCard.append(grid);
  }

  controlsBox.replaceChildren();
  const checkBtn = button(controlsBox, `Check Group (${pickedTiles.length}/4)`, () => checkConnGroup(), 'primary');
  checkBtn.disabled = connDone || pickedTiles.length !== 4;
  button(controlsBox, 'Shuffle', () => {
    shuffleTiles();
    render();
  });
  button(controlsBox, 'Clear Pick', () => {
    pickedTiles = [];
    render();
  });

  extraBox.replaceChildren();
  button(extraBox, '‹ Prev Board', () => startConnBoard(connIndex - 1));
  button(extraBox, 'Next Board ›', () => startConnBoard(connIndex + 1), 'primary');
}

function render() {
  wordModeBtn.setAttribute('aria-pressed', String(mode === 'word'));
  connModeBtn.setAttribute('aria-pressed', String(mode === 'conn'));
  if (mode === 'word') renderWordBoard();
  else renderConnBoard();
}

function setMode(nextMode) {
  mode = nextMode;
  if (mode === 'word' && !secret) startWordPuzzle(true, 5);
  else if (mode === 'conn' && remainingTiles.length === 0 && solvedGroups.length === 0) startConnBoard(connIndex);
  else render();
}

window.addEventListener('keydown', (e) => {
  if (mode !== 'word' || wordDone || live.resting() || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Backspace') {
    typeLetter('BACK');
    e.preventDefault();
  } else if (e.key === 'Enter' && !e.target?.matches?.('button,a')) {
    typeLetter('ENTER');
    e.preventDefault();
  } else if (/^[a-zA-Z]$/.test(e.key)) {
    typeLetter(e.key.toUpperCase());
  }
});

startWordPuzzle(true, 5);
