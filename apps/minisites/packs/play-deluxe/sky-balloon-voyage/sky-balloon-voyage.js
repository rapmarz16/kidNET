import {
  game,
  clamp,
  list,
  art,
  at,
  rect,
  oval,
  path,
  label,
  glow,
  sprite,
  hills,
  audio,
} from '../shared/game2d.js';

const balloon = art('hero'),
  scenes = ['scene', 'sand', 'sea', 'ice'].map(art);
const voyages = [
  [
    'Himalayas',
    'Everest is on the border of Nepal and China.',
    'The Himalayas are still rising as two tectonic plates collide.',
  ],
  [
    'Sahara',
    'The Sahara stretches across northern Africa.',
    'Most of the Sahara is rock and gravel. Only part of it is dunes.',
  ],
  [
    'Pacific Ocean',
    'The Pacific is the world’s largest ocean.',
    'Many Pacific islands grew from underwater volcanoes.',
  ],
  ['Greenland', 'Greenland is the world’s largest island.', 'Ice covers about four fifths of Greenland.'],
];
const wind = [112, 78, 46];
const band = () => clamp(Math.floor(y / 200), 0, 2);
let y, vy, distance, badges, moving, caught;
function go() {
  moving = true;
}
game({
  levels: voyages.map((v) => v[0]),
  how: 'Hold Heat or ↑ to rise, Cool or ↓ to sink. Catch at least three compasses before the flag. The highest wind is fastest.',
  hints: [
    'Move to the next compass height before it arrives.',
    'Release early. The basket keeps drifting as it slows down.',
  ],
  start(g, k) {
    distance = vy = caught = 0;
    y = 300;
    moving = false;
    badges = list(5, (i) => ({
      x: 475 + i * 358,
      y:
        100 +
        200 *
          [
            [1, 0, 1, 2, 1],
            [2, 1, 0, 1, 0],
            [0, 2, 1, 0, 2],
            [2, 0, 2, 1, 0],
          ][k][i],
      hit: false,
    }));
    g.add('Take off', go, 'primary');
    g.hold('↑ Heat', 'arrowup');
    g.hold('↓ Cool', 'arrowdown');
    g.say(voyages[k][1]);
  },
  key(g, k) {
    if (!['arrowup', 'arrowdown', ' '].includes(k)) return false;
    go();
  },
  update(g, dt) {
    if (!moving) return;
    vy += ((Number(g.held.has('arrowdown')) - Number(g.held.has('arrowup'))) * 414 - 2.8 * vy) * dt;
    y = clamp(y + vy * dt, 73, 527);
    distance += wind[band()] * dt;
    for (const b of badges)
      if (!b.hit && Math.hypot(b.x - distance - 185, b.y - y) < 69) {
        b.hit = true;
        g.burst(185, y);
        audio.chime(68 + caught * 2);
        caught++;
        if (caught === 2) g.say(voyages[g.level][2]);
      }
    if (distance > 2020)
      g.win(
        (caught < 3 ? 'Try again! ' : 'Landmark reached! ') +
          caught +
          ' of 5 compasses. ' +
          voyages[g.level][2],
        caught * 100,
        caught < 3,
      );
  },
  draw(g, t) {
    sprite(scenes[g.level], 480, 300, 960, 600);
    for (let i = 0; i < 8; i++) {
      const x = 1100 - ((distance * (0.22 + (i % 3) * 0.14) + 151 * i + t * 9) % 1300),
        a = (i * 53) % 360;
      oval(x, a, 97, 17, '#ffffff4d');
      oval(x - 20, a - 9, 41, 29, '#ffffff5d');
    }
    if (g.level === 0) hills(t + distance * 0.016, ['#3c4c6573', '#24335499'], 473);
    for (let j = 0; j < 3; j++) {
      const top = j * 200;
      rect(0, top, 960, 200, 0, band() === j ? '#fff5b124' : '#1b497f15');
      path([0, top, 960, top], null, '#fff8cfaa', 3);
      rect(16, top + 15, 165, 40, 16, '#192d4bd9');
      label(['High  ›››', 'Middle  ››', 'Low  ›'][j], 98, top + 35, 21);
      for (let i = 0; i < 10; i++) {
        const x = 980 - ((t * wind[j] + i * 157) % 1080),
          b = top + 65 + ((i * 73) % 120);
        path([x, b, x + 45, b, x + 36, b - 6], null, '#fffff685', 3);
      }
    }
    for (const b of badges)
      if (!b.hit) {
        const x = b.x - distance;
        glow(x, b.y, 62, '#ffe484');
        oval(x, b.y, 34, 34, '#184464', '#ffd275', 6);
        at(x, b.y, 0.43, 1, () => {
          path([-8, 0, 0, -27, 8, 0], '#ff8163');
          path([-8, 0, 0, 27, 8, 0], 'white');
        });
      }
    const flag = 2200 - distance;
    path([flag, 600, flag, 18], null, '#573748', 8);
    path([flag, 18, flag + 87, 48, flag, 79], '#ff654e');
    if (g.held.has('arrowup')) glow(185, y + 46, 44, '#ff8a44');
    sprite(balloon, 185, y + Math.sin(t * 2) * 4, 154, 154);
    rect(619, 16, 320, 52, 16, '#223254db');
    label('✦ ' + caught + ' / 5', 684, 42);
    rect(744, 36, 173, 12, 6, '#496285');
    rect(744, 36, 173 * Math.min(1, distance / 2020), 12, 6, '#ffd778');
  },
});
