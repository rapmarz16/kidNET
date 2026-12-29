/**
 * World Atlas Pro — Interactive Geopolitical & Data World Atlas for Older Kids (100% Offline)
 */
import { byId, el, lookUp, startExplore } from '../shared/kidnet-explore.js';
import { COUNTRIES, WONDERS } from './countries-data.js';
import { flagElement } from './flags.js';
import { CHOROPLETHS, createMapEngine } from './map-engine.js';
import { createGamesController } from './games.js';

const byCode = new Map(COUNTRIES.map((c) => [c.id, c]));

// --- Formatting & World Ranks --------------------------------------------------------

const fmt = {
  num(n) {
    if (!n || n <= 0) return '0';
    return Math.round(n).toLocaleString('en-US');
  },
  pop(n) {
    if (!n || n <= 0) return 'Uninhabited';
    if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
    if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
    if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
    return String(Math.round(n));
  },
  usd(n) {
    if (!n || n <= 0) return 'N/A';
    if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
    if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
    if (n >= 1e6) return `$${(n / 1e6).toFixed(0)}M`;
    return `$${Math.round(n).toLocaleString('en-US')}`;
  },
  usdPerCapita(n) {
    if (!n || n <= 0) return 'N/A';
    return `$${Math.round(n).toLocaleString('en-US')}`;
  },
  area(km2) {
    if (!km2 || km2 <= 0) return 'N/A';
    return `${Math.round(km2).toLocaleString('en-US')} km²`;
  },
  areaCompare(km2) {
    if (!km2 || km2 <= 0) return '';
    const texas = 695_662;
    const uk = 242_495;
    if (km2 >= texas * 1.4) return `≈ ${(km2 / texas).toFixed(1)}× size of Texas`;
    if (km2 >= uk * 0.6) return `≈ ${(km2 / uk).toFixed(1)}× size of the UK`;
    const nyc = 783;
    return `≈ ${Math.max(1, Math.round(km2 / nyc)).toLocaleString('en-US')}× size of NYC`;
  },
  milShort(n) {
    if (!n || n <= 0) return 'None (0)';
    if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
    if (n >= 1e3) return `${Math.round(n / 1e3).toLocaleString('en-US')}K`;
    return String(n);
  },
};

function computeRanks(getValue) {
  const ranked = COUNTRIES
    .filter((c) => c.id !== 'ATA' && getValue(c) > 0)
    .sort((a, b) => getValue(b) - getValue(a));
  const map = new Map();
  ranked.forEach((c, idx) => map.set(c.id, idx + 1));
  return { map, total: ranked.length, max: ranked[0] ? getValue(ranked[0]) : 1 };
}

const RANKS = {
  pop: computeRanks((c) => c.pop),
  gdp: computeRanks((c) => c.gdp),
  gdpPc: computeRanks((c) => (c.pop > 0 && c.gdp > 0 ? c.gdp / c.pop : 0)),
  mil: computeRanks((c) => c.mil),
  milUsd: computeRanks((c) => c.milUsd),
  area: computeRanks((c) => c.area),
  life: computeRanks((c) => c.life),
  density: computeRanks((c) => (c.area > 0 && c.pop > 0 ? c.pop / c.area : 0)),
  borders: computeRanks((c) => c.n.length),
};

const WORLD_POP = COUNTRIES.reduce((sum, c) => sum + (c.pop || 0), 0);
const WORLD_GDP = COUNTRIES.reduce((sum, c) => sum + (c.gdp || 0), 0);

function metricSummary(country, mode) {
  if (mode === 'population') return `Pop: ${fmt.pop(country.pop)}`;
  if (mode === 'gdp') return `GDP: ${fmt.usd(country.gdp)}`;
  if (mode === 'gdpPerCapita') return `GDP/Cap: ${fmt.usdPerCapita(country.pop > 0 ? country.gdp / country.pop : 0)}`;
  if (mode === 'military') return `Military: ${fmt.milShort(country.mil)}`;
  if (mode === 'milUsd') return `Defense: ${fmt.usd(country.milUsd)}`;
  if (mode === 'area') return `Area: ${fmt.area(country.area)}`;
  return `Pop: ${fmt.pop(country.pop)} · GDP: ${fmt.usd(country.gdp)}`;
}

// --- Application State ---------------------------------------------------------------

let activeTab = 'dossier';
let activeChoropleth = 'political';
let selectedId = 'USA';
let compareA = 'USA';
let compareB = 'CHN';
let rankingMetric = 'gdp';
let rankingRegion = 'All';

let showCapitals = true;
let showWonders = false;
let showNight = false;
let nightPlaying = false;
let nightTimer = 0;
let nightHour = new Date().getUTCHours() + new Date().getUTCMinutes() / 60;

let measureMode = false;
let measureOrigin = null;

const statusPill = byId('map-status');
const setStatus = (text) => {
  statusPill.textContent = text;
  statusPill.hidden = !text;
};

// --- Initialize Map Engine -----------------------------------------------------------

const map = createMapEngine({
  container: byId('map-canvas'),
  tooltipEl: byId('map-tooltip'),
  countries: COUNTRIES,
  wonders: WONDERS,
  formatMetric: metricSummary,
  onSelectCountry: handleCountryClick,
  onSelectWonder: handleWonderClick,
});

const panelBody = byId('panel-body');
const games = createGamesController({
  panel: panelBody,
  countries: COUNTRIES,
  byId: byCode,
  map,
  fmt,
  onStatus: setStatus,
});

// --- Choropleth & Legend Bar ---------------------------------------------------------

const choroplethBar = byId('choropleth-bar');
const legendBar = byId('map-legend');

function renderLegend(mode) {
  const cfg = CHOROPLETHS[mode];
  if (!cfg.stops) {
    legendBar.replaceChildren(
      el('span', { class: 'legend-title' }, 'Political Borders:'),
      el('span', { class: 'muted' }, 'Click any country to inspect stats, borders & fun facts'),
    );
    return;
  }
  const grad = `linear-gradient(90deg, ${cfg.stops.join(', ')})`;
  legendBar.replaceChildren(
    el('span', { class: 'legend-title' }, `${cfg.label}:`),
    el('span', { class: 'legend-label' }, cfg.legend[0]),
    el('span', { class: 'legend-ramp', style: `background:${grad}` }),
    el('span', { class: 'legend-label' }, cfg.legend[cfg.legend.length - 1]),
  );
}

for (const [id, cfg] of Object.entries(CHOROPLETHS)) {
  const btn = el(
    'button',
    {
      type: 'button',
      class: 'mode-pill',
      'aria-pressed': String(id === activeChoropleth),
      onclick: () => {
        activeChoropleth = id;
        for (const child of choroplethBar.children) {
          child.setAttribute('aria-pressed', String(child === btn));
        }
        map.applyChoropleth(id);
        renderLegend(id);
      },
    },
    cfg.short,
  );
  choroplethBar.append(btn);
}
renderLegend(activeChoropleth);

// --- Map Overlays (Capitals, Wonders, Day/Night, Flight Measure) ---------------------

const overlayBar = byId('overlay-bar');
const nightControls = byId('night-controls');
const nightSlider = byId('night-slider');
const nightReadout = byId('night-readout');
const nightPlayBtn = byId('night-play');
const measureBanner = byId('measure-banner');

function updateNightUI() {
  const hrs = Math.floor(nightHour) % 24;
  const mins = Math.floor((nightHour % 1) * 60);
  nightReadout.textContent = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')} UTC`;
  nightSlider.value = String(nightHour.toFixed(2));
  map.setNightHour(nightHour);
}

function stopNightPlay() {
  nightPlaying = false;
  clearInterval(nightTimer);
  nightPlayBtn.textContent = '▶ Rotate Sun';
}

nightSlider.addEventListener('input', () => {
  stopNightPlay();
  nightHour = Number(nightSlider.value);
  updateNightUI();
});
nightPlayBtn.addEventListener('click', () => {
  if (nightPlaying) {
    stopNightPlay();
    return;
  }
  nightPlaying = true;
  nightPlayBtn.textContent = '⏸ Pause';
  nightTimer = setInterval(() => {
    nightHour = (nightHour + 0.25) % 24;
    updateNightUI();
  }, 80);
});
byId('night-now').addEventListener('click', () => {
  stopNightPlay();
  const d = new Date();
  nightHour = d.getUTCHours() + d.getUTCMinutes() / 60;
  updateNightUI();
});

function toggleOverlay(key, btn) {
  if (key === 'capitals') {
    showCapitals = !showCapitals;
    map.setLayerVisible('capitals', showCapitals);
    btn.setAttribute('aria-pressed', String(showCapitals));
  } else if (key === 'wonders') {
    showWonders = !showWonders;
    map.setLayerVisible('wonders', showWonders);
    btn.setAttribute('aria-pressed', String(showWonders));
  } else if (key === 'night') {
    showNight = !showNight;
    map.setLayerVisible('night', showNight);
    nightControls.hidden = !showNight;
    if (showNight) updateNightUI();
    else stopNightPlay();
    btn.setAttribute('aria-pressed', String(showNight));
  } else if (key === 'measure') {
    measureMode = !measureMode;
    measureOrigin = null;
    btn.setAttribute('aria-pressed', String(measureMode));
    measureBanner.hidden = !measureMode;
    if (measureMode) {
      if (games.isActive()) switchTab('dossier');
      map.clearFlightArc();
      measureBanner.replaceChildren(el('span', {}, '✈ Flight Measure ON — click a starting country on the map!'));
    } else {
      map.clearFlightArc();
    }
  }
}

const OVERLAY_DEFS = [
  ['capitals', '★ Capitals', true],
  ['wonders', '◆ Wonders', false],
  ['night', '◐ Day / Night', false],
  ['measure', '✈ Flight Distance', false],
];
for (const [key, label, init] of OVERLAY_DEFS) {
  const btn = el('button', {
    type: 'button',
    class: 'overlay-pill',
    'aria-pressed': String(init),
    onclick: () => toggleOverlay(key, btn),
  }, label);
  overlayBar.append(btn);
}

// --- Search Bar & Region Filter ------------------------------------------------------

const searchInput = byId('country-search');
const searchResults = byId('search-results');

function updateSearch() {
  const q = searchInput.value.trim().toLowerCase();
  if (!q) {
    searchResults.hidden = true;
    searchResults.replaceChildren();
    return;
  }
  const matches = COUNTRIES.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      (c.cap && c.cap.toLowerCase().includes(q)) ||
      c.id.toLowerCase() === q ||
      c.region.toLowerCase().includes(q),
  ).slice(0, 8);

  if (matches.length === 0) {
    searchResults.replaceChildren(el('div', { class: 'search-empty' }, 'No country or capital found.'));
    searchResults.hidden = false;
    return;
  }

  searchResults.replaceChildren(
    ...matches.map((c) =>
      el(
        'button',
        {
          type: 'button',
          class: 'search-item',
          onclick: () => {
            searchInput.value = '';
            searchResults.hidden = true;
            if (activeTab === 'games') switchTab('dossier');
            selectCountry(c.id, true);
          },
        },
        flagElement(c.a2),
        el('div', { class: 'search-meta' },
          el('strong', {}, c.name),
          el('span', { class: 'muted' }, `${c.cap !== 'N/A' ? c.cap : c.region} · ${fmt.pop(c.pop)}`),
        ),
      ),
    ),
  );
  searchResults.hidden = false;
}

searchInput.addEventListener('input', updateSearch);
searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    searchInput.value = '';
    searchResults.hidden = true;
  }
  if (e.key === 'Enter') {
    const first = searchResults.querySelector('button');
    if (first) first.click();
  }
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('.search-wrap')) searchResults.hidden = true;
});

// Zoom controls
byId('zoom-in').addEventListener('click', () => map.zoomBy(1.65));
byId('zoom-out').addEventListener('click', () => map.zoomBy(1 / 1.65));
byId('zoom-reset').addEventListener('click', () => map.resetView());

// --- Tabs Controller -----------------------------------------------------------------

const tabButtons = [...document.querySelectorAll('.side-tab')];
for (const btn of tabButtons) {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
}

function switchTab(tab) {
  if (activeTab === 'games' && tab !== 'games') games.stop();
  activeTab = tab;
  for (const btn of tabButtons) {
    btn.setAttribute('aria-selected', String(btn.dataset.tab === tab));
  }
  if (tab === 'dossier') {
    map.clearFlightArc();
    map.filterRegion('All');
    map.highlightSelection(selectedId);
    renderDossier(selectedId);
  } else if (tab === 'compare') {
    map.filterRegion('All');
    renderCompare();
  } else if (tab === 'rankings') {
    map.clearFlightArc();
    renderRankings();
  } else if (tab === 'games') {
    if (measureMode) {
      const mBtn = overlayBar.children[3];
      toggleOverlay('measure', mBtn);
    }
    map.filterRegion('All');
    games.openMenu();
  }
}

// --- Map Click Handling --------------------------------------------------------------

function handleCountryClick(id) {
  // 1) If Geo-Arcade is active and consumes clicks
  if (activeTab === 'games' && games.onMapCountryClick(id)) return;

  // 2) If Flight Measure tool is active
  if (measureMode) {
    const c = byCode.get(id);
    if (!measureOrigin) {
      measureOrigin = c;
      map.highlightSelection(id);
      measureBanner.replaceChildren(
        el('span', {}, `✈ Origin: ${c.name} (${c.cap}). Now click a destination country!`),
      );
      return;
    }
    const km = map.drawFlightArc(measureOrigin.id, c.id, `${measureOrigin.cap} ✈ ${c.cap}`);
    const mi = Math.round(km * 0.621371);
    const jetHrs = (km / 880).toFixed(1);
    const sr71Min = Math.max(1, Math.round((km / 3540) * 60));
    const issMin = Math.max(1, Math.round((km / 27600) * 60));
    map.clearHighlights();
    map.highlightSet('is-compare-a', [measureOrigin.id]);
    map.highlightSet('is-compare-b', [c.id]);
    map.flyToPair(measureOrigin.id, c.id);
    measureBanner.replaceChildren(
      el('div', { class: 'measure-result' },
        el('strong', {}, `✈ ${measureOrigin.cap} (${measureOrigin.name}) → ${c.cap} (${c.name}): ${km.toLocaleString('en-US')} km (${mi.toLocaleString('en-US')} mi)`),
        el('span', {}, `Airliner: ~${jetHrs} hr · SR-71 Jet: ~${sr71Min} min · Space Station: ~${issMin} min`),
      ),
      el('button', {
        type: 'button',
        class: 'mini-btn',
        onclick: () => {
          measureOrigin = null;
          map.clearFlightArc();
          measureBanner.replaceChildren(el('span', {}, '✈ Click a new starting country on the map!'));
        },
      }, 'New Flight'),
    );
    measureOrigin = null;
    return;
  }

  // 3) If Compare tab is active, set second country cleanly
  if (activeTab === 'compare') {
    if (id !== compareA) compareB = id;
    renderCompare();
    return;
  }

  // 4) Default: inspect country dossier!
  if (activeTab !== 'dossier') switchTab('dossier');
  selectCountry(id, false);
}

function handleWonderClick(wonder) {
  if (activeTab === 'games') switchTab('dossier');
  map.clearHighlights();
  panelBody.replaceChildren(
    el('div', { class: 'wonder-card' },
      el('span', { class: 'pill-badge is-gold' }, `◆ World Wonder · ${wonder.kind}`),
      el('h2', {}, wonder.name),
      el('p', { class: 'wonder-metric' }, wonder.metric),
      el('p', { class: 'fact-text' }, wonder.fact),
      el('p', { class: 'muted' }, `Coordinates: ${wonder.lat.toFixed(2)}°, ${wonder.lon.toFixed(2)}°`),
      el('div', { class: 'inline-actions' },
        lookUp(wonder.name, `Look up “${wonder.name}”`),
        el('button', { type: 'button', class: 'mini-btn', onclick: () => selectCountry(selectedId, false) }, 'Back to Country'),
      ),
    ),
  );
}

function selectCountry(id, fly = false) {
  const c = byCode.get(id);
  if (!c) return;
  selectedId = id;
  map.highlightSelection(id);
  if (fly) map.flyToCountry(id);
  renderDossier(id);
}

// --- 1. COUNTRY DOSSIER RENDERER -----------------------------------------------------

function rankPill(rankObj, id) {
  const r = rankObj.map.get(id);
  if (!r) return null;
  return el('span', { class: `rank-tag${r <= 10 ? ' is-top10' : ''}` }, `#${r}`);
}

function logPct(val, max) {
  if (!val || val <= 0 || !max) return 0;
  return Math.max(4, Math.min(100, Math.round((Math.log10(val + 1) / Math.log10(max + 1)) * 100)));
}

function renderDossier(id) {
  const c = byCode.get(id);
  if (!c) return;
  const gdpPc = c.pop > 0 && c.gdp > 0 ? c.gdp / c.pop : 0;
  const density = c.area > 0 && c.pop > 0 ? c.pop / c.area : 0;
  const popShare = WORLD_POP > 0 ? ((c.pop / WORLD_POP) * 100).toFixed(2) : '0';
  const gdpShare = WORLD_GDP > 0 && c.gdp > 0 ? ((c.gdp / WORLD_GDP) * 100).toFixed(2) : '0';

  const statTiles = [
    {
      label: 'Capital City',
      value: c.cap,
      sub: c.id === 'ATA' ? 'International Science Zone' : `${c.capLat.toFixed(1)}°, ${c.capLon.toFixed(1)}°`,
      rank: null,
    },
    {
      label: 'Population',
      value: fmt.pop(c.pop),
      sub: c.pop > 0 ? `${fmt.num(c.pop)} (${popShare}% of Earth)` : 'Seasonal scientists',
      rank: rankPill(RANKS.pop, c.id),
    },
    {
      label: 'Economy (GDP)',
      value: fmt.usd(c.gdp),
      sub: gdpPc > 0 ? `${fmt.usdPerCapita(gdpPc)} / person · ${gdpShare}% world` : 'No commercial GDP',
      rank: rankPill(RANKS.gdp, c.id),
    },
    {
      label: 'Military Size',
      value: fmt.milShort(c.mil),
      sub: c.milUsd > 0 ? `Defense budget: ${fmt.usd(c.milUsd)}/yr` : c.mil === 0 ? 'No standing armed forces' : 'Active armed forces',
      rank: rankPill(RANKS.mil, c.id),
    },
    {
      label: 'Land Area',
      value: fmt.area(c.area),
      sub: fmt.areaCompare(c.area),
      rank: rankPill(RANKS.area, c.id),
    },
    {
      label: 'Life & Density',
      value: c.life > 0 ? `${c.life} yrs` : 'N/A',
      sub: density > 0 ? `${Math.round(density).toLocaleString('en-US')} people / km²` : 'Research outpost',
      rank: rankPill(RANKS.life, c.id),
    },
  ];

  const meters = [
    ['Population', fmt.pop(c.pop), logPct(c.pop, RANKS.pop.max), '#0ea5e9'],
    ['Economy (GDP)', fmt.usd(c.gdp), logPct(c.gdp, RANKS.gdp.max), '#10b981'],
    ['GDP / Person', fmt.usdPerCapita(gdpPc), logPct(gdpPc, RANKS.gdpPc.max), '#8b5cf6'],
    ['Military Force', fmt.milShort(c.mil), logPct(c.mil, RANKS.mil.max), '#ef4444'],
    ['Land Area', fmt.area(c.area), logPct(c.area, RANKS.area.max), '#f59e0b'],
  ];

  const neighbors = c.n.map((nid) => byCode.get(nid)).filter(Boolean);

  panelBody.replaceChildren(
    el('div', { class: 'dossier-head' },
      el('div', { class: 'dossier-flag-wrap' }, flagElement(c.a2, `Flag of ${c.name}`)),
      el('div', { class: 'dossier-title' },
        c.badge && el('span', { class: 'pill-badge is-gold' }, `★ ${c.badge}`),
        el('h2', {}, c.name),
        c.official !== c.name && el('p', { class: 'muted official-name' }, c.official),
        el('p', { class: 'muted' }, `${c.sub} · ${c.ll ? 'Landlocked' : c.n.length === 0 ? 'Island' : 'Coastal'}`),
      ),
    ),

    el('div', { class: 'inline-actions dossier-actions' },
      el('button', { type: 'button', class: 'mini-btn', onclick: () => map.flyToCountry(c.id) }, '⌖ Zoom In'),
      el('button', {
        type: 'button',
        class: 'mini-btn',
        onclick: () => {
          compareA = c.id;
          if (compareB === c.id) compareB = c.id === 'USA' ? 'CHN' : 'USA';
          switchTab('compare');
        },
      }, '⇄ Compare'),
      el('button', {
        type: 'button',
        class: 'mini-btn',
        onclick: () => {
          const pool = COUNTRIES.filter((x) => x.id !== c.id);
          const pick = pool[Math.floor(Math.random() * pool.length)];
          selectCountry(pick.id, true);
        },
      }, '🎲 Surprise Country'),
    ),

    el('div', { class: 'stat-grid' },
      ...statTiles.map((s) =>
        el('div', { class: 'stat-card' },
          el('div', { class: 'stat-top' },
            el('span', { class: 'stat-label' }, s.label),
            s.rank,
          ),
          el('strong', { class: 'stat-val' }, s.value),
          el('span', { class: 'stat-sub' }, s.sub),
        ),
      ),
    ),

    el('div', { class: 'dossier-section' },
      el('h3', {}, 'Global Scale Profile'),
      el('div', { class: 'meter-list' },
        ...meters.map(([label, text, pct, color]) =>
          el('div', { class: 'meter-row' },
            el('div', { class: 'meter-head' },
              el('span', {}, label),
              el('strong', {}, text),
            ),
            el('div', { class: 'meter-track' },
              el('div', { class: 'meter-fill', style: `width:${pct}%;background:${color}` }),
            ),
          ),
        ),
      ),
    ),

    el('div', { class: 'dossier-section fact-box' },
      el('h3', {}, 'Cool Fact & Intel'),
      el('p', { class: 'fact-text' }, c.fact),
      el('dl', { class: 'meta-dl' },
        el('div', {}, el('dt', {}, 'Currency'), el('dd', {}, c.cur)),
        el('div', {}, el('dt', {}, 'Languages'), el('dd', {}, c.lang)),
      ),
    ),

    el('div', { class: 'dossier-section' },
      el('h3', {}, `Bordering Countries (${neighbors.length})`),
      neighbors.length === 0
        ? el('p', { class: 'muted' }, c.id === 'ATA' ? 'Surrounded by the Southern Ocean.' : 'Island nation — zero land borders!')
        : el('div', { class: 'neighbor-chips' },
            ...neighbors.map((nb) =>
              el('button', {
                type: 'button',
                class: 'neighbor-chip',
                onclick: () => selectCountry(nb.id, true),
              }, flagElement(nb.a2), el('span', {}, nb.name)),
            ),
          ),
    ),

    el('div', { class: 'dossier-footer' },
      lookUp(c.name, `Look up ${c.name} in Encyclopedia`),
    ),
  );
}

// --- 2. HEAD-TO-HEAD COMPARE ---------------------------------------------------------

const PRESET_MATCHUPS = [
  ['USA', 'CHN', 'USA vs China'],
  ['IND', 'BRA', 'India vs Brazil'],
  ['JPN', 'DEU', 'Japan vs Germany'],
  ['GBR', 'FRA', 'UK vs France'],
  ['CAN', 'RUS', 'Canada vs Russia'],
  ['EGY', 'ZAF', 'Egypt vs S. Africa'],
];

function renderCompare() {
  const a = byCode.get(compareA) || COUNTRIES[0];
  const b = byCode.get(compareB) || COUNTRIES[1];

  map.clearHighlights();
  map.highlightSet('is-compare-a', [a.id]);
  map.highlightSet('is-compare-b', [b.id]);
  const distKm = map.drawFlightArc(a.id, b.id);
  map.flyToPair(a.id, b.id);

  const makeSelect = (currentId, side, onChange) => {
    const sel = el('select', { class: `cmp-select is-${side}`, 'aria-label': `Country ${side.toUpperCase()}` },
      ...COUNTRIES.map((c) => {
        const opt = el('option', { value: c.id }, c.name);
        if (c.id === currentId) opt.selected = true;
        return opt;
      }),
    );
    sel.addEventListener('change', () => onChange(sel.value));
    return sel;
  };

  const rows = [
    ['Population', a.pop, b.pop, fmt.pop],
    ['Economy (GDP)', a.gdp, b.gdp, fmt.usd],
    ['GDP / Person', a.pop > 0 ? a.gdp / a.pop : 0, b.pop > 0 ? b.gdp / b.pop : 0, fmt.usdPerCapita],
    ['Military Personnel', a.mil, b.mil, fmt.milShort],
    ['Defense Budget', a.milUsd, b.milUsd, fmt.usd],
    ['Land Area', a.area, b.area, fmt.area],
    ['Life Expectancy', a.life, b.life, (v) => (v > 0 ? `${v} yrs` : 'N/A')],
    ['Pop. Density', a.area > 0 ? a.pop / a.area : 0, b.area > 0 ? b.pop / b.area : 0, (v) => `${Math.round(v)}/km²`],
  ];

  const jetHrs = distKm ? (distKm / 880).toFixed(1) : '0';

  panelBody.replaceChildren(
    el('h2', {}, 'Country Showdown'),
    el('p', { class: 'muted' }, 'Pick two countries (or click any country on the map) to battle their stats head-to-head!'),

    el('div', { class: 'cmp-pickers' },
      el('div', { class: 'cmp-side is-a' }, flagElement(a.a2), makeSelect(a.id, 'a', (v) => { compareA = v; renderCompare(); })),
      el('button', {
        type: 'button',
        class: 'mini-btn cmp-swap',
        'aria-label': 'Swap countries',
        onclick: () => { [compareA, compareB] = [compareB, compareA]; renderCompare(); },
      }, '⇄'),
      el('div', { class: 'cmp-side is-b' }, flagElement(b.a2), makeSelect(b.id, 'b', (v) => { compareB = v; renderCompare(); })),
    ),

    el('div', { class: 'preset-row' },
      ...PRESET_MATCHUPS.map(([id1, id2, label]) =>
        el('button', {
          type: 'button',
          class: 'mini-btn',
          onclick: () => { compareA = id1; compareB = id2; renderCompare(); },
        }, label),
      ),
      el('button', {
        type: 'button',
        class: 'mini-btn',
        onclick: () => {
          const pool = COUNTRIES.filter((c) => c.pop > 5_000_000);
          compareA = pool[Math.floor(Math.random() * pool.length)].id;
          do { compareB = pool[Math.floor(Math.random() * pool.length)].id; } while (compareB === compareA);
          renderCompare();
        },
      }, '🎲 Random'),
    ),

    distKm !== null && el('div', { class: 'distance-pill' },
      `✈ ${a.cap} ↔ ${b.cap}: ${distKm.toLocaleString('en-US')} km (~${jetHrs} hr flight)`,
    ),

    el('div', { class: 'cmp-table' },
      ...rows.map(([label, va, vb, formatter]) => {
        const max = Math.max(va || 0, vb || 0, 1);
        const pa = Math.round(((va || 0) / max) * 100);
        const pb = Math.round(((vb || 0) / max) * 100);
        const ratio = va > 0 && vb > 0 ? (Math.max(va, vb) / Math.min(va, vb)).toFixed(1) : null;
        return el('div', { class: 'cmp-row' },
          el('div', { class: 'cmp-row-head' },
            el('span', { class: va > vb ? 'is-win-a' : '' }, `${va > vb ? '★ ' : ''}${formatter(va)}`),
            el('strong', {}, label, ratio && Number(ratio) >= 1.1 ? el('em', { class: 'cmp-ratio' }, ` (${ratio}×)`) : ''),
            el('span', { class: vb > va ? 'is-win-b' : '' }, `${formatter(vb)}${vb > va ? ' ★' : ''}`),
          ),
          el('div', { class: 'cmp-bars' },
            el('div', { class: 'cmp-bar-left' }, el('div', { class: 'cmp-fill is-a', style: `width:${pa}%` })),
            el('div', { class: 'cmp-bar-right' }, el('div', { class: 'cmp-fill is-b', style: `width:${pb}%` })),
          ),
        );
      }),
    ),
  );
}

// --- 3. WORLD TOP 15 RANKINGS --------------------------------------------------------

const RANK_METRICS = {
  gdp: { label: 'Largest Economies (GDP)', get: (c) => c.gdp, show: fmt.usd, mapMode: 'gdp' },
  pop: { label: 'Most Populous Countries', get: (c) => c.pop, show: fmt.pop, mapMode: 'population' },
  gdpPc: { label: 'Wealthiest (GDP / Person)', get: (c) => (c.pop > 0 && c.gdp > 0 ? c.gdp / c.pop : 0), show: fmt.usdPerCapita, mapMode: 'gdpPerCapita' },
  mil: { label: 'Largest Militaries', get: (c) => c.mil, show: fmt.milShort, mapMode: 'military' },
  milUsd: { label: 'Biggest Defense Budgets', get: (c) => c.milUsd, show: fmt.usd, mapMode: 'milUsd' },
  area: { label: 'Largest Land Area', get: (c) => c.area, show: fmt.area, mapMode: 'area' },
  borders: { label: 'Most Land Borders', get: (c) => c.n.length, show: (v) => `${v} borders`, mapMode: 'political' },
  density: { label: 'Most Crowded (Density)', get: (c) => (c.area > 0 ? c.pop / c.area : 0), show: (v) => `${Math.round(v).toLocaleString('en-US')}/km²`, mapMode: 'population' },
  life: { label: 'Longest Life Expectancy', get: (c) => c.life, show: (v) => `${v} yrs`, mapMode: 'political' },
};

const REGIONS = ['All', 'Africa', 'Americas', 'Asia', 'Europe', 'Oceania'];

function renderRankings() {
  const cfg = RANK_METRICS[rankingMetric];
  const filtered = COUNTRIES
    .filter((c) => c.id !== 'ATA' && (rankingRegion === 'All' || c.region === rankingRegion) && cfg.get(c) > 0)
    .sort((a, b) => cfg.get(b) - cfg.get(a))
    .slice(0, 15);
  const topVal = filtered[0] ? cfg.get(filtered[0]) : 1;

  map.filterRegion(rankingRegion);
  map.clearHighlights();
  map.highlightSet('is-top-rank', filtered.slice(0, 10).map((c) => c.id));

  const metricSelect = el('select', { class: 'rank-select', 'aria-label': 'Ranking category' },
    ...Object.entries(RANK_METRICS).map(([k, v]) => {
      const opt = el('option', { value: k }, v.label);
      if (k === rankingMetric) opt.selected = true;
      return opt;
    }),
  );
  metricSelect.addEventListener('change', () => {
    rankingMetric = metricSelect.value;
    renderRankings();
  });

  panelBody.replaceChildren(
    el('h2', {}, 'World Rankings'),
    metricSelect,
    el('div', { class: 'region-pills' },
      ...REGIONS.map((reg) =>
        el('button', {
          type: 'button',
          class: `mini-btn${rankingRegion === reg ? ' is-active' : ''}`,
          onclick: () => { rankingRegion = reg; renderRankings(); },
        }, reg),
      ),
    ),
    el('div', { class: 'rank-list' },
      ...filtered.map((c, idx) => {
        const val = cfg.get(c);
        const pct = Math.max(4, Math.round((val / topVal) * 100));
        return el('button', {
          type: 'button',
          class: 'rank-row',
          onclick: () => {
            switchTab('dossier');
            selectCountry(c.id, true);
          },
        },
          el('span', { class: `rank-num${idx < 3 ? ' is-medal' : ''}` }, `#${idx + 1}`),
          flagElement(c.a2),
          el('div', { class: 'rank-info' },
            el('div', { class: 'rank-top' },
              el('strong', {}, c.name),
              el('span', { class: 'rank-val' }, cfg.show(val)),
            ),
            el('div', { class: 'rank-bar-bg' },
              el('div', { class: 'rank-bar-fill', style: `width:${pct}%` }),
            ),
          ),
        );
      }),
    ),
  );
}

// --- Start up! -----------------------------------------------------------------------

selectCountry('USA', false);
void startExplore({ slug: 'world-atlas-pro', title: 'World Atlas Pro' }).then((items) => {
  if (items.some((item) => item.slug === 'offline-atlas')) {
    byId('pro-title-wrap')?.append(el('a', { class: 'junior-link', href: '/apps/offline-atlas/' }, 'Switch to Junior Atlas'));
  }
});
