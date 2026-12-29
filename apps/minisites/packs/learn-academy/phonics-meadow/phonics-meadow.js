import { academy } from '../shared/kidnet-learn.js';
import { ink, paper, gold, aqua, coral, near, tau } from '../shared/craft2d.js';
import { tone, speak } from '../shared/audio.js';

const words = ['cat', 'sun', 'bug', 'hat', 'cup', 'fox', 'nest', 'lamp', 'tent', 'milk'];
const sounds = {
  a: 'a as in apple',
  e: 'e as in egg',
  i: 'i as in igloo',
  o: 'o as in ox',
  u: 'u as in up',
  r: 'r as in rabbit',
  c: 'k as in cat',
  s: 'sss',
  m: 'mmm',
  f: 'fff',
  n: 'nnn',
  x: 'ks',
};
let word, letters, built, bob;
const stone = (i) => 480 + (i - (letters.length - 1) / 2) * 144;
function listen(u) {
  speak(word);
  bob = 1;
  u.say(word.split('').join(' · ') + '   →   ' + word);
}
function tap(u, l) {
  if (u.won) return listen(u);
  tone(360 + 70 * built.length);
  speak(sounds[l] ?? l + ' as in ' + words.find((w) => w.includes(l)));
  if (!u.free && word[built.length] !== l) {
    u.say('Find  ' + word[built.length] + '  next');
    return;
  }
  built += l;
  bob = 1;
  u.d.burst(480 + (built.length - (word.length + 1) / 2) * 100, 224, 10);
  if (built === word) {
    speak(word);
    u.win('✿  ' + word + '!');
  } else if (built.length === word.length) speak(built);
  if (u.free && built.length === word.length) u.say('Tap to start a new word.');
}
academy({
  count: words.length,
  start(u) {
    word = words[u.level];
    built = '';
    bob = 0;
    letters = [...new Set(word + 'r')].reverse();
    u.task(
      u.free ? 'Make a word' : 'Grow  “' + word + '”',
      ['Tap the picture.', 'Start with ' + word[0], word.split('').join(' → ')],
      'Tap a sound.',
    );
    u.button('Hear', () => listen(u));
    for (const l of letters)
      u.button(l, () => {
        if (u.free && built.length === word.length) built = '';
        tap(u, l);
      });
    u.button('↶', () => {
      if (!u.won) built = built.slice(0, -1);
    });
  },
  press(u, x, y) {
    if (y < 265) return listen(u);
    letters.forEach((l, i) => {
      if (near(x, y, stone(i), 338, 68)) {
        if (u.free && built.length === word.length) built = '';
        tap(u, l);
      }
    });
  },
  draw({ d }, t, dt) {
    bob = Math.max(0, bob - dt * 2);
    const { oval, dot, text, turn, rect, animal, line, path, eyes } = d;
    oval(480, 198, 104, 12, '#39734f55');
    turn(480, 126 + Math.sin(t * 3) * 5 - 18 * Math.sin(bob * Math.PI), Math.sin(t) * 0.05, () => {
      switch (word) {
        case 'cat':
        case 'fox':
          animal(word, 0, 0, 1.24);
          break;
        case 'sun':
          for (let j = 0; j < 12; j++) turn(0, 0, (j * tau) / 12, () => line(0, -71, 0, -89, gold, 11));
          dot(0, 0, 61, gold);
          eyes(0, 0);
          break;
        case 'bug':
          oval(-37, -24, 34, 59, paper);
          oval(37, -24, 34, 59, paper);
          dot(0, 0, 56, coral);
          eyes(0, -8);
          break;
        case 'hat':
          rect(-58, -70, 116, 94, 24, ink);
          rect(-58, -20, 116, 30, 0, coral);
          rect(-95, 8, 190, 26, 13, ink);
          break;
        case 'cup':
          dot(60, -4, 33, null, paper, 17);
          rect(-62, -43, 123, 102, 31, paper);
          oval(0, -36, 61, 14, '#925235');
          eyes(0, 3);
          break;
        case 'nest':
          for (let j = -1; j < 2; j++) oval(j * 38, -19, 23, 34, paper);
          for (let j = 0; j < 5; j++) oval(0, j * 12, 92 - j * 8, 14, j % 2 ? '#844e30' : '#bf864a');
          break;
        case 'tent':
          path([-112, 58, -38, -67, 39, -67, 113, 58], coral);
          path([-93, 58, -38, -43, 18, 58], ink);
          break;
        case 'lamp':
          line(0, 53, 0, -28, ink, 14);
          oval(0, 56, 45, 8, ink);
          dot(0, -4, 27, gold);
          path([-45, -78, 45, -78, 78, 0, -78, 0], coral);
          break;
        case 'milk':
          rect(-40, -53, 80, 117, 12, paper);
          rect(-28, -73, 56, 26, 9, ink);
          rect(-40, -14, 80, 48, 0, aqua);
          text('milk', 0, 9, 25);
      }
    });
    for (let i = 0; i < word.length; i++) {
      const x = 480 + (i - (word.length - 1) / 2) * 100;
      rect(x - 39, 198, 78, 74, 21, built[i] ? aqua : paper, ink, 3);
      text(built[i] ?? '·', x, 230, 51);
      if (built[i]) d.flower(150 + i * 35, 240 - (i % 2) * 52, 1.3);
    }
    letters.forEach((l, i) => {
      const x = stone(i);
      oval(x, 354, 66, 54, '#89694c');
      oval(x, 338, 66, 54, paper, '#e3c693', 4);
      text(l, x, 332, 58);
    });
  },
});
