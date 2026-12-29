import { game, clamp, art, gradient, rect, oval, label, glow, sprite, audio } from '../shared/game2d.js';

const bug = art('hero');
const songs = [
  ['Amber reeds', [60, 64, 67, 74], '0.12.3.11.20.2.30.32.1.20.13.2.0'],
  ['Bluebell path', [57, 62, 65, 71], '2.10.31.0.023.1.32.1.203.13.02.1.31.20.2'],
  ['Night orchard', [59, 63, 66, 73], '301.21.023.12.033.20.131.302.120.31.023.10.232.1'],
];
const speeds = ['Drift', 'Dance', 'Dash'],
  keys = 'dfjk',
  colors = ['#ffbc65', '#71efe6', '#ffa0bf', '#b4acff'];
let chart, origin, elapsed, run, combo, best, score, flashes, song, interval;
const laneX = (i) => 171 + 206 * i;
function start(g) {
  if (run) return;
  run = true;
  elapsed = 0;
  origin = audio.clock() + 1.9;
  // Schedule every voice against the same absolute timeline, including rests.
  for (const n of chart) {
    const when = origin + n.beat * interval;
    audio.chime(song[1][n.lane], when);
    if (n.beat % 4 === 0) audio.note(song[1][0] - 12, interval * 3, when, 0.27, 'triangle');
  }
  g.say('Here they come!');
}
function hit(g, i) {
  if (!run) {
    start(g);
    return;
  }
  const now = audio.clock() - origin;
  flashes[i] = g.time;
  const n = chart.find((v) => !v.finished && v.lane === i && Math.abs(v.beat * interval - now) < 0.19);
  if (!n) {
    combo = 0;
    g.say('Wait for the ring.');
    return;
  }
  n.finished = true;
  const perfect = Math.abs(n.beat * interval - now) < 0.082;
  combo++;
  best = Math.max(best, combo);
  score += (perfect ? 100 : 65) + Math.min(20, combo) * 2;
  g.say((perfect ? 'Perfect' : 'Nice') + '  ·  ' + combo + ' in a row');
  g.burst(laneX(i), 493, colors[i], 12);
}
game({
  levels: songs.flatMap(([name]) => speeds.map((v) => name + ' · ' + v)),
  how: 'Tap a lane or press D F J K as each firefly reaches the gold ring. The melody plays at the ring.',
  hints: [
    'Follow one colour first. Each ring flashes when you tap it.',
    'The shrinking circle fits the lantern at exactly the right moment. Choose Drift for a slower pulse.',
  ],
  start(g, k) {
    song = songs[Math.floor(k / 3)];
    interval = [0.6, 0.435, 0.32][k % 3];
    run = false;
    elapsed = -1.9;
    score = combo = best = 0;
    flashes = [-2, -2, -2, -2];
    chart = [...song[2]].flatMap((v, beat) => (v === '.' ? [] : [{ lane: +v, beat, finished: false }]));
    g.add('♫ Start song', () => start(g), 'primary');
    [...keys].forEach((key, i) => g.add(key.toUpperCase(), () => hit(g, i)));
  },
  key(g, k) {
    if (k === ' ') return start(g);
    const i = keys.indexOf(k);
    if (i < 0) return false;
    hit(g, i);
  },
  down(g, x) {
    hit(g, clamp(Math.floor((x - 68) / 206), 0, 3));
  },
  update(g) {
    if (!run) return;
    elapsed = audio.clock() - origin;
    for (const n of chart)
      if (!n.finished && elapsed > n.beat * interval + 0.19) {
        n.finished = true;
        combo = 0;
        g.say('Catch the next one…');
      }
    if (elapsed > chart.at(-1).beat * interval + 1) {
      g.win(score + ' points  ·  Best streak ' + best, score, !score);
    }
  },
  draw(g, t) {
    colors.forEach((color, i) => {
      const x = laneX(i);
      rect(x - 84, 70, 168, 499, 65, gradient(70, 499, '#11112e45', '#141631cc'), color + '64', 3);
      const active = t - flashes[i] < 0.18;
      glow(x, 493, active ? 118 : 74, color);
      oval(x, 493, 51, 51, '#222344', active ? 'white' : '#ffdc88', 6);
      label(keys[i].toUpperCase(), x, 495, 34, color);
      if (combo >= 4) oval(x, 493, 64 + 3 * Math.sin(t * 7), 64, null, color, 3);
    });
    for (const n of chart) {
      const d = n.beat * interval - elapsed;
      if (n.finished || d > 1.9) continue;
      const x = laneX(n.lane) + Math.sin(t * 4 + n.beat) * d * 7,
        y = 493 - 233 * d;
      glow(x, y, 63, colors[n.lane]);
      if (d < 0.5) oval(x, 493, 51 + Math.max(0, d) * 88, 51 + Math.max(0, d) * 88, null, colors[n.lane], 4);
      sprite(bug, x, y, 78, 78);
    }
    rect(256, 12, 448, 48, 20, '#13152dda');
    label('✦  ' + score + '     ·     Streak  ' + combo, 480, 36);
    if (!run) for (let i = 0; i < 4; i++) sprite(bug, laneX(i), 180 + Math.sin(t * 2 + i) * 21, 105, 105);
  },
});
