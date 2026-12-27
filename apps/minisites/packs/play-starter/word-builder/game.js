import { createGame, el, shuffle } from '../shared/kidnet-play.js';

const WORDS = [
  ['cat 🐱', 'dog 🐶', 'sun ☀️', 'bus 🚌', 'egg 🥚', 'hat 🎩', 'bee 🐝', 'cow 🐮', 'key 🔑', 'pig 🐷', 'owl 🦉', 'ant 🐜', 'fox 🦊', 'cup 🥤', 'car 🚗', 'bat 🦇'],
  ['fish 🐟', 'frog 🐸', 'moon 🌙', 'star ⭐', 'tree 🌳', 'boat ⛵', 'cake 🎂', 'duck 🦆', 'apple 🍎', 'house 🏠', 'train 🚂', 'snail 🐌', 'robot 🤖', 'pizza 🍕', 'whale 🐳', 'crown 👑', 'grape 🍇', 'zebra 🦓'],
  ['rocket 🚀', 'castle 🏰', 'guitar 🎸', 'carrot 🥕', 'spider 🕷️', 'turtle 🐢', 'banana 🍌', 'rainbow 🌈', 'penguin 🐧', 'octopus 🐙', 'giraffe 🦒', 'mushroom 🍄', 'elephant 🐘', 'dinosaur 🦕', 'umbrella ☂️', 'butterfly 🦋', 'telescope 🔭'],
];
const ROUNDS = 8;

let words = [];
let round = 0;
let score = 0;
let level = 0;
let word = '';
let letters = [];
let placed = [];
let helped = 0;
let isDone = false;

const picture = el('p', { style: 'font-size: clamp(4rem, 18vmin, 8rem); line-height: 1.1' });
const slots = el('div', { className: 'row', 'aria-live': 'polite' });
const rack = el('div', { className: 'row', role: 'group', 'aria-label': 'Letters' });
const hint = el('button', { type: 'button', onclick: help }, '💡 Help me');
const undo = el('button', { type: 'button', onclick: takeBack }, '⌫ Take back');

const game = createGame({
  title: 'Word Builder',
  how: 'Look at the picture and tap the letters in the right order. You can type them, too.',
  levels: ['3 letters', '4–5 letters', 'Long words'],
  start(chosen) {
    level = chosen;
    words = shuffle(WORDS[level]).slice(0, ROUNDS);
    round = 0;
    score = 0;
    nextWord();
  },
});
game.stage.append(picture, slots, rack, el('div', { className: 'row' }, undo, hint));

const TILE = 'min-width: clamp(48px, 11vmin, 72px); min-height: clamp(56px, 12vmin, 80px); padding: 0; font-size: 1.8rem; text-transform: uppercase;';

function nextWord() {
  const [text, image] = words[round].split(' ');
  word = text;
  picture.textContent = image;
  letters = [...word];
  while (letters.join('') === word) letters = shuffle(letters);
  placed = [];
  helped = 0;
  isDone = false;
  round += 1;
  game.setInfo(`Word ${round} of ${words.length}`);
  draw();
}

function place(index) {
  if (!game.isPlaying() || isDone || placed.includes(index)) return;
  placed.push(index);
  check();
}

function takeBack() {
  if (!game.isPlaying() || isDone) return;
  placed.pop();
  draw();
}

/** Keeps the correct start and adds the next letter. */
function help() {
  if (!game.isPlaying() || isDone) return;
  let good = 0;
  while (good < placed.length && letters[placed[good]] === word[good]) good += 1;
  placed = placed.slice(0, good);
  helped += 1;
  placed.push(letters.findIndex((letter, index) => letter === word[good] && !placed.includes(index)));
  check();
}

function check() {
  draw();
  if (placed.length < word.length) return;
  if (placed.map((index) => letters[index]).join('') !== word) {
    game.say('Not quite. Take a letter back and try again.');
    return;
  }
  isDone = true;
  score += Math.max(1, word.length - helped) * 10;
  game.setScore(score);
  game.say(`Yes! ${word.toUpperCase()}`);
  draw();
  setTimeout(() => {
    if (round < words.length) nextWord();
    else game.over({ score, message: 'Super spelling!' });
  }, 1200);
}

function draw() {
  slots.replaceChildren(
    ...[...word].map((_, index) => {
      const letter = letters[placed[index]] ?? '';
      const background = isDone ? '#8fd3a8' : letter ? '#fff4e0' : '#fff';
      return el('span', { className: 'kn-button', style: `${TILE} border: 3px dashed var(--line); color: var(--ink); background: ${background}` }, letter);
    }),
  );
  rack.replaceChildren(
    ...letters.map((letter, index) =>
      el('button', { type: 'button', style: TILE, disabled: placed.includes(index) || isDone, onclick: () => place(index) }, letter),
    ),
  );
  undo.disabled = placed.length === 0 || isDone;
  hint.disabled = isDone;
}

addEventListener('keydown', (event) => {
  if (!game.isPlaying() || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === 'Backspace') return takeBack();
  const index = letters.findIndex((letter, at) => letter === event.key.toLowerCase() && !placed.includes(at));
  if (index >= 0) {
    // "P" is a letter here before it means pause.
    event.stopImmediatePropagation();
    place(index);
  }
}, { capture: true });
