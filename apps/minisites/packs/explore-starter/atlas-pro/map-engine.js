/**
 * World Atlas Pro — Interactive Vector Map Engine (100% Offline)
 * Natural Earth I projection, real TopoJSON country borders, graph-colored political mode,
 * logarithmic data choropleths, live solar day/night terminator, great-circle flight arcs,
 * and smooth pan/zoom/fly-to camera.
 */
import { el } from '../shared/kidnet-explore.js';
import { WORLD_TOPO } from './geo-data.js';
import { flagElement } from './flags.js';

export const MAP_W = 1440;
export const MAP_H = 760;
const MAX_ZOOM = 14;
const DEG = Math.PI / 180;
const SCALE = 258;
const CX = MAP_W / 2;
const CY = MAP_H / 2 + 12;

/** Natural Earth I pseudocylindrical projection (Šavrič et al. 2011). */
export function project(lon, lat) {
  const clampedLat = Math.max(-85, Math.min(85, lat));
  const lam = lon * DEG;
  const phi = clampedLat * DEG;
  const p2 = phi * phi;
  const p4 = p2 * p2;
  const x = lam * (0.870700 - 0.131979 * p2 - 0.013791 * p4 + p4 * p2 * (0.003971 * p2 - 0.001529 * p4));
  const y = phi * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)));
  return [CX + x * SCALE, CY - y * SCALE];
}

/** Great-circle haversine distance in kilometers. */
export function haversineKm(lon1, lat1, lon2, lat2) {
  const dLat = (lat2 - lat1) * DEG;
  const dLon = (lon2 - lon1) * DEG;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Spherical interpolation points along the great circle between two lon/lat coordinates. */
function greatCircleSegments(lon1, lat1, lon2, lat2, steps = 64) {
  const toVec = (lo, la) => [
    Math.cos(la * DEG) * Math.cos(lo * DEG),
    Math.cos(la * DEG) * Math.sin(lo * DEG),
    Math.sin(la * DEG),
  ];
  const a = toVec(lon1, lat1);
  const b = toVec(lon2, lat2);
  const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const omega = Math.acos(dot);
  const sinO = Math.sin(omega);
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    let x, y, z;
    if (omega < 1e-5) {
      x = a[0]; y = a[1]; z = a[2];
    } else {
      const k1 = Math.sin((1 - t) * omega) / sinO;
      const k2 = Math.sin(t * omega) / sinO;
      x = k1 * a[0] + k2 * b[0];
      y = k1 * a[1] + k2 * b[1];
      z = k1 * a[2] + k2 * b[2];
    }
    const lat = Math.asin(Math.max(-1, Math.min(1, z))) / DEG;
    const lon = Math.atan2(y, x) / DEG;
    pts.push([lon, lat]);
  }
  // Split into segments if crossing the antimeridian
  const segs = [[]];
  for (let i = 0; i < pts.length; i++) {
    const cur = pts[i];
    const prev = pts[i - 1];
    if (prev && Math.abs(cur[0] - prev[0]) > 180) segs.push([]);
    segs[segs.length - 1].push(project(cur[0], cur[1]));
  }
  return segs
    .filter((s) => s.length > 1)
    .map((s) => 'M' + s.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L'))
    .join(' ');
}

/** Decodes quantized TopoJSON arcs into lon/lat polylines. */
function decodeTopology() {
  const { scale, translate } = WORLD_TOPO.transform;
  const arcs = WORLD_TOPO.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]) => {
      x += dx;
      y += dy;
      return [x * scale[0] + translate[0], y * scale[1] + translate[1]];
    });
  });

  const ringToPath = (ring) => {
    const pts = [];
    for (const idx of ring) {
      const arc = idx < 0 ? [...arcs[~idx]].reverse() : arcs[idx];
      for (let i = pts.length ? 1 : 0; i < arc.length; i++) pts.push(arc[i]);
    }
    if (pts.length < 3) return '';
    // Break paths safely if antimeridian jump occurs (>180 deg)
    let out = '';
    let open = false;
    for (let i = 0; i < pts.length; i++) {
      const [lon, lat] = pts[i];
      const [px, py] = project(lon, lat);
      const jump = i > 0 && Math.abs(lon - pts[i - 1][0]) > 170;
      if (!open || jump) {
        out += `${open ? ' ' : ''}M${px.toFixed(1)} ${py.toFixed(1)}`;
        open = true;
      } else {
        out += `L${px.toFixed(1)} ${py.toFixed(1)}`;
      }
    }
    return out + 'Z';
  };

  const paths = new Map();
  for (const [id, polys] of WORLD_TOPO.geoms) {
    const d = polys
      .map((poly) => poly.map(ringToPath).join(' '))
      .join(' ')
      .trim();
    if (d) paths.set(id, d);
  }
  return paths;
}

/** Builds the outer Natural Earth globe silhouette path. */
function spherePath() {
  const pts = [];
  for (let lat = 85; lat >= -85; lat -= 2.5) pts.push(project(180, lat));
  for (let lon = 175; lon >= -180; lon -= 5) pts.push(project(lon, -85));
  for (let lat = -85; lat <= 85; lat += 2.5) pts.push(project(-180, lat));
  for (let lon = -175; lon <= 180; lon += 5) pts.push(project(lon, 85));
  return 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L') + 'Z';
}

/** Computes the solar night hemisphere polygon for a given UTC hour (0..24) & day of year. */
function nightTerminatorPath(utcHour) {
  // Approximate solar declination for current date (gentle seasonal tilt)
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  const doy = Math.floor((now - start) / 86400000);
  const declDeg = -23.44 * Math.cos(((360 / 365) * (doy + 10)) * DEG);
  const decl = declDeg * DEG;
  const subSolarLon = (12 - utcHour) * 15; // degrees east

  const edge = [];
  for (let lon = -180; lon <= 180; lon += 4) {
    const ha = (lon - subSolarLon) * DEG;
    const lat = Math.atan(-Math.cos(ha) / Math.tan(Math.abs(decl) < 0.01 ? 0.01 : decl)) / DEG;
    edge.push([lon, Math.max(-85, Math.min(85, lat))]);
  }
  // Close over whichever pole is in darkness
  const darkPole = declDeg >= 0 ? -85 : 85;
  const poly = [...edge, [180, darkPole], [-180, darkPole]];
  return (
    'M' +
    poly
      .map(([lo, la]) => {
        const [x, y] = project(lo, la);
        return `${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join('L') +
    'Z'
  );
}

// --- Choropleth Scales & Political Graph Coloring ------------------------------------

const POLITICAL_PALETTE = [
  '#7cc49b', // vibrant sage
  '#f0b76d', // warm amber
  '#9ab5e8', // sky periwinkle
  '#e79893', // soft coral
  '#c5a3df', // soft lavender
  '#e8d876', // warm gold
  '#6ec6c2', // seafoam teal
];

/** Greedy cartographic graph coloring so neighboring countries have distinct hues. */
function assignPoliticalColors(countries) {
  const colorMap = new Map();
  // Sort by neighbor count descending for cleaner coloring
  const ordered = [...countries].sort((a, b) => b.n.length - a.n.length);
  for (const c of ordered) {
    if (c.id === 'ATA') {
      colorMap.set(c.id, '#e9f2f7');
      continue;
    }
    const used = new Set(c.n.map((nid) => colorMap.get(nid)).filter(Boolean));
    let pick = POLITICAL_PALETTE.find((col) => !used.has(col));
    if (!pick) {
      const hash = c.id.charCodeAt(0) + c.id.charCodeAt(1) * 3;
      pick = POLITICAL_PALETTE[hash % POLITICAL_PALETTE.length];
    }
    colorMap.set(c.id, pick);
  }
  return colorMap;
}

function lerpColor(hexA, hexB, t) {
  const parse = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const a = parse(hexA);
  const b = parse(hexB);
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `rgb(${r},${g},${bl})`;
}

function rampColor(stops, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  return lerpColor(stops[idx], stops[idx + 1], scaled - idx);
}

export const CHOROPLETHS = {
  political: {
    label: 'Political Borders',
    short: 'Borders',
    stops: null,
    legend: ['Distinct colors for bordering nations'],
  },
  population: {
    label: 'Population',
    short: 'Population',
    stops: ['#e0f2fe', '#67e8f9', '#38bdf8', '#f59e0b', '#dc2626'],
    min: 200_000,
    max: 1_470_000_000,
    value: (c) => c.pop,
    legend: ['200K', '10M', '100M', '1.4B+'],
  },
  gdp: {
    label: 'Economy (GDP)',
    short: 'GDP',
    stops: ['#ecfdf5', '#6ee7b7', '#10b981', '#eab308', '#b45309'],
    min: 1_000_000_000,
    max: 31_000_000_000_000,
    value: (c) => c.gdp,
    legend: ['$1B', '$50B', '$1T', '$30T+'],
  },
  gdpPerCapita: {
    label: 'Wealth (GDP / Person)',
    short: 'GDP/Capita',
    stops: ['#f5f3ff', '#c4b5fd', '#6366f1', '#0ea5e9', '#facc15'],
    min: 600,
    max: 135_000,
    value: (c) => (c.pop > 0 && c.gdp > 0 ? c.gdp / c.pop : 0),
    legend: ['$600', '$5K', '$30K', '$130K+'],
  },
  military: {
    label: 'Military Personnel',
    short: 'Military',
    stops: ['#f1f5f9', '#94a3b8', '#3b82f6', '#f97316', '#991b1b'],
    min: 1_500,
    max: 3_100_000,
    value: (c) => c.mil,
    legend: ['0 / None', '25K', '250K', '3M+'],
  },
  milUsd: {
    label: 'Defense Budget',
    short: 'Defense $',
    stops: ['#eef2ff', '#a5b4fc', '#6366f1', '#ec4899', '#9f1239'],
    min: 20_000_000,
    max: 950_000_000_000,
    value: (c) => c.milUsd,
    legend: ['$20M', '$1B', '$30B', '$900B+'],
  },
  area: {
    label: 'Land Area',
    short: 'Area',
    stops: ['#fefce8', '#bef264', '#4ade80', '#15803d', '#064e3b'],
    min: 10_000,
    max: 17_100_000,
    value: (c) => c.area,
    legend: ['10K km²', '200K', '2M', '17M km²'],
  },
};

// --- Map Engine Factory --------------------------------------------------------------

export function createMapEngine({ container, tooltipEl, countries, wonders, onSelectCountry, onSelectWonder, formatMetric }) {
  const byIdMap = new Map(countries.map((c) => [c.id, c]));
  const topoPaths = decodeTopology();
  const politicalColors = assignPoliticalColors(countries);
  const sphereD = spherePath();

  // Fixed-screen-size markers (capitals & wonders)
  const fixedNodes = [];
  const registerFixed = (node, lon, lat, kind, priority = 0) => {
    const [x, y] = project(lon, lat);
    fixedNodes.push({ node, x, y, kind, priority });
    return node;
  };

  // --- Build SVG layers ---
  const graticule = el('g', { class: 'graticule' });
  for (let lat = -60; lat <= 60; lat += 30) {
    const pts = [];
    for (let lon = -180; lon <= 180; lon += 6) pts.push(project(lon, lat));
    const d = 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L');
    graticule.append(el('path', { class: lat === 0 ? 'grat-line is-equator' : 'grat-line', d }));
  }
  for (const lat of [66.56, 23.44, -23.44, -66.56]) {
    const pts = [];
    for (let lon = -180; lon <= 180; lon += 6) pts.push(project(lon, lat));
    const d = 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L');
    graticule.append(el('path', { class: 'grat-line is-tropic', d }));
  }
  for (let lon = -150; lon <= 150; lon += 30) {
    const pts = [];
    for (let lat = -85; lat <= 85; lat += 5) pts.push(project(lon, lat));
    const d = 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L');
    graticule.append(el('path', { class: 'grat-line', d }));
  }

  let wasDragged = false;
  const countryNodes = new Map();
  const countriesLayer = el('g', { class: 'countries-layer' });

  for (const country of countries) {
    const d = topoPaths.get(country.id);
    const isMicro = !d;
    const node = el('g', {
      class: `country${isMicro ? ' is-micro' : ''}`,
      'data-id': country.id,
      role: 'button',
      tabindex: '0',
      'aria-label': `${country.name}${country.cap && country.cap !== 'N/A' ? `, capital ${country.cap}` : ''}`,
    });

    if (d) {
      node.append(el('path', { class: 'country-shape', d }));
    } else {
      // Micro-state (Singapore): crisp visible marker ring & diamond
      const [mx, my] = project(country.center[0], country.center[1]);
      node.append(
        el('circle', { class: 'micro-hit', cx: mx, cy: my, r: 9 }),
        el('circle', { class: 'country-shape micro-dot', cx: mx, cy: my, r: 3.6 }),
      );
    }

    node.addEventListener('click', () => {
      if (!wasDragged) onSelectCountry(country.id);
    });
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelectCountry(country.id);
      }
    });
    node.addEventListener('pointerenter', (e) => showTooltip(country, e));
    node.addEventListener('pointermove', (e) => moveTooltip(e));
    node.addEventListener('pointerleave', hideTooltip);

    countriesLayer.append(node);
    countryNodes.set(country.id, node);
  }

  // Night terminator layer (clipped inside globe)
  const nightPath = el('path', { class: 'night-shade', d: nightTerminatorPath(new Date().getUTCHours() + new Date().getUTCMinutes() / 60) });
  const nightLayer = el('g', { class: 'night-layer', 'clip-path': 'url(#globe-clip)', 'pointer-events': 'none', style: 'display:none' }, nightPath);

  // Flight arcs / distance measurement layer
  const arcsLayer = el('g', { class: 'arcs-layer', 'pointer-events': 'none' });

  // Capitals layer
  const capitalsLayer = el('g', { class: 'capitals-layer' });
  const capitalNodes = new Map();
  for (const country of countries) {
    if (!country.cap || country.cap === 'N/A' || country.id === 'ATA') continue;
    // Priority: mega-countries show earlier on zoom
    const priority = country.pop >= 45_000_000 || country.gdp >= 800_000_000_000 ? 2 : country.pop >= 12_000_000 ? 1 : 0;
    const capG = el(
      'g',
      {
        class: `cap-pin prio-${priority}`,
        'data-id': country.id,
        role: 'button',
        tabindex: '-1',
        'aria-label': `Capital: ${country.cap}, ${country.name}`,
      },
      el('circle', { class: 'pin-hit', r: 10 }),
      el('path', { class: 'cap-star', d: 'M0-5.2L1.5-1.6 5.4-1.3 2.4 1.2 3.3 5 0 3 -3.3 5 -2.4 1.2 -5.4-1.3 -1.5-1.6Z' }),
      el('text', { class: 'cap-label', y: -8.5 }, country.cap),
    );
    capG.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!wasDragged) onSelectCountry(country.id);
    });
    capG.addEventListener('pointerenter', (e) => showTooltip(country, e));
    capG.addEventListener('pointermove', (e) => moveTooltip(e));
    capG.addEventListener('pointerleave', hideTooltip);
    registerFixed(capG, country.capLon, country.capLat, 'capital', priority);
    capitalsLayer.append(capG);
    capitalNodes.set(country.id, capG);
  }

  // World Wonders & Mega-Features layer
  const wondersLayer = el('g', { class: 'wonders-layer', style: 'display:none' });
  for (const wonder of wonders) {
    const wG = el(
      'g',
      {
        class: 'wonder-pin',
        role: 'button',
        tabindex: '0',
        'aria-label': `${wonder.name} — ${wonder.kind}`,
      },
      el('circle', { class: 'pin-hit', r: 12 }),
      el('polygon', { class: 'wonder-gem', points: '0,-7.5 7,0 0,7.5 -7,0' }),
      el('text', { class: 'wonder-label', y: 16 }, wonder.name),
    );
    wG.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!wasDragged) onSelectWonder(wonder);
    });
    wG.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelectWonder(wonder);
      }
    });
    registerFixed(wG, wonder.lon, wonder.lat, 'wonder', 2);
    wondersLayer.append(wG);
  }

  // Build SVG root
  const defs = el(
    'defs',
    {},
    el('clipPath', { id: 'globe-clip' }, el('path', { d: sphereD })),
  );
  // Radial ocean gradient via safe SVG markup inside defs
  const grad = document.createElementNS('http://www.w3.org/2000/svg', 'radialGradient');
  grad.setAttribute('id', 'ocean-grad');
  grad.setAttribute('cx', '50%');
  grad.setAttribute('cy', '45%');
  grad.setAttribute('r', '65%');
  grad.innerHTML =
    '<stop offset="0%" stop-color="#194e73"/>' +
    '<stop offset="65%" stop-color="#103654"/>' +
    '<stop offset="100%" stop-color="#092238"/>';
  defs.append(grad);

  const svg = el(
    'svg',
    {
      class: 'atlas-svg',
      role: 'group',
      'aria-label': 'Interactive World Map with country borders',
      tabindex: '0',
    },
    defs,
    el('path', { class: 'ocean-sphere', d: sphereD, fill: 'url(#ocean-grad)' }),
    el('g', { 'clip-path': 'url(#globe-clip)' }, graticule, countriesLayer, nightLayer, arcsLayer),
    el('path', { class: 'sphere-rim', d: sphereD }),
    capitalsLayer,
    wondersLayer,
  );
  container.replaceChildren(svg);

  // --- Tooltip ---
  let activeMode = 'political';
  let hideLabels = false;

  function showTooltip(country, event) {
    if (!tooltipEl || hideLabels) return;
    const metricText = formatMetric ? formatMetric(country, activeMode) : '';
    tooltipEl.replaceChildren(
      flagElement(country.a2),
      el(
        'div',
        { class: 'tip-body' },
        el('strong', {}, country.name),
        el('span', { class: 'tip-sub' }, country.cap && country.cap !== 'N/A' ? `★ ${country.cap}` : country.region),
        metricText && el('span', { class: 'tip-metric' }, metricText),
      ),
    );
    tooltipEl.hidden = false;
    moveTooltip(event);
  }

  function moveTooltip(event) {
    if (!tooltipEl || tooltipEl.hidden) return;
    const rect = container.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const flipX = x > rect.width - 230;
    const flipY = y < 90;
    tooltipEl.style.left = `${Math.max(8, Math.min(rect.width - 220, flipX ? x - 210 : x + 16))}px`;
    tooltipEl.style.top = `${Math.max(8, flipY ? y + 18 : y - 72)}px`;
  }

  function hideTooltip() {
    if (tooltipEl) tooltipEl.hidden = true;
  }

  // --- Choropleth Painting ---
  function applyChoropleth(mode) {
    activeMode = mode;
    const cfg = CHOROPLETHS[mode] || CHOROPLETHS.political;
    for (const country of countries) {
      const node = countryNodes.get(country.id);
      if (!node) continue;
      let fill;
      if (mode === 'political') {
        fill = politicalColors.get(country.id) || '#7cc49b';
      } else {
        const val = cfg.value(country);
        if (!val || val <= 0) {
          fill = country.id === 'ATA' ? '#cbd5e1' : '#334155';
        } else {
          const logMin = Math.log10(cfg.min);
          const logMax = Math.log10(cfg.max);
          const t = (Math.log10(Math.max(cfg.min, val)) - logMin) / (logMax - logMin);
          fill = rampColor(cfg.stops, t);
        }
      }
      node.style.setProperty('--fill', fill);
    }
  }
  applyChoropleth('political');

  // --- Camera / Pan / Zoom / Smooth Fly-To ---
  const view = { x: 0, y: 0, width: MAP_W, height: MAP_H };
  let animRaf = 0;

  const frameShape = () => svg.clientHeight / svg.clientWidth || MAP_H / MAP_W;
  const widest = () => Math.min(MAP_W, MAP_H / frameShape());

  function clampView() {
    const maxW = widest();
    const minW = MAP_W / MAX_ZOOM;
    view.width = Math.min(maxW, Math.max(minW, view.width));
    view.height = view.width * frameShape();
    view.x = Math.min(MAP_W - view.width, Math.max(0, view.x));
    view.y = Math.min(MAP_H - view.height, Math.max(0, view.y));
  }

  function renderView() {
    clampView();
    svg.setAttribute('viewBox', `${view.x.toFixed(2)} ${view.y.toFixed(2)} ${view.width.toFixed(2)} ${view.height.toFixed(2)}`);
    const scale = view.width / (svg.clientWidth || MAP_W);
    const zoomLevel = MAP_W / view.width;
    svg.classList.toggle('zoom-mid', zoomLevel >= 2.1);
    svg.classList.toggle('zoom-close', zoomLevel >= 4.2);
    for (const item of fixedNodes) {
      item.node.setAttribute('transform', `translate(${item.x.toFixed(1)} ${item.y.toFixed(1)}) scale(${scale.toFixed(4)})`);
    }
  }

  function animateTo(targetX, targetY, targetW) {
    cancelAnimationFrame(animRaf);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      view.x = targetX;
      view.y = targetY;
      view.width = targetW;
      renderView();
      return;
    }
    const start = { x: view.x, y: view.y, w: view.width };
    const t0 = performance.now();
    const dur = 460;
    const step = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      const ease = 1 - (1 - p) ** 3;
      view.width = start.w + (targetW - start.w) * ease;
      view.x = start.x + (targetX - start.x) * ease;
      view.y = start.y + (targetY - start.y) * ease;
      renderView();
      if (p < 1) animRaf = requestAnimationFrame(step);
    };
    animRaf = requestAnimationFrame(step);
  }

  function zoomBy(factor, clientX, clientY) {
    cancelAnimationFrame(animRaf);
    const box = svg.getBoundingClientRect();
    const fx = clientX === undefined ? 0.5 : (clientX - box.left) / box.width;
    const fy = clientY === undefined ? 0.5 : (clientY - box.top) / box.height;
    const wx = view.x + view.width * fx;
    const wy = view.y + view.height * fy;
    const nextW = Math.min(widest(), Math.max(MAP_W / MAX_ZOOM, view.width / factor));
    const nextH = nextW * frameShape();
    view.width = nextW;
    view.height = nextH;
    view.x = wx - nextW * fx;
    view.y = wy - nextH * fy;
    renderView();
  }

  function panBy(dx, dy) {
    cancelAnimationFrame(animRaf);
    view.x += dx;
    view.y += dy;
    renderView();
  }

  function resetView() {
    const w = widest();
    animateTo((MAP_W - w) / 2, 0, w);
  }

  function flyToBox(minLon, minLat, maxLon, maxLat, pad = 2.4) {
    const p1 = project(minLon, maxLat);
    const p2 = project(maxLon, minLat);
    const bw = Math.max(45, Math.abs(p2[0] - p1[0]) * pad);
    const bh = Math.max(35, Math.abs(p2[1] - p1[1]) * pad);
    const shape = frameShape();
    const targetW = Math.min(widest(), Math.max(MAP_W / MAX_ZOOM, Math.max(bw, bh / shape)));
    const targetH = targetW * shape;
    const cx = (p1[0] + p2[0]) / 2;
    const cy = (p1[1] + p2[1]) / 2;
    animateTo(
      Math.max(0, Math.min(MAP_W - targetW, cx - targetW / 2)),
      Math.max(0, Math.min(MAP_H - targetH, cy - targetH / 2)),
      targetW,
    );
  }

  function flyToCountry(id) {
    const c = byIdMap.get(id);
    if (!c) return;
    flyToBox(c.bbox[0], c.bbox[1], c.bbox[2], c.bbox[3], 2.7);
  }

  function flyToPair(idA, idB) {
    const a = byIdMap.get(idA);
    const b = byIdMap.get(idB);
    if (!a || !b) return;
    if (Math.abs(a.center[0] - b.center[0]) > 150) {
      resetView();
      return;
    }
    const minLon = Math.min(a.bbox[0], b.bbox[0]);
    const minLat = Math.min(a.bbox[1], b.bbox[1]);
    const maxLon = Math.max(a.bbox[2], b.bbox[2]);
    const maxLat = Math.max(a.bbox[3], b.bbox[3]);
    flyToBox(minLon, minLat, maxLon, maxLat, 1.8);
  }

  // Pointer & wheel interaction
  const pointers = new Map();
  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (pointers.size === 0) wasDragged = false;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
  });
  addEventListener('pointermove', (e) => {
    const pt = pointers.get(e.pointerId);
    if (!pt) return;
    if (!wasDragged) {
      if (pointers.size === 1 && Math.hypot(e.clientX - pt.sx, e.clientY - pt.sy) < 6) return;
      wasDragged = true;
      svg.classList.add('is-dragging');
      hideTooltip();
    }
    const unit = view.width / (svg.clientWidth || MAP_W);
    if (pointers.size === 2) {
      const other = [...pointers.values()].find((v) => v !== pt);
      const before = Math.hypot(pt.x - other.x, pt.y - other.y);
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      if (before > 0 && after > 0) zoomBy(after / before, (e.clientX + other.x) / 2, (e.clientY + other.y) / 2);
    } else {
      panBy((pt.x - e.clientX) * unit, (pt.y - e.clientY) * unit);
    }
    pt.x = e.clientX;
    pt.y = e.clientY;
  });
  for (const ev of ['pointerup', 'pointercancel']) {
    addEventListener(ev, (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size === 0) svg.classList.remove('is-dragging');
    });
  }
  svg.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoomBy(Math.exp(-e.deltaY * 0.0014), e.clientX, e.clientY);
    },
    { passive: false },
  );
  svg.addEventListener('keydown', (e) => {
    const step = view.width / 8;
    const acts = {
      ArrowLeft: () => panBy(-step, 0),
      ArrowRight: () => panBy(step, 0),
      ArrowUp: () => panBy(0, -step),
      ArrowDown: () => panBy(0, step),
      '+': () => zoomBy(1.4),
      '=': () => zoomBy(1.4),
      '-': () => zoomBy(1 / 1.4),
      '0': () => resetView(),
    };
    if (!acts[e.key]) return;
    e.preventDefault();
    acts[e.key]();
  });

  new ResizeObserver(renderView).observe(svg);
  view.width = widest();
  view.x = (MAP_W - view.width) / 2;
  renderView();

  // --- Highlighting & Overlays API ---
  const STATE_CLASSES = [
    'is-selected', 'is-neighbor', 'is-compare-a', 'is-compare-b',
    'is-top-rank', 'is-dimmed', 'is-game-start', 'is-game-goal', 'is-game-path', 'is-game-good', 'is-game-bad',
  ];

  function clearHighlights() {
    for (const node of countryNodes.values()) node.classList.remove(...STATE_CLASSES);
    for (const pin of capitalNodes.values()) pin.classList.remove('is-selected');
  }

  function highlightSelection(id) {
    clearHighlights();
    const country = byIdMap.get(id);
    if (!country) return;
    countryNodes.get(id)?.classList.add('is-selected');
    capitalNodes.get(id)?.classList.add('is-selected');
    for (const nid of country.n) countryNodes.get(nid)?.classList.add('is-neighbor');
  }

  function highlightSet(className, ids) {
    for (const node of countryNodes.values()) node.classList.remove(className);
    for (const id of ids) countryNodes.get(id)?.classList.add(className);
  }

  function filterRegion(region) {
    for (const c of countries) {
      const dim = region !== 'All' && c.region !== region;
      countryNodes.get(c.id)?.classList.toggle('is-dimmed', dim);
    }
  }

  function drawFlightArc(idA, idB, label = '') {
    arcsLayer.replaceChildren();
    const a = byIdMap.get(idA);
    const b = byIdMap.get(idB);
    if (!a || !b) return null;
    const d = greatCircleSegments(a.capLon, a.capLat, b.capLon, b.capLat);
    const [x1, y1] = project(a.capLon, a.capLat);
    const [x2, y2] = project(b.capLon, b.capLat);
    const km = Math.round(haversineKm(a.capLon, a.capLat, b.capLon, b.capLat));
    arcsLayer.append(
      el('path', { class: 'flight-arc-glow', d }),
      el('path', { class: 'flight-arc', d }),
      el('circle', { class: 'flight-dot is-a', cx: x1, cy: y1, r: 5 }),
      el('circle', { class: 'flight-dot is-b', cx: x2, cy: y2, r: 5 }),
    );
    if (label) {
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2 - 12;
      arcsLayer.append(el('text', { class: 'flight-label', x: mx, y: my }, label));
    }
    return km;
  }

  function clearFlightArc() {
    arcsLayer.replaceChildren();
  }

  function setLayerVisible(name, on) {
    if (name === 'capitals') capitalsLayer.style.display = on ? '' : 'none';
    if (name === 'wonders') wondersLayer.style.display = on ? '' : 'none';
    if (name === 'night') nightLayer.style.display = on ? '' : 'none';
  }

  function setNightHour(utcHour) {
    nightPath.setAttribute('d', nightTerminatorPath(utcHour));
  }

  function setBlindMode(blind) {
    hideLabels = blind;
    svg.classList.toggle('is-blind', blind);
    if (blind) hideTooltip();
  }

  return {
    applyChoropleth,
    zoomBy,
    resetView,
    flyToCountry,
    flyToPair,
    clearHighlights,
    highlightSelection,
    highlightSet,
    filterRegion,
    drawFlightArc,
    clearFlightArc,
    setLayerVisible,
    setNightHour,
    setBlindMode,
  };
}
