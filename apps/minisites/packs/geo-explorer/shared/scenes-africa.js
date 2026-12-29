import { blocks, grass, peak, range, soil } from './ground.js';
import { clamp, css, fbm, mix, noise, polar, rgb, smooth } from './paint-kit.js';
import {
  acacia, area, baobab, bird, block, bush, camel, elephant, fern, flamingo, giraffe, grazer, leaves, lemur, line, oval,
  palm, penguin, person, rock, sailboat, tuft, turned, zebra,
} from './props.js';

/** A cloud of spray or steam. */
export function mist(brush, bearing, distance, up, wide, high, strength = 0.5, color = '#ffffff') {
  // One long, thin puff looks like a scratch in the sky, so long bands are made of several soft ones.
  const count = wide / high > 9.5 ? 7 : 1;
  brush.sprite(bearing, distance, (g, t, random) => {
    for (let i = 0; i < count; i++) {
      const along = count === 1 ? 0 : (i / (count - 1)) * 1.3 - 0.65 + (random() - 0.5) * 0.24;
      const [w, h] = count === 1 ? [wide, high] : [wide * (0.26 + random() * 0.22), high * (2.3 - Math.abs(along) * 1.7) * (0.7 + random() * 0.5)];
      const thick = count === 1 ? strength : strength * 0.55;
      g.save();
      g.translate(along * wide, -up + (count === 1 ? 0 : (random() - 0.5) * high * 1.5));
      g.scale(w, h);
      const puff = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      puff.addColorStop(0, t(color, 1, thick));
      puff.addColorStop(0.45, t(color, 1, thick * 0.55));
      puff.addColorStop(1, t(color, 1, 0));
      g.fillStyle = puff;
      g.fillRect(-1, -1, 2, 2);
      g.restore();
    }
  }, { reach: count === 1 ? wide : wide * 1.2 });
}

/** A rainbow is always centered right opposite the sun. */
export function rainbow(brush, strength = 0.4) {
  brush.add(0.6, () => {
    const [bearing, up] = brush.light.sunAt;
    const degree = brush.width / 360;
    const [cx, cy] = [brush.px(bearing + 180), brush.py(-up)];
    brush.wrap(cx - 46 * degree, cx + 46 * degree, (g) => {
      g.beginPath();
      g.rect(cx - 60 * degree, 0, 120 * degree, brush.py(-16));
      g.clip();
      const bands = ['#7a4fd0', '#3f6fe0', '#38b0d8', '#4fc06a', '#f3e04c', '#f39a3a', '#e5484a'];
      for (const [i, color] of bands.entries()) {
        g.beginPath();
        g.arc(cx, cy, (40.4 + i * 0.42) * degree, 0, 7);
        g.strokeStyle = css(rgb(color), strength);
        g.lineWidth = 0.55 * degree;
        g.stroke();
      }
    });
  });
}

const pyramid = (x, y, [px, py], half, height) => {
  const out = Math.max(Math.abs(x - px), Math.abs(y - py)) / half;
  return out >= 1 ? 0 : height * (1 - out);
};

const giza = () => {
  const [menkaure, khafre, khufu] = [polar(318, 400), polar(352, 600), polar(28, 900)];
  const queens = [polar(296, 360), polar(289, 370), polar(303, 352)];
  const dunes = (x, y) => (fbm(x * 0.006, y * 0.006, 4) - 0.5) * 14 * smooth(25, 260, Math.hypot(x, y)) + (noise(x * 0.09, y * 0.05) - 0.5) * 0.35;
  return {
    sun: [236, 36],
    sky: { top: '#2f79c9', middle: '#86b8e4', low: '#f0dfc0', cover: 0.18, glow: '#ffe9b8' },
    air: { haze: '#ecd9b6', view: 5200, warmth: '#ffedc8', shadow: '#7c6f86' },
    eye: 7,
    land: {
      far: 16_000,
      detail: 1.0085,
      height(x, y) {
        let z = dunes(x, y);
        z = Math.max(z, pyramid(x, y, menkaure, 62, 74), pyramid(x, y, khafre, 118, 148), pyramid(x, y, khufu, 124, 150));
        for (const queen of queens) z = Math.max(z, pyramid(x, y, queen, 20, 22));
        return z;
      },
      color(ink, s) {
        for (const [spot, half, high, row] of [[menkaure, 62, 74, 1.7], [khafre, 118, 148, 2.2], [khufu, 124, 150, 2.4]]) {
          const [dx, dy] = [s.x - spot[0], s.y - spot[1]];
          if (Math.max(Math.abs(dx), Math.abs(dy)) > half || s.steep < 0.12) continue;
          const along = Math.abs(dx) > Math.abs(dy) ? s.y : s.x;
          ink.set('#d3ad6c').mix('#b98f55', noise(s.x * 0.06, s.z * 0.1));
          blocks(ink, along, s.z, row, row * 1.9, 0.26);
          // The second pyramid still wears some of its smooth white coat at the top.
          if (spot === khafre && s.z > high * 0.76 + noise(along * 0.1, 3) * 7) ink.set('#e9d9b4').light(0.95 + noise(along * 0.3, s.z * 0.3) * 0.1);
          return;
        }
        soil(ink, s, ['#dcbb7e', '#cda566', '#efd8a4'], 0.03);
        ink.light(0.95 + Math.sin((s.x * 0.7 + s.y * 0.4 + noise(s.x * 0.2, s.y * 0.2) * 9) * 1.6) * 0.06 * clamp(1 - s.d / 70));
        if (s.steep > 0.12) blocks(ink, s.x + s.y, s.z, 1.4, 2.4);
      },
    },
    landmarks(brush) {
      for (let i = 0; i < 90; i++) {
        // Hazy Cairo, on the far side of the plateau.
        const bearing = brush.between(48, 118);
        const h = brush.between(10, 48);
        brush.sprite(bearing, brush.between(1900, 2900), (g, t) => {
          block(g, -h * 0.4, -h, h * 0.8, h + 9, t(brush.pick(['#c9b596', '#b8a68c', '#d8c5a4']), 0.6));
          for (let j = 1; j < 6; j++) block(g, -h * 0.3, -h + j * h * 0.15, h * 0.6, h * 0.05, t('#8d8272', 0.4));
        }, { z: -4 });
      }
      brush.sprite(76, 118, (g, t) => {
        // The Great Sphinx, from its left side: paws, long body and a king's head.
        area(g, 'M-24 4L-24-3Q-10-4.500 3-3.600L4-9Q3-12 6-14.500L6-9L10-3L26-2.600L27 0L27 4Z', t('#b98f55', 0.4));
        area(g, 'M-26 0L-25-7Q-22-10-16-9.500Q-4-10 3-10.500L5-12L10-9L11-3L26-3L27 0Z', t('#d3ad6c', 0.9));
        area(g, 'M1-9L3.500-17Q5-20.500 9-20.300Q13-20 14-17L16-9.500Q13-7.500 10-8L4-7.500Z', t('#cfa866', 0.8));
        area(g, 'M6.500-18Q9-19.500 12-18L12.300-12Q10.500-9.800 8.500-10Z', t('#e3c288', 1.05));
        for (let i = 0; i < 6; i++) line(g, `M${2.4 + i * 0.35}-${10.500 + i * 1.3}L5.800-${10.8 + i * 1.3}`, t('#8f6b3c', 0.5), 0.3);
        line(g, 'M8.200-16.200h1.200M10.600-16.200h1.100M9.200-12.300h2', t('#6d5030', 0.3), 0.35);
        for (let i = 0; i < 5; i++) line(g, `M-24-${2 + i * 1.4}Q-8-${3.4 + i * 1.4} 8-${2 + i * 1.3}`, t('#9f7844', 0.5, 0.7), 0.3);
        area(g, 'M12-3Q18-5 26-3L27 0L12 0Z', t('#dfbd80', 1));
      }, { reach: 30, z: 0 });
      const riders = ['#3f6fa8', '#e9e2d2', '#a8433a', '#4d8a63'];
      for (let i = 0; i < 4; i++) brush.sprite(338 + i * 4.6, 62 + i * 3, camel(2.4, riders[i]), { reach: 3, shade: 1.5, flip: true });
      brush.sprite(24, 17, camel(2.5, '#e9e2d2'), { reach: 4, shade: 1.7 });
      brush.sprite(33, 15, person('#dfe6ee', { hat: '#f2efe8' }), { reach: 2, shade: 0.5 });
      for (const bearing of [100, 106, 113]) brush.sprite(bearing, 60 + bearing / 9, palm(9), { reach: 6, shade: 2 });
      brush.scatter(46, [6, 90], (bearing, distance) => brush.sprite(bearing, distance, rock(brush.between(0.25, 1.1), '#c39c5f'), { reach: 1, shade: 0.4 }));
      // Another small ruin and its fallen blocks behind you.
      brush.scatter(20, [24, 50], (bearing, distance, x, y) => brush.box(x, y, brush.between(1.4, 2.8), brush.between(1.2, 2), -0.4, brush.between(0.8, 1.7), '#cda566', { turn: brush.between(0, 90) }), { from: 160, to: 230 });
    },
  };
};

const serengeti = () => {
  const pond = polar(118, 62);
  const kopje = polar(252, 120);
  return {
    sun: [286, 17],
    sky: { top: '#3a78bd', middle: '#9fc3dc', low: '#fbdca4', glow: '#ffcf7a', cover: 0.42, cloud: '#fff3e0', cloudShade: '#b99fa6' },
    air: { haze: '#f2d5a2', view: 6500, warmth: '#ffd999', shadow: '#6b5f86' },
    eye: 3,
    land: {
      water: -1.1,
      shallows: 0.6,
      height(x, y) {
        const d = Math.hypot(x, y);
        const plain = (fbm(x * 0.008, y * 0.008, 3) - 0.5) * 5 * smooth(10, 200, d) + (noise(x * 0.4, y * 0.4) - 0.5) * 0.12;
        const boulders = peak(x, y, kopje, 34, 15, 0.7) * (0.45 + noise(x * 0.14, y * 0.14) * 0.9);
        return Math.max(-0.6, plain) - 2.4 * smooth(26, 14, Math.hypot(x - pond[0], (y - pond[1]) * 1.3)) + boulders + range(x, y, { near: 5000, full: 9000, height: 620, size: 3600, sharp: 1.2 });
      },
      color(ink, s) {
        if (Math.hypot(s.x - kopje[0], s.y - kopje[1]) < 36 && (s.steep > 0.07 || s.z > 2.500)) {
          soil(ink, s, ['#a98d76', '#8a705e', '#c9ae94'], 0.2);
          return;
        }
        soil(ink, s, ['#c9a550', '#a98b3f', '#e3c878'], 0.05);
        ink.mix('#8b9a48', smooth(0.5, 0.75, fbm(s.x * 0.012 + 9, s.y * 0.012, 3)) * 0.6);
        ink.mix('#8f6d45', smooth(-0.62, -1.1, s.z) * 0.9);
      },
    },
    water: { deep: '#5d6f6a', shallow: '#94835c', ripple: 0.5, foam: 0 },
    landmarks(brush) {
      brush.scatter(70, [55, 1500], (bearing, distance) => brush.sprite(bearing, distance, acacia(brush.between(6, 10)), { reach: 10, shade: 4 }));
      brush.sprite(20, 30, acacia(9), { reach: 10, shade: 5 });
      brush.sprite(38, 48, giraffe(5.2), { reach: 4, shade: 1.6 });
      brush.sprite(46, 60, giraffe(4.6), { reach: 4, shade: 1.6, flip: true });
      brush.sprite(43, 56, giraffe(3), { reach: 3, shade: 1.2 });
      for (const [bearing, distance, h, isBaby] of [[336, 44, 3.2, false], [343, 47, 2.8, false], [329.5, 41, 1.4, true], [351, 52, 3, false]]) brush.sprite(bearing, distance, elephant(h, isBaby), { reach: 4, shade: h * 0.6 });
      brush.scatter(26, [70, 170], (bearing, distance) => brush.sprite(bearing, distance, zebra(1.4), { reach: 2, shade: 0.8, flip: brush.random() < 0.5 }), { from: 76, to: 108 });
      for (const [bearing, distance, flip] of [[86, 25, false], [90.5, 28, true], [95, 24, false], [99, 31, true]]) brush.sprite(bearing, distance, zebra(1.4), { reach: 2, shade: 0.8, flip });
      brush.scatter(120, [130, 520], (bearing, distance) => brush.sprite(bearing, distance, grazer(1.35, 'wildebeest', '#5e5450'), { reach: 2, shade: 0.7, flip: brush.random() < 0.7 }), { from: 150, to: 236 });
      for (let i = 0; i < 9; i++) brush.sprite(109 + i * 2.1, 55 + (i % 3) * 4, flamingo(1.3), { reach: 1, z: -1.1, flip: i % 2 === 0, mirror: 0.35 });
      brush.scatter(330, [3.5, 40], (bearing, distance) => brush.sprite(bearing, distance, tuft(brush.between(0.4, 0.95), brush.pick(['#c2a04a', '#a88c3e', '#d9bd68'])), { reach: 1 }), { where: (x, y) => Math.hypot(x - pond[0], y - pond[1]) > 24 });
      for (let i = 0; i < 8; i++) brush.sprite(8 + i * 3, 400, bird(3), { z: 60 + Math.abs(i - 3) * 9 });
    },
  };
};

const victoriaFalls = () => {
  const [lip, back] = [5, 120];
  const edge = (x) => back + Math.sin(x * 0.012) * 12 + (noise(x * 0.05, 3) - 0.5) * 9;
  const rim = (x) => lip + (noise(x * 0.07, 8) - 0.5) * 6 + Math.abs(x) * 0.03;
  const dry = (x) => smooth(0.6, 0.68, noise(x * 0.018 + 4.4, 1.5));
  return {
    sun: [283, 27],
    sky: { top: '#3f86cf', middle: '#8fc0e6', low: '#dcebf2', cover: 0.46 },
    air: { haze: '#dfeaf0', view: 2600, shadow: '#54707c' },
    eye: 2,
    land: {
      far: 9000,
      height(x, y) {
        if (Math.abs(x) > 900) return 6 + noise(x * 0.05, y * 0.05) * 8;
        const [near, away] = [rim(x), edge(x)];
        if (y > near && y < away) return -100 + noise(x * 0.06, y * 0.06) * 12 + 60 * smooth(away - 9, away, y) * noise(x * 0.2, 5) - 0;
        if (y >= away) return dry(x) * 1.6 + (noise(x * 0.05, y * 0.05) - 0.5) + smooth(420, 700, y) * (8 + noise(x * 0.03, y * 0.03) * 12);
        return (noise(x * 0.3, y * 0.3) - 0.5) * 0.3 + smooth(30, 120, -y) * (3 + noise(x * 0.09, y * 0.09) * 7);
      },
      color(ink, s) {
        const [near, away] = [rim(s.x), edge(s.x)];
        if (s.y > near && s.y < away + 7 && s.z < 0.6) {
          // The curtain of water, with bare black rock between its strands.
          const strand = noise(s.x * 0.5, s.z * 0.018) * 0.55 + noise(s.x * 1.9, s.z * 0.06) * 0.45;
          ink.set('#5a4a40').mix('#7f8a52', noise(s.x * 0.3, s.z * 0.2) * 0.5);
          const falls = (1 - dry(s.x)) * smooth(0.18, 0.36, strand);
          ink.mix('#dfeef4', falls).mix('#ffffff', falls * smooth(0.45, 0.7, strand)).mix('#f4fafc', smooth(-55, -96, s.z) * 0.9);
          s.lit = Math.max(s.lit, 0.55 * falls);
          return;
        }
        if (s.y >= away && s.y < 560 && s.z < 1) {
          ink.set('#7fa0a0').mix('#a9c4c2', smooth(0.4, 0.7, noise(s.x * 0.04, s.y * 0.2))).mix('#ffffff', smooth(away + 26, away, s.y) * 0.6);
          s.lit = 0.7;
          return;
        }
        grass(ink, s, ['#4f8a3a', '#336b30', '#7ba84c']);
        if (s.y > 0 && s.y < near) ink.mix('#6b5b45', smooth(0.45, 0.7, noise(s.x * 0.5, s.y * 0.5)) * 0.7);
        // A worn path along the edge.
        ink.mix('#a08d76', smooth(1.7, 0.8, Math.abs(s.y + 0.4 + Math.sin(s.x * 0.1) * 1.4) + noise(s.x * 1.3, s.y * 1.3) * 0.5) * 0.9);
      },
    },
    covers: [40],
    landmarks(brush) {
      brush.scatter(170, [600, 1500], (bearing, distance) => brush.sprite(bearing, distance, bush(brush.between(16, 34), brush.pick(['#3f7a38', '#58893d', '#2f6334'])), { reach: 30, z: 5 }), { from: -52, to: 52 });
      for (let x = -520; x <= 560; x += 90) mist(brush, Math.atan2(x, 104) / (Math.PI / 180), Math.hypot(x, 104), -70, 62, 48, 0.62);
      for (const [bearing, up, wide] of [[-30, 20, 60], [8, 42, 74], [40, 26, 66], [62, 40, 90]]) mist(brush, bearing, 118 / Math.max(0.45, Math.cos(bearing * 0.01745)), up, wide, 52, 0.33);
      brush.scatter(120, [24, 90], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.4 ? palm(brush.between(8, 13)) : bush(brush.between(5, 11), '#3d7a3a'), { reach: 9, shade: 2 }), { from: 118, to: 242 });
      brush.scatter(120, [3.6, 13], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.5 ? fern(brush.between(0.4, 0.8)) : tuft(brush.between(0.3, 0.6), '#5d9443'), { reach: 1.2 }), { from: 70, to: 290 });
      brush.scatter(34, [6, 11], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.5 ? fern(0.7) : rock(0.8, '#6d6258'), { reach: 1.2 }), { from: -62, to: 62 });
      for (const [bearing, coat] of [[-47, '#e8b23f'], [-41, '#3f8fd0']]) brush.sprite(bearing, 9.5, person(coat), { reach: 1, shade: 0.4 });
      rainbow(brush, 0.42);
    },
  };
};

const baobabs = () => {
  const pond = polar(128, 34);
  return {
    sun: [279, 9],
    sky: { top: '#35539a', middle: '#c78aa0', low: '#ffc27a', glow: '#ffb35a', cover: 0.4, cloud: '#ffd3a8', cloudShade: '#93698f' },
    air: { haze: '#f7bd80', view: 4200, warmth: '#ffc688', shadow: '#6a4c78', ambient: 0.5 },
    land: {
      water: -0.55,
      shallows: 0.5,
      height(x, y) {
        const road = smooth(5.5, 3.2, Math.abs(x + Math.sin(y * 0.02) * 2));
        return (fbm(x * 0.03, y * 0.03, 3) - 0.42) * 1.2 * (1 - road) * smooth(3, 14, Math.hypot(x, y)) - road * 0.12 - 1.9 * smooth(17, 8, Math.hypot(x - pond[0], (y - pond[1]) * 0.8)) + range(x, y, { near: 7000, full: 12000, height: 260, size: 4000 });
      },
      color(ink, s) {
        const road = smooth(5.5, 3.4, Math.abs(s.x + Math.sin(s.y * 0.02) * 2) + (noise(s.x, s.y) - 0.5));
        soil(ink, s, ['#a88a48', '#82803f', '#c9ab62'], 0.07);
        if (road > 0) {
          const rut = Math.abs(Math.abs(s.x + Math.sin(s.y * 0.02) * 2) - 1.15);
          const earth = 0.92 + noise(s.x * 4, s.y * 4) * 0.16 - smooth(0.4, 0.1, rut) * 0.12;
          ink.mix(rgb('#c9743f').map((part) => part * earth), road);
        }
        ink.mix('#6e4a34', smooth(-0.2, -0.5, s.z) * (1 - road));
      },
    },
    water: { deep: '#3b4660', shallow: '#7b6f66', ripple: 0.25, foam: 0, still: 0.3 },
    landmarks(brush) {
      const giants = [[12, 46, 24], [347, 52, 26], [16.500, 78, 25], [345, 92, 24], [7.5, 122, 26], [352, 150, 25], [5, 205, 25], [355, 260, 26], [171, 42, 25], [194, 55, 24], [175, 84, 26], [187, 118, 25], [177, 190, 25], [60, 70, 23], [300, 96, 24], [92, 130, 25], [236, 88, 25]];
      for (const [bearing, distance, h] of giants) brush.sprite(bearing, distance, baobab(h), { reach: 10, shade: h * 0.18 });
      brush.scatter(60, [160, 900], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.4 ? baobab(brush.between(15, 24)) : bush(brush.between(5, 12), '#5f7a3a'), { reach: 10 }));
      brush.sprite(28, 13, lemur(0.62), { reach: 1, shade: 0.25 });
      brush.sprite(31.500, 14.500, lemur(0.5), { reach: 1, shade: 0.2, flip: true });
      brush.sprite(2, 38, (g, t, random) => {
        // An ox cart on its way home.
        g.save();
        g.translate(2.1, 0);
        grazer(1.45, 'cow', '#a06a48')(g, t, random);
        g.restore();
        block(g, -2.6, -1.25, 2.4, 0.4, t('#7a5535', 0.7));
        line(g, 'M-.2-1L1.700-1.150', t('#7a5535', 0.7), 0.1);
        g.strokeStyle = t('#5b3d27', 0.5);
        g.lineWidth = 0.12;
        g.beginPath();
        g.arc(-1.4, -0.68, 0.64, 0, 7);
        for (let i = 0; i < 6; i++) {
          g.moveTo(-1.4, -0.68);
          g.lineTo(-1.4 + Math.cos(i * 1.05) * 0.64, -0.68 + Math.sin(i * 1.05) * 0.64);
        }
        g.stroke();
        g.translate(-1.2, -1.2);
        person('#4d8a9a', { h: 1.4, hat: '#e2c98c' })(g, t);
      }, { reach: 4, shade: 2 });
      for (const [bearing, distance] of [[118, 26], [124, 25], [131, 27], [137, 26], [122, 30], [134, 31]]) {
        brush.sprite(bearing, distance, (g, t) => {
          for (const [x, y] of [[-0.8, 0], [0, 0.12], [0.8, -0.04]]) oval(g, x, y, 0.42, 0.05, t('#5f8a48', 0.9));
          area(g, 'M-.18-.02Q-.24-.24-.06-.16Q0-.36.06-.16Q.24-.24.18-.02Z', t('#f6e6f2', 1));
        }, { reach: 2, z: -0.55 });
      }
      brush.scatter(170, [4.5, 30], (bearing, distance) => brush.sprite(bearing, distance, tuft(brush.between(0.3, 0.7), brush.pick(['#a88f45', '#8a8a42', '#c4a85c'])), { reach: 1 }), { where: (x, y) => Math.abs(x) > 6 && Math.hypot(x - pond[0], y - pond[1]) > 15 });
      for (let i = 0; i < 6; i++) brush.sprite(318 + i * 3, 260, bird(2.4, '#4a3a4e'), { z: 48 + (i % 3) * 8 });
    },
  };
};

const tableMountain = () => {
  const table = polar(184, 5600);
  const devil = polar(163, 5500);
  const lion = polar(207, 4900);
  const signal = polar(214, 4300);
  return {
    sun: [330, 48],
    sky: { top: '#1f6ec4', middle: '#6fb0e6', low: '#d3e8f3', cover: 0.24 },
    air: { haze: '#cbe0ec', view: 15_000, shadow: '#55719a' },
    eye: 2.4,
    land: {
      water: -0.6,
      shallows: 2.6,
      height(x, y) {
        const d = Math.hypot(x, y);
        const shore = 11 + (noise(x * 0.05, 4) - 0.5) * 6 + Math.abs(x) * 0.05;
        // The sea starts south of the beach and ends at the city.
        let z = y > -shore ? (noise(x * 0.16, y * 0.16) - 0.3) * smooth(4, 26, y + 8) * 5 : (-y - shore) * -0.09;
        if (y < 0 && d > 3300 && Math.abs(x - table[0]) < 5200) z = mix(-6, 14 + (d - 3500) * 0.05, smooth(3300, 3600, d + (noise(x * 0.002, 2) - 0.5) * 700) * smooth(0, -1500, y));
        const across = (x - table[0]) / 1750;
        const deep = (y - table[1]) / 900;
        const rough = (fbm(x * 0.0035, y * 0.0035, 5) - 0.5) * 0.3 + Math.sin(x * 0.012) * 0.035;
        const block = smooth(1.12, 0.94, Math.max(Math.abs(across) + rough * 0.6, Math.abs(deep) + rough));
        const apron = smooth(1.75, 0.9, Math.hypot(across, deep * 0.8) + rough * 0.6);
        if (d > 3400) {
          z += apron * 430 + block * 600 + (block > 0.96 ? noise(x * 0.004, y * 0.004) * 22 : 0);
          z += peak(x, y, devil, 1150, 760, 1.15) * (1 + rough) + peak(x, y, lion, 760, 640, 1.2) * (1 + rough * 0.6) + peak(x, y, signal, 800, 250, 0.9);
        }
        if (y > 60) z += smooth(60, 500, y) * 9;
        return z;
      },
      color(ink, s) {
        if (s.d < 3300) {
          soil(ink, s, ['#ead9ae', '#dcc592', '#f7ecca'], 0.1);
          ink.mix('#7d9a55', smooth(6, 20, s.y) * smooth(0.36, 0.6, noise(s.x * 0.12, s.y * 0.12)));
          return;
        }
        if (s.z < 150) ink.set('#6f8a55').mix('#b9b39c', smooth(0.4, 0.6, noise(s.x * 0.02, s.y * 0.02)));
        else ink.set('#6f8452').mix('#51704a', noise(s.x * 0.006, s.y * 0.006)).mix('#93866f', smooth(300, 460, s.z + noise(s.x * 0.01, 2) * 160));
        const bare = Math.max(smooth(0.3, 0.5, s.steep), smooth(430, 560, s.z + noise(s.x * 0.012, s.z * 0.012) * 90 - 45));
        if (bare > 0) {
          const [r, g, b] = [ink.r, ink.g, ink.b];
          ink.set('#a3937f').mix('#6e6660', smooth(0.45, 0.75, noise(s.x * 0.022, s.z * 0.002))).light(0.86 + noise(s.x * 0.004, s.z * 0.035) * 0.28);
          ink.mix('#72805a', smooth(0.14, 0.06, s.steep) * 0.8).mix([r, g, b], 1 - bare);
        }
      },
    },
    water: { deep: '#1d5f86', shallow: '#5fb7b6', ripple: 1, foam: 0.9 },
    landmarks(brush) {
      for (let i = 0; i < 260; i++) {
        const bearing = brush.between(160, 211);
        const h = brush.between(14, 40) + (Math.abs(bearing - 183) < 7 ? brush.between(10, 95) : 0);
        const w = brush.between(16, 34);
        const color = brush.pick(['#e9e2d6', '#cfd6db', '#d9c8b0', '#b9c6d2', '#f3efe6']);
        brush.sprite(bearing, brush.between(3500, 3950), (g, t) => {
          block(g, -w / 2, -h, w, h + 14, t(color, 0.95));
          block(g, w * 0.18, -h, w * 0.32, h + 14, t(color, 0.3));
          for (let y = 5; y < h - 3; y += 7) block(g, -w * 0.4, -h + y, w * 0.55, 2.6, t('#5f7f99', 0.6));
        }, { z: 12 });
      }
      // The famous "tablecloth": cloud that pours over the flat top.
      for (let i = 0; i < 34; i++) mist(brush, brush.between(170.500, 197), 4650, 985 - (i % 4) * 42, brush.between(170, 420), brush.between(45, 85), 0.85);
      for (const [bearing, distance, color] of [[150, 380, '#ffffff'], [172, 620, '#e8663c'], [222, 420, '#ffffff'], [240, 700, '#ffd35c']]) brush.sprite(bearing, distance, sailboat(13, color), { reach: 8, z: -0.6, mirror: 0.4 });
      for (const [bearing, distance, w] of [[138, 11, 2.6], [144, 13, 3.4], [150, 17, 3], [222, 12, 2.6], [231, 16, 4]]) brush.sprite(bearing, distance, rock(w, '#a29a8d'), { reach: 4, shade: 1.6 });
      for (const [bearing, distance, h] of [[158, 8.5, 0.62], [161.500, 9.4, 0.6], [165, 8, 0.64], [169, 10.4, 0.58], [214, 8.8, 0.62], [217.500, 8.2, 0.6], [150, 12.6, 0.6], [205, 9.6, 0.42]]) brush.sprite(bearing, distance, penguin(h, h < 0.5), { reach: 0.6, shade: 0.2, flip: bearing > 180 });
      brush.scatter(90, [4, 26], (bearing, distance) => brush.sprite(bearing, distance, brush.random() < 0.45
        ? (g, t, random) => {
          // A king protea, South Africa's national flower.
          bush(0.75, '#6c8a55')(g, t, random);
          for (let i = 0; i < 11; i++) area(g, `M0-.5Q${(i / 10 - 0.5) * 0.5}-.7 ${(i / 10 - 0.5) * 0.5}-${0.92 - Math.abs(i - 5) * 0.03}Q${(i / 10 - 0.5) * 0.2}-.7 0-.5Z`, t(i % 2 ? '#e88a9a' : '#d2607a', 1));
          leaves(g, t, random, 0, -0.68, 0.1, 0.09, '#fbe3dc', { count: 14 });
        }
        : tuft(brush.between(0.4, 0.8), brush.pick(['#8a9d58', '#b5a968'])), { reach: 1 }), { from: 280, to: 440 });
      brush.sprite(20, 24, (g, t, random) => {
        bush(3, '#6f8f52', '#f0c24a')(g, t, random);
      }, { reach: 3 });
      for (let i = 0; i < 7; i++) brush.sprite(188 + i * 5, 90, bird(1.2, '#56616b'), { z: 13 + (i % 3) * 4 });
    },
  };
};

const djenne = () => ({
  sun: [98, 42],
  sky: { top: '#3d85cc', middle: '#9cc6e6', low: '#f1e2c6', cover: 0.12, glow: '#fff0c8' },
  air: { haze: '#ecd9b8', view: 3000, warmth: '#ffeac2', shadow: '#7a6684' },
  land: {
    height: (x, y) => (noise(x * 0.2, y * 0.2) - 0.5) * 0.14,
    color(ink, s) {
      soil(ink, s, ['#d6b485', '#c39d6c', '#e6cda2'], 0.12);
    },
  },
  landmarks(brush) {
    brush.facade(270, 62, { width: 98, height: 22, below: 1 }, (g, t) => {
      const [mud, dark, pale] = [t('#cf9f69', 0.95), t('#8d6238', 0.35), t('#e3ba85', 1.1)];
      block(g, -46, -4, 92, 5, t('#b98a57', 0.7));
      for (let i = 0; i < 92; i += 1.6) block(g, -46 + i, -4, 0.14, 4, t('#8d6238', 0.5));
      block(g, -40, -13.500, 80, 10.500, mud);
      // Buttresses with cone tops.
      for (let i = 0; i < 21; i++) {
        const x = -39.500 + i * 3.95;
        area(g, `M${x - 0.75}-3L${x - 0.62}-13.500L${x - 0.42}-15.400Q${x}-16.600 ${x + 0.42}-15.400L${x + 0.62}-13.500L${x + 0.75}-3Z`, pale);
        area(g, `M${x + 0.15}-3L${x + 0.18}-15.900L${x + 0.42}-15.400L${x + 0.62}-13.500L${x + 0.75}-3Z`, dark);
      }
      for (const [x, h] of [[-22, 17.500], [0, 20.500], [22, 17.500]]) {
        area(g, `M${x - 4.6}-3L${x - 3.7}-${h - 2}L${x - 2.6}-${h}L${x + 2.6}-${h}L${x + 3.7}-${h - 2}L${x + 4.6}-3Z`, mud);
        area(g, `M${x + 1.8}-3L${x + 1.6}-${h}L${x + 2.6}-${h}L${x + 3.7}-${h - 2}L${x + 4.6}-3Z`, dark);
        for (const side of [-2.4, 0, 2.4]) {
          area(g, `M${x + side - 0.75}-${h - 1}Q${x + side - 0.5}-${h + 0.8} ${x + side}-${h + 1.7}Q${x + side + 0.5}-${h + 0.8} ${x + side + 0.75}-${h - 1}Z`, pale);
          block(g, x + side - 0.42, -h + 3, 0.84, h - 7.5, t('#a97848', 0.4));
        }
        // An ostrich egg tops each tower.
        oval(g, x, -h - 1.95, 0.24, 0.32, t('#fbf6ea', 1.1));
      }
      // Bundles of palm sticks, used as a ladder when the walls are plastered afresh.
      for (let row = 0; row < 5; row++) {
        for (let i = 0; i < 40; i++) {
          const x = -39 + i * 2;
          const y = -5.500 - row * 2.1;
          const onTower = [-22, 0, 22].some((center) => Math.abs(x - center) < 3.6);
          if (!onTower && row > 3) continue;
          area(g, `M${x - 0.13} ${y}L${x + 0.13} ${y}L${x + 0.5} ${y + 0.5}L${x + 0.28} ${y + 0.5}Z`, t('#5d3f25', 0.3));
          oval(g, x, y, 0.17, 0.17, t('#7d5735', 0.8));
        }
      }
      for (const x of [-31, -11, 11, 31]) area(g, `M${x - 0.9}-3.500L${x - 0.9}-6.800Q${x}-8 ${x + 0.9}-6.800L${x + 0.9}-3.500Z`, t('#4a321e', 0.2));
    });
    // Flat-roofed mud houses all round the market square.
    for (let i = 0; i < 46; i++) {
      const bearing = -34 + i * 5.5;
      if (bearing > 225) break;
      const distance = brush.between(48, 76);
      const [x, y] = polar(bearing, distance);
      const h = brush.between(4.5, 8.5);
      brush.box(x, y, brush.between(6, 10), 7, 0, h, brush.pick(['#d3a672', '#c59361', '#dfb888']), {
        turn: bearing + 180,
        decorate(wall) {
          if (wall.length < 5.5) return;
          wall.box(0, wall.height - 0.4, wall.length, 0.4, '#e6c496');
          wall.arch(wall.length * 0.42, 0, 1.3, 2.4, '#5b3a22');
          for (const u of [0.14, 0.72]) wall.box(wall.length * u, wall.height * 0.5, 0.9, 1.1, '#3f6f78');
          for (let j = 1; j < 6; j++) wall.box((wall.length * j) / 6, wall.height - 1.1, 0.16, 0.2, '#6b482c');
        },
      });
    }
    const cloths = ['#d4483f', '#3f7fc0', '#f0b53c', '#3f9a72', '#8f5bb0', '#e87a3a'];
    brush.scatter(30, [15, 40], (bearing, distance) => {
      const color = brush.pick(cloths);
      brush.sprite(bearing, distance, (g, t) => {
        for (const x of [-1.5, 1.5]) block(g, x - 0.04, -2.2, 0.08, 2.2, t('#7a5535', 0.5));
        block(g, -1.5, -0.75, 3, 0.75, t('#a4744a', 0.4));
        for (let i = 0; i < 9; i++) oval(g, -1.3 + i * 0.32, -0.85, 0.17, 0.17, t(['#e8a03a', '#c8452f', '#6f9a3f', '#f3e2b0'][i % 4], 1));
        area(g, 'M-1.900-2.050L-1.500-2.500L1.500-2.500L1.900-2.050Q1.500-1.900 1.100-2.050T.4-2.050T-.4-2.050T-1.100-2.050T-1.900-2.050Z', t(color, 1));
      }, { reach: 2.5, shade: 1.7, z: 0 });
    });
    brush.scatter(58, [9, 44], (bearing, distance) => {
      const cloth = brush.pick([...cloths, '#f3efe6', '#f3efe6']);
      const basket = brush.random() < 0.4;
      brush.sprite(bearing, distance, (g, t) => {
        area(g, 'M-.24 0L-.2-1.300Q0-1.480.2-1.300L.24 0Z', t(cloth, 0.9));
        area(g, 'M.05 0L.06-1.400L.2-1.300L.24 0Z', t(cloth, 0.3));
        oval(g, 0, -1.56, 0.11, 0.14, t('#5b3826', 0.8));
        area(g, 'M-.13-1.580Q-.12-1.760 0-1.760Q.12-1.760.13-1.580Q0-1.660-.13-1.580Z', t(basket ? cloth : '#f0ece2', 1));
        if (basket) area(g, 'M-.3-1.920Q0-1.980.3-1.920Q.24-1.720 0-1.720Q-.24-1.720-.3-1.920Z', t('#c79a55', 1));
      }, { reach: 1, shade: 0.35 });
    });
    for (const [bearing, distance] of [[238, 26], [243, 31], [305, 28], [10, 30]]) brush.sprite(bearing, distance, grazer(0.75, 'cow', '#c9b59a'), { reach: 1.4, shade: 0.5 });
    for (const [bearing, distance, h] of [[234, 50, 13], [310, 48, 12], [60, 44, 12], [150, 46, 13]]) brush.sprite(bearing, distance, palm(h), { reach: 7, shade: 2 });
    brush.sprite(330, 12, (g, t) => {
      for (const x of [-0.7, 0.1, 0.8]) turned(g, t, x, 0, [[0.12, 0], [0.34, 0.2], [0.34, 0.42], [0.13, 0.62], [0.18, 0.7]], '#b0623c');
    }, { reach: 2, shade: 1 });
  },
});

export const AFRICA = {
  'giza-pyramids': giza,
  'serengeti-savanna': serengeti,
  'victoria-falls': victoriaFalls,
  'avenue-of-the-baobabs': baobabs,
  'table-mountain': tableMountain,
  'djenne-mosque': djenne,
};
