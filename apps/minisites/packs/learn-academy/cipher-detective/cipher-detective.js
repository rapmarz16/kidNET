import { academy } from '../shared/kidnet-learn.js';
import { ink, paper, gold, aqua, tau, near } from '../shared/craft2d.js';
import { tone } from '../shared/audio.js';

// Forward-only historical demonstrations. The wheel is a teaching aid,
// never a way to protect real messages.
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const morse = [
  '.-',
  '-...',
  '-.-.',
  '-..',
  '.',
  '..-.',
  '--.',
  '....',
  '..',
  '.---',
  '-.-',
  '.-..',
  '--',
  '-.',
  '---',
  '.--.',
  '--.-',
  '.-.',
  '...',
  '-',
  '..-',
  '...-',
  '.--',
  '-..-',
  '-.--',
  '--..',
];
const modes = ['Caesar', 'Atbash', 'Vigenère', 'Morse'];
const orders = [
  [0, 'MAP', '3'],
  [0, 'CAMP', '7'],
  [1, 'KEY', ''],
  [1, 'TENT', ''],
  [2, 'POND', 'SUN'],
  [2, 'RIVER', 'CAT'],
  [2, 'MEADOW', 'LAMP'],
  [3, 'E', ''],
  [3, 'A', ''],
  [3, 'GO', ''],
];
let mode, plain, key, shift, message, step, drag, start, answer;
const index = (l) => alphabet.indexOf(l);
const offset = (i) => (mode === 2 ? index(key[i % key.length]) : shift);
function encode() {
  return [...plain]
    .map((l, i) =>
      mode === 3 ? morse[index(l)] : alphabet[mode === 1 ? 25 - index(l) : (index(l) + offset(i)) % 26],
    )
    .join(mode === 3 ? ' ' : '');
}
function send(u) {
  if (!plain) return u.say('Enter a word first.');
  if (mode === 0 && !u.free && shift !== +orders[u.level][2]) return u.say('Set the requested shift first.');
  if (message === encode()) u.win('Dispatch sent! ' + plain + ' → ' + message);
  else
    u.say(
      'Check the forward mapping for each letter. ' +
        (mode === 3 ? 'Leave a space between letters.' : 'Read the outer letter, then its inner partner.'),
    );
}
function pulse(u, s) {
  if (mode !== 3) return;
  if (s !== ' ') tone(660, s === '.' ? 0.14 : 0.42, 'sine');
  message = (message + s).slice(0, 64);
  answer.value = message;
  if (!u.free && message === encode()) send(u);
}
function field(u, label, value, fn, limit = 12) {
  const el = document.createElement('input');
  el.value = value;
  el.placeholder = label;
  el.setAttribute('aria-label', label);
  el.maxLength = limit;
  el.oninput = () => {
    el.value = el.value.toUpperCase().replace(mode === 3 && label === 'Signal' ? /[^. -]/g : /[^A-Z]/g, '');
    fn(el.value);
  };
  u.tools.append(el);
  return el;
}
function controls(u) {
  u.tools.replaceChildren();
  message = '';
  step = 0;
  if (u.free) {
    u.select(
      'Method',
      modes,
      (i) => {
        mode = i;
        controls(u);
      },
      mode,
    );
    field(u, 'Plain text', plain, (v) => {
      plain = v;
      step = 0;
    });
    if (mode === 2)
      field(u, 'Key', key, (v) => {
        key = v || 'A';
        step = 0;
      });
  }
  if (mode === 0) {
    u.button('−', () => {
      shift = (shift + 25) % 26;
    });
    u.button('+', () => {
      shift = (shift + 1) % 26;
    });
  }
  if (mode === 2)
    u.button('Next key', () => {
      step = (step + 1) % (plain.length || 1);
    });
  if (mode === 3) {
    u.button('Dit ·', () => pulse(u, '.'));
    u.button('Dah −', () => pulse(u, '-'));
    u.button('Space', () => pulse(u, ' '));
    const pad = u.button('Hold key', () => {});
    pad.style.touchAction = 'none';
    pad.onpointerdown = (e) => {
      pad.setPointerCapture(e.pointerId);
      start = performance.now();
    };
    pad.onpointerup = () => pulse(u, performance.now() - start < 240 ? '.' : '-');
  }
  answer = field(
    u,
    mode === 3 ? 'Signal' : 'Dispatch',
    '',
    (v) => {
      message = v;
    },
    64,
  );
  answer.onkeydown = (e) => {
    if (e.key === 'Enter') send(u);
  };
  u.button('Send', () => send(u), 'primary');
}
function spin(x, y) {
  if (!drag || mode !== 0) return;
  shift = (drag.shift - Math.round(((Math.atan2(y - 220, x - 249) - drag.a) * 26) / tau) + 52) % 26;
}
academy({
  count: orders.length,
  start(u) {
    const [id, word, k] = orders[u.level];
    mode = id;
    plain = word;
    key = id === 2 ? k : 'SUN';
    shift = id === 0 ? +k : 3;
    drag = null;
    u.task(
      u.free
        ? 'Explore historical alphabets'
        : modes[id] +
            ' • Send ' +
            word +
            (id === 0 ? ' with shift ' + k : id === 2 ? ' with key ' + key : ''),
      [
        [
          'Rotate the inner brass ring. A shift of 3 maps A to D.',
          'Atbash pairs opposite letters. A maps to Z.',
          'Repeat the key. A shifts by 0, B by 1, and so on.',
          'Tap a dot or hold for a dash. Separate letters with spaces.',
        ][id],
        'For this setting, ' + word + ' becomes ' + encode() + '.',
      ],
      'Practice only. These historical methods do not secure messages.',
    );
    controls(u);
  },
  key(u, k, e) {
    if (k === 'Enter' && !e.target.matches('button')) send(u);
    if (mode === 3 && ['.', '-'].includes(k)) pulse(u, k);
    if (mode === 0 && k.startsWith('Arrow')) shift = (shift + (k === 'ArrowRight' ? 1 : 25)) % 26;
  },
  press(u, x, y) {
    if (mode === 0 && near(x, y, 249, 220, 200)) drag = { a: Math.atan2(y - 220, x - 249), shift };
  },
  move(u, x, y) {
    spin(x, y);
  },
  release() {
    drag = null;
  },
  draw({ d, free }, t) {
    const { dot, rect, text, line, brass } = d;
    if (mode !== 3) {
      dot(249, 220, 199, brass(21, 398), ink, 4);
      dot(249, 220, 182, ink);
      dot(249, 220, 146, brass(74, 292));
      dot(249, 220, 105, ink);
      for (let j = 0; j < 26; j++) {
        const angle = (tau * j) / 26,
          dx = Math.sin(angle),
          dy = -Math.cos(angle);
        const letter = alphabet[mode === 1 ? 25 - j : (j + offset(step)) % 26];
        if (plain[step] === alphabet[j])
          line(249 + 117 * dx, 220 + 117 * dy, 249 + 168 * dx, 220 + 168 * dy, aqua, 32);
        text(alphabet[j], 249 + dx * 165, 220 + dy * 165, 24, plain[step] === alphabet[j] ? ink : paper);
        text(letter, 249 + dx * 126, 220 + dy * 126, 22);
      }
      text(modes[mode], 249, 192, 26, gold);
      text(
        mode === 1 ? 'A ↔ Z' : mode === 2 ? key[step % key.length] + '  +' + offset(step) : '+' + shift,
        249,
        237,
        35,
        paper,
      );
    } else {
      d.glass(52, 60, 389, 320);
      [...alphabet].forEach((l, i) =>
        text(l + '  ' + morse[i], 122 + 124 * Math.floor(i / 9), 92 + (i % 9) * 32, 20, aqua),
      );
    }
    d.glass(466, 43, 465, 348);
    text('OUTGOING  •  ' + plain, 697, 86, 24, gold, 425);
    text(free ? encode() : message || '…', 697, 140, 34, paper, 425);
    text('Letter counts in plain text', 697, 201, 20, aqua);
    for (let i = 0; i < 26; i++) {
      const n = plain.split(alphabet[i]).length - 1,
        x = 493 + i * 16.3;
      rect(x - 6, 333 - n * 8, 12, n * 8 + 2, 4, n ? gold : '#668899');
      if (n) text(n, x, 322 - n * 8, 13, paper);
      text(alphabet[i], x, 352, 14, paper);
    }
    dot(897, 66, 6 + Math.sin(t * 4), aqua);
  },
});
