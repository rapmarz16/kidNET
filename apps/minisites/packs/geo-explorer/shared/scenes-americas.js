import { blocks, forest, grass, paving, peak, range, snow, soil } from './ground.js';
import { clamp, fbm, noise, polar, ridged, smooth, turnTo } from './paint-kit.js';
import { mist } from './scenes-africa.js';
import {
  area, bird, block, broadleaf, bush, canoe, condor, conifer, fern, ferry, flamingo, flower, grazer, kapok, leaves, line,
  oval, palm, person, rock, sailboat, toucan, tuft, turned,
} from './props.js';

const DEGREES = 180 / Math.PI;

const grandCanyon = () => {
  const layers = ['#e6d3ae', '#d9b88a', '#c9764f', '#d98d62', '#b4583f', '#c76f4c', '#9d5743', '#a98a68', '#7f7a5e'];
  const DEEP = 1050;
  return {
    sun: [262, 30],
    sky: { top: '#2a70c4', middle: '#86b9e6', low: '#e9e2da', cover: 0.36 },
    air: { haze: '#d7cfd6', view: 13_000, warmth: '#ffe2b8', shadow: '#6a5a8c' },
    eye: 3.4,
    land: {
      detail: 1.009,
      far: 30_000,
      height(x, y) {
        const near = (noise(x * 0.3, y * 0.3) - 0.5) * 0.3;
        const rim = 6.4 + (noise(x * 0.09, 7) - 0.5) * 2.4 + Math.sin(x * 0.0016) * 160 * smooth(30, 500, Math.abs(x));
        if (y < rim) return near + smooth(20, 300, -y) * 8;
        const across = clamp((y - rim) / 9500);
        const bowl = Math.sin(Math.PI * across ** 0.75) ** 0.55;
        // Side canyons cut the land into temples and long points.
        const cut = ridged(x * 0.00042 + 3, y * 0.00042, 5);
        const depth = clamp(bowl * 1.3 - cut * 0.86 * smooth(0.02, 0.2, across));
        // Hard rock makes cliffs and soft rock makes slopes, so the walls go down in steps.
        const step = depth * 6;
        const whole = Math.floor(step);
        return near - DEEP * ((whole + smooth(0.55, 0.95, step - whole)) / 6) - smooth(rim, rim + 9, y) * 24;
      },
      color(ink, s) {
        if (s.y < 40 && s.z > -3) {
          soil(ink, s, ['#d3b48a', '#bf9a70', '#e4cda6'], 0.2);
          ink.mix('#7d8a55', smooth(30, 160, -s.y) * smooth(0.4, 0.6, noise(s.x * 0.12, s.y * 0.12)));
          return;
        }
        const band = clamp((-s.z + (noise(s.x * 0.002, s.y * 0.002) - 0.5) * 40) / DEEP) * (layers.length - 1);
        const i = Math.min(layers.length - 2, Math.floor(band));
        ink.set(layers[i]).mix(layers[i + 1], smooth(0.75, 1, band - i));
        ink.light(0.86 + noise(s.z * 0.11, 5) * 0.28).mix('#8a8d5e', smooth(0.24, 0.08, s.steep) * 0.45);
        if (s.z < -DEEP * 0.93) ink.mix('#5d8a78', smooth(0.5, 0.6, noise(s.x * 0.001, s.y * 0.0035)) * 0.8);
      },
    },
    landmarks(brush) {
      for (let bearing = -72; bearing < 72; bearing += 9) {
        const radius = 5.6;
        const [a, b] = [polar(bearing, radius), polar(bearing + 9, radius)];
        const z = brush.ground(...a);
        brush.add(radius, () => {
          for (const up of [0.55, 1.05]) brush.rope([[...a, z + up], [...b, z + up]], '#8b8f94', 0.05, radius);
          brush.rope([[...a, z], [...a, z + 1.12]], '#6d6257', 0.09, radius);
        });
      }
      const juniper = (h) => (g, t, random) => {
        line(g, `M0 0Q${-h * 0.14} ${-h * 0.3} ${h * 0.05} ${-h * 0.5}M${-h * 0.03} ${-h * 0.3}L${-h * 0.24} ${-h * 0.55}`, t('#8a7560', 0.6), h * 0.055);
        for (const [x, y, w] of [[-0.24, 0.62, 0.22], [0.1, 0.66, 0.28], [0.3, 0.5, 0.17], [-0.05, 0.84, 0.18]]) leaves(g, t, random, h * x, -h * y, h * w, h * w * 0.7, '#5d7a4c', { count: 30 });
      };
      for (const [bearing, distance, h] of [[74, 12, 4], [98, 16, 5], [282, 11, 4.4], [262, 17, 5], [128, 14, 4.5], [152, 20, 5.5], [176, 24, 6], [206, 18, 5], [232, 24, 6]]) brush.sprite(bearing, distance, juniper(h), { reach: 5, shade: h * 0.35 });
      brush.scatter(150, [28, 280], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.5 ? conifer(brush.between(7, 14), '#46683f') : juniper(brush.between(4, 7)), { reach: 6, shade: 1.6 }), { from: 112, to: 250 });
      for (const [bearing, coat] of [[-64, '#d4574a'], [-54, '#3f6fa8'], [72, '#f0b53c']]) brush.sprite(bearing, 6.6, person(coat, { hat: '#e2d2ac', pack: '#5d7a4c' }), { reach: 1, shade: 0.35 });
      brush.sprite(84, 5.4, (g, t) => {
        line(g, 'M-.5 0L0-1.300L.5 0M0-1.200V0', t('#6d6257', 0.6), 0.07);
        area(g, 'M-.42-1.500L.36-1.640L.42-1.360L-.38-1.260Z', t('#3f6f8a', 0.9));
      }, { reach: 1, shade: 0.3 });
      for (const [bearing, distance, up] of [[14, 46, 11], [28, 90, 26], [336, 120, 20]]) brush.sprite(bearing, distance, condor(3), { z: up, reach: 3 });
      brush.scatter(60, [4, 14], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.6 ? rock(brush.between(0.2, 0.7), '#c9a57c') : tuft(0.35, '#a8a268'), { reach: 0.8, shade: 0.25 }));
      // The path of a desert agave.
      for (const [bearing, distance] of [[112, 7], [296, 8]]) brush.sprite(bearing, distance, (g, t) => {
        for (let i = 0; i < 13; i++) {
          const lean = i / 12 - 0.5;
          area(g, `M${lean * 0.3 - 0.07} 0L${lean * 1.5} ${-0.8 + Math.abs(lean) * 0.7}L${lean * 0.3 + 0.07} 0Z`, t('#7f9a7a', 0.95 - Math.abs(lean)));
        }
      }, { reach: 1, shade: 0.7 });
    },
  };
};

const liberty = (g, t) => {
  // Granite walls and pedestal.
  area(g, 'M-31 1L-27-14H27L31 1Z', t('#b9ae9c', 0.6));
  for (let i = 0; i < 5; i++) line(g, `M${-30.4 + i * 0.8} ${-2 - i * 2.6}H${30.4 - i * 0.8}`, t('#90877a', 0.5), 0.25);
  area(g, 'M-12-14L-9.500-40H9.500L12-14Z', t('#d2c6b0', 0.85));
  area(g, 'M4-14L3.500-40H9.500L12-14Z', t('#d2c6b0', 0.4));
  block(g, -11, -42.5, 22, 3, t('#e2d8c4', 0.95));
  block(g, -11.4, -18, 22.8, 1.4, t('#e2d8c4', 0.9));
  for (let i = 0; i < 4; i++) block(g, -5 + i * 2.9, -36, 1.5, 9, t('#6d655a', 0.35));
  const [copper, dark, pale] = [t('#7fb8a4', 0.85), t('#4a8274', 0.3), t('#a9d8c4', 1.1)];
  const base = -42.5;
  g.save();
  g.translate(0, base);
  // Robe, with deep folds.
  area(g, 'M-6 0Q-7-9-5.600-19Q-5.400-26-3.600-29L3.600-29Q5.600-25 5.800-18Q7-8 6.400 0Z', copper);
  area(g, 'M1.600 0Q3.400-12 1.800-28L3.600-29Q5.600-25 5.800-18Q7-8 6.400 0Z', dark);
  for (const [x, bend, color] of [[-4.8, -0.8, pale], [-3.4, 0.2, dark], [-2.2, -0.4, pale], [-0.9, 0.4, dark], [0.5, -0.2, pale], [2.6, 0.5, copper], [4.4, 0.6, copper]]) line(g, `M${x} 0Q${x + bend}-10 ${x * 0.62 + bend}-22`, color, 0.55);
  area(g, 'M-5.500-20Q0-13 5.700-22L5.900-17Q0-8-6-14Z', pale);
  line(g, 'M-5.600-16Q0-9.500 5.900-18.500', dark, 0.4);
  // The arm with the tablet.
  area(g, 'M3-27Q7.600-24 7.400-18.500L4.200-16.500Q3-20 2-23Z', copper);
  area(g, 'M4.600-23.500L8.400-24.600L9.800-15.600L6.200-14.300Z', pale);
  line(g, 'M5.800-21.500l2.200-.6M6.100-19.800l2.200-.6M6.300-18.100l2.200-.6', dark, 0.25);
  // The raised arm and torch.
  area(g, 'M-3.400-29L-5.800-37.500L-7.400-44L-5.300-44.400L-3.200-37L-.6-30Z', copper);
  area(g, 'M-3.200-27L-6.200-33L-4.200-37L-1-29.500Z', pale);
  area(g, 'M-8.200-44.600H-4.400L-5.300-47.500H-7.300Z', dark);
  block(g, -8.4, -48.2, 4.2, 0.8, copper);
  area(g, 'M-7.500-48.200Q-8.400-51-6.300-53.500Q-4.300-51-5.100-48.200Z', t('#ffd257', 1.1));
  area(g, 'M-6.900-48.200Q-7-50.200-6.200-51.700Q-5.500-50-5.700-48.200Z', t('#fff2b8', 1.2));
  // Head and crown with seven rays.
  block(g, -0.9, -31, 1.8, 2.4, copper);
  area(g, 'M-1.700-33.500Q-1.700-36.600 0-36.700Q1.700-36.600 1.700-33.500Q1.200-30.700 0-30.600Q-1.200-30.700-1.700-33.500Z', pale);
  area(g, 'M.4-36.700Q1.700-36.600 1.700-33.500Q1.200-30.700 0-30.600Q.8-33 .4-36.700Z', copper);
  line(g, 'M-1-33.900h.7M.35-33.900h.7M0-33.700v1M-.45-31.900h.9', dark, 0.2);
  for (let i = 0; i < 7; i++) {
    const turn = ((i - 3) * 24 - 90) / DEGREES;
    area(g, `M${Math.cos(turn - 0.12) * 1.8} ${-35.4 + Math.sin(turn - 0.12) * 1.6}L${Math.cos(turn) * 4.4} ${-35.4 + Math.sin(turn) * 4.2}L${Math.cos(turn + 0.12) * 1.8} ${-35.4 + Math.sin(turn + 0.12) * 1.6}Z`, pale);
  }
  area(g, 'M-2.200-35.200Q0-37.800 2.200-35.200L2-34.500Q0-36.400-2-34.500Z', copper);
  g.restore();
};

const statueOfLiberty = () => ({
  sun: [152, 44],
  sky: { top: '#2f78c8', middle: '#8dc0ea', low: '#e2edf3', cover: 0.38 },
  air: { haze: '#d6e4ee', view: 7000, shadow: '#5f769c' },
  eye: 2.4,
  land: {
    water: -2.6,
    shallows: 2,
    height(x, y) {
      const d = Math.hypot(x, y);
      // An island: you stand on its promenade, with the statue inland and the harbor behind you.
      const [cx, cy] = polar(315, 150);
      const island = Math.hypot(x - cx, (y - cy) * 1.05) - 168 + (noise(x * 0.01, y * 0.01) - 0.5) * 14;
      let z = island < 0 ? 0 : -7;
      if (d > 2300) z = Math.max(z, -7 + smooth(2300, 2380, d + (noise(x * 0.002, y * 0.002) - 0.5) * 300) * (9 + noise(x * 0.002, y * 0.002) * 12));
      return z;
    },
    color(ink, s) {
      if (s.d > 1000) {
        ink.set('#8f9a8a').mix('#a9a59c', noise(s.x * 0.01, s.y * 0.01));
        return;
      }
      const [cx, cy] = polar(315, 150);
      const out = Math.hypot(s.x - cx, (s.y - cy) * 1.05) - 168;
      const across = Math.abs(s.x * 0.7071 + s.y * 0.7071);
      if (out > -26 || across < 6.5) {
        ink.set('#c3b8a8').mix('#ab9f90', noise(s.x * 0.3, s.y * 0.3) * 0.6);
        paving(ink, (s.x + s.y) * 0.7, (s.x - s.y) * 0.7, 0.8, 0.16);
      } else grass(ink, s, ['#6fa34c', '#568c40', '#8bb85c']);
    },
  },
  water: { deep: '#285a78', shallow: '#4d8791', ripple: 1, foam: 0.3 },
  landmarks(brush) {
    brush.facade(315, 132, { width: 66, height: 98, z: 0, below: 1 }, liberty);
    // Lower Manhattan across the harbor.
    const glass = ['#7f9fb8', '#9db6c6', '#b9c3c8', '#8a97a8', '#c9bfae', '#a98f7d', '#6f8aa6'];
    for (let i = 0; i < 120; i++) {
      const bearing = 46 + brush.between(-19, 19);
      const middle = 1 - Math.abs(bearing - 46) / 19;
      const h = brush.between(50, 120) + middle * brush.between(30, 190);
      const w = brush.between(26, 52);
      const color = brush.pick(glass);
      brush.sprite(bearing, brush.between(2450, 2900), (g, t) => {
        block(g, -w / 2, -h, w, h + 6, t(color, 0.95));
        block(g, w * 0.14, -h, w * 0.36, h + 6, t(color, 0.35));
        for (let y = 8; y < h; y += 9) block(g, -w * 0.44, -h + y, w * 0.9, 3, t('#4d6a84', 0.6, 0.55));
        if (h > 200) line(g, `M0 ${-h}v-34`, t('#8f9aa6', 0.8), 3);
      }, { z: 2, reach: 60 });
    }
    brush.sprite(43, 2440, (g, t) => {
      // One World Trade Center and its spire.
      area(g, 'M-32 4L-32-60L-22-417H22L32-60V4Z', t('#8fb3cc', 0.95));
      area(g, 'M0 4L-32-60L0-417L32-60Z', t('#b9d4e4', 1.05));
      area(g, 'M4 4L32-60L22-417L6-417Z', t('#6f93b0', 0.5));
      line(g, 'M0-417V-541', t('#cfd8de', 1), 5);
    }, { z: 2, reach: 60 });
    brush.sprite(76, 2700, (g, t) => {
      // A bridge between two shores.
      for (const x of [-240, 240]) {
        area(g, `M${x - 14} 10V-84H${x + 14}V10Z`, t('#a9937c', 0.8));
        for (const u of [-6, 6]) area(g, `M${x + u - 3.6}-46V-68Q${x + u}-78 ${x + u + 3.6}-68V-46Z`, t('#dce8ee', 1));
      }
      block(g, -480, -42, 960, 5, t('#8a7f76', 0.6));
      line(g, 'M-480-42Q-330-46-240-82Q0-10 240-82Q330-46 480-42', t('#7d746c', 0.7), 3);
      for (let i = -23; i < 24; i++) line(g, `M${i * 10}-42V${-44 - (i / 24) ** 2 * 36}`, t('#7d746c', 0.7), 0.9);
    }, { z: 0, reach: 500 });
    for (let i = 0; i < 90; i++) {
      const bearing = brush.between(222, 298);
      const h = brush.between(20, 60);
      const color = brush.pick(['#b9b0a6', '#a98f7d', '#c9c4bb', '#93a3b0']);
      brush.sprite(bearing, brush.between(2450, 2900), (g, t) => {
        block(g, -h * 0.4, -h, h * 0.8, h + 6, t(color, 0.8));
        block(g, h * 0.1, -h, h * 0.3, h + 6, t(color, 0.3));
      }, { z: 2 });
    }
    for (const [bearing, distance, w, trim, flip] of [[98, 260, 46, '#e8762c', false], [168, 420, 40, '#1f6e5c', true], [128, 620, 44, '#e8762c', true]]) brush.sprite(bearing, distance, ferry(w, '#f7f4ec', trim), { z: -2.6, reach: 50, flip });
    for (const [bearing, distance, sail] of [[112, 320, '#ffffff'], [150, 250, '#e8f0f4'], [194, 380, '#f0c24a']]) brush.sprite(bearing, distance, sailboat(15, sail), { z: -2.6, reach: 10, mirror: 0.3 });
    // Railings and trees along the promenade.
    const [cx, cy] = polar(315, 150);
    for (let turn = 96; turn < 176; turn += 2) {
      const at = (angle) => [cx + polar(angle, 165)[0], cy + polar(angle, 165)[1] / 1.05];
      const [a, b] = [at(turn), at(turn + 2)];
      const away = Math.hypot(...a);
      if (away > 90) continue;
      brush.add(away, () => {
        for (const up of [0.2, 0.62, 1.05]) brush.rope([[...a, up], [...b, up]], '#3f5a58', 0.05, away);
        brush.rope([[...a, 0], [...a, 1.15]], '#3f5a58', 0.1, away);
      });
    }
    for (const side of [-1, 1]) for (let along = 24; along < 100; along += 13) {
      const [x, y] = [(-along + side * 16) * 0.7071, (along + side * 16) * 0.7071];
      brush.sprite(Math.atan2(x, y) * DEGREES, Math.hypot(x, y), broadleaf(9.5, '#5d8f45'), { reach: 6, shade: 2.6 });
    }
    for (const [bearing, distance, h] of [[276, 58, 12], [264, 44, 11], [354, 60, 12], [6, 46, 11], [250, 62, 12], [20, 66, 12]]) brush.sprite(bearing, distance, broadleaf(h, '#4f8240'), { reach: 7, shade: 3 });
    brush.scatter(24, [13, 80], (bearing, distance) => brush.sprite(bearing, distance, person(brush.pick(['#d4574a', '#3f6fa8', '#f0b53c', '#5d9a72', '#f3efe6', '#8f5bb0']), { pack: brush.pick([null, '#4d5a6b']), hat: brush.pick([null, '#5fae98']) }), { reach: 1, shade: 0.35 }), { from: 285, to: 345, where: (x, y) => Math.abs(x + y) < 12 });
    brush.sprite(272, 13, (g, t) => {
      turned(g, t, 0, 0, [[0.32, 0], [0.12, 0.2], [0.1, 1.2], [0.22, 1.3]], '#3f5a58');
      g.save();
      g.translate(0, -1.5);
      g.rotate(-0.2);
      block(g, -0.42, -0.16, 0.84, 0.32, t('#4d6a68', 0.9));
      g.restore();
    }, { reach: 1, shade: 0.4 });
    for (let i = 0; i < 9; i++) brush.sprite(84 + i * 9, 40 + (i % 4) * 9, bird(1.3, '#eef2f5'), { z: 6 + (i % 3) * 4 });
  },
});

const chichenItza = () => {
  const center = polar(24, 78);
  const temple = polar(82, 96);
  return {
    sun: [218, 52],
    sky: { top: '#2272c8', middle: '#78b8ea', low: '#e4eee8', cover: 0.44 },
    air: { haze: '#dde9e2', view: 2600, shadow: '#5f7488' },
    land: {
      height: (x, y) => (noise(x * 0.2, y * 0.2) - 0.5) * 0.16,
      color(ink, s) {
        grass(ink, s, ['#7ca64c', '#64903f', '#b3bb68']);
        ink.mix('#d3c49c', smooth(3.4, 2, Math.abs(turnTo(24, s.bearing)) * 0.01745 * s.d + (noise(s.x * 0.6, s.y * 0.6) - 0.5) * 2) * smooth(74, 60, s.d) * 0.9);
      },
    },
    landmarks(brush) {
      brush.scatter(260, [160, 330], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.16 ? palm(brush.between(12, 17)) : broadleaf(brush.between(11, 19), brush.pick(['#4d8a3c', '#3c7535', '#6a9a45'])), { reach: 14, shade: 4 }));
      const turn = 217;
      const greys = ['#cfc4ac', '#c3b79f', '#d8cdb6'];
      const distance = Math.hypot(...center);
      for (let i = 0; i < 9; i++) {
        const w = 56 - i * 5.1;
        const z = i * 2.7;
        brush.solid(cornersOf(center, w, turn), z, z + 2.7, greys[i % 3], {
          order: distance + i * 0.1,
          top: '#ddd3bd',
          decorate(wall) {
            if (wall.length < 8) return;
            const gap = wall.length / 9;
            for (let u = 0; u < 9; u++) wall.box(u * gap + gap * 0.16, 0.5, gap * 0.68, 1.6, '#a99e88', 0.55);
            wall.box(0, 2.35, wall.length, 0.35, '#e6dcc8');
            for (let u = 0; u < wall.length; u += 1.3) wall.line(u, 0, u, 2.3, '#a2967f', 0.05, 0.4);
          },
        });
      }
      brush.add(distance - 1, () => {
        // A stairway climbs the middle of every side.
        for (const spin of [turn, turn + 90, turn + 180, turn + 270]) {
          const [fx, fy] = polar(spin, 1);
          const [sx, sy] = polar(spin + 90, 1);
          const spot = (out, side, z) => [center[0] + fx * out + sx * side, center[1] + fy * out + sy * side, z];
          if (fx * (center[0] + fx * 28) + fy * (center[1] + fy * 28) > -30) continue;
          const lit = clamp(fx * brush.light.sun[0] + fy * brush.light.sun[1]) * 0.6 + 0.35;
          brush.fill([spot(33, -5, 0), spot(33, 5, 0), spot(7.6, 5, 24.3), spot(7.6, -5, 24.3)], brush.tone('#d8cdb6', distance, lit));
          for (let i = 0; i < 46; i++) {
            const s = i / 46;
            brush.fill([spot(33 - s * 25.4, -4, s * 24.3), spot(33 - s * 25.4, 4, s * 24.3)], brush.tone('#8f846f', distance, lit, 0.75), { isOpen: true, line: 1 });
          }
          for (const side of [-4.6, 4.6]) brush.fill([spot(33, side - 0.5, 0.7), spot(33, side + 0.5, 0.7), spot(7.6, side + 0.5, 25), spot(7.6, side - 0.5, 25)], brush.tone('#eee5d2', distance, lit));
          for (const side of [-4.7, 4.7]) brush.fill([spot(34.6, side - 0.9, 0), spot(34.6, side + 0.9, 0), spot(33.4, side + 0.8, 1.7), spot(33.4, side - 0.8, 1.7)], brush.tone('#b9ad96', distance, lit));
        }
      });
      brush.solid(cornersOf(center, 13.5, turn), 24.3, 30.4, '#d3c8b0', {
        order: distance + 1,
        decorate(wall) {
          wall.box(wall.length * 0.5 - 2, 0, 1.6, 3.4, '#4a4036');
          wall.box(wall.length * 0.5 + 0.5, 0, 1.6, 3.4, '#4a4036');
          wall.box(0, 3.9, wall.length, 0.5, '#b0a48c');
          for (let u = 1; u < wall.length - 1; u += 2.4) wall.box(u, 4.6, 1.2, 0.9, '#a99e88');
        },
      });
      // The Temple of the Warriors with its rows of columns.
      for (let i = 0; i < 4; i++) brush.box(...temple, 40 - i * 5, 40 - i * 5, i * 2.9, i * 2.9 + 2.9, greys[i % 3], {
        turn: 262, order: 97 + i * 0.1, top: '#ddd3bd',
        decorate(wall) {
          for (let u = 1; u < wall.length - 2; u += 3.4) wall.box(u, 0.7, 2.2, 1.5, '#a99e88', 0.6);
        },
      });
      for (let row = 0; row < 5; row++) for (let i = 0; i < 13; i++) {
        const [ax, ay] = polar(262, 25 + row * 3.6);
        const [bx, by] = polar(172, (i - 6) * 3.7);
        const [x, y] = [temple[0] + ax + bx, temple[1] + ay + by];
        brush.sprite(Math.atan2(x, y) * DEGREES, Math.hypot(x, y), (g, t) => {
          turned(g, t, 0, 0, [[0.42, 0], [0.42, 2.7]], '#d3c8b0', { shady: 0.3 });
          block(g, -0.56, -2.95, 1.12, 0.3, t('#e6dcc8', 0.9));
        }, { reach: 1, shade: 0.6 });
      }
      // The great ball court: two long walls, each with a stone ring high up.
      for (const [bearing, away] of [[292, 88], [318, 96]]) {
        const [x, y] = polar(bearing, away);
        brush.box(x, y, 62, 7, 0, 8.2, '#c9bea6', {
          turn: 128,
          top: '#ddd3bd',
          decorate(wall) {
            for (let v = 1.4; v < 8; v += 1.4) wall.line(0, v, wall.length, v, '#a2967f', 0.08, 0.6);
            if (wall.length < 20) return;
            wall.box(0, 0, wall.length, 1.8, '#b5a991');
            wall.arch(wall.length / 2 - 0.9, 5.2, 1.8, 1.8, '#8a7f6b');
            wall.arch(wall.length / 2 - 0.4, 5.7, 0.8, 0.8, '#d8cdb6');
          },
        });
      }
      brush.sprite(38, 10, (g, t) => {
        // A big iguana warms up on a stone.
        g.translate(0, 0.52);
        area(g, 'M-1.700-.36Q-1-.56-.5-.66Q0-.84.46-.74Q.6-.9.82-.84L1-.72L.8-.62Q.5-.52.3-.52L-.4-.5Q-1-.46-1.700-.36Z', t('#7d8a55', 0.85));
        for (let i = 0; i < 9; i++) area(g, `M${-0.5 + i * 0.1}-.7l.05-.12l.05.12Z`, t('#5b6640', 0.8));
        oval(g, 0.78, -0.77, 0.03, 0.03, t('#2a2016', 0.2));
      }, { z: 0.92, reach: 2 });
      brush.sprite(38, 10.2, rock(2, '#b9ad96'), { reach: 2, shade: 1.2 });
      brush.scatter(26, [16, 74], (bearing, distance) => brush.sprite(bearing, distance, person(brush.pick(['#d4574a', '#3f6fa8', '#f0b53c', '#f3efe6', '#e06a9a', '#5d9a72']), { hat: brush.pick(['#e2c98c', '#f0ece2', null]) }), { reach: 1, shade: 0.35 }), { from: -60, to: 120 });
      for (const [bearing, distance, blossom] of [[140, 24, '#e8452f'], [160, 30, '#e8862c'], [188, 26, '#e8452f'], [214, 30, '#f0c24a'], [246, 26, '#e0457c']]) brush.sprite(bearing, distance, bush(3.4, '#4d8a3c', blossom), { reach: 3, shade: 1.6 });
      brush.sprite(200, 17, (g, t, random) => {
        broadleaf(8, '#4d8a3c')(g, t, random);
        // Two scarlet macaws.
        for (const x of [-0.8, 0.6]) area(g, `M${x}-4.600Q${x - 0.34}-4.200 ${x - 0.2}-3.300L${x}-2.400L${x + 0.14}-3.400Q${x + 0.3}-4.200 ${x}-4.600Z`, t('#d8322a', 1.1));
        for (const x of [-0.8, 0.6]) area(g, `M${x - 0.18}-3.700L${x - 0.04}-2.900L${x + 0.1}-3.700Z`, t('#2f7fd0', 1));
      }, { reach: 5, shade: 2.6 });
    },
  };
};

const cornersOf = ([x, y], w, turn) => {
  const [fx, fy] = polar(turn, w / 2);
  const [sx, sy] = polar(turn + 90, w / 2);
  return [[x + fx + sx, y + fy + sy], [x + fx - sx, y + fy - sy], [x - fx - sx, y - fy - sy], [x - fx + sx, y - fy + sy]];
};

const moraineLake = () => {
  const summits = Array.from({ length: 10 }, (_, i) => [polar(118 + i * 13.5, 3100 + (i % 3) * 420), 1500 + (i % 4) * 160, 1330 + ((i * 7) % 5) * 130]);
  return {
    sun: [98, 36],
    sky: { top: '#1f68bd', middle: '#76b1e4', low: '#dcebf4', cover: 0.28 },
    air: { haze: '#c6d9ea', view: 13_000, shadow: '#4f6a98' },
    eye: 9,
    land: {
      water: -7,
      shallows: 7,
      detail: 1.011,
      height(x, y) {
        const d = Math.hypot(x, y);
        // The rock pile you stand on dams the long lake to the southwest.
        const pile = 0 + (noise(x * 0.35, y * 0.35) - 0.5) * 2.4 - smooth(9, 42, d) * 12;
        const [along, across] = [-x * 0.5 - y * 0.866, Math.abs(-x * 0.866 + y * 0.5)];
        const bank = 130 + along * 0.17 + (noise(along * 0.01, across > 0 ? 3 : 8) - 0.5) * 60;
        const lake = along > -20 && along < 1750 && across < bank * Math.sqrt(smooth(-30, 170, along));
        const ashore = across - bank * Math.sqrt(smooth(-30, 170, along));
        const inland = d - 40;
        let z = lake ? -8 - Math.min(bank - across, 60) * 0.12 : -6 + Math.max(0, inland + (ashore - inland) * smooth(-260, 0, along)) * (0.16 + 0.3 * smooth(-60, 260, along));
        z = Math.min(z, 220 + smooth(600, 2500, d) * 100);
        if (d < 60) z = Math.max(pile, lake ? -20 : z);
        let high = 0;
        for (const [[px, py], radius, height] of summits) {
          const away = Math.hypot(x - px, y - py) / radius;
          if (away < 1) high = Math.max(high, height * (1 - away) ** 0.92);
        }
        if (high > 0) z += high * (0.74 + ridged(x * 0.0021, y * 0.0021, 5) * 0.55);
        return z + range(x, y, { near: 900, full: 3400, height: 900, size: 2100, sharp: 1.2 }) * smooth(0.4, 0, high / 900);
      },
      color(ink, s) {
        if (s.d < 46) {
          ink.set('#a39a90').mix('#7d766f', noise(s.x * 0.5, s.y * 0.5)).light(0.8 + noise(s.x * 2.6, s.y * 2.6) * 0.4);
          return;
        }
        const wooded = smooth(430, 250, s.z + noise(s.x * 0.006, s.y * 0.006) * 200) * smooth(0.62, 0.45, s.steep);
        const band = noise(s.z * 0.016 + noise(s.x * 0.002, s.y * 0.002) * 2, 3);
        ink.set('#8f8a8c').mix('#6a6670', smooth(0.4, 0.65, band)).mix('#b3a898', smooth(0.62, 0.82, band)).light(0.86 + noise(s.x * 0.03, s.z * 0.04) * 0.28);
        snow(ink, s, 620, 1250);
        ink.mix('#c3bbb0', smooth(0.5, 0.36, s.steep) * smooth(240, 420, s.z) * smooth(800, 560, s.z) * 0.5);
        if (wooded > 0) ink.mix(noise(s.x * (s.d < 500 ? 1.3 : 0.11), s.y * (s.d < 500 ? 1.3 : 0.11)) > 0.5 ? '#2f5a3c' : '#24482f', wooded);
      },
    },
    water: { deep: '#137f9e', shallow: '#4cc3c4', ripple: 0.35, foam: 0, clear: 0.85 },
    landmarks(brush) {
      const [ux, uy] = [-0.5, -0.866];
      brush.scatter(330, [46, 900], (bearing, distance, x, y) => {
        const z = brush.landHeight(x, y);
        if (z < -6 || z > 260) return;
        brush.sprite(bearing, distance, conifer(brush.between(13, 26), brush.pick(['#2f6040', '#3a6b42', '#28543a'])), { reach: 5 });
      });
      for (const [bearing, distance, h] of [[142, 26, 16], [136, 32, 19], [128, 24, 15], [306, 30, 18], [112, 30, 17], [96, 26, 16], [330, 26, 17], [352, 32, 19], [18, 28, 17], [44, 30, 18], [70, 27, 16]]) if (brush.landHeight(...polar(bearing, distance)) > -6) brush.sprite(bearing, distance, conifer(h, '#356643'), { reach: 5, shade: 1.6, z: -5 });
      for (const [along, side, w] of [[150, -28, 5.4], [205, 36, 5.4], [270, -70, 5.4]]) {
        const [x, y] = [ux * along + uy * side, uy * along - ux * side];
        brush.sprite(Math.atan2(x, y) * DEGREES, Math.hypot(x, y), (g, t, random) => {
          g.scale(1.3, 1.3);
          canoe(w, ['#3f6fa8', '#f0b53c'])(g, t, random);
          area(g, `M${-w / 2} ${-w * 0.13}Q0 ${-w * 0.03} ${w / 2} ${-w * 0.13}Q${w * 0.36} ${w * 0.02} 0 ${w * 0.02}T${-w / 2} ${-w * 0.13}Z`, t('#d4392f', 0.95));
        }, { reach: 5, z: -7, mirror: 0.35 });
      }
      // Logs that float at the end of the lake.
      brush.scatter(26, [38, 74], (bearing, distance, x, y) => {
        if (brush.landHeight(x, y) > -8) return;
        brush.sprite(bearing, distance, (g, t) => {
          line(g, 'M-3 0L3-.12', t('#8a7560', 0.7), 0.42);
          line(g, 'M-2.900-.12L2.900-.24', t('#c2ad92', 1), 0.12);
        }, { reach: 4, z: -7 });
      }, { from: 170, to: 250 });
      for (const [bearing, coat] of [[238, '#d4574a'], [244, '#3f8fb0']]) brush.sprite(bearing, 7.5, person(coat, { pack: '#4d5a6b', hat: '#e8b23f' }), { reach: 1, shade: 0.35 });
      const [lookX, lookY] = polar(176, 9.5);
      const perch = brush.landHeight(lookX, lookY) - 0.3;
      brush.sprite(176, 9.6, rock(3.6, '#a8a096'), { reach: 3, shade: 1.6, z: perch });
      brush.sprite(176.6, 9.4, (g, t) => {
        // A golden-mantled ground squirrel, on top of a boulder.
        g.scale(2.1, 2.1);
        area(g, 'M-.18 0Q-.2-.16-.06-.2Q.02-.26.06-.36Q.1-.42.18-.36L.2-.3Q.14-.26.12-.18L.1 0Z', t('#c98a4c', 0.9));
        line(g, 'M-.12-.16Q-.02-.2.06-.28', t('#f3ead6', 1), 0.022);
        line(g, 'M-.16-.03Q-.36-.04-.34-.24', t('#8a6a45', 0.8), 0.07);
        oval(g, 0.14, -0.34, 0.013, 0.015, t('#1c1510', 0.2));
      }, { reach: 1.4, z: perch + 1.86 });
      brush.scatter(60, [3.6, 18], (bearing, distance) => {
        const stone = rock(brush.between(0.5, 1.9), brush.pick(['#a39a90', '#8a837c', '#b5aca0']));
        // Nothing stands between you and the squirrel.
        if (distance > 11 || Math.abs(turnTo(176, bearing)) > 14) brush.sprite(bearing, distance, stone, { reach: 1.4, shade: 0.7 });
      });
      brush.sprite(300, 60, condor(2.2), { z: 34, reach: 2 });
    },
  };
};

const arenal = () => {
  const volcano = polar(96, 3500);
  return {
    sun: [292, 40],
    sky: { top: '#3f86c8', middle: '#97c4e2', low: '#e6eee6', cover: 0.5, cloudShade: '#9fb0ba' },
    air: { haze: '#d5e4dc', view: 4300, shadow: '#3d6a66' },
    eye: 2.2,
    land: {
      water: -125,
      shallows: 6,
      detail: 1.012,
      height(x, y) {
        const d = Math.hypot(x, y);
        const away = Math.hypot(x - volcano[0], y - volcano[1]);
        let z = (noise(x * 0.3, y * 0.3) - 0.5) * 0.2 - smooth(14, 260, d) * 44 + (fbm(x * 0.006, y * 0.006, 4) - 0.5) * 70 * smooth(40, 300, d);
        z += 1420 * (Math.exp(-away / 1080) - 0.0392) * (1 + (ridged(Math.atan2(x - volcano[0], y - volcano[1]) * 6, 2, 3) - 0.4) * 0.12 * smooth(0, 500, away)) - smooth(110, 20, away) * 60;
        // A great lake fills the valley in the west.
        z -= smooth(500, 1100, -x) * smooth(3400, 2600, Math.hypot(x + 2600, y)) * 110;
        return z + range(x, y, { near: 2600, full: 5600, height: 560, size: 1900 }) * smooth(400, 1800, away);
      },
      color(ink, s) {
        if (s.d < 15) {
          soil(ink, s, ['#7d6a4d', '#5f7a42', '#948258'], 0.25);
          return;
        }
        forest(ink, s, ['#4d8a45', '#20502f', '#6d9a48'], s.d < 500 ? 7 : 22);
        const high = s.z + noise(s.x * 0.01, s.y * 0.01) * 240;
        if (Math.hypot(s.x - volcano[0], s.y - volcano[1]) < 1500) ink.mix('#6d6266', smooth(560, 800, high)).mix('#4d464d', smooth(900, 1200, high) * 0.8);
      },
    },
    water: { deep: '#3d7f94', shallow: '#74b0ae', ripple: 0.4, foam: 0 },
    landmarks(brush) {
      for (const [bearing, up, wide, high] of [[96, 1330, 150, 90], [98.5, 1440, 250, 130], [102, 1570, 370, 160], [106, 1720, 480, 180]]) mist(brush, bearing, 3450, up - brush.ground(...polar(bearing, 3450)), wide, high, 1, '#f6f4f6');
      mist(brush, 90, 2700, 420, 1500, 70, 0.55);
      mist(brush, 110, 2400, 240, 1300, 60, 0.5);
      brush.scatter(150, [34, 220], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.25 ? palm(brush.between(12, 20), '#3f8a3f') : broadleaf(brush.between(12, 22), brush.pick(['#3f7f3c', '#2f6b36', '#5d9a45'])), { reach: 12 }), { from: 120, to: 260 });
      for (const [bearing, distance, h] of [[56, 26, 25], [140, 24, 27], [168, 20, 24], [204, 22, 26], [232, 26, 24], [306, 24, 25], [334, 21, 26], [12, 24, 27]]) brush.sprite(bearing, distance, kapok(h, brush.pick(['#2f6b33', '#3f7f3c', '#4d8a3f'])), { reach: 14, shade: 3 });
      // A hanging bridge crosses from tree to tree.
      brush.add(19, () => {
        const spot = (s, up) => {
          const [x, y] = polar(262 + s * 50, 19);
          return [x, y, 5.4 - Math.sin(s * Math.PI) * 1.7 + up];
        };
        const steps = Array.from({ length: 31 }, (_, i) => i / 30);
        for (const s of steps.slice(0, -1)) brush.fill([spot(s, 0), spot(s + 0.026, 0), spot(s + 0.026, 0.16), spot(s, 0.16)], brush.tone('#9a7a55', 19, 0.9));
        for (const up of [1.2, 0.7]) for (const s of steps.slice(0, -1)) brush.rope([spot(s, up), spot(s + 1 / 30, up)], '#5d6a5c', 0.05, 19);
        for (const s of steps) brush.rope([spot(s, 0), spot(s, 1.2)], '#5d6a5c', 0.035, 19);
      });
      brush.sprite(284, 18.8, person('#e8762c', { hat: '#e2d2ac', pack: '#3f6fa8' }), { z: 3.9, reach: 1 });
      brush.sprite(73, 5.2, (g, t, random) => {
        line(g, 'M-2.200.3Q-.4-.1 2.400-.2M.9-.08Q1.500-.6 1.900-.9', t('#6d5a42', 0.6), 0.13);
        for (const [x, y] of [[-1.6, 0], [1.9, -1], [2.3, -0.3], [-0.9, -0.1]]) leaves(g, t, random, x, y, 0.34, 0.2, '#4d9a45', { count: 16, dab: 0.4 });
        g.translate(0.1, -0.1);
        toucan(0.62)(g, t);
      }, { z: 2.6, reach: 3 });
      brush.sprite(24, 9, (g, t) => {
        // A sloth hangs under its branch and smiles.
        line(g, 'M-2.400-.2Q0 .1 2.400-.3', t('#6d5a42', 0.6), 0.17);
        for (const x of [-0.5, 0.45]) line(g, `M${x}-.05Q${x * 1.1}.3 ${x * 0.7}.55`, t('#8f7d62', 0.7), 0.15);
        oval(g, 0, 0.72, 0.62, 0.32, t('#9c8a6d', 0.85));
        oval(g, 0.62, 0.5, 0.23, 0.21, t('#d8c9a8', 1));
        for (const x of [0.54, 0.71]) oval(g, x, 0.48, 0.06, 0.045, t('#4a3a2c', 0.3), x);
        oval(g, 0.625, 0.54, 0.035, 0.025, t('#2a2018', 0.2));
        line(g, 'M.54.6Q.625.66.71.6', t('#4a3a2c', 0.3), 0.022);
      }, { z: 5.2, reach: 3 });
      brush.scatter(130, [3.4, 15], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.62 ? fern(brush.between(0.6, 1.4), brush.pick(['#3c8a3f', '#57a04a'])) : (g, t, random) => {
        // A heliconia, with its hanging red and yellow blossoms.
        fern(1.1, '#3c8a3f')(g, t, random);
        for (let i = 0; i < 5; i++) area(g, `M0 ${-0.55 - i * 0.16}l${i % 2 ? -0.26 : 0.26}-.1l${i % 2 ? 0.22 : -0.22} .18Z`, t(i % 2 ? '#f0452f' : '#ff7a3a', 1));
        line(g, 'M0-.4V-1.300', t('#d8322a', 0.9), 0.04);
      }, { reach: 1.6, shade: 0.4 }), { from: 118, to: 432 });
      for (let i = 0; i < 4; i++) brush.sprite(300 + i * 13, 8 + i, (g, t) => {
        const wing = t('#2f8ff0', 1.1);
        for (const side of [-1, 1]) area(g, `M0 0Q${side * 0.1}-.22 ${side * 0.24}-.16Q${side * 0.26}-.02 ${side * 0.04} .02Q${side * 0.2}.04 ${side * 0.14}.14Q${side * 0.04}.14 0 0Z`, wing);
        line(g, 'M0-.08V.1', t('#1c1a20', 0.3), 0.025);
      }, { z: 1.4 + (i % 3) * 0.5, reach: 0.5 });
    },
  };
};

// --- South America -----------------------------------------------------------------------

const machuPicchu = () => {
  const AHEAD = 338;
  const frame = (x, y) => {
    const [ux, uy] = polar(AHEAD, 1);
    return [x * ux + y * uy, x * uy - y * ux];
  };
  /** The spine of the mountain: down to the city, then up the famous peak. */
  const spine = (a) => (a < 0 ? -a * 0.42 : -Math.min(54, Math.max(0, a - 5) * 0.62) - smooth(330, 430, a) * 34);
  const width = (a) => 34 + 56 * smooth(40, 130, a) * smooth(430, 340, a);
  return {
    sun: [68, 40],
    sky: { top: '#4b86c4', middle: '#a3c6de', low: '#e8eeec', cover: 0.5, cloudShade: '#a5b3bd' },
    air: { haze: '#d3dfe2', view: 5200, shadow: '#46607e' },
    eye: 2.2,
    land: {
      detail: 1.0105,
      far: 24_000,
      height(x, y) {
        const [a, side] = frame(x, y);
        const d = Math.hypot(x, y);
        const out = Math.abs(side) - width(a);
        let z = spine(a);
        if (out > 0) z -= out * 1.55 + noise(x * 0.03, y * 0.03) * 22 * smooth(0, 60, out);
        // Farming terraces, cut like giant stairs.
        const isFarm = a > 6 && a < 330 && Math.abs(side) < width(a) + 40;
        if (isFarm && !(a > 120 && Math.abs(side) < 40)) {
          const step = 3.1;
          const level = Math.floor(z / step);
          z = (level + smooth(0.78, 1, z / step - level)) * step;
        } else if (isFarm) z = Math.round(z / 2.2) * 2.2;
        z = Math.max(z, peakAt(x, y, polar(341, 640), 215, 285, 0.82), peakAt(x, y, polar(331, 540), 105, 92, 0.85));
        z = Math.max(z, -430);
        if (d > 700) z = Math.max(z, -430 + smooth(700, 2600, d) * (260 + ridged(x * 0.00052, y * 0.00052, 5) * 1250));
        return z + (d < 30 ? (noise(x * 0.4, y * 0.4) - 0.5) * 0.2 : 0);
      },
      color(ink, s) {
        const [a, side] = frame(s.x, s.y);
        if (a > 4 && a < 335 && Math.abs(side) < width(a) + 42 && s.z > -150) {
          if (s.steep > 0.3) {
            ink.set('#b3a898').mix('#8d8375', noise(s.x * 0.4 + s.y * 0.4, s.z));
            blocks(ink, side + a, s.z + 300, 0.7, 1.1, 0.25);
          } else grass(ink, s, ['#86b04f', '#6d9a44', '#a3c465']);
          return;
        }
        if (s.d < 30) {
          grass(ink, s, ['#86b04f', '#6d9a44', '#a3c465']);
          ink.mix('#c3b08a', smooth(1.5, 0.9, Math.abs(side + Math.sin(a * 0.3))) * 0.8);
          return;
        }
        forest(ink, s, ['#5d8f4a', '#2f5f3a', '#7d9a55'], s.d < 1000 ? 9 : 40);
        ink.mix('#8a857d', smooth(0.42, 0.62, s.steep + (noise(s.x * 0.02, s.z * 0.02) - 0.5) * 0.3) * 0.75);
        if (s.d > 6000) snow(ink, s, 620, 900);
      },
    },
    covers: [520, 60],
    landmarks(brush) {
      const [ux, uy] = polar(AHEAD, 1);
      const [vx, vy] = polar(AHEAD + 90, 1);
      const spot = (a, side) => [ux * a + vx * side, uy * a + vy * side];
      const walls = ['#c3b9a8', '#b3a998', '#cfc5b3'];
      const house = (a, side, w, d, h, thatch) => {
        const [x, y] = spot(a, side);
        const low = brush.landHeight(x, y) - 1.5;
        const turn = AHEAD + 180;
        brush.box(x, y, w, d, low, low + h + 1.5, brush.pick(walls), {
          turn, top: '#6d8a48',
          decorate(wall) {
            for (let v = 1.8; v < wall.height; v += 0.75) wall.line(0, v, wall.length, v, '#8d8375', 0.06, 0.6);
            for (let u = 0.9; u < wall.length - 1; u += 1.9) wall.box(u, wall.height * 0.5, 0.7, 1, '#4d463d');
          },
        });
        const [ex, ey] = polar(turn + 90, w / 2);
        const away = Math.hypot(x, y);
        if (thatch) brush.gable(x, y, w, d, low + h + 1.5, low + h + 4.6, '#c2a262', { turn, order: away - 0.1 });
        else for (const sign of [-1, 1]) brush.add(away - 0.05, () => {
          // Roofless gable ends point at the sky.
          const [cx, cy] = [x + ex * sign, y + ey * sign];
          const [fx, fy] = polar(turn, d / 2);
          brush.fill([[cx + fx, cy + fy, low + h + 1.4], [cx - fx, cy - fy, low + h + 1.4], [cx, cy, low + h + 4.4]], brush.tone('#b8ae9c', away, sign > 0 ? 0.8 : 0.4));
        });
      };
      for (let a = 132; a < 330; a += 15) for (const side of [-34, -24, 16, 26, 36]) {
        if (brush.random() < 0.18) continue;
        house(a + brush.between(-3, 3), side + brush.between(-2, 2), brush.between(7, 10), brush.between(5, 6.5), brush.between(2.8, 3.6), brush.random() < 0.12);
      }
      brush.sprite(AHEAD - 5, 215, (g, t) => {
        // The Temple of the Sun, the only round wall in the city.
        turned(g, t, 0, 0, [[6.4, 0], [5.8, 6.5]], '#cfc5b3', { shady: 0.35 });
        for (const x of [-2.6, 1.4]) block(g, x, -4.6, 1.2, 1.7, t('#4d463d', 0.4));
      }, { reach: 9 });
      house(24, 24, 9, 6.5, 3.4, true);
      for (const [bearing, distance, h, color, flip] of [[352, 10, 1.75, '#d9bd92', false], [358, 13, 1.7, '#f0e8da', true], [322, 15, 1.7, '#8a5f3f', false]]) brush.sprite(bearing, distance, grazer(h, 'llama', color), { reach: 2, shade: 0.7, flip });
      for (const [bearing, distance, coat] of [[300, 9, '#d4574a'], [306, 10, '#3f8fb0'], [140, 14, '#f0b53c'], [40, 17, '#8f5bb0']]) brush.sprite(bearing, distance, person(coat, { hat: '#e2d2ac', pack: '#4d5a6b' }), { reach: 1, shade: 0.35 });
      for (const [bearing, distance, up, wide] of [[300, 1500, -190, 620], [20, 1700, -160, 700], [55, 1300, -200, 520], [255, 1600, -170, 640], [340, 1500, -60, 420], [100, 1900, -120, 800], [220, 2100, -110, 800]]) mist(brush, bearing, distance, up - brush.ground(...polar(bearing, distance)), wide, 58, 0.72);
      brush.scatter(80, [14, 70], (bearing, distance) => brush.sprite(bearing, distance, bush(brush.between(2, 5), brush.pick(['#5d8f4a', '#4a7f3f']), brush.pick([null, null, '#e0457c'])), { reach: 4, shade: 1.4 }), { from: 95, to: 245 });
      brush.scatter(90, [3.4, 16], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.7 ? tuft(0.35, '#86b04f') : flower(0.35, brush.pick(['#f0b53c', '#c86ad0', '#ffffff'])), { reach: 0.6 }));
      brush.sprite(18, 130, condor(3.2), { z: 34, reach: 3 });
    },
  };
};
const peakAt = (x, y, at, radius, height, shape) => {
  const wobble = (fbm(x * 0.012, y * 0.012, 4) - 0.5) * 90;
  return peak(x + wobble, y - wobble, at, radius, height + 90, shape) * (0.84 + ridged(x * 0.009, y * 0.009, 4) * 0.32) - 90;
};

const rio = () => {
  const loaf = polar(98, 2700);
  const urca = polar(105, 2300);
  return {
    sun: [38, 46],
    sky: { top: '#2472c6', middle: '#7cb8e8', low: '#dcebf2', cover: 0.4 },
    air: { haze: '#cfe2ec', view: 9500, shadow: '#456a90' },
    eyeLevel: 264.6,
    land: {
      water: 0,
      shallows: 9,
      detail: 1.011,
      height(x, y) {
        const d = Math.hypot(x, y);
        if (d < 11) return 260;
        if (y > -9 && y < 9 && x < 0 && x > -60) return 260;
        const slope = 260 - smooth(10.5, 15, d) * 14 - smooth(24, 900, d) * 236 * (1 + (noise(x * 0.006, y * 0.006) - 0.5) * 0.3);
        // The Atlantic is south, and the round bay opens to the east.
        const shore = 900 + Math.sin(x * 0.0026) * 190 + (noise(x * 0.003, 6) - 0.5) * 240;
        const bay = Math.hypot(x - 2500, (y - 900) * 0.8) - 1150 + (noise(x * 0.002, y * 0.002) - 0.5) * 500;
        let z = Math.max(slope, 10);
        const east = x < 6200 ? x - 1750 - (noise(y * 0.003, 4) - 0.5) * 500 : 0;
        if (-y > shore || bay < 0 || east > 0) z = Math.max(-22, 10 - Math.max(-y - shore, -bay, east) * 0.22);
        const cone = (at, radius, height, shape) => peak(x, y, at, radius, height, shape) * (1 + (noise(x * 0.01, y * 0.01) - 0.5) * 0.12);
        z = Math.max(z, cone(loaf, 330, 470, 0.42) - 20, cone(urca, 360, 250, 0.5) - 20, cone(polar(178, 2500), 420, 420, 0.7) - 20, cone(polar(192, 3300), 700, 640, 0.75) - 20, cone(polar(140, 1500), 300, 190, 0.8) - 20, cone(polar(60, 1900), 340, 180, 0.8) - 20);
        const inland = Math.max(smooth(6000, 7500, x), smooth(1400, 2800, y) * smooth(2800, 4200, d));
        if (inland > 0) z = Math.max(z, inland * smooth(3000, 7000, d) * (120 + ridged(x * 0.0004, y * 0.0004, 4) * 620));
        if (x < -300) z += smooth(300, 1500, -x) * (180 + ridged(x * 0.0009, y * 0.0009, 4) * 420);
        return z;
      },
      color(ink, s) {
        if (s.z > 259.5 && s.d < 62) {
          ink.set('#d3c8b8').mix('#bfb3a2', noise(s.x * 0.4, s.y * 0.4) * 0.6);
          paving(ink, s.x, s.y, 0.7, 0.14);
          return;
        }
        if (s.z < 2.6 && s.z > -1) {
          ink.set('#f3e4bd');
          return;
        }
        const city = smooth(0.24, 0.14, s.steep) * smooth(90, 34, s.z) * smooth(0.36, 0.46, noise(s.x * 0.0035, s.y * 0.0035));
        forest(ink, s, ['#4f8a45', '#285a34', '#6d9a4a'], 13);
        if (s.steep > 0.5) ink.mix('#8f857c', smooth(0.5, 0.68, s.steep + (noise(s.x * 0.05, s.z * 0.01) - 0.5) * 0.24));
        if (city > 0) {
          const tile = noise(Math.floor(s.x / 26) * 3.7, Math.floor(s.y / 26) * 5.3);
          ink.mix(tile > 0.6 ? '#f0ebe2' : tile > 0.42 ? '#d9cbb8' : tile > 0.3 ? '#c98a66' : '#7d9a62', city * 0.95);
        }
      },
    },
    water: { deep: '#1a6a94', shallow: '#53b5b8', ripple: 0.7, foam: 0.9 },
    covers: [900, 30, 10.4],
    landmarks(brush) {
      for (let i = 0; i < 420; i++) {
        const bearing = brush.between(34, 176);
        const distance = brush.between(1000, 1950);
        const [x, y] = polar(bearing, distance);
        const z = brush.landHeight(x, y);
        if (z < 4 || z > 40) continue;
        const h = brush.between(18, 62);
        const w = brush.between(13, 26);
        const color = brush.pick(['#f3efe6', '#e6dccb', '#d5dbe0', '#f0d9b8', '#cfc6ba']);
        brush.sprite(bearing, distance, (g, t) => {
          block(g, -w / 2, -h, w, h + 3, t(color, 0.95));
          block(g, w * 0.16, -h, w * 0.34, h + 3, t(color, 0.35));
          for (let v = 4; v < h - 2; v += 5) block(g, -w * 0.42, -h + v, w * 0.52, 2, t('#6d8496', 0.6));
        }, { reach: 20 });
      }
      brush.facade(270, 47, { width: 38, height: 41, z: 260, below: 1 }, (g, t) => {
        // Christ the Redeemer: 30 meters of pale soapstone on an 8 meter base.
        area(g, 'M-5.500 1L-4.200-8H4.200L5.500 1Z', t('#5d5a58', 0.6));
        block(g, -4.6, -8.6, 9.2, 0.8, t('#8a8580', 0.8));
        area(g, 'M-1.300-3H1.300V0H-1.300Z', t('#3a3634', 0.3));
        const [stone, shade, pale] = [t('#d9d6cc', 0.9), t('#a8a59c', 0.35), t('#f3f1e8', 1.1)];
        area(g, 'M-2.600-8.600Q-3.200-20-2.500-28L-1.800-32.500H1.800L2.500-28Q3.200-20 2.600-8.600Z', stone);
        area(g, 'M.6-8.600Q1.400-20 .6-32.500H1.800L2.500-28Q3.200-20 2.600-8.600Z', shade);
        area(g, 'M-1.600-32.600L-14-31.900V-30.300L-9-29.300L-6.500-24.500L-2.300-26.500Z', stone);
        area(g, 'M1.600-32.600L14-31.900V-30.300L9-29.300L6.500-24.500L2.300-26.500Z', t('#d9d6cc', 0.65));
        area(g, 'M-1.600-32.600L-14-31.900V-31.300L-1.600-31.400ZM1.600-32.600L14-31.900V-31.300L1.600-31.400Z', pale);
        for (const x of [-14.7, 14]) block(g, x, -31.8, 0.9, 1.3, pale);
        for (const [x, bend] of [[-1.9, -0.3], [-1.1, 0.2], [-0.2, -0.2], [0.8, 0.3], [1.7, 0.3]]) line(g, `M${x}-9Q${x + bend}-18 ${x * 0.7}-27`, shade, 0.16);
        line(g, 'M-6.500-25L-2.400-29M-8.600-29.200L-3-30.600M6.500-25L2.400-29M8.600-29.200L3-30.600', shade, 0.16);
        area(g, 'M-1.300-34.700Q-1.400-37.600 0-37.800Q1.400-37.600 1.300-34.700Q1-32.700 0-32.500Q-1-32.700-1.300-34.700Z', pale);
        area(g, 'M-1.450-34Q-1.700-37.900 0-38Q1.700-37.900 1.450-34L1-34.500Q1.100-36.700 0-36.900Q-1.100-36.700-1-34.500Z', stone);
        line(g, 'M-.65-35.300h.45M.2-35.300h.45M0-35.100v.8M-.3-33.700h.6', shade, 0.13);
      });
      // The cable car to the top of Sugarloaf.
      brush.add(2280, () => {
        const top = [...loaf, 442];
        const middle = [...urca, 226];
        brush.rope([middle, top], '#39424c', 1.5, 2400);
        brush.rope([[...polar(112, 2000), 20], middle], '#39424c', 1.5, 2200);
      });
      brush.sprite(101.5, 2350, (g, t) => {
        block(g, -9, -11, 18, 11, t('#f0c24a', 1));
        block(g, -7, -9, 14, 5, t('#3f6f8a', 0.6));
      }, { z: 318, reach: 12 });
      for (let bearing = -76; bearing < 250; bearing += 7) {
        const [a, b] = [polar(bearing, 9.6), polar(bearing + 7, 9.6)];
        brush.solid([a, polar(bearing, 10.1), polar(bearing + 7, 10.1), b].reverse(), 260, 260.95, '#e2d9ca', { top: '#f3ecdf', order: 9.8 });
      }
      brush.scatter(13, [6, 9], (bearing, distance) => brush.sprite(bearing, distance, person(brush.pick(['#f0d43c', '#3f9a5c', '#3f6fa8', '#d4574a', '#f3efe6', '#e06a9a']), { hat: brush.pick([null, '#f0ece2']) }), { z: 260, reach: 1, shade: 0.35 }), { from: -60, to: 200 });
      for (const [bearing, distance] of [[128, 1900], [150, 2300], [168, 2600], [84, 3300], [90, 3900]]) brush.sprite(bearing, distance, sailboat(22), { z: 0, reach: 18 });
      for (let i = 0; i < 6; i++) brush.sprite(66 + i * 12, 60, condor(2), { z: 268 + (i % 3) * 5, reach: 2 });
      for (const [bearing, distance] of [[318, 30], [334, 34], [350, 30], [222, 32], [210, 30]]) brush.sprite(bearing, distance, broadleaf(14, '#3f7f3c'), { z: 246, reach: 9 });
      mist(brush, 60, 3800, 200, 1600, 60, 0.45);
    },
  };
};

const amazon = () => ({
  sun: [78, 34],
  sky: { top: '#4a86c4', middle: '#a3c8de', low: '#f0ead2', cover: 0.56, cloudShade: '#9babb4' },
  air: { haze: '#dfe6d2', view: 1500, warmth: '#fff0cc', shadow: '#3a5f58' },
  eye: 2.6,
  land: {
    water: -1.1,
    shallows: 1.6,
    height(x, y) {
      const bend = Math.sin(x * 0.004) * 60;
      const near = 7 + (noise(x * 0.07, 3) - 0.5) * 7;
      const far = 330 + bend + (noise(x * 0.02, 9) - 0.5) * 40;
      const inRiver = y > near && y < far;
      return inRiver ? -1 - Math.min(y - near, far - y) * 0.16 : (noise(x * 0.25, y * 0.25) - 0.5) * 0.3 + smooth(0, 60, y < near ? -y : 0) * 2;
    },
    color(ink, s) {
      soil(ink, s, ['#7d6242', '#5d7a3c', '#9a7f55'], 0.2);
      ink.mix('#3f7a38', smooth(3, 14, Math.abs(s.y) > 40 ? 20 : -s.y) * smooth(0.3, 0.55, noise(s.x * 0.4, s.y * 0.4)));
    },
  },
  water: { deep: '#6d5a3c', shallow: '#94794f', ripple: 0.4, foam: 0, clear: 0.9 },
  covers: [300],
  landmarks(brush) {
    // The far bank is one green wall of forest.
    for (let i = 0; i < 170; i++) {
      const bearing = -84 + i;
      brush.sprite(bearing, Math.min(1350, 346 / Math.cos(bearing / DEGREES)), bush(brush.between(16, 26), brush.pick(['#2f6b36', '#3f7f3c', '#4d8a3f'])), { z: -1, reach: 20 });
    }
    for (let i = 0; i < 230; i++) {
      const bearing = brush.between(-82, 82);
      const distance = Math.min(1400, brush.between(350, 390) / Math.cos(bearing / DEGREES));
      const kind = brush.random();
      brush.sprite(bearing, distance, kind < 0.16 ? palm(brush.between(20, 30), '#4a8a40', 0.05) : kind < 0.4 ? kapok(brush.between(34, 48), '#3a7a3a') : broadleaf(brush.between(20, 34), brush.pick(['#2f6b36', '#3f7f3c', '#5a9445', '#285a30'])), { z: 0, reach: 28 });
    }
    brush.scatter(60, [16, 42], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.4 ? kapok(brush.between(22, 32), brush.pick(['#2f6b33', '#3f7f3c'])) : brush.random() < 0.5 ? palm(brush.between(10, 16), '#3f8a3f') : broadleaf(brush.between(12, 18), '#357038'), { reach: 16, shade: 3 }), { from: 112, to: 248 });
    // Giant water lilies, strong enough to hold a small child.
    for (const [bearing, distance, w] of [[330, 14, 1.3], [337, 17, 1.4], [343, 13.5, 1.2], [326, 19, 1.3], [348, 19, 1.4], [334, 22, 1.3], [355, 16, 1.1]]) brush.sprite(bearing, distance, (g, t) => {
      oval(g, 0, 0, w, w * 0.15, t('#8a5a45', 0.7));
      oval(g, 0, -0.07, w, w * 0.15, t('#7fae4c', 0.95));
      oval(g, 0, -0.05, w * 0.88, w * 0.115, t('#5d9440', 0.9));
      for (let i = 0; i < 9; i++) line(g, `M0-.05l${Math.cos(i * 0.7) * w * 0.84} ${Math.sin(i * 0.7) * w * 0.11}`, t('#9cc465', 1), 0.018);
      if (w > 1.25) for (let i = 0; i < 7; i++) area(g, `M${w * 1.15}-.02Q${w * 1.15 + (i - 3) * 0.09}-.2 ${w * 1.15 + (i - 3) * 0.1}-.36Q${w * 1.15 + (i - 3) * 0.03}-.24 ${w * 1.15}-.02Z`, t(i % 2 ? '#ffffff' : '#f6c4d6', 1));
    }, { z: -1.1, reach: 3 });
    for (const [bearing, distance, flip] of [[14, 38, false], [19, 43, false], [8, 48, true]]) brush.sprite(bearing, distance, (g, t) => {
      // Pink river dolphins.
      area(g, 'M-1.300 .1Q-1-.62 0-.7Q.7-.7 1-.3L1.700-.22L1.700-.1L.94-.04Q.4 .1 .2 .1Z', t('#e8a0a4', 0.9));
      area(g, 'M-.5-.62Q-.2-.9.1-.7L0-.6Z', t('#d98a92', 0.7));
      line(g, 'M1-.18L1.680-.16', t('#a8606a', 0.5), 0.03);
      oval(g, 0.84, -0.36, 0.04, 0.04, t('#2a2024', 0.2));
      for (const x of [-1.4, 0.4]) line(g, `M${x - 0.5} .1Q${x}-.02 ${x + 0.6} .1`, t('#ffffff', 1), 0.05);
    }, { z: -1.1, reach: 3, flip });
    brush.sprite(44, 26, canoe(6, ['#d4574a', '#e8b23f'], '#e2c98c'), { z: -1.1, reach: 4, mirror: 0.35 });
    // Houses on stilts stay dry when the river rises by ten meters.
    for (const [bearing, distance, color] of [[61, 46, '#7fb0b8'], [67.5, 55, '#e2b04f'], [72.5, 66, '#d98a6a']]) brush.sprite(bearing, distance, (g, t) => {
      for (const x of [-3.4, -1.2, 1.2, 3.4]) block(g, x - 0.1, -3, 0.2, 3.6, t('#5d4630', 0.5));
      block(g, -4.4, -3.2, 8.8, 0.3, t('#8a6a45', 0.8));
      block(g, -3.6, -6, 6.4, 2.8, t(color, 0.9));
      block(g, -2.6, -5.5, 1.1, 2.3, t('#4a3626', 0.3));
      block(g, 0.4, -5.2, 1.2, 1, t('#4a3626', 0.3));
      area(g, 'M-4.900-5.800L-.4-8.800L4.600-5.800Z', t('#b0925c', 0.85));
      for (let i = 0; i < 12; i++) line(g, `M${-0.4 + (i - 6) * 0.2}-8.600L${(i - 5.6) * 0.8}-5.800`, t('#8a6f42', 0.6), 0.05);
      line(g, 'M3.600-3L5.200 .3M4.200-3L5.800 .3M3.900-2.200h.7M4.400-1.200h.7', t('#8a6a45', 0.7), 0.1);
    }, { z: -1, reach: 7, mirror: 0.25 });
    const macaw = (color, wing) => (g, t) => {
      area(g, 'M0-1.050Q-.26-1-.24-.62Q-.2-.3 0-.1L.02.6L.12-.1Q.26-.5.2-.8Q.16-1.040 0-1.050Z', t(color, 1));
      area(g, 'M-.2-.7Q-.24-.3-.04-.02L.04-.3Q0-.6-.2-.7Z', t(wing, 1));
      oval(g, 0.09, -0.86, 0.09, 0.1, t('#f6efe2', 1));
      oval(g, 0.1, -0.88, 0.025, 0.025, t('#1c1614', 0.2));
      area(g, 'M.16-.94Q.36-.9.27-.7Q.2-.76.15-.8Z', t('#2a2624', 0.4));
    };
    brush.sprite(296, 7, (g, t, random) => {
      line(g, 'M-2.600.1Q0-.2 2.600-.5', t('#6d5a42', 0.6), 0.16);
      for (const [x, y] of [[-1.9, -0.1], [2.1, -0.6], [1.5, -0.2], [-2.4, 0.3]]) leaves(g, t, random, x, y, 0.5, 0.28, '#4d9a45', { count: 18, dab: 0.4 });
      g.translate(-0.7, -0.1);
      macaw('#d8322a', '#2f7fd0')(g, t);
      g.translate(0.8, -0.1);
      macaw('#2f7fd0', '#f0b53c')(g, t);
    }, { z: 3, reach: 3 });
    brush.scatter(120, [3.6, 14], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.7 ? fern(brush.between(0.6, 1.5), brush.pick(['#3c8a3f', '#57a04a', '#2f7336'])) : bush(brush.between(0.8, 1.8), '#3f7f3c', brush.pick([null, '#e8452f', '#c86ad0'])), { reach: 1.8, shade: 0.4 }), { from: 96, to: 264 });
    brush.sprite(152, 6, (g, t) => {
      // A capybara, the largest rodent of all.
      for (const x of [-0.34, 0.24]) block(g, x, -0.2, 0.11, 0.2, t('#6d4a30', 0.4));
      area(g, 'M-.56-.3Q-.58-.68-.2-.72L.24-.7Q.34-.9.52-.88L.8-.74Q.86-.56.76-.5L.5-.46Q.44-.18.2-.16L-.4-.16Q-.54-.18-.56-.3Z', t('#a06f45', 0.85));
      oval(g, 0.42, -0.86, 0.06, 0.05, t('#7d5232', 0.6));
      oval(g, 0.58, -0.76, 0.024, 0.024, t('#1c1510', 0.2));
      line(g, 'M.8-.68v.1', t('#4a3222', 0.4), 0.04);
    }, { reach: 1, shade: 0.55 });
    for (let i = 0; i < 6; i++) brush.sprite(24 + i * 5, 150, bird(1.6, i % 2 ? '#d8322a' : '#2f5f9a'), { z: 32 + (i % 3) * 5 });
  },
});

const uyuni = () => ({
  sun: [286, 20],
  sky: { top: '#2468bd', middle: '#8dbde8', low: '#f7dcc4', glow: '#ffdca0', cover: 0.62, cloud: '#fffaf4', cloudShade: '#b3a6c0' },
  air: { haze: '#f0ddd2', view: 16_000, warmth: '#fff0dc', shadow: '#7a86b0' },
  land: {
    water: 0,
    shallows: 0.6,
    height(x, y) {
      const d = Math.hypot(x, y);
      // Dry salt under your feet and to the north. A film of water mirrors the sky everywhere else.
      const dry = smooth(0.42, 0.62, fbm(x * 0.012 + 4, y * 0.012, 3) + smooth(10, 80, y) * 0.3 - smooth(5, 50, -y) * 0.3) + smooth(6, 3.6, d);
      const isle = peak(x, y, polar(208, 420), 95, 25, 0.75);
      return -0.12 + clamp(dry) * 0.14 + isle * (0.8 + noise(x * 0.07, y * 0.07) * 0.5) + peak(x, y, polar(4, 14_000), 6200, 1900, 1.5) * (0.85 + ridged(x * 0.0006, y * 0.0006, 4) * 0.35) + range(x, y, { near: 15_000, full: 26_000, height: 1100, size: 7000, sharp: 1.2 });
    },
    color(ink, s) {
      if (s.z > 0.6 && s.d < 700) {
        soil(ink, s, ['#a3805c', '#8a6a4c', '#c2a27c'], 0.1);
        return;
      }
      if (s.z > 5) {
        ink.set('#a8736a').mix('#8a5f6d', noise(s.x * 0.001, s.y * 0.001)).mix('#cf9f6c', smooth(0.55, 0.8, noise(s.x * 0.0008, s.z * 0.003)));
        snow(ink, s, 1450, 1750);
        return;
      }
      ink.set('#f3f3f5').mix('#dfe3ec', noise(s.x * 0.4, s.y * 0.4) * 0.5);
      // Drying salt cracks into six-sided plates.
      const size = 1.5;
      let [near, next] = [9, 9];
      for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) {
        const [cx, cy] = [Math.floor(s.x / size) + i, Math.floor(s.y / size) + j];
        const away = Math.hypot(cx + 0.5 + (noise(cx * 3.1, cy * 7.7) - 0.5) * 0.7 - s.x / size, cy + 0.5 + (cx % 2) * 0.4 + (noise(cx * 9.3, cy * 2.9) - 0.5) * 0.5 - s.y / size);
        if (away < near) [near, next] = [away, near];
        else if (away < next) next = away;
      }
      const seam = smooth(0.13, 0.02, next - near) * smooth(70, 15, s.d);
      ink.mix('#ffffff', seam * 0.8).light(1 - seam * 0.02 - smooth(0.3, 0.1, next - near) * 0.09 * smooth(70, 15, s.d));
    },
  },
  water: { deep: '#cfd9ea', shallow: '#e6eaf2', ripple: 0.06, foam: 0, still: 0.85 },
  landmarks(brush) {
    const cactus = (h) => (g, t) => {
      const trunk = (x, y, tall, w) => {
        turned(g, t, x, y, [[w, 0], [w, tall * 0.94], [w * 0.5, tall]], '#5f8a4a', { shady: 0.3 });
        for (const u of [-0.5, 0, 0.5]) line(g, `M${x + u * w} ${y}V${y - tall * 0.95}`, t('#c9c98a', 0.9, 0.6), h * 0.006);
      };
      for (const [x, y, tall] of [[-0.2, 0.34, 0.34], [0.2, 0.42, 0.36]]) {
        line(g, `M0 ${-h * y}L${h * x} ${-h * (y + 0.04)}`, t('#5f8a4a', 0.5), h * 0.075);
        trunk(h * x, -h * y, h * tall, h * 0.042);
      }
      trunk(0, 0, h, h * 0.055);
    };
    brush.scatter(70, [350, 480], (bearing, distance) => brush.sprite(bearing, distance, cactus(brush.between(6, 11)), { reach: 4 }), { from: 198, to: 218, where: (x, y) => brush.landHeight(x, y) > 1 });
    for (const [bearing, distance, h] of [[148, 11, 1.25], [152, 13, 1.3], [156, 11.5, 1.2], [160, 15, 1.3], [164, 12.5, 1.25], [143, 15, 1.3], [170, 16, 1.2]]) brush.sprite(bearing, distance, flamingo(h), { z: 0, reach: 1, mirror: 0.6, flip: distance > 12.6 });
    brush.scatter(40, [90, 220], (bearing, distance) => brush.sprite(bearing, distance, flamingo(1.3), { z: 0, reach: 1, mirror: 0.6, flip: brush.random() < 0.5 }), { from: 120, to: 186 });
    brush.sprite(248, 17, (g, t) => {
      // A travelers' car, with bags on its roof.
      area(g, 'M-2.200-.5L-2.200-1.150L-1.500-1.250L-1.100-1.850H1.500L1.900-1.200L2.250-1.100V-.5Z', t('#c8452f', 0.85));
      area(g, 'M-1.320-1.260L-1-1.720H-.2V-1.260ZM-.1-1.720H.7V-1.260H-.1ZM.8-1.720H1.420L1.660-1.260H.8Z', t('#8fb4c8', 0.9));
      block(g, -1, -2.25, 2.3, 0.36, t('#e2a43f', 0.9));
      block(g, -0.2, -2.45, 0.8, 0.22, t('#3f8fb0', 0.9));
      for (const x of [-1.35, 1.35]) {
        oval(g, x, -0.42, 0.42, 0.42, t('#26272b', 0.4));
        oval(g, x, -0.42, 0.19, 0.19, t('#c9ccd0', 1));
      }
    }, { z: 0, reach: 3, mirror: 0.6 });
    for (const [bearing, coat, distance] of [[262, '#f0b53c', 14], [267, '#3f8fd0', 14.5], [271, '#8f5bb0', 14]]) brush.sprite(bearing, distance, person(coat, { hat: '#d4574a' }), { z: 0, reach: 1, mirror: 0.6 });
    // Small cones of salt, raked up to dry.
    for (let i = 0; i < 24; i++) brush.sprite(34 + (i % 8) * 6.4, 24 + Math.floor(i / 8) * 11, (g, t) => {
      area(g, 'M-1.300 0L0-1.500L1.300 0Z', t('#ffffff', 1));
      area(g, 'M.1 0L0-1.500L1.300 0Z', t('#c3cde0', 0.6));
    }, { z: 0.02, reach: 1.6, shade: 1.2 });
    brush.sprite(330, 22, (g, t) => {
      block(g, -3.4, -2.3, 6.8, 2.3, t('#eceef2', 0.8));
      for (let v = 0; v < 6; v++) for (let u = 0; u < 9; u++) line(g, `M${-3.4 + u * 0.8 + (v % 2) * 0.4} ${-v * 0.39}v-.39M-3.400 ${-v * 0.39}h6.800`, t('#b9c3d6', 0.8), 0.03);
      area(g, 'M-3.900-2.250L0-3.900L3.900-2.250Z', t('#c2a262', 0.85));
      block(g, -0.5, -1.8, 1, 1.8, t('#7a4f3a', 0.7));
    }, { reach: 4, shade: 3 });
    brush.sprite(338.5, 24, (g, t) => {
      for (const [i, color] of ['#d8322a', '#f2c63c', '#3f9a5c', '#3f7fd0', '#f7f7f2', '#e8762c'].entries()) {
        line(g, `M${-1.5 + i * 0.6} 0V-3.400`, t('#8a8f98', 0.8), 0.05);
        area(g, `M${-1.5 + i * 0.6}-3.400q.3-.14.6 0v.44q-.3-.14-.6 0Z`, t(color, 1));
      }
    }, { reach: 3 });
  },
});

const torresDelPaine = () => {
  const towers = [[polar(334, 4900), 560, 2250, 0.62], [polar(341, 5100), 540, 2480, 0.6], [polar(347.5, 5000), 560, 2180, 0.62], [polar(316, 5000), 1300, 1850, 0.8], [polar(302, 5200), 1100, 1700, 0.7], [polar(2, 6200), 2200, 1300, 1]];
  return {
    sun: [42, 32],
    sky: { top: '#2b6fbe', middle: '#8dbbe2', low: '#e6ebee', cover: 0.5, cloudShade: '#9dabc0' },
    air: { haze: '#cddcea', view: 15_000, shadow: '#556a98' },
    eye: 2.4,
    land: {
      water: -5,
      shallows: 5,
      detail: 1.01,
      height(x, y) {
        const d = Math.hypot(x, y);
        const shore = 48 + (noise(x * 0.02, 5) - 0.5) * 34;
        let z = (fbm(x * 0.02, y * 0.02, 3) - 0.5) * 5 * smooth(6, 50, d) - smooth(20, shore + 12, y) * 7;
        if (y > shore) z = Math.min(z, -5 - (y - shore) * 0.12);
        // Both sides fade out towards the east and the west, so that they meet without a cut.
        if (y > 600) z = Math.max(z, -12 + smooth(600, 1500, y) * (smooth(1100, 1800, y + Math.abs(x) * 0.3 + (noise(x * 0.003, y * 0.003) - 0.5) * 500) * (40 + fbm(x * 0.002, y * 0.002, 4) * 120) + smooth(2200, 4600, d) * (260 + ridged(x * 0.0007, y * 0.0007, 5) * 520)));
        if (y < 0) z += smooth(60, 700, -y) * (24 + fbm(x * 0.004, y * 0.004, 3) * 60) + range(x, y, { near: 1500, full: 5200, height: 820, size: 2300 }) * smooth(0, 1300, -y);
        for (const [[px, py], radius, height, shape] of towers) {
          const away = Math.hypot(x - px, y - py) / radius;
          if (away < 1) z = Math.max(z, height * (1 - away) ** shape * (0.9 + ridged(x * 0.0032, y * 0.0032, 4) * 0.24));
        }
        return z;
      },
      color(ink, s) {
        if (s.d < 700) {
          grass(ink, s, ['#a3a154', '#8a8f48', '#c9bd72']);
          ink.mix('#7d8c4a', smooth(0.5, 0.7, noise(s.x * 0.08, s.y * 0.08)) * 0.5).mix('#a8a096', smooth(-3.4, -5, s.z));
          return;
        }
        if (s.z < 330) {
          ink.set('#7d8a55').mix('#5d7048', noise(s.x * 0.004, s.y * 0.004)).mix('#a39a6c', smooth(180, 330, s.z));
          return;
        }
        ink.set('#a39a98').mix('#7d767c', smooth(0.4, 0.7, noise(s.x * 0.014 + s.y * 0.01, s.z * 0.0016))).light(0.88 + noise(s.x * 0.03, s.z * 0.01) * 0.24);
        ink.mix('#dcb39a', 0.25).mix('#3f3c48', smooth(1450, 1650, s.z + noise(s.x * 0.004, s.y * 0.004) * 260) * smooth(0.3, 0.2, Math.abs(turnTo(311, s.bearing)) / 40) * 0.8);
        snow(ink, s, 520, 900);
      },
    },
    water: { deep: '#2a7f9a', shallow: '#66b8bc', ripple: 0.9, foam: 0.4 },
    landmarks(brush) {
      const guanaco = (h) => (g, t) => {
        g.scale(h, h);
        for (const x of [-0.22, 0.14, -0.16, 0.2]) area(g, `M${x - 0.032}-.36h.064L${x + 0.02} 0h-.04Z`, t('#e6cfaa', 0.5));
        area(g, 'M-.32-.42Q-.34-.62-.14-.62L.14-.62Q.18-.82.2-1L.24-1.060L.27-1L.31-1.050L.32-.98L.43-.93Q.43-.87.34-.88Q.31-.6.27-.42Q.1-.28-.24-.31Q-.32-.34-.32-.42Z', t('#c98a52', 0.85));
        area(g, 'M-.24-.33Q.1-.3.24-.42L.2-.34Q0-.24-.24-.33Z', t('#f6eedd', 1));
        area(g, 'M.26-1L.43-.93Q.43-.87.34-.88Z', t('#7d6a5c', 0.6));
      };
      for (const [bearing, distance, flip] of [[26, 17, false], [32, 20, true], [20, 23, false], [46, 26, true], [54, 24, false], [292, 22, true], [40, 34, false]]) brush.sprite(bearing, distance, guanaco(1.7), { reach: 2, shade: 0.7, flip });
      // Southern beeches, bent by wind that almost always blows from the west.
      const windTree = (h) => (g, t, random) => {
        line(g, `M0 0Q${h * 0.02} ${-h * 0.4} ${h * 0.34} ${-h * 0.62}M${h * 0.08} ${-h * 0.36}Q${h * 0.2} ${-h * 0.5} ${h * 0.6} ${-h * 0.5}`, t('#8a7f74', 0.6), h * 0.05);
        for (const [x, y, w] of [[0.36, 0.7, 0.34], [0.66, 0.6, 0.3], [0.16, 0.6, 0.2]]) leaves(g, t, random, h * x, -h * y, h * w, h * 0.1, '#7a8f3f', { count: 40, dab: 0.4 });
      };
      for (const [bearing, distance, h] of [[66, 15, 4.6], [80, 22, 5.4], [100, 19, 5], [268, 17, 5], [254, 24, 5.6], [122, 24, 5.4]]) brush.sprite(bearing, distance, windTree(h), { reach: 6, shade: h * 0.3, flip: bearing > 180 });
      brush.scatter(140, [80, 420], (bearing, distance) => brush.sprite(bearing, distance, windTree(brush.between(5, 8)), { reach: 7, flip: bearing > 180 }), { from: 100, to: 260 });
      brush.scatter(110, [4, 34], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.5 ? tuft(brush.between(0.4, 0.8), '#c9bd72') : bush(brush.between(0.7, 1.6), '#7d8c4a', brush.pick(['#e8452f', '#e8452f', null])), { reach: 1.3, shade: 0.4 }));
      for (const [bearing, coat] of [[318, '#d4574a'], [323, '#3f8fb0']]) brush.sprite(bearing, 12, person(coat, { hat: '#4a5f7a', pack: '#f0b53c' }), { reach: 1, shade: 0.35 });
      brush.sprite(8, 70, condor(3.2), { z: 34, reach: 3 });
      brush.sprite(352, 120, condor(3.2), { z: 40, reach: 3 });
      // Smooth, lens-shaped clouds that the wind makes above the peaks.
      for (const [bearing, up, wide] of [[330, 2900, 900], [338, 3150, 700], [12, 2700, 1000]]) mist(brush, bearing, 6400, up, wide, 90, 0.9);
      for (const [bearing, distance, h] of [[348, 260, 7], [336, 420, 10], [356, 330, 6]]) brush.sprite(bearing, distance, (g, t) => {
        area(g, `M${-h * 1.2} 0L${-h * 0.8} ${-h * 0.7}L${-h * 0.1} ${-h}L${h * 0.5} ${-h * 0.5}L${h * 1.2} 0Z`, t('#cfe8f4', 1));
        area(g, `M0 0L${-h * 0.1} ${-h}L${h * 0.5} ${-h * 0.5}L${h * 1.2} 0Z`, t('#7fb8dc', 0.8));
      }, { z: -5, reach: 14, mirror: 0.4 });
    },
  };
};

export const AMERICAS = {
  'grand-canyon': grandCanyon,
  'statue-of-liberty': statueOfLiberty,
  'chichen-itza': chichenItza,
  'moraine-lake': moraineLake,
  'arenal-volcano': arenal,
  'machu-picchu': machuPicchu,
  'rio-de-janeiro': rio,
  'amazon-river': amazon,
  'salar-de-uyuni': uyuni,
  'torres-del-paine': torresDelPaine,
};
