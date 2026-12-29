import { grass, paving, peak, range, snow, soil } from './ground.js';
import { clamp, fbm, mixColor, noise, polar, smooth } from './paint-kit.js';
import { mist } from './scenes-africa.js';
import {
  area, bird, block, broadleaf, cypress, ferry, flower, grazer, leaves, line, oval, person, rock, sailboat,
  tuft, turned,
} from './props.js';

const eiffel = () => ({
  sun: [232, 40],
  sky: { top: '#3a7fcb', middle: '#94c3e8', low: '#e6edf0', cover: 0.44 },
  air: { haze: '#dce6ec', view: 3400, shadow: '#66789c' },
  land: {
    height: (x, y) => (noise(x * 0.1, y * 0.1) - 0.5) * 0.06,
    color(ink, s) {
      // The long lawns run from the tower (northwest) to the military school (southeast).
      const along = (-s.x + s.y) * 0.7071;
      const side = Math.abs((s.x + s.y) * 0.7071);
      if (side < 21 && Math.abs((along + 400) % 92) > 9) {
        grass(ink, s, ['#6fa048', '#5a8f40', '#86b258']);
        ink.light(Math.floor(along / 5) % 2 ? 1.04 : 0.96);
        return;
      }
      if (side < 62) soil(ink, s, ['#dcccab', '#cdbb98', '#e9dcc0'], 0.2);
      else {
        ink.set('#a9a7a3');
        if (s.d < 120) paving(ink, s.x, s.y, 1.2, 0.12);
      }
    },
  },
  landmarks(brush) {
    brush.facade(315, 390, { width: 132, height: 336, z: 0 }, (g, t) => {
      const [iron, dark, light] = [t('#8f6d4d', 0.75), t('#6a4d36', 0.35), t('#b08a63', 1.05)];
      const half = (h) => 62 * Math.exp(-h / 88) + 2.6 - h * 0.004;
      // Two legs up to the second floor, then one tapering tower.
      const leg = (side, from, to, wide) => {
        const path = [];
        for (let h = from; h <= to; h += 4) path.push([side * half(h), -h]);
        for (let h = to; h >= from; h -= 4) path.push([side * Math.max(0, half(h) - wide(h)), -h]);
        return `M${path.map((point) => point.join(' ')).join('L')}Z`;
      };
      const wide = (h) => 25 * Math.exp(-h / 150);
      for (const side of [-1, 1]) {
        area(g, leg(side, 0, 116, wide), side < 0 ? iron : dark);
        for (let h = 0; h < 112; h += 7) {
          const [a, b] = [half(h), half(h + 7)];
          line(g, `M${side * a} ${-h}L${side * (b - wide(h + 7))} ${-h - 7}M${side * (a - wide(h))} ${-h}L${side * b} ${-h - 7}`, side < 0 ? light : iron, 0.8);
        }
      }
      area(g, `M${Array.from({ length: 41 }, (_, i) => `${-half(116 + i * 4.6)} ${-116 - i * 4.6}`).join('L')}L${Array.from({ length: 41 }, (_, i) => `${half(300 - i * 4.6)} ${-300 + i * 4.6}`).join('L')}Z`, iron);
      for (let h = 118; h < 296; h += 6) {
        const [a, b] = [half(h), half(h + 6)];
        line(g, `M${-a} ${-h}L${b} ${-h - 6}M${a} ${-h}L${-b} ${-h - 6}`, h % 12 ? light : dark, 0.6);
      }
      area(g, `M0-120L${half(116)}-116L${half(300)}-300L0-300Z`, t('#5b412d', 0.2, 0.4));
      // The great arch between the feet.
      line(g, 'M-37-2Q-34-50 0-51T37-2', iron, 3);
      line(g, 'M-39-14Q-34-47 0-55T39-14', light, 1);
      for (const [h, w, tall] of [[57, 38, 7], [115, 21, 6], [276, 6.5, 5]]) {
        block(g, -w, -h - tall, w * 2, tall, dark);
        block(g, -w - 1, -h - tall, (w + 1) * 2, 1.4, light);
        for (let i = 0; i < 16; i++) block(g, -w + 1 + (i * (w * 2 - 2)) / 16, -h - tall + 2.4, (w * 2) / 26, tall - 3, t('#c7a57c', 0.8));
      }
      turned(g, t, 0, -281, [[4, 0], [4, 6], [2.4, 10], [0.8, 14], [0.5, 50]], '#8f6d4d', { flip: true });
      for (const side of [-1, 1]) block(g, side * 53 - 14, -4, 28, 5, t('#cfc6b6', 0.7));
    });
    const palaceStreet = (from, to, distance) => {
      for (let bearing = from; bearing < to; bearing += 7.2) {
        const [x, y] = polar(bearing, distance / Math.max(0.55, Math.abs(Math.sin((bearing - 315) * 0.01745))));
        const turn = Math.sin((bearing - 315) * 0.01745) > 0 ? 225 : 45;
        const h = 17 + brush.between(0, 3);
        const order = Math.hypot(x, y);
        brush.box(x, y, 24, 14, 0, h, brush.pick(['#e9dfca', '#e2d6bf', '#efe7d6']), {
          turn,
          decorate(wall) {
            if (wall.length < 20) return;
            wall.box(0, 0, wall.length, 3.8, '#cbbfa8');
            for (let u = 1; u < wall.length - 2; u += 3.2) {
              wall.arch(u, 0.3, 1.9, 3, '#4a4d55');
              for (let v = 5; v < wall.height - 2.4; v += 3.3) {
                wall.box(u, v, 1.4, 2.2, '#5a6672');
                wall.box(u - 0.2, v - 0.1, 1.8, 0.5, '#3b3d44');
              }
            }
            wall.box(0, wall.height - 0.6, wall.length, 0.6, '#f6f0e2');
          },
        });
        brush.box(x, y, 23, 13, h, h + 4.4, '#6b7785', { turn, taper: 0.8, top: '#5d6873', order: order - 0.1 });
        for (const u of [-8, 0, 8]) {
          const [cx, cy] = polar(turn + 90, u);
          brush.box(x + cx, y + cy, 1.4, 1, h + 3.6, h + 6.6, '#c98a66', { turn, order: order - 0.2 });
        }
      }
    };
    palaceStreet(24, 78, 92);
    palaceStreet(192, 248, 92);
    brush.facade(135, 330, { width: 170, height: 48, z: 0 }, (g, t) => {
      // The military school at the far end.
      block(g, -80, -18, 160, 19, t('#e6dbc6', 0.7));
      area(g, 'M-80-18L-76-26H76L80-18Z', t('#6b7785', 0.7));
      block(g, -16, -25, 32, 26, t('#efe6d4', 0.85));
      area(g, 'M-15-25Q-14-42 0-43Q14-42 15-25Z', t('#5d6873', 0.8));
      block(g, -2, -47, 4, 5, t('#d8c9a4', 0.9));
      for (let i = 0; i < 30; i++) for (const v of [-15, -8]) if (Math.abs(-77 + i * 5.3) > 16) block(g, -77 + i * 5.3, v, 2.4, 5, t('#5a6672', 0.5));
      for (let i = 0; i < 8; i++) block(g, -14 + i * 3.8, -23, 1.2, 22, t('#cbbfa8', 0.5));
    });
    for (const side of [-1, 1]) for (let along = -250; along < 340; along += 15) {
      for (const out of [31, 47]) {
        const [x, y] = [(-along + side * out) * 0.7071, (along + side * out) * 0.7071];
        const distance = Math.hypot(x, y);
        if (distance > 12) brush.sprite((Math.atan2(x, y) * 180) / Math.PI, distance, broadleaf(brush.between(11, 13.5), brush.pick(['#5d8a42', '#6d9a48', '#4f7d3c'])), { reach: 7, shade: 3.2 });
      }
    }
    brush.scatter(60, [9, 190], (bearing, distance) => brush.sprite(bearing, distance, person(brush.pick(['#d4574a', '#3f6fa8', '#f0b53c', '#5d9a72', '#e8e2d6', '#8f5bb0']), { pack: brush.pick([null, null, '#4d5a6b']) }), { reach: 1, shade: 0.35 }), { where: (x, y) => Math.abs((x + y) * 0.7071) < 60 });
    // A picnic, a lamp and a bench.
    brush.sprite(338, 11, (g, t, random) => {
      area(g, 'M-1.700-.02L-1.200-.34L1.300-.34L1.700-.02Z', t('#d4483f', 0.95));
      for (let i = 0; i < 5; i++) line(g, `M${-1.4 + i * 0.66}-.02L${-1 + i * 0.5}-.34`, t('#f6efe2', 1), 0.07);
      oval(g, 0.3, -0.3, 0.32, 0.14, t('#a87443', 0.9));
      line(g, 'M-.5-.26L.1-.36', t('#e2b266', 1), 0.09);
      for (const [x, coat] of [[-1.1, '#3f8fb0'], [1.2, '#f0b53c']]) {
        g.save();
        g.translate(x, -0.1);
        g.scale(1, 0.72);
        person(coat, { h: 1.35 })(g, t, random);
        g.restore();
      }
    }, { reach: 3 });
    for (const bearing of [282, 355, 160]) brush.sprite(bearing, 20, (g, t) => {
      line(g, 'M0 0V-4', t('#2f3b38', 0.5), 0.14);
      area(g, 'M-.26-4L-.36-4.700L0-5.100L.36-4.700L.26-4Z', t('#fbeec2', 1));
      line(g, 'M-.36-4.700H.36M0-5.100V-5.300', t('#2f3b38', 0.5), 0.08);
    }, { reach: 2, shade: 0.4 });
    for (let i = 0; i < 9; i++) brush.sprite(300 + i * 5, 60 + i * 6, bird(0.7, '#6b727c'), { z: 14 + (i % 3) * 5 });
  },
});

const colosseum = () => {
  const center = polar(18, 128);
  const [long, short] = [94, 78];
  const ring = (scale, count) => Array.from({ length: count }, (_, i) => {
    const turn = (i / count) * Math.PI * 2;
    return [center[0] + Math.cos(turn) * long * scale, center[1] + Math.sin(turn) * short * scale];
  });
  return {
    sun: [246, 34],
    sky: { top: '#2f7acb', middle: '#8dc0ea', low: '#f0e8da', cover: 0.24 },
    air: { haze: '#eadfcb', view: 3200, warmth: '#fff0d2', shadow: '#7a6a88' },
    land: {
      height: (x, y) => (noise(x * 0.5, y * 0.5) - 0.5) * 0.08 + smooth(70, 190, -y) * 9 + smooth(80, 240, -x) * 14,
      color(ink, s) {
        if (s.z > 1.6) {
          grass(ink, s, ['#8a9f55', '#6f8b46', '#b3b06c']);
          return;
        }
        ink.set('#a8a196').mix('#8c857c', noise(s.x * 0.2, s.y * 0.2));
        if (s.d < 80) paving(ink, s.x + Math.sin(s.y) * 0.2, s.y, 0.75, 0.3);
      },
    },
    landmarks(brush) {
      const [outer, inner] = [ring(1, 72), ring(0.86, 72)];
      const stone = ['#d9c09a', '#cfb48c', '#e2cba6'];
      const arches = (rows) => (wall) => {
        for (let row = 0; row < rows; row++) {
          const v = row * 11.6;
          if (v + 10 > wall.height) break;
          wall.box(0, v + 10.4, wall.length, 1.1, '#efdcba');
          wall.box(0, v + 9.6, wall.length, 0.4, '#a98f6a');
          if (row < 3) wall.arch(wall.length * 0.24, v + 0.6, wall.length * 0.52, 8, row ? '#5b4637' : '#3f3029');
          else for (const u of [0.42]) wall.box(wall.length * u, v + 4, wall.length * 0.17, 2, '#5b4637');
          for (const u of [0.02, 0.88]) wall.box(wall.length * u, v, wall.length * 0.09, 9.6, '#e8d2ae');
        }
      };
      for (let i = 0; i < 72; i++) {
        const j = (i + 1) % 72;
        const [a, b] = [outer[i], outer[j]];
        const [c, d] = [inner[i], inner[j]];
        // The tall outer wall is only left on the north side. Elsewhere the lower ring shows.
        const angle = (i / 72) * 360;
        const isTall = angle > 238 || angle < 66;
        const ragged = isTall ? 22 + 25 * smooth(238, 262, angle < 66 ? 304 - angle : angle) : 0;
        if (ragged) brush.add(Math.hypot(a[0], a[1]), () => {
          brush.wall(b, a, 0, ragged, stone[i % 3], arches(4));
          // The inside of the far wall.
          brush.wall(a, b, 0, ragged - 4, '#b89a76', arches(3));
        });
        const h = 31 + noise(i * 0.7, 4) * 6;
        brush.add(Math.hypot(c[0], c[1]), () => {
          brush.wall(d, c, 0, h, stone[(i + 1) % 3], (wall) => {
            arches(2)(wall);
            if (h > 30.5) wall.arch(wall.length * 0.36, 25, wall.length * 0.28, 3.6, '#5b4637');
          });
          brush.wall(c, d, 0, h - 5, '#a98d6c', arches(2));
        });
      }
      brush.facade(300, 62, { width: 30, height: 23, below: 1 }, (g, t) => {
        // The Arch of Constantine.
        block(g, -13, -21, 26, 22, t('#ddd0b8', 0.85));
        for (const [x, w, h] of [[0, 6.4, 11.4], [-8.4, 3.4, 7.4], [8.4, 3.4, 7.4]]) {
          area(g, `M${x - w / 2} 1V${-h + w / 2}A${w / 2} ${w / 2} 0 0 1 ${x + w / 2} ${-h + w / 2}V1Z`, t('#6b7f8e', 0.7));
          line(g, `M${x - w / 2} 0V${-h + w / 2}A${w / 2} ${w / 2} 0 0 1 ${x + w / 2} ${-h + w / 2}V0`, t('#b8a88c', 0.6), 0.5);
        }
        for (const x of [-12, -5, 5, 12]) turned(g, t, x, 0, [[0.9, 0], [0.9, 2.6], [0.5, 2.8], [0.45, 12.5], [0.8, 13.3]], '#efe5d0', { shady: 0.35 });
        block(g, -13.6, -14.4, 27.2, 1.2, t('#efe5d0', 1));
        block(g, -5.4, -19.8, 10.8, 4, t('#cbbca0', 0.6));
        for (let i = 0; i < 4; i++) line(g, `M-4.600 ${-19 + i * 0.85}h9.2`, t('#8f8068', 0.5), 0.22);
        for (const x of [-9.4, 9.4]) for (const u of [-1.7, 1.7]) block(g, x + u - 1.2, -19.6, 2.4, 3.4, t('#b8a88c', 0.55));
        block(g, -13.4, -21.6, 26.8, 0.8, t('#efe5d0', 1));
      });
      const pine = (h) => (g, t, random) => {
        area(g, `M${-h * 0.025} 0L${-h * 0.014} ${-h * 0.7}h${h * 0.03}L${h * 0.03} 0Z`, t('#7a573d', 0.5));
        for (const x of [-0.2, 0, 0.2]) line(g, `M0 ${-h * 0.62}L${h * x} ${-h * 0.8}`, t('#7a573d', 0.5), h * 0.016);
        leaves(g, t, random, 0, -h * 0.86, h * 0.34, h * 0.115, '#4c7540', { count: 90, dab: 0.36 });
      };
      for (const [bearing, distance, h] of [[322, 58, 16], [334, 72, 18], [286, 48, 15], [274, 64, 17], [262, 46, 15], [226, 60, 17], [208, 74, 18], [94, 70, 16], [104, 62, 17], [118, 80, 18], [150, 66, 17], [166, 82, 17]]) brush.sprite(bearing, distance, pine(h), { reach: 8, shade: 3 });
      for (const [bearing, distance] of [[242, 72], [247, 76], [252, 71], [186, 60], [191, 64], [134, 56]]) brush.sprite(bearing, distance, cypress(13), { reach: 3, shade: 1 });
      // Ruined columns of the old forum on the hill.
      for (const [i, bearing] of [230, 233.5, 237, 214, 217].entries()) brush.sprite(bearing, 84, (g, t) => {
        turned(g, t, 0, 0, [[1.1, 0], [0.8, 0.8], [0.68, i === 3 ? 6 : 12], [1.1, i === 3 ? 6.4 : 13.2]], '#efe6d6', { shady: 0.35 });
        if (i < 3) block(g, -3.4, -14.8, 6.8, 1.7, t('#e6dac4', 0.8));
      }, { reach: 5, shade: 1.4 });
      for (let bearing = 126; bearing < 206; bearing += 9) {
        const [x, y] = polar(bearing, 150);
        const h = brush.between(12, 19);
        brush.box(x, y, 21, 12, 5, 5 + h, brush.pick(['#e2a878', '#e9c294', '#d9906c', '#efd6ae']), {
          turn: bearing + 180,
          decorate(wall) {
            if (wall.length < 18) return;
            for (let u = 2; u < wall.length - 2; u += 3.6) for (let v = 1.4; v < wall.height - 2; v += 3.8) {
              wall.box(u, v, 1.3, 2.2, '#5b5048');
              wall.box(u - 0.5, v, 0.45, 2.2, '#5f7f62');
              wall.box(u + 1.35, v, 0.45, 2.2, '#5f7f62');
            }
          },
        });
        brush.gable(x, y, 21, 12, 5 + h, 8 + h, '#b8654a', { turn: bearing + 180, order: 149 });
      }
      brush.scatter(60, [9, 48], (bearing, distance) => brush.sprite(bearing, distance, person(brush.pick(['#d4574a', '#3f6fa8', '#f0b53c', '#5d9a72', '#f3efe6', '#e06a9a']), { hat: brush.pick([null, '#f0ece2', '#c8452f']), pack: brush.pick([null, '#4d5a6b']) }), { reach: 1, shade: 0.35 }));
      brush.sprite(338, 15, (g, t) => {
        area(g, 'M-1.300-.5Q-1.360-1.200-.9-1.250H.9Q1.360-1.200 1.300-.5Z', t('#7fc4b8', 0.95));
        area(g, 'M-.8-1.220Q-.7-1.780-.3-1.800H.4Q.72-1.760.86-1.220Z', t('#f3efe6', 0.9));
        area(g, 'M-.66-1.240Q-.56-1.680-.1-1.700V-1.240ZM.02-1.700H.36Q.6-1.660.7-1.240H.02Z', t('#5a7280', 0.8));
        for (const x of [-0.8, 0.8]) {
          oval(g, x, -0.3, 0.3, 0.3, t('#26272b', 0.4));
          oval(g, x, -0.3, 0.14, 0.14, t('#c9ccd0', 1));
        }
        oval(g, 1.2, -0.85, 0.09, 0.12, t('#fff4c8', 1));
      }, { reach: 2, shade: 1.3 });
      for (let i = 0; i < 6; i++) brush.sprite(40 + i * 6, 90, bird(1, '#5b616b'), { z: 52 + (i % 3) * 5 });
    },
  };
};

const stonehenge = () => {
  const center = polar(50, 27);
  return {
    sun: [50, 5],
    sky: { top: '#5a7fb8', middle: '#c9a9b8', low: '#ffcf8f', glow: '#ffc470', cover: 0.55, cloud: '#ffe0bd', cloudShade: '#8f86a4' },
    air: { haze: '#f2c79a', view: 3000, warmth: '#ffd8a4', shadow: '#6a6a90', ambient: 0.56 },
    land: {
      height: (x, y) => (fbm(x * 0.006, y * 0.006, 3) - 0.5) * 16 * smooth(60, 700, Math.hypot(x, y)) + (noise(x * 0.3, y * 0.3) - 0.5) * 0.12
        - 0.9 * smooth(3, 0, Math.abs(Math.hypot(x - center[0], y - center[1]) - 48)) + peak(x, y, polar(300, 170), 17, 4.5, 0.6) + peak(x, y, polar(312, 200), 16, 4, 0.6) + peak(x, y, polar(160, 210), 18, 5, 0.6),
      color(ink, s) {
        grass(ink, s, ['#7d9a4c', '#64863f', '#a9b167']);
        // Long morning shadows reach towards you from the stones.
        const [dx, dy] = [s.x - center[0], s.y - center[1]];
        const across = dx * Math.cos(50 * 0.01745) - dy * Math.sin(50 * 0.01745);
        const behind = -(dx * Math.sin(50 * 0.01745) + dy * Math.cos(50 * 0.01745));
        if (behind > 0 && behind < 46 && Math.abs(across) < 16) ink.light(1 - 0.3 * smooth(0.1, 0.5, Math.sin(across * 1.9) + 0.2) * smooth(46, 20, behind));
        ink.mix('#c4b48a', smooth(1.4, 0.8, Math.abs(Math.hypot(s.x, s.y + 40) - 40) + noise(s.x, s.y) * 0.5) * 0.8);
      },
    },
    landmarks(brush) {
      const greys = ['#a39b8f', '#948d84', '#b3aa9c', '#8b867f'];
      const stone = (x, y, w, d, low, high, turn, taper = 0.88) => brush.box(x, y, w, d, low, high, brush.pick(greys), { turn, taper, top: '#b8b09f' });
      const decorated = (x, y, w, d, low, high, turn) => brush.box(x, y, w, d, low, high, brush.pick(greys), {
        turn,
        decorate(wall) {
          for (let i = 0; i < 7; i++) wall.line(brush.between(0, wall.length), brush.between(0, wall.height), brush.between(0, wall.length), brush.between(0, wall.height), i % 2 ? '#7d776f' : '#b5ac9c', 0.05, 0.4);
          for (let i = 0; i < 4; i++) wall.box(brush.between(0, wall.length * 0.8), brush.between(0, wall.height * 0.8), 0.3, 0.16, '#a9a95f', 0.6);
        },
      });
      const standing = new Set([0, 1, 2, 3, 4, 5, 6, 7, 10, 11, 14, 16, 21, 22, 23, 27, 28, 29]);
      for (let i = 0; i < 30; i++) {
        const bearing = 50 + i * 12;
        const [dx, dy] = polar(bearing, 15);
        const [x, y] = [center[0] + dx, center[1] + dy];
        if (standing.has(i)) decorated(x, y, 2.1, 1.1, -0.2, 4.1, bearing);
        else if (i % 3) stone(x + dx * 0.1, y + dy * 0.1, 3.4, 1.3, -0.2, 0.8, bearing + 40);
        if (standing.has(i) && standing.has((i + 1) % 30) && i !== 10 && i !== 22) {
          const [lx, ly] = polar(bearing + 6, 14.9);
          brush.box(center[0] + lx, center[1] + ly, 3.2, 1.1, 4.1, 4.95, brush.pick(greys), { turn: bearing + 6, order: Math.hypot(center[0] + lx, center[1] + ly) - 0.4 });
        }
      }
      // Five taller pairs stand inside, in a horseshoe that opens to the sunrise.
      for (const [turn, h] of [[230, 7.3], [182, 6.6], [278, 6.6], [134, 6], [326, 6]]) {
        const [cx, cy] = polar(turn, 6.6).map((part, i) => part + center[i]);
        for (const side of [-1.35, 1.35]) {
          const [sx, sy] = polar(turn + 90, side);
          if (turn === 278 && side > 0) continue;
          decorated(cx + sx, cy + sy, 2.1, 1.2, -0.2, h - 0.9, turn);
        }
        if (turn !== 278) brush.box(cx, cy, 4.9, 1.3, h - 0.9, h, '#a39b8f', { turn, order: Math.hypot(cx, cy) - 0.6 });
      }
      brush.scatter(16, [10, 40], (bearing, distance) => brush.sprite(bearing, distance, rock(brush.between(0.8, 2), '#9d968a'), { reach: 2, shade: 0.7 }), { from: 22, to: 80 });
      const [hx, hy] = [center[0] + polar(50, 77)[0], center[1] + polar(50, 77)[1]];
      stone(hx, hy, 2.6, 2.2, 0, 4.7, 20, 0.6);
      brush.scatter(34, [34, 130], (bearing, distance) => brush.sprite(bearing, distance, grazer(0.85, 'sheep', '#f0ebe0'), { reach: 1.4, shade: 0.55, flip: brush.random() < 0.5 }), { from: 130, to: 330 });
      brush.scatter(40, [330, 700], (bearing, distance) => brush.sprite(bearing, distance, broadleaf(brush.between(12, 20), '#5b7d42'), { reach: 12 }), { from: 95, to: 380 });
      brush.scatter(170, [3.8, 26], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.75 ? tuft(brush.between(0.2, 0.45), brush.pick(['#8fa857', '#b0ad62'])) : flower(0.3, brush.pick(['#f7f4ea', '#f6d455', '#d0405a'])), { reach: 0.6 }), { where: (x, y) => Math.hypot(x - center[0], y - center[1]) > 17 });
      for (const [bearing, coat] of [[8, '#3f6fa8'], [12, '#d4574a'], [96, '#f0b53c']]) brush.sprite(bearing, 21, person(coat), { reach: 1, shade: 0.4 });
      for (let i = 0; i < 7; i++) brush.sprite(20 + i * 5, 70, bird(1, '#3b3a46'), { z: 14 + (i % 3) * 4 });
    },
  };
};

const santorini = () => ({
  sun: [284, 13],
  sky: { top: '#3f74bd', middle: '#d39aa8', low: '#ffc98a', glow: '#ffc06a', cover: 0.24, cloud: '#ffdcbc', cloudShade: '#b0809c' },
  air: { haze: '#f7c698', view: 9000, warmth: '#ffd9ae', shadow: '#6c6aa0', ambient: 0.6 },
  eye: 2.2,
  land: {
    water: -112,
    shallows: 6,
    detail: 1.012,
    height(x, y) {
      const d = Math.hypot(x, y);
      // A flat terrace on the rim of a cliff: the sea lies to the west, the village climbs to the east.
      const rim = Math.min(-9, -12 - (noise(y * 0.03, 5) - 0.5) * 12 - Math.sin(y * 0.012) * 26);
      let z = x > rim ? 0 : -(rim - x) * 1.45 - (noise(x * 0.06, y * 0.06)) * 9;
      if (x > 8) z += smooth(8, 90, x) * 26 + (noise(x * 0.04, y * 0.04) - 0.5) * 5 * smooth(8, 40, x);
      if (Math.abs(y) > 190) z -= smooth(190, 620, Math.abs(y)) * 70 * (x < 60 ? 1 : 0.5);
      if (x > 260) z -= (x - 260) * 0.35;
      const caldera = Math.hypot(x + 6200, y * 0.8 + 900);
      z = Math.max(z, -140);
      if (d > 1800) {
        z = Math.max(z, -140 + smooth(1500, 600, Math.hypot(x + 3300, y + 1500)) * (150 + noise(x * 0.004, y * 0.004) * 90));
        z = Math.max(z, -140 + smooth(900, 0, Math.abs(caldera - 1900)) * (260 + noise(x * 0.002, y * 0.002) * 160) * smooth(-300, 900, y));
      }
      return z;
    },
    color(ink, s) {
      if (s.d < 9.5) {
        ink.set('#e9dfd0').mix('#d6cbbc', noise(s.x, s.y) * 0.5);
        paving(ink, s.x + noise(s.x * 0.7, s.y * 0.7), s.y + noise(s.y * 0.7, s.x * 0.7), 0.9, -0.12);
        return;
      }
      // Dry earth on top of the rim gives way to bands of red and black rock down the cliff.
      const earth = s.d < 700 ? Math.max(smooth(-7, -0.5, s.z), smooth(-4, 6, s.x)) : 0;
      ink.set('#8d5a4c').mix('#5b4346', smooth(0.4, 0.65, noise(s.z * 0.09 + noise(s.x * 0.02, s.y * 0.02) * 2, 3))).mix('#cfae92', smooth(0.6, 0.8, noise(s.z * 0.16, 8)) * 0.8);
      ink.light(0.85 + noise(s.x * 0.1 + s.y * 0.1, s.z * 0.1) * 0.3);
      if (earth > 0) {
        const { r, g, b } = ink;
        soil(ink, s, ['#cdb698', '#b79c7e', '#8f9468'], 0.09);
        ink.mix([r, g, b], 1 - earth);
      }
    },
  },
  water: { deep: '#27557f', shallow: '#4c8f9c', ripple: 0.8, foam: 0.6 },
  covers: [60, 24, 12],
  landmarks(brush) {
    const white = ['#fdfaf4', '#f6f0ea', '#fff8ee'];
    const house = (bearing, distance, w, h, { dome = false, base = null, color = brush.pick(white) } = {}) => {
      const [x, y] = polar(bearing, distance);
      const low = (base ?? brush.ground(x, y)) - 2;
      brush.box(x, y, w, w * 0.8, low, low + h + 2, color, {
        turn: bearing + 180 + brush.between(-24, 24), top: '#fffdf8',
        decorate(wall) {
          if (wall.length < w * 0.7) return;
          wall.arch(wall.length * 0.38, 2, 0.95, 2.1, brush.pick(['#2f6fb0', '#2f6fb0', '#7a4f3a']));
          wall.box(wall.length * 0.12, 3, 0.7, 0.9, '#3f7fb8');
          if (wall.length > 5) wall.box(wall.length * 0.74, 3, 0.7, 0.9, '#3f7fb8');
        },
      });
      if (dome) brush.sprite(bearing, distance - w * 0.4 - 0.2, (g, t) => {
        const r = w * 0.4;
        block(g, -r * 1.04, -r * 0.35, r * 2.08, r * 0.4, t('#fdfaf4', 0.8));
        turned(g, t, 0, -r * 0.32, [[r, 0], [r * 0.96, r * 0.3], [r * 0.8, r * 0.6], [r * 0.5, r * 0.88], [r * 0.12, r]], '#2f74c4', { shady: 0.3 });
        line(g, `M0 ${-r * 1.3}v${-r * 0.42}M${-r * 0.13} ${-r * 1.55}h${r * 0.26}`, t('#fdfaf4', 1), r * 0.05);
      }, { z: low + h + 2, reach: w });
    };
    for (let i = 0; i < 74; i++) {
      const bearing = brush.between(8, 172);
      house(bearing, brush.between(17, 105), brush.between(4.5, 8), brush.between(3, 5.5), { dome: i % 6 === 0 });
    }
    for (const [bearing, distance, w, h, dome, base] of [[338, 20, 6, 3.6, true, -4], [346, 26, 7, 4, false, -3], [328, 27, 6, 3.4, false, -10], [352, 34, 7, 5, true, -2], [333, 38, 7, 4, false, -9], [341, 47, 8, 5, true, -6], [321, 35, 5, 3, false, -15], [210, 22, 6, 3.4, false, -4], [202, 28, 7, 4, true, -3], [216, 31, 6, 3.2, false, -9], [196, 36, 7, 4.4, false, -1], [206, 44, 8, 4.6, true, -5]]) house(bearing, distance, w, h, { dome, base });
    // A bell tower with three bells.
    brush.sprite(358, 24, (g, t) => {
      block(g, -2.3, -7.5, 4.6, 8, t('#fdfaf4', 0.95));
      block(g, 1.1, -7.5, 1.2, 8, t('#fdfaf4', 0.3));
      for (const [x, y] of [[-1, -4], [1, -4], [0, -6.6]]) {
        area(g, `M${x - 0.55} ${y + 1.6}V${y}A.55.55 0 0 1 ${x + 0.55} ${y}V${y + 1.6}Z`, t('#8fb4d8', 0.9));
        area(g, `M${x - 0.3} ${y + 0.9}Q${x - 0.16} ${y + 0.1} ${x} ${y + 0.1}T${x + 0.3} ${y + 0.9}Z`, t('#c99a3f', 1));
      }
      line(g, 'M0-7.500V-8.900M-.4-8.400H.4', t('#fdfaf4', 1), 0.14);
    }, { reach: 4, z: 0 });
    for (const [bearing, distance] of [[18, 74], [152, 58]]) brush.sprite(bearing, distance, (g, t) => {
      turned(g, t, 0, 0, [[3.4, 0], [3, 7]], '#fdfaf4', { shady: 0.35 });
      area(g, 'M-3.500-6.900L0-10.500L3.500-6.900Z', t('#a5764f', 0.8));
      for (let i = 0; i < 12; i++) line(g, `M0-7.800l${Math.cos(i * 0.524) * 5.4} ${Math.sin(i * 0.524) * 5.4}`, t('#6d5138', 0.6), 0.14);
      for (let i = 0; i < 12; i += 2) area(g, `M${Math.cos(i * 0.524) * 2.4} ${-7.8 + Math.sin(i * 0.524) * 2.4}L${Math.cos(i * 0.524) * 5.2} ${-7.8 + Math.sin(i * 0.524) * 5.2}L${Math.cos(i * 0.524 + 0.4) * 4.6} ${-7.8 + Math.sin(i * 0.524 + 0.4) * 4.6}Z`, t('#fbf3e4', 1));
    }, { reach: 7 });
    // The low white wall of the terrace, with pots of flowers on it.
    for (let bearing = 184; bearing < 356; bearing += 8) {
      const [a, b] = [polar(bearing, 6.4), polar(bearing + 8, 6.4)];
      brush.solid([a, polar(bearing, 6.9), polar(bearing + 8, 6.9), b].reverse(), 0, 0.85, '#fbf6ee', { top: '#fffdf8', order: 6.65 });
      if (bearing % 32 === 24) brush.sprite(bearing + 4, 6.6, (g, t, random) => {
        area(g, 'M-.22 0L-.3-.42H.3L.22 0Z', t('#c66f4a', 0.85));
        leaves(g, t, random, 0, -0.66, 0.42, 0.3, '#5d8a4a', { count: 26 });
        for (let i = 0; i < 20; i++) oval(g, (random() - 0.5) * 0.8, -0.44 - random() * 0.5, 0.055, 0.05, t('#e0457c', 1));
      }, { z: 0.85, reach: 0.8 });
    }
    // A square post closes the wall at each end.
    for (const bearing of [184, 0]) brush.box(...polar(bearing, 6.65), 0.62, 0.62, 0, 1.12, '#fbf6ee', { turn: bearing + 180, top: '#fffdf8', order: 6.3 });
    brush.sprite(292, 5.4, (g, t) => {
      // A cat enjoys the sunset.
      area(g, 'M-.18 0Q-.24-.3-.06-.36Q-.1-.5-.08-.58L-.03-.53H.04L.1-.58Q.12-.44.07-.36Q.22-.26.18 0Z', t('#e2934a', 0.8));
      line(g, 'M.16-.02Q.4-.02.36-.2', t('#e2934a', 0.7), 0.05);
    }, { z: 0.85, reach: 0.5 });
    brush.sprite(28, 7.5, (g, t, random) => {
      line(g, 'M0 0Q-.2-1.400.3-2.400M.1-1.200Q.7-2 1.300-2.500', t('#7a573d', 0.6), 0.12);
      for (const [x, y, w] of [[0.2, -2.7, 0.9], [1.2, -2.7, 0.8], [-0.5, -2.4, 0.7]]) leaves(g, t, random, x, y, w, 0.5, '#d83f86', { count: 60, dab: 0.2, from: 0.4 });
    }, { reach: 3 });
    for (const [bearing, distance, w] of [[262, 950, 62], [248, 1500, 70]]) brush.sprite(bearing, distance, ferry(w, '#f7f4ec', '#2f5f9a'), { z: -112, reach: 60 });
    for (const [bearing, distance] of [[276, 620], [300, 800], [234, 700], [312, 1200]]) brush.sprite(bearing, distance, sailboat(16), { z: -112, reach: 12 });
    for (let i = 0; i < 6; i++) brush.sprite(268 + i * 6, 60, bird(1.1, '#5b5868'), { z: 9 + (i % 3) * 4 });
  },
});

const windmill = (h, brand = '#6b4a35') => (g, t) => {
  turned(g, t, 0, 0, [[h * 0.2, 0], [h * 0.19, h * 0.1], [h * 0.115, h * 0.6]], brand, { shady: 0.25 });
  for (let i = 1; i < 12; i++) line(g, `M${-h * (0.195 - i * 0.0066)} ${-i * h * 0.05}h${h * (0.39 - i * 0.0132)}`, t('#3b2a1e', 0.4, 0.4), h * 0.003);
  block(g, -h * 0.215, -h * 0.2, h * 0.43, h * 0.016, t('#f3efe2', 1));
  area(g, `M${-h * 0.13} ${-h * 0.59}Q${-h * 0.1} ${-h * 0.72} 0 ${-h * 0.73}Q${h * 0.1} ${-h * 0.72} ${h * 0.13} ${-h * 0.59}Z`, t('#4b3a2c', 0.6));
  area(g, `M${-h * 0.03} 0V${-h * 0.085}H${h * 0.03}V0Z`, t('#2f6b4a', 0.9));
  for (const [x, y] of [[-0.1, 0.1], [0.09, 0.1], [0, 0.3], [0, 0.45]]) block(g, h * (x - 0.014), -h * (y + 0.04), h * 0.028, h * 0.04, t('#f3efe2', 1));
  g.save();
  g.translate(0, -h * 0.65);
  g.rotate(0.42);
  for (let i = 0; i < 4; i++) {
    g.rotate(Math.PI / 2);
    line(g, `M0 0V${-h * 0.46}`, t('#d8cbb0', 0.9), h * 0.012);
    for (let j = 0; j < 11; j++) line(g, `M0 ${-h * (0.08 + j * 0.036)}h${h * 0.075}`, t('#c9bb9c', 0.9), h * 0.0045);
    for (const x of [0.026, 0.05, 0.075]) line(g, `M${h * x} ${-h * 0.08}V${-h * 0.445}`, t('#c9bb9c', 0.9), h * 0.004);
    area(g, `M0 ${-h * 0.09}h${h * 0.072}V${-h * 0.32}H0Z`, t('#e9dfc8', 1, 0.55));
  }
  oval(g, 0, 0, h * 0.02, h * 0.02, t('#d9a93f', 1));
  g.restore();
};

const kinderdijk = () => ({
  sun: [218, 36],
  sky: { top: '#4a87c9', middle: '#9cc5e6', low: '#e9f0ee', cover: 0.62, cloudShade: '#8fa0b4' },
  air: { haze: '#dfe9e8', view: 3600, shadow: '#5f7490' },
  eye: 2.6,
  land: {
    water: -0.7,
    shallows: 1.6,
    height(x, y) {
      // Two long canals beside the path you stand on, and small ditches in the fields.
      const canal = (at, wide) => smooth(wide + 1.6, wide - 0.6, Math.abs(x - at - Math.sin(y * 0.006) * 14 + Math.sin(0) * 14));
      const ditch = Math.abs(x) > 60 ? smooth(1.8, 0.8, Math.abs(((y + 4000) % 74) - 37)) : 0;
      return (noise(x * 0.3, y * 0.3) - 0.5) * 0.14 - Math.max(canal(-24, 14), canal(26, 13)) * 2.6 - ditch * 1.3 - smooth(48, 70, Math.abs(x)) * 0.1;
    },
    color(ink, s) {
      const path = smooth(1.9, 1.5, Math.abs(s.x - Math.sin(s.y * 0.006) * 14));
      grass(ink, s, ['#7bab4a', '#5f9440', '#a0c062']);
      if (s.d > 200) ink.mix('#c3cf74', smooth(0.5, 0.6, noise(Math.floor((s.y + 4000) / 74) * 3.3, Math.sign(s.x) * 5)) * 0.6);
      ink.mix('#c9bda8', path);
    },
  },
  water: { deep: '#3c5f70', shallow: '#6c8d72', ripple: 0.45, foam: 0 },
  landmarks(brush) {
    const mills = [[334, 88, 27], [341, 150, 27], [345, 226, 28], [348, 330, 28], [30, 98, 27], [22, 168, 28], [17, 262, 27], [14, 380, 28], [203, 110, 27], [196, 190, 28], [157, 120, 27], [164, 210, 27]];
    for (const [i, [bearing, distance, h]] of mills.entries()) brush.sprite(bearing, distance, windmill(h, i % 3 ? '#7a5540' : '#5d4a3c'), { reach: 18, shade: 5, z: 0, mirror: 0 });
    brush.scatter(44, [58, 240], (bearing, distance) => brush.sprite(bearing, distance, grazer(1.45, 'cow', brush.pick(['#2f2a28', '#2f2a28', '#a5603c'])), { reach: 2, shade: 1, flip: brush.random() < 0.5 }), { where: (x) => Math.abs(x) > 52 });
    brush.scatter(30, [600, 1500], (bearing, distance) => {
      const w = brush.between(14, 34);
      brush.sprite(bearing, distance, (g, t, random) => {
        leaves(g, t, random, 0, -w * 0.35, w * 1.3, w * 0.4, '#5d8450', { count: 40 });
        if (w > 28) {
          block(g, -2.5, -w * 0.95, 5, w, t('#a86a52', 0.6));
          area(g, `M-3 ${-w * 0.95}L0 ${-w * 1.6}L3 ${-w * 0.95}Z`, t('#5a6672', 0.7));
        }
      }, { reach: w * 1.6 });
    });
    const cyclist = (coat) => (g, t, random) => {
      for (const x of [-0.55, 0.55]) {
        g.strokeStyle = t('#26272b', 0.5);
        g.lineWidth = 0.05;
        g.beginPath();
        g.arc(x, -0.36, 0.34, 0, 7);
        g.stroke();
      }
      line(g, 'M-.55-.36L-.2-.84H.4L.55-.36M-.2-.84L.05-.36L.4-.84M-.55-.36H.05M.4-.84L.36-1.100H.2', t('#c8452f', 0.9), 0.055);
      g.save();
      g.translate(-0.12, -0.42);
      g.rotate(0.12);
      person(coat, { h: 1.35 })(g, t, random);
      g.restore();
    };
    for (const [bearing, distance, coat] of [[2.5, 16, '#3f6fa8'], [6, 21, '#f0b53c'], [178, 26, '#d4574a']]) brush.sprite(bearing, distance, cyclist(coat), { reach: 2, shade: 0.8, z: 0 });
    const inWater = (x, y) => brush.landHeight(x, y) < -0.6;
    brush.scatter(240, [7, 60], (bearing, distance, x, y) => {
      const h = brush.landHeight(x, y);
      // Reeds grow along the edge of the water.
      if (h > -0.35 || h < -1.9) return;
      brush.sprite(bearing, distance, (g, t, random) => {
        tuft(1.5, '#8a9a52', 9)(g, t, random);
        for (const u of [-0.2, 0.05, 0.3]) {
          line(g, `M${u * 0.5} 0L${u}-1.700`, t('#7d8a4a', 0.7), 0.025);
          block(g, u - 0.04, -1.75, 0.08, 0.3, t('#6b4a30', 0.8));
        }
      }, { reach: 1.6, z: -0.7 });
    });
    for (const [bearing, distance] of [[298, 20], [302, 22], [294, 24], [62, 24], [66, 22]]) brush.sprite(bearing, distance, (g, t) => {
      area(g, 'M-.5-.05Q-.5-.3-.1-.3Q.2-.32.24-.7Q.26-.86.4-.84L.56-.76L.4-.72Q.44-.3.36-.1Q.1.06-.5-.05Z', t('#fbfbf7', 1));
      area(g, 'M.46-.82L.62-.75L.46-.73Z', t('#e8862c', 1));
    }, { reach: 1, z: -0.7, mirror: 0.4 });
    brush.scatter(150, [3.6, 18], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.5 ? tuft(0.35, '#7bab4a') : flower(0.32, brush.pick(['#f6d455', '#ffffff', '#d9609a'])), { reach: 0.5 }), { where: (x, y) => !inWater(x, y) && Math.abs(x) > 2.4 });
    for (let i = 0; i < 9; i++) brush.sprite(236 + i * 2.6, 180, bird(1.8), { z: 40 + Math.abs(i - 4) * 4 });
  },
});

/** A night sky with stars, and curtains of green and violet light. */
const auroraSky = (ink, { yaw, pitch, up }) => {
  ink.set('#0b1b38').mix('#071026', smooth(0, 0.7, up)).mix('#23506a', smooth(0.24, 0, up) * 0.7);
  const cell = 0.75;
  const [cx, cy] = [Math.floor((yaw * Math.cos(pitch * 0.01745)) / cell), Math.floor(pitch / cell)];
  const luck = noise(cx * 7.13 + 0.5, cy * 5.77 + 0.5);
  // No star is cut in half where the picture's edges meet in the south.
  if (luck > 0.8 && pitch > 2 && (180 - Math.abs(yaw)) * Math.cos(pitch * 0.01745) > cell) {
    const [ox, oy] = [(yaw * Math.cos(pitch * 0.01745)) / cell - cx - 0.5, pitch / cell - cy - 0.5];
    ink.mix('#ffffff', smooth(0.42, 0.05, Math.hypot(ox, oy) * (1.7 - luck * 0.9)) * (luck - 0.74) * 3.6);
  }
  const ring = yaw * 0.01745;
  for (const [level, wave, tint, crown, strength] of [[17, 1.7, '#4dffa6', '#8a5cf0', 0.95], [30, 3.4, '#5bffc0', '#c06af0', 0.7], [44, 5.9, '#3fe89a', '#7a62f0', 0.5]]) {
    const [a, b] = [Math.sin(ring), Math.cos(ring)];
    const base = level + (fbm(a * 1.6 + wave, b * 1.6 + wave, 3) - 0.5) * 34;
    const above = pitch - base;
    if (above < -3 || above > 34) continue;
    const rays = 0.45 + noise(a * 26 + wave * 9, b * 26) * 0.75 + (noise(a * 90, b * 90 + wave) - 0.5) * 0.35;
    const glow = smooth(-3, 1.5, above) * Math.exp(-Math.max(0, above) / 9.5) * rays * strength * smooth(0.3, 0.55, noise(a * 2.2 + wave * 3, b * 2.2));
    ink.mix(mixColor(tint, crown, smooth(3, 17, above)), clamp(glow));
  }
};

const iceland = () => ({
  sun: [214, 32],
  sky: { paint: auroraSky, noSun: true, glow: '#bcd4ff', low: '#1c3c54' },
  air: { haze: '#1c3c54', view: 5200, warmth: '#cfe2ff', shadow: '#0d1c3a', ambient: 0.34 },
  exposure: 0.2,
  land: {
    water: -0.75,
    shallows: 0.9,
    detail: 1.012,
    height(x, y) {
      const front = 58 + (noise(x * 0.05, 4) - 0.5) * 22 + Math.abs(x - 10) * 0.28;
      const stream = smooth(8.5, 4.5, Math.abs(x - 10 + Math.sin(y * 0.05) * 5 + smooth(20, -40, y) * 8));
      let z = (noise(x * 0.25, y * 0.25) - 0.5) * 0.3 + smooth(20, 90, Math.abs(x)) * 3 - stream * 1.8;
      // Only the cliff itself is lifted. In front of it the stream keeps its bed.
      if (y > front) z = Math.max(z, smooth(front, front + 9, y) * smooth(900, 520, Math.abs(x)) * (62 + noise(x * 0.03, y * 0.03) * 14 + (y - front) * 0.1));
      if (y < 0) z += range(x, y, { near: 1800, full: 4800, height: 900, size: 2600, sharp: 1.3 }) * smooth(0, 1500, -y);
      return z + smooth(900, 2600, y) * 420;
    },
    color(ink, s) {
      const cliff = s.y > 40 && s.z > 1.5 && s.z < 80;
      if (cliff && Math.abs(s.x - 10) < 12.5 + noise(s.z * 0.1, 3) * 2 && s.steep > 0.1) {
        // Skógafoss: a broad, straight curtain of water.
        const strand = noise(s.x * 1.1, s.z * 0.03) * 0.6 + noise(s.x * 4, s.z * 0.1) * 0.4;
        ink.set('#a9c4dc').mix('#f3f9ff', smooth(0.3, 0.6, strand));
        s.lit = 0.95;
        return;
      }
      if (cliff && s.steep > 0.25) {
        ink.set('#4c4a4a').mix('#33383c', noise(s.x * 0.3, s.z * 0.05)).mix('#4f7a45', smooth(0.4, 0.75, fbm(s.x * 0.2 + s.y * 0.1, s.z * 0.34, 4)) * 0.95);
        return;
      }
      grass(ink, s, ['#5a7d45', '#456a3c', '#7d9455']);
      ink.mix('#4a4a50', smooth(0.05, -0.35, s.z));
      if (s.d > 1200) snow(ink, s, 260, 520, '#dfeaf6');
    },
  },
  water: { deep: '#14283a', shallow: '#2c4a58', ripple: 0.7, foam: 0.25 },
  landmarks(brush) {
    for (const [x, up, wide, high] of [[10, 5, 26, 9], [4, 10, 20, 13], [18, 13, 22, 15], [10, 2, 34, 5]]) mist(brush, (Math.atan2(x, 58) * 180) / Math.PI, 56, up, wide, high, 0.34, '#dcebf6');
    // Turf houses with warm windows.
    for (const [bearing, distance, w] of [[86, 30, 5.4], [96, 32, 5.4], [106, 33, 5.4]]) brush.sprite(bearing, distance, (g, t, random) => {
      area(g, `M${-w * 0.62} 0Q${-w * 0.6}-2 0 ${-w * 0.88}Q${w * 0.6}-2 ${w * 0.62} 0Z`, t('#5f8a48', 0.75));
      for (let i = 0; i < 34; i++) line(g, `M${(random() - 0.5) * w} ${-random() * w * 0.5}l.05-.3`, t('#83a85c', 0.9), 0.05);
      area(g, `M${-w * 0.36} 0V-1.900L0 ${-w * 0.7}L${w * 0.36}-1.900V0Z`, t('#8a4a36', 0.8));
      line(g, `M${-w * 0.42}-1.800L0 ${-w * 0.74}L${w * 0.42}-1.800`, t('#f0e8da', 1), 0.16);
      block(g, -0.42, -1.75, 0.84, 1.75, t('#e8e0d0', 0.9));
      g.fillStyle = '#ffd98a';
      for (const x of [-1.35, 0.75]) g.fillRect(x, -1.6, 0.6, 0.7);
      const glow = g.createRadialGradient(0, -1.2, 0, 0, -1.2, 3.4);
      glow.addColorStop(0, 'rgba(255,200,110,0.4)');
      glow.addColorStop(1, 'rgba(255,200,110,0)');
      g.fillStyle = glow;
      g.fillRect(-3.4, -4.6, 6.8, 6.8);
    }, { reach: 5, shade: 0 });
    for (const [bearing, distance, coat] of [[330, 14, '#f0b53c'], [334, 15, '#d4574a']]) brush.sprite(bearing, distance, person(coat, { hat: '#e8e2d6', legs: '#23283a' }), { reach: 1, shade: 0.3 });
    // Icelandic horses with long manes.
    for (const [bearing, distance, color, flip] of [[142, 20, '#a8683c', false], [150, 24, '#e0cba4', true], [136, 28, '#4a342a', false]]) brush.sprite(bearing, distance, (g, t) => {
      g.scale(1.35, 1.35);
      for (const x of [-0.42, -0.3, 0.26, 0.38]) block(g, x - 0.05, -0.5, 0.1, 0.5, t(color, 0.5));
      area(g, 'M-.54-.6Q-.56-.92-.26-.92L.2-.9Q.36-1.180.52-1.300L.58-1.400L.64-1.280L.88-1.040Q.88-.92.76-.94L.6-1Q.52-.8.44-.56Q.1-.4-.4-.44Q-.52-.48-.54-.6Z', t(color, 0.9));
      area(g, 'M.18-.9Q.3-1.260.54-1.380L.6-1.240Q.44-1.100.4-.8Z', t('#ead9b8', 1));
      area(g, 'M-.52-.84Q-.72-.7-.66-.24Q-.54-.4-.48-.72Z', t('#ead9b8', 0.8));
    }, { reach: 2, shade: 0.7, flip });
    brush.scatter(60, [5, 40], (bearing, distance) => brush.sprite(bearing, distance, rock(brush.between(0.3, 1.2), '#5b5a5e'), { reach: 1, shade: 0.5 }));
    brush.scatter(150, [4, 30], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.7 ? tuft(brush.between(0.25, 0.5), '#6d8a4c') : flower(0.35, '#8f6fd0'), { reach: 0.6 }), { where: (x, y) => brush.landHeight(x, y) > -0.3 });
  },
});

export const EUROPE = {
  'eiffel-tower': eiffel,
  'rome-colosseum': colosseum,
  stonehenge,
  'santorini-oia': santorini,
  'kinderdijk-windmills': kinderdijk,
  'iceland-northern-lights': iceland,
};
