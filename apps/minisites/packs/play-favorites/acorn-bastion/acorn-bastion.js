import { mountSession, node, button } from '../shared/kidnet-play.js';
import * as audio from '../shared/audio.js';

const W = 880;
const H = 560;

const MAPS = [
  {
    name: 'Clover Creek',
    points: [
      [-30, 140], [220, 140], [220, 420], [500, 420], [500, 150], [720, 150], [720, 360], [910, 360],
    ],
  },
  {
    name: 'Spiral Grove',
    points: [
      [-30, 90], [760, 90], [760, 470], [130, 470], [130, 210], [600, 210], [600, 350], [320, 350], [320, 285], [910, 285],
    ],
  },
  {
    name: 'Twin Bridges',
    points: [
      [-30, 280], [170, 280], [170, 110], [430, 110], [430, 450], [690, 450], [690, 220], [910, 220],
    ],
  },
  {
    name: 'Pine Switchback',
    points: [
      [-30, 95], [780, 95], [780, 225], [110, 225], [110, 355], [780, 355], [780, 475], [-30, 475],
    ],
  },
  {
    name: 'Autumn Fortress',
    points: [
      [-30, 460], [190, 460], [190, 130], [390, 130], [390, 340], [580, 340], [580, 120], [760, 120], [760, 455], [910, 455],
    ],
  },
];

const TOWER_TYPES = {
  archer: {
    name: 'Acorn Archer',
    short: 'Archer',
    cost: 45,
    color: '#d9934c',
    accent: '#63371a',
    range: 145,
    rate: 0.62,
    dmg: 22,
    desc: 'Crisp fast acorns with great range.',
  },
  owl: {
    name: 'Frost Owl',
    short: 'Frost Owl',
    cost: 65,
    color: '#6dd8ff',
    accent: '#1b5080',
    range: 125,
    rate: 1.05,
    dmg: 14,
    slow: 0.48,
    desc: 'Chills nearby beetles so every tower hits longer.',
  },
  hive: {
    name: 'Honey Hive',
    short: 'Honey Hive',
    cost: 80,
    color: '#ffce4f',
    accent: '#9c5a18',
    range: 130,
    rate: 1.25,
    dmg: 26,
    splash: 66,
    desc: 'Sticky honey bursts splash groups of beetles.',
  },
  lantern: {
    name: 'Sun Lantern',
    short: 'Sun Lantern',
    cost: 105,
    color: '#fff196',
    accent: '#c9781c',
    range: 165,
    rate: 0.95,
    dmg: 28,
    chains: 3,
    desc: 'Sunbeams chain across 3 beetles at once!',
  },
};

const WAVES = [
  [{ type: 'scout', count: 8, gap: 0.9 }],
  [{ type: 'scout', count: 12, gap: 0.72 }],
  [{ type: 'scout', count: 8, gap: 0.65 }, { type: 'speedy', count: 6, gap: 0.55 }],
  [{ type: 'armored', count: 6, gap: 1.1 }, { type: 'scout', count: 10, gap: 0.55 }],
  [{ type: 'speedy', count: 12, gap: 0.45 }, { type: 'balloon', count: 6, gap: 0.85 }],
  [{ type: 'armored', count: 10, gap: 0.85 }, { type: 'balloon', count: 8, gap: 0.7 }],
  [{ type: 'scout', count: 14, gap: 0.4 }, { type: 'speedy', count: 12, gap: 0.4 }, { type: 'armored', count: 6, gap: 0.75 }],
  [{ type: 'balloon', count: 14, gap: 0.52 }, { type: 'armored', count: 10, gap: 0.7 }],
  [{ type: 'speedy', count: 16, gap: 0.35 }, { type: 'armored', count: 12, gap: 0.65 }],
  [{ type: 'boss', count: 1, gap: 1.2 }, { type: 'speedy', count: 12, gap: 0.45 }, { type: 'balloon', count: 10, gap: 0.55 }],
  [{ type: 'armored', count: 16, gap: 0.55 }, { type: 'balloon', count: 14, gap: 0.45 }, { type: 'boss', count: 1, gap: 1.5 }],
  [{ type: 'boss', count: 2, gap: 2.2 }, { type: 'armored', count: 14, gap: 0.5 }, { type: 'speedy', count: 18, gap: 0.32 }],
];

const ENEMY_SPECS = {
  scout: { name: 'Scout Beetle', hp: 46, speed: 74, reward: 10, r: 15, color: '#e85b5b' },
  speedy: { name: 'Zippy Ladybug', hp: 36, speed: 122, reward: 12, r: 13, color: '#ff8a3d' },
  armored: { name: 'Tin Tank Bug', hp: 145, speed: 52, reward: 18, r: 19, color: '#5f7bd1' },
  balloon: { name: 'Balloon Bug', hp: 85, speed: 92, reward: 15, r: 17, color: '#cc6de8' },
  boss: { name: 'Clockwork King', hp: 620, speed: 44, reward: 70, r: 27, color: '#ffd15c' },
};

const main = node('main');
const hud = node('div', '', 'hud');
const title = node('h1', 'Acorn Bastion Defense');
const mapSelect = node('select');
MAPS.forEach((m, i) => mapSelect.add(new Option(m.name, String(i))));
mapSelect.setAttribute('aria-label', 'Choose woodland map');
const speedBtn = node('button', 'Speed: 1×');
hud.append(title, mapSelect, speedBtn);

const stage = node('section', '', 'stage');
const canvas = node('canvas');
canvas.width = W;
canvas.height = H;
canvas.tabIndex = 0;
canvas.setAttribute('aria-label', 'Acorn Bastion Defense battlefield');
stage.append(canvas);
const ctx = canvas.getContext('2d');

const panel = node('aside');
const stats = node('div', '', 'stats-grid');
const acornVal = node('strong', '120');
const heartVal = node('strong', '20');
const waveVal = node('strong', '0 / 12');
const scoreVal = node('strong', '0');
for (const [k, el] of [
  ['Acorns', acornVal],
  ['Berries', heartVal],
  ['Wave', waveVal],
  ['Score', scoreVal],
]) {
  const b = node('div', '', 'stat-box');
  b.append(node('span', k), el);
  stats.append(b);
}

const shopRow = node('div', '', 'row');
const shopButtons = {};
for (const [key, spec] of Object.entries(TOWER_TYPES)) {
  shopButtons[key] = button(shopRow, `${spec.short} (${spec.cost})`, () => {
    placingType = placingType === key ? null : key;
    selectedTower = null;
    syncUi();
  });
}

const actionRow = node('div', '', 'row');
const waveBtn = button(actionRow, '▶ Send Wave 1', () => startNextWave(), 'primary');
const upgradeBtn = button(actionRow, '⬆ Upgrade', () => upgradeSelected());
const sellBtn = button(actionRow, 'Sell', () => sellSelected());
button(actionRow, '↻ Restart', () => resetMap());

const statusEl = node('div', '', 'status');
const bestEl = node('div', '', 'best');
panel.append(stats, shopRow, actionRow, statusEl, bestEl);
main.append(hud, stage, panel);

const live = mountSession(main, bestEl);

let mapIndex = 0;
let acorns = 120;
let hearts = 20;
let score = 0;
let waveIndex = 0;
let gameSpeed = 1;
let placingType = 'archer';
let selectedTower = null;
let hoverPos = null;
let towers = [];
let enemies = [];
let shots = [];
let beams = [];
let sparks = [];
let spawnQueue = [];
let spawnTimer = 0;
let waveRunning = false;
let gameOver = false;
let victory = false;

function currentPath() {
  return MAPS[mapIndex].points;
}

function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function canPlaceAt(x, y) {
  if (x < 34 || x > W - 34 || y < 34 || y > H - 34) return false;
  const pts = currentPath();
  for (let i = 0; i < pts.length - 1; i++) {
    if (pointToSegmentDist(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) < 46) return false;
  }
  for (const t of towers) {
    if (Math.hypot(t.x - x, t.y - y) < 48) return false;
  }
  return true;
}

function towerStats(t) {
  const base = TOWER_TYPES[t.type];
  const mult = 1 + (t.level - 1) * 0.48;
  return {
    range: base.range + (t.level - 1) * 24,
    rate: base.rate / (1 + (t.level - 1) * 0.16),
    dmg: Math.round(base.dmg * mult),
    slow: base.slow ? Math.min(0.68, base.slow + (t.level - 1) * 0.09) : 0,
    splash: base.splash ? base.splash + (t.level - 1) * 18 : 0,
    chains: base.chains ? base.chains + (t.level - 1) : 0,
    upgradeCost: Math.round(base.cost * (0.85 * t.level)),
  };
}

function syncUi() {
  acornVal.textContent = String(acorns);
  heartVal.textContent = String(hearts);
  waveVal.textContent = `${waveIndex} / ${WAVES.length}`;
  scoreVal.textContent = String(score);
  speedBtn.textContent = `Speed: ${gameSpeed}×`;
  speedBtn.setAttribute('aria-pressed', String(gameSpeed === 2));

  for (const [key, btn] of Object.entries(shopButtons)) {
    const cost = TOWER_TYPES[key].cost;
    btn.setAttribute('aria-pressed', String(placingType === key));
    btn.disabled = acorns < cost || gameOver || victory;
  }

  waveBtn.disabled = waveRunning || gameOver || victory;
  waveBtn.textContent =
    waveIndex < WAVES.length ? `▶ Send Wave ${waveIndex + 1}` : 'All Waves Cleared!';

  if (selectedTower) {
    const st = towerStats(selectedTower);
    const maxLvl = selectedTower.level >= 3;
    upgradeBtn.hidden = false;
    sellBtn.hidden = false;
    upgradeBtn.disabled = maxLvl || acorns < st.upgradeCost || gameOver;
    upgradeBtn.textContent = maxLvl ? '★ Max Level' : `⬆ Upgrade (${st.upgradeCost})`;
    const refund = Math.round(selectedTower.spent * 0.75);
    sellBtn.textContent = `Sell (+${refund})`;
    statusEl.textContent = `${TOWER_TYPES[selectedTower.type].name} Lv.${selectedTower.level} — Dmg ${st.dmg}, Range ${st.range}. ${TOWER_TYPES[selectedTower.type].desc}`;
  } else {
    upgradeBtn.hidden = true;
    sellBtn.hidden = true;
    if (!gameOver && !victory) {
      statusEl.textContent = placingType
        ? `Tap the meadow to place ${TOWER_TYPES[placingType].name}: ${TOWER_TYPES[placingType].desc}`
        : 'Tap any placed tower to upgrade it, or pick a tower above.';
    }
  }
}

function resetMap() {
  acorns = 120;
  hearts = 20;
  score = 0;
  waveIndex = 0;
  towers = [];
  enemies = [];
  shots = [];
  beams = [];
  sparks = [];
  spawnQueue = [];
  spawnTimer = 0;
  waveRunning = false;
  gameOver = false;
  victory = false;
  selectedTower = null;
  placingType = 'archer';
  syncUi();
}

function startNextWave() {
  if (waveRunning || waveIndex >= WAVES.length || gameOver || victory) return;
  const groups = WAVES[waveIndex];
  spawnQueue = [];
  for (const g of groups) {
    for (let i = 0; i < g.count; i++) {
      spawnQueue.push({ type: g.type, gap: g.gap });
    }
  }
  waveIndex += 1;
  waveRunning = true;
  spawnTimer = 0.05;
  audio.chime(67);
  syncUi();
}

function upgradeSelected() {
  if (!selectedTower || selectedTower.level >= 3) return;
  const st = towerStats(selectedTower);
  if (acorns < st.upgradeCost) return;
  acorns -= st.upgradeCost;
  selectedTower.spent += st.upgradeCost;
  selectedTower.level += 1;
  audio.flourish();
  burst(selectedTower.x, selectedTower.y, '#ffe896', 16);
  syncUi();
}

function sellSelected() {
  if (!selectedTower) return;
  acorns += Math.round(selectedTower.spent * 0.75);
  towers = towers.filter((t) => t !== selectedTower);
  selectedTower = null;
  audio.pop(54, 0.8);
  syncUi();
}

function burst(x, y, color, count = 12) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 45 + Math.random() * 140;
    sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, color, life: 0.45 + Math.random() * 0.25 });
  }
}

function damageEnemy(enemy, dmg, slowAmount = 0) {
  if (enemy.dead) return;
  enemy.hp -= dmg;
  if (slowAmount > 0) {
    enemy.slow = Math.max(enemy.slow, slowAmount);
    enemy.slowTimer = 2.0;
  }
  if (enemy.hp <= 0) {
    enemy.dead = true;
    acorns += enemy.reward;
    score += enemy.reward * 5;
    burst(enemy.x, enemy.y, enemy.color, 14);
    audio.pop(64 + Math.random() * 8, 1.3);
    syncUi();
  }
}

function update(dt) {
  const scaledDt = dt * gameSpeed;
  if (gameOver || victory) return;

  if (spawnQueue.length > 0) {
    spawnTimer -= scaledDt;
    if (spawnTimer <= 0) {
      const next = spawnQueue.shift();
      const spec = ENEMY_SPECS[next.type];
      const hpScale = 1 + (waveIndex - 1) * 0.14;
      const start = currentPath()[0];
      enemies.push({
        type: next.type,
        x: start[0],
        y: start[1],
        seg: 0,
        progress: 0,
        hp: Math.round(spec.hp * hpScale),
        maxHp: Math.round(spec.hp * hpScale),
        speed: spec.speed,
        reward: spec.reward,
        r: spec.r,
        color: spec.color,
        slow: 0,
        slowTimer: 0,
        dead: false,
      });
      spawnTimer = next.gap;
    }
  }

  const pts = currentPath();
  for (const e of enemies) {
    if (e.dead) continue;
    if (e.slowTimer > 0) {
      e.slowTimer -= scaledDt;
      if (e.slowTimer <= 0) e.slow = 0;
    }
    const move = e.speed * (1 - e.slow) * scaledDt;
    e.progress += move;
    let rem = move;
    while (rem > 0 && e.seg < pts.length - 1) {
      const tx = pts[e.seg + 1][0];
      const ty = pts[e.seg + 1][1];
      const dist = Math.hypot(tx - e.x, ty - e.y);
      if (dist <= rem) {
        e.x = tx;
        e.y = ty;
        e.seg += 1;
        rem -= dist;
      } else {
        e.x += ((tx - e.x) / dist) * rem;
        e.y += ((ty - e.y) / dist) * rem;
        rem = 0;
      }
    }
    if (e.seg >= pts.length - 1) {
      e.dead = true;
      hearts = Math.max(0, hearts - (e.type === 'boss' ? 4 : 1));
      audio.errorBuzz();
      if (hearts <= 0) {
        gameOver = true;
        statusEl.textContent = `The clockwork beetles reached the berry patch! Final score: ${score}.`;
        live.submit(score, `${MAPS[mapIndex].name} · Wave ${waveIndex}`);
      }
      syncUi();
    }
  }
  enemies = enemies.filter((e) => !e.dead);

  for (const t of towers) {
    const st = towerStats(t);
    t.cool = Math.max(0, t.cool - scaledDt);
    if (t.cool > 0) continue;

    let target = null;
    for (const e of enemies) {
      if (Math.hypot(e.x - t.x, e.y - t.y) <= st.range) {
        if (!target || e.progress > target.progress) target = e;
      }
    }
    if (!target) continue;

    t.cool = st.rate;
    t.angle = Math.atan2(target.y - t.y, target.x - t.x);

    if (t.type === 'owl') {
      for (const e of enemies) {
        if (Math.hypot(e.x - t.x, e.y - t.y) <= st.range) {
          damageEnemy(e, st.dmg, st.slow);
        }
      }
      beams.push({ kind: 'ring', x: t.x, y: t.y, r: st.range, color: '#7be5ff', life: 0.25 });
      audio.note(78, 0.14, audio.clock(), 0.2, 'triangle');
    } else if (t.type === 'lantern') {
      const hit = [target];
      let prev = target;
      for (let c = 1; c < st.chains; c++) {
        let bestNext = null;
        let bestD = 120;
        for (const e of enemies) {
          if (hit.includes(e) || e.dead) continue;
          const d = Math.hypot(e.x - prev.x, e.y - prev.y);
          if (d < bestD) {
            bestD = d;
            bestNext = e;
          }
        }
        if (!bestNext) break;
        hit.push(bestNext);
        prev = bestNext;
      }
      const chainPts = [[t.x, t.y], ...hit.map((e) => [e.x, e.y])];
      beams.push({ kind: 'chain', pts: chainPts, color: '#fff08a', life: 0.22 });
      for (const e of hit) damageEnemy(e, st.dmg);
      audio.chime(76);
    } else {
      shots.push({
        x: t.x,
        y: t.y,
        target,
        speed: t.type === 'hive' ? 360 : 520,
        dmg: st.dmg,
        splash: st.splash,
        color: TOWER_TYPES[t.type].color,
      });
      audio.note(t.type === 'hive' ? 58 : 72, 0.08, audio.clock(), 0.18, 'triangle');
    }
  }

  for (const s of shots) {
    if (s.target.dead) {
      s.done = true;
      continue;
    }
    const dx = s.target.x - s.x;
    const dy = s.target.y - s.y;
    const dist = Math.hypot(dx, dy);
    const step = s.speed * scaledDt;
    if (dist <= step + s.target.r) {
      s.done = true;
      if (s.splash > 0) {
        beams.push({ kind: 'ring', x: s.target.x, y: s.target.y, r: s.splash, color: '#ffd35c', life: 0.2 });
        for (const e of enemies) {
          if (Math.hypot(e.x - s.target.x, e.y - s.target.y) <= s.splash) {
            damageEnemy(e, s.dmg, 0.25);
          }
        }
      } else {
        damageEnemy(s.target, s.dmg);
      }
    } else {
      s.x += (dx / dist) * step;
      s.y += (dy / dist) * step;
    }
  }
  shots = shots.filter((s) => !s.done);

  for (const b of beams) b.life -= dt;
  beams = beams.filter((b) => b.life > 0);
  for (const p of sparks) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  sparks = sparks.filter((p) => p.life > 0);

  if (waveRunning && spawnQueue.length === 0 && enemies.length === 0 && !gameOver) {
    waveRunning = false;
    acorns += 22 + waveIndex * 4;
    score += 100 * waveIndex;
    audio.flourish();
    if (waveIndex >= WAVES.length) {
      victory = true;
      score += hearts * 25;
      audio.fanfare();
      statusEl.textContent = `Victory! You defended ${MAPS[mapIndex].name} with ${hearts} berries left! Final score: ${score}.`;
      live.submit(score, MAPS[mapIndex].name);
    } else {
      statusEl.textContent = `Wave ${waveIndex} cleared! Bonus acorns earned — upgrade or place towers, then send Wave ${waveIndex + 1}.`;
      live.submit(score, `${MAPS[mapIndex].name} · Wave ${waveIndex}`);
    }
    syncUi();
  }
}

function draw() {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#448a5c');
  bg.addColorStop(1, '#26543d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Decorative meadow tufts
  ctx.fillStyle = '#5ab07155';
  for (let i = 0; i < 24; i++) {
    const tx = (i * 157) % W;
    const ty = (i * 97) % H;
    ctx.beginPath();
    ctx.arc(tx, ty, 12 + (i % 4) * 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Road
  const pts = currentPath();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.strokeStyle = '#754e2b';
  ctx.lineWidth = 54;
  ctx.stroke();
  ctx.strokeStyle = '#e5c48c';
  ctx.lineWidth = 42;
  ctx.stroke();

  // Placement ghost
  if (placingType && hoverPos && !gameOver && !victory) {
    const valid = canPlaceAt(hoverPos.x, hoverPos.y) && acorns >= TOWER_TYPES[placingType].cost;
    ctx.beginPath();
    ctx.arc(hoverPos.x, hoverPos.y, TOWER_TYPES[placingType].range, 0, Math.PI * 2);
    ctx.fillStyle = valid ? '#89f5d728' : '#ff6b6b28';
    ctx.fill();
    ctx.strokeStyle = valid ? '#89f5d7aa' : '#ff6b6baa';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Selected tower range
  if (selectedTower) {
    const st = towerStats(selectedTower);
    ctx.beginPath();
    ctx.arc(selectedTower.x, selectedTower.y, st.range, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe99422';
    ctx.fill();
    ctx.strokeStyle = '#ffe994aa';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  // Towers
  for (const t of towers) {
    const spec = TOWER_TYPES[t.type];
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.fillStyle = '#0f261b66';
    ctx.beginPath();
    ctx.ellipse(0, 18, 22, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = spec.color;
    ctx.strokeStyle = t === selectedTower ? '#ffffff' : spec.accent;
    ctx.lineWidth = t === selectedTower ? 4 : 3;
    ctx.beginPath();
    ctx.arc(0, 0, 20 + t.level * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cute turret indicator
    ctx.rotate(t.angle || 0);
    ctx.fillStyle = spec.accent;
    ctx.fillRect(6, -4, 16, 8);
    ctx.restore();

    // Level stars
    ctx.fillStyle = '#fff5b8';
    ctx.font = '700 13px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('★'.repeat(t.level), t.x, t.y - 26);
  }

  // Enemies
  for (const e of enemies) {
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.fillStyle = e.slow > 0 ? '#85e4ff' : e.color;
    ctx.strokeStyle = '#1b1d30';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, e.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cute eyes
    ctx.fillStyle = '#1b1d30';
    ctx.beginPath();
    ctx.arc(-4, -3, 2.5, 0, Math.PI * 2);
    ctx.arc(4, -3, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // HP bar
    const bw = e.r * 2.1;
    ctx.fillStyle = '#0d1a2acc';
    ctx.fillRect(-bw / 2, -e.r - 11, bw, 5);
    ctx.fillStyle = '#7ff0a1';
    ctx.fillRect(-bw / 2, -e.r - 11, bw * Math.max(0, e.hp / e.maxHp), 5);
    ctx.restore();
  }

  // Shots & beams
  for (const s of shots) {
    ctx.fillStyle = s.color;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  for (const b of beams) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, b.life * 4);
    if (b.kind === 'ring') {
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * (1.05 - b.life), 0, Math.PI * 2);
      ctx.stroke();
    } else if (b.kind === 'chain') {
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      b.pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();
    }
    ctx.restore();
  }
  for (const p of sparks) {
    ctx.globalAlpha = Math.max(0, p.life * 2);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function toBoard(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: ((e.clientX - rect.left) * W) / rect.width, y: ((e.clientY - rect.top) * H) / rect.height };
}

canvas.addEventListener('pointermove', (e) => {
  hoverPos = toBoard(e);
});
canvas.addEventListener('pointerleave', () => {
  hoverPos = null;
});
canvas.addEventListener('pointerdown', (e) => {
  if (live.resting() || gameOver || victory) return;
  const pos = toBoard(e);
  const existing = towers.find((t) => Math.hypot(t.x - pos.x, t.y - pos.y) <= 28);
  if (existing) {
    selectedTower = existing;
    placingType = null;
    audio.pop(66, 1.1);
    syncUi();
    return;
  }
  if (placingType) {
    const cost = TOWER_TYPES[placingType].cost;
    if (acorns >= cost && canPlaceAt(pos.x, pos.y)) {
      acorns -= cost;
      const placed = { type: placingType, x: pos.x, y: pos.y, level: 1, spent: cost, cool: 0, angle: 0 };
      towers.push(placed);
      selectedTower = placed;
      burst(pos.x, pos.y, TOWER_TYPES[placingType].color, 10);
      audio.pop(70, 1.3);
      syncUi();
    } else {
      audio.errorBuzz();
      statusEl.textContent = acorns < cost ? 'Not enough acorns yet!' : 'Place towers on the green meadow beside the road.';
    }
  } else {
    selectedTower = null;
    syncUi();
  }
});

mapSelect.onchange = () => {
  mapIndex = Number(mapSelect.value);
  resetMap();
};
speedBtn.onclick = () => {
  gameSpeed = gameSpeed === 1 ? 2 : 1;
  syncUi();
};

let prev = performance.now();
function loop(now) {
  const dt = Math.min(0.045, (now - prev) / 1000);
  prev = now;
  if (!live.resting()) update(dt);
  draw();
  requestAnimationFrame(loop);
}

resetMap();
requestAnimationFrame(loop);
