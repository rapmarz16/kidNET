/**
 * Plants, animals, people and boats. Each is drawn in meters with its foot at 0, 0 and up as minus y.
 * `t(color, light)` turns a color into what it looks like from here, through the air of the scene.
 */
import { clamp } from './paint-kit.js';

const TURN = Math.PI * 2;

export function area(g, d, color) {
  g.fillStyle = color;
  g.fill(new Path2D(d));
}

export function line(g, d, color, width) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke(new Path2D(d));
}

export function oval(g, x, y, rx, ry, color, turn = 0) {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, rx, ry, turn, 0, TURN);
  g.fill();
}

export function block(g, x, y, w, h, color) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

/** A round body with light from its left, for domes, towers and pots. `profile` goes `[radius, height]` upwards. */
export function turned(g, t, x, y, profile, color, { sunny = 1.15, shady = 0.25, flip = false } = {}) {
  const widest = Math.max(...profile.map(([r]) => r));
  const fill = g.createLinearGradient(x - widest, 0, x + widest, 0);
  const ends = flip ? [shady, sunny] : [sunny, shady];
  fill.addColorStop(0, t(color, ends[0] * 0.8));
  fill.addColorStop(flip ? 0.7 : 0.3, t(color, sunny));
  fill.addColorStop(1, t(color, ends[1]));
  g.fillStyle = fill;
  g.beginPath();
  for (const [r, up] of profile) g.lineTo(x - r, y - up);
  for (const [r, up] of [...profile].reverse()) g.lineTo(x + r, y - up);
  g.closePath();
  g.fill();
}

/** Leaves: many overlapping dabs, dark below and light above. */
export function leaves(g, t, random, x, y, rx, ry, color, { count = 46, dab = 0.24, from = 0.15, to = 1.15 } = {}) {
  oval(g, x, y, rx * 0.86, ry * 0.86, t(color, from));
  const size = Math.min(rx, ry) * dab;
  for (let i = 0; i < count; i++) {
    const level = i / count;
    const turn = random() * TURN;
    const out = Math.sqrt(random()) * 0.92;
    const [dx, dy] = [Math.cos(turn) * out, Math.sin(turn) * out];
    const lit = clamp(0.5 - dy * 0.5 - dx * 0.18 + (random() - 0.5) * 0.3) * (0.55 + level * 0.45);
    oval(g, x + dx * rx, y + dy * ry, size * (0.7 + random() * 0.8), size * (0.5 + random() * 0.6), t(color, from + (to - from) * lit), random() * 3);
  }
}

// --- Plants ------------------------------------------------------------------------------

export const conifer = (h, color = '#2f5d3a', snow = 0) => (g, t, random) => {
  block(g, -h * 0.018, -h * 0.14, h * 0.036, h * 0.14, t('#5b4330', 0.4));
  const rows = 9;
  for (let i = 0; i < rows; i++) {
    const low = -h * (0.08 + (i / rows) * 0.82);
    const w = h * 0.19 * (1 - i / rows) ** 0.85 + h * 0.018;
    const tall = h * 0.19;
    const wobble = (random() - 0.5) * w * 0.25;
    area(g, `M${-w} ${low}L${-w * 0.55} ${low - tall * 0.32}L${wobble} ${low - tall}L${w * 0.55} ${low - tall * 0.3}L${w} ${low}L${w * 0.45} ${low - tall * 0.06}L${w * 0.1} ${low + tall * 0.06}L${-w * 0.45} ${low - tall * 0.05}Z`, t(color, 0.22 + i * 0.03));
    area(g, `M${-w} ${low}L${-w * 0.55} ${low - tall * 0.32}L${wobble} ${low - tall}L${-w * 0.08} ${low - tall * 0.12}Z`, t(color, 0.75 + i * 0.03));
    if (snow > random()) area(g, `M${-w * 0.85} ${low - tall * 0.08}L${wobble} ${low - tall}L${w * 0.5} ${low - tall * 0.24}L${-w * 0.1} ${low - tall * 0.42}Z`, t('#f4f8fc', 0.9));
  }
};

export const broadleaf = (h, color = '#4d7f38', trunk = '#6a4f38') => (g, t, random) => {
  area(g, `M${-h * 0.04} 0Q${-h * 0.02} ${-h * 0.25} ${-h * 0.09} ${-h * 0.55}L${h * 0.09} ${-h * 0.55}Q${h * 0.02} ${-h * 0.25} ${h * 0.045} 0Z`, t(trunk, 0.5));
  leaves(g, t, random, -h * 0.17, -h * 0.55, h * 0.21, h * 0.17, color, { count: 26 });
  leaves(g, t, random, h * 0.18, -h * 0.57, h * 0.21, h * 0.17, color, { count: 26 });
  leaves(g, t, random, 0, -h * 0.72, h * 0.3, h * 0.26, color, { count: 60 });
};

export const cypress = (h, color = '#2f5232') => (g, t, random) => {
  block(g, -h * 0.015, -h * 0.08, h * 0.03, h * 0.08, t('#5b4330', 0.4));
  leaves(g, t, random, 0, -h * 0.5, h * 0.085, h * 0.46, color, { count: 70, dab: 0.5 });
};

export const palm = (h, color = '#4c8a3c', lean = 0.12) => (g, t, random) => {
  const [tx, ty] = [h * lean, -h * 0.86];
  area(g, `M${-h * 0.03} 0Q${tx * 0.15 - h * 0.012} ${ty * 0.5} ${tx - h * 0.014} ${ty}L${tx + h * 0.014} ${ty}Q${tx * 0.15 + h * 0.022} ${ty * 0.5} ${h * 0.03} 0Z`, t('#8b7358', 0.6));
  for (let i = 1; i < 14; i++) {
    const y = (ty * i) / 14;
    const x = tx * (i / 14) ** 1.8;
    line(g, `M${x - h * 0.02} ${y}q${h * 0.02} ${h * 0.012} ${h * 0.04} 0`, t('#5f4a36', 0.5), h * 0.004);
  }
  const fronds = 13;
  for (let i = 0; i < fronds; i++) {
    const turn = (i / fronds) * TURN + random() * 0.25;
    const reach = h * (0.27 + random() * 0.07);
    const [ex, ey] = [tx + Math.cos(turn) * reach, ty + Math.sin(turn) * reach * 0.45 + reach * 0.36];
    const [mx, my] = [tx + Math.cos(turn) * reach * 0.6, ty + Math.sin(turn) * reach * 0.35 - reach * 0.36];
    const lit = 0.5 - Math.sin(turn) * 0.4;
    area(g, `M${tx} ${ty}Q${mx} ${my - h * 0.03} ${ex} ${ey}Q${mx} ${my + h * 0.05} ${tx} ${ty}Z`, t(color, lit));
    for (let j = 2; j < 9; j++) {
      const s = j / 9;
      const bx = (1 - s) ** 2 * tx + 2 * s * (1 - s) * mx + s * s * ex;
      const by = (1 - s) ** 2 * ty + 2 * s * (1 - s) * my + s * s * ey;
      line(g, `M${bx} ${by}l${Math.cos(turn) * h * 0.02} ${h * 0.05 * (1.2 - s * 0.6)}`, t(color, lit * 0.9), h * 0.009);
    }
  }
  for (const x of [-0.02, 0.015, 0]) oval(g, tx + h * x, ty + h * 0.022, h * 0.015, h * 0.017, t('#6b4a2a', 0.6));
};

export const acacia = (h, color = '#6e7f36') => (g, t, random) => {
  const wood = t('#5b4632', 0.4);
  for (const [x, w] of [[-0.42, 0.03], [-0.12, 0.034], [0.2, 0.032], [0.46, 0.026]]) {
    line(g, `M0 0Q${h * 0.02} ${-h * 0.42} ${h * x * 0.5} ${-h * 0.62}T${h * x} ${-h * 0.86}`, wood, h * w);
  }
  for (const [x, y, w] of [[-0.42, 0.86, 0.34], [0.44, 0.85, 0.34], [0, 0.93, 0.46], [-0.15, 0.82, 0.3], [0.2, 0.8, 0.28]]) {
    leaves(g, t, random, h * x, -h * y, h * w, h * 0.075, color, { count: 42, dab: 0.5 });
  }
};

export const baobab = (h) => (g, t, random) => {
  const w = h * 0.105;
  const bark = g.createLinearGradient(-w, 0, w, 0);
  bark.addColorStop(0, t('#c9977a', 1.05));
  bark.addColorStop(0.35, t('#b98469', 0.9));
  bark.addColorStop(1, t('#7c4f42', 0.15));
  g.fillStyle = bark;
  g.fill(new Path2D(`M${-w * 1.35} 0Q${-w * 1.02} ${-h * 0.08} ${-w} ${-h * 0.3}Q${-w * 1.02} ${-h * 0.6} ${-w * 0.72} ${-h * 0.8}L${w * 0.72} ${-h * 0.8}Q${w * 1.02} ${-h * 0.6} ${w} ${-h * 0.3}Q${w * 1.02} ${-h * 0.08} ${w * 1.4} 0Z`));
  for (let i = 0; i < 26; i++) {
    const x = (random() * 1.7 - 0.85) * w;
    const y = -random() * h * 0.74;
    line(g, `M${x} ${y}q${(random() - 0.5) * w * 0.12} ${-h * 0.03} 0 ${-h * 0.07}`, t('#6d463a', 0.35, 0.45), h * 0.0035);
  }
  for (let i = 0; i < 11; i++) {
    const side = (i / 10) * 2 - 1;
    const [ex, ey] = [side * h * 0.27, -h * (0.99 - Math.abs(side) * 0.1 + random() * 0.03)];
    line(g, `M${side * w * 0.6} ${-h * 0.79}Q${side * h * 0.09} ${-h * 0.9} ${ex} ${ey}`, t('#94624f', 0.55), h * 0.014);
    line(g, `M${ex * 0.6} ${(ey - h * 0.79) / 2 - h * 0.05}l${side * h * 0.03} ${-h * 0.06}`, t('#94624f', 0.55), h * 0.007);
    leaves(g, t, random, ex, ey - h * 0.01, h * 0.055, h * 0.028, '#5d8a3c', { count: 12, dab: 0.5 });
    leaves(g, t, random, ex * 0.6, -h * 0.97, h * 0.045, h * 0.024, '#5d8a3c', { count: 10, dab: 0.5 });
  }
};

/** A tall rainforest tree with hanging vines. */
export const kapok = (h, color = '#2f6b33') => (g, t, random) => {
  area(g, `M${-h * 0.09} 0Q${-h * 0.025} ${-h * 0.09} ${-h * 0.024} ${-h * 0.7}L${h * 0.024} ${-h * 0.7}Q${h * 0.025} ${-h * 0.09} ${h * 0.09} 0L${h * 0.03} ${-h * 0.03}L0 0L${-h * 0.03} ${-h * 0.03}Z`, t('#80715c', 0.55));
  for (const [x, y, w, tall] of [[-0.24, 0.72, 0.2, 0.09], [0.25, 0.74, 0.21, 0.1], [0, 0.86, 0.28, 0.13], [-0.12, 0.68, 0.16, 0.07]]) leaves(g, t, random, h * x, -h * y, h * w, h * tall, color, { count: 44 });
  for (let i = 0; i < 7; i++) {
    const x = (random() - 0.5) * h * 0.6;
    line(g, `M${x} ${-h * 0.68}q${h * 0.015} ${h * 0.15} ${-h * 0.005} ${h * (0.2 + random() * 0.25)}`, t('#4a6b36', 0.5), h * 0.005);
  }
};

export const bush = (w, color = '#55803d', blossom = null) => (g, t, random) => {
  leaves(g, t, random, 0, -w * 0.3, w * 0.55, w * 0.34, color, { count: 30 });
  if (blossom) for (let i = 0; i < 14; i++) oval(g, (random() - 0.5) * w * 0.95, -w * (0.08 + random() * 0.52), w * 0.035, w * 0.035, t(blossom, 1));
};

export const tuft = (h, color = '#7d9448', blades = 11) => (g, t, random) => {
  for (let i = 0; i < blades; i++) {
    const lean = (i / (blades - 1) - 0.5) * h * 0.9 + (random() - 0.5) * h * 0.2;
    const tall = h * (0.6 + random() * 0.4);
    const root = lean * 0.25;
    area(g, `M${root - h * 0.03} 0Q${root} ${-tall * 0.6} ${lean} ${-tall}Q${root + h * 0.05} ${-tall * 0.55} ${root + h * 0.03} 0Z`, t(color, 0.35 + random() * 0.75));
  }
};

export const flower = (h, color, middle = '#f6cf4a') => (g, t, random) => {
  const lean = (random() - 0.5) * h * 0.3;
  line(g, `M0 0Q0 ${-h * 0.5} ${lean} ${-h}`, t('#4f7a37', 0.7), h * 0.05);
  area(g, `M0 ${-h * 0.2}q${h * 0.2} ${-h * 0.02} ${h * 0.24} ${-h * 0.2}q${-h * 0.2} 0 ${-h * 0.24} ${h * 0.2}Z`, t('#5f8c40', 0.7));
  for (let i = 0; i < 6; i++) oval(g, lean + Math.cos(i * 1.047) * h * 0.13, -h + Math.sin(i * 1.047) * h * 0.09, h * 0.09, h * 0.07, t(color, 1), i * 1.047);
  oval(g, lean, -h, h * 0.065, h * 0.05, t(middle, 1));
};

/** A leafy fern or rainforest plant with arching leaves. */
export const fern = (h, color = '#3c7a3a') => (g, t, random) => {
  for (let i = 0; i < 11; i++) {
    const side = (i / 10) * 2 - 1;
    const reach = h * (0.55 + random() * 0.5);
    const [ex, ey] = [side * reach, -h * (0.35 + (1 - Math.abs(side)) * 0.65)];
    area(g, `M0 0Q${ex * 0.35} ${ey * 1.25} ${ex} ${ey}Q${ex * 0.45} ${ey * 0.75} 0 0Z`, t(color, 0.3 + random() * 0.8));
    line(g, `M0 0Q${ex * 0.4} ${ey} ${ex} ${ey}`, t(color, 1.1, 0.5), h * 0.012);
  }
};

export const rock = (w, color = '#8b8378') => (g, t, random) => {
  const h = w * (0.45 + random() * 0.25);
  area(g, `M${-w * 0.5} 0L${-w * 0.42} ${-h * 0.55}L${-w * 0.12} ${-h}L${w * 0.22} ${-h * 0.86}L${w * 0.46} ${-h * 0.4}L${w * 0.5} 0Z`, t(color, 0.4));
  area(g, `M${-w * 0.5} 0L${-w * 0.42} ${-h * 0.55}L${-w * 0.12} ${-h}L${-w * 0.02} ${-h * 0.45}L${-w * 0.14} 0Z`, t(color, 0.95));
  area(g, `M${-w * 0.12} ${-h}L${w * 0.22} ${-h * 0.86}L${w * 0.14} ${-h * 0.5}L${-w * 0.02} ${-h * 0.45}Z`, t(color, 1.15));
};

// --- Animals -----------------------------------------------------------------------------

const legs = (g, places, top, foot, width, color) => {
  for (const x of places) area(g, `M${x - width} ${top}L${x + width} ${top}L${x + width * 0.6} ${foot}L${x - width * 0.6} ${foot}Z`, color);
};

export const giraffe = (h = 5) => (g, t, random) => {
  g.scale(h, h);
  const [coat, dark] = [t('#dba65a', 0.85), t('#8a5226', 0.6)];
  legs(g, [-0.17, 0.12], -0.42, 0, 0.018, t('#b98544', 0.4));
  legs(g, [-0.13, 0.16], -0.42, 0, 0.02, coat);
  area(g, 'M-.21-.5Q-.2-.6-.05-.6L.13-.63Q.2-.75.27-.95L.32-.94Q.27-.7.21-.5Q.15-.4 0-.4Q-.18-.38-.21-.5Z', coat);
  area(g, 'M.26-.94Q.27-1 .32-1L.42-.95Q.43-.92.39-.92L.31-.91Z', coat);
  line(g, 'M.285-.99l-.01-.045M.315-.995l.005-.045', dark, 0.012);
  line(g, 'M-.21-.52Q-.25-.45-.23-.33', dark, 0.012);
  for (let i = 0; i < 26; i++) {
    const along = random();
    const [x, y] = i < 14 ? [-0.17 + random() * 0.32, -0.56 + random() * 0.14] : [0.16 + along * 0.12, -0.55 - along * 0.35];
    oval(g, x, y, 0.017, 0.014, dark, random() * 3);
  }
  oval(g, 0.355, -0.967, 0.006, 0.006, t('#1c1510', 0.3));
};

export const elephant = (h = 3, isBaby = false) => (g, t) => {
  g.scale(h, h);
  const [coat, dark, pale] = [t('#8f8983', 0.75), t('#6a645f', 0.4), t('#a59e97', 1)];
  legs(g, [-0.33, 0.24], -0.4, 0, 0.08, dark);
  legs(g, [-0.22, 0.34], -0.42, 0, 0.085, coat);
  area(g, 'M-.47-.55Q-.45-.92 0-.95Q.32-.97.44-.78L.46-.4Q0-.25-.42-.33Q-.48-.42-.47-.55Z', coat);
  area(g, 'M-.42-.7Q-.36-.92 0-.95Q.3-.96.4-.82Q.1-.86-.42-.7Z', pale);
  area(g, 'M.34-.88Q.5-1.02.66-.88Q.74-.78.72-.6Q.7-.3.78-.12L.7-.1Q.6-.3.6-.5Q.5-.48.42-.56Z', coat);
  area(g, 'M.36-.9Q.22-.86.22-.66Q.26-.46.4-.46Q.5-.6.48-.82Z', dark);
  area(g, 'M.37-.88Q.26-.83.26-.67Q.3-.52.39-.52Q.46-.62.45-.8Z', coat);
  if (!isBaby) area(g, 'M.6-.55Q.7-.42.88-.46Q.74-.36.6-.48Z', t('#f3ead6', 1));
  line(g, 'M-.46-.66Q-.55-.5-.5-.34', dark, 0.02);
  oval(g, 0.58, -0.78, 0.014, 0.014, t('#1c1510', 0.2));
};

export const zebra = (h = 1.4) => (g, t) => {
  g.scale(h, h);
  const [white, black] = [t('#f2ede4', 0.9), t('#2a2523', 0.4)];
  legs(g, [-0.4, 0.24, -0.32, 0.32], -0.45, 0, 0.045, white);
  const body = new Path2D('M-.5-.58Q-.48-.86-.2-.84L.22-.86Q.34-1.02.44-1.24L.5-1.32L.54-1.22L.76-1.02Q.76-.92.66-.93L.54-.96Q.46-.72.42-.52Q.1-.36-.4-.42Q-.5-.46-.5-.58Z');
  g.fillStyle = white;
  g.fill(body);
  g.save();
  g.clip(body);
  for (let i = 0; i < 15; i++) line(g, `M${-0.5 + i * 0.068} -1.0Q${-0.44 + i * 0.066}-.65 ${-0.52 + i * 0.07}-.3`, black, 0.024);
  for (let i = 0; i < 6; i++) line(g, `M${0.26 + i * 0.05}${-0.8 - i * 0.075}l.16 .1`, black, 0.022);
  g.restore();
  for (const x of [-0.36, 0.28]) for (const y of [-0.1, -0.2, -0.3]) line(g, `M${x - 0.07} ${y}h.13`, black, 0.02);
  line(g, 'M.36-1.05Q.42-1.2.48-1.3', black, 0.05);
  line(g, 'M-.5-.62Q-.6-.5-.56-.3', black, 0.025);
  oval(g, 0.72, -0.97, 0.045, 0.045, black);
};

/** `kind` is `cow`, `sheep`, `llama` or `wildebeest`. */
export const grazer = (h, kind, color) => (g, t, random) => {
  g.scale(h, h);
  const [coat, dark, pale] = [t(color, 0.75), t(color, 0.2), t(color, 1.15)];
  if (kind === 'llama') {
    legs(g, [-0.22, 0.14, -0.16, 0.2], -0.36, 0, 0.032, dark);
    area(g, 'M-.32-.42Q-.34-.62-.14-.62L.14-.62Q.18-.82.2-1L.24-1.06L.27-1L.31-1.05L.32-.98L.43-.93Q.43-.87.34-.88Q.31-.6.27-.42Q.1-.28-.24-.31Q-.32-.34-.32-.42Z', coat);
    area(g, 'M-.3-.5Q-.28-.62-.1-.61L.14-.62L.2-.92L.26-.92L.2-.56Z', pale);
    block(g, -0.16, -0.635, 0.26, 0.09, t('#c8433a', 0.9));
    block(g, -0.16, -0.6, 0.26, 0.02, t('#f1c844', 1));
    oval(g, 0.31, -0.965, 0.011, 0.012, t('#201812', 0.2));
    return;
  }
  legs(g, [-0.42, 0.3, -0.32, 0.4], -0.42, 0, kind === 'sheep' ? 0.04 : 0.055, kind === 'sheep' ? t('#3b3431', 0.4) : dark);
  if (kind === 'sheep') {
    leaves(g, t, random, 0, -0.6, 0.56, 0.32, color, { count: 34, from: 0.45 });
    area(g, 'M.46-.86Q.6-.94.7-.8L.78-.6Q.7-.5.6-.56L.48-.64Z', t('#3b3431', 0.5));
    return;
  }
  area(g, 'M-.56-.62Q-.56-.9-.3-.9L.34-.94Q.52-1 .62-.96L.86-.72Q.86-.6.74-.62L.58-.68Q.52-.46.44-.4Q0-.26-.46-.38Q-.56-.46-.56-.62Z', coat);
  area(g, 'M-.5-.82Q-.4-.9-.2-.9L.34-.94L.3-.8Q0-.76-.5-.82Z', pale);
  if (kind === 'cow') {
    for (const [x, y, w] of [[-0.3, -0.66, 0.14], [0.08, -0.72, 0.12], [0.3, -0.56, 0.08]]) oval(g, x, y, w, w * 0.75, t('#f3eee6', 1), x);
    line(g, 'M.56-.94l-.02-.1M.66-.94l.05-.08', t('#e8dcc4', 1), 0.03);
  } else {
    line(g, 'M.54-.94q-.04-.16.08-.2M.66-.92q.12-.08.06-.2', t('#2a2523', 0.4), 0.035);
    area(g, 'M.3-.94L.5-1.02L.44-.72Z', t('#2a2523', 0.4));
  }
  line(g, 'M-.56-.7Q-.66-.5-.6-.3', dark, 0.028);
};

export const camel = (h = 2.3, rider = null) => (g, t) => {
  g.scale(h, h);
  const [coat, dark, pale] = [t('#c79a62', 0.8), t('#8c6539', 0.3), t('#ddb57e', 1.1)];
  legs(g, [-0.27, 0.17], -0.45, 0, 0.032, dark);
  legs(g, [-0.2, 0.24], -0.45, 0, 0.035, coat);
  area(g, 'M-.38-.52Q-.38-.68-.2-.7Q-.1-.98.03-.96Q.12-.94.18-.7Q.3-.66.4-.76Q.46-.86.46-.98Q.5-1.06.6-1.04L.72-.96Q.72-.9.64-.9L.54-.88Q.54-.66.42-.56Q.3-.44.1-.42Q-.38-.36-.38-.52Z', coat);
  area(g, 'M-.18-.7Q-.1-.98.03-.96Q.06-.95.02-.88Q-.06-.72-.18-.7Z', pale);
  line(g, 'M-.38-.56Q-.45-.46-.42-.34', dark, 0.018);
  if (!rider) return;
  area(g, 'M-.14-.8L.16-.8L.2-.52L-.16-.52Z', t('#b5353a', 0.85));
  line(g, 'M-.15-.6h.34M-.15-.7h.32', t('#f0c14a', 1), 0.022);
  area(g, 'M-.08-.86Q-.08-1.18.02-1.2Q.14-1.18.13-.86Q.02-.8-.08-.86Z', t(rider, 0.9));
  oval(g, 0.03, -1.27, 0.06, 0.07, t('#9a6a48', 0.8));
  area(g, 'M-.05-1.28Q-.04-1.38.04-1.38Q.12-1.37.11-1.28Q.02-1.32-.05-1.28Z', t('#f2efe8', 1));
};

export const penguin = (h = 0.7, isChick = false) => (g, t) => {
  g.scale(h, h);
  const black = t(isChick ? '#8a8f98' : '#23262e', 0.55);
  oval(g, -0.1, -0.01, 0.1, 0.03, t('#e79a3b', 0.9));
  oval(g, 0.1, -0.01, 0.1, 0.03, t('#e79a3b', 0.9));
  area(g, 'M-.25-.35Q-.27-.75-.12-.88Q0-1.02.13-.88Q.27-.75.25-.35Q.22 0 0 0Q-.22 0-.25-.35Z', black);
  area(g, 'M-.16-.35Q-.17-.68-.05-.72Q.12-.74.16-.4Q.15-.04 0-.03Q-.14-.04-.16-.35Z', t(isChick ? '#d9dde2' : '#fbfaf5', 0.95));
  area(g, 'M-.24-.62Q-.36-.4-.3-.22Q-.22-.34-.22-.5ZM.24-.62Q.36-.4.3-.22Q.22-.34.22-.5Z', black);
  oval(g, 0.04, -0.86, 0.035, 0.035, t('#ffffff', 1));
  oval(g, 0.045, -0.86, 0.016, 0.018, t('#111318', 0.2));
  area(g, 'M.1-.87L.24-.82L.1-.79Z', t('#d9663b', 0.9));
};

export const seal = (w = 2.6) => (g, t) => {
  g.scale(w, w);
  area(g, 'M-.5 0Q-.52-.06-.42-.06Q-.1-.22.16-.2Q.28-.32.4-.28Q.5-.24.46-.16Q.4-.1.34 0Z', t('#7b7770', 0.6));
  area(g, 'M-.3-.1Q0-.21.16-.2L.24-.26Q.1-.08-.3-.1Z', t('#a09b92', 0.95));
  area(g, 'M.12-.03Q.2.03.1.04L0 .01Z', t('#5f5b55', 0.4));
  oval(g, 0.4, -0.22, 0.014, 0.014, t('#15130f', 0.2));
};

export const kangaroo = (h = 1.5) => (g, t) => {
  g.scale(h, h);
  const [coat, dark] = [t('#b7794a', 0.8), t('#8a5632', 0.35)];
  area(g, 'M-.2-.22Q-.45-.06-.68-.03L-.68 0Q-.4 .02-.12-.12Z', dark);
  area(g, 'M-.22-.24Q-.22-.5.02-.66L.1-.82Q.1-.92.16-.93L.14-1.04L.2-1.02L.22-.94L.25-1.04L.28-.92L.38-.84Q.38-.79.3-.8L.24-.78Q.24-.6.18-.42Q.16-.2.06-.1L.24-.03L.24 0L-.06 0L-.1-.1Q-.2-.14-.22-.24Z', coat);
  area(g, 'M.04-.6Q.14-.5.15-.38Q.12-.24.04-.2Q.1-.4.04-.6Z', t('#e6c39e', 1));
  line(g, 'M.17-.56Q.26-.5.28-.42', dark, 0.035);
  oval(g, 0.29, -0.87, 0.012, 0.012, t('#18120d', 0.2));
};

export const lemur = (h = 0.6) => (g, t) => {
  g.scale(h, h);
  line(g, 'M-.18-.1Q-.7-.1-.62-.6T-.5-1.15', t('#f3efe8', 0.95), 0.13);
  g.setLineDash([0.09, 0.09]);
  line(g, 'M-.18-.1Q-.7-.1-.62-.6T-.5-1.15', t('#22201f', 0.5), 0.13);
  g.setLineDash([]);
  area(g, 'M-.25 0Q-.3-.5 0-.62Q.24-.56.24 0Z', t('#9b958f', 0.8));
  oval(g, 0.02, -0.28, 0.13, 0.24, t('#f3efe8', 0.95));
  area(g, 'M-.2-.95L-.12-1.06L-.02-.96L.1-.96L.2-1.06L.26-.94Q.3-.68.04-.6Q-.22-.68-.2-.95Z', t('#f3efe8', 0.95));
  for (const x of [-0.07, 0.14]) {
    oval(g, x, -0.84, 0.085, 0.075, t('#22201f', 0.5));
    oval(g, x, -0.84, 0.04, 0.042, t('#f0932b', 1));
  }
  oval(g, 0.04, -0.71, 0.05, 0.045, t('#22201f', 0.5));
};

export const toucan = (h = 0.5) => (g, t) => {
  g.scale(h, h);
  area(g, 'M-.18-.1Q-.3.2-.22.42L-.1.4L0 0Z', t('#17181c', 0.5));
  area(g, 'M-.24-.35Q-.2-.95.12-.92Q.3-.9.26-.66Q.2-.1-.04-.02Q-.24-.1-.24-.35Z', t('#1d1f26', 0.6));
  area(g, 'M.0-.88Q.28-.94.26-.62Q.2-.42.02-.46Q-.08-.66 0-.88Z', t('#f7e05a', 1));
  area(g, 'M.22-.86Q.6-1 .8-.66Q.62-.72.24-.6Z', t('#7ab648', 1));
  area(g, 'M.5-.92Q.7-.88.8-.66Q.68-.72.52-.7Z', t('#e8663c', 1));
  oval(g, 0.14, -0.78, 0.055, 0.055, t('#6cc6d8', 1));
  oval(g, 0.14, -0.78, 0.027, 0.027, t('#101114', 0.2));
};

export const flamingo = (h = 1.3) => (g, t) => {
  g.scale(h, h);
  line(g, 'M-.03-.5L-.02 0M.06-.5L.02-.26L.08-.1', t('#d77a7f', 0.7), 0.022);
  area(g, 'M-.34-.56Q-.12-.8.12-.68Q.2-.5.02-.44Q-.16-.42-.34-.56Z', t('#f4a3a8', 0.95));
  line(g, 'M.1-.62Q.34-.66.2-.84Q.1-1 .26-1.02', t('#f4a3a8', 0.95), 0.045);
  area(g, 'M.24-1.06Q.36-1.06.38-.92L.33-.9Q.32-.98.23-.98Z', t('#3b2a2c', 0.5));
};

/** A far bird: two wings. */
export const bird = (w = 1.4, color = '#39424e') => (g, t) => {
  line(g, `M${-w / 2} ${-w * 0.12}Q${-w * 0.22} ${-w * 0.3} 0 0Q${w * 0.22} ${-w * 0.3} ${w / 2} ${-w * 0.12}`, t(color, 0.6), w * 0.07);
};

export const condor = (w = 3) => (g, t) => {
  area(g, `M${-w / 2} ${-w * 0.1}Q${-w * 0.25} ${-w * 0.16} 0 ${-w * 0.03}Q${w * 0.25} ${-w * 0.16} ${w / 2} ${-w * 0.1}L${w * 0.46} ${-w * 0.03}Q${w * 0.2} ${-w * 0.02} ${w * 0.04} ${w * 0.05}L0 ${w * 0.12}L${-w * 0.04} ${w * 0.05}Q${-w * 0.2} ${-w * 0.02} ${-w * 0.46} ${-w * 0.03}Z`, t('#1f2126', 0.4));
  oval(g, 0, -w * 0.02, w * 0.03, w * 0.02, t('#f5f2ea', 1));
};

export const fish = (w, color, stripe = null) => (g, t) => {
  g.scale(w, w);
  area(g, 'M-.34 0L-.52-.17Q-.46 0-.52.17Z', t(color, 0.7));
  const body = new Path2D('M-.38 0Q-.1-.3.24-.2Q.42-.1.46 0Q.42.1.24.2Q-.1.3-.38 0Z');
  g.fillStyle = t(color, 0.95);
  g.fill(body);
  area(g, 'M-.1-.22Q.04-.38.2-.21ZM-.06.21Q.02.34.14.22Z', t(color, 0.55));
  if (stripe) {
    g.save();
    g.clip(body);
    for (const x of [-0.22, 0.02, 0.24]) line(g, `M${x}-.35Q${x + 0.06} 0 ${x}.35`, t(stripe, 1), 0.075);
    g.restore();
  }
  oval(g, 0.33, -0.05, 0.035, 0.04, t('#ffffff', 1));
  oval(g, 0.34, -0.05, 0.018, 0.022, t('#10151c', 0.2));
};

export const turtle = (w = 1.1) => (g, t) => {
  g.scale(w, w);
  const skin = t('#7f9a5a', 0.8);
  area(g, 'M.18-.04Q.34.2.2.42Q.04.26.02.04ZM-.22 .02Q-.4.16-.44.28Q-.24.24-.1.08Z', skin);
  area(g, 'M.3-.06Q.52-.16.56-.02Q.52.1.3.08Z', skin);
  area(g, 'M-.42.03Q-.3-.27.06-.27Q.32-.24.38.04Q.1.16-.42.03Z', t('#6b5a34', 0.8));
  for (const [x, y] of [[-0.2, -0.06], [-0.02, -0.12], [0.16, -0.08], [-0.08, 0.02], [0.1, 0.03]]) oval(g, x, y, 0.07, 0.045, t('#a88f4e', 0.95));
  oval(g, 0.48, -0.05, 0.016, 0.018, t('#10151c', 0.2));
};

export const manta = (w = 4) => (g, t) => {
  g.scale(w, w);
  area(g, 'M-.5-.02Q-.22-.2 0-.14Q.22-.2.5-.02Q.24.02.08.14L0 .12L-.08.14Q-.24.02-.5-.02Z', t('#33506a', 0.5));
  line(g, 'M0 .1Q.03.3-.02.5', t('#33506a', 0.4), 0.012);
};

// --- People and boats --------------------------------------------------------------------

export const person = (color = '#d4574a', { h = 1.7, hat = null, skin = '#b98462', legs: trousers = '#3d4a63', pack = null } = {}) => (g, t) => {
  g.scale(h, h);
  if (pack) area(g, 'M-.17-.8Q-.22-.62-.17-.5L-.05-.5L-.05-.82Z', t(pack, 0.7));
  area(g, 'M-.1-.48L-.09 0L-.01 0L0-.4L.02 0L.1 0L.1-.48Z', t(trousers, 0.55));
  area(g, 'M-.12-.46L-.13-.76Q-.1-.84 0-.84Q.1-.84.13-.76L.12-.46Z', t(color, 0.85));
  line(g, 'M-.13-.76Q-.2-.62-.16-.46M.13-.76Q.2-.62.16-.46', t(color, 0.6), 0.055);
  oval(g, 0, -0.91, 0.065, 0.08, t(skin, 0.9));
  if (hat === 'cone') area(g, 'M-.18-.93L0-1.08L.18-.93Q0-.89-.18-.93Z', t('#e2c98c', 1));
  else area(g, 'M-.07-.92Q-.08-1.01 0-1.01Q.08-1.01.07-.92Q0-.96-.07-.92Z', t(hat ?? '#3a2a20', 0.7));
};

export const sailboat = (h = 12, color = '#ffffff', hull = '#2f4f77') => (g, t) => {
  g.scale(h, h);
  line(g, 'M0-.08V-1', t('#d8d2c5', 0.9), 0.012);
  area(g, 'M.02-.98Q.3-.5.34-.16L.02-.16Z', t(color, 1));
  area(g, 'M-.02-.9Q-.22-.45-.26-.16L-.02-.16Z', t(color, 0.6));
  area(g, 'M-.36-.12L.42-.13Q.36 0 .28.01L-.26.01Q-.33-.02-.36-.12Z', t(hull, 0.7));
};

/** A boat with ribbed, rust-red sails, as seen in Vietnam. */
export const junk = (h = 16) => (g, t) => {
  g.scale(h, h);
  for (const [x, tall, w] of [[-0.4, 0.62, 0.26], [0, 0.98, 0.36], [0.42, 0.7, 0.26]]) {
    line(g, `M${x}-.12V${-tall - 0.04}`, t('#6a4a30', 0.5), 0.014);
    area(g, `M${x - w * 0.42}-.2L${x - w * 0.5} ${-tall * 0.75}L${x + w * 0.1} ${-tall}Q${x + w * 0.62} ${-tall * 0.6} ${x + w * 0.5}-.2Z`, t('#b8552f', 0.95));
    for (let i = 1; i < 6; i++) line(g, `M${x - w * 0.47} ${-0.2 - (tall - 0.28) * (i / 6)}L${x + w * (0.52 - i * 0.03)} ${-0.2 - (tall - 0.2) * (i / 6)}`, t('#7c3218', 0.5), 0.008);
  }
  area(g, 'M-.68-.2L-.6-.14L.6-.14L.74-.24Q.7-.02.5.01L-.5.01Q-.64-.04-.68-.2Z', t('#6d4527', 0.6));
  area(g, 'M-.5-.14L-.5-.21L.2-.21L.2-.14Z', t('#8d6238', 0.8));
  for (let i = 0; i < 7; i++) block(g, -0.46 + i * 0.09, -0.195, 0.05, 0.035, t('#2d2016', 0.3));
};

export const canoe = (w = 5, shirts = ['#d4574a', '#e8b23f'], hat = null) => (g, t) => {
  for (const [i, shirt] of shirts.entries()) {
    g.save();
    g.translate((i - (shirts.length - 1) / 2) * w * 0.3, w * 0.02);
    person(shirt, { h: 1.45, hat })(g, t);
    g.restore();
  }
  area(g, `M${-w / 2} ${-w * 0.13}Q0 ${-w * 0.03} ${w / 2} ${-w * 0.13}Q${w * 0.36} ${w * 0.02} 0 ${w * 0.02}T${-w / 2} ${-w * 0.13}Z`, t('#7d5230', 0.75));
  area(g, `M${-w / 2} ${-w * 0.13}Q0 ${-w * 0.03} ${w / 2} ${-w * 0.13}Q0 ${-w * 0.005} ${-w / 2} ${-w * 0.13}Z`, t('#b07d4b', 1));
  line(g, `M${w * 0.18} ${-w * 0.26}L${w * 0.34} ${w * 0.03}`, t('#caa06a', 0.9), w * 0.014);
};

/** A passenger boat with rows of windows. */
export const ferry = (w = 40, color = '#f4f1ea', trim = '#1f6e5c') => (g, t) => {
  g.scale(w, w);
  area(g, 'M-.5-.09L.5-.1Q.48-.01.4 0L-.42 0Q-.49-.03-.5-.09Z', t(trim, 0.7));
  block(g, -0.42, -0.16, 0.82, 0.075, t(color, 0.95));
  block(g, -0.34, -0.225, 0.62, 0.065, t(color, 0.85));
  block(g, -0.06, -0.28, 0.12, 0.055, t(trim, 0.8));
  for (let i = 0; i < 18; i++) block(g, -0.4 + i * 0.044, -0.14, 0.028, 0.03, t('#2f4a5c', 0.5));
  for (let i = 0; i < 13; i++) block(g, -0.32 + i * 0.045, -0.208, 0.03, 0.028, t('#2f4a5c', 0.5));
};

/** Bunting: small flags along a sagging line, such as Himalayan prayer flags. */
export function flags(g, t, [x0, y0], [x1, y1], sag, size, colors) {
  const at = (s) => [x0 + (x1 - x0) * s, y0 + (y1 - y0) * s + Math.sin(s * Math.PI) * sag];
  const count = Math.max(4, Math.floor(Math.hypot(x1 - x0, y1 - y0) / (size * 1.25)));
  g.strokeStyle = t('#efe8da', 0.8);
  g.lineWidth = size * 0.1;
  g.beginPath();
  for (let i = 0; i <= 24; i++) g.lineTo(...at(i / 24));
  g.stroke();
  for (let i = 0; i < count; i++) {
    const [x, y] = at((i + 0.5) / count);
    const flap = Math.sin(i * 1.7) * size * 0.12;
    area(g, `M${x - size / 2} ${y}L${x + size / 2} ${y}L${x + size / 2 + flap} ${y + size * 0.95}L${x - size / 2 + flap} ${y + size * 0.85}Z`, t(colors[i % colors.length], 0.85));
  }
}
