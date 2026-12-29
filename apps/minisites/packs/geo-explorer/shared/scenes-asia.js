import { blocks, forest, grass, paving, peak, range, soil } from './ground.js';
import { clamp, fbm, noise, polar, ridged, smooth } from './paint-kit.js';
import { mist } from './scenes-africa.js';
import {
  area, bird, block, broadleaf, bush, camel, canoe, conifer, cypress, flags, flower, junk, leaves, line, oval, palm,
  person, rock, tuft, turned,
} from './props.js';

const greatWall = () => {
  const middle = (y) => Math.sin(y / 95) * 46 - Math.sin(y / 41) * 9 + (y > 0 ? y * 0.16 : y * -0.1);
  const start = middle(0);
  const path = (y) => middle(y) - start;
  const crest = (y) => Math.sin(y / 130 + 0.5) * 26 + Math.sin(y / 57) * 7 + Math.abs(y) * 0.12;
  const base = crest(0);
  const top = (y) => crest(y) - base;
  const slope = (y) => (path(y + 1) - path(y - 1)) / 2;
  /** How far a spot is from the middle of the wall. */
  const off = (x, y) => (x - path(y)) / Math.hypot(1, slope(y));
  const reaches = (y) => y > -520 && y < 1050;
  const hills = (x, y) => {
    const side = Math.abs(off(x, y));
    const land = top(clamp(y, -520, 1050)) - 7 - side * 0.42 * smooth(4, 60, side) + (fbm(x * 0.012, y * 0.012, 4) - 0.5) * 52 * smooth(10, 160, side);
    const near = clamp(land, -130, 400);
    return near + range(x, y, { near: 500, full: 2600, height: 760, size: 1500, sharp: 1.5 }) - smooth(200, 900, Math.hypot(x, y)) * 60;
  };
  return {
    sun: [128, 32],
    sky: { top: '#3c7fc6', middle: '#9cc7e6', low: '#efe3cf', cover: 0.34 },
    air: { haze: '#dfe0dc', view: 4600, warmth: '#ffefcf', shadow: '#5c6690' },
    land: {
      detail: 1.011,
      height(x, y) {
        const side = reaches(y) ? Math.abs(off(x, y)) : 99;
        if (side < 3.1) {
          const floor = top(y);
          if (side < 2.55) return floor;
          // Notched battlements along both edges.
          return floor + (Math.floor((y + 900) / 1.5) % 2 ? 1.05 : 0.6);
        }
        return hills(x, y);
      },
      color(ink, s) {
        const side = reaches(s.y) ? Math.abs(off(s.x, s.y)) : 99;
        if (side < 3.5) {
          ink.set('#b3a690').mix('#8f8474', noise(s.x * 0.4, s.y * 0.4) * 0.8);
          if (side < 2.55 && s.steep < 0.4) paving(ink, off(s.x, s.y), s.y, 0.42, 0.2);
          else blocks(ink, s.y, s.z + 100, 0.34, 0.8, 0.24);
          return;
        }
        forest(ink, s, ['#8fa04e', '#44682f', '#c98a3c'], 6);
        ink.mix('#d0693a', smooth(0.6, 0.75, noise(s.x * 0.07, s.y * 0.07)) * 0.6);
        ink.mix('#8d8371', smooth(0.45, 0.65, s.steep) * 0.7);
      },
    },
    covers: [430, 190, 80, 45, 28, 18, 13, 8.9],
    landmarks(brush) {
      for (const [y, h] of [[150, 9], [335, 9], [640, 9], [905, 9], [-125, 9], [-330, 9]]) {
        const [x, z] = [path(y), top(y)];
        const turn = (Math.atan(slope(y)) * 180) / Math.PI;
        brush.box(x, y, 9, 9, z - 9, z + h, '#b8aa92', {
          turn,
          decorate(wall) {
            for (let v = 1; v < wall.height; v += 1.2) wall.line(0, v, wall.length, v, '#8a7d69', 0.1, 0.6);
            for (const u of [1.3, 3.9, 6.5]) wall.arch(u, wall.height - 5.2, 1.3, 2, '#3a3029');
            wall.box(0, wall.height - 1.7, wall.length, 0.35, '#d3c6ad');
            for (let u = 0.3; u < wall.length; u += 1.5) wall.box(u, wall.height - 0.2, 0.85, 1, '#b8aa92');
          },
        });
        brush.box(x, y, 5, 5, z + h, z + h + 2.4, '#a8624a', { turn, order: Math.hypot(x, y) - 0.1 });
        brush.gable(x, y, 6, 6, z + h + 2.4, z + h + 4.6, '#5f6468', { turn, order: Math.hypot(x, y) - 0.2 });
      }
      for (const [y, side, coat, pack] of [[17, 1, '#d4574a', '#2f6fa8'], [19, -0.6, '#f0b53c', null], [42, 0.8, '#3f9a72', null], [58, -1, '#e8e2d6', null], [-14, 1.1, '#8f5bb0', null], [-28, -0.8, '#3f8fd0', '#d8893a']]) {
        const [x, away] = [path(y) + side, Math.hypot(path(y) + side, y)];
        brush.sprite((Math.atan2(x, y) * 180) / Math.PI, away, person(coat, { pack }), { reach: 1, shade: 0.35, z: top(y) });
      }
      brush.scatter(230, [9, 70], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.4 ? conifer(brush.between(5, 9), '#41683a') : broadleaf(brush.between(4, 8), brush.pick(['#a8a045', '#d98a3a', '#7d9a45', '#cf5f38'])), { reach: 5 }), { where: (x, y) => Math.abs(off(x, y)) > 7 });
      for (let i = 0; i < 5; i++) brush.sprite(60 + i * 4, 300, bird(3), { z: 70 + (i % 2) * 9 });
    },
  };
};

/** A tall Japanese pagoda with five red storeys. */
const pagoda = (g, t) => {
  block(g, -6, -1.4, 12, 1.6, t('#b9b2a6', 0.8));
  for (let i = 0; i < 5; i++) {
    const w = 4.6 - i * 0.5;
    const y = -1.4 - i * 3.5;
    block(g, -w, y - 2.4, w * 2, 2.4, t('#c8402f', 0.85));
    block(g, w * 0.35, y - 2.4, w * 0.65, 2.4, t('#c8402f', 0.35));
    for (let j = 0; j < 4; j++) block(g, -w * 0.86 + j * w * 0.47, y - 2, w * 0.3, 1.5, t(j % 2 ? '#f3e8d2' : '#5b2b22', 0.8));
    line(g, `M${-w}${y - 0.35}H${w}M${-w}${y - 2.1}H${w}`, t('#f0c96a', 0.9), 0.14);
    const e = w + 2.4;
    area(g, `M${-e} ${y - 2.5}Q${-e * 0.62} ${y - 2.9} ${-w * 0.8} ${y - 4}L${w * 0.8} ${y - 4}Q${e * 0.62} ${y - 2.9} ${e} ${y - 2.5}L${e * 0.95} ${y - 2.2}Q0 ${y - 2.55} ${-e * 0.95} ${y - 2.2}Z`, t('#4a5560', 0.75));
    area(g, `M${-e} ${y - 2.5}Q${-e * 0.62} ${y - 2.9} ${-w * 0.8} ${y - 4}L${-w * 0.1} ${y - 4}L${-w * 0.2} ${y - 2.5}Z`, t('#76838e', 1));
  }
  line(g, 'M0-19v-6.500', t('#d8b04a', 1), 0.3);
  for (let i = 0; i < 6; i++) line(g, `M-.7 ${-20 - i * 0.75}h1.4`, t('#d8b04a', 1), 0.22);
};

/** A branch of blossom reaching into the picture from above. */
const blossomBranch = (brush, bearing, up, reach, color, flip = false) => {
  brush.sprite(bearing, 3.2, (g, t, random) => {
    line(g, `M0 0Q${reach * 0.4} ${reach * 0.05} ${reach} ${reach * 0.34}`, t('#5a4038', 0.5), 0.05);
    for (let i = 0; i < 7; i++) {
      const s = 0.2 + i * 0.13;
      line(g, `M${reach * s} ${reach * 0.34 * s * s}l${0.1 + random() * 0.14} ${(random() - 0.3) * 0.4}`, t('#5a4038', 0.5), 0.02);
    }
    for (let i = 0; i < 150; i++) {
      const s = random();
      const [x, y] = [reach * s + (random() - 0.5) * 0.3, reach * 0.34 * s * s + (random() - 0.4) * 0.36];
      const size = 0.018 + random() * 0.02;
      const tint = t(color, 0.6 + random() * 0.5);
      for (let j = 0; j < 5; j++) oval(g, x + Math.cos(j * 1.257 + i) * size, y + Math.sin(j * 1.257 + i) * size, size * 0.75, size * 0.6, tint, j * 1.257 + i);
      oval(g, x, y, size * 0.35, size * 0.35, t('#e2648a', 1));
    }
  }, { z: 1.7 + 3.2 * Math.tan((up * Math.PI) / 180), reach: reach + 0.4, flip });
};

const mountFuji = () => {
  const fuji = polar(188, 8800);
  const hillock = polar(114, 58);
  return {
    sun: [112, 38],
    sky: { top: '#3f86cf', middle: '#97c8ec', low: '#f6e7e4', cover: 0.2, glow: '#fff3dc' },
    air: { haze: '#dfe6ee', view: 17_000, shadow: '#6a7fae' },
    eye: 2,
    land: {
      water: -0.9,
      shallows: 2,
      height(x, y) {
        const d = Math.hypot(x, y);
        const away = Math.hypot(x - fuji[0], y - fuji[1]);
        const shore = 9 + (noise(x * 0.04, 6) - 0.5) * 7 + Math.max(0, Math.abs(x) - 30) * 0.12 + smooth(26, 42, x) * smooth(100, 78, x) * 38;
        let z = y > -shore ? smooth(0, 6, y + shore) * 1.1 - 0.9 + (noise(x * 0.12, y * 0.12) - 0.5) * 0.4 : -1 - (-y - shore) * 0.1;
        if (y < 0) z = Math.max(z, -6 + smooth(0, 900, -y) * (smooth(1500, 2300, d + (noise(x * 0.004, y * 0.004) - 0.5) * 700) * 14 + smooth(2100, 4200, d) * (30 + ridged(x * 0.0011, y * 0.0011, 4) * 330)));
        if (away < 6900) z = Math.max(z, 3200 * (Math.exp(-away / 2500) - 0.0633) - 5 - smooth(260, 60, away) * 130 + (ridged(Math.atan2(x - fuji[0], y - fuji[1]) * 9, away * 0.0003, 3) - 0.4) * 80 * smooth(6000, 1200, away) * smooth(0, 700, away));
        z += peak(x, y, hillock, 30, 6, 0.8);
        if (y > 0) z += smooth(24, 160, y + x * 0.2) * 26 * (0.6 + fbm(x * 0.01, y * 0.01, 3)) + range(x, y, { near: 700, full: 2600, height: 620, size: 1500 }) * smooth(0, 900, y);
        return z;
      },
      color(ink, s) {
        if (s.d < 95) {
          grass(ink, s, ['#7ba554', '#5d8c45', '#a8c06a']);
          ink.mix('#b9ab93', smooth(-0.3, -0.7, s.z));
          ink.mix('#f3c3d2', smooth(0.62, 0.8, noise(s.x * 2.6, s.y * 2.6)) * 0.7 * smooth(-0.6, 0, s.z));
          return;
        }
        forest(ink, s, ['#6d9450', '#38603e', '#8fa75a'], s.d < 900 ? 7 : 60);
        if (s.y < 0 && s.d > 4200) {
          ink.set('#5b6d86').mix('#48597a', noise(s.x * 0.002, s.y * 0.002));
          const around = Math.atan2(s.x - fuji[0], s.y - fuji[1]);
          ink.mix('#f8fbff', smooth(1100, 1500, s.z + (noise(around * 26, 3) - 0.5) * 900 + (noise(around * 70, 9) - 0.5) * 300));
        }
      },
    },
    water: { deep: '#2c5d83', shallow: '#6fa0a8', ripple: 0.55, foam: 0.12 },
    covers: [70],
    landmarks(brush) {
      brush.scatter(110, [2300, 3000], (bearing, distance) => {
        const w = brush.between(10, 26);
        brush.sprite(bearing, distance, (g, t) => {
          block(g, -w / 2, -9, w, 14, t(brush.pick(['#f3efe6', '#e2ddd2', '#d5dbe0']), 0.9));
          area(g, `M${-w * 0.62}-9L${-w * 0.4}-14L${w * 0.4}-14L${w * 0.62}-9Z`, t(brush.pick(['#5c6b78', '#7d5247', '#4c5a52']), 0.8));
        }, { z: 6 });
      }, { from: 140, to: 236 });
      brush.facade(114, 58, { width: 17, height: 27, below: 2 }, pagoda);
      // A shrine gate standing in the shallows.
      brush.sprite(222, 24, (g, t) => {
        const red = t('#d8452f', 0.95);
        for (const x of [-2.1, 2.1]) {
          area(g, `M${x - 0.24} .3L${x * 0.94 - 0.2}-4.200h.4L${x + 0.24} .3Z`, red);
          block(g, x - 0.32, -0.35, 0.64, 0.7, t('#2f2a2c', 0.4));
        }
        block(g, -2.7, -3.5, 5.4, 0.34, red);
        area(g, 'M-3.500-4.900Q0-4.500 3.500-4.900L3.300-4.250Q0-4 -3.300-4.250Z', red);
        area(g, 'M-3.600-5.100Q0-4.700 3.600-5.100L3.500-4.850Q0-4.450-3.500-4.850Z', t('#2f2a2c', 0.5));
        block(g, -0.25, -4.2, 0.5, 0.7, t('#3a3436', 0.7));
      }, { reach: 5, z: -0.9, mirror: 0.45 });
      const cherry = (h) => (g, t, random) => {
        area(g, `M${-h * 0.05} 0Q${-h * 0.03} ${-h * 0.3} ${-h * 0.2} ${-h * 0.6}L${h * 0.2} ${-h * 0.6}Q${h * 0.03} ${-h * 0.3} ${h * 0.05} 0Z`, t('#5a4038', 0.45));
        for (const [x, y, w] of [[-0.26, 0.55, 0.24], [0.27, 0.56, 0.24], [0, 0.72, 0.32], [-0.12, 0.6, 0.22], [0.14, 0.62, 0.22]]) leaves(g, t, random, h * x, -h * y, h * w, h * w * 0.72, '#f4b9cd', { count: 60, dab: 0.2, from: 0.45, to: 1.2 });
      };
      for (const [bearing, distance, h] of [[262, 15, 6], [284, 22, 7], [308, 19, 6.5], [92, 24, 7], [125, 47, 9], [330, 34, 7], [350, 26, 6.5], [12, 38, 7], [40, 30, 7], [66, 26, 6.5]]) brush.sprite(bearing, distance, cherry(h), { reach: 6, shade: h * 0.35 });
      blossomBranch(brush, 238, 32, 1.7, '#f6bfd2');
      blossomBranch(brush, 150, 36, 1.6, '#f9cfdd', true);
      brush.sprite(176, 210, (g, t) => {
        area(g, 'M-7-.8L7-.9L6 0L-6 0Z', t('#b0563c', 0.8));
        block(g, -4, -2.2, 7, 1.4, t('#f3efe6', 0.9));
        area(g, 'M-4.600-2.100L-3.600-3L3-3L3.800-2.100Z', t('#5c6b78', 0.9));
      }, { reach: 8, mirror: 0.4 });
      for (const [bearing, coat] of [[205, '#8f5bb0'], [208, '#d4574a']]) brush.sprite(bearing, 6.6, person(coat), { reach: 1, shade: 0.35 });
      brush.scatter(80, [3.5, 16], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.5 ? tuft(0.35, '#7ba554') : flower(0.35, brush.pick(['#f7a8c4', '#ffffff', '#f6d455'])), { reach: 0.6 }), { from: 270, to: 450 });
      for (let i = 0; i < 5; i++) mist(brush, 174 + i * 7, 6800, 520 + (i % 2) * 90, 800, 55, 0.7);
    },
  };
};

const tajDome = (g, t, x, y, r, tall) => {
  const profile = [[r * 0.86, 0], [r * 0.9, tall * 0.1], [r, tall * 0.28], [r * 0.98, tall * 0.42], [r * 0.82, tall * 0.62], [r * 0.5, tall * 0.8], [r * 0.18, tall * 0.92], [r * 0.05, tall]];
  turned(g, t, x, y, profile, '#fbf4ee', { shady: 0.45, flip: true });
  block(g, x - r * 0.022, y - tall * 1.2, r * 0.044, tall * 0.24, t('#d9a93f', 1));
  oval(g, x, y - tall * 1.06, r * 0.06, r * 0.06, t('#e9bf55', 1));
};

const tajMahal = () => ({
  sun: [97, 15],
  sky: { top: '#5a8bcb', middle: '#c9bcd6', low: '#ffd9bd', glow: '#ffd59a', cover: 0.26, cloud: '#ffeadb', cloudShade: '#c0a0b4' },
  air: { haze: '#f6d3bf', view: 3600, warmth: '#ffe6c6', shadow: '#7d7099' },
  land: {
    water: -0.32,
    shallows: 0.8,
    height(x, y) {
      if (Math.abs(x) < 4.6 && y > 4 && y < 168) return Math.abs(x) < 4 && y > 4.6 && y < 167.4 ? -1.3 : 0.1;
      return Math.hypot(x, y) > 420 ? smooth(420, 1500, Math.hypot(x, y)) * 5 : 0;
    },
    color(ink, s) {
      const [x, y] = [Math.abs(s.x), s.y];
      if (x < 4.7 && y > 3.9 && y < 168) {
        ink.set('#efe3d2');
        return;
      }
      if (x < 9.5 || Math.abs(y - 84) < 7 || (y > -26 && y < 3.9 && x < 30) || y > 164) {
        ink.set(y > 164 ? '#efe4d8' : '#d9a58a').mix('#c48b72', noise(s.x * 0.5, s.y * 0.5) * 0.5);
        if (s.d < 60) paving(ink, s.x, s.y, 0.9, 0.16);
        return;
      }
      grass(ink, s, ['#6fa04a', '#558a3d', '#8cb35c']);
      if (Math.abs(x - 11) < 1) ink.mix('#c7455b', smooth(0.45, 0.6, noise(s.x * 2, s.y * 2)));
    },
  },
  water: { deep: '#3f6f86', shallow: '#4f8a94', ripple: 0.2, foam: 0, still: 0.65 },
  landmarks(brush) {
    brush.facade(0, 186, { width: 150, height: 78, z: 0, below: 1 }, (g, t) => {
      const [stone, shade, bright, ink] = [t('#f7eee6', 0.85), t('#cbbcc0', 0.45), t('#fffaf4', 1.05), t('#8f7f86', 0.4)];
      block(g, -60, -7, 120, 8, stone);
      for (let i = 0; i < 40; i++) area(g, `M${-59.6 + i * 3}-1V-5Q${-58.5 + i * 3}-6.400 ${-57.4 + i * 3}-5V-1Z`, t('#ddd0cf', 0.65));
      for (const x of [-56, -42, 42, 56]) {
        // Four slender towers, two of them farther back.
        const far = Math.abs(x) < 50;
        const [w, h] = far ? [1.8, 38] : [2.3, 43];
        turned(g, t, x, -7, [[w, 0], [w * 0.72, h]], '#fbf4ee', { shady: 0.45, flip: true });
        for (const s of [0.33, 0.66, 1]) block(g, x - w * 1.25, -7 - h * s, w * 2.5, 0.9, t('#e4d6d4', 0.8));
        tajDome(g, t, x, -7 - h, w * 0.95, 4.4);
      }
      tajDome(g, t, 0, -41, 13, 29);
      block(g, -11.5, -43.5, 23, 6, stone);
      for (let i = 0; i < 12; i++) block(g, -11 + i * 1.85, -42.6, 1.1, 3.6, t('#dccbc9', 0.6));
      for (const x of [-18, 18]) {
        for (let i = 0; i < 4; i++) block(g, x - 4.6 + i * 2.8, -41, 0.7, 6, bright);
        tajDome(g, t, x, -40.5, 5.4, 9);
      }
      area(g, 'M-29-7V-33H-23L-21-34H21L23-33H29V-7Z', stone);
      area(g, 'M29-7V-33H23.500V-7Z', shade);
      block(g, -10.5, -39, 21, 32, bright);
      line(g, 'M-10.500-39h21v32M-10.500-39v32', shade, 0.4);
      const arch = (x, y, w, h, color) => area(g, `M${x - w / 2} ${y}V${y - h * 0.62}Q${x - w / 2} ${y - h * 0.86} ${x} ${y - h}Q${x + w / 2} ${y - h * 0.86} ${x + w / 2} ${y - h * 0.62}V${y}Z`, color);
      arch(0, -7, 14.5, 26, t('#d8c7c6', 0.6));
      arch(0, -7, 12, 23, ink);
      arch(0, -7, 5, 9, t('#5d4d58', 0.3));
      line(g, 'M-8.700-8V-35.500H8.700V-8', t('#b0958f', 0.6), 0.35);
      for (const x of [-16.5, 16.5]) for (const y of [-7, -20.5]) {
        arch(x, y, 7.4, 11.5, t('#ddcdcb', 0.65));
        arch(x, y, 5.6, 9.6, ink);
      }
      for (const x of [-26, 26]) for (const y of [-7, -20.5]) {
        arch(x, y, 4.2, 11, t('#ddcdcb', x < 0 ? 0.65 : 0.35));
        arch(x, y, 3, 9.2, ink);
      }
      for (const x of [-10.5, 10.5, -21.5, 21.5]) block(g, x - 0.35, -44, 0.7, 37, bright);
      for (let i = 0; i < 24; i++) oval(g, Math.cos((i / 23) * Math.PI) * 6.7, -26 - Math.sin((i / 23) * Math.PI) * 6.2, 0.22, 0.22, t(i % 2 ? '#c5564b' : '#4f8f6a', 0.8));
    });
    const redHall = (bearing, distance) => brush.facade(bearing, distance, { width: 70, height: 32, z: 0 }, (g, t) => {
      const brick = t('#b5573f', 0.75);
      block(g, -28, -19, 56, 20, brick);
      for (const x of [-15, 0, 15]) tajDome(g, t, x, -19, x ? 5.5 : 7, x ? 8 : 10);
      block(g, -8, -22, 16, 22, t('#c4654a', 0.85));
      for (const [x, w, h] of [[0, 10, 17], [-18, 8, 12], [18, 8, 12]]) area(g, `M${x - w / 2} 0V${-h * 0.65}Q${x} ${-h * 1.25} ${x + w / 2} ${-h * 0.65}V0Z`, t('#f0dfd2', 0.8));
      for (const [x, w, h] of [[0, 8, 15], [-18, 6, 10], [18, 6, 10]]) area(g, `M${x - w / 2} 0V${-h * 0.65}Q${x} ${-h * 1.25} ${x + w / 2} ${-h * 0.65}V0Z`, t('#5b2b28', 0.3));
      for (const x of [-29, 29]) turned(g, t, x, 0, [[1.6, 0], [1.4, 24], [2.2, 25], [1.8, 28], [0.2, 31]], '#c4654a', { flip: true });
    });
    redHall(309, 190);
    redHall(51, 190);
    brush.facade(180, 92, { width: 80, height: 40, z: 0 }, (g, t) => {
      // The great gate you came in through.
      block(g, -40, -8, 80, 9, t('#a94d39', 0.6));
      for (let i = 0; i < 16; i++) area(g, `M${-39 + i * 5} 0V-5Q${-37 + i * 5}-7.500 ${-35 + i * 5}-5V0Z`, t('#5b2b28', 0.3));
      block(g, -20, -27, 40, 28, t('#bb5c44', 0.8));
      block(g, -9.5, -31, 19, 31, t('#f3e6da', 0.8));
      area(g, 'M-7.500 0V-19Q0-29 7.500-19V0Z', t('#7c382d', 0.4));
      area(g, 'M-3 0V-9Q0-13 3-9V0Z', t('#f5d9bd', 1));
      for (let i = 0; i < 11; i++) tajDome(g, t, -8 + i * 1.6, -31, 0.75, 1.5);
      for (const x of [-15, 15]) {
        area(g, `M${x - 3} -2V-8Q${x}-13 ${x + 3}-8V-2Z`, t('#7c382d', 0.4));
        area(g, `M${x - 3} -14V-20Q${x}-25 ${x + 3}-20V-14Z`, t('#7c382d', 0.4));
      }
      for (const x of [-20, 20]) {
        turned(g, t, x, 0, [[2.4, 0], [2.2, 29]], '#bb5c44', { flip: true });
        tajDome(g, t, x, -29, 2.6, 4.6);
      }
    });
    for (let y = 14; y < 160; y += 9) for (const x of [-12, 12]) brush.sprite((Math.atan2(x, y) * 180) / Math.PI, Math.hypot(x, y), cypress(5 + (y % 4) * 0.3, '#3f6b3a'), { reach: 2, shade: 0.8 });
    brush.scatter(90, [40, 300], (bearing, distance) => brush.sprite(bearing, distance, broadleaf(brush.between(8, 14), brush.pick(['#5d8a45', '#477540', '#7d9f55'])), { reach: 7, shade: 3 }), { where: (x, y) => Math.abs(x) > 34 && y < 150 && Math.abs(y - 84) > 12 });
    const cloths = ['#d4483f', '#f0b53c', '#e06a9a', '#3f8fb0', '#f3efe6', '#8f5bb0'];
    brush.scatter(34, [11, 130], (bearing, distance) => brush.sprite(bearing, distance, person(brush.pick(cloths), { legs: brush.pick(cloths) }), { reach: 1, shade: 0.35 }), { where: (x, y) => (Math.abs(x) > 5.4 && Math.abs(x) < 9.5 && y > 0) || (y < -6 && y > -26) });
    for (let i = 0; i < 6; i++) brush.sprite(18 + i * 3, 240, bird(2), { z: 58 + (i % 3) * 6 });
  },
});

const lotusTower = (g, t, x, y, w, h) => {
  // Each tower is a stack of ever smaller storeys, like a lotus bud.
  const rows = 9;
  for (let i = 0; i < rows; i++) {
    const s = i / rows;
    const half = (w / 2) * Math.cos(s * 1.35) * (1 - s * 0.12);
    const low = y - h * s;
    block(g, x - half, low - h / rows, half * 2, h / rows + 0.1, t('#8f8374', 0.7));
    block(g, x + half * 0.3, low - h / rows, half * 0.7, h / rows + 0.1, t('#8f8374', 0.3));
    for (let j = 0; j < 5; j++) {
      const u = x + (j / 4 - 0.5) * half * 1.8;
      area(g, `M${u - half * 0.16} ${low}Q${u - half * 0.12} ${low - h * 0.075} ${u} ${low - h * 0.125}Q${u + half * 0.12} ${low - h * 0.075} ${u + half * 0.16} ${low}Z`, t('#a99c89', 0.9 - j * 0.14));
    }
  }
  area(g, `M${x - w * 0.09} ${y - h * 0.96}L${x} ${y - h * 1.1}L${x + w * 0.09} ${y - h * 0.96}Z`, t('#a99c89', 0.7));
};

const angkorWat = () => {
  const moat = (x, y) => x > 9 && x < 96 && Math.abs(y) < 70;
  return {
    sun: [102, 12],
    sky: { top: '#46639f', middle: '#e09a86', low: '#ffd592', glow: '#ffc56e', cover: 0.44, cloud: '#ffd9ae', cloudShade: '#a8748a' },
    air: { haze: '#f7c594', view: 2600, warmth: '#ffd7a2', shadow: '#5f4f78', ambient: 0.52 },
    land: {
      water: -0.35,
      shallows: 0.9,
      height(x, y) {
        const edge = (noise(x * 0.08, y * 0.08) - 0.5) * 7;
        const pool = moat(x, y) ? smooth(0, 3, Math.min(x - 9 - edge * 0.4, 96 - x, 70 - Math.abs(y))) : 0;
        return (noise(x * 0.2, y * 0.2) - 0.5) * 0.2 + 0.05 - pool * 1.4;
      },
      color(ink, s) {
        grass(ink, s, ['#6d8f45', '#4f7638', '#9aa455']);
        ink.mix('#b08b62', smooth(8, 3, Math.abs(s.x - 2)) * (0.6 + noise(s.x, s.y) * 0.4));
      },
    },
    water: { deep: '#3c4a56', shallow: '#6d6a52', ripple: 0.2, foam: 0, still: 0.55 },
    landmarks(brush) {
      brush.scatter(190, [230, 520], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.3 ? palm(brush.between(16, 24), '#3f6b3a', 0.02) : broadleaf(brush.between(14, 24), brush.pick(['#46703a', '#365d35', '#5d7f40'])), { reach: 16 }), { where: (x, y, d, bearing) => Math.abs(bearing - 90) > 21 });
      brush.facade(90, 205, { width: 190, height: 68, z: 0, below: 1 }, (g, t) => {
        const wall = t('#8a7d6d', 0.65);
        for (const [x, w, h] of [[-39, 15, 30], [39, 15, 30], [-22, 15, 32], [22, 15, 32]]) lotusTower(g, t, x, -16, w, h);
        lotusTower(g, t, 0, -22, 19, 41);
        area(g, 'M-34-10L-28-20L28-20L34-10Z', t('#7d7162', 0.55));
        area(g, 'M-6-3L-3-23L3-23L6-3Z', t('#a5977f', 0.8));
        for (let i = 0; i < 16; i++) line(g, `M${-5.8 + i * 0.17} ${-4 - i * 1.2}H${5.8 - i * 0.17}`, t('#5d5146', 0.4), 0.16);
        block(g, -92, -9, 184, 10, wall);
        for (let i = 0; i < 76; i++) block(g, -91 + i * 2.4, -7, 1.3, 5, t(i % 2 ? '#3b322c' : '#4a4038', 0.25));
        area(g, 'M-94-9L-91-12.500H91L94-9Z', t('#a39683', 0.75));
        for (let i = 0; i < 90; i++) line(g, `M${-91 + i * 2.04}-12.300V-9.200`, t('#6d6154', 0.4), 0.14);
        for (const x of [-66, 0, 66]) {
          area(g, `M${x - 9} 1V-9L${x - 6}-15L${x}-20L${x + 6}-15L${x + 9}-9V1Z`, t('#998c7a', 0.8));
          area(g, `M${x - 2.4} 1V-7Q${x}-11 ${x + 2.4}-7V1Z`, t('#2d2520', 0.2));
        }
        block(g, -95, -2, 190, 3, t('#a5977f', 0.7));
      });
      for (const [bearing, distance, h] of [[58, 62, 17], [63, 84, 19], [121, 60, 17], [126, 92, 20], [45, 48, 15], [138, 54, 16]]) brush.sprite(bearing, distance, palm(h, '#4a7a3c', 0.03), { reach: 8, shade: 2 });
      brush.scatter(80, [11, 60], (bearing, distance, x, y) => {
        if (!moat(x, y)) return;
        const isOpen = brush.random() < 0.42;
        brush.sprite(bearing, distance, (g, t) => {
          for (const [u, w] of [[-0.5, 0.42], [0.15, 0.5], [0.8, 0.36]]) {
            oval(g, u, 0, w, 0.055, t('#5b8a4a', 0.9));
            oval(g, u - 0.05, -0.01, w * 0.7, 0.03, t('#7ba85a', 1));
          }
          if (isOpen) for (const [u, w] of [[0, 1], [-0.12, 0.8], [0.12, 0.8], [-0.2, 0.55], [0.2, 0.55]]) area(g, `M${u * 0.3}-.02Q${u - 0.1}-${0.2 * w} ${u}-${0.38 * w}Q${u + 0.1}-${0.2 * w} ${u * 0.3}-.02Z`, t(u ? '#f08fb4' : '#f9bcd2', 1));
        }, { reach: 1.4, z: -0.35 });
      });
      // Many-headed stone snakes guard the path. Three monks in orange robes walk by.
      for (const [bearing, distance] of [[70, 9.5], [112, 9.5]]) brush.sprite(bearing, distance, (g, t) => {
        block(g, -0.7, -0.5, 1.4, 0.5, t('#7d7264', 0.6));
        for (const lean of [-3, 3, -2, 2, -1, 1, 0]) {
          const [x, y] = [lean * 0.24, -1.9 + Math.abs(lean) * 0.22];
          area(g, `M${lean * 0.07 - 0.13}-.5Q${x * 0.9 - 0.2} ${y * 0.7} ${x - 0.13} ${y}Q${x} ${y - 0.3} ${x + 0.13} ${y}Q${x * 0.9 + 0.2} ${y * 0.7} ${lean * 0.07 + 0.13}-.5Z`, t('#9c907f', 0.95 - Math.abs(lean) * 0.12));
          oval(g, x, y - 0.02, 0.07, 0.09, t('#5f564b', 0.4));
        }
        area(g, 'M-.3-.5Q-.34-1.050 0-1.200Q.34-1.050.3-.5Z', t('#aba08e', 0.95));
      }, { reach: 1.4, shade: 0.7 });
      for (const [i, bearing] of [23, 29, 34].entries()) brush.sprite(bearing, 12 + i, (g, t) => {
        area(g, 'M-.25 0Q-.24-1.300-.1-1.380L.1-1.380Q.24-1.300.24 0Z', t('#e8862c', 0.95));
        area(g, 'M-.1-1.380L.2-1.200L-.2-.5L-.24-.9Z', t('#f3a548', 1));
        oval(g, 0, -1.52, 0.1, 0.13, t('#a9744f', 0.85));
        if (i === 0) area(g, 'M-.75-1.700Q0-2.500.75-1.700Q.4-1.800 0-1.700Q-.4-1.800-.75-1.700Z', t('#d9622a', 1));
      }, { reach: 1, shade: 0.35 });
      brush.scatter(110, [4, 26], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.6 ? tuft(brush.between(0.3, 0.6), '#6d9345') : bush(brush.between(0.8, 1.8), '#4f7a3a', brush.pick([null, '#f08fb4', '#f7d154'])), { reach: 1.4 }), { where: (x, y) => !moat(x, y) && Math.abs(x - 2) > 4 });
    },
  };
};

const petra = () => {
  const cliff = (x, y) => {
    const d = Math.hypot(x, y);
    const bearing = ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
    // Narrow slots leave the open space: the famous gorge to the east and a wider street to the north.
    const gorge = smooth(7, 3.6, Math.abs(bearing - 72 - Math.sin(d * 0.06) * 6)) * smooth(90, 60, d);
    const street = smooth(18, 11, Math.abs(((bearing - 348 + 540) % 360) - 180));
    const wall = 30 + (noise(bearing * 0.09, 2) - 0.5) * 12 + (noise(bearing * 0.7, 5) - 0.5) * 3;
    const isFront = Math.abs(bearing - 250) < 27;
    const from = isFront ? 39 : wall;
    return smooth(from, from + 5, d) * (62 + (noise(bearing * 0.12, 9) - 0.5) * 34 + (noise(x * 0.09, y * 0.09) - 0.5) * 9 + smooth(from, 90, d) * 20) * (1 - Math.max(gorge, street * 0.93));
  };
  const strata = (ink, along, z) => {
    const band = noise(z * 0.16 + noise(along * 0.05, z * 0.05) * 3.4, 3.3);
    ink.set('#c9785a').mix('#a4513f', smooth(0.35, 0.6, band)).mix('#e8b48c', smooth(0.62, 0.85, band)).mix('#8c4a4a', smooth(0.7, 0.9, noise(along * 0.22, z * 0.03)) * 0.5);
    ink.light(0.85 + noise(along * 0.6, z * 0.5) * 0.3);
  };
  return {
    sun: [150, 58],
    sky: { top: '#2f7fd0', middle: '#83bcea', low: '#e6e2d8', cover: 0.1 },
    air: { haze: '#e8c8ab', view: 1500, warmth: '#ffe9cc', shadow: '#8a5a6c', ambient: 0.6 },
    land: {
      far: 700,
      detail: 1.01,
      height: (x, y) => cliff(x, y) + (noise(x * 0.3, y * 0.3) - 0.5) * 0.12,
      color(ink, s) {
        if (s.z > 0.5) {
          strata(ink, s.bearing * 0.6, s.z);
          // The gorge itself is so narrow that hardly any sunlight gets in.
          ink.light(1 - 0.72 * smooth(5.5, 3, Math.abs(s.bearing - 76.5)) * smooth(36, 44, s.d) * smooth(75, 45, s.z));
          return;
        }
        soil(ink, s, ['#d9a57c', '#c98f66', '#eac49d'], 0.15);
      },
    },
    landmarks(brush) {
      brush.facade(250, 37, { width: 38, height: 48, z: 0, below: 0.5 }, (g, t, random) => {
        const [rose, shade, pale, dark] = [t('#d98f6c', 0.85), t('#9c5140', 0.35), t('#edb38f', 1.05), t('#4f2620', 0.1)];
        // The cliff around the front, streaked by weather.
        area(g, 'M-19 0V-47L19-47V0Z', t('#bf6e53', 0.7));
        for (let i = 0; i < 120; i++) {
          const y = -random() * 46;
          line(g, `M-19 ${y}q${8 + random() * 6} ${(random() - 0.5) * 3} 19 ${(random() - 0.5) * 2}t19 ${(random() - 0.5) * 2}`, t(['#a4513f', '#e0a07c', '#8c4a4a', '#cf8161'][i % 4], 0.7, 0.35), 0.25 + random() * 0.5);
        }
        area(g, 'M-13.500 0V-41Q-12.500-43 0-43T13.500-41V0Z', shade);
        block(g, -12.6, -40.5, 25.2, 40.5, rose);
        const column = (x, y, h, w) => {
          turned(g, t, x, y, [[w * 0.62, 0], [w * 0.62, h * 0.03], [w * 0.46, h * 0.05], [w * 0.4, h * 0.88], [w * 0.62, h * 0.94], [w * 0.7, h]], '#e0997a', { shady: 0.3 });
          for (let i = 0; i < 5; i++) oval(g, x + (i / 4 - 0.5) * w, y - h * 0.93, w * 0.12, w * 0.16, pale);
        };
        // Below: a porch of six columns and a triangular gable.
        block(g, -6.4, -13, 12.8, 13, t('#8c4636', 0.25));
        area(g, 'M-2.200 0V-9H2.200V0Z', dark);
        block(g, -2.8, -9.6, 5.6, 0.6, pale);
        for (const x of [-11.4, -7.4, -3.7, 3.7, 7.4, 11.4]) column(x, 0, 14, 1.7);
        for (const x of [-9.4, 9.4]) {
          area(g, `M${x - 0.8}-2.500V-8Q${x}-9.400 ${x + 0.8}-8V-2.500Z`, shade);
          oval(g, x, -6.6, 0.4, 0.5, pale);
          area(g, `M${x - 0.45}-3L${x - 0.4}-6H${x + 0.4}L${x + 0.45}-3Z`, pale);
        }
        block(g, -12.8, -16.2, 25.6, 2.2, pale);
        for (let i = 0; i < 26; i++) block(g, -12.4 + i, -15.7, 0.55, 0.9, shade);
        block(g, -13.1, -16.8, 26.2, 0.6, pale);
        area(g, 'M-7.600-16.800L0-20.200L7.600-16.800Z', pale);
        area(g, 'M-5.600-17.200L0-19.600L5.600-17.200Z', shade);
        block(g, -12.8, -21.6, 25.6, 1.4, rose);
        // Above: a round shrine between two halves of a broken gable, with the urn on top.
        block(g, -12.2, -35, 24.4, 13.4, t('#8c4636', 0.3));
        for (const x of [-11, -6.2, 6.2, 11]) column(x, -21.6, 10.6, 1.4);
        for (const side of [-1, 1]) {
          block(g, side < 0 ? -12.6 : 5, -33.6, 7.6, 1.4, pale);
          area(g, `M${side * 12.8}-33.600L${side * 5}-33.600L${side * 5}-37.800Z`, rose);
          area(g, `M${side * 12.2}-33.900L${side * 5.4}-33.900L${side * 5.4}-37Z`, pale);
          area(g, `M${side * 8.6 - 0.8}-23V-28.500Q${side * 8.6}-30 ${side * 8.6 + 0.8}-28.500V-23Z`, shade);
          area(g, `M${side * 8.6 - 0.42}-23.200V-27Q${side * 8.6}-28.600 ${side * 8.6 + 0.42}-27V-23.200Z`, pale);
        }
        turned(g, t, 0, -21.6, [[3, 0], [3, 11]], '#d98f6c', { shady: 0.35 });
        for (const x of [-2.6, -0.95, 0.95, 2.6]) column(x, -21.6, 10.6, 1);
        area(g, 'M-.7-22.500V-28Q0-29.200.7-28V-22.500Z', pale);
        block(g, -3.4, -33.6, 6.8, 1.3, pale);
        turned(g, t, 0, -33.6, [[3.5, 0], [2.7, 1.6], [1.3, 3.4], [0.6, 4.4]], '#e0997a', { shady: 0.35 });
        turned(g, t, 0, -38, [[0.5, 0], [1.2, 0.8], [1.25, 1.6], [0.6, 2.2], [0.7, 2.6], [0.15, 3.2]], '#e8a884', { shady: 0.35 });
        for (let i = 0; i < 8; i++) for (const x of [-13.6, 13.6]) block(g, x - 0.3, -4 - i * 2.4, 0.6, 0.5, dark);
      });
      const robes = ['#f3efe6', '#b5353a', '#3f6fa8', '#e8b23f'];
      for (const [bearing, distance, isRidden] of [[228, 21, true], [234, 24, false], [275, 19, true]]) brush.sprite(bearing, distance, camel(2.4, isRidden ? brush.pick(robes) : null), { reach: 3, shade: 1.4, flip: bearing > 250 });
      brush.sprite(268, 26, camel(2.3, null), { reach: 3, shade: 1.4 });
      brush.scatter(26, [10, 28], (bearing, distance) => brush.sprite(bearing, distance, person(brush.pick([...robes, '#5d9a72', '#e8763c']), { hat: brush.pick([null, '#f0ece2', '#c8452f']), pack: brush.pick([null, '#4d5a6b']) }), { reach: 1, shade: 0.35 }));
      brush.scatter(30, [8, 27], (bearing, distance) => brush.sprite(bearing, distance, rock(brush.between(0.3, 1.5), '#c27c5c'), { reach: 1, shade: 0.5 }));
      for (const bearing of [20, 118, 170, 312]) brush.sprite(bearing, 24, bush(2.2, '#7d8f55', bearing === 118 ? '#e88aa8' : null), { reach: 2, shade: 1.2 });
      brush.sprite(330, 17, (g, t) => {
        area(g, 'M-2.400 0L-2.200-1.900L0-2.600L2.200-1.900L2.400 0Z', t('#3a2f33', 0.5));
        area(g, 'M-2.400-1.850L0-2.750L2.400-1.850L2.200-1.550Q0-2.200-2.200-1.550Z', t('#c8452f', 0.95));
        area(g, 'M-1 0V-1.500H1V0Z', t('#e2b98a', 0.8));
        for (let i = 0; i < 6; i++) block(g, -2.1 + i * 0.75, -0.5, 0.42, 0.5, t(['#d4574a', '#f0b53c', '#3f8fb0'][i % 3], 0.95));
      }, { reach: 3, shade: 2 });
    },
  };
};

const everest = () => {
  const peaks = [[polar(92, 8800), 5600, 4500, 1.05], [polar(119, 6900), 3000, 1750, 1], [polar(76, 8800), 3600, 2300, 1.2], [polar(52, 5200), 3300, 1650, 1.2], [polar(352, 7600), 3600, 1750, 1], [polar(164, 5600), 3000, 1500, 1.15], [polar(206, 9000), 4200, 2300, 1.35], [polar(268, 6200), 3300, 1500, 1.1], [polar(308, 6800), 3200, 1650, 1.2]];
  return {
    sun: [212, 40],
    sky: { top: '#0f4da6', middle: '#4f94da', low: '#cfe3f2', cover: 0.12 },
    air: { haze: '#c3d8ec', view: 26_000, shadow: '#5a76ad', warmth: '#fff4e0' },
    eye: 2,
    land: {
      detail: 1.01,
      height(x, y) {
        const d = Math.hypot(x, y);
        let z = (fbm(x * 0.03, y * 0.03, 4) - 0.5) * 9 * smooth(5, 80, d) + (noise(x * 0.5, y * 0.5) - 0.5) * 0.35 - smooth(40, 500, d) * 26;
        if (d > 900) {
          let high = 0;
          for (const [[px, py], radius, height, shape] of peaks) {
            const away = Math.hypot(x - px, y - py) / radius;
            if (away < 1) high = Math.max(high, height * (1 - away) ** shape);
          }
          const rough = ridged(x * 0.00055, y * 0.00055, 6);
          z += (high * (0.84 + rough * 0.2) + rough * 480 * smooth(3400, 1200, high)) * smooth(900, 3600, d);
        }
        return z;
      },
      color(ink, s) {
        if (s.d < 700) {
          soil(ink, s, ['#8f8a86', '#75706e', '#b3aca4'], 0.14);
          ink.mix('#eef4fb', smooth(0.52, 0.66, fbm(s.x * 0.05 + 4, s.y * 0.05, 3)) * 0.92);
          return;
        }
        ink.set('#6d6a74').mix('#4d4c5c', noise(s.x * 0.005, s.z * 0.012)).mix('#8d8076', smooth(0.55, 0.75, noise(s.x * 0.0016, s.z * 0.02)) * 0.6);
        const drift = noise(s.x * 0.006, s.y * 0.006) * 0.34 + noise(s.x * 0.02, s.z * 0.01) * 0.16;
        ink.mix('#f6faff', smooth(0.86, 0.5, s.steep + drift - 0.12) * smooth(-40, 260, s.z));
      },
    },
    landmarks(brush) {
      const colors = ['#3f7fd0', '#f7f7f2', '#d8392f', '#3f9a5c', '#f2c63c'];
      const tent = (color, w = 2.6) => (g, t) => {
        area(g, `M${-w / 2} 0Q${-w * 0.42} ${-w * 0.56} 0 ${-w * 0.58}Q${w * 0.42} ${-w * 0.56} ${w / 2} 0Z`, t(color, 1));
        area(g, `M${w * 0.06} ${-w * 0.58}Q${w * 0.42} ${-w * 0.56} ${w / 2} 0L${w * 0.2} 0Q${w * 0.2} ${-w * 0.4} ${w * 0.06} ${-w * 0.58}Z`, t(color, 0.35));
        area(g, `M${-w * 0.2} 0Q${-w * 0.18} ${-w * 0.34} ${-w * 0.04} ${-w * 0.36}Q${w * 0.1} ${-w * 0.34} ${w * 0.12} 0Z`, t('#3a3436', 0.4));
        line(g, `M${-w * 0.36} ${-w * 0.3}L${-w * 0.8} 0M${w * 0.36} ${-w * 0.3}L${w * 0.8} 0`, t('#efe8da', 0.8), 0.03);
      };
      brush.scatter(46, [18, 95], (bearing, distance) => brush.sprite(bearing, distance, tent(brush.pick(['#f2a72c', '#f7c93c', '#e8632c', '#d8392f'])), { reach: 3, shade: 1.6 }), { from: 28, to: 150 });
      brush.sprite(140, 11, tent('#f2a72c', 3), { reach: 3, shade: 1.8 });
      for (const [bearing, coat, distance] of [[122, '#d8392f', 12], [127, '#3f7fd0', 13], [62, '#3f9a5c', 20], [66, '#f2c63c', 21], [250, '#d8392f', 26]]) brush.sprite(bearing, distance, person(coat, { hat: '#2c3550', pack: '#4d5a6b', legs: '#23283a' }), { reach: 1, shade: 0.4 });
      // A cairn with prayer flags streaming from it.
      brush.sprite(40, 13, (g, t, random) => {
        flags(g, t, [0, -4.4], [-8, -0.3], 0.9, 0.42, colors);
        flags(g, t, [0, -4.4], [8, -0.4], 1, 0.42, colors);
        flags(g, t, [0, -4.4], [-4.6, 0.6], 0.6, 0.42, colors);
        flags(g, t, [0, -4.4], [4.8, 0.7], 0.6, 0.42, colors);
        for (let i = 0; i < 26; i++) {
          const y = -random() * 1.9;
          oval(g, (random() - 0.5) * (2.6 + y), y, 0.34, 0.2, t(['#8f8a86', '#a8a29b', '#6f6b69'][i % 3], 0.8));
        }
        line(g, 'M0-1.200V-4.600', t('#9a7a55', 0.8), 0.09);
      }, { reach: 9, shade: 2 });
      for (const [bearing, distance] of [[232, 15], [238, 17], [226, 19]]) brush.sprite(bearing, distance, (g, t, random) => {
        // Yaks carry the loads up here.
        g.scale(1.6, 1.6);
        leaves(g, t, random, 0, -0.62, 0.62, 0.34, '#3f342f', { count: 40 });
        area(g, 'M-.56-.6Q-.62-.1-.5-.06L.42-.06Q.56-.2.52-.6Z', t('#332a27', 0.4));
        for (const x of [-0.4, -0.2, 0.2, 0.38]) block(g, x - 0.05, -0.12, 0.1, 0.12, t('#1f1a19', 0.3));
        area(g, 'M.46-.86Q.7-.9.84-.62L.8-.42Q.66-.36.56-.5Z', t('#4a3d36', 0.6));
        line(g, 'M.56-.86Q.46-1.080.6-1.140M.72-.8Q.86-.96.78-1.080', t('#d8cbb8', 0.9), 0.045);
        block(g, -0.42, -1.12, 0.66, 0.34, t('#d8392f', 0.9));
        block(g, -0.42, -0.98, 0.66, 0.07, t('#f2c63c', 1));
      }, { reach: 2, shade: 1 });
      brush.scatter(70, [4, 40], (bearing, distance) => brush.sprite(bearing, distance, rock(brush.between(0.3, 1.6), brush.pick(['#8f8a86', '#7a7573'])), { reach: 1, shade: 0.5 }));
      // Snow blowing off the summit.
      mist(brush, 96.500, 8700, 3560, 800, 80, 0.6);
      for (let i = 0; i < 4; i++) mist(brush, 60 + i * 44, 5200, 260 + i * 70, 1500, 90, 0.5);
    },
  };
};

const haLongBay = () => {
  const towers = [];
  for (let i = 0; i < 60; i++) {
    const bearing = i * 47.3;
    const distance = 260 + ((i * 197) % 2300);
    const wide = 60 + ((i * 53) % 120);
    towers.push([polar(bearing, distance), wide, 55 + ((i * 71) % 130) + distance * 0.02]);
  }
  towers.push([polar(24, 250), 74, 118], [polar(338, 330), 90, 142], [polar(300, 210), 52, 84], [polar(78, 340), 100, 125]);
  return {
    sun: [66, 30],
    sky: { top: '#5f9ec4', middle: '#aed0d8', low: '#e9efe6', cover: 0.4, cloudShade: '#a8bcc2' },
    air: { haze: '#d5e3e0', view: 1700, warmth: '#fff3d8', shadow: '#4c7480' },
    eye: 3.2,
    land: {
      water: -1,
      shallows: 2.2,
      far: 6000,
      detail: 1.011,
      height(x, y) {
        const d = Math.hypot(x, y);
        let z = d < 22 ? -0.4 + smooth(13, 3, Math.hypot(x, y * 0.8) + (noise(x * 0.2, y * 0.2) - 0.5) * 5) * 1.3 : -6;
        if (d < 120) return z;
        for (const [[px, py], wide, tall] of towers) {
          const [dx, dy] = [x - px, y - py];
          if (Math.abs(dx) > wide || Math.abs(dy) > wide) continue;
          const away = Math.hypot(dx, dy) / wide + (noise(x * 0.03, y * 0.03) - 0.5) * 0.42;
          if (away < 0.94) z = Math.max(z, tall * smooth(0.94, 0.55, away) * (0.72 + noise(x * 0.045, y * 0.045) * 0.46) - 2);
        }
        return z;
      },
      color(ink, s) {
        if (s.d < 60) {
          soil(ink, s, ['#e6d6ae', '#d6c291', '#f6ecd0'], 0.3);
          return;
        }
        ink.set('#a9a793').mix('#77786c', smooth(0.4, 0.7, noise(s.x * 0.12 + s.y * 0.12, s.z * 0.03))).mix('#c9c3ab', smooth(0.6, 0.8, noise(s.x * 0.05, s.z * 0.2)) * 0.6);
        const leafy = noise(s.x * 0.06 + s.y * 0.05, s.z * 0.07);
        ink.mix('#4f8142', smooth(0.62, 0.35, s.steep * 0.62 + leafy * 0.34) * smooth(1, 9, s.z)).mix('#2f5f38', smooth(0.5, 0.7, noise(s.x * 0.2, s.z * 0.2 + s.y * 0.2)) * 0.5 * smooth(1, 9, s.z));
        // Waves have eaten a dark notch at the waterline.
        ink.mix('#4a4a42', smooth(3.500, 0, s.z) * 0.8);
      },
    },
    water: { deep: '#2f7a72', shallow: '#7fc0a6', ripple: 0.6, foam: 0.5 },
    landmarks(brush) {
      for (const [bearing, distance, h, flip] of [[6, 74, 17, false], [52, 150, 18, true], [318, 190, 18, false], [196, 160, 18, false], [262, 260, 19, true]]) brush.sprite(bearing, distance, junk(h), { reach: 16, z: -1, mirror: 0.42, flip });
      brush.sprite(30, 24, canoe(5, ['#6b5bb0', '#e8b23f'], 'cone'), { reach: 4, z: -1, mirror: 0.35 });
      brush.sprite(342, 34, canoe(5, ['#d4574a'], 'cone'), { reach: 4, z: -1, mirror: 0.35, flip: true });
      // A floating fishing village.
      for (let i = 0; i < 9; i++) brush.sprite(104 + i * 5, 120 + (i % 3) * 16, (g, t) => {
        block(g, -5, -0.9, 10, 0.9, t('#8a6a45', 0.6));
        for (const x of [-4, -1.4, 1.4, 4]) oval(g, x, -0.1, 0.8, 0.4, t('#3f7fd0', 0.8));
        block(g, -3.4, -3.6, 6.8, 2.8, t(['#4fa0a8', '#e2a43f', '#8fbf72', '#d97a5a'][i % 4], 0.85));
        block(g, -0.9, -3, 1.4, 2.2, t('#3a2f2a', 0.3));
        block(g, 1.4, -2.9, 1.2, 1, t('#f3efe6', 0.9));
        area(g, 'M-4.300-3.500L-3-5L3-5L4.300-3.500Z', t('#a8553c', 0.8));
      }, { reach: 7, z: -1, mirror: 0.3 });
      brush.scatter(18, [4, 9], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.6 ? rock(brush.between(0.4, 1.3), '#a39f8e') : tuft(0.6, '#6f9a55'), { reach: 1, shade: 0.4 }), { from: 140, to: 260 });
      brush.sprite(222, 8.5, palm(7, '#4f8a42', -0.25), { reach: 6, shade: 1.4 });
      brush.sprite(236, 9.5, palm(6, '#4f8a42', 0.2), { reach: 6, shade: 1.4 });
      brush.sprite(176, 7, canoe(4.6, []), { reach: 4, shade: 1.8 });
      brush.sprite(171, 8, person('#3f8fb0', { hat: 'cone' }), { reach: 1, shade: 0.35 });
      for (let i = 0; i < 6; i++) brush.sprite(14 + i * 4, 180, bird(1.8), { z: 40 + (i % 3) * 9 });
      for (const [bearing, up] of [[40, 40], [320, 55], [150, 30], [230, 36], [90, 34]]) mist(brush, bearing, 900, up, 420, 26, 0.4);
    },
  };
};

export const ASIA = {
  'great-wall-mutianyu': greatWall,
  'mount-fuji': mountFuji,
  'taj-mahal': tajMahal,
  'angkor-wat': angkorWat,
  'petra-treasury': petra,
  'everest-base-camp': everest,
  'ha-long-bay': haLongBay,
};
