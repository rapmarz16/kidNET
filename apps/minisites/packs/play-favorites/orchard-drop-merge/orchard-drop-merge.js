import { mountSession, node, button } from '../shared/kidnet-play.js';
import * as audio from '../shared/audio.js';

const THEMES = {
  orchard: {
    name: 'Orchard Fruits',
    bgTop: '#1c3b52',
    bgBot: '#132436',
    rim: '#f6cb78',
    items: [
      { name: 'Blueberry', r: 17, c1: '#8dbaff', c2: '#3f68d4', leaf: '#5bd47a', pts: 2 },
      { name: 'Cherry', r: 22, c1: '#ff7a89', c2: '#d62f49', leaf: '#68dd7c', pts: 4 },
      { name: 'Strawberry', r: 27, c1: '#ff6e76', c2: '#c9233d', leaf: '#54cc66', pts: 8 },
      { name: 'Kumquat', r: 33, c1: '#ffd369', c2: '#f08624', leaf: '#76d96a', pts: 14 },
      { name: 'Apricot', r: 40, c1: '#ffbf7a', c2: '#e66e3c', leaf: '#5dc96f', pts: 22 },
      { name: 'Peach', r: 47, c1: '#ffe0a8', c2: '#f0786c', leaf: '#67d478', pts: 34 },
      { name: 'Pear', r: 54, c1: '#e6f57d', c2: '#89ba34', leaf: '#4ba34c', pts: 48 },
      { name: 'Apple', r: 62, c1: '#ff6b6b', c2: '#b31f33', leaf: '#5ad16d', pts: 68 },
      { name: 'Coconut', r: 71, c1: '#d9b08c', c2: '#7a4b2a', leaf: '#73c76b', pts: 92 },
      { name: 'Pineapple', r: 81, c1: '#ffe670', c2: '#d98a1c', leaf: '#48b861', pts: 128 },
      { name: 'Watermelon', r: 93, c1: '#95ed7b', c2: '#1f8a48', leaf: '#13572d', pts: 200 },
    ],
  },
  planets: {
    name: 'Solar Planets',
    bgTop: '#161b3d',
    bgBot: '#0c1026',
    rim: '#8ce3ff',
    items: [
      { name: 'Moonlet', r: 17, c1: '#eef2f7', c2: '#9aa7bd', leaf: '#cfd9e8', pts: 2 },
      { name: 'Pluto', r: 22, c1: '#f0d7bf', c2: '#a67b63', leaf: '#fff1e0', pts: 4 },
      { name: 'Mercury', r: 27, c1: '#cfd6df', c2: '#788496', leaf: '#aab5c4', pts: 8 },
      { name: 'Mars', r: 33, c1: '#ff9d75', c2: '#c7482c', leaf: '#ffd0b3', pts: 14 },
      { name: 'Venus', r: 40, c1: '#ffe49e', c2: '#d6903a', leaf: '#fff4cf', pts: 22 },
      { name: 'Earth', r: 47, c1: '#6be3ff', c2: '#2d68cc', leaf: '#62d976', pts: 34 },
      { name: 'Neptune', r: 54, c1: '#73b0ff', c2: '#2544b8', leaf: '#a8d3ff', pts: 48 },
      { name: 'Uranus', r: 62, c1: '#a8fff6', c2: '#3aa8bd', leaf: '#d4fffb', pts: 68 },
      { name: 'Saturn', r: 71, c1: '#ffebb3', c2: '#c79748', leaf: '#ffe299', pts: 92 },
      { name: 'Jupiter', r: 81, c1: '#ffd09c', c2: '#bf653b', leaf: '#ffe8c7', pts: 128 },
      { name: 'Golden Sun', r: 93, c1: '#fff9b0', c2: '#ff9524', leaf: '#ffdf6b', pts: 200 },
    ],
  },
  ocean: {
    name: 'Ocean Critters',
    bgTop: '#14425c',
    bgBot: '#0c2036',
    rim: '#7ef2d4',
    items: [
      { name: 'Pearl', r: 17, c1: '#ffffff', c2: '#a8d0de', leaf: '#dff7ff', pts: 2 },
      { name: 'Shrimp', r: 22, c1: '#ffb399', c2: '#e85d4a', leaf: '#ffd2c2', pts: 4 },
      { name: 'Clownfish', r: 27, c1: '#ffad5c', c2: '#e0531f', leaf: '#ffffff', pts: 8 },
      { name: 'Starfish', r: 33, c1: '#ffe073', c2: '#e88731', leaf: '#fff3ba', pts: 14 },
      { name: 'Pufferfish', r: 40, c1: '#fff2a6', c2: '#d9a43b', leaf: '#fff8d4', pts: 22 },
      { name: 'Jellyfish', r: 47, c1: '#f0b8ff', c2: '#a352db', leaf: '#f7dbff', pts: 34 },
      { name: 'Turtle', r: 54, c1: '#95ed9d', c2: '#2d9454', leaf: '#5ad17a', pts: 48 },
      { name: 'Octopus', r: 62, c1: '#ff8cb3', c2: '#bf3475', leaf: '#ffc4da', pts: 68 },
      { name: 'Dolphin', r: 71, c1: '#a3e4ff', c2: '#3980c7', leaf: '#d6f4ff', pts: 92 },
      { name: 'Narwhal', r: 81, c1: '#b8c7ff', c2: '#4d5cc2', leaf: '#ffe699', pts: 128 },
      { name: 'Blue Whale', r: 93, c1: '#7fd4ff', c2: '#1f539e', leaf: '#c2ecff', pts: 200 },
    ],
  },
};

const W = 680;
const H = 640;
const BOX_LEFT = 110;
const BOX_RIGHT = 570;
const BOX_TOP = 118;
const BOX_BOTTOM = 602;
const GRAVITY = 1080;

const main = node('main');
const hud = node('div', '', 'hud');
const title = node('h1', 'Orchard Drop Merge');
const themeSelect = node('select');
for (const [key, cfg] of Object.entries(THEMES)) {
  themeSelect.add(new Option(cfg.name, key));
}
themeSelect.setAttribute('aria-label', 'Choose theme');
const relaxedBtn = node('button', 'Cozy Mode: Off');
hud.append(title, themeSelect, relaxedBtn);

const stage = node('section', '', 'stage');
const canvas = node('canvas');
canvas.width = W;
canvas.height = H;
canvas.tabIndex = 0;
canvas.setAttribute('aria-label', 'Orchard Drop Merge board');
stage.append(canvas);
const ctx = canvas.getContext('2d');

const panel = node('aside');
const stats = node('div', '', 'stats-grid');
const scoreVal = node('strong', '0');
const tierVal = node('strong', '1 / 11');
const shakeVal = node('strong', '1');
for (const [labelText, valEl] of [
  ['Score', scoreVal],
  ['Biggest', tierVal],
  ['Shakes', shakeVal],
]) {
  const box = node('div', '', 'stat-box');
  box.append(node('span', labelText), valEl);
  stats.append(box);
}

const nextCard = node('div', '', 'status');
const actions = node('div', '', 'row');
const shakeBtn = button(actions, 'Shake Basket', () => doShake());
const undoBtn = button(actions, 'Undo Drop', () => doUndo());
button(actions, 'Restart', () => resetGame(), 'primary');

const wheelBox = node('div', '', 'stat-box');
const wheelTitle = node('span', 'Evolution Ladder');
const wheelList = node('div', '', 'row');
wheelList.style.gap = '6px';
wheelBox.append(wheelTitle, wheelList);

const statusEl = node('div', '', 'status');
const bestEl = node('div', '', 'best');
panel.append(stats, nextCard, actions, wheelBox, statusEl, bestEl);
main.append(hud, stage, panel);

const live = mountSession(main, bestEl);

let themeKey = 'orchard';
let relaxed = false;
let bodies = [];
let particles = [];
let popups = [];
let nextId = 1;
let score = 0;
let bestTier = 0;
let shakes = 1;
let nextShakeMilestone = 400;
let dropX = W / 2;
let currentTier = 0;
let nextTier = 1;
let secondNextTier = 0;
let cooldown = 0;
let combo = 0;
let comboTimer = 0;
let dangerTimer = 0;
let shakeAnim = 0;
let gameOver = false;
let wonWatermelon = false;
let undoSnapshot = null;

function theme() {
  return THEMES[themeKey];
}

function randomDropTier() {
  const maxSpawn = Math.min(4, Math.max(2, bestTier));
  const weights = [34, 28, 20, 12, 6].slice(0, maxSpawn + 1);
  const sum = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * sum;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return 0;
}

function renderWheel() {
  wheelList.replaceChildren();
  theme().items.forEach((it, idx) => {
    const chip = node('span', `${idx + 1}. ${it.name}`);
    chip.style.padding = '3px 8px';
    chip.style.borderRadius = '999px';
    chip.style.fontSize = '12px';
    chip.style.border = '1px solid #ffffff30';
    chip.style.background = idx <= bestTier ? it.c2 : '#0d1b2d';
    chip.style.color = idx <= bestTier ? '#fff' : '#8aa5bc';
    wheelList.append(chip);
  });
}

function syncHud() {
  const items = theme().items;
  scoreVal.textContent = String(score);
  tierVal.textContent = `${bestTier + 1} / ${items.length}`;
  shakeVal.textContent = String(shakes);
  shakeBtn.disabled = shakes <= 0 || gameOver;
  undoBtn.disabled = !relaxed || !undoSnapshot || gameOver;
  undoBtn.hidden = !relaxed;
  nextCard.textContent = `Now: ${items[currentTier].name}  ·  Next: ${items[nextTier].name} → ${items[secondNextTier].name}`;
  renderWheel();
}

function resetGame() {
  bodies = [];
  particles = [];
  popups = [];
  score = 0;
  bestTier = 0;
  shakes = 1;
  nextShakeMilestone = 400;
  dropX = W / 2;
  currentTier = 0;
  nextTier = 1;
  secondNextTier = 0;
  cooldown = 0;
  combo = 0;
  comboTimer = 0;
  dangerTimer = 0;
  shakeAnim = 0;
  gameOver = false;
  wonWatermelon = false;
  undoSnapshot = null;
  statusEl.textContent = 'Move and tap (or press Space) to drop. Match two identical pieces to grow!';
  syncHud();
}

function spawnBurst(x, y, color, count = 18) {
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const sp = 70 + Math.random() * 190;
    particles.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 60,
      r: 3 + Math.random() * 5,
      color,
      life: 0.55 + Math.random() * 0.35,
    });
  }
}

function dropCurrent() {
  if (gameOver || cooldown > 0 || live.resting()) return;
  const spec = theme().items[currentTier];
  const minX = BOX_LEFT + spec.r + 4;
  const maxX = BOX_RIGHT - spec.r - 4;
  const x = Math.max(minX, Math.min(maxX, dropX));

  if (relaxed) {
    undoSnapshot = {
      bodies: bodies.map((b) => ({ ...b })),
      score,
      bestTier,
      currentTier,
      nextTier,
      secondNextTier,
    };
  }

  bodies.push({
    id: nextId++,
    tier: currentTier,
    x,
    y: BOX_TOP - 28,
    vx: (Math.random() - 0.5) * 16,
    vy: 20,
    angle: 0,
    va: (Math.random() - 0.5) * 1.4,
    age: 0,
    scale: 0.75,
  });

  audio.pop(58 + currentTier * 3, 1.25);
  currentTier = nextTier;
  nextTier = secondNextTier;
  secondNextTier = randomDropTier();
  cooldown = 0.36;
  syncHud();
}

function doShake() {
  if (shakes <= 0 || gameOver) return;
  shakes -= 1;
  shakeAnim = 0.42;
  for (const b of bodies) {
    b.vy -= 180 + Math.random() * 160;
    b.vx += (Math.random() - 0.5) * 260;
  }
  audio.splash();
  statusEl.textContent = 'Basket jiggled! Watch for surprise chain merges!';
  syncHud();
}

function doUndo() {
  if (!relaxed || !undoSnapshot || gameOver) return;
  bodies = undoSnapshot.bodies.map((b) => ({ ...b }));
  score = undoSnapshot.score;
  bestTier = undoSnapshot.bestTier;
  currentTier = undoSnapshot.currentTier;
  nextTier = undoSnapshot.nextTier;
  secondNextTier = undoSnapshot.secondNextTier;
  undoSnapshot = null;
  dangerTimer = 0;
  audio.note(62, 0.16);
  statusEl.textContent = 'Last drop undone. Take your time!';
  syncHud();
}

function stepPhysics(dt) {
  const items = theme().items;
  const substeps = 6;
  const subDt = dt / substeps;

  for (let s = 0; s < substeps; s++) {
    for (const b of bodies) {
      b.vy += GRAVITY * subDt;
      b.x += b.vx * subDt;
      b.y += b.vy * subDt;
      b.angle += b.va * subDt;
      b.vx *= 0.998;
      b.vy *= 0.999;
      b.va *= 0.992;

      const r = items[b.tier].r;
      if (b.x - r < BOX_LEFT) {
        b.x = BOX_LEFT + r;
        b.vx = Math.abs(b.vx) * 0.25;
      } else if (b.x + r > BOX_RIGHT) {
        b.x = BOX_RIGHT - r;
        b.vx = -Math.abs(b.vx) * 0.25;
      }
      if (b.y + r > BOX_BOTTOM) {
        b.y = BOX_BOTTOM - r;
        b.vy = -Math.abs(b.vy) * 0.2;
        b.vx *= 0.94;
        b.va = b.vx / r;
      }
    }

    const mergedIds = new Set();
    const spawned = [];

    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      if (mergedIds.has(a.id)) continue;
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j];
        if (mergedIds.has(b.id)) continue;
        const ra = items[a.tier].r;
        const rb = items[b.tier].r;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;
        const minDist = ra + rb;

        if (distSq < minDist * minDist) {
          if (a.tier === b.tier && a.tier < items.length - 1) {
            mergedIds.add(a.id);
            mergedIds.add(b.id);
            const nextT = a.tier + 1;
            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2;
            spawned.push({
              id: nextId++,
              tier: nextT,
              x: mx,
              y: my,
              vx: (a.vx + b.vx) * 0.35,
              vy: Math.min(-75, (a.vy + b.vy) * 0.35),
              angle: 0,
              va: (Math.random() - 0.5) * 1.2,
              age: 0.35,
              scale: 1.26,
            });
            combo = comboTimer > 0 ? combo + 1 : 1;
            comboTimer = 1.1;
            const gained = items[nextT].pts * Math.min(4, combo);
            score += gained;
            if (score >= nextShakeMilestone) {
              shakes += 1;
              nextShakeMilestone += 450;
            }
            if (nextT > bestTier) bestTier = nextT;
            spawnBurst(mx, my, items[nextT].c1, 14 + nextT * 2);
            popups.push({
              x: mx,
              y: my - 10,
              text: combo > 1 ? `+${gained} (${combo}x!)` : `+${gained}`,
              color: '#ffe999',
              life: 0.95,
            });
            audio.pop(60 + nextT * 2 + Math.min(6, combo), 1.5);
            if (nextT === items.length - 1 && !wonWatermelon) {
              wonWatermelon = true;
              audio.fanfare();
              spawnBurst(mx, my, '#fff4a3', 42);
              statusEl.textContent = `You created the giant ${items[nextT].name}! Keep playing for a mega score!`;
              live.submit(score, `${theme().name} · ${items[nextT].name}`);
            }
            syncHud();
            break;
          }

          const dist = Math.sqrt(distSq) || 0.001;
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = minDist - dist;
          const ma = ra * ra;
          const mb = rb * rb;
          const total = ma + mb;
          const ratioA = mb / total;
          const ratioB = ma / total;

          a.x -= nx * overlap * ratioA;
          a.y -= ny * overlap * ratioA;
          b.x += nx * overlap * ratioB;
          b.y += ny * overlap * ratioB;

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const vn = rvx * nx + rvy * ny;
          if (vn < 0) {
            const impulse = -(1 + 0.16) * vn;
            a.vx -= impulse * nx * ratioA;
            a.vy -= impulse * ny * ratioA;
            b.vx += impulse * nx * ratioB;
            b.vy += impulse * ny * ratioB;
          }
        }
      }
    }

    if (mergedIds.size > 0) {
      bodies = bodies.filter((b) => !mergedIds.has(b.id)).concat(spawned);
    }
  }

  let overflowing = false;
  const dangerY = relaxed ? BOX_TOP - 8 : BOX_TOP + 10;
  for (const b of bodies) {
    b.age += dt;
    b.scale += (1 - b.scale) * Math.min(1, dt * 11);
    const r = items[b.tier].r;
    if (b.age > 1.15 && b.y - r < dangerY) {
      overflowing = true;
    }
  }
  if (overflowing) {
    dangerTimer += dt;
    if (dangerTimer > (relaxed ? 3.2 : 2.1)) {
      gameOver = true;
      audio.errorBuzz();
      statusEl.textContent = `Basket full! Final score: ${score}. Tap Restart to play again.`;
      live.submit(score, theme().name);
      syncHud();
    }
  } else {
    dangerTimer = Math.max(0, dangerTimer - dt * 2);
  }
}

function drawOrb(x, y, tierIdx, angle, scale = 1) {
  const spec = theme().items[tierIdx];
  const r = spec.r * scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.32, r * 0.1, 0, 0, r);
  grad.addColorStop(0, spec.c1);
  grad.addColorStop(1, spec.c2);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = Math.max(2, r * 0.065);
  ctx.strokeStyle = '#11203366';
  ctx.stroke();

  if (themeKey === 'orchard' && tierIdx >= 9) {
    ctx.strokeStyle = '#14582f55';
    ctx.lineWidth = r * 0.1;
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.arc(k * r * 0.35, 0, r * 0.65, -0.8, 0.8);
      ctx.stroke();
    }
  }
  if (themeKey === 'planets' && tierIdx === 8) {
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.4, r * 0.3, -0.25, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffe9a8cc';
    ctx.lineWidth = 6;
    ctx.stroke();
  }

  // Cute leaf or gloss highlight
  ctx.beginPath();
  ctx.ellipse(-r * 0.32, -r * 0.36, r * 0.22, r * 0.12, -0.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff66';
  ctx.fill();

  if (themeKey === 'orchard') {
    ctx.beginPath();
    ctx.ellipse(r * 0.18, -r * 0.94, r * 0.22, r * 0.11, 0.45, 0, Math.PI * 2);
    ctx.fillStyle = spec.leaf;
    ctx.fill();
  }

  // Smiling face
  const eyeOffset = r * 0.27;
  const eyeR = Math.max(2, r * 0.09);
  ctx.fillStyle = '#182233';
  ctx.beginPath();
  ctx.arc(-eyeOffset, -r * 0.05, eyeR, 0, Math.PI * 2);
  ctx.arc(eyeOffset, -r * 0.05, eyeR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-eyeOffset + eyeR * 0.3, -r * 0.08, eyeR * 0.35, 0, Math.PI * 2);
  ctx.arc(eyeOffset + eyeR * 0.3, -r * 0.08, eyeR * 0.35, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, r * 0.08, r * 0.22, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.strokeStyle = '#182233';
  ctx.lineWidth = Math.max(1.8, r * 0.065);
  ctx.stroke();

  ctx.restore();
}

function draw() {
  const th = theme();
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, th.bgTop);
  bg.addColorStop(1, th.bgBot);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  if (shakeAnim > 0) {
    ctx.translate(Math.sin(shakeAnim * 48) * 11, Math.cos(shakeAnim * 36) * 5);
  }

  // Basket interior
  ctx.fillStyle = '#0d1b2cc8';
  ctx.beginPath();
  ctx.roundRect(BOX_LEFT, BOX_TOP, BOX_RIGHT - BOX_LEFT, BOX_BOTTOM - BOX_TOP, 20);
  ctx.fill();

  // Danger line
  ctx.save();
  ctx.setLineDash([10, 8]);
  ctx.strokeStyle = dangerTimer > 0.25 ? '#ff7070' : '#ffe49e88';
  ctx.lineWidth = dangerTimer > 0.25 ? 4 : 2.5;
  ctx.beginPath();
  ctx.moveTo(BOX_LEFT + 12, BOX_TOP + 10);
  ctx.lineTo(BOX_RIGHT - 12, BOX_TOP + 10);
  ctx.stroke();
  ctx.restore();

  // Aim line & preview orb
  if (!gameOver) {
    const curSpec = th.items[currentTier];
    const ax = Math.max(BOX_LEFT + curSpec.r + 4, Math.min(BOX_RIGHT - curSpec.r - 4, dropX));
    ctx.save();
    ctx.setLineDash([6, 8]);
    ctx.strokeStyle = '#fff5d466';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ax, BOX_TOP - 28);
    ctx.lineTo(ax, BOX_BOTTOM - 8);
    ctx.stroke();
    ctx.restore();

    if (cooldown <= 0.08) {
      drawOrb(ax, BOX_TOP - 32, currentTier, 0, 1);
    }
  }

  for (const b of bodies) {
    drawOrb(b.x, b.y, b.tier, b.angle, b.scale);
  }

  // Basket wooden rim
  ctx.lineWidth = 8;
  ctx.strokeStyle = th.rim;
  ctx.beginPath();
  ctx.moveTo(BOX_LEFT, BOX_TOP);
  ctx.lineTo(BOX_LEFT, BOX_BOTTOM - 14);
  ctx.quadraticCurveTo(BOX_LEFT, BOX_BOTTOM, BOX_LEFT + 14, BOX_BOTTOM);
  ctx.lineTo(BOX_RIGHT - 14, BOX_BOTTOM);
  ctx.quadraticCurveTo(BOX_RIGHT, BOX_BOTTOM, BOX_RIGHT, BOX_BOTTOM - 14);
  ctx.lineTo(BOX_RIGHT, BOX_TOP);
  ctx.stroke();

  // Particles
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Floating score popups
  ctx.textAlign = 'center';
  ctx.font = '800 20px Trebuchet MS, sans-serif';
  for (const pop of popups) {
    ctx.globalAlpha = Math.max(0, pop.life);
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, pop.x, pop.y);
  }
  ctx.globalAlpha = 1;

  if (gameOver) {
    ctx.fillStyle = '#0a1628b8';
    ctx.fillRect(BOX_LEFT, BOX_TOP, BOX_RIGHT - BOX_LEFT, BOX_BOTTOM - BOX_TOP);
    ctx.fillStyle = '#ffe599';
    ctx.font = '900 38px Georgia, serif';
    ctx.fillText('Basket Full!', W / 2, H / 2 - 22);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 24px Trebuchet MS, sans-serif';
    ctx.fillText(`Score: ${score}`, W / 2, H / 2 + 24);
  }

  ctx.restore();
}

function pointerToX(e) {
  const rect = canvas.getBoundingClientRect();
  return ((e.clientX - rect.left) * W) / rect.width;
}

canvas.addEventListener('pointerdown', (e) => {
  dropX = pointerToX(e);
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.buttons > 0 || e.pointerType === 'mouse') {
    dropX = pointerToX(e);
  }
});
canvas.addEventListener('pointerup', (e) => {
  dropX = pointerToX(e);
  dropCurrent();
});

window.addEventListener('keydown', (e) => {
  if (live.resting() || gameOver) return;
  if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
    dropX = Math.max(BOX_LEFT + 20, dropX - 24);
    e.preventDefault();
  } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') {
    dropX = Math.min(BOX_RIGHT - 20, dropX + 24);
    e.preventDefault();
  } else if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'Enter') {
    if (!e.target?.matches?.('button,select,a')) {
      dropCurrent();
      e.preventDefault();
    }
  }
});

themeSelect.onchange = () => {
  themeKey = themeSelect.value;
  syncHud();
};
relaxedBtn.onclick = () => {
  relaxed = !relaxed;
  relaxedBtn.textContent = relaxed ? 'Cozy Mode: On' : 'Cozy Mode: Off';
  relaxedBtn.setAttribute('aria-pressed', String(relaxed));
  syncHud();
};

let prevTime = performance.now();
function loop(now) {
  const dt = Math.min(0.04, (now - prevTime) / 1000);
  prevTime = now;
  if (!live.resting()) {
    cooldown = Math.max(0, cooldown - dt);
    comboTimer = Math.max(0, comboTimer - dt);
    if (comboTimer <= 0) combo = 0;
    shakeAnim = Math.max(0, shakeAnim - dt);
    if (!gameOver) stepPhysics(dt);
    for (const p of particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 380 * dt;
    }
    particles = particles.filter((p) => p.life > 0);
    for (const pop of popups) {
      pop.life -= dt;
      pop.y -= 44 * dt;
    }
    popups = popups.filter((p) => p.life > 0);
  }
  draw();
  requestAnimationFrame(loop);
}

resetGame();
requestAnimationFrame(loop);
