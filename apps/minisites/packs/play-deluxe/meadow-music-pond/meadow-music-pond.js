import {
  game,
  list,
  art,
  at,
  gradient,
  rect,
  oval,
  path,
  label,
  glow,
  sprite,
  audio,
} from '../shared/game2d.js';

const frog = art('hero'),
  notes = [60, 62, 64, 67, 69],
  names = ['Do', 'Re', 'Mi', 'Sol', 'La'];
const songs = ['', '02', '413', '0321', '24031', '133024', '3214032', '24312044'];
const pads = list(5, (i) => [124 + i * 178, 345 + (i % 2) * 94]);
let tune, progress, playing, step, when, rain, rings;
function sing(g, i) {
  const [x, y] = pads[i];
  audio.chime(notes[i]);
  rings.push({ x, y, t: g.time });
  g.burst(x, y - 72, '#ffff97', 7);
}
function play(g, i) {
  if (playing) return;
  sing(g, i);
  if (!tune) return;
  if (+tune[progress] !== i) {
    g.say('Try ' + names[tune[progress]] + ' next.');
    return;
  }
  if (++progress === tune.length) g.win('A perfect echo! The frogs sing with you.');
  else g.say('Your turn  ·  ' + progress + ' of ' + tune.length);
}
function echo(g) {
  progress = step = 0;
  playing = true;
  when = g.time + 0.35;
  g.say('Listen and watch the frogs…');
}
function shower(g) {
  rain = g.time;
  [4, 3, 1, 2, 0].forEach((n, i) => audio.chime(notes[n] + 12, audio.clock() + i * 0.16));
}
game({
  levels: ['Free play', ...songs.slice(1).map((s, i) => 'Echo ' + (i + 1) + ' · ' + s.length + ' notes')],
  how: 'Tap a frog to sing. Tap the cloud for rain. Choose an echo song to play along.',
  hints: () =>
    tune
      ? ['Watch for the frog that jumps.', 'Try ' + [...tune].map((i) => names[i]).join(' · ')]
      : ['Try Do, Mi, Sol.', 'Now play them backwards!'],
  start(g, i) {
    tune = songs[i];
    playing = false;
    progress = 0;
    rings = [];
    rain = -10;
    if (i) {
      g.help.textContent = 'Listen to the song, then tap the same frogs in order.';
      g.add('♫ Hear song', () => echo(g), 'primary');
      g.say('Tap Hear song to start.');
      playing = true;
      when = Infinity;
    }
    names.forEach((name, i) => g.add(name, () => play(g, i)));
    g.add('☂ Rain', () => shower(g));
  },
  down(g, x, y) {
    if (y < 175 && x < 360) {
      shower(g);
      return;
    }
    pads.forEach(([a, b], i) => {
      if (Math.abs(a - x) < 88 && y > b - 155 && y < b + 79) play(g, i);
    });
  },
  update(g) {
    if (playing && g.time >= when) {
      if (step === tune.length) {
        playing = false;
        g.say('Your turn!');
      } else {
        sing(g, +tune[step++]);
        when += 0.74;
      }
    }
  },
  draw(g, t) {
    at(169 + Math.sin(t) * 11, 90, 0, 1, () => {
      for (const [x, y, r] of [
        [-67, 0, 43],
        [0, -18, 62],
        [71, 0, 41],
      ])
        oval(x, y, r, r, '#ebffff');
      rect(-66, -10, 141, 52, 20, '#ebffff');
      label('♫  Rain', 0, 4, 27, '#226285');
    });
    if (t - rain < 2)
      for (let j = 0; j < 36; j++) {
        const x = 62 + ((j * 23) % 209),
          y = 138 + ((t * 353 + j * 61) % 410);
        path([x, y, x - 4, y + 17], null, '#dfffff', 4);
      }
    rings = rings.filter((v) => t - v.t < 1.4);
    for (const { x, y, t: born } of rings) {
      const r = (t - born) * 111;
      oval(x, y, 68 + r, 26 + r / 2, null, '#e3ffff88', 4);
    }
    pads.forEach(([x, y], i) => {
      const jump = rings.findLast((v) => v.x === x);
      const lift = jump ? Math.max(0, 1 - (t - jump.t) * 2.3) : 0;
      y += Math.sin(t * 1.8 + i) * 5;
      if (lift) glow(x, y - 46, 134, '#ffed80');
      oval(x, y + 13, 89, 41, '#125c5e');
      oval(x, y, 89, 41, gradient(y - 40, 82, '#e5fa79', '#59b95e'), '#d4f381', 3);
      path([x + 35, y + 3, x + 88, y - 10, x + 89, y + 10], '#22766c');
      sprite(frog, x, y - 62 - lift * 42, 172, 172);
      if (lift) oval(x, y - 49 - lift * 42, 14, 11, '#6c3945');
      label(names[i], x, y + 20, 27, '#144a39');
    });
  },
});
