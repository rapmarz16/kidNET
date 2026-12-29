import { academy } from '../shared/kidnet-learn.js';
import { ink, paper, gold, aqua, coral, tau, near } from '../shared/craft2d.js';
import { tone } from '../shared/audio.js';

// Historical cipher teaching lab (Caesar, Atbash, Vigenère, and Morse).
// Educational puzzles only — never a way to protect real secrets.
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
const morseToLetter = Object.fromEntries(morse.map((code, i) => [code, alphabet[i]]));
const modes = ['Caesar', 'Atbash', 'Vigenère', 'Morse'];

const cases = [
  {
    mode: 0,
    title: 'Case 1 • The Missing Berry Pie',
    clue: 'Baker Bear shifted this hiding spot forward by +3 letters. Decode it!',
    answer: 'OVEN',
    shift: 3,
    knownShift: true,
    hints: [
      'Turn the brass wheel to +3. Find each coded letter on the INNER ring and read its partner on the OUTER ring.',
      'R on the inner ring lines up with O on the outer ring, and Y lines up with V.',
      'R → O, Y → V, H → E, Q → N. The berry pie is warming inside the OVEN!',
    ],
    celebrate: 'Case 1 solved! The berry pie was safe inside the OVEN all along!',
  },
  {
    mode: 0,
    title: 'Case 2 • Treehouse Password',
    clue: 'Squirrel Scouts shifted their clubhouse password forward by +5 letters.',
    answer: 'ACORN',
    shift: 5,
    knownShift: true,
    hints: [
      'Set the wheel to +5, then match each inner coded letter back to the outer ring.',
      'F → A and H → C. Clue: it is a squirrel’s favorite crunchy snack!',
      'F → A, H → C, T → O, W → R, S → N. The password is ACORN!',
    ],
    celebrate: 'Case 2 solved! ACORN opens the Squirrel Scout treehouse!',
  },
  {
    mode: 0,
    title: 'Case 3 • Midnight Footprints',
    clue: 'The shift number smudged! Spin the wheel until a woodland visitor appears.',
    answer: 'FOX',
    shift: 1,
    knownShift: false,
    hints: [
      'Tap − / + or drag the brass ring and watch the wheel preview on the notepad until a real word clicks!',
      'Try a tiny shift: just +1 letter forward.',
      'At shift +1, G → F, P → O, Y → X — our clever visitor was a FOX!',
    ],
    celebrate: 'Case 3 solved! Sharp eyes — shift +1 reveals the friendly FOX!',
  },
  {
    mode: 0,
    title: 'Case 4 • Library Treasure Map',
    clue: 'An old bookmark hides where the map is kept. Crack the secret shift!',
    answer: 'GLOBE',
    shift: 7,
    knownShift: false,
    hints: [
      'Spin the brass wheel and watch the preview change. Riddle: a round model of planet Earth!',
      'Try setting the brass wheel to shift +7.',
      'At shift +7, N → G, S → L, V → O, I → B, L → E — check beside the library GLOBE!',
    ],
    celebrate: 'Case 4 solved! You cracked shift +7 and found the map by the GLOBE!',
  },
  {
    mode: 1,
    title: 'Case 5 • The Mirror Garden',
    clue: 'Atbash flips the alphabet like a mirror (A ↔ Z). Decode the pond flower!',
    answer: 'LILY',
    shift: 0,
    knownShift: true,
    hints: [
      'Atbash pairs opposite letters: A ↔ Z, B ↔ Y, C ↔ X. Match each coded letter to its mirror twin.',
      'O mirrors to L, and R mirrors to I. Notice the two O’s give two L’s!',
      'O → L, R → I, O → L, B → Y. A floating pond LILY!',
    ],
    celebrate: 'Case 5 solved! The mirror alphabet revealed the blooming LILY!',
  },
  {
    mode: 1,
    title: 'Case 6 • Starlight Riddle',
    clue: 'Astronomer Badger mirrored a sky clue: “I wear a glowing tail across the stars.”',
    answer: 'COMET',
    shift: 0,
    knownShift: true,
    hints: [
      'Use the Atbash mirror wheel: read each coded letter and follow the line to its opposite partner.',
      'X mirrors to C, L mirrors to O, and N mirrors to M.',
      'X → C, L → O, N → M, V → E, G → T. It is a streaking COMET!',
    ],
    celebrate: 'Case 6 solved! Astronomer Badger spotted the bright COMET!',
  },
  {
    mode: 1,
    title: 'Case 7 • Pocket Museum Vault',
    clue: 'The curator’s mirror note names an ancient stone treasure under glass.',
    answer: 'FOSSIL',
    shift: 0,
    knownShift: true,
    hints: [
      'Spot the double letter! Two H’s in the middle decode to the same repeated letter.',
      'U mirrors to F, L mirrors to O, and H mirrors to S.',
      'U → F, L → O, H → S, H → S, R → I, O → L — an ancient FOSSIL!',
    ],
    celebrate: 'Case 7 solved! The museum’s prized FOSSIL is safe and sound!',
  },
  {
    mode: 3,
    title: 'Case 8 • Lighthouse Blink',
    clue: 'The harbor lighthouse blinked a 3-letter Morse greeting! Tap Play signal or check the chart.',
    answer: 'SUN',
    shift: 0,
    knownShift: true,
    hints: [
      'Each group separated by a space is one letter. Match its dots and dashes on the chart.',
      'Three dots (...) is S, and dot-dot-dash (..-) is U.',
      '... is S, ..- is U, -. is N — warm greetings from the SUN!',
    ],
    celebrate: 'Case 8 solved! Loud and clear from the lighthouse: SUN!',
  },
  {
    mode: 3,
    title: 'Case 9 • Radio Tower Riddle',
    clue: 'Campground radio beeps a riddle: “I hoot at night and wear soft feathers.”',
    answer: 'OWL',
    shift: 0,
    knownShift: true,
    hints: [
      'Listen with Play signal or tap Inspect letter to highlight each Morse group on the chart.',
      'Three dashes (---) is O, and dot-dash-dash (.--) is W.',
      '--- is O, .-- is W, .-.. is L — our night watchman is an OWL!',
    ],
    celebrate: 'Case 9 solved! Hoot-hoot — you decoded OWL over the radio!',
  },
  {
    mode: 3,
    title: 'Case 10 • Captain Otter’s Signal',
    clue: 'Final Detective Exam! Decode Captain Otter’s 4-letter beacon across the bay.',
    answer: 'STAR',
    shift: 0,
    knownShift: true,
    hints: [
      'Four Morse groups separated by spaces spell a bright guide in the night sky.',
      '... is S, a single dash (-) is T, and .- is A.',
      '... is S, - is T, .- is A, .-. is R — steer by the North STAR!',
    ],
    celebrate: 'Case 10 solved! Master Cipher Detective — you cracked the North STAR signal!',
  },
];

let mode = 0,
  plain = 'MAP',
  key = 'SUN',
  shift = 3,
  guess = '',
  step = 0,
  drag = null,
  start = 0,
  answerInput = null,
  freeDirection = 1, // 0 = encode, 1 = decode
  morseFlash = 0,
  playTimers = [];

const idx = (l) => alphabet.indexOf(l);
const keyShift = (i) => (mode === 2 ? idx(key[i % key.length]) : shift);

function encodeWord(text, m = mode, sh = shift, k = key) {
  return [...text]
    .map((l, i) => {
      const n = idx(l);
      if (n < 0) return '';
      if (m === 3) return morse[n];
      if (m === 1) return alphabet[25 - n];
      const off = m === 2 ? idx(k[i % k.length]) : sh;
      return alphabet[(n + off) % 26];
    })
    .filter(Boolean)
    .join(m === 3 ? ' ' : '');
}

function decodeText(text, m = mode, sh = shift, k = key) {
  if (m === 3) {
    return text
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((code) => morseToLetter[code] ?? '?')
      .join('');
  }
  return [...text]
    .map((l, i) => {
      const n = idx(l);
      if (n < 0) return '';
      if (m === 1) return alphabet[25 - n];
      const off = m === 2 ? idx(k[i % k.length]) : sh;
      return alphabet[(n - off + 26) % 26];
    })
    .join('');
}

function stopPlayback() {
  for (const id of playTimers) clearTimeout(id);
  playTimers = [];
  morseFlash = 0;
}

function playMorse(signal) {
  stopPlayback();
  const tokens = signal.trim().split(/\s+/).filter(Boolean);
  let at = 0;
  tokens.forEach((group, groupIndex) => {
    playTimers.push(
      setTimeout(() => {
        step = groupIndex;
      }, at),
    );
    for (const sym of group) {
      const dur = sym === '.' ? 130 : 340;
      playTimers.push(
        setTimeout(() => {
          morseFlash = 1;
          tone(680, dur / 1000, 'sine');
        }, at),
      );
      playTimers.push(
        setTimeout(() => {
          morseFlash = 0;
        }, at + dur),
      );
      at += dur + 110;
    }
    at += 280;
  });
}

function currentCipher(u) {
  if (!u.free) {
    const c = cases[u.level];
    return encodeWord(c.answer, c.mode, c.shift, key);
  }
  return freeDirection === 0 ? encodeWord(plain, mode, shift, key) : plain;
}

function cipherTokens(u) {
  const sig = currentCipher(u);
  return mode === 3 ? sig.trim().split(/\s+/).filter(Boolean) : [...sig];
}

function check(u) {
  if (u.free) {
    if (!plain) return u.say('Type a word or Morse signal first to test the cipher.');
    const out = freeDirection === 0 ? encodeWord(plain) : decodeText(plain);
    return u.say((freeDirection === 0 ? 'Encoded: ' : 'Decoded: ') + plain + ' → ' + (out || '…'));
  }
  const c = cases[u.level];
  const expected = c.answer;
  const coded = currentCipher(u);
  const clean = guess.trim();
  if (!clean) return u.say('Type the decoded secret word in the answer box first.');
  if (clean === expected) {
    stopPlayback();
    if (c.mode === 0) shift = c.shift;
    return u.win(c.celebrate);
  }
  if (c.mode !== 3 && clean === coded) {
    return u.say('That is the coded clue itself! Translate each letter back to the secret word.');
  }
  if (clean.length !== expected.length) {
    return u.say(
      `Almost! The secret word has ${expected.length} letters (you entered ${clean.length}).`,
    );
  }
  let matches = 0;
  let firstMiss = -1;
  for (let i = 0; i < expected.length; i++) {
    if (clean[i] === expected[i]) matches++;
    else if (firstMiss < 0) firstMiss = i;
  }
  step = firstMiss;
  const token = cipherTokens(u)[firstMiss] ?? '';
  if (matches > 0) {
    return u.say(
      `So close! ${matches} of ${expected.length} letters match. Double-check letter #${firstMiss + 1} (${token}).`,
    );
  }
  if (c.mode === 0 && shift !== c.shift) {
    return u.say(
      c.knownShift
        ? `Check the brass wheel — turn it to +${c.shift} and read from the inner ring to the outer ring.`
        : 'Not quite yet — try spinning the brass wheel to another shift and watch the preview!',
    );
  }
  return u.say(
    c.mode === 3
      ? `Check letter #${firstMiss + 1} (${token}) in the Morse chart, or tap Hint for a clue.`
      : `Check letter #${firstMiss + 1} (${token}) on the wheel, or tap Hint for a clue.`,
  );
}

function pulse(u, s) {
  if (!u.free || mode !== 3) return;
  if (s !== ' ') tone(680, s === '.' ? 0.13 : 0.36, 'sine');
  plain = (plain + s).slice(0, 64);
  if (answerInput) answerInput.value = plain;
}

function field(u, label, value, fn, { limit = 16, allowMorse = false } = {}) {
  const el = document.createElement('input');
  el.value = value;
  el.placeholder = label;
  el.setAttribute('aria-label', label);
  el.maxLength = limit;
  el.oninput = () => {
    el.value = el.value
      .toUpperCase()
      .replace(allowMorse ? /[^. -]/g : /[^A-Z]/g, '');
    fn(el.value);
  };
  u.tools.append(el);
  return el;
}

function controls(u) {
  stopPlayback();
  u.tools.replaceChildren();
  guess = '';
  step = 0;
  if (u.free) {
    u.select(
      'Method',
      modes,
      (i) => {
        mode = i;
        plain = i === 3 && freeDirection === 1 ? '... ..- -.' : 'STAR';
        controls(u);
      },
      mode,
    );
    u.select(
      'Direction',
      ['Encode', 'Decode'],
      (i) => {
        freeDirection = i;
        plain = mode === 3 && freeDirection === 1 ? '... ..- -.' : 'STAR';
        controls(u);
      },
      freeDirection,
    );
    answerInput = field(
      u,
      mode === 3 && freeDirection === 1 ? 'Morse signal' : 'Message',
      plain,
      (v) => {
        plain = v;
        step = 0;
      },
      { limit: 48, allowMorse: mode === 3 && freeDirection === 1 },
    );
    if (mode === 2) {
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
    if (mode === 3) {
      if (freeDirection === 1) {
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
      u.button('▶ Play signal', () => playMorse(freeDirection === 0 ? encodeWord(plain) : plain));
    }
    u.button('Run', () => check(u), 'primary');
    return;
  }

  const c = cases[u.level];
  if (c.mode === 0) {
    u.button('− Shift', () => {
      shift = (shift + 25) % 26;
    });
    u.button('+ Shift', () => {
      shift = (shift + 1) % 26;
    });
  }
  if (c.mode === 3) {
    u.button('▶ Play signal', () => playMorse(currentCipher(u)));
  }
  u.button('Inspect letter', () => {
    const tokens = cipherTokens(u);
    step = (step + 1) % Math.max(1, tokens.length);
  });
  answerInput = field(
    u,
    'Decoded word',
    '',
    (v) => {
      guess = v;
    },
    { limit: 16 },
  );
  answerInput.onkeydown = (e) => {
    if (e.key === 'Enter') check(u);
  };
  u.button('Solve case', () => check(u), 'primary');
}

function spin(x, y) {
  if (!drag || mode !== 0) return;
  shift = (drag.shift - Math.round(((Math.atan2(y - 220, x - 249) - drag.a) * 26) / tau) + 52) % 26;
}

academy({
  count: cases.length,
  start(u) {
    stopPlayback();
    drag = null;
    if (u.free) {
      mode = 0;
      freeDirection = 1;
      plain = 'RYHQ';
      key = 'SUN';
      shift = 3;
      u.task(
        'Cipher Workshop • Encode or decode any message',
        [
          'Pick a historical cipher and choose Encode or Decode.',
          'Spin the Caesar wheel or tap Play signal in Morse mode.',
        ],
        'Practice lab only — these historical ciphers are puzzles, not real security.',
      );
      controls(u);
      return;
    }
    const c = cases[u.level];
    mode = c.mode;
    plain = c.answer;
    key = 'SUN';
    // Start Caesar cases slightly off so detectives rotate the brass wheel into place.
    shift = c.mode === 0 ? (c.knownShift ? 0 : 2) : 0;
    u.task(c.title, c.hints, c.clue);
    controls(u);
  },
  key(u, k, e) {
    if (k === 'Enter' && !e.target.matches('button')) check(u);
    if (u.free && mode === 3 && freeDirection === 1 && ['.', '-'].includes(k)) pulse(u, k);
    if (mode === 0 && (k === 'ArrowRight' || k === 'ArrowLeft')) {
      shift = (shift + (k === 'ArrowRight' ? 1 : 25)) % 26;
    }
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
  draw(u, t) {
    const { d, free, won } = u;
    const { dot, rect, text, line, brass } = d;
    const tokens = cipherTokens(u);
    const activeToken = tokens[step % Math.max(1, tokens.length)] ?? '';

    if (mode !== 3) {
      dot(249, 220, 199, brass(21, 398), ink, 4);
      dot(249, 220, 182, ink);
      dot(249, 220, 146, brass(74, 292));
      dot(249, 220, 105, ink);
      for (let j = 0; j < 26; j++) {
        const angle = (tau * j) / 26,
          dx = Math.sin(angle),
          dy = -Math.cos(angle);
        const outer = alphabet[j];
        const inner = alphabet[mode === 1 ? 25 - j : (j + keyShift(step)) % 26];
        const isHit = free && freeDirection === 0 ? plain[step] === outer : activeToken === inner;
        if (isHit) line(249 + 117 * dx, 220 + 117 * dy, 249 + 168 * dx, 220 + 168 * dy, aqua, 30);
        text(outer, 249 + dx * 165, 220 + dy * 165, 23, isHit ? ink : paper);
        text(inner, 249 + dx * 126, 220 + dy * 126, 21, ink);
      }
      text(modes[mode], 249, 184, 24, gold);
      text(
        mode === 1 ? 'A ↔ Z' : mode === 2 ? key[step % key.length] + '  +' + keyShift(step) : '+' + shift,
        249,
        226,
        34,
        paper,
      );
      text(free && freeDirection === 0 ? 'OUTER → INNER' : 'INNER → OUTER', 249, 266, 13, aqua);
    } else {
      d.glass(44, 48, 404, 344);
      text('MORSE CODE CHART', 246, 74, 18, gold);
      [...alphabet].forEach((l, i) => {
        const col = Math.floor(i / 9),
          row = i % 9;
        const x = 114 + col * 130,
          y = 108 + row * 30;
        const isMatch = activeToken === morse[i];
        if (isMatch) rect(x - 56, y - 13, 112, 26, 8, aqua);
        text(l + '  ' + morse[i], x, y, 19, isMatch ? ink : paper);
      });
    }

    // Detective notepad on the right
    d.glass(466, 43, 465, 354);
    const coded = currentCipher(u);
    if (free) {
      const out = freeDirection === 0 ? encodeWord(plain) : decodeText(plain);
      text((freeDirection === 0 ? 'ENCODE  •  ' : 'DECODE  •  ') + (plain || '…'), 698, 84, 22, gold, 425);
      text(out || '…', 698, 140, 34, paper, 425);
      text('Letter counts', 698, 200, 18, aqua);
      const source = freeDirection === 0 ? plain : out;
      for (let i = 0; i < 26; i++) {
        const n = source.split(alphabet[i]).length - 1,
          x = 493 + i * 16.3;
        rect(x - 6, 336 - n * 9, 12, n * 9 + 2, 4, n ? gold : '#668899');
        if (n) text(n, x, 324 - n * 9, 13, paper);
        text(alphabet[i], x, 355, 14, paper);
      }
    } else {
      const c = cases[u.level];
      if (won) {
        rect(588, 56, 220, 34, 17, gold, paper, 2);
        text('★ CASE SOLVED ★', 698, 74, 17, ink);
      } else {
        text('INTERCEPTED CLUE  •  ' + modes[c.mode].toUpperCase(), 698, 74, 17, gold, 405);
      }
      // Draw coded tokens as detective evidence tiles
      const tileW = Math.min(68, 390 / Math.max(1, tokens.length));
      const startX = 698 - ((tokens.length - 1) * tileW) / 2;
      tokens.forEach((tok, i) => {
        const x = startX + i * tileW;
        const active = i === step % Math.max(1, tokens.length);
        rect(x - tileW * 0.44, 100, tileW * 0.88, 50, 12, active ? '#326378' : '#18344b', active ? aqua : '#ffffff45', 2);
        text(tok, x, 125, c.mode === 3 ? 19 : 28, active ? gold : paper, tileW * 0.82);
      });

      if (c.mode === 0) {
        const preview = decodeText(coded, 0, shift);
        text(`WHEEL PREVIEW (SHIFT +${shift})`, 698, 178, 15, aqua);
        text(preview, 698, 218, 34, won ? gold : paper, 420);
      } else if (c.mode === 1) {
        const mirrorChar = activeToken ? decodeText(activeToken, 1) : '';
        text('MIRROR PAIR INSPECTOR', 698, 178, 15, aqua);
        text(activeToken ? `${activeToken}  ↔  ${mirrorChar}` : 'A  ↔  Z', 698, 218, 34, paper);
      } else {
        text('TELEGRAPH LAMP', 698, 176, 15, aqua);
        const lit = morseFlash > 0;
        dot(698, 214, 20, lit ? gold : '#23465c', lit ? paper : '#ffffff55', 3);
        text(`Letter ${step + 1} of ${tokens.length}: ${activeToken}`, 698, 254, 17, paper);
      }

      // Your answer slots
      text('YOUR DECODED ANSWER', 698, 286, 15, gold);
      const ans = won ? c.answer : guess;
      const slotW = Math.min(54, 380 / c.answer.length);
      const ansStart = 698 - ((c.answer.length - 1) * slotW) / 2;
      for (let i = 0; i < c.answer.length; i++) {
        const x = ansStart + i * slotW;
        const ch = ans[i] ?? '';
        rect(x - slotW * 0.42, 306, slotW * 0.84, 52, 12, won ? '#197e68' : '#0f2438', won ? gold : '#ffffff55', 2);
        text(ch || '·', x, 333, 28, ch ? paper : '#ffffff55');
      }
      text(
        won
          ? 'Tap Next › for the next mystery case!'
          : c.mode === 0
            ? 'Drag the brass wheel or tap − / + Shift'
            : c.mode === 1
              ? 'Tap Inspect letter to check each mirror pair'
              : 'Tap ▶ Play signal to hear the Morse beeps',
        698,
        378,
        14,
        won ? gold : coral,
      );
    }
    dot(906, 66, 6 + Math.sin(t * 4), morseFlash > 0 ? gold : aqua);
  },
});
