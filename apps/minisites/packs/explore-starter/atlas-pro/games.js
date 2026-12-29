/**
 * Geo-Arcade: 4 built-in offline geography games tightly linked to the live interactive map.
 * 1) Higher or Lower (Stat Showdown)
 * 2) Map Pinpointer (Find Countries & Capitals on the live map)
 * 3) Mystery Country Detective (4 progressive clues)
 * 4) Border Hop (Walk across real land borders in the fewest hops!)
 */
import { el } from '../shared/kidnet-explore.js';
import { flagElement } from './flags.js';
import { haversineKm } from './map-engine.js';

const STORAGE_KEY = 'kidnet_atlas_pro_scores_v1';

function loadBest() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveBest(game, score) {
  const best = loadBest();
  if (score > (best[game] || 0)) {
    best[game] = score;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(best));
    } catch {
      // ignore storage quota
    }
  }
  return best[game] || score;
}

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (arr) => {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

/** BFS shortest border path between two countries. */
function shortestPath(byId, startId, endId) {
  const queue = [[startId]];
  const seen = new Set([startId]);
  while (queue.length > 0) {
    const path = queue.shift();
    const cur = path[path.length - 1];
    if (cur === endId) return path;
    const node = byId.get(cur);
    if (!node) continue;
    for (const next of node.n) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push([...path, next]);
    }
  }
  return null;
}

export function createGamesController({ panel, countries, byId, map, fmt, onStatus }) {
  const playable = countries.filter((c) => c.id !== 'ATA' && c.id !== 'ATF' && c.pop > 100_000);
  const wellKnown = playable.filter((c) => c.pop >= 8_000_000 || c.gdp >= 100_000_000_000 || c.area >= 300_000);
  const landed = playable.filter((c) => c.n.length >= 2);

  let activeGame = null;
  let state = null;

  function stop() {
    activeGame = null;
    state = null;
    map.setBlindMode(false);
    map.clearFlightArc();
    map.clearHighlights();
    onStatus?.('');
  }

  function renderMenu() {
    stop();
    const best = loadBest();
    const cards = [
      {
        id: 'duel',
        title: 'Higher or Lower',
        tag: `Best streak: ${best.duel || 0}`,
        desc: 'Two nations go head-to-head on Population, GDP, Military Size, or Land Area. How long a streak can you build?',
        start: startDuel,
      },
      {
        id: 'pinpoint',
        title: 'Map Pinpointer',
        tag: `Best score: ${best.pinpoint || 0}`,
        desc: 'Labels go dark! Click the exact country (or find the capital’s home) directly on the world map.',
        start: () => startPinpoint('country'),
      },
      {
        id: 'detective',
        title: 'Mystery Detective',
        tag: `Best score: ${best.detective || 0}`,
        desc: 'Crack the country using 4 progressive intelligence clues — borders, stats, fun facts, and flag!',
        start: startDetective,
      },
      {
        id: 'hop',
        title: 'Border Hop',
        tag: `Best wins: ${best.hop || 0}`,
        desc: 'Travel from Country A to Country B by clicking real neighboring countries across land borders in the fewest hops!',
        start: startBorderHop,
      },
    ];

    panel.replaceChildren(
      el('div', { class: 'arcade-intro' },
        el('h2', {}, 'Geo-Arcade'),
        el('p', { class: 'muted' }, 'Pick a challenge! Every game uses the live world map beside you.'),
      ),
      el('div', { class: 'arcade-grid' },
        ...cards.map((card) =>
          el('button', { type: 'button', class: 'arcade-card', onclick: card.start },
            el('div', { class: 'arcade-card-head' },
              el('strong', {}, card.title),
              el('span', { class: 'pill-badge' }, card.tag),
            ),
            el('p', {}, card.desc),
          ),
        ),
      ),
    );
  }

  // --- 1. HIGHER OR LOWER ------------------------------------------------------------
  const DUEL_METRICS = [
    { key: 'pop', label: 'Population', get: (c) => c.pop, show: (v) => fmt.pop(v) },
    { key: 'gdp', label: 'Economy (GDP)', get: (c) => c.gdp, show: (v) => fmt.usd(v) },
    { key: 'gdpPc', label: 'GDP per Person', get: (c) => (c.pop > 0 ? c.gdp / c.pop : 0), show: (v) => fmt.usdPerCapita(v) },
    { key: 'mil', label: 'Military Size', get: (c) => c.mil, show: (v) => fmt.num(v) },
    { key: 'area', label: 'Land Area', get: (c) => c.area, show: (v) => fmt.area(v) },
  ];

  function startDuel() {
    activeGame = 'duel';
    state = { streak: 0, best: loadBest().duel || 0, locked: false };
    nextDuelRound();
  }

  function nextDuelRound() {
    state.locked = false;
    const metric = pick(DUEL_METRICS);
    const pool = wellKnown.filter((c) => metric.get(c) > 0);
    let a, b;
    for (let tries = 0; tries < 30; tries++) {
      a = pick(pool);
      b = pick(pool);
      if (a.id === b.id) continue;
      const va = metric.get(a);
      const vb = metric.get(b);
      const ratio = Math.max(va, vb) / Math.min(va, vb);
      // Avoid boring 1000x blowouts or identical ties — sweet spot is 1.15x to 8x!
      if (ratio >= 1.15 && ratio <= 9) break;
    }
    state.a = a;
    state.b = b;
    state.metric = metric;

    map.setBlindMode(false);
    map.clearHighlights();
    map.highlightSet('is-compare-a', [a.id]);
    map.highlightSet('is-compare-b', [b.id]);
    map.drawFlightArc(a.id, b.id);
    map.flyToPair(a.id, b.id);
    onStatus?.(`Higher or Lower: ${a.name} vs ${b.name}`);
    renderDuel(null);
  }

  function renderDuel(pickedId) {
    const { a, b, metric, streak, best } = state;
    const va = metric.get(a);
    const vb = metric.get(b);
    const winnerId = va >= vb ? a.id : b.id;
    const revealed = pickedId !== null;
    const correct = pickedId === winnerId;

    const makeBtn = (country, sideClass, value) =>
      el(
        'button',
        {
          type: 'button',
          class: `duel-choice ${sideClass}${revealed ? (country.id === winnerId ? ' is-right' : ' is-wrong') : ''}`,
          disabled: revealed,
          onclick: () => {
            if (state.locked) return;
            state.locked = true;
            if (country.id === winnerId) {
              state.streak += 1;
              state.best = saveBest('duel', state.streak);
            } else {
              state.streak = 0;
            }
            renderDuel(country.id);
          },
        },
        flagElement(country.a2),
        el('div', { class: 'duel-meta' },
          el('strong', {}, country.name),
          el('span', { class: 'muted' }, country.cap !== 'N/A' ? country.cap : country.region),
          revealed && el('span', { class: 'duel-val' }, metric.show(value)),
        ),
      );

    const ratio = (Math.max(va, vb) / Math.max(1, Math.min(va, vb))).toFixed(1);
    panel.replaceChildren(
      el('div', { class: 'game-top' },
        el('button', { type: 'button', class: 'mini-btn', onclick: renderMenu }, '← All Games'),
        el('span', { class: 'pill-badge' }, `Streak: ${streak} · Best: ${best}`),
      ),
      el('h3', { class: 'game-prompt' }, `Which country has a higher ${metric.label}?`),
      el('div', { class: 'duel-stack' },
        makeBtn(a, 'is-a', va),
        el('div', { class: 'vs-divider' }, 'VS'),
        makeBtn(b, 'is-b', vb),
      ),
      revealed && el('div', { class: `game-feedback ${correct ? 'is-good' : 'is-bad'}` },
        el('p', {}, correct
          ? `Correct! ${byId.get(winnerId).name} wins by ${ratio}×.`
          : `Not quite! ${byId.get(winnerId).name} is ${ratio}× higher.`),
        el('button', { type: 'button', class: 'kn-button', onclick: nextDuelRound }, 'Next Duel →'),
      ),
    );
  }

  // --- 2. MAP PINPOINTER -------------------------------------------------------------
  function startPinpoint(variant = 'country') {
    activeGame = 'pinpoint';
    state = { variant, round: 0, maxRounds: 8, score: 0, best: loadBest().pinpoint || 0, target: null, answered: false };
    nextPinpointRound();
  }

  function nextPinpointRound() {
    if (state.round >= state.maxRounds) {
      state.best = saveBest('pinpoint', state.score);
      map.setBlindMode(false);
      map.clearHighlights();
      map.clearFlightArc();
      panel.replaceChildren(
        el('div', { class: 'game-top' },
          el('button', { type: 'button', class: 'mini-btn', onclick: renderMenu }, '← All Games'),
          el('span', { class: 'pill-badge' }, `Best: ${state.best}`),
        ),
        el('div', { class: 'game-finish' },
          el('h3', {}, `Mission Complete: ${state.score} / ${state.maxRounds * 100} pts`),
          el('p', { class: 'muted' }, state.score >= 600 ? 'Master Navigator! You know your world borders.' : 'Great exploring! Play again to beat your record.'),
          el('div', { class: 'inline-actions' },
            el('button', { type: 'button', class: 'kn-button', onclick: () => startPinpoint(state.variant) }, 'Play Again'),
            el('button', { type: 'button', class: 'mini-btn', onclick: () => startPinpoint(state.variant === 'country' ? 'capital' : 'country') },
              state.variant === 'country' ? 'Try Capitals Mode' : 'Try Countries Mode'),
          ),
        ),
      );
      onStatus?.('');
      return;
    }

    state.round += 1;
    state.answered = false;
    state.target = pick(wellKnown);
    map.clearHighlights();
    map.clearFlightArc();
    map.setBlindMode(true);
    map.resetView();
    onStatus?.(
      state.variant === 'capital'
        ? `Pinpointer: Click the country whose capital is ${state.target.cap}!`
        : `Pinpointer: Click ${state.target.name} on the map!`,
    );
    renderPinpoint(null);
  }

  function renderPinpoint(result) {
    const { target, round, maxRounds, score, variant } = state;
    panel.replaceChildren(
      el('div', { class: 'game-top' },
        el('button', { type: 'button', class: 'mini-btn', onclick: renderMenu }, '← All Games'),
        el('span', { class: 'pill-badge' }, `Round ${round}/${maxRounds} · ${score} pts`),
      ),
      el('div', { class: 'inline-actions' },
        el('button', {
          type: 'button',
          class: `mini-btn${variant === 'country' ? ' is-active' : ''}`,
          onclick: () => startPinpoint('country'),
        }, 'Countries'),
        el('button', {
          type: 'button',
          class: `mini-btn${variant === 'capital' ? ' is-active' : ''}`,
          onclick: () => startPinpoint('capital'),
        }, 'Capitals'),
      ),
      el('div', { class: 'pinpoint-target' },
        variant === 'country' && flagElement(target.a2),
        el('div', {},
          el('span', { class: 'muted' }, variant === 'capital' ? 'Find the country of this capital:' : 'Click this country on the map:'),
          el('h3', {}, variant === 'capital' ? `★ ${target.cap}` : target.name),
          el('span', { class: 'muted' }, `Region hint: ${target.region}`),
        ),
      ),
      !result && el('p', { class: 'muted' }, 'Hover labels are hidden during Pinpointer. Zoom in if you need a closer look!'),
      result && el('div', { class: `game-feedback ${result.ok ? 'is-good' : 'is-bad'}` },
        el('p', {}, result.text),
        el('button', { type: 'button', class: 'kn-button', onclick: nextPinpointRound }, round < maxRounds ? 'Next Target →' : 'See Final Score'),
      ),
    );
  }

  function handlePinpointClick(clickedId) {
    if (!state || state.answered) return;
    state.answered = true;
    const target = state.target;
    const clicked = byId.get(clickedId);
    map.setBlindMode(false);
    if (clickedId === target.id) {
      state.score += 100;
      map.highlightSet('is-game-good', [target.id]);
      map.flyToCountry(target.id);
      renderPinpoint({ ok: true, text: `Bullseye! +100 pts — ${target.name} (Capital: ${target.cap}).` });
    } else {
      const km = Math.round(haversineKm(clicked.center[0], clicked.center[1], target.center[0], target.center[1]));
      const partial = km < 1500 ? 25 : 0;
      state.score += partial;
      map.highlightSet('is-game-bad', [clickedId]);
      map.highlightSet('is-game-good', [target.id]);
      map.drawFlightArc(clickedId, target.id, `${km.toLocaleString('en-US')} km away`);
      map.flyToPair(clickedId, target.id);
      renderPinpoint({
        ok: false,
        text: `You clicked ${clicked.name} (${km.toLocaleString('en-US')} km off). Target was ${target.name}!${partial ? ' Close-neighbor bonus: +25 pts.' : ''}`,
      });
    }
  }

  // --- 3. MYSTERY COUNTRY DETECTIVE --------------------------------------------------
  function startDetective() {
    activeGame = 'detective';
    state = { score: 0, solved: 0, best: loadBest().detective || 0 };
    nextDetectiveCase();
  }

  function nextDetectiveCase() {
    const target = pick(wellKnown);
    const sameRegion = playable.filter((c) => c.id !== target.id && c.region === target.region);
    const decoys = shuffle(sameRegion.length >= 3 ? sameRegion : playable.filter((c) => c.id !== target.id)).slice(0, 3);
    state.target = target;
    state.choices = shuffle([target, ...decoys]);
    state.cluesShown = 1;
    state.resolved = false;
    map.setBlindMode(false);
    map.clearHighlights();
    map.clearFlightArc();
    map.resetView();
    onStatus?.('Mystery Detective: Guess from the clues or click the country on the map!');
    renderDetective(null);
  }

  function renderDetective(feedback) {
    const { target, choices, cluesShown, resolved, score, best } = state;
    const ptsForNow = Math.max(10, 50 - cluesShown * 10);
    const clues = [
      `Location: ${target.sub} (${target.region}) · ${target.ll ? 'Landlocked' : 'Has coastline'} · Borders ${target.n.length} ${target.n.length === 1 ? 'country' : 'countries'}.`,
      `Power Stats: Population ${fmt.pop(target.pop)} · GDP ${fmt.usd(target.gdp)} · Military ${fmt.num(target.mil)} · Area ${fmt.area(target.area)}.`,
      `Intel: Capital is ${target.cap}. ${target.fact}`,
      'Final Clue: National Flag revealed below!',
    ];

    panel.replaceChildren(
      el('div', { class: 'game-top' },
        el('button', { type: 'button', class: 'mini-btn', onclick: renderMenu }, '← All Games'),
        el('span', { class: 'pill-badge' }, `Score: ${score} · Best: ${best}`),
      ),
      el('h3', { class: 'game-prompt' }, `Mystery Case · Worth +${ptsForNow} pts`),
      el('ol', { class: 'clue-list' },
        ...clues.slice(0, cluesShown).map((text, idx) =>
          el('li', { class: 'clue-item' }, el('strong', {}, `Clue ${idx + 1}: `), text),
        ),
      ),
      cluesShown >= 4 && el('div', { class: 'clue-flag' }, flagElement(target.a2)),
      !resolved && cluesShown < 4 && el('button', {
        type: 'button',
        class: 'mini-btn',
        onclick: () => { state.cluesShown += 1; renderDetective(null); },
      }, `Reveal Clue ${cluesShown + 1} (−10 pts)`),
      el('div', { class: 'detective-choices' },
        ...choices.map((c) =>
          el('button', {
            type: 'button',
            class: `choice-btn${resolved ? (c.id === target.id ? ' is-right' : '') : ''}`,
            disabled: resolved,
            onclick: () => resolveDetective(c.id),
          }, c.name),
        ),
      ),
      feedback && el('div', { class: `game-feedback ${feedback.ok ? 'is-good' : 'is-bad'}` },
        el('p', {}, feedback.text),
        el('button', { type: 'button', class: 'kn-button', onclick: nextDetectiveCase }, 'Next Mystery Case →'),
      ),
    );
  }

  function resolveDetective(guessId) {
    if (!state || state.resolved) return;
    state.resolved = true;
    const { target, cluesShown } = state;
    const pts = Math.max(10, 50 - cluesShown * 10);
    map.highlightSelection(target.id);
    map.flyToCountry(target.id);
    if (guessId === target.id) {
      state.score += pts;
      state.best = saveBest('detective', state.score);
      renderDetective({ ok: true, text: `Case cracked! It’s ${target.name} (+${pts} pts).` });
    } else {
      const guessed = byId.get(guessId);
      renderDetective({ ok: false, text: `Not ${guessed?.name || 'that one'} — the mystery country was ${target.name}!` });
    }
  }

  // --- 4. BORDER HOP CHALLENGE -------------------------------------------------------
  function startBorderHop() {
    activeGame = 'hop';
    state = { wins: loadBest().hop || 0 };
    nextBorderHop();
  }

  function nextBorderHop() {
    let start, goal, optimal;
    for (let i = 0; i < 80; i++) {
      const a = pick(landed);
      const b = pick(landed);
      if (a.id === b.id) continue;
      const p = shortestPath(byId, a.id, b.id);
      if (p && p.length >= 4 && p.length <= 7) {
        start = a;
        goal = b;
        optimal = p;
        break;
      }
    }
    if (!start) {
      start = byId.get('ESP');
      goal = byId.get('POL');
      optimal = shortestPath(byId, 'ESP', 'POL') || ['ESP', 'FRA', 'DEU', 'POL'];
    }
    state.start = start;
    state.goal = goal;
    state.optimal = optimal;
    state.path = [start.id];
    state.won = false;
    state.hintShown = false;

    map.setBlindMode(false);
    map.clearFlightArc();
    updateHopMap();
    map.flyToPair(start.id, goal.id);
    onStatus?.(`Border Hop: Walk from ${start.name} to ${goal.name} clicking bordering countries!`);
    renderBorderHop('');
  }

  function updateHopMap() {
    const { start, goal, path } = state;
    const curId = path[path.length - 1];
    const cur = byId.get(curId);
    map.clearHighlights();
    map.highlightSet('is-game-path', path);
    map.highlightSet('is-game-start', [start.id]);
    map.highlightSet('is-game-goal', [goal.id]);
    if (!state.won && cur) map.highlightSet('is-neighbor', cur.n.filter((id) => !path.includes(id)));
  }

  function renderBorderHop(msg) {
    const { start, goal, path, optimal, won, wins, hintShown } = state;
    const cur = byId.get(path[path.length - 1]);
    const hops = path.length - 1;
    const optHops = optimal.length - 1;

    panel.replaceChildren(
      el('div', { class: 'game-top' },
        el('button', { type: 'button', class: 'mini-btn', onclick: renderMenu }, '← All Games'),
        el('span', { class: 'pill-badge' }, `Total Wins: ${wins}`),
      ),
      el('div', { class: 'hop-banner' },
        el('div', { class: 'hop-end is-start' }, flagElement(start.a2), el('span', {}, start.name)),
        el('span', { class: 'hop-arrow' }, '➔'),
        el('div', { class: 'hop-end is-goal' }, flagElement(goal.a2), el('span', {}, goal.name)),
      ),
      el('p', { class: 'muted' }, `Hops taken: ${hops} · Shortest possible: ${optHops} hops. Currently in: ${cur.name}.`),
      el('div', { class: 'hop-trail' },
        ...path.map((id) => el('span', { class: 'hop-chip' }, byId.get(id).name)),
      ),
      msg && el('p', { class: `game-feedback ${won ? 'is-good' : 'is-bad'}` }, msg),
      !won && el('div', { class: 'inline-actions' },
        path.length > 1 && el('button', {
          type: 'button',
          class: 'mini-btn',
          onclick: () => { state.path.pop(); updateHopMap(); renderBorderHop(''); },
        }, 'Undo Step'),
        el('button', {
          type: 'button',
          class: 'mini-btn',
          onclick: () => { state.hintShown = true; renderBorderHop(`Hint: Try heading toward ${byId.get(optimal[Math.min(path.length, optimal.length - 1)]).name}!`); },
        }, hintShown ? 'Show Hint Again' : 'Hint'),
        el('button', { type: 'button', class: 'mini-btn', onclick: nextBorderHop }, 'New Route'),
      ),
      won && el('div', { class: 'inline-actions' },
        el('button', { type: 'button', class: 'kn-button', onclick: nextBorderHop }, 'Next Border Hop →'),
      ),
    );
  }

  function handleHopClick(clickedId) {
    if (!state || state.won) return;
    const cur = byId.get(state.path[state.path.length - 1]);
    if (clickedId === cur.id) return;
    if (!cur.n.includes(clickedId)) {
      renderBorderHop(`${byId.get(clickedId).name} doesn’t share a land border with ${cur.name}! Click a highlighted bordering country.`);
      return;
    }
    state.path.push(clickedId);
    if (clickedId === state.goal.id) {
      state.won = true;
      state.wins = saveBest('hop', (loadBest().hop || 0) + 1);
      updateHopMap();
      const hops = state.path.length - 1;
      const opt = state.optimal.length - 1;
      renderBorderHop(
        hops <= opt
          ? `PERFECT ROUTE! You reached ${state.goal.name} in the optimal ${hops} hops!`
          : `You made it to ${state.goal.name} in ${hops} hops (shortest possible was ${opt})!`,
      );
      return;
    }
    updateHopMap();
    renderBorderHop('');
  }

  function onMapCountryClick(id) {
    if (!activeGame) return false;
    if (activeGame === 'pinpoint') {
      handlePinpointClick(id);
      return true;
    }
    if (activeGame === 'detective' && state && !state.resolved) {
      resolveDetective(id);
      return true;
    }
    if (activeGame === 'hop') {
      handleHopClick(id);
      return true;
    }
    return false;
  }

  return {
    openMenu: renderMenu,
    stop,
    isActive: () => activeGame !== null,
    onMapCountryClick,
  };
}
