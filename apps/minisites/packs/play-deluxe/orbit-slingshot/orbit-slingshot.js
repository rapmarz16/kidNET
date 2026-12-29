import {
  game,
  clamp,
  list,
  random,
  art,
  at,
  gradient,
  rect,
  oval,
  label,
  glow,
  star,
  sprite,
  stars,
  audio,
} from '../shared/game2d.js';

const probe = art('hero');
let planets, gems, body, aim, trail, preview, moving, origin, anchor, guide, age;
const step = 1 / 120;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function advance(b) {
  for (const p of planets) {
    const d = dist(p, b);
    if (d < p.r + 6) return false;
    const force = p.mu / (d * d * d);
    b.vx += (p.x - b.x) * force * step;
    b.vy += (p.y - b.y) * force * step;
  }
  b.x += b.vx * step;
  b.y += b.vy * step;
  return b.x > 0 && b.y > 0 && b.x < 960 && b.y < 600;
}
function trace(v) {
  const b = { ...origin, ...v },
    points = [];
  for (let i = 0; i < 1200 && advance(b); i++) points.push({ ...b });
  return points;
}
function launch() {
  if (moving) return;
  body = { ...origin, ...aim };
  moving = true;
  age = 0;
  trail = [];
  audio.note(54);
}
function drag(g, x, y) {
  if (moving || !anchor) return;
  aim = { vx: clamp((x - anchor.x) * 1.44, -360, 360), vy: clamp((y - anchor.y) * 1.44, -360, 360) };
  preview = trace(aim);
}
game({
  levels: 15,
  how: 'Drag anywhere toward the stars. A longer drag adds speed. Release to launch. Collect every star in one flight.',
  hints: () => [
    'Planets bend your path. Aim above or below the nearest one.',
    'Try a launch velocity near ' +
      Math.round(guide.vx) +
      ' across and ' +
      Math.round(-guide.vy) +
      ' up. Fine tune with the arrows.',
  ],
  start(g, i) {
    const rand = random(788 + i);
    origin = { x: 98, y: 275 + rand() * 187 };
    planets = [{ x: 430 + rand() * 95, y: 245 + rand() * 110, r: 56 + rand() * 27, mu: 1900000 + i * 90000 }];
    if (i >= 5) planets.push({ x: 738, y: 138 + rand() * 310, r: 46, mu: 1250000 });
    // Place pickups along an actual collision-free flight, using the same fixed step as play.
    let route = [];
    for (let j = 0; j < 100; j++) {
      const v = { vx: 202 + rand() * 110, vy: -200 + rand() * 340 },
        sample = trace(v);
      if (sample.length > route.length) {
        route = sample;
        guide = v;
      }
      if (route.length > 430) break;
    }
    gems = list(2 + Math.floor(i / 5), (j) => ({
      ...route[Math.floor(Math.min(route.length, 620) * (0.27 + j * 0.2))],
      hit: false,
    }));
    body = { ...origin };
    trail = [];
    moving = false;
    anchor = null;
    age = 0;
    aim = { vx: 230, vy: -72 };
    preview = trace(aim);
    for (const [text, dx, dy] of [
      ['←', -5, 0],
      ['→', 5, 0],
      ['↑', 0, -5],
      ['↓', 0, 5],
    ])
      g.add(text, () => {
        if (moving) return;
        aim.vx += dx;
        aim.vy += dy;
        preview = trace(aim);
      });
    g.add('Launch', launch, 'primary');
  },
  down(g, x, y) {
    if (!moving) anchor = { x, y };
  },
  move: drag,
  up(g, x, y) {
    if (anchor && !moving) {
      if (Math.hypot(x - anchor.x, y - anchor.y) > 10) {
        drag(g, x, y);
        launch();
      }
      anchor = null;
    }
  },
  update(g, dt) {
    if (!moving) return;
    age += dt;
    while (age >= step) {
      age -= step;
      if (!advance(body) || trail.length >= 1200) {
        g.win('Probe away! Adjust the dotted path and try again.', 0, true);
        return;
      }
      trail.push({ ...body });
      for (const gem of gems)
        if (!gem.hit && dist(gem, body) < 32) {
          gem.hit = true;
          g.burst(gem.x, gem.y);
          audio.chime(76);
        }
      if (gems.every((v) => v.hit)) {
        g.win('All stars collected in one flight!', 2000 - trail.length);
        return;
      }
    }
  },
  draw(g, t) {
    stars(t);
    planets.forEach(({ x, y, r }, i) => {
      glow(x, y, r * 1.7, '#9edfff');
      oval(
        x,
        y,
        r,
        r,
        gradient(
          y - r,
          2 * r,
          ...(i ? ['#fff1be', '#ca625a', '#512350'] : ['#cefad9', '#32afd2', '#242058']),
        ),
        '#a1f4e8',
        2,
      );
      oval(x - r * 0.3, y - r * 0.35, r * 0.26, r * 0.17, '#ffffff52');
      oval(x + r * 0.36, y + r * 0.16, r * 0.22, r * 0.19, '#22275b52');
    });
    const dots = moving ? trail.slice(-180) : preview;
    dots.forEach(({ x, y }, i) => {
      if (moving || i % 8 === 0) oval(x, y, 3, 3, moving ? '#afffff99' : '#fffedbb0');
    });
    for (const a of gems)
      if (!a.hit) {
        glow(a.x, a.y, 42, '#ffd862');
        star(a.x, a.y, 18 + Math.sin(t * 3) * 3);
      }
    at(body.x, body.y, Math.atan2(body.vy ?? aim.vy, body.vx ?? aim.vx) + 0.99, 1, () =>
      sprite(probe, 0, 0, 58, 58),
    );
    rect(21, 20, 404, 52, 18, '#111637db');
    label(
      'Across  ' +
        Math.round(aim.vx) +
        '     Up  ' +
        Math.round(-aim.vy) +
        '     ★  ' +
        gems.filter((s) => s.hit).length +
        '/' +
        gems.length,
      223,
      46,
      22,
    );
  },
});
