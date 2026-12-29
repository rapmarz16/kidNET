import { academy } from '../shared/kidnet-learn.js';
import { paper, ink, gold, coral, aqua } from '../shared/craft2d.js';
import { tone } from '../shared/audio.js';

const cards = [
  ['un', 'kind', '', 'not kind'],
  ['re', 'play', '', 'play again'],
  ['pre', 'heat', '', 'heat in advance'],
  ['mis', 'read', '', 'read incorrectly'],
  ['dis', 'agree', '', 'have a different opinion'],
  ['', 'help', 'ful', 'ready to give help'],
  ['', 'fear', 'less', 'without fear'],
  ['', 'wash', 'able', 'can be washed'],
  ['', 'act', 'ion', 'the process of doing something'],
  ['un', 'break', 'able', 'cannot be broken'],
  ['re', 'use', 'able', 'can be used again'],
  ['', 'invent', 'ion', 'the act of making something new'],
];
const prefixes = ['', 'un', 're', 'pre', 'mis', 'dis'],
  suffixes = ['', 'ful', 'less', 'able', 'tion'];
let root,
  pre,
  end,
  collection = new Set();
function spelling([prefix, base, ending]) {
  return (prefix + base + ending).replace('useable', 'usable');
}
function word() {
  // The t of act or invent is shared with the written ending -tion.
  return spelling([pre, root, end === 'tion' && root.endsWith('t') ? 'ion' : end]);
}
function forge(u) {
  const found = cards.find((row) => spelling(row) === word());
  if (!found) return u.say('Try another ending or prefix for ' + root + '.');
  if (!u.free && found !== cards[u.level]) return u.say('A word! Now match the meaning above.');
  collection.add(word());
  tone(205, 0.37, 'triangle');
  u.d.burst(480, 255);
  u.win(word() + ' • ' + found[3] + '   ★ ' + collection.size + ' cards');
}
function controls(u) {
  u.tools.replaceChildren();
  u.select(
    'Prefix',
    prefixes.map((x) => (x ? x + '–' : 'No prefix')),
    (i) => {
      pre = prefixes[i];
    },
    prefixes.indexOf(pre),
  );
  if (u.free)
    u.select(
      'Root',
      cards.map((c) => c[1]),
      (_, v) => {
        root = v;
      },
      cards.findIndex((c) => c[1] === root),
    );
  u.select(
    'Ending',
    suffixes.map((x) => (x ? '–' + x : 'No ending')),
    (i) => {
      end = suffixes[i];
    },
    suffixes.indexOf(end),
  );
  u.button('Forge', () => forge(u), 'primary');
  u.button('Cards', () =>
    u.say(
      [...collection].map((w) => w + ' • ' + cards.find((c) => spelling(c) === w)[3]).join(' / ') ||
        'Forge a word to collect its meaning.',
    ),
  );
}
academy({
  count: cards.length,
  start(u) {
    const [a, r, s, meaning] = cards[u.level];
    root = r;
    pre = '';
    end = '';
    u.task(
      u.free ? 'Build words in the forge' : 'Make a word meaning “' + meaning + '”',
      [
        a ? 'Try adding a prefix.' : 'Change the ending.',
        s === 'ion' ? 'Use the t in the root for –tion.' : a + ' · ' + r + ' · ' + s,
        spelling(cards[u.level]),
      ],
      'Choose pieces, then forge. Arrow keys cycle pieces. Enter forges.',
    );
    controls(u);
  },
  key(u, key, e) {
    if (key === 'Enter' && !e.target.matches('button')) forge(u);
    if (!key.startsWith('Arrow')) return;
    e.preventDefault();
    if (['ArrowLeft', 'ArrowRight'].includes(key))
      pre = prefixes[(prefixes.indexOf(pre) + (key === 'ArrowLeft' ? 5 : 1)) % 6];
    else end = suffixes[(suffixes.indexOf(end) + (key === 'ArrowUp' ? 1 : 4)) % 5];
    controls(u);
  },
  draw({ d }, t) {
    const { path, rect, text, dot } = d;
    for (const x of [93, 867]) {
      rect(x - 65, 114, 130, 204, 54, '#371c2a', '#98594a', 9);
      for (let i = 0; i < 7; i++) {
        const h = 50 + Math.sin(t * 3 + i) * 23 + (i % 3) * 26,
          fx = x + i * 15 - 45;
        path(
          [fx - 11, 290, fx - 10, 257, fx + 9 * Math.sin(i + t * 4), 290 - h, fx + 15, 268, fx + 12, 290],
          i % 2 ? gold : coral,
        );
      }
      for (let k = 0; k < 5; k++) dot(x - 42 + k * 21, 294, 13, '#221f2a');
    }
    for (let j = 0; j < 27; j++) {
      const h = (t * 84 + j * 31) % 207;
      dot(110 + j * 28 + Math.sin(h / 25) * 15, 329 - h, 4 - h / 64, j % 3 ? gold : coral);
    }
    path(
      [
        161, 242, 796, 242, 737, 296, 616, 317, 584, 360, 661, 395, 661, 412, 296, 412, 296, 395, 369, 360,
        332, 317, 218, 292,
      ],
      d.shade(242, 174, '#7194aa', '#18324b', '#425673'),
      ink,
      6,
    );
    for (const [i, v] of [pre, root, end].entries()) {
      const x = 148 + 228 * i;
      rect(x, 108, 207, 121, 18, ink, gold, 3);
      rect(x, 95, 207, 119, 18, i === 1 ? d.brass(95, 117) : aqua, paper, 3);
      for (const dx of [14, 193]) dot(x + dx, 111, 5, ink);
      text(v || '·', x + 104, 156, 47, ink, 184);
    }
    text(word(), 480, 278, 44, paper, 470);
  },
});
