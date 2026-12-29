import { academy } from '../shared/kidnet-learn.js';
import { ink, paper, gold, aqua, near, clamp } from '../shared/craft2d.js';
import { tone } from '../shared/audio.js';

const tools = ['Flat mirror', 'Curved mirror', 'Convex lens', 'Concave lens', 'Glass prism'];
const spectrum = ['#ff654c', '#ffa134', '#ffed6d', '#65fa8b', '#4fe4ff', '#7988ff', '#cf83ff'];
// Each target lies on a known outgoing ray, 230 units past the optical axis.
const puzzles = [
  [0, 0, 11],
  [0, 6, -9],
  [2, 12, 0],
  [2, -17, 0],
  [3, 6, 0],
  [3, -8, 0],
  [1, 9, 0],
  [1, -8, 12],
  [4, -8, 0, 0],
  [4, -13, 0, 6],
  [0, -12, 7],
  [4, -18, 0, 3],
];
const rad = Math.PI / 180;
let tool, angle, tilt, target, beam, rotation, drag;
// Paraxial ray transfer at x=480. A spherical mirror also turns the local normal.
// Prism at minimum deviation, apex 36 degrees. Index varies with wavelength.
function ray(id, a, r, color, offset = 0) {
  const slope = Math.tan(a * rad),
    height = 318 * slope + offset,
    y = 220 + height;
  let m = slope,
    dir = 1;
  if (id < 2) {
    dir = -1;
    m = Math.tan((a - 2 * r) * rad) - (id === 1 ? height / 185 : 0);
  } else if (id < 4) m -= height / (id === 2 ? 190 : -360);
  else {
    const index = 1.49 + 0.013 * color;
    const deviation = 2 * Math.asin(index * Math.sin(18 * rad)) - 36 * rad;
    m = Math.tan(a * rad + deviation);
  }
  return { y, dir, m, x: 480 + dir * 230, end: y + 230 * m };
}
function test(u) {
  beam.nextElementSibling.textContent = angle;
  rotation.nextElementSibling.textContent = tilt;
  if (u.free)
    return u.say(
      [
        'Reflection turns twice as fast as the mirror.',
        'Parallel rays meet at a focus.',
        'The ray bends toward the axis.',
        'The ray bends away from the axis.',
        'Violet bends more than red.',
      ][tool],
    );
  const [, a, r, c = 0] = puzzles[u.level],
    { end } = ray(tool, angle, tilt, c);
  if (Math.abs(end - target.end) < 8) {
    u.win('Target lit!');
    tone(850, 0.25);
  } else
    u.say(
      'At the target your ray passes ' +
        (end > target.end ? 'below' : 'above') +
        ' the centre. Adjust by a small amount.',
    );
  if (angle === a && tilt === r) u.d.burst(target.x, target.end, 12);
}
function aim(u, x, y) {
  if (!drag) return;
  if (drag === 1) beam.value = angle = clamp(Math.round(Math.atan2(y - 220, x - 162) / rad), -23, 23);
  else rotation.value = tilt = clamp(Math.round((x - 480) / 3), -22, 22);
  test(u);
}
academy({
  count: puzzles.length,
  start(u) {
    const [id, a, r, c = 0] = puzzles[u.level];
    tool = id;
    angle = 0;
    tilt = 0;
    drag = 0;
    target = ray(id, a, r, c);
    u.task(
      u.free
        ? 'Explore the optics bench'
        : tools[id] +
            ' • Hit the ' +
            (id === 4 ? ['red', '', '', 'green', '', '', 'violet'][c] + ' ' : '') +
            'ring',
      [
        'Drag the source or move its slider.',
        id < 2
          ? 'Turning the mirror changes the reflection by twice the angle.'
          : 'Trace the bend at the centre of the bench.',
        'Try ' + a + '° at the source' + (id < 2 ? ' and ' + r + '° on the mirror.' : '.'),
      ],
      'Aim the white beam. Angles are in degrees.',
    );
    if (u.free)
      u.select(
        'Optic',
        tools,
        (i) => {
          tool = i;
          rotation.parentElement.hidden = i > 1;
          test(u);
        },
        id,
      );
    beam = u.range('Source', -23, 23, 0, (v) => {
      angle = v;
      test(u);
    });
    rotation = u.range('Mirror', -22, 22, 0, (v) => {
      tilt = v;
      test(u);
    });
    rotation.parentElement.hidden = tool > 1;
    u.button('−1°', () => {
      beam.value = angle = Math.max(-23, angle - 1);
      test(u);
    });
    u.button('+1°', () => {
      beam.value = angle = Math.min(23, angle + 1);
      test(u);
    });
  },
  press(u, x, y) {
    drag = tool < 2 && near(x, y, 480, 220, 150) ? 2 : 1;
    aim(u, x, y);
  },
  move: aim,
  release() {
    drag = 0;
  },
  draw({ d, free, level }, t) {
    const { c, line, turn, dot, rect, text, path } = d;
    line(24, 220, 936, 220, '#a0ccee66', 2);
    rect(72, 374, 816, 20, 7, d.brass(374, 20));
    for (let i = 0; i < 80; i++) line(80 + i * 10, 375, 80 + i * 10, i % 5 ? 380 : 386, ink, 2);
    line(480, 220, 480, 374, '#9b7f50', 14);
    const { y } = ray(tool, angle, tilt, 0);
    c.save();
    c.shadowBlur = 16;
    c.shadowColor = 'white';
    if (free && tool !== 4) {
      // A bundle of parallel rays reveals convergence and divergence.
      for (const offset of [-64, -32, 32, 64]) {
        const r = ray(tool, angle, tilt, 0, offset);
        if (Math.abs(r.y - 220) > 138) continue;
        line(162, 220 + offset, 480, r.y, '#fffcbd99', 2);
        line(480, r.y, 480 + r.dir * 500, r.y + r.m * 500, '#84fce9aa', 2);
      }
    }
    line(162, 220, 480, y, paper, 5);
    for (let j = 0; j < (tool === 4 ? 7 : 1); j++) {
      const r = ray(tool, angle, tilt, j),
        color = tool === 4 ? spectrum[j] : aqua;
      c.shadowColor = color;
      line(480, y, 480 + r.dir * 500, y + r.m * 500, color, tool === 4 ? 3 : 5);
    }
    c.restore();
    turn(162, 220, angle * rad, () => {
      rect(-93, -31, 97, 62, 15, d.brass(-31, 62), ink, 3);
      rect(-67, -23, 47, 46, 9, ink);
      dot(-44, 0, 10, aqua);
    });
    turn(480, 220, tool < 2 ? tilt * rad : 0, () => {
      if (tool === 0) rect(-9, -143, 18, 286, 8, paper, aqua, 4);
      if (tool > 0 && tool < 4) {
        const sag = [0, 42, -46, 23][tool];
        c.beginPath();
        c.moveTo(-16, -148);
        c.quadraticCurveTo(-16 + sag, 0, -16, 148);
        c.lineTo(16, 148);
        c.quadraticCurveTo(tool === 1 ? 58 : 16 - sag, 0, 16, -148);
        c.closePath();
        c.fillStyle = tool === 1 ? '#cbf8ffd9' : '#80efff55';
        c.fill();
        c.strokeStyle = aqua;
        c.lineWidth = 4;
        c.stroke();
      }
      if (tool === 4) {
        path([0, -151, -100, 146, 100, 146], '#b4fbff55', aqua, 4);
        path([0, -151, -26, 94, -100, 146], '#ffffff40');
      }
    });
    if (!free) {
      const color = tool === 4 ? spectrum[puzzles[level][3]] : gold;
      dot(target.x, target.end, 22 + 3 * Math.sin(t * 4), null, color, 5);
      dot(target.x, target.end, 6, color);
    }
    text('Source ' + angle + '°', 146, 329, 24, paper);
    text(tools[tool] + (tool < 2 ? '  ' + tilt + '°' : ''), 480, 37, 24, paper);
  },
});
