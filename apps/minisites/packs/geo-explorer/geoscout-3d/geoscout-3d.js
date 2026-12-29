/**
 * GeoScout 360°: 100% offline solo geography guessing game built on KidNet-Pi's 360° sphere engine.
 */
import { api, button, el, icon } from '../shared/dom.js';
import { hush, lookUp, speaker, startFrame } from '../shared/frame.js';
import {
  CONTINENT_VIEWS,
  HINT_SHARES,
  MAX_POINTS,
  PERFECT_KM,
  afterHints,
  directionTo,
  distanceText,
  haversineKm,
  scoreFor,
  seeded,
} from '../shared/geo-math.js';
import { BIOMES, CLIMATES, CONTINENTS, LOCATIONS } from '../shared/locations.js';
import { PanoViewer } from '../shared/pano3d.js';
import { Panoramas } from '../shared/panoramas.js';
import { reliefLayer } from '../shared/world-layers.js';
import { WorldMap } from '../shared/world-map.js';

const ROUNDS_PER_GAME = 5;
const SAVE_KEY = 'geoscout-active-game';
const UNIT_KEY = 'geoscout-unit';
const BEST_KEY = 'geoscout-local-best';

const BY_ID = new Map(LOCATIONS.map((place) => [place.id, place]));

const todayKey = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

function shuffled(list, rand) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Picks diverse rounds across continents for world modes, or all places in a chosen continent. */
function buildRounds(mode, continent = null) {
  if (mode === 'continent' && continent) {
    const matching = LOCATIONS.filter((place) => place.continent === continent);
    return shuffled(matching, Math.random).slice(0, Math.min(ROUNDS_PER_GAME, matching.length)).map((p) => p.id);
  }
  const rand = mode === 'daily' ? seeded(`geoscout-daily:${todayKey()}`) : Math.random;
  const byContinent = new Map();
  for (const place of shuffled(LOCATIONS, rand)) {
    const bucket = byContinent.get(place.continent) ?? [];
    bucket.push(place);
    byContinent.set(place.continent, bucket);
  }
  const chosen = [];
  for (const name of shuffled([...byContinent.keys()], rand)) {
    const next = byContinent.get(name)?.pop();
    if (next) chosen.push(next.id);
    if (chosen.length === ROUNDS_PER_GAME) break;
  }
  if (chosen.length < ROUNDS_PER_GAME) {
    for (const place of shuffled(LOCATIONS, rand)) {
      if (!chosen.includes(place.id)) chosen.push(place.id);
      if (chosen.length === ROUNDS_PER_GAME) break;
    }
  }
  return chosen;
}

function praiseFor(km) {
  if (km <= PERFECT_KM) return 'Bullseye! Right on the spot!';
  if (km <= 250) return 'Amazing detective work!';
  if (km <= 1000) return 'Great geography sense!';
  if (km <= 2500) return 'Good neighborhood — getting closer!';
  return 'What a journey! Check the Field Notes below.';
}

function modeLabel(mode, continent) {
  if (mode === 'classic') return 'Classic 5-Round World';
  if (mode === 'continent') return `${continent} Focus`;
  if (mode === 'daily') return 'Daily World Challenge';
  return 'Explorer Practice';
}

/** The same in one or two words, for the row of facts over the view. */
function modeName(mode, continent) {
  return { classic: 'Classic', continent, daily: 'Daily World' }[mode] ?? 'Practice';
}

function formatPoints(value) {
  return Math.round(value).toString().replace(/\B(?=(\d{3})+$)/g, ',');
}

const pointsText = (value) => `${formatPoints(value)} ${Math.round(value) === 1 ? 'pt' : 'pts'}`;

function renderLeaderboardSection(board, localBest) {
  const box = el('section', { class: 'gs-board', 'aria-label': 'Best scores' });
  if (board?.cozyMode) {
    const best = Math.max(board.personalBest?.score ?? 0, localBest ?? 0);
    box.append(
      el('h3', {}, 'Cozy Mode is on'),
      el('p', { class: 'muted' }, best > 0
        ? `Your personal best expedition is ${formatPoints(best)} points. Enjoy exploring at your own pace!`
        : 'Play at your own pace — scores stay private just for you.'),
    );
    return box;
  }
  const best = Math.max(board?.personalBest?.score ?? 0, localBest ?? 0);
  box.append(
    el('h3', {}, 'Household High Scores'),
    best > 0 && el('p', { class: 'muted' }, `Your personal best: ${formatPoints(best)} points`),
  );
  const scores = board?.scores ?? [];
  if (scores.length === 0) {
    box.append(el('p', { class: 'muted' }, 'Finish a 5-round expedition to put the first score on the board!'));
    return box;
  }
  const list = el('ol', { class: 'gs-board-list' });
  for (const entry of scores.slice(0, 6)) {
    list.append(
      el('li', { class: 'gs-board-row' },
        el('span', { class: 'gs-rank' }, String(entry.rank)),
        el('span', {}, entry.name),
        el('strong', {}, pointsText(entry.score))),
    );
  }
  box.append(list);
  return box;
}

async function boot() {
  let state = null;
  let viewer = null;
  let guessMap = null;
  let revealMap = null;
  let summaryMap = null;
  let latestBoard = null;
  /** The score on its way to KidNet, once the last round is over. */
  let submission = null;
  let unit = 'km';

  const panoramas = new Panoramas();

  const saveGame = () => {
    if (!frame?.store) return;
    if (state && !state.finished) frame.store.set(SAVE_KEY, state);
    else frame.store.set(SAVE_KEY, null);
  };

  const frame = await startFrame({
    slug: 'geoscout-3d',
    wing: 'play',
    title: 'GeoScout 360°',
    restNote: 'Your expedition is saved.',
    onWindDown: () => {
      saveGame();
    },
    onRest: (isResting) => {
      viewer?.pause(isResting);
      if (isResting) saveGame();
    },
  });

  unit = frame.store.get(UNIT_KEY, 'km') === 'mi' ? 'mi' : 'km';

  const unitToggle = button(unit === 'km' ? 'km' : 'mi', () => {
    unit = unit === 'km' ? 'mi' : 'km';
    frame.store.set(UNIT_KEY, unit);
    frame.audio.play('tap');
    syncUnitUi();
  }, { class: 'kn-link', 'aria-label': 'Switch between kilometers and miles' });

  const menuBtn = button('Modes', () => {
    frame.audio.play('tap');
    hush();
    saveGame();
    showLobby();
  }, { class: 'kn-link', icon: 'globe', hidden: true });

  frame.tools.append(unitToggle, menuBtn);

  const stage = el('div', { class: 'gs-stage' });
  frame.main.append(stage);

  let activeRevealUpdate = null;
  function syncUnitUi() {
    unitToggle.textContent = unit === 'km' ? 'km' : 'mi';
    unitToggle.setAttribute('aria-pressed', String(unit === 'mi'));
    activeRevealUpdate?.();
  }
  syncUnitUi();

  const loadBoard = async () => {
    try {
      latestBoard = await api('/api/arcade/scores/geoscout-3d');
    } catch {
      latestBoard = null;
    }
    return latestBoard;
  };

  function cleanupViews() {
    panoramas.stop();
    viewer?.dispose();
    viewer = null;
    guessMap?.dispose();
    guessMap = null;
    revealMap?.dispose();
    revealMap = null;
    summaryMap?.dispose();
    summaryMap = null;
    activeRevealUpdate = null;
  }

  function showLobby() {
    cleanupViews();
    menuBtn.hidden = true;
    const saved = frame.store.get(SAVE_KEY, null);
    const localBest = frame.store.get(BEST_KEY, 0);

    const lobby = el('div', { class: 'gs-lobby' });
    const inner = el('div', { class: 'gs-lobby-inner' });

    const hero = el('section', { class: 'gs-hero' },
      el('h2', {}, 'Where in the world are you?'),
      el('p', {}, 'Spin a 360° panorama, study the sky, plants, architecture and compass, ask for up to 3 clues if you need help, then drop your pin on the offline world map.'));
    inner.append(hero);

    if (saved && Array.isArray(saved.roundIds) && saved.roundIndex < saved.roundIds.length) {
      const resumeBar = el('div', { class: 'gs-resume' },
        el('div', {},
          el('strong', {}, `Resume ${modeLabel(saved.mode, saved.continent)}`),
          el('p', { class: 'muted' }, `Round ${saved.roundIndex + 1} of ${saved.roundIds.length} · ${pointsText(saved.totalScore)}`)),
        el('div', { class: 'chips' },
          button('Resume Expedition', () => {
            frame.audio.play('tap');
            state = saved;
            startRound();
          }, { class: 'chip primary', icon: 'compass' }),
          button('Discard', () => {
            frame.audio.play('tap');
            frame.store.set(SAVE_KEY, null);
            resumeBar.remove();
          }, { class: 'chip' })));
      inner.append(resumeBar);
    }

    const continentBox = el('section', { class: 'gs-continent-picker', hidden: true });
    const continentChips = el('div', { class: 'chips' });
    for (const name of CONTINENTS) {
      const count = LOCATIONS.filter((p) => p.continent === name).length;
      continentChips.append(
        button(`${name} (${count})`, () => {
          frame.audio.play('tap');
          beginGame('continent', name);
        }, { class: 'chip' }),
      );
    }
    continentBox.append(el('h3', {}, 'Choose a continent to explore'), continentChips);

    const makeModeCard = (mode, title, badge, desc, iconName, onChoose) =>
      el('button', {
        type: 'button',
        class: 'gs-mode-card',
        'data-mode': mode,
        onclick: () => {
          frame.audio.play('tap');
          onChoose();
        },
      },
        el('div', { class: 'gs-mode-head' }, icon(iconName), el('h3', {}, title)),
        el('span', { class: 'gs-mode-badge' }, badge),
        el('p', {}, desc));

    const modesGrid = el('div', { class: 'gs-modes' },
      makeModeCard(
        'classic',
        'Classic 5-Round World',
        '5 Rounds · Scored',
        'Visit five surprise places across Earth’s continents and aim for 25,000 points.',
        'globe',
        () => beginGame('classic'),
      ),
      makeModeCard(
        'continent',
        'Continent Focus',
        'Pick 1 Continent',
        'Zoom your map into Africa, Asia, Europe, the Americas, Oceania or Antarctica.',
        'map',
        () => {
          continentBox.hidden = !continentBox.hidden;
          if (!continentBox.hidden) continentBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        },
      ),
      makeModeCard(
        'practice',
        'Explorer Practice',
        'Relaxed · No Pressure',
        'Take all the clues you want and learn world landmarks without keeping score.',
        'leaf',
        () => beginGame('practice'),
      ),
      makeModeCard(
        'daily',
        'Daily World Challenge',
        todayKey(),
        'Same five mystery places for everyone today — compare notes with your family!',
        'calendar',
        () => beginGame('daily'),
      ));

    inner.append(modesGrid, continentBox);

    const boardHost = el('div', {});
    boardHost.append(renderLeaderboardSection(latestBoard, localBest));
    inner.append(boardHost);

    lobby.append(inner);
    stage.replaceChildren(lobby);

    void loadBoard().then((board) => {
      if (lobby.isConnected) boardHost.replaceChildren(renderLeaderboardSection(board, frame.store.get(BEST_KEY, 0)));
    });
  }

  function beginGame(mode, continent = null) {
    state = {
      mode,
      continent,
      roundIds: buildRounds(mode, continent),
      roundIndex: 0,
      totalScore: 0,
      hintsUsed: 0,
      results: [],
      finished: false,
    };
    saveGame();
    startRound();
  }

  function startRound() {
    cleanupViews();
    menuBtn.hidden = false;
    hush();

    const placeId = state.roundIds[state.roundIndex];
    const place = BY_ID.get(placeId);
    if (!place) {
      showSummary();
      return;
    }

    const isPractice = state.mode === 'practice';
    let currentGuess = null;
    let mapExpanded = false;

    const playRoot = el('div', { class: 'gs-play' });
    const panoWrap = el('div', { class: 'gs-pano-wrap' });
    playRoot.append(panoWrap);

    const coverProgress = el('progress', { max: '1', value: '0' });
    const cover = el('div', { class: 'pano-cover' },
      icon('compass'),
      el('span', {}, `Arriving at Round ${state.roundIndex + 1}…`),
      coverProgress);
    panoWrap.append(cover);

    const scorePill = !isPractice
      ? el('div', { class: 'gs-pill', 'data-hud': 'score' }, 'Score ', el('strong', {}, formatPoints(state.totalScore)))
      : el('div', { class: 'gs-pill', 'data-hud': 'score' }, 'Practice Mode');

    const hud = el('div', { class: 'gs-hud' },
      el('div', { class: 'gs-pill', 'data-hud': 'round' }, `Round ${state.roundIndex + 1} / ${state.roundIds.length}`),
      !isPractice && el('div', { class: 'gs-pill' }, modeName(state.mode, state.continent)),
      scorePill);

    const viewTools = el('div', { class: 'view-tools gs-view-tools' },
      button('', () => { frame.audio.play('tap'); void viewer?.stepZoom(1.3); }, { class: 'chip round', icon: 'plus', 'aria-label': 'Zoom in' }),
      button('', () => { frame.audio.play('tap'); void viewer?.stepZoom(1 / 1.3); }, { class: 'chip round', icon: 'minus', 'aria-label': 'Zoom out' }),
      button('', () => { frame.audio.play('tap'); void viewer?.goHome(); }, { class: 'chip round', icon: 'reset', 'aria-label': 'Reset view' }));

    const cluesList = el('div', { class: 'gs-clues-list', role: 'log', 'aria-label': 'Clues' });
    const hintMultiplier = el('span', { class: 'gs-pill', 'data-hud': 'multiplier' });

    const renderClues = () => {
      cluesList.replaceChildren();
      for (let i = 0; i < state.hintsUsed; i++) {
        cluesList.append(
          el('div', { class: 'gs-clue-card' },
            el('strong', {}, `Clue ${i + 1} of 3`),
            el('span', {}, place.clues[i])));
      }
      cluesList.scrollTop = cluesList.scrollHeight;
      const nextHint = state.hintsUsed + 1;
      const pct = Math.round(HINT_SHARES[state.hintsUsed] * 100);
      hintMultiplier.textContent = isPractice ? `${state.hintsUsed}/3 clues used` : `Score share: ${pct}%`;
      if (state.hintsUsed >= 3) {
        hintBtn.disabled = true;
        hintBtn.replaceChildren(icon('hint'), el('span', {}, 'All 3 clues shown'));
      } else {
        hintBtn.disabled = false;
        const nextPct = Math.round(HINT_SHARES[nextHint] * 100);
        const note = isPractice ? '' : ` (${nextPct}%)`;
        hintBtn.replaceChildren(icon('hint'), el('span', {}, `Hint ${nextHint}/3${note}`));
      }
    };

    const hintBtn = button('', () => {
      if (state.hintsUsed >= 3) return;
      state.hintsUsed += 1;
      saveGame();
      frame.audio.play('hint');
      renderClues();
    }, { class: 'chip', icon: 'hint', 'data-action': 'hint' });

    const cluesTray = el('div', { class: 'gs-clues-tray' },
      cluesList,
      el('div', { class: 'gs-clue-bar' }, hintBtn, hintMultiplier));

    renderClues();

    const mapDock = el('section', { class: 'gs-map-dock is-mobile-hidden', 'aria-label': 'Guess map' });
    const expandBtn = button('Expand', () => {
      mapExpanded = !mapExpanded;
      mapDock.classList.toggle('is-expanded', mapExpanded);
      expandBtn.textContent = mapExpanded ? 'Shrink' : 'Expand';
      expandBtn.setAttribute('aria-pressed', String(mapExpanded));
      frame.audio.play('tap');
    }, { class: 'chip gs-expand-btn', 'aria-pressed': 'false' });

    const showMobileMap = (isOpen) => {
      mapDock.classList.toggle('is-mobile-hidden', !isOpen);
      playRoot.classList.toggle('is-map-open', isOpen);
      cluesList.scrollTop = cluesList.scrollHeight;
      frame.audio.play('tap');
    };
    const closeMobileBtn = button('360° View', () => showMobileMap(false), { class: 'chip gs-mobile-close-btn', icon: 'view', 'data-action': 'close-map' });

    const mapHeader = el('div', { class: 'gs-map-header' },
      el('span', {}, 'Tap the map to drop your pin'),
      expandBtn, closeMobileBtn);

    const mapWrap = el('div', { class: 'gs-map-canvas-wrap' });
    const mapZoomTools = el('div', { class: 'view-tools gs-map-tools' },
      button('', () => { frame.audio.play('tap'); void guessMap?.stepZoom(1.6); }, { class: 'chip round', icon: 'plus', 'aria-label': 'Zoom map in' }),
      button('', () => { frame.audio.play('tap'); void guessMap?.stepZoom(1 / 1.6); }, { class: 'chip round', icon: 'minus', 'aria-label': 'Zoom map out' }),
      button('', () => {
        frame.audio.play('tap');
        if (state.mode === 'continent' && state.continent) void guessMap?.showArea(CONTINENT_VIEWS[state.continent]);
        else void guessMap?.setView({ lon: 12, lat: 14, zoom: 1 });
      }, { class: 'chip round', icon: 'reset', 'aria-label': 'Reset map view' }));
    mapWrap.append(mapZoomTools);

    const mapStatus = el('span', { class: 'gs-map-status' }, 'No pin placed yet');
    const lockBtn = button('Lock In Guess', () => {
      if (!currentGuess) return;
      frame.audio.play('tap');
      showReveal(place, currentGuess);
    }, { class: 'chip primary', icon: 'check', disabled: true, 'data-action': 'lock-guess' });

    const mapFooter = el('div', { class: 'gs-map-footer' }, mapStatus, lockBtn);
    mapDock.append(mapHeader, mapWrap, mapFooter);

    const mobileMapBtn = button('Open Map', () => showMobileMap(true), { class: 'chip primary gs-mobile-map-btn', icon: 'map', 'data-action': 'open-map' });

    playRoot.append(hud, viewTools, cluesTray, mapDock, mobileMapBtn);
    stage.replaceChildren(playRoot);

    viewer = new PanoViewer(panoWrap, {
      label: `Mystery 360 degree scene for round ${state.roundIndex + 1}`,
      onTick: () => frame.audio.play('tick'),
    });

    guessMap = new WorldMap(mapWrap, {
      label: 'Offline world map for placing your guess',
      layers: { physical: true },
      onPick: (spot) => {
        currentGuess = spot;
        guessMap.setMarks([{ ...spot, kind: 'guess' }]);
        lockBtn.disabled = false;
        const latLabel = `${Math.abs(spot.lat).toFixed(1)}°${spot.lat >= 0 ? 'N' : 'S'}`;
        const lonLabel = `${Math.abs(spot.lon).toFixed(1)}°${spot.lon >= 0 ? 'E' : 'W'}`;
        mapStatus.textContent = `Pin at ${latLabel}, ${lonLabel}`;
        frame.audio.play('pin');
      },
    });
    if (state.mode === 'continent' && state.continent) {
      void guessMap.showArea(CONTINENT_VIEWS[state.continent], { isInstant: true });
    }

    const arrive = (picture) => {
      if (!picture || !viewer || !playRoot.isConnected) return;
      viewer.setPicture(picture, { yaw: place.heading, pitch: place.tilt ?? 2, fov: 85, isArriving: true });
      cover.classList.add('is-gone');
    };
    const cached = panoramas.peek(place);
    if (cached) arrive(cached);
    else {
      void panoramas.paint(place, viewer.bestWidth, {
        onProgress: (share) => { coverProgress.value = share; },
      }).then(arrive).catch(() => {
        coverProgress.remove();
        cover.querySelector('span').textContent = 'This view could not be painted. Your clues still work!';
        cover.classList.add('is-broken');
      });
    }
  }

  function showReveal(place, guess) {
    cleanupViews();
    const isPractice = state.mode === 'practice';
    const continentScope = state.mode === 'continent' ? state.continent : null;
    const km = haversineKm(guess, place);
    const rawScore = scoreFor(km, continentScope);
    const roundScore = isPractice ? 0 : afterHints(rawScore, state.hintsUsed);
    const bearing = directionTo(guess, place);

    state.results.push({
      id: place.id,
      name: place.name,
      country: place.country,
      continent: place.continent,
      guess,
      target: { lat: place.lat, lon: place.lon },
      km,
      rawScore,
      hintsUsed: state.hintsUsed,
      points: roundScore,
    });
    state.totalScore += roundScore;
    state.roundIndex += 1;
    state.hintsUsed = 0;
    const isLast = state.roundIndex >= state.roundIds.length;
    if (isLast) {
      state.finished = true;
      // Sent right away, so the score counts even when time runs out before the summary.
      submission = isPractice ? null : submitScore(state);
    }
    saveGame();

    const revealRoot = el('div', { class: 'gs-reveal', 'data-view': 'reveal' });
    const mapBox = el('div', { class: 'gs-reveal-map' });
    const panel = el('aside', { class: 'gs-reveal-panel' });

    const distReadout = el('span', { 'data-reveal': 'distance' });
    const sharePct = Math.round(HINT_SHARES[state.results.at(-1).hintsUsed] * 100);

    const scoreHero = el('section', { class: 'gs-score-hero' },
      el('span', {}, praiseFor(km)),
      el('div', { class: 'gs-score-number', 'data-reveal': 'points' },
        isPractice ? 'Practice Round' : `+${pointsText(roundScore)}`),
      el('div', { class: 'gs-score-meta' },
        distReadout,
        el('span', {}, `Target was ${bearing} of your pin`)));

    const breakdown = !isPractice
      ? el('dl', { class: 'gs-breakdown' },
          el('dt', {}, 'Distance score'), el('dd', {}, `${formatPoints(rawScore)} / ${formatPoints(MAX_POINTS)}`),
          el('dt', {}, `Clues used (${state.results.at(-1).hintsUsed})`), el('dd', {}, `× ${sharePct}%`),
          el('dt', {}, 'Round points'), el('dd', {}, pointsText(roundScore)),
          el('dt', {}, 'Expedition total'), el('dd', {}, pointsText(state.totalScore)))
      : null;

    const climate = CLIMATES[place.climateZone]?.[0] ?? place.climateZone;
    const biome = BIOMES[place.biome] ?? place.biome;
    const speakBtn = speaker(`${place.name}, in ${place.country}. ${place.fieldNotes}`);

    const fieldNotesCard = el('section', { class: 'gs-field-notes' },
      el('div', { class: 'gs-field-notes-head' },
        el('div', {},
          el('h2', {}, place.name),
          el('p', { class: 'muted' }, `${place.country} · ${place.region} (${place.continent})`)),
        speakBtn),
      el('dl', { class: 'fact-list' },
        el('div', {}, el('dt', {}, 'Habitat'), el('dd', {}, biome)),
        el('div', {}, el('dt', {}, 'Climate'), el('dd', {}, climate)),
        place.wonder && el('div', {}, el('dt', {}, 'Status'), el('dd', {}, place.wonder))),
      el('p', {}, place.fieldNotes));

    const nextBtn = button(isLast ? 'See Expedition Summary' : `Next Round (${state.roundIndex + 1}/${state.roundIds.length})`, () => {
      frame.audio.play('tap');
      hush();
      if (isLast) showSummary();
      else startRound();
    }, { class: 'chip primary', icon: 'compass', 'data-action': 'next-round' });

    const actions = el('div', { class: 'gs-reveal-actions' },
      nextBtn,
      lookUp(place.kiwixQuery, frame));

    panel.append(scoreHero, breakdown, fieldNotesCard, actions);
    revealRoot.append(mapBox, panel);
    stage.replaceChildren(revealRoot);

    revealMap = new WorldMap(mapBox, {
      label: `Map showing your guess and ${place.name}`,
      layers: { physical: true },
    });

    activeRevealUpdate = () => {
      const label = distanceText(km, unit);
      distReadout.textContent = `${label} away`;
      if (isDrawn) revealMap?.setArcLabel(label);
    };
    let isDrawn = false;
    activeRevealUpdate();

    void revealMap.reveal(guess, place, {
      unit,
      onStart: () => frame.audio.play('travel'),
    }).then(() => {
      if (!revealRoot.isConnected) return;
      isDrawn = true;
      activeRevealUpdate?.(); // The unit may have changed on the way.
      frame.audio.play(km <= 1000 ? 'round' : 'far');
    });
  }

  /** Keeps the best score on this device and sends the score to KidNet. Resolves with the board, or `null`. */
  function submitScore({ totalScore, mode, continent, results }) {
    if (totalScore > frame.store.get(BEST_KEY, 0)) frame.store.set(BEST_KEY, totalScore);
    return api('/api/arcade/scores/geoscout-3d', {
      method: 'POST',
      body: { score: totalScore, meta: { mode, rounds: results.length, ...(continent ? { continent } : {}) } },
    }).catch(() => null);
  }

  function showSummary() {
    cleanupViews();
    const isPractice = state.mode === 'practice';
    const maxPossible = state.results.length * MAX_POINTS;
    frame.audio.play('finish');

    const summaryRoot = el('div', { class: 'gs-summary', 'data-view': 'summary' });
    const mapBox = el('div', { class: 'gs-summary-map' });
    const panel = el('aside', { class: 'gs-summary-panel' });

    const savedNote = el('span', { 'data-summary': 'saved', role: 'status' }, isPractice ? 'Great practice run!' : 'Saving your score…');
    const hero = el('section', { class: 'gs-score-hero' },
      el('span', {}, `${modeLabel(state.mode, state.continent)} Complete!`),
      el('div', { class: 'gs-score-number', 'data-summary': 'total' },
        isPractice ? `${state.results.length} Places Explored` : `${formatPoints(state.totalScore)} / ${formatPoints(maxPossible)}`),
      el('div', { class: 'gs-score-meta' },
        savedNote));

    const list = el('ol', { class: 'gs-round-list' });
    const renderRoundList = () => {
      list.replaceChildren();
      for (const [idx, item] of state.results.entries()) {
        list.append(
          el('li', { class: 'gs-round-item' },
            el('strong', {}, `${idx + 1}. ${item.name}`),
            el('span', { class: 'gs-round-pts' }, isPractice ? distanceText(item.km, unit) : pointsText(item.points)),
            el('small', {}, `${item.country} · ${distanceText(item.km, unit)} away · ${item.hintsUsed} clue${item.hintsUsed === 1 ? '' : 's'}`)));
      }
    };
    renderRoundList();
    activeRevealUpdate = renderRoundList;

    const boardHost = el('div', {});
    boardHost.append(renderLeaderboardSection(latestBoard, frame.store.get(BEST_KEY, 0)));

    const actions = el('div', { class: 'chips' },
      button('Play Again', () => {
        frame.audio.play('tap');
        beginGame(state.mode, state.continent);
      }, { class: 'chip primary', icon: 'compass' }),
      button('All Modes', () => {
        frame.audio.play('tap');
        showLobby();
      }, { class: 'chip', icon: 'globe' }));

    panel.append(hero, list, boardHost, actions);
    summaryRoot.append(mapBox, panel);
    stage.replaceChildren(summaryRoot);

    summaryMap = new WorldMap(mapBox, {
      label: 'Expedition summary map with all rounds',
      layers: { physical: true },
    });
    const marks = [];
    const arcs = [];
    const points = [];
    for (const [idx, item] of state.results.entries()) {
      marks.push({ ...item.guess, kind: 'guess' });
      marks.push({ ...item.target, kind: 'target', label: `${idx + 1}. ${item.name}` });
      arcs.push({ from: item.guess, to: item.target });
      points.push(item.guess, item.target);
    }
    summaryMap.setMarks(marks);
    summaryMap.setArcs(arcs);
    if (points.length) void summaryMap.fit(points, { room: 1.4, isInstant: true });

    void submission?.then((board) => {
      if (board) latestBoard = board;
      if (!summaryRoot.isConnected) return;
      savedNote.textContent = !board
        ? 'Saved on this device. KidNet did not answer.'
        : board.cozyMode ? 'Saved, just for you.' : 'Score saved to KidNet!';
      if (board) boardHost.replaceChildren(renderLeaderboardSection(board, frame.store.get(BEST_KEY, 0)));
    });
  }

  showLobby();
  // The map is painted while the child chooses a mode, so it is there when the first round starts.
  reliefLayer();
}

void boot();
