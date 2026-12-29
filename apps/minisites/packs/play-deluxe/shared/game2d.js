import { node, button, session } from './kidnet-play.js';
import * as audio from './audio.js';
export { audio };
export const tau = 2 * Math.PI;
export const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
export const list = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
export function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export const art = (path) => {
  const img = new Image();
  img.src = path + '.svg';
  return img;
};
export const canvas = node('canvas'),
  c = canvas.getContext('2d');
export function at(x, y, angle, scale, fn) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(scale, scale);
  fn();
  c.restore();
}
export function gradient(y, height, ...colors) {
  const g = c.createLinearGradient(0, y, 0, y + height);
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
  return g;
}
function paint(fill, edge, width) {
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (edge) {
    c.strokeStyle = edge;
    c.lineWidth = width;
    c.stroke();
  }
}
export function rect(x, y, w, h, r, fill, edge, width = 2) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  paint(fill, edge, width);
}
export function oval(x, y, w, h, fill, edge, width = 2) {
  c.beginPath();
  c.ellipse(x, y, w, h, 0, 0, tau);
  paint(fill, edge, width);
}
export function path(points, fill, edge, width = 2) {
  c.beginPath();
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  if (fill) c.closePath();
  paint(fill, edge, width);
}
export function label(text, x, y, size = 24, color = '#fff9e2', align = 'center') {
  c.font = '800 ' + size + 'px Trebuchet MS, sans-serif';
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillText(text, x, y);
}
export function glow(x, y, r, color) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  oval(x, y, r, r, g);
}
export function star(x, y, r, color = '#ffe37f') {
  const pts = list(10, (i) => [
    x + Math.sin((i * tau) / 10) * r * (i % 2 ? 0.5 : 1),
    y - Math.cos((i * tau) / 10) * r * (i % 2 ? 0.5 : 1),
  ]);
  path(pts.flat(), color, '#fff7ba', 2);
}
export function sprite(img, x, y, w, h) {
  if (img.complete && img.naturalWidth) c.drawImage(img, x - w / 2, y - h / 2, w, h);
}
const skyDots = list(140, (i) => [(i * 377) % 960, (i * i * 13) % 601, 1 + (i % 3)]);
export function stars(t) {
  for (const [x, y, r] of skyDots) oval((x + t * r * 1.8) % 960, y, r * 0.7, r * 0.7, '#fffde1ac');
}
export function hills(t, colors, base = 370, rise = 55) {
  colors.forEach((color, i) => {
    const pts = [-10, 610];
    for (let x = -10; x <= 980; x += 10) {
      const a = x / 100 + t * 0.085 * (i + 1) + i * 2;
      pts.push(x, base + i * 64 + rise * (Math.sin(a) + 0.36 * Math.sin(2.3 * a)));
    }
    path([...pts, 980, 610], color);
  });
}
export function game({
  levels,
  how,
  hints,
  start,
  draw,
  update,
  down,
  move,
  up,
  key,
  width = 960,
  height = 600,
  pan = false,
}) {
  const main = node('main'),
    stage = node('section', '', 'stage'),
    panel = node('aside'),
    controls = node('div', '', 'controls'),
    best = node('div', '', 'best');
  const picker = node('select'),
    help = node('p', how),
    status = node('div', '', 'status'),
    title = node('h1', document.title),
    actions = node('div', '', 'row'),
    hud = node('div', '', 'hud');
  const names = typeof levels === 'number' ? list(levels, (i) => 'Level ' + (i + 1)) : levels;
  names.forEach((v, i) => picker.add(new Option(v, i)));
  picker.setAttribute('aria-label', 'Choose a challenge');
  status.role = 'status';
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', document.title + ' · ' + how);
  stage.classList.toggle('pan', pan);
  stage.append(canvas);
  hud.append(title, picker);
  main.append(hud, stage, panel);
  panel.append(help, controls, status, actions, best);
  const live = session(main, best);
  let level = 0,
    done = false,
    elapsed = 0,
    count = 0,
    particles = [],
    shake = 0,
    previous = 0,
    drag = null;
  const held = new Set();
  const say = (text) => {
    status.textContent = text;
  };
  function burst(x, y, color = '#ffd971', amount = 18) {
    for (let i = 0; i < amount; i++) {
      const a = Math.random() * tau,
        v = 40 + Math.random() * 160;
      particles.push({
        x,
        y,
        color,
        vx: Math.sin(a) * v,
        vy: Math.cos(a) * v - 70,
        life: 0.45 + Math.random() * 0.42,
      });
    }
  }
  function size(minWidth = 0) {
    canvas.style.minWidth = minWidth + 'px';
    requestAnimationFrame(() => {
      stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) / 2;
    });
  }
  function begin(index) {
    done = false;
    level = index;
    picker.value = String(index);
    elapsed = count = shake = 0;
    held.clear();
    controls.classList.remove('finished');
    controls.replaceChildren();
    particles = [];
    drag = null;
    help.textContent = how;
    say('');
    audio.stop();
    window.speechSynthesis?.cancel();
    next.hidden = true;
    hint.hidden = false;
    start(api, index);
  }
  picker.onchange = () => {
    begin(+picker.value);
    canvas.focus({ preventScroll: true });
  };
  const next = button(panel, 'Next  →', () => begin((level + 1) % names.length), 'primary next');
  const hint = button(actions, '✦ Hint', () => {
    const lines = typeof hints === 'function' ? hints(api) : hints;
    say(lines[Math.min(count++, lines.length - 1)]);
  });
  button(actions, '↻ Restart', () => begin(level));
  function win(message, points = 100 * (level + 1), again = false, repeatLabel) {
    if (done) return;
    done = true;
    held.clear();
    hint.hidden = true;
    next.hidden = false;
    controls.classList.add('finished');
    for (const b of controls.children) b.disabled = b.dataset.afterWin !== 'true';
    next.textContent =
      repeatLabel ?? (again ? 'Try again' : level === names.length - 1 ? 'Play again' : 'Next  →');
    next.onclick = () => begin(again || repeatLabel ? level : (level + 1) % names.length);
    say(message);
    if (!again) {
      burst(width / 2, height * 0.42, '#ffe58d', 55);
      audio.flourish();
      live.submit(points, names[level]);
    } else {
      audio.note(48);
      shake = 0.24;
    }
  }
  function add(text, fn, cls = '', afterWin = false) {
    const control = button(
      controls,
      text,
      () => {
        if ((!done || afterWin) && !live.resting()) fn();
      },
      cls,
    );
    control.dataset.afterWin = String(afterWin);
    return control;
  }
  function hold(text, code) {
    const b = add(text, () => {});
    b.onpointerdown = (e) => {
      b.setPointerCapture(e.pointerId);
      if (!done) held.add(code);
    };
    b.onlostpointercapture = () => held.delete(code);
    b.onkeydown = (e) => {
      if (['Enter', ' '].includes(e.key)) held.add(code);
    };
    b.onkeyup = () => held.delete(code);
  }
  const api = {
    add,
    hold,
    held,
    say,
    win,
    burst,
    size,
    live,
    help,
    controls,
    begin,
    get level() {
      return level;
    },
    get time() {
      return elapsed;
    },
    get done() {
      return done;
    },
  };
  function pointer(e, fn) {
    const r = canvas.getBoundingClientRect();
    if (!done && !live.resting())
      fn?.(api, ((e.clientX - r.left) * width) / r.width, ((e.clientY - r.top) * height) / r.height);
  }
  canvas.onpointerdown = (e) => {
    if (drag !== null) return;
    drag = e.pointerId;
    canvas.setPointerCapture(drag);
    if (!pan) pointer(e, down);
  };
  canvas.onpointermove = (e) => {
    if (e.pointerId === drag) pointer(e, move);
  };
  canvas.onpointerup = (e) => {
    if (e.pointerId === drag) {
      drag = null;
      if (pan) pointer(e, down);
      pointer(e, up);
    }
  };
  canvas.onpointercancel = () => {
    drag = null;
    held.clear();
  };
  window.addEventListener('blur', () => held.clear());
  window.addEventListener('keydown', (e) => {
    if (
      done ||
      live.resting() ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      e.target.matches('select') ||
      (e.target.matches('button,summary,a') && [' ', 'Enter'].includes(e.key))
    )
      return;
    const k = e.key.toLowerCase();
    if (key && !e.repeat && key(api, k) !== false) e.preventDefault();
    if (key && k.startsWith('arrow')) e.preventDefault();
    held.add(k);
  });
  window.addEventListener('keyup', (e) => held.delete(e.key.toLowerCase()));
  function resize() {
    const ratio = Math.max(1, (Math.min(devicePixelRatio, 3) * canvas.clientWidth) / width);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    c.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    c.lineCap = c.lineJoin = 'round';
  }
  canvas.style.aspectRatio = width + '/' + height;
  new ResizeObserver(resize).observe(canvas);
  const scenery = art('scene');
  function frame(now) {
    const dt = clamp((now - previous) / 1000, 0, 0.045);
    previous = now;
    if (live.resting()) {
      held.clear();
      requestAnimationFrame(frame);
      return;
    }
    if (!done) {
      elapsed += dt;
      update?.(api, dt);
    }
    c.save();
    if (shake > 0) {
      shake -= dt;
      c.translate(Math.sin(now) * shake * 28, 0);
    }
    c.fillStyle = '#152543';
    c.fillRect(0, 0, width, height);
    sprite(scenery, width / 2, height / 2, width, height);
    draw(api, elapsed);
    for (const p of particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 320 * dt;
      if (p.life > 0) {
        c.globalAlpha = p.life;
        glow(p.x, p.y, 13, p.color);
        oval(p.x, p.y, 3, 3, '#fffddb');
      }
    }
    particles = particles.filter((p) => p.life > 0);
    c.restore();
    requestAnimationFrame(frame);
  }
  resize();
  begin(0);
  requestAnimationFrame(frame);
}
