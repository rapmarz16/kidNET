import { mountSession, node, button } from '../shared/kidnet-play.js';
import * as audio from '../shared/audio.js';

const W = 720;
const H = 620;
const WATER_Y = 148;

const SPECIES = [
  { id: 'clownfish', name: 'Clownfish', zone: 0, minD: 6, maxD: 42, val: 12, r: 19, c1: '#ff9040', c2: '#fff', fact: 'Clownfish live safely inside stinging sea anemones thanks to a special mucus coat.' },
  { id: 'tang', name: 'Blue Tang', zone: 0, minD: 8, maxD: 48, val: 15, r: 20, c1: '#3b82f6', c2: '#ffe14d', fact: 'Blue tangs nibble algae off coral reefs, keeping the coral healthy and bright.' },
  { id: 'seahorse', name: 'Golden Seahorse', zone: 0, minD: 12, maxD: 54, val: 22, r: 18, c1: '#ffd45c', c2: '#e68c2e', fact: 'Seahorse dads carry the babies in a cozy belly pouch until they hatch!' },
  { id: 'starfish', name: 'Sunburst Starfish', zone: 0, minD: 16, maxD: 60, val: 18, r: 21, c1: '#ff6f91', c2: '#ffd080', fact: 'Many starfish can gently regrow an arm if a predator nibbles it.' },
  { id: 'parrotfish', name: 'Rainbow Parrotfish', zone: 0, minD: 20, maxD: 68, val: 24, r: 23, c1: '#42d9a8', c2: '#ff8cb3', fact: 'Parrotfish crunch coral algae and make much of the soft white sand on tropical beaches!' },
  { id: 'turtle', name: 'Green Sea Turtle', zone: 1, minD: 34, maxD: 95, val: 38, r: 28, c1: '#4cc473', c2: '#1f6e40', fact: 'Sea turtles can navigate thousands of miles across oceans using Earth’s magnetic field.' },
  { id: 'puffer', name: 'Sunny Pufferfish', zone: 1, minD: 38, maxD: 102, val: 32, r: 23, c1: '#ffe678', c2: '#c98a2c', fact: 'When startled, pufferfish gulp water to puff up like a spiky beach ball.' },
  { id: 'octopus', name: 'Clever Octopus', zone: 1, minD: 48, maxD: 125, val: 52, r: 26, c1: '#e85d88', c2: '#ffbed3', fact: 'An octopus has three hearts, blue blood, and can solve jar-lid puzzles!' },
  { id: 'manta', name: 'Gliding Manta Ray', zone: 1, minD: 56, maxD: 138, val: 64, r: 31, c1: '#3d5a80', c2: '#bce4ff', fact: 'Manta rays have the largest brain-to-body size ratio of any fish in the sea.' },
  { id: 'jelly', name: 'Moon Jellyfish', zone: 2, minD: 85, maxD: 185, val: 72, r: 25, c1: '#d99cff', c2: '#f5dbff', fact: 'Moon jellyfish glow softly and drift with currents—they have no brain or bones.' },
  { id: 'narwhal', name: 'Arctic Narwhal', zone: 2, minD: 96, maxD: 198, val: 95, r: 30, c1: '#85b8ff', c2: '#ffe794', fact: 'A narwhal’s unicorn tusk is actually a giant spiral tooth packed with nerve endings!' },
  { id: 'nautilus', name: 'Spiral Nautilus', zone: 2, minD: 108, maxD: 212, val: 88, r: 24, c1: '#f0b889', c2: '#fff2e0', fact: 'Nautiluses have lived in Earth’s oceans for over 450 million years—older than dinosaurs.' },
  { id: 'squid', name: 'Ruby Giant Squid', zone: 3, minD: 145, maxD: 280, val: 140, r: 30, c1: '#e84855', c2: '#ffb8c0', fact: 'Giant squids have eyes as big as dinner plates to spot tiny glimmers in the deep dark.' },
  { id: 'angler', name: 'Lantern Anglerfish', zone: 3, minD: 158, maxD: 295, val: 165, r: 28, c1: '#4c66c9', c2: '#fff6a6', fact: 'Deep-sea anglerfish glow using friendly bioluminescent bacteria inside their lure.' },
  { id: 'dumbo', name: 'Dumbo Octopus', zone: 3, minD: 170, maxD: 300, val: 190, r: 24, c1: '#ff9ec7', c2: '#fff0f7', fact: 'Dumbo octopuses flap cute ear-like fins to glide gently above the deep ocean floor.' },
  { id: 'chest', name: 'Sunken Star Chest', zone: 2, minD: 120, maxD: 300, val: 220, r: 24, c1: '#ffce45', c2: '#9c5a18', fact: 'Historic shipwrecks become artificial coral reefs that shelter hundreds of sea species.' },
];

const main = node('main');
const hud = node('div', '', 'hud');
const title = node('h1', 'Deep Cove Casting');
const guideBtn = node('button', 'Marine Field Guide (0 / 16)');
hud.append(title, guideBtn);

const stage = node('section', '', 'stage');
const canvas = node('canvas');
canvas.width = W;
canvas.height = H;
canvas.tabIndex = 0;
canvas.setAttribute('aria-label', 'Deep Cove Casting ocean view');
stage.append(canvas);
const ctx = canvas.getContext('2d');

const panel = node('aside');
const stats = node('div', '', 'stats-grid');
const shellVal = node('strong', '0');
const depthVal = node('strong', '45 m');
const capVal = node('strong', '4 fish');
const totalVal = node('strong', '0');
for (const [k, el] of [
  ['Shells', shellVal],
  ['Max Depth', depthVal],
  ['Net Size', capVal],
  ['Total Score', totalVal],
]) {
  const b = node('div', '', 'stat-box');
  b.append(node('span', k), el);
  stats.append(b);
}

const castBtn = node('button', 'Cast Line!', 'primary');
const upgRow = node('div', '', 'row');
const depthUpgBtn = button(upgRow, 'Deeper Line', () => buyUpgrade('depth'));
const netUpgBtn = button(upgRow, 'Bigger Net', () => buyUpgrade('net'));
const lureUpgBtn = button(upgRow, 'Glow Lure', () => buyUpgrade('lure'));

const statusEl = node('div', '', 'status');
const guideBox = node('div', '', 'stat-box');
guideBox.hidden = true;
const bestEl = node('div', '', 'best');
panel.append(stats, castBtn, upgRow, statusEl, guideBox, bestEl);
main.append(hud, stage, panel);

const live = mountSession(main, bestEl);

let save = { shells: 0, totalScore: 0, depthLvl: 1, netLvl: 1, lureLvl: 1, caught: [] };
let state = 'ready'; // ready | sinking | reeling
let meterPos = 0.5;
let meterDir = 1;
let hookX = W / 2;
let hookDepth = 0;
let targetDepth = 45;
let cameraDepth = 0;
let hooked = [];
let swimmers = [];
let bubbles = [];
let pointerTargetX = W / 2;
let heldDir = 0;

const maxDepthFor = (lvl) => 45 + (lvl - 1) * 32;
const netCapFor = (lvl) => 3 + lvl;
const upgCost = (base, lvl) => Math.round(base * Math.pow(1.65, lvl - 1));

function renderGuide() {
  guideBox.replaceChildren(node('span', `Marine Field Guide (${save.caught.length} / ${SPECIES.length})`));
  const list = node('div');
  list.style.display = 'grid';
  list.style.gap = '8px';
  list.style.maxHeight = '280px';
  list.style.overflow = 'auto';
  for (const sp of SPECIES) {
    const found = save.caught.includes(sp.id);
    const card = node('div');
    card.style.padding = '8px';
    card.style.borderRadius = '10px';
    card.style.background = found ? '#13314d' : '#0b1829';
    card.style.border = '1px solid #ffffff1c';
    const head = node('strong', found ? `${sp.name} (${sp.minD}–${sp.maxD} m)` : `??? (${sp.minD}–${sp.maxD} m)`);
    head.style.fontSize = '14px';
    head.style.color = found ? '#ffe38f' : '#7b99b5';
    const body = node('p', found ? sp.fact : 'Cast deeper to discover this creature!');
    body.style.fontSize = '13px';
    body.style.color = '#d9ecf7';
    card.append(head, body);
    list.append(card);
  }
  guideBox.append(list);
}

function syncUi() {
  shellVal.textContent = String(save.shells);
  depthVal.textContent = `${maxDepthFor(save.depthLvl)} m`;
  capVal.textContent = `${netCapFor(save.netLvl)} fish`;
  totalVal.textContent = String(save.totalScore);
  guideBtn.textContent = `Marine Field Guide (${save.caught.length} / ${SPECIES.length})`;

  const dCost = upgCost(35, save.depthLvl);
  const nCost = upgCost(40, save.netLvl);
  const lCost = upgCost(55, save.lureLvl);
  depthUpgBtn.textContent = save.depthLvl >= 9 ? 'Max Depth ★' : `Line +32m (${dCost})`;
  depthUpgBtn.disabled = state !== 'ready' || save.depthLvl >= 9 || save.shells < dCost;
  netUpgBtn.textContent = save.netLvl >= 7 ? 'Max Net ★' : `Net +1 (${nCost})`;
  netUpgBtn.disabled = state !== 'ready' || save.netLvl >= 7 || save.shells < nCost;
  lureUpgBtn.textContent = save.lureLvl >= 6 ? 'Max Lure ★' : `Glow Lure (${lCost})`;
  lureUpgBtn.disabled = state !== 'ready' || save.lureLvl >= 6 || save.shells < lCost;

  castBtn.disabled = state !== 'ready';
  castBtn.textContent = state === 'ready' ? 'Cast Line! (Tap Gold Zone)' : state === 'sinking' ? 'Sinking...' : 'Steer Hook Left & Right!';
  if (!guideBox.hidden) renderGuide();
}

function buyUpgrade(kind) {
  if (state !== 'ready') return;
  if (kind === 'depth' && save.depthLvl < 9) {
    const cost = upgCost(35, save.depthLvl);
    if (save.shells < cost) return;
    save.shells -= cost;
    save.depthLvl += 1;
  } else if (kind === 'net' && save.netLvl < 7) {
    const cost = upgCost(40, save.netLvl);
    if (save.shells < cost) return;
    save.shells -= cost;
    save.netLvl += 1;
  } else if (kind === 'lure' && save.lureLvl < 6) {
    const cost = upgCost(55, save.lureLvl);
    if (save.shells < cost) return;
    save.shells -= cost;
    save.lureLvl += 1;
  } else {
    return;
  }
  audio.flourish();
  live.writeSave(save);
  statusEl.textContent = 'Gear upgraded! Cast again to explore deeper ocean zones.';
  syncUi();
}

function populateSwimmers(maxD) {
  swimmers = [];
  const count = Math.min(72, Math.round(maxD * 0.45) + 12);
  for (let i = 0; i < count; i++) {
    const depth = 6 + Math.random() * (maxD + 12);
    const eligible = SPECIES.filter((s) => depth >= s.minD && depth <= s.maxD);
    const spec = eligible.length ? eligible[Math.floor(Math.random() * eligible.length)] : SPECIES[0];
    swimmers.push({
      spec,
      x: 55 + Math.random() * (W - 110),
      depth,
      vx: (Math.random() < 0.5 ? -1 : 1) * (36 + Math.random() * 58),
      phase: Math.random() * Math.PI * 2,
      caught: false,
    });
  }
}

function startCast() {
  if (state !== 'ready' || live.resting()) return;
  const accuracy = 1 - Math.min(1, Math.abs(meterPos - 0.5) * 2);
  const bonus = accuracy > 0.78 ? 1.18 : 0.85 + accuracy * 0.25;
  targetDepth = Math.min(300, Math.round(maxDepthFor(save.depthLvl) * bonus));
  hookDepth = 0;
  hookX = W / 2;
  pointerTargetX = W / 2;
  hooked = [];
  populateSwimmers(targetDepth);
  state = 'sinking';
  audio.splash();
  statusEl.textContent =
    accuracy > 0.78
      ? `Golden Cast! Diving to ${targetDepth} m — get ready to steer as it reels up!`
      : `Casting down to ${targetDepth} m! Drag or use arrow keys while reeling up.`;
  syncUi();
}

function finishHaul() {
  state = 'ready';
  cameraDepth = 0;
  const lureMult = 1 + (save.lureLvl - 1) * 0.22;
  let earned = 0;
  const newlyFound = [];
  for (const fish of hooked) {
    earned += Math.round(fish.val * lureMult);
    if (!save.caught.includes(fish.id)) {
      save.caught.push(fish.id);
      newlyFound.push(fish);
    }
  }
  save.shells += earned;
  save.totalScore += earned;
  live.writeSave(save);

  if (hooked.length === 0) {
    statusEl.textContent = 'Empty net this cast — drag your hook into swimming fish on the way up!';
    audio.note(52, 0.2);
  } else if (newlyFound.length > 0) {
    const feat = newlyFound[0];
    statusEl.textContent = `Caught ${hooked.length} creatures (+${earned} shells)! NEW: ${feat.name} — ${feat.fact}`;
    audio.fanfare();
    live.submit(save.totalScore, `${save.caught.length} species`);
  } else {
    statusEl.textContent = `Nice haul! Caught ${hooked.length} creatures for +${earned} shells.`;
    audio.flourish();
    live.submit(save.totalScore, `${save.caught.length} species`);
  }
  hooked = [];
  syncUi();
}

function depthToY(depth) {
  return WATER_Y + (depth - cameraDepth) * 11;
}

function update(dt) {
  if (state === 'ready') {
    meterPos += meterDir * dt * 1.15;
    if (meterPos >= 1) {
      meterPos = 1;
      meterDir = -1;
    } else if (meterPos <= 0) {
      meterPos = 0;
      meterDir = 1;
    }
  } else {
    const steerSpeed = 370;
    if (heldDir !== 0) {
      pointerTargetX = Math.max(48, Math.min(W - 48, hookX + heldDir * steerSpeed * dt));
    }
    hookX += (pointerTargetX - hookX) * Math.min(1, dt * 11);
    hookX = Math.max(44, Math.min(W - 44, hookX));

    if (state === 'sinking') {
      hookDepth += (30 + targetDepth * 0.45) * dt;
      if (hookDepth >= targetDepth) {
        hookDepth = targetDepth;
        state = 'reeling';
        audio.chime(66);
        syncUi();
      }
    } else if (state === 'reeling') {
      const cap = netCapFor(save.netLvl);
      const speed = hooked.length >= cap ? 44 : 20 + targetDepth * 0.14;
      hookDepth -= speed * dt;

      const catchRadius = 26 + save.lureLvl * 4;
      if (hooked.length < cap) {
        for (const sw of swimmers) {
          if (sw.caught) continue;
          const sy = depthToY(sw.depth);
          const hy = depthToY(hookDepth);
          if (Math.hypot(sw.x - hookX, sy - hy) < sw.spec.r + catchRadius) {
            sw.caught = true;
            hooked.push(sw.spec);
            audio.pop(62 + hooked.length * 3, 1.4);
            for (let b = 0; b < 6; b++) {
              bubbles.push({ x: hookX + (Math.random() - 0.5) * 20, y: hy, vy: -50 - Math.random() * 50, r: 3 + Math.random() * 4, life: 0.9 });
            }
            if (hooked.length >= cap) {
              statusEl.textContent = 'Net full! Reeling back to the boat!';
            }
          }
        }
      }
      if (hookDepth <= 0) {
        hookDepth = 0;
        finishHaul();
      }
    }

    cameraDepth = Math.max(0, hookDepth - 22);
    for (const sw of swimmers) {
      if (sw.caught) continue;
      sw.x += sw.vx * dt;
      sw.phase += dt * 4;
      if (sw.x < 40) {
        sw.x = 40;
        sw.vx = Math.abs(sw.vx);
      } else if (sw.x > W - 40) {
        sw.x = W - 40;
        sw.vx = -Math.abs(sw.vx);
      }
    }
  }

  for (const b of bubbles) {
    b.life -= dt;
    b.y += b.vy * dt;
  }
  bubbles = bubbles.filter((b) => b.life > 0);
}

function drawCreature(sw) {
  const y = depthToY(sw.depth);
  if (y < WATER_Y - 30 || y > H + 40) return;
  const sp = sw.spec;
  ctx.save();
  ctx.translate(sw.x, y + Math.sin(sw.phase) * 3);
  if (sw.vx < 0) ctx.scale(-1, 1);

  ctx.fillStyle = sp.c1;
  ctx.strokeStyle = '#0c1b2e';
  ctx.lineWidth = 2.5;

  // Tail
  ctx.beginPath();
  ctx.moveTo(-sp.r + 2, 0);
  ctx.lineTo(-sp.r - 12, -10);
  ctx.lineTo(-sp.r - 12, 10);
  ctx.closePath();
  ctx.fill();

  // Body
  ctx.beginPath();
  ctx.ellipse(0, 0, sp.r, sp.r * 0.65, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Stripe / glow accent
  ctx.fillStyle = sp.c2;
  ctx.beginPath();
  ctx.ellipse(-2, 0, sp.r * 0.28, sp.r * 0.48, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eye
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(sp.r * 0.45, -sp.r * 0.14, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function draw() {
  const depthFactor = Math.min(1, cameraDepth / 180);
  const topColor = depthFactor < 0.5 ? '#2ea7c2' : '#133b6e';
  const botColor = depthFactor < 0.5 ? '#154b80' : '#08122b';
  const seaGrad = ctx.createLinearGradient(0, 0, 0, H);
  seaGrad.addColorStop(0, topColor);
  seaGrad.addColorStop(1, botColor);
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, 0, W, H);

  const surfaceY = depthToY(0);
  if (surfaceY > 0) {
    const sky = ctx.createLinearGradient(0, 0, 0, surfaceY);
    sky.addColorStop(0, '#4f9fd6');
    sky.addColorStop(1, '#ffe0a6');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, surfaceY);

    // Sun
    ctx.fillStyle = '#fff5bd';
    ctx.beginPath();
    ctx.arc(W - 95, Math.min(62, surfaceY - 40), 34, 0, Math.PI * 2);
    ctx.fill();

    // Boat
    ctx.fillStyle = '#b56738';
    ctx.strokeStyle = '#5c2f15';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 75, surfaceY - 8);
    ctx.lineTo(W / 2 + 75, surfaceY - 8);
    ctx.lineTo(W / 2 + 54, surfaceY + 18);
    ctx.lineTo(W / 2 - 54, surfaceY + 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Fishing rod
    ctx.strokeStyle = '#5a351d';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(W / 2 + 12, surfaceY - 12);
    ctx.quadraticCurveTo(W / 2 + 58, surfaceY - 62, W / 2 + 95, surfaceY - 48);
    ctx.stroke();
  }

  // Depth markers
  ctx.fillStyle = '#d9f4ff88';
  ctx.font = '700 13px Trebuchet MS, sans-serif';
  ctx.textAlign = 'left';
  for (let d = 20; d <= 300; d += 25) {
    const y = depthToY(d);
    if (y > Math.max(0, surfaceY) + 18 && y < H - 10) {
      const zoneName = d < 45 ? 'Sunlit Reef' : d < 105 ? 'Kelp Forest' : d < 165 ? 'Twilight Trench' : 'Glowing Abyss';
      ctx.fillText(`${d} m · ${zoneName}`, 14, y);
    }
  }

  // Swimmers
  for (const sw of swimmers) {
    if (!sw.caught) drawCreature(sw);
  }

  // Line & hook
  const hy = depthToY(hookDepth);
  ctx.strokeStyle = '#fff6cfcc';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(W / 2 + 95, Math.max(-20, surfaceY - 48));
  ctx.lineTo(hookX, hy);
  ctx.stroke();

  // Glow lure aura
  if (save.lureLvl > 1 || cameraDepth > 90) {
    const glowR = 26 + save.lureLvl * 6;
    const g = ctx.createRadialGradient(hookX, hy, 4, hookX, hy, glowR);
    g.addColorStop(0, '#fff7a8aa');
    g.addColorStop(1, '#fff7a800');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(hookX, hy, glowR, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = '#ffe580';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(hookX, hy, 10, 0, Math.PI * 1.4);
  ctx.stroke();

  // Draw caught fish trailing the hook
  hooked.forEach((sp, idx) => {
    ctx.fillStyle = sp.c1;
    ctx.beginPath();
    ctx.arc(hookX + ((idx % 2 === 0 ? -1 : 1) * (10 + idx * 3)), hy + 16 + idx * 10, 10, 0, Math.PI * 2);
    ctx.fill();
  });

  // Bubbles
  for (const b of bubbles) {
    ctx.strokeStyle = '#d4f8ffaa';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Cast timing bar when ready
  if (state === 'ready') {
    const bx = W / 2 - 150;
    const by = H - 72;
    ctx.fillStyle = '#0d1e33cc';
    ctx.beginPath();
    ctx.roundRect(bx, by, 300, 34, 17);
    ctx.fill();
    ctx.fillStyle = '#ffdf78';
    ctx.fillRect(bx + 118, by + 4, 64, 26);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(bx + meterPos * 286, by - 4, 14, 42, 7);
    ctx.fill();
    ctx.fillStyle = '#fff9e6';
    ctx.textAlign = 'center';
    ctx.font = '800 15px Trebuchet MS, sans-serif';
    ctx.fillText('Tap Canvas or Cast Line in the Gold Zone!', W / 2, by - 12);
  } else {
    ctx.fillStyle = '#0c1b2ec9';
    ctx.beginPath();
    ctx.roundRect(14, 14, 210, 38, 12);
    ctx.fill();
    ctx.fillStyle = '#ffe594';
    ctx.font = '800 16px Trebuchet MS, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`Depth: ${Math.round(hookDepth)} m · Net: ${hooked.length}/${netCapFor(save.netLvl)}`, 24, 38);
  }
}

function pointerX(e) {
  const rect = canvas.getBoundingClientRect();
  return ((e.clientX - rect.left) * W) / rect.width;
}

canvas.addEventListener('pointerdown', (e) => {
  if (state === 'ready') {
    startCast();
  } else {
    pointerTargetX = pointerX(e);
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (state !== 'ready' && (e.buttons > 0 || e.pointerType === 'mouse')) {
    pointerTargetX = pointerX(e);
  }
});
window.addEventListener('keydown', (e) => {
  if (live.resting()) return;
  if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') heldDir = -1;
  else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') heldDir = 1;
  else if ((e.key === ' ' || e.key === 'Enter') && state === 'ready' && !e.target?.matches?.('button,a')) {
    startCast();
    e.preventDefault();
  }
});
window.addEventListener('keyup', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'a', 'd'].includes(e.key) || ['a', 'd'].includes(e.key.toLowerCase())) {
    heldDir = 0;
  }
});

castBtn.onclick = () => startCast();
guideBtn.onclick = () => {
  guideBox.hidden = !guideBox.hidden;
  if (!guideBox.hidden) renderGuide();
};

live.ready.then(() => {
  save = { ...save, ...live.loadSave(save) };
  statusEl.textContent = 'Cast your line into Deep Cove! Upgrade your line to reach the glowing abyss.';
  syncUi();
});

let prev = performance.now();
function loop(now) {
  const dt = Math.min(0.045, (now - prev) / 1000);
  prev = now;
  if (!live.resting()) update(dt);
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
