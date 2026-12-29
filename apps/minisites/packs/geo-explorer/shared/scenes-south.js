/** Oceania and Antarctica. */
import { forest, grass, peak, snow, soil } from './ground.js';
import { fbm, mixColor, noise, polar, ridged, ringNoise, smooth, turnTo } from './paint-kit.js';
import { mist } from './scenes-africa.js';
import {
  acacia, area, bird, block, broadleaf, fern, ferry, fish, flower, kangaroo, leaves, line, manta, oval, palm, penguin,
  person, rock, sailboat, seal, tuft, turned, turtle,
} from './props.js';

const DEGREES = 180 / Math.PI;

const gumTree = (h) => (g, t, random) => {
  area(g, `M${-h * 0.035} 0Q${-h * 0.01} ${-h * 0.3} ${-h * 0.06} ${-h * 0.6}h${h * 0.045}Q${h * 0.03} ${-h * 0.3} ${h * 0.04} 0Z`, t('#e6dccb', 0.9));
  line(g, `M0 ${-h * 0.34}Q${h * 0.1} ${-h * 0.5} ${h * 0.2} ${-h * 0.66}M${-h * 0.02} ${-h * 0.45}L${-h * 0.2} ${-h * 0.66}`, t('#d8cbb6', 0.8), h * 0.026);
  for (const [x, y, w] of [[-0.24, 0.7, 0.2], [0.24, 0.72, 0.2], [0, 0.84, 0.24], [-0.06, 0.64, 0.16]]) leaves(g, t, random, h * x, -h * y, h * w, h * w * 0.62, '#6f8f5d', { count: 40, dab: 0.26 });
};

const sydney = () => ({
  sun: [36, 44],
  sky: { top: '#1f6cc4', middle: '#74b2e8', low: '#dcebf4', cover: 0.26 },
  air: { haze: '#d3e4ef', view: 6500, shadow: '#53719c' },
  eye: 3.4,
  land: {
    water: -2.2,
    shallows: 3,
    height(x, y) {
      const d = Math.hypot(x, y);
      // You stand on a grassy point. The bay wraps round it from the west to the northeast.
      const bearing = (Math.atan2(x, y) * DEGREES + 360) % 360;
      const wet = smooth(208, 222, bearing + 360 * (bearing < 100 ? 1 : 0)) * smooth(444, 424, bearing + 360 * (bearing < 100 ? 1 : 0));
      const shore = 20 + (ringNoise(bearing, 0.05, 4) - 0.5) * 7;
      let z = (noise(x * 0.12, y * 0.12) - 0.5) * 0.4 - wet * smooth(shore - 7, shore + 4, d) * 7 + (1 - wet) * smooth(20, 300, d) * 9;
      const far = d + (ringNoise(bearing, 0.07, 11) - 0.5) * 500;
      if (wet > 0) z = Math.max(z, -8 + smooth(1500, 1750, far) * (22 + fbm(x * 0.003, y * 0.003, 3) * 34) * wet);
      if (bearing > 205 && bearing < 268) z = Math.max(z, -8 + smooth(430, 480, d) * 16);
      return z;
    },
    color(ink, s) {
      if (s.d > 900) {
        forest(ink, s, ['#6d8f62', '#48704f', '#a39c86'], 18);
        ink.mix('#d3c2ae', smooth(0.5, 0.62, noise(s.x * 0.014, s.y * 0.014)) * 0.8);
        return;
      }
      grass(ink, s, ['#79a850', '#5d8f42', '#9cbb62']);
      ink.mix('#c9a982', smooth(-0.3, -1.4, s.z));
      if (Math.abs(s.d - 9.500) < 1.1) ink.set('#cfc4b2').light(0.95 + noise(s.x * 2, s.y * 2) * 0.1);
    },
  },
  water: { deep: '#1d5f8a', shallow: '#4d9aa8', ripple: 1, foam: 0.4 },
  landmarks(brush) {
    // The city's towers, southwest of the Opera House.
    for (let i = 0; i < 80; i++) {
      const bearing = brush.between(222, 268);
      const middle = 1 - Math.abs(bearing - 244) / 26;
      const h = 45 + middle * brush.between(30, 175);
      const w = brush.between(18, 38);
      const color = brush.pick(['#8fb0c6', '#b3c6d2', '#c9c0b2', '#7f95aa', '#d8d5ce', '#a8b0b8']);
      brush.sprite(bearing, brush.between(820, 1100), (g, t) => {
        block(g, -w / 2, -h, w, h + 6, t(color, 0.95));
        block(g, w * 0.16, -h, w * 0.34, h + 6, t(color, 0.35));
        for (let v = 6; v < h; v += 6) block(g, -w * 0.44, -h + v, w * 0.88, 2.2, t('#4d6f8c', 0.6, 0.5));
      }, { z: 6, reach: 30 });
    }
    brush.sprite(250, 830, (g, t) => {
      // Sydney Tower, with its golden turret.
      turned(g, t, 0, 0, [[4, 0], [3, 240]], '#d8d2c4');
      turned(g, t, 0, -236, [[4, 0], [15, 8], [16, 20], [12, 32], [4, 40], [1, 72]], '#d9a93f');
    }, { z: 6, reach: 30 });
    // The steel arch of the Harbour Bridge.
    brush.sprite(322, 1000, (g, t) => {
      const [steel, light] = [t('#5f6b76', 0.6), t('#8793a0', 1)];
      const top = (x) => 134 - (x / 252) ** 2 * 77;
      const low = (x) => 116 - (x / 252) ** 2 * 108;
      block(g, -430, -56, 860, 5, steel);
      for (let i = -14; i < 14; i++) {
        const [a, b] = [i * 18, (i + 1) * 18];
        line(g, `M${a} ${-top(a)}L${b} ${-top(b)}M${a} ${-low(a)}L${b} ${-low(b)}`, steel, 4.4);
        line(g, `M${a} ${-top(a)}L${b} ${-low(b)}M${a} ${-low(a)}V${-top(a)}`, light, 1.8);
        line(g, `M${a} ${-low(a)}V-56`, light, 1.5);
      }
      for (const x of [-270, 270]) for (const u of [-13, 13]) {
        area(g, `M${x + u - 11} 8L${x + u - 9}-89H${x + u + 9}L${x + u + 11} 8Z`, t('#d8c9ae', 0.9));
        block(g, x + u + 2, -89, 7, 95, t('#d8c9ae', 0.4));
      }
      for (let x = -420; x < -290; x += 42) block(g, x, -54, 8, 58, t('#d8c9ae', 0.7));
      for (let x = 300; x < 430; x += 42) block(g, x, -54, 8, 58, t('#d8c9ae', 0.7));
      for (const x of [-8, 8]) {
        line(g, `M${x}-134v-18`, light, 1.2);
        area(g, `M${x}-152h12v7h-12Z`, t(x < 0 ? '#2f4f9a' : '#c8322a', 1));
      }
    }, { z: -2.2, reach: 440 });
    brush.facade(292, 285, { width: 200, height: 76, z: -2.2, below: 1 }, (g, t) => {
      block(g, -96, -8, 192, 9, t('#c9ad92', 0.7));
      block(g, -88, -15, 176, 8, t('#d8bda2', 0.9));
      for (let i = 0; i < 34; i++) block(g, -86 + i * 5.1, -13.5, 3.4, 4, t('#7d6a5c', 0.4));
      const shell = (x, w, h, side = 1) => {
        const curve = `M${x} -15Q${x + side * w * 0.04} ${-15 - h * 0.74} ${x + side * w * 0.72} ${-15 - h}Q${x + side * w * 0.98} ${-15 - h * 0.5} ${x + side * w} -15Z`;
        area(g, curve, t('#fbfaf5', side > 0 ? 1.1 : 0.9));
        area(g, `M${x + side * w * 0.46} -15Q${x + side * w * 0.6} ${-15 - h * 0.5} ${x + side * w * 0.72} ${-15 - h}Q${x + side * w * 0.98} ${-15 - h * 0.5} ${x + side * w} -15Z`, t('#c9d3dc', 0.55));
        area(g, `M${x + side * w * 0.72} -15Q${x + side * w * 0.76} ${-15 - h * 0.42} ${x + side * w * 0.75} ${-15 - h * 0.78}Q${x + side * w * 0.92} ${-15 - h * 0.4} ${x + side * w * 0.95} -15Z`, t('#6d5a4c', 0.45));
        for (let i = 1; i < 5; i++) line(g, `M${x + side * w * (0.04 + i * 0.09)} -15.500Q${x + side * w * (0.12 + i * 0.09)} ${-15 - h * (0.6 - i * 0.03)} ${x + side * w * 0.7} ${-15 - h * 0.98}`, t('#d8dde0', 0.8, 0.7), 0.4);
      };
      // The smaller hall behind, then the great one, then the restaurant.
      shell(-50, 42, 38);
      shell(-20, 40, 32);
      shell(8, 34, 24);
      shell(-62, 34, 26, -1);
      shell(-84, 40, 44);
      shell(-46, 50, 52);
      shell(-2, 50, 38);
      shell(42, 36, 24);
      shell(70, 17, 13);
      shell(94, 13, 10, -1);
    });
    for (const [bearing, distance, w, trim, flip] of [[306, 190, 34, '#2f6b4a', false], [345, 420, 36, '#2f6b4a', true], [12, 700, 40, '#1f4f8a', false]]) brush.sprite(bearing, distance, ferry(w, '#f0dfa8', trim), { z: -2.2, reach: 40, flip });
    for (const [bearing, distance, sail] of [[336, 260, '#ffffff'], [352, 330, '#f0c24a'], [24, 300, '#ffffff'], [40, 480, '#e8663c'], [302, 420, '#ffffff'], [58, 380, '#ffffff']]) brush.sprite(bearing, distance, sailboat(14, sail), { z: -2.2, reach: 10, mirror: 0.35 });
    for (const [bearing, distance, h] of [[86, 18, 14], [104, 26, 17], [128, 22, 15], [150, 30, 18], [172, 24, 15], [192, 34, 18], [210, 28, 15], [80, 25, 13]]) brush.sprite(bearing, distance, gumTree(h), { reach: 9, shade: 3 });
    brush.scatter(50, [44, 180], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.25 ? palm(brush.between(10, 15)) : broadleaf(brush.between(11, 17), brush.pick(['#4d8a45', '#3f7a40'])), { reach: 9, shade: 3 }), { from: 84, to: 206 });
    brush.sprite(274, 10, (g, t) => {
      block(g, -0.9, -0.48, 1.8, 0.09, t('#8a6a45', 0.9));
      block(g, -0.9, -0.95, 1.8, 0.1, t('#8a6a45', 0.7));
      for (const x of [-0.75, 0.7]) block(g, x, -0.95, 0.07, 0.95, t('#3a3f46', 0.5));
    }, { reach: 1.2, shade: 0.7 });
    for (const [bearing, coat, distance] of [[328, '#d4574a', 10.5], [333, '#f0b53c', 10.8], [262, '#3f8fb0', 11.500], [116, '#8f5bb0', 14]]) brush.sprite(bearing, distance, person(coat, { hat: brush.pick([null, '#f0ece2']) }), { reach: 1, shade: 0.35 });
    const cockatoo = (g, t) => {
      area(g, 'M-.14 0Q-.24-.34-.02-.44Q.0-.54.08-.54Q.18-.52.16-.42Q.2-.16.04 0L-.08.14Z', t('#fdfcf7', 1));
      area(g, 'M.02-.52Q-.08-.72-.16-.72Q-.02-.66.02-.62Q.02-.76-.04-.82Q.1-.7.12-.54Z', t('#f7d83c', 1.1));
      area(g, 'M.16-.48L.24-.42L.16-.39Z', t('#3a3a40', 0.5));
      oval(g, 0.1, -0.46, 0.018, 0.018, t('#1c1c20', 0.2));
    };
    for (const [bearing, distance] of [[238, 7], [244, 7.6], [251, 6.8]]) brush.sprite(bearing, distance, cockatoo, { reach: 0.6, shade: 0.15 });
    brush.scatter(60, [4, 9], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.6 ? tuft(0.3, '#79a850') : flower(0.3, brush.pick(['#ffffff', '#f6d455'])), { reach: 0.5 }));
    for (let i = 0; i < 7; i++) brush.sprite(296 + i * 9, 70, bird(1.3, '#f3f6f8'), { z: 13 + (i % 3) * 5 });
  },
});

const uluru = () => {
  const rockAt = polar(92, 1750);
  const domes = [[262, 7200, 900, 470], [268, 7600, 1000, 545], [274, 7300, 850, 440], [256, 7800, 800, 380], [279, 7700, 780, 360]].map(([bearing, distance, wide, tall]) => [polar(bearing, distance), wide, tall]);
  return {
    sun: [283, 13],
    sky: { top: '#2a5cac', middle: '#8aa8d8', low: '#ffd0a0', glow: '#ffc27a', cover: 0.2, cloud: '#ffe6cc', cloudShade: '#b0869c' },
    air: { haze: '#f2c29c', view: 15_000, warmth: '#ffce94', shadow: '#5a4478', ambient: 0.52 },
    land: {
      detail: 1.0095,
      height(x, y) {
        let z = (fbm(x * 0.015, y * 0.015, 3) - 0.5) * 2.4 * smooth(6, 80, Math.hypot(x, y));
        const [u, v] = [(y - rockAt[1]) / 1050, (x - rockAt[0]) / 620];
        const out = Math.hypot(u * (1 + u * 0.12), v) + (noise(x * 0.0042, y * 0.0042) - 0.5) * 0.12;
        if (out < 1) z = Math.max(z, 340 * (1 - out ** 5) ** 0.62 * (0.88 + noise(y * 0.0024 + 3, 5) * 0.2) - 6 - Math.abs(Math.sin(y * 0.034 + noise(y * 0.02, 1) * 4)) * 10 * smooth(0.55, 0.98, out));
        for (const [[px, py], wide, tall] of domes) {
          const away = Math.hypot(x - px, y - py) / wide;
          if (away < 1) z = Math.max(z, tall * (1 - away ** 3.4) ** 0.6);
        }
        return z;
      },
      color(ink, s) {
        if (s.d > 600 && s.z > 6) {
          // Rain has drawn dark lines down the steep red sides.
          const groove = noise(s.y * 0.045 + s.x * 0.02, s.z * 0.0035);
          ink.set('#cf5a30').mix('#a33f28', smooth(0.45, 0.75, groove)).mix('#e8854c', smooth(0.62, 0.85, noise(s.y * 0.012, s.z * 0.016)) * 0.7);
          ink.light(0.9 + noise(s.x * 0.05 + s.y * 0.05, s.z * 0.09) * 0.2);
          ink.mix('#5d2c2a', smooth(0.66, 0.8, noise(s.y * 0.011 + 5, s.z * 0.022)) * 0.55);
          return;
        }
        soil(ink, s, ['#c8683a', '#b25530', '#dc8a52'], 0.06);
        ink.mix('#a8984e', smooth(0.46, 0.62, fbm(s.x * 0.05 + 7, s.y * 0.05, 3)) * smooth(9, 60, s.d) * 0.7).mix('#6d7a45', smooth(500, 1500, s.d) * smooth(0.4, 0.6, noise(s.x * 0.012, s.y * 0.012)) * 0.7);
      },
    },
    landmarks(brush) {
      const oak = (h) => (g, t, random) => {
        line(g, `M0 0L${h * 0.02} ${-h * 0.8}M0 ${-h * 0.4}L${-h * 0.16} ${-h * 0.62}M0 ${-h * 0.45}L${h * 0.17} ${-h * 0.68}`, t('#4a3830', 0.4), h * 0.035);
        for (const [x, y, w] of [[-0.16, 0.66, 0.16], [0.17, 0.72, 0.17], [0, 0.86, 0.2], [0, 0.6, 0.15]]) leaves(g, t, random, h * x, -h * y, h * w, h * w * 0.95, '#7d8a5a', { count: 34, dab: 0.3 });
      };
      brush.scatter(60, [90, 900], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.6 ? oak(brush.between(6, 10)) : acacia(brush.between(4, 6), '#8a8f52'), { reach: 6, shade: 1.6 }));
      for (const [bearing, distance, h] of [[24, 28, 8], [150, 34, 9], [196, 30, 8], [316, 36, 9], [236, 44, 9]]) brush.sprite(bearing, distance, oak(h), { reach: 6, shade: 2 });
      for (const [bearing, distance, h, flip] of [[62, 18, 1.5, false], [68, 21, 1.4, true], [54, 26, 1.5, false], [120, 24, 1.5, true], [126, 27, 1.1, true]]) brush.sprite(bearing, distance, kangaroo(h), { reach: 1.6, shade: 0.7, flip });
      brush.scatter(330, [4, 60], (bearing, distance) => brush.sprite(bearing, distance, (g, t, random) => {
        // Spinifex grows in prickly golden cushions.
        const w = 0.35 + random() * 0.45;
        oval(g, 0, -w * 0.2, w * 0.7, w * 0.3, t('#9a8f4a', 0.4));
        for (let i = 0; i < 20; i++) {
          const turn = (i / 19) * Math.PI;
          line(g, `M${Math.cos(turn) * w * 0.2} ${-w * 0.1}L${Math.cos(turn) * w * (0.8 + random() * 0.4)} ${-w * 0.1 - Math.sin(turn) * w * (0.8 + random() * 0.4)}`, t(i % 3 ? '#d3bf6c' : '#a8a052', 0.7 + random() * 0.4), 0.024);
        }
      }, { reach: 1.2, shade: 0.4 }));
      brush.scatter(26, [5, 30], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.5 ? flower(0.45, brush.pick(['#e8352a', '#f6d455', '#c86ad0'])) : rock(brush.between(0.2, 0.6), '#c8683a'), { reach: 0.7, shade: 0.2 }));
      brush.sprite(172, 6.4, (g, t) => {
        // A thorny devil: a small lizard covered in spikes.
        area(g, 'M-.5-.06Q-.24-.12-.14-.16Q.02-.24.18-.16Q.26-.22.34-.18L.4-.12Q.3-.08.2-.06Q0-.02-.14-.06Z', t('#d8a052', 0.95));
        for (let i = 0; i < 11; i++) area(g, `M${-0.36 + i * 0.066}-.1l.02-.1l.024.09Z`, t('#8a4f2c', 0.8));
        for (const x of [-0.08, 0.14]) line(g, `M${x}-.07l-.05.07`, t('#b07a3c', 0.6), 0.03);
      }, { reach: 0.7, shade: 0.35 });
      for (let i = 0; i < 5; i++) brush.sprite(296 + i * 6, 200, bird(2, '#4a3444'), { z: 40 + (i % 3) * 7 });
    },
  };
};

const milford = () => ({
  sun: [52, 26],
  sky: { top: '#5b86ad', middle: '#a3bfd0', low: '#dfe8e8', cover: 0.7, cloudShade: '#8c9dac' },
  air: { haze: '#cbd9dd', view: 6800, shadow: '#3f5f78' },
  land: {
    water: -1.2,
    shallows: 2,
    detail: 1.01,
    height(x, y) {
      const d = Math.hypot(x, y);
      const bearing = (Math.atan2(x, y) * DEGREES + 360) % 360;
      // The fjord runs away to the northwest between walls a mile high.
      const [ux, uy] = polar(312, 1);
      const [along, side] = [x * ux + y * uy, x * uy - y * ux];
      const beach = 13 + (ringNoise(bearing, 0.06, 2) - 0.5) * 7;
      const wide = 420 + along * 0.1 + (noise(along * 0.0016, side > 0 ? 4 : 9) - 0.5) * 420;
      const wet = along > -40 && Math.abs(side) < wide && d > beach;
      let z = d < 60 ? (noise(x * 0.4, y * 0.4) - 0.5) * 0.5 - smooth(beach - 5, beach + 6, d) * 4 * (along > -6 ? 1 : 0) + smooth(12, 60, -along) * 6 : wet ? -9 : 4;
      if (!wet || d > 60) {
        const out = Math.max(Math.abs(side) - wide, -along - 60);
        if (out > 0) z = Math.max(z, smooth(0, 900, out) * (760 + ridged(x * 0.0011, y * 0.0011, 5) * 900) + (noise(x * 0.02, y * 0.02) - 0.5) * 30);
      }
      if (along > 9000) z = Math.max(z, smooth(9000, 12_000, along) * 900);
      const [px, py] = polar(297, 3700);
      const mitre = Math.hypot((x - px) * 1.05, y - py) / 1500;
      if (mitre < 1) z = Math.max(z, 1720 * (1 - mitre) ** 0.92 * (0.88 + ridged(x * 0.0022, y * 0.0022, 4) * 0.22) - 12);
      return z;
    },
    color(ink, s) {
      if (s.d < 60) {
        soil(ink, s, ['#8d9088', '#6f746e', '#aeb0a6'], 0.4);
        ink.mix('#5d7f45', smooth(1.4, 3, s.z));
        return;
      }
      ink.set('#6d747a').mix('#4f565e', smooth(0.4, 0.7, noise(s.x * 0.012 + s.y * 0.012, s.z * 0.003))).light(0.86 + noise(s.x * 0.03, s.z * 0.03) * 0.28);
      const wooded = smooth(980, 640, s.z + noise(s.x * 0.004, s.y * 0.004) * 420) * smooth(0.78, 0.5, s.steep + noise(s.x * 0.014, s.z * 0.014) * 0.32);
      if (wooded > 0) ink.mix(noise(s.x * 0.07 + s.y * 0.07, s.z * 0.07) > 0.5 ? '#3f6f42' : '#2c5438', wooded);
      snow(ink, s, 1020, 1500);
    },
  },
  water: { deep: '#1c3f4a', shallow: '#4a7f78', ripple: 0.45, foam: 0.3 },
  landmarks(brush) {
    // Waterfalls drop straight into the fjord.
    for (const [bearing, distance, h, w] of [[350, 640, 162, 20], [357, 760, 230, 9], [268, 700, 210, 10], [262, 820, 260, 8], [6, 700, 190, 7]]) {
      brush.sprite(bearing, distance, (g, t, random) => {
        for (let i = 0; i < 16; i++) {
          const x = (random() - 0.5) * w;
          line(g, `M${x * 0.6} ${-h}Q${x} ${-h * 0.6} ${x * 1.5} 0`, t('#f3f9fc', 1, 0.55), w * 0.14);
        }
        for (let i = 0; i < 26; i++) oval(g, (random() - 0.5) * w * 3.2, -random() * h * 0.1, w * 0.5, w * 0.3, t('#ffffff', 1, 0.2));
      }, { z: -1.2, reach: w * 3 });
      mist(brush, bearing, distance - 10, 10, w * 3, 16, 0.5);
    }
    for (const [bearing, up, wide, strength] of [[300, 700, 1300, 0.6], [330, 520, 1200, 0.5], [264, 460, 900, 0.5], [20, 560, 1100, 0.45], [120, 420, 900, 0.4]]) mist(brush, bearing, 2300, up, wide, 60, strength);
    const treeFern = (h) => (g, t, random) => {
      area(g, `M${-h * 0.045} 0L${-h * 0.03} ${-h * 0.72}h${h * 0.06}L${h * 0.045} 0Z`, t('#4a3a2e', 0.45));
      for (let i = 0; i < 15; i++) {
        const side = (i / 14) * 2 - 1;
        const [ex, ey] = [side * h * 0.6, -h * (0.62 + (1 - Math.abs(side)) * 0.24)];
        area(g, `M0 ${-h * 0.72}Q${ex * 0.5} ${-h * (1.12 - Math.abs(side) * 0.06)} ${ex} ${ey}Q${ex * 0.5} ${-h * (0.92 - Math.abs(side) * 0.02)} 0 ${-h * 0.72}Z`, t('#4d8a45', 0.35 + random() * 0.7));
      }
    };
    for (const [bearing, distance, h] of [[36, 13, 6], [52, 17, 7], [70, 14, 6], [214, 14, 6.5], [232, 17, 7], [196, 16, 6], [150, 19, 7], [108, 20, 7]]) brush.sprite(bearing, distance, treeFern(h), { reach: 5, shade: 1.7 });
    brush.scatter(70, [24, 70], (bearing, distance) => brush.sprite(bearing, distance, broadleaf(brush.between(12, 20), brush.pick(['#3a6b3f', '#2f5a38', '#4d7f45'])), { reach: 11, shade: 3 }), { from: 60, to: 206 });
    for (const [bearing, distance, w] of [[326, 14, 2.6], [337, 17, 2], [283, 15, 2.2]]) {
      brush.sprite(bearing, distance, rock(w * 1.5, '#6f746e'), { reach: 3, z: -1.2, mirror: 0.3 });
      brush.sprite(bearing, distance - 0.2, seal(w), { z: -1.2 + w * 0.72, reach: 2 });
    }
    brush.sprite(318, 260, ferry(34, '#f7f6f0', '#a3322a'), { z: -1.2, reach: 34, mirror: 0.35 });
    for (const [bearing, distance, color] of [[304, 42, '#e8763c'], [308, 48, '#f0c24a']]) brush.sprite(bearing, distance, (g, t) => {
      g.save();
      g.translate(0, 0.35);
      person('#3f6fa8', { h: 1.4, hat: '#d4574a' })(g, t);
      g.restore();
      area(g, 'M-2.400-.3Q0-.02 2.400-.3Q1.600.12 0 .12T-2.400-.3Z', t(color, 1));
      line(g, 'M-1.300-.95L1.300-.45', t('#26272b', 0.6), 0.06);
    }, { z: -1.2, reach: 3, mirror: 0.35 });
    brush.sprite(22, 7, (g, t) => {
      // A kea, the cheeky mountain parrot.
      area(g, 'M-.2-.06Q-.32-.34-.08-.46Q-.04-.58.06-.58Q.18-.56.16-.44Q.22-.2.06-.02L-.16.12Z', t('#7d8f45', 0.95));
      area(g, 'M-.2-.1Q-.26-.32-.1-.4Q0-.24-.06-.02Z', t('#e2762f', 0.9));
      area(g, 'M.15-.54Q.32-.5.27-.34Q.2-.42.14-.44Z', t('#3a3a3e', 0.5));
      oval(g, 0.08, -0.51, 0.02, 0.02, t('#1c1c20', 0.2));
    }, { reach: 0.6, shade: 0.2 });
    brush.scatter(90, [4, 13], (bearing, distance) => {
      const plant = brush.random() < 0.55 ? fern(brush.between(0.4, 0.9), '#4d8a45') : rock(brush.between(0.3, 1.1), '#7d827c');
      // The kea stands in the open.
      if (distance > 8 || Math.abs(turnTo(22, bearing)) > 9) brush.sprite(bearing, distance, plant, { reach: 1.2, shade: 0.4 });
    }, { from: 20, to: 250 });
  },
});

const moai = (h, seed, hat = false) => (g, t) => {
  g.scale(h, h);
  const [stone, shade, pale] = [t('#8d8272', 0.8), t('#8d8272', 0.15), t('#a89c8a', 1.1)];
  area(g, 'M-.21 0L-.24-.42Q-.23-.5-.14-.53H.14Q.23-.5.24-.42L.21 0Z', stone);
  area(g, 'M.06 0L.08-.53H.14Q.23-.5.24-.42L.21 0Z', shade);
  line(g, 'M-.2-.42L-.17-.12L-.03-.06M.2-.42L.17-.12L.03-.06', shade, 0.018);
  area(g, 'M-.125-.5L-.14-.72L-.12-.98Q0-1.030.12-.98L.14-.72L.125-.5Q0-.45-.125-.5Z', stone);
  area(g, 'M.045-.49L.05-1L.12-.98L.14-.72L.125-.5Z', shade);
  area(g, 'M-.135-.855H.135V-.82Q0-.8-.135-.82Z', pale);
  area(g, 'M-.11-.82H-.03V-.765H-.11ZM.03-.82H.11V-.765H.03Z', t('#3f382f', 0.1));
  area(g, 'M-.026-.83H.026L.045-.655Q0-.635-.045-.655Z', pale);
  area(g, 'M.008-.83H.026L.045-.655L.01-.645Z', shade);
  area(g, 'M-.065-.61Q0-.625.065-.61L.05-.585Q0-.575-.05-.585Z', pale);
  line(g, 'M-.06-.596H.06', t('#3f382f', 0.1), 0.01);
  for (const side of [-1, 1]) area(g, `M${side * 0.138}-.86L${side * 0.172}-.84L${side * 0.165}-.6L${side * 0.135}-.6Z`, side < 0 ? pale : shade);
  for (let i = 0; i < 9; i++) oval(g, Math.sin(seed + i * 2.4) * 0.17, -0.06 - ((i * 37 + seed * 11) % 90) / 100, 0.016, 0.009, t(i % 2 ? '#c9c2ae' : '#6d6455', 0.8, 0.6));
  if (hat) {
    area(g, 'M-.15-.99L-.14-1.180Q0-1.220.14-1.180L.15-.99Q0-.95-.15-.99Z', t('#a34f38', 0.85));
    area(g, 'M.05-.97L.05-1.200Q.1-1.200.14-1.180L.15-.99Z', t('#a34f38', 0.2));
    block(g, -0.05, -1.25, 0.1, 0.06, t('#a34f38', 0.8));
  }
};

const easterIsland = () => {
  const crater = polar(292, 950);
  return {
    sun: [296, 26],
    sky: { top: '#2f78c8', middle: '#8fbfe4', low: '#f3e6cf', cover: 0.46, glow: '#ffe6b4' },
    air: { haze: '#e4e3d6', view: 7500, warmth: '#ffecc4', shadow: '#566a92' },
    eye: 2,
    land: {
      water: -7,
      shallows: 5,
      height(x, y) {
        const d = Math.hypot(x, y);
        const [ux, uy] = polar(126, 1);
        const sea = x * ux + y * uy - 78 - (noise((x * uy - y * ux) * 0.012, 3) - 0.5) * 30;
        let z = (fbm(x * 0.012, y * 0.012, 3) - 0.5) * 6 * smooth(12, 120, d) + (noise(x * 0.3, y * 0.3) - 0.5) * 0.16;
        if (sea > 0) z -= smooth(0, 10, sea) * 8 + sea * 0.05;
        const away = Math.hypot(x - crater[0], (y - crater[1]) * 1.15);
        const rocky = (noise(x * 0.02, y * 0.02) - 0.5) * 22;
        z += smooth(520, 235, away + rocky) * 125 - smooth(215, 120, away + rocky) * 70;
        // A tall headland stands across the bay.
        z = Math.max(z, -12 + peak(x, y, polar(78, 2700), 1150, 410, 0.55));
        return z + smooth(300, 2000, -(x * ux + y * uy)) * 60;
      },
      color(ink, s) {
        grass(ink, s, ['#8fa650', '#6f8f42', '#b9b56a']);
        if (s.d > 300) ink.mix('#a39656', smooth(0.42, 0.62, noise(s.x * 0.007, s.y * 0.007)) * 0.6);
        const bare = smooth(0.24, 0.42, s.steep) + smooth(-2, -5, s.z);
        if (bare > 0) ink.mix(noise(s.x * 0.05, s.z * 0.1) > 0.5 ? '#8a7560' : '#6d5d50', bare);
      },
    },
    water: { deep: '#175a8c', shallow: '#46a3b4', ripple: 1.1, foam: 1 },
    landmarks(brush) {
      // Fifteen statues in a row on a long stone platform, with their backs to the sea.
      const [cx, cy] = polar(126, 38);
      const along = polar(36, 1);
      const spot = (u, out = 0) => [cx + along[0] * u + polar(126, out)[0], cy + along[1] * u + polar(126, out)[1]];
      const [a, b, c, d] = [spot(48), spot(-48), spot(-48, 5), spot(48, 5)];
      brush.solid([[a[0], a[1]], [d[0], d[1]], [c[0], c[1]], [b[0], b[1]]].reverse(), -0.3, 1.5, '#7d7468', {
        top: '#948a7a', order: 60,
        decorate(wall) {
          for (let v = 0.1; v < 1.6; v += 0.42) for (let u = 0; u < wall.length; u += 1.1) wall.box(u + (Math.round(v * 5) % 2) * 0.5, v, 0.98, 0.36, ['#8d8374', '#6f675c', '#9a907f'][Math.floor(u * 3 + v * 7) % 3]);
        },
      });
      const heights = [5.6, 6.2, 6.6, 6, 7, 6.4, 5.4, 6.8, 7.6, 6.2, 5.8, 7, 6.4, 6, 5.2];
      for (const [i, h] of heights.entries()) {
        const [x, y] = spot(-42 + i * 6, 2);
        brush.sprite(Math.atan2(x, y) * DEGREES, Math.hypot(x, y), moai(h, i * 1.7 + 1, i === 1), { z: 1.5, reach: 4 });
      }
      brush.sprite(20, 24, moai(4.6, 9), { reach: 3, shade: 1.6 });
      brush.sprite(256, 26, (g, t) => {
        // One statue lies where it fell long ago.
        g.save();
        g.translate(-3, -0.2);
        g.rotate(Math.PI / 2 - 0.06);
        g.scale(0.7, 1);
        moai(6, 4)(g, t);
        g.restore();
      }, { reach: 7, shade: 3.4 });
      // Half-buried heads on the slope of the quarry.
      for (const [bearing, distance, h] of [[284, 520, 9], [288, 560, 11], [291, 510, 8], [295, 545, 10], [299, 530, 9], [303, 570, 9], [280, 590, 8]]) brush.sprite(bearing, distance, moai(h * 1.4, bearing), { reach: 8 });
      const horse = (color) => (g, t) => {
        g.scale(1.45, 1.45);
        for (const x of [-0.42, -0.3, 0.26, 0.38]) block(g, x - 0.045, -0.5, 0.09, 0.5, t(color, 0.45));
        area(g, 'M-.54-.6Q-.56-.9-.26-.9L.2-.88Q.36-1.180.52-1.300L.58-1.400L.64-1.280L.9-1.040Q.9-.92.78-.94L.6-1Q.52-.8.44-.56Q.1-.42-.4-.46Q-.52-.48-.54-.6Z', t(color, 0.9));
        area(g, 'M.2-.88Q.34-1.200.54-1.360L.58-1.240Q.42-1.060.36-.8ZM-.52-.84Q-.7-.7-.64-.26Q-.54-.4-.48-.72Z', t('#2f2420', 0.6));
      };
      for (const [bearing, distance, color, flip] of [[206, 30, '#8a4f30', false], [214, 34, '#b98a5c', true], [220, 30, '#4a342a', false], [336, 40, '#8a4f30', true], [342, 46, '#d8c4a0', false]]) brush.sprite(bearing, distance, horse(color), { reach: 2, shade: 0.8, flip });
      for (const [bearing, distance, h] of [[178, 60, 9], [184, 66, 10], [190, 58, 8]]) brush.sprite(bearing, distance, palm(h), { reach: 6, shade: 1.6 });
      for (const [bearing, coat, distance] of [[100, '#d4574a', 24], [104, '#f0b53c', 24.500], [146, '#3f8fb0', 26]]) brush.sprite(bearing, distance, person(coat, { hat: '#f0ece2' }), { reach: 1, shade: 0.35 });
      brush.scatter(190, [4, 34], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.72 ? tuft(brush.between(0.25, 0.55), brush.pick(['#8fa650', '#b9b56a'])) : brush.random() < 0.5 ? rock(brush.between(0.3, 0.8), '#6d5d50') : flower(0.35, '#f6d455'), { reach: 0.7, shade: 0.15 }));
      for (let i = 0; i < 6; i++) brush.sprite(108 + i * 8, 80, bird(1.4, '#3f4650'), { z: 17 + (i % 3) * 5 });
    },
  };
};

const reef = () => {
  /** The light under the sea: a bright, rippling surface above and deep blue all round. */
  const deepSky = (ink, { yaw, pitch, up, east, north, toSun }) => {
    ink.set('#1277a8').mix('#0a4f86', smooth(0.1, -0.3, up)).mix('#2aa3c9', smooth(0.05, 0.55, up)).mix('#7fdcea', smooth(0.45, 0.98, up));
    if (up > 0.12) {
      const reach = 4 / (up + 0.05);
      const [x, y] = [east * reach, north * reach];
      const web = 1 - Math.abs(fbm(x * 1.4, y * 1.4, 3) * 2 - 1);
      ink.mix('#eafcff', smooth(0.86, 1, web) * smooth(0.12, 0.7, up) * 0.75);
    }
    // Shafts of sunlight.
    const ray = noise(yaw * 0.16 + Math.sin(pitch * 0.02) * 0.6, 3) * noise(yaw * 0.043 + 9, 5);
    ink.mix('#bff3f6', smooth(0.28, 0.7, ray) * smooth(-0.15, 0.4, up) * 0.42);
    ink.mix('#f6ffff', Math.max(0, toSun) ** 40 * 0.85);
  };
  return {
    sun: [32, 62],
    sky: { paint: deepSky, noSun: true, glow: '#d8fbff', low: '#1277a8' },
    air: { haze: '#1480b0', view: 34, warmth: '#dffaff', shadow: '#12507c', ambient: 0.66 },
    exposure: 0.4,
    eye: 3,
    land: {
      far: 160,
      height(x, y) {
        const d = Math.hypot(x, y);
        return (noise(x * 0.5, y * 0.5) - 0.5) * 0.14 + smooth(7, 26, d) * ((fbm(x * 0.05, y * 0.05, 3) - 0.35) * 9) * smooth(0.36, 0.6, noise(x * 0.045 + 3, y * 0.045)) + smooth(20, 60, d) * 1.4;
      },
      color(ink, s) {
        ink.set('#e6dcb8').mix('#cfc297', noise(s.x * 0.5, s.y * 0.5));
        ink.light(0.93 + Math.sin((s.x + noise(s.x * 0.4, s.y * 0.4) * 5) * 3.4) * 0.05);
        if (s.z > 0.5) {
          const kind = noise(s.x * 0.9, s.y * 0.9 + s.z);
          ink.set(kind > 0.62 ? '#c86a8a' : kind > 0.48 ? '#a8804f' : kind > 0.34 ? '#6f8a5a' : '#8a5fa0').light(0.8 + noise(s.x * 4, s.y * 4 + s.z * 4) * 0.45);
        }
        // Dancing nets of light on the sea floor.
        const net = 1 - Math.abs(fbm(s.x * 0.9, s.y * 0.9, 2) * 2 - 1);
        ink.mix('#f6ffff', smooth(0.84, 1, net) * 0.5);
      },
    },
    landmarks(brush) {
      const branching = (h, color) => (g, t, random) => {
        const grow = (x, y, turn, size, depth) => {
          const [ex, ey] = [x + Math.sin(turn) * size, y - Math.cos(turn) * size];
          line(g, `M${x} ${y}L${ex} ${ey}`, t(color, 0.5 + (4 - depth) * 0.16), size * 0.3);
          if (depth === 0) oval(g, ex, ey, size * 0.2, size * 0.2, t(mixColor(color, '#ffffff', 0.5), 1.1));
          else for (const side of [-1, 1]) grow(ex, ey, turn + side * (0.32 + random() * 0.3), size * 0.72, depth - 1);
        };
        for (const turn of [-0.7, -0.25, 0.2, 0.7]) grow(turn * h * 0.2, 0, turn, h * 0.34, 3);
      };
      const brain = (w, color) => (g, t) => {
        g.save();
        g.beginPath();
        g.ellipse(0, 0, w / 2, w * 0.42, 0, Math.PI, 0);
        g.clip();
        g.fillStyle = t(color, 0.55);
        g.fillRect(-w, -w, w * 2, w);
        oval(g, -w * 0.12, -w * 0.24, w * 0.34, w * 0.2, t(color, 1));
        for (let i = 0; i < 9; i++) line(g, `M${-w / 2} ${-i * w * 0.05}q${w * 0.06} ${-w * 0.04} ${w * 0.12} 0t${w * 0.12} 0t${w * 0.12} 0t${w * 0.12} 0t${w * 0.12} 0t${w * 0.12} 0t${w * 0.12} 0t${w * 0.12} 0t${w * 0.12} 0`, t(color, 0.2, 0.7), w * 0.014);
        g.restore();
      };
      const fan = (h, color) => (g, t) => {
        area(g, `M${-h * 0.03} 0L0 ${-h * 0.2}Q${-h * 0.62} ${-h * 0.42} ${-h * 0.42} ${-h * 0.86}Q0 ${-h * 1.16} ${h * 0.42} ${-h * 0.86}Q${h * 0.62} ${-h * 0.42} 0 ${-h * 0.2}L${h * 0.03} 0Z`, t(color, 0.6, 0.75));
        for (let i = 0; i < 13; i++) line(g, `M0 ${-h * 0.16}Q${(i - 6) * h * 0.06} ${-h * 0.5} ${(i - 6) * h * 0.075} ${-h * (1 - Math.abs(i - 6) * 0.045)}`, t(color, 1.1), h * 0.012);
        for (let i = 0; i < 5; i++) line(g, `M${-h * (0.2 + i * 0.05)} ${-h * (0.4 + i * 0.11)}Q0 ${-h * (0.5 + i * 0.12)} ${h * (0.2 + i * 0.05)} ${-h * (0.4 + i * 0.11)}`, t(color, 1, 0.7), h * 0.008);
      };
      const tubes = (h, color) => (g, t) => {
        for (const [x, tall] of [[-0.3, 0.7], [0.28, 0.8], [-0.1, 1], [0.12, 0.62]]) {
          turned(g, t, h * x, 0, [[h * 0.08, 0], [h * 0.12, h * tall]], color, { shady: 0.35 });
          oval(g, h * x, -h * tall, h * 0.12, h * 0.04, t(color, 0.1));
        }
      };
      const anemone = (g, t) => {
        for (let i = 0; i < 26; i++) {
          const u = (i / 25 - 0.5) * 1.5;
          line(g, `M${u * 0.5} 0Q${u * 0.8 + Math.sin(i) * 0.1}-.35 ${u + Math.sin(i * 2) * 0.12} ${-0.72 + Math.abs(u) * 0.42}`, t(i % 2 ? '#e8b0d0' : '#c880b8', 0.95), 0.06);
          oval(g, u + Math.sin(i * 2) * 0.12, -0.72 + Math.abs(u) * 0.42, 0.05, 0.05, t('#fbe6f3', 1.1));
        }
        for (const [x, y, flip] of [[-0.35, -0.72, 1], [0.4, -0.9, -1], [0.1, -0.5, 1]]) {
          g.save();
          g.translate(x, y);
          g.scale(flip, 1);
          fish(0.34, '#ff7a1f', '#ffffff')(g, t);
          g.restore();
        }
      };
      const colors = ['#ff7f6a', '#f0a83c', '#c86ae0', '#ff8fb4', '#6fc88a', '#f6d860', '#7a8ff0'];
      brush.scatter(150, [6, 38], (bearing, distance) => {
        const color = brush.pick(colors);
        const size = brush.between(0.8, 2.2);
        const kind = brush.random();
        // Nothing grows in front of the clam or the anemone with its clownfish.
        if ([172, 64].some((clear) => Math.abs(turnTo(clear, bearing)) < 13) && distance < 8.5) return;
        brush.sprite(bearing, distance, kind < 0.36 ? branching(size, color) : kind < 0.62 ? brain(size * 1.1, color) : kind < 0.82 ? fan(size * 1.1, color) : tubes(size * 0.9, color), { reach: 2.4, shade: size * 0.4 });
      });
      brush.sprite(64, 5.4, anemone, { reach: 1.4, shade: 0.8 });
      brush.sprite(72, 7, brain(2.6, '#d8a85c'), { reach: 2, shade: 1.2 });
      brush.sprite(338, 8, turtle(1.5), { z: 3.7, reach: 2 });
      brush.sprite(140, 15, manta(4.6), { z: 7.6, reach: 4 });
      const school = (count, bearing, distance, up, color, stripe, size, flip) => {
        for (let i = 0; i < count; i++) brush.sprite(bearing + brush.between(-11, 11), distance + brush.between(-1.5, 1.5), fish(size * brush.between(0.8, 1.15), color, stripe), { z: up + brush.between(-1.2, 1.2), reach: 1, flip });
      };
      school(34, 8, 13, 4.6, '#f6d23c', null, 0.42, false);
      school(24, 208, 10, 3.9, '#3f7ff0', null, 0.36, true);
      school(18, 290, 12, 3.4, '#f7f4ea', '#2a2c34', 0.46, false);
      school(26, 110, 17, 6.4, '#a8d8e8', null, 0.5, true);
      brush.sprite(48, 6.6, fish(0.7, '#2f9ab0', '#e06aa8'), { z: 2.7, reach: 1 });
      brush.sprite(250, 6.4, fish(0.6, '#3f5fe0', '#f6d23c'), { z: 2.5, reach: 1 });
      brush.sprite(172, 7.2, (g, t) => {
        // A giant clam with a bright, wavy edge.
        area(g, 'M-.7 0Q-.8-.5-.5-.6Q-.35-.42-.2-.62Q0-.42.2-.62Q.35-.42.5-.6Q.8-.5.7 0Z', t('#b0a58c', 0.7));
        line(g, 'M-.56-.52Q-.35-.36-.2-.54Q0-.34.2-.54Q.35-.36.56-.52', t('#3f8ff0', 1.1), 0.12);
        line(g, 'M-.56-.52Q-.35-.36-.2-.54Q0-.34.2-.54Q.35-.36.56-.52', t('#6ff0d8', 1.2), 0.035);
      }, { reach: 1, shade: 0.9 });
      brush.sprite(190, 6, (g, t) => {
        for (let i = 0; i < 5; i++) area(g, `M0-.09Q${Math.cos(i * 1.257) * 0.2 - 0.05} ${Math.sin(i * 1.257) * 0.09 - 0.05} ${Math.cos(i * 1.257) * 0.42} ${Math.sin(i * 1.257) * 0.14}Q${Math.cos(i * 1.257) * 0.2 + 0.05} ${Math.sin(i * 1.257) * 0.09 + 0.05} 0 .02Z`, t('#3f6ff0', 1.1));
        oval(g, 0, -0.03, 0.12, 0.05, t('#6f9aff', 1.1));
      }, { reach: 0.7 });
      brush.sprite(312, 14, (g, t, random) => {
        // A diver with a camera, blowing bubbles.
        g.rotate(-0.12);
        area(g, 'M-.9-.1Q-.4-.3.5-.26L.62-.1Q0 .04-.86.02Z', t('#26303c', 0.8));
        area(g, 'M-.86-.1L-1.500-.26L-1.420-.02L-.86.02Z', t('#f0c23c', 1));
        oval(g, 0.72, -0.2, 0.15, 0.16, t('#26303c', 0.8));
        area(g, 'M.74-.32H.9V-.12H.74Z', t('#7fd8f0', 1.1));
        area(g, 'M-.3-.52H.36V-.28H-.3Z', t('#f0c23c', 0.9));
        line(g, 'M.4-.14Q.8 .16 1.060-.02', t('#26303c', 0.9), 0.1);
        for (let i = 0; i < 12; i++) oval(g, 0.86 + Math.sin(i) * 0.12, -0.5 - i * 0.24, 0.04 + random() * 0.05, 0.04 + random() * 0.05, t('#e6fbff', 1.2, 0.7));
      }, { z: 5, reach: 4 });
      brush.scatter(40, [5, 20], (bearing, distance) => (distance > 8.5 || Math.abs(turnTo(172, bearing)) > 13) && brush.sprite(bearing, distance, (g, t, random) => {
        for (let i = 0; i < 6; i++) line(g, `M${i * 0.09 - 0.25} 0q${0.14 * (i % 2 ? 1 : -1)}-.4 0-.8t0-${0.5 + random() * 0.5}`, t(i % 2 ? '#5fae5a' : '#3f8a52', 0.9), 0.06);
      }, { reach: 0.8 }));
    },
  };
};

// --- Antarctica --------------------------------------------------------------------------

const icebergs = (brush, list) => {
  for (const [bearing, distance, w, h, kind] of list) brush.sprite(bearing, distance, (g, t) => {
    const tip = kind % 2 ? `L${-w * 0.2} ${-h}L${w * 0.08} ${-h * 0.62}L${w * 0.26} ${-h * 0.84}` : `L${-w * 0.36} ${-h * 0.92}L${w * 0.3} ${-h}`;
    area(g, `M${-w * 0.5} 0L${-w * 0.44} ${-h * 0.6}${tip}L${w * 0.44} ${-h * 0.5}L${w * 0.5} 0Z`, t('#eef7fc', 1));
    area(g, `M${w * 0.02} 0L${w * 0.06} ${-h * 0.6}L${w * 0.28} ${-h * (kind % 2 ? 0.84 : 0.98)}L${w * 0.44} ${-h * 0.5}L${w * 0.5} 0Z`, t('#8fc3e4', 0.75));
    area(g, `M${-w * 0.32} 0Q${-w * 0.26} ${-h * 0.4} ${-w * 0.14} ${-h * 0.4}T${w * 0.0} 0Z`, t('#5fa8dc', 0.85));
    for (let i = 1; i < 5; i++) line(g, `M${-w * 0.46} ${-h * i * 0.15}Q${-w * 0.1} ${-h * (i * 0.15 + 0.04)} ${w * 0.05} ${-h * i * 0.15}`, t('#b9dcf0', 0.9, 0.8), h * 0.012);
    block(g, -w * 0.52, -h * 0.035, w * 1.04, h * 0.05, t('#5fb8d8', 0.9));
  }, { z: brush.water, reach: w, mirror: 0.42 });
};

const penguinBay = () => ({
  sun: [322, 24],
  sky: { top: '#4f8ac2', middle: '#a8cbe2', low: '#f0ece4', cover: 0.5, glow: '#fff0d2', cloudShade: '#a3b4c9' },
  air: { haze: '#dbe7ee', view: 11_000, shadow: '#5f86b8', warmth: '#fff6e4' },
  exposure: 0.55,
  eye: 2.6,
  land: {
    water: -2.4,
    shallows: 3,
    detail: 1.011,
    height(x, y) {
      const d = Math.hypot(x, y);
      const shore = 26 + (noise(x * 0.04, 4) - 0.5) * 16 + Math.abs(x) * 0.08;
      let z = y > shore ? -3 - (y - shore) * 0.1 : (fbm(x * 0.05, y * 0.05, 3) - 0.5) * 2.4 * smooth(3, 20, d) - smooth(shore - 16, shore, y) * 2.8;
      if (y < 0) z += smooth(10, 160, -y) * 34 + smooth(120, 1600, -y) * (260 + ridged(x * 0.0011, y * 0.0011, 5) * 620);
      if (y > 0) {
        // Across the bay, glaciers end in cliffs of ice.
        const front = 1250 + (noise(x * 0.0014, 8) - 0.5) * 700;
        const open = smooth(60, 1500, y);
        if (d > front) z = Math.max(z, (smooth(front, front + 30, d) * 45 + smooth(front, 5200, d) * (330 + ridged(x * 0.00074, y * 0.00074, 5) * 1050)) * open - 3);
      }
      return z;
    },
    color(ink, s) {
      ink.set('#f3f7fb').mix('#dbe7f3', noise(s.x * 0.2, s.y * 0.2) * 0.6);
      if (s.d < 60) {
        ink.light(0.96 + noise(s.x * 5, s.y * 5) * 0.06);
        ink.mix('#8a7f7a', smooth(0.6, 0.72, fbm(s.x * 0.11 + 5, s.y * 0.11, 3)) * 0.9);
        return;
      }
      if (s.d > 900 && s.z < 46 && s.steep > 0.3) {
        ink.set('#a8d4ec').mix('#eef8fc', noise(s.x * 0.08 + s.y * 0.08, s.z * 0.02)).mix('#4f9cd0', smooth(0.62, 0.8, noise(s.x * 0.05 + s.y * 0.05, 3)));
        return;
      }
      ink.mix('#59566a', smooth(0.42, 0.6, s.steep + (noise(s.x * 0.008, s.z * 0.01) - 0.5) * 0.26) * 0.92);
    },
  },
  water: { deep: '#1f4f6e', shallow: '#6fb0c0', ripple: 0.4, foam: 0.1 },
  landmarks(brush) {
    icebergs(brush, [[350, 260, 90, 42, 1], [18, 420, 130, 40, 0], [326, 520, 120, 56, 1], [38, 220, 50, 22, 1], [304, 300, 70, 26, 0], [6, 760, 170, 60, 1], [58, 560, 120, 44, 0], [344, 110, 16, 7, 1], [26, 95, 12, 5, 1], [10, 150, 20, 7, 0], [320, 130, 18, 8, 1]]);
    brush.scatter(70, [36, 200], (bearing, distance) => brush.sprite(bearing, distance, (g, t) => {
      const w = 1.5 + (distance % 3);
      oval(g, 0, 0, w, 0.18, t('#eef7fc', 1));
      oval(g, 0, 0.12, w * 0.94, 0.12, t('#7fc0dc', 0.8));
    }, { z: -2.4, reach: 5 }), { from: -62, to: 62, where: (x, y) => brush.landHeight(x, y) < -3 });
    const flock = (count, near, far, from, to) => brush.scatter(count, [near, far], (bearing, distance) => brush.sprite(bearing, distance, penguin(brush.between(0.62, 0.8)), { reach: 0.6, shade: 0.24, flip: brush.random() < 0.5 }), { from, to, where: (x, y) => brush.landHeight(x, y) > -1.6 });
    flock(46, 9, 30, 60, 130);
    flock(120, 24, 90, 88, 150);
    flock(26, 5.5, 22, 300, 372);
    for (const [bearing, distance, h, isChick] of [[36, 5.2, 0.74, false], [41, 5.4, 0.42, true], [30.5, 5.8, 0.72, false], [330, 5.6, 0.75, false]]) brush.sprite(bearing, distance, penguin(h, isChick), { reach: 0.6, shade: 0.26, flip: bearing > 200 });
    brush.sprite(352, 72, (g, t) => {
      // The tail of a humpback whale going down.
      area(g, 'M-.36.1Q-.2-1.400-.12-2Q-1.300-2.900-2.500-2.500Q-1.700-3.300-.2-2.800L0-2.600L.2-2.800Q1.700-3.300 2.500-2.500Q1.300-2.900.12-2Q.2-1.400.36.1Z', t('#2f3b48', 0.6));
      area(g, 'M-.2-2.500Q-1.200-3-2.100-2.700Q-1.200-2.900-.16-2.150Z', t('#d8e2e8', 0.9));
      oval(g, 0, 0.05, 1.5, 0.12, t('#ffffff', 1));
      for (const x of [-0.7, 0.7]) line(g, `M${x}-2.450l${x * 0.1} 1.100`, t('#bfe0ee', 1, 0.7), 0.05);
    }, { z: -2.4, reach: 4, mirror: 0.4 });
    for (const [bearing, distance, w] of [[282, 16, 2.6], [274, 20, 2.8], [288, 23, 2.4]]) brush.sprite(bearing, distance, seal(w), { reach: 2, shade: 1.2 });
    brush.sprite(308, 640, (g, t) => {
      ferry(74, '#f7f6f0', '#c8452f')(g, t);
    }, { z: -2.4, reach: 60 });
    brush.sprite(154, 30, (g, t) => {
      // A small research station, painted red so that it can be found in a snowstorm.
      for (const x of [-4, 0, 4]) block(g, x - 0.15, -1, 0.3, 1.3, t('#6d6a70', 0.5));
      block(g, -5.4, -4, 10.8, 3.1, t('#c8362c', 0.9));
      for (const x of [-4.2, -1.9, 1.6, 3.6]) block(g, x, -3.2, 1.2, 1.1, t('#e6f3fa', 1));
      block(g, 0.1, -3.2, 1, 2.3, t('#f3efe6', 0.9));
      area(g, 'M-5.900-3.900L0-5.900L5.900-3.900Z', t('#e8eef3', 1));
      line(g, 'M4.500-4.400V-8.400', t('#6d6a70', 0.8), 0.1);
      area(g, 'M4.500-8.400h1.700v1h-1.700Z', t('#f0a83c', 1));
      turned(g, t, -3.4, -5, [[0.9, 0], [1.1, 0.7], [0.7, 1.5], [0.1, 1.8]], '#f3f6f8');
    }, { reach: 7, shade: 5 });
    for (const [bearing, coat] of [[164, '#e8562c'], [168, '#e8562c']]) brush.sprite(bearing, 21, person(coat, { hat: '#26303c', legs: '#26303c' }), { reach: 1, shade: 0.35 });
    brush.scatter(34, [4, 26], (bearing, distance) => brush.sprite(bearing, distance, rock(brush.between(0.3, 1.1), '#7d7577'), { reach: 1, shade: 0.4 }), { where: (x, y) => brush.landHeight(x, y) > -1.6 });
    for (let i = 0; i < 7; i++) brush.sprite(338 + i * 8, 60, bird(1.5, '#4a5866'), { z: 11 + (i % 3) * 5 });
  },
});

const rossIsland = () => {
  const erebus = polar(64, 8200);
  return {
    sun: [338, 17],
    sky: { top: '#2f5fa8', middle: '#8aaed6', low: '#f6dfcc', glow: '#ffe2b0', cover: 0.18 },
    air: { haze: '#ecdfda', view: 17_000, shadow: '#5b7ab8', warmth: '#ffedd0' },
    exposure: 0.6,
    eye: 2,
    land: {
      detail: 1.011,
      height(x, y) {
        const d = Math.hypot(x, y);
        const away = Math.hypot(x - erebus[0], y - erebus[1]);
        let z = (noise(x * 0.25, y * 0.25) - 0.5) * 0.14 + (fbm(x * 0.02, y * 0.02, 3) - 0.5) * 2 * smooth(12, 60, d);
        // East of you the island climbs to its volcano. West of you the sea is frozen flat.
        const inland = smooth(-60, 260, x + (noise(y * 0.006, 4) - 0.5) * 120);
        z = z * inland + inland * smooth(40, 900, x) * 40;
        z += 2150 * Math.exp(-((away / 3300) ** 1.12)) * smooth(200, 4000, d) + (ridged(x * 0.0009, y * 0.0009, 4) - 0.4) * 160 * smooth(900, 4000, d) * inland - smooth(330, 60, away) * 90;
        if (x < 0) z += smooth(0, 8000, -x) * smooth(16_000, 24_000, d) * (500 + ridged(x * 0.00016, y * 0.00016, 5) * 2300);
        // Ridges where the sea ice has cracked and pushed up.
        if (x < -40 && d < 1500) z += smooth(0.9, 1, 1 - Math.abs(noise(x * 0.008, y * 0.008) * 2 - 1)) * 1.6;
        return z;
      },
      color(ink, s) {
        ink.set('#f0f5fb').mix('#d3e1f1', noise(s.x * 0.06, s.y * 0.3) * 0.7);
        if (s.d < 60) ink.light(0.95 + noise(s.x * 1.2, s.y * 6) * 0.09);
        ink.mix('#4a4246', smooth(0.62, 0.74, fbm(s.x * 0.03 + 2, s.y * 0.03, 4)) * smooth(-20, 40, s.x) * smooth(700, 60, s.d) * 0.9);
        ink.mix('#6a6478', smooth(0.44, 0.62, s.steep) * 0.85);
        if (s.x < -40 && s.d < 1500) ink.mix('#9ccbe6', smooth(0.4, 1.4, s.z) * 0.7);
      },
    },
    landmarks(brush) {
      // Steam always rises from Mount Erebus.
      for (const [bearing, up, wide, high] of [[64, 2150, 260, 130], [66, 2330, 420, 160], [69, 2520, 640, 190], [73, 2680, 900, 200]]) mist(brush, bearing, 8000, up - brush.ground(...polar(bearing, 8000)), wide, high, 0.75, '#fff4ea');
      const [hx, hy] = polar(28, 27);
      const planks = (wall) => {
        for (let v = 0.3; v < wall.height; v += 0.32) wall.line(0, v, wall.length, v, '#5b4636', 0.04, 0.8);
        if (wall.length > 8) {
          wall.box(wall.length * 0.44, 0, 1.2, 2.1, '#4a382b');
          for (const u of [0.14, 0.26, 0.68, 0.82]) {
            wall.box(wall.length * u, 1.1, 1, 0.9, '#e6eef3');
            wall.box(wall.length * u + 0.05, 1.15, 0.9, 0.8, '#5a7080');
          }
        }
      };
      brush.box(hx, hy, 15, 7.6, -0.3, 2.9, '#8f7358', { turn: 208, decorate: planks });
      brush.gable(hx, hy, 15, 7.6, 2.9, 5.6, '#7a6a5c', { turn: 208, over: 0.6 });
      brush.box(hx + polar(118, 4)[0], hy + polar(118, 4)[1], 0.8, 0.8, 4, 6.4, '#4a4246', { turn: 208, order: Math.hypot(hx, hy) - 1 });
      brush.sprite(8, 20, (g, t) => {
        for (const [x, y] of [[-1.2, 0], [-0.2, 0], [0.8, 0], [-0.7, -0.62], [0.3, -0.62], [-0.2, -1.24]]) {
          block(g, x - 0.46, y - 0.6, 0.92, 0.6, t('#a8845c', 0.85));
          line(g, `M${x - 0.44} ${y - 0.3}h.88M${x - 0.2} ${y - 0.58}v.56M${x + 0.2} ${y - 0.58}v.56`, t('#6d5238', 0.6), 0.03);
        }
      }, { reach: 2, shade: 1.3 });
      brush.sprite(352, 15, (g, t) => {
        // A wooden sledge, ready to be pulled.
        line(g, 'M-1.700-.06H1.300Q1.700-.1 1.800-.5M-1.600-.4H1.500', t('#8a6440', 0.8), 0.07);
        for (let i = 0; i < 6; i++) line(g, `M${-1.5 + i * 0.55}-.06V-.4`, t('#8a6440', 0.7), 0.05);
        block(g, -1.4, -0.86, 1.1, 0.45, t('#d8c9ae', 0.95));
        block(g, -0.2, -0.78, 1.2, 0.37, t('#5f7a4c', 0.9));
        line(g, 'M-1.500-.62H1.200', t('#4a382b', 0.6), 0.03);
      }, { reach: 2.4, shade: 1.4 });
      const tent = (color) => (g, t) => {
        area(g, 'M-1.700 0L0-2.700L1.700 0Z', t(color, 0.95));
        area(g, 'M.2 0L0-2.700L1.700 0Z', t(color, 0.35));
        area(g, 'M-.5 0L-.16-1.300L.2 0Z', t('#3f3430', 0.4));
        line(g, 'M0-2.700L-.12-3M0-2.700L.14-3', t('#8a6440', 0.8), 0.06);
      };
      for (const [bearing, distance, color] of [[126, 30, '#f0b53c'], [134, 34, '#f0b53c'], [141, 29, '#e8762c']]) brush.sprite(bearing, distance, tent(color), { reach: 3, shade: 1.8 });
      for (const [bearing, distance, coat] of [[120, 24, '#d8322a'], [122.5, 24.500, '#d8322a'], [146, 22, '#d8322a']]) brush.sprite(bearing, distance, person(coat, { hat: '#26303c', legs: '#26303c' }), { reach: 1, shade: 0.35 });
      // Emperor penguins, the tallest of them all, on the sea ice.
      const emperor = (h) => (g, t) => {
        penguin(h)(g, t);
        oval(g, -0.02, -0.73, 0.06, 0.09, t('#f7c04a', 1));
        area(g, 'M-.1-.66Q.04-.6.14-.68Q.1-.5.02-.48Q-.08-.52-.1-.66Z', t('#fbdc86', 1, 0.8));
      };
      brush.scatter(38, [12, 60], (bearing, distance) => brush.sprite(bearing, distance, emperor(1.15), { reach: 0.8, shade: 0.35, flip: brush.random() < 0.5 }), { from: 246, to: 296 });
      for (const [bearing, distance, h, isChick] of [[262, 8, 1.15, false], [269, 8.4, 1.18, false], [265.500, 7.8, 0.45, true]]) brush.sprite(bearing, distance, isChick ? penguin(h, true) : emperor(h), { reach: 0.8, shade: 0.35 });
      for (const [bearing, distance] of [[218, 20], [226, 26], [232, 23]]) {
        brush.sprite(bearing, distance, seal(2.8), { reach: 2, shade: 1.4 });
      }
      for (const [bearing, distance, w, h, kind] of [[306, 900, 210, 46, 0], [286, 1400, 260, 60, 0], [322, 1200, 150, 70, 1], [240, 1500, 240, 50, 0]]) brush.sprite(bearing, distance, (g, t) => {
        const jag = kind ? `L${-w * 0.1} ${-h}L${w * 0.2} ${-h * 0.7}` : `L${-w * 0.42} ${-h}L${w * 0.4} ${-h * 0.94}`;
        area(g, `M${-w / 2} 0L${-w * 0.47} ${-h * 0.8}${jag}L${w / 2} 0Z`, t('#e3f1fa', 1));
        area(g, `M${w * 0.1} 0L${w * 0.14} ${-h * 0.8}L${w * 0.4} ${-h * 0.8}L${w / 2} 0Z`, t('#8fbfe4', 0.8));
      }, { z: 0, reach: w });
      brush.sprite(186, 24, (g, t) => {
        // A signpost pointing to faraway homes.
        line(g, 'M0 0V-3.600', t('#8a6440', 0.8), 0.14);
        for (const [i, color] of ['#d8322a', '#f0b53c', '#3f7fd0', '#3f9a5c'].entries()) {
          const side = i % 2 ? -1 : 1;
          area(g, `M0 ${-3.4 + i * 0.52}h${side * 1.2}l${side * 0.26} .17l${side * -0.26} .17H0Z`, t(color, 1));
        }
      }, { reach: 2, shade: 0.5 });
      brush.scatter(40, [5, 40], (bearing, distance) => brush.sprite(bearing, distance, rock(brush.between(0.2, 0.8), '#4a4246'), { reach: 1, shade: 0.3 }), { from: 10, to: 170 });
    },
  };
};

export const SOUTH = {
  'sydney-harbour': sydney,
  uluru,
  'milford-sound': milford,
  'rapa-nui-moai': easterIsland,
  'great-barrier-reef': reef,
  'antarctic-peninsula': penguinBay,
  'mount-erebus': rossIsland,
};
