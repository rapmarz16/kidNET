import { mountSession, node, button } from '../shared/kidnet-play.js';
import * as audio from '../shared/audio.js';

const ANIMALS = [
  { name: 'Barnaby Bear', icon: '🐻' },
  { name: 'Pippa Fox', icon: '🦊' },
  { name: 'Ollie Owl', icon: '🦉' },
  { name: 'Clover Rabbit', icon: '🐰' },
  { name: 'Spike Hedgehog', icon: '🦔' },
  { name: 'Mochi Otter', icon: '🦦' },
];

const BATTERS = {
  vanilla: { name: 'Golden Vanilla', icon: '🧇', color: '#e6a84c' },
  berry: { name: 'Wild Berry', icon: '🍓', color: '#d96c8e' },
  cocoa: { name: 'Cozy Cocoa', icon: '🍫', color: '#8a5233' },
};

const TOPPINGS = [
  { id: 'strawberry', name: 'Strawberries', icon: '🍓' },
  { id: 'blueberry', name: 'Blueberries', icon: '🫐' },
  { id: 'banana', name: 'Banana', icon: '🍌' },
  { id: 'cream', name: 'Whipped Cream', icon: '🍦' },
  { id: 'syrup', name: 'Maple Syrup', icon: '🍁' },
  { id: 'honey', name: 'Golden Honey', icon: '🍯' },
];

const main = node('main', '', 'wide');
const hud = node('div', '', 'hud');
const title = node('h1', 'Woodland Waffle Shop');
const modeBtn = node('button', 'Mode: Relaxed (Cozy)');
hud.append(title, modeBtn);

const grid = node('div', '', 'shop-grid');
const kitchen = node('section', '', 'card kitchen');

const ordersWrap = node('div', '', 'orders');
const griddleSection = node('div', '', 'station');
const griddleHead = node('h3', '1. Waffle Griddle — Pull it off in the dotted Golden Zone!');
const batterRow = node('div', '', 'row');
const griddlesWrap = node('div', '', 'griddles');
griddleSection.append(griddleHead, batterRow, griddlesWrap);

const plateSection = node('div', '', 'station');
const plateHead = node('h3', '2. Topping Counter & Serve');
const platePreview = node('div', '', 'plate-preview');
const topRow = node('div', '', 'row');
const serveRow = node('div', '', 'row');
plateSection.append(plateHead, platePreview, topRow, serveRow);

kitchen.append(node('h3', 'Woodland Friends Waiting'), ordersWrap, griddleSection, plateSection);

const side = node('aside');
const stats = node('div', '', 'stats-grid');
const starVal = node('strong', '0');
const coinVal = node('strong', '0');
const servedVal = node('strong', '0');
const streakVal = node('strong', '0');
for (const [k, el] of [
  ['Score', starVal],
  ['Coins', coinVal],
  ['Served', servedVal],
  ['Streak', streakVal],
]) {
  const b = node('div', '', 'stat-box');
  b.append(node('span', k), el);
  stats.append(b);
}

const upgTitle = node('h3', 'Cafe Upgrades');
const upgRow = node('div', '', 'row');
const statusEl = node('div', '', 'status');
const bestEl = node('div', '', 'best');
side.append(stats, upgTitle, upgRow, statusEl, bestEl);

grid.append(kitchen, side);
main.append(hud, grid);

const live = mountSession(main, bestEl);

let save = { coins: 0, score: 0, served: 0, doubleGriddle: false, fastWhisk: false, fairyLights: false };
let relaxed = true;
let streak = 0;
let nextOrderId = 1;
let orders = [];
let selectedOrderId = null;
let selectedBatter = 'vanilla';
let griddles = [
  { id: 0, batter: null, progress: 0 },
  { id: 1, batter: null, progress: 0 },
];
let plate = null; // { batter, quality: 'golden'|'light'|'toasty', toppings: [] }

function makeOrder() {
  const animal = ANIMALS[Math.floor(Math.random() * ANIMALS.length)];
  const batterKeys = Object.keys(BATTERS);
  const batter = batterKeys[Math.floor(Math.random() * batterKeys.length)];
  const count = relaxed ? 2 : 2 + Math.floor(Math.random() * 2);
  const shuffled = [...TOPPINGS].sort(() => Math.random() - 0.5);
  const toppings = shuffled.slice(0, count).map((t) => t.id);
  const maxTime = relaxed ? 999 : 46;
  return { id: nextOrderId++, animal, batter, toppings, timeLeft: maxTime, maxTime };
}

function ensureOrders() {
  const targetCount = save.doubleGriddle ? 3 : 2;
  while (orders.length < targetCount) {
    orders.push(makeOrder());
  }
  if (!orders.some((o) => o.id === selectedOrderId)) {
    selectedOrderId = orders[0]?.id ?? null;
  }
}

function pourBatter(griddleIdx) {
  const g = griddles[griddleIdx];
  if (g.batter) return;
  g.batter = selectedBatter;
  g.progress = 0;
  audio.splash();
  statusEl.textContent = `Baking a ${BATTERS[selectedBatter].name} waffle! Pull it off inside the dotted golden zone.`;
  renderAll();
}

function takeOffGriddle(griddleIdx) {
  const g = griddles[griddleIdx];
  if (!g.batter) return;
  if (plate) {
    audio.errorBuzz();
    statusEl.textContent = 'Finish or clear the waffle on your plate before lifting a new one!';
    return;
  }
  const quality = g.progress >= 0.52 && g.progress <= 0.78 ? 'golden' : g.progress < 0.52 ? 'light' : 'toasty';
  plate = { batter: g.batter, quality, toppings: [] };
  g.batter = null;
  g.progress = 0;
  if (quality === 'golden') audio.chime(76);
  else audio.pop(62, 1.15);
  statusEl.textContent =
    quality === 'golden'
      ? 'Perfect Golden Waffle! Add the customer’s toppings below and tap Serve.'
      : quality === 'light'
        ? 'Pulled off a little light—still tasty! Add toppings and serve.'
        : 'Extra toasty waffle! Add toppings and serve.';
  renderAll();
}

function addTopping(id) {
  if (!plate) {
    audio.errorBuzz();
    statusEl.textContent = 'Bake and lift a waffle onto your plate first!';
    return;
  }
  if (plate.toppings.includes(id)) {
    plate.toppings = plate.toppings.filter((t) => t !== id);
  } else if (plate.toppings.length < 4) {
    plate.toppings.push(id);
    audio.pop(68 + plate.toppings.length * 3, 1.3);
  }
  renderPlate();
}

function serveSelected() {
  const order = orders.find((o) => o.id === selectedOrderId);
  if (!order || !plate) {
    audio.errorBuzz();
    statusEl.textContent = 'Bake a waffle and select a waiting woodland friend first!';
    return;
  }
  let accuracy = 0;
  if (plate.batter === order.batter) accuracy += 35;
  if (plate.quality === 'golden') accuracy += 25;
  else if (plate.quality === 'light' || plate.quality === 'toasty') accuracy += 12;

  const wanted = new Set(order.toppings);
  let matched = 0;
  let extra = 0;
  for (const t of plate.toppings) {
    if (wanted.has(t)) matched += 1;
    else extra += 1;
  }
  const topScore = Math.max(0, Math.round((matched / order.toppings.length) * 40) - extra * 8);
  accuracy = Math.min(100, accuracy + topScore);

  const perfect = accuracy >= 95;
  streak = perfect ? streak + 1 : 0;
  const tipMult = save.fairyLights ? 1.35 : 1;
  const coinsEarned = Math.max(8, Math.round((accuracy * 0.25 + streak * 4) * tipMult));
  const ptsEarned = Math.round(accuracy + streak * 20);

  save.coins += coinsEarned;
  save.score += ptsEarned;
  save.served += 1;
  live.writeSave(save);

  orders = orders.filter((o) => o.id !== order.id);
  plate = null;
  ensureOrders();

  if (perfect) {
    audio.fanfare();
    statusEl.textContent = `${order.animal.icon} ${order.animal.name} LOVED it! 100% Perfect! +${coinsEarned} coins & +${ptsEarned} pts (Streak ${streak}!)`;
  } else {
    audio.flourish();
    statusEl.textContent = `${order.animal.icon} ${order.animal.name} smiled (${accuracy}% match)! Earned +${coinsEarned} coins.`;
  }
  live.submit(save.score, `${save.served} served`);
  renderAll();
}

function buyShopUpgrade(key, cost, label) {
  if (save[key] || save.coins < cost) return;
  save.coins -= cost;
  save[key] = true;
  live.writeSave(save);
  ensureOrders();
  audio.fanfare();
  statusEl.textContent = `Unlocked ${label}! Your cozy cafe just got even better!`;
  renderAll();
}

function renderOrders() {
  ordersWrap.replaceChildren();
  for (const o of orders) {
    const card = node('button', '', o.id === selectedOrderId ? 'order-card active' : 'order-card');
    card.type = 'button';
    card.onclick = () => {
      selectedOrderId = o.id;
      renderOrders();
    };
    const topNames = o.toppings
      .map((id) => {
        const t = TOPPINGS.find((x) => x.id === id);
        return `${t.icon} ${t.name}`;
      })
      .join(', ');
    card.append(
      node('strong', `${o.animal.icon} ${o.animal.name}`),
      node('p', `Batter: ${BATTERS[o.batter].icon} ${BATTERS[o.batter].name}`),
      node('p', `Toppings: ${topNames}`),
    );
    if (!relaxed) {
      const pct = Math.max(0, Math.min(100, (o.timeLeft / o.maxTime) * 100));
      const bg = node('div', '', 'bar-bg');
      const fill = node('div', '', 'bar-fill');
      fill.style.width = `${pct}%`;
      fill.style.background = pct > 40 ? '#7df2b2' : pct > 18 ? '#ffe08a' : '#ff7b7b';
      bg.append(fill);
      card.append(bg);
    }
    ordersWrap.append(card);
  }
}

function renderBatters() {
  batterRow.replaceChildren();
  for (const [key, b] of Object.entries(BATTERS)) {
    const btn = button(batterRow, `${b.icon} ${b.name}`, () => {
      selectedBatter = key;
      renderBatters();
    });
    btn.setAttribute('aria-pressed', String(selectedBatter === key));
  }
}

function renderGriddles() {
  griddlesWrap.replaceChildren();
  const count = save.doubleGriddle ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const g = griddles[i];
    const box = node('div', '', 'griddle');
    box.append(node('strong', `Griddle #${i + 1}: ${g.batter ? BATTERS[g.batter].name : 'Empty'}`));
    const meter = node('div', '', 'meter');
    meter.append(node('div', '', 'sweet'));
    if (g.batter) {
      const needle = node('div', '', 'needle');
      needle.style.left = `calc(${Math.min(98, g.progress * 100)}% - 3px)`;
      meter.append(needle);
    }
    box.append(meter);
    if (!g.batter) {
      button(box, `Pour ${BATTERS[selectedBatter].name}`, () => pourBatter(i), 'primary');
    } else {
      const inGold = g.progress >= 0.52 && g.progress <= 0.78;
      button(box, inGold ? '★ Lift Golden Waffle!' : 'Lift Onto Plate', () => takeOffGriddle(i), inGold ? 'primary' : '');
    }
    griddlesWrap.append(box);
  }
}

function renderPlate() {
  platePreview.replaceChildren();
  const disc = node('div', plate ? BATTERS[plate.batter].icon : '🍽️', 'waffle-disc');
  disc.style.background = plate ? BATTERS[plate.batter].color : '#1b314a';
  const info = node('div');
  if (plate) {
    const tops = plate.toppings.length
      ? plate.toppings.map((id) => TOPPINGS.find((t) => t.id === id).icon).join(' ')
      : 'No toppings yet';
    info.append(
      node('strong', `${BATTERS[plate.batter].name} (${plate.quality})`),
      node('p', `On plate: ${tops}`),
    );
  } else {
    info.append(node('strong', 'Empty Serving Plate'), node('p', 'Pour batter on a griddle and lift it here.'));
  }
  platePreview.append(disc, info);

  topRow.replaceChildren();
  for (const t of TOPPINGS) {
    const picked = plate?.toppings.includes(t.id) ?? false;
    const b = button(topRow, `${t.icon} ${t.name}`, () => addTopping(t.id));
    b.setAttribute('aria-pressed', String(picked));
    b.disabled = !plate;
  }

  serveRow.replaceChildren();
  const activeOrder = orders.find((o) => o.id === selectedOrderId);
  const sBtn = button(
    serveRow,
    activeOrder ? `Serve ${activeOrder.animal.icon} ${activeOrder.animal.name}!` : 'Serve Waffle',
    () => serveSelected(),
    'primary',
  );
  sBtn.disabled = !plate || !activeOrder;
  const clearBtn = button(serveRow, 'Toss Plate', () => {
    plate = null;
    renderPlate();
  });
  clearBtn.disabled = !plate;
}

function renderSide() {
  starVal.textContent = String(save.score);
  coinVal.textContent = String(save.coins);
  servedVal.textContent = String(save.served);
  streakVal.textContent = String(streak);
  modeBtn.textContent = relaxed ? 'Mode: Relaxed (Cozy)' : 'Mode: Busy Brunch';
  modeBtn.setAttribute('aria-pressed', String(!relaxed));

  upgRow.replaceChildren();
  const upgrades = [
    ['doubleGriddle', 45, '2nd Griddle'],
    ['fastWhisk', 60, 'Golden Whisk'],
    ['fairyLights', 80, 'Cozy Fairy Lights (+35% Coins)'],
  ];
  for (const [key, cost, label] of upgrades) {
    const b = button(upgRow, save[key] ? `★ ${label}` : `${label} (${cost}c)`, () => buyShopUpgrade(key, cost, label));
    b.disabled = save[key] || save.coins < cost;
  }
}

function renderAll() {
  renderOrders();
  renderBatters();
  renderGriddles();
  renderPlate();
  renderSide();
}

modeBtn.onclick = () => {
  relaxed = !relaxed;
  orders = [];
  ensureOrders();
  statusEl.textContent = relaxed
    ? 'Relaxed Mode: take all the time you need—forest friends never rush!'
    : 'Busy Brunch Mode: serve orders before the patience bar runs low for streak bonuses!';
  renderAll();
};

live.ready.then(() => {
  save = { ...save, ...live.loadSave(save) };
  ensureOrders();
  statusEl.textContent = 'Welcome to Woodland Waffle Shop! Check a friend’s order, bake their batter, add toppings, and serve!';
  renderAll();
});

let prev = performance.now();
let uiTick = 0;
function loop(now) {
  const dt = Math.min(0.05, (now - prev) / 1000);
  prev = now;
  if (!live.resting()) {
    const bakeSpeed = save.fastWhisk ? 0.24 : 0.17;
    let changedGriddle = false;
    for (const g of griddles) {
      if (g.batter) {
        g.progress = Math.min(1, g.progress + bakeSpeed * dt);
        changedGriddle = true;
      }
    }
    if (!relaxed) {
      let expired = false;
      for (const o of orders) {
        o.timeLeft -= dt;
        if (o.timeLeft <= 0) expired = true;
      }
      if (expired) {
        orders = orders.filter((o) => o.timeLeft > 0);
        streak = 0;
        ensureOrders();
        audio.errorBuzz();
        statusEl.textContent = 'A woodland friend wandered off to chase butterflies—another friend stepped up!';
        renderOrders();
        renderSide();
      }
    }
    uiTick += dt;
    if (uiTick >= 0.12) {
      uiTick = 0;
      if (changedGriddle) renderGriddles();
      if (!relaxed) renderOrders();
    }
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
