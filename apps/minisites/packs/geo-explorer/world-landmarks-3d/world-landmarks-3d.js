/**
 * World Landmarks 360°: Offline world atlas + 360° landmark explorer with projected discovery hotspots,
 * 4 map layers, Teleport Nearby, Surprise Destination, and persistent World Passport stamp book.
 */
import { button, drawing, el, icon, shortButton } from '../shared/dom.js';
import { hush, lookUp, speaker, startFrame } from '../shared/frame.js';
import { CONTINENT_VIEWS, directionTo, distanceText, haversineKm } from '../shared/geo-math.js';
import { BIOMES, CLIMATES, CONTINENTS, LOCATIONS } from '../shared/locations.js';
import { PanoViewer } from '../shared/pano3d.js';
import { Panoramas } from '../shared/panoramas.js';
import { WorldMap } from '../shared/world-map.js';

const PASSPORT_KEY = 'world-landmarks-passport';
const SPOTS_KEY = 'world-landmarks-hotspots';
const BY_ID = new Map(LOCATIONS.map((place) => [place.id, place]));

const CONTINENT_COLORS = {
  Africa: '#a34922',
  Asia: '#9c2b3b',
  Europe: '#1d568a',
  'North America': '#14693f',
  'South America': '#7a3b8c',
  Oceania: '#0f6a75',
  Antarctica: '#395a73',
};

function formatLocalTime(offsetHours) {
  const now = new Date();
  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const shifted = ((utcMinutes + Math.round(offsetHours * 60)) % 1440 + 1440) % 1440;
  const h = Math.floor(shifted / 60);
  const m = shifted % 60;
  const sign = offsetHours >= 0 ? '+' : '−';
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} (UTC${sign}${Math.abs(offsetHours)})`;
}

function nearestPlaces(origin, count = 3) {
  return LOCATIONS
    .filter((other) => other.id !== origin.id)
    .map((other) => ({
      place: other,
      km: haversineKm(origin, other),
      dir: directionTo(origin, other),
    }))
    .sort((a, b) => a.km - b.km)
    .slice(0, count);
}

function passportStampSvg(place, isStamped) {
  const color = isStamped ? (CONTINENT_COLORS[place.continent] ?? '#9c2b3b') : '#96afb7';
  // Long names are written smaller, so that they stay inside the ring.
  const size = Math.min(9, 62 / (place.country.length * 0.54)).toFixed(1);
  const safeCountry = place.country.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const safeCont = place.continent.toUpperCase().replaceAll('&', '&amp;');
  const svg = drawing(
    `<circle cx="50" cy="50" r="44" fill="none" stroke="currentColor" stroke-width="3.2" stroke-dasharray="${isStamped ? 'none' : '5 5'}"/>`
    + '<circle cx="50" cy="50" r="36" fill="none" stroke="currentColor" stroke-width="1.4"/>'
    + `<text x="50" y="34" font-size="8.2">${safeCont}</text>`
    + '<path d="M50 38l3.1 6.3 7 1-5 4.9 1.2 6.9L50 53.9 43.7 57.1l1.2-6.9-5-4.9 7-1z" fill="currentColor" opacity="0.85"/>'
    + `<text x="50" y="72" font-size="${size}">${safeCountry}</text>`,
    '0 0 100 100',
  );
  svg.style.color = color;
  return el('div', { class: 'stamp', style: 'width:92px;' }, svg);
}

async function boot() {
  const panoramas = new Panoramas();
  let viewer = null;
  let currentPlace = null;
  let lastStampedId = null;

  const frame = await startFrame({
    slug: 'world-landmarks-3d',
    wing: 'explore',
    title: 'World Landmarks 360°',
    restNote: 'Your World Passport is saved.',
    onRest: (isResting) => {
      viewer?.pause(isResting);
    },
  });

  // Always keep big Tier-1 friendly 64px+ primary touch targets on World Landmarks.
  document.body.classList.add('has-big-targets');

  const passport = { ...frame.store.get(PASSPORT_KEY, {}) };
  const foundSpots = { ...frame.store.get(SPOTS_KEY, {}) };

  const savePassport = () => frame.store.set(PASSPORT_KEY, passport);
  const saveSpots = () => frame.store.set(SPOTS_KEY, foundSpots);
  const stampCount = () => Object.keys(passport).length;

  const passportCountLabel = el('span', {});
  const updatePassportBadge = () => {
    passportCountLabel.textContent = `Passport (${stampCount()}/${LOCATIONS.length})`;
  };
  updatePassportBadge();

  const headerPassportBtn = el('button', {
    type: 'button',
    class: 'kn-link',
    'data-action': 'passport',
    onclick: () => {
      frame.audio.play('tap');
      openPassport();
    },
  }, icon('passport'), passportCountLabel);
  frame.tools.append(headerPassportBtn);

  const stage = el('div', { class: 'wl-stage' });
  frame.main.append(stage);

  // --- Atlas View ----------------------------------------------------------------------

  let searchQuery = '';
  let continentFilter = '';
  let biomeFilter = '';
  const activeLayers = { physical: true, climate: false, time: false, wonders: false };

  const searchInput = el('input', {
    type: 'search',
    class: 'wl-search',
    placeholder: 'Search 36 landmarks, countries, biomes…',
    'aria-label': 'Search landmarks',
    oninput: (event) => {
      searchQuery = event.target.value.trim().toLowerCase();
      refreshFilter();
    },
  });

  const continentSelect = el('select', {
    class: 'wl-select',
    'aria-label': 'Filter by continent',
    onchange: (event) => {
      continentFilter = event.target.value;
      refreshFilter();
      if (continentFilter) void map.showArea(CONTINENT_VIEWS[continentFilter]);
      else void map.setView({ lon: 12, lat: 14, zoom: 1 });
    },
  },
    el('option', { value: '' }, 'All continents'),
    ...CONTINENTS.map((c) => el('option', { value: c }, c)));

  const biomeSelect = el('select', {
    class: 'wl-select',
    'aria-label': 'Filter by habitat',
    onchange: (event) => {
      biomeFilter = event.target.value;
      refreshFilter();
    },
  },
    el('option', { value: '' }, 'All habitats'),
    ...Object.entries(BIOMES).map(([key, label]) => el('option', { value: key }, label)));

  const surpriseBtn = shortButton('Surprise Destination', 'Surprise', () => {
    frame.audio.play('travel');
    jumpToRandom();
  }, { class: 'chip primary', icon: 'dice', 'data-action': 'surprise' });

  const toolbar = el('div', { class: 'wl-toolbar' },
    el('div', { class: 'wl-search-wrap' }, icon('search'), searchInput),
    continentSelect,
    biomeSelect,
    surpriseBtn);

  const mapArea = el('div', { class: 'wl-map-area' });
  const sidebarCount = el('span', {});
  const placeList = el('div', { class: 'wl-place-list' });
  const sidebar = el('aside', { class: 'wl-sidebar', 'aria-label': 'Landmarks list' },
    el('div', { class: 'wl-sidebar-head' }, el('span', {}, 'Landmarks'), sidebarCount),
    placeList);

  const climateLegend = el('div', { class: 'wl-legend', hidden: true, 'data-legend': 'climate' },
    ...Object.values(CLIMATES).map(([name, , color]) =>
      el('span', { class: 'wl-legend-item' },
        el('i', { class: 'wl-swatch', style: `background:${color}` }),
        name)));

  const layerButtons = {};
  const LAYER_SPECS = [
    ['physical', 'Physical & Continents', 'Land', 'globe'],
    ['climate', 'Climate Zones', 'Climate', 'leaf'],
    ['time', 'Time Zones', 'Time', 'time'],
    ['wonders', 'World Wonders', 'Wonders', 'star'],
  ];

  const layersBar = el('div', { class: 'wl-layers-bar', role: 'group', 'aria-label': 'Map layers' });
  for (const [key, label, short, picture] of LAYER_SPECS) {
    const btn = shortButton(label, short, () => {
      frame.audio.play('tap');
      toggleLayer(key);
    }, {
      class: 'chip',
      icon: picture,
      'data-layer': key,
      'aria-pressed': String(activeLayers[key]),
    });
    layerButtons[key] = btn;
    layersBar.append(btn);
  }

  const mapZoomTools = el('div', { class: 'view-tools wl-map-zoom' },
    button('', () => { frame.audio.play('tap'); void map.stepZoom(1.6); }, { class: 'chip round', icon: 'plus', 'aria-label': 'Zoom map in' }),
    button('', () => { frame.audio.play('tap'); void map.stepZoom(1 / 1.6); }, { class: 'chip round', icon: 'minus', 'aria-label': 'Zoom map out' }),
    button('', () => { frame.audio.play('tap'); void map.setView({ lon: 12, lat: 14, zoom: 1 }); }, { class: 'chip round', icon: 'reset', 'aria-label': 'Reset world view' }));

  mapArea.append(climateLegend);

  const atlasScreen = el('div', { class: 'wl-atlas' },
    toolbar,
    layersBar,
    el('div', { class: 'wl-body' }, mapArea, mapZoomTools, sidebar));

  const sceneScreen = el('section', { class: 'wl-scene', hidden: true, 'aria-label': '360 degree landmark view' });

  const passportDialog = el('dialog', { 'aria-labelledby': 'wl-passport-title' });
  stage.append(atlasScreen, sceneScreen, passportDialog);

  const map = new WorldMap(mapArea, {
    label: 'Interactive offline world landmarks map',
    layers: activeLayers,
    onPin: (id) => {
      const place = BY_ID.get(id);
      if (place) openLandmark(place);
    },
  });

  function toggleLayer(key) {
    if (key === 'physical') {
      activeLayers.physical = !activeLayers.physical;
      if (activeLayers.physical) activeLayers.climate = false;
    } else if (key === 'climate') {
      activeLayers.climate = !activeLayers.climate;
      if (activeLayers.climate) activeLayers.physical = false;
      else activeLayers.physical = true;
    } else {
      activeLayers[key] = !activeLayers[key];
    }
    for (const [name, on] of Object.entries(activeLayers)) {
      map.setLayer(name, on);
      layerButtons[name].setAttribute('aria-pressed', String(on));
    }
    climateLegend.hidden = !activeLayers.climate;
  }

  function filteredLocations() {
    return LOCATIONS.filter((place) => {
      if (continentFilter && place.continent !== continentFilter) return false;
      if (biomeFilter && place.biome !== biomeFilter) return false;
      if (searchQuery) {
        const hay = `${place.name} ${place.country} ${place.region} ${place.continent} ${BIOMES[place.biome] ?? ''} ${place.wonder ?? ''}`.toLowerCase();
        if (!hay.includes(searchQuery)) return false;
      }
      return true;
    });
  }

  function refreshFilter() {
    const matching = filteredLocations();
    sidebarCount.textContent = `${matching.length} / ${LOCATIONS.length}`;
    map.setPins(matching.map((place) => ({
      id: place.id,
      lat: place.lat,
      lon: place.lon,
      name: place.name,
      note: place.country,
      isWonder: Boolean(place.wonder),
      isStamped: Boolean(passport[place.id]),
    })));
    placeList.replaceChildren();
    if (matching.length === 0) {
      placeList.append(el('div', { class: 'wl-empty' },
        el('p', { class: 'muted' }, 'No landmarks match. Try another word, or start again with all of them.'),
        button('Show all landmarks', () => {
          frame.audio.play('tap');
          [searchQuery, continentFilter, biomeFilter] = ['', '', ''];
          for (const field of [searchInput, continentSelect, biomeSelect]) field.value = '';
          refreshFilter();
        }, { class: 'chip', icon: 'reset', 'data-action': 'clear-filter' })));
      return;
    }
    for (const place of matching) {
      const stamped = Boolean(passport[place.id]);
      placeList.append(
        el('button', {
          type: 'button',
          class: `wl-place-btn${stamped ? ' is-stamped' : ''}`,
          'data-place': place.id,
          onclick: () => openLandmark(place),
        },
          el('strong', {}, place.name),
          stamped && el('span', { class: 'wl-stamp-dot' }, icon('check'), 'Stamped'),
          el('small', {}, `${place.country} · ${place.continent}`),
          place.wonder && el('span', { class: 'wl-wonder-tag' }, place.wonder)),
      );
    }
  }

  // --- 360° Landmark Explorer ----------------------------------------------------------

  function closeLandmark() {
    hush();
    panoramas.stop();
    viewer?.dispose();
    viewer = null;
    currentPlace = null;
    sceneScreen.hidden = true;
    atlasScreen.inert = false;
    sceneScreen.replaceChildren();
    refreshFilter();
  }

  function jumpToRandom() {
    const others = LOCATIONS.filter((p) => p.id !== currentPlace?.id);
    const unvisited = others.filter((p) => !passport[p.id]);
    const pool = unvisited.length > 0 ? unvisited : others;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) openLandmark(pick);
  }

  function openLandmark(place) {
    hush();
    panoramas.stop();
    viewer?.dispose();
    viewer = null;
    currentPlace = place;

    let isNewStamp = false;
    if (!passport[place.id]) {
      passport[place.id] = new Date().toISOString().slice(0, 10);
      savePassport();
      updatePassportBadge();
      lastStampedId = place.id;
      isNewStamp = true;
    }

    sceneScreen.hidden = false;
    atlasScreen.inert = true; // It is still there, but under the view.
    sceneScreen.replaceChildren();

    const panoHost = el('div', { class: 'wl-pano-host' });
    const coverProgress = el('progress', { max: '1', value: '0' });
    const cover = el('div', { class: 'pano-cover' },
      icon('compass'),
      el('span', {}, `Traveling to ${place.name}…`),
      coverProgress);
    panoHost.append(cover);

    const cardSheet = el('aside', { class: 'wl-card-sheet', hidden: true, 'data-sheet': 'card' });

    const backBtn = button('World Map', () => {
      frame.audio.play('tap');
      closeLandmark();
    }, { class: 'chip', icon: 'map', 'data-action': 'back-to-map' });

    const spotProgress = el('span', {});
    const updateSpotProgress = () => {
      const seen = new Set(foundSpots[place.id] ?? []);
      spotProgress.textContent = `${seen.size} / ${place.hotspots.length} discoveries`;
    };
    updateSpotProgress();

    const titleBadge = el('div', { class: 'wl-title-badge' },
      el('strong', { 'data-landmark': 'name' }, place.name),
      el('span', {}, `${place.country} · ${place.continent} · `, spotProgress));

    const topBar = el('div', { class: 'wl-scene-top' }, backBtn, titleBadge);

    const sceneZoom = el('div', { class: 'view-tools wl-scene-zoom' },
      button('', () => { frame.audio.play('tap'); void viewer?.stepZoom(1.3); }, { class: 'chip round', icon: 'plus', 'aria-label': 'Zoom in' }),
      button('', () => { frame.audio.play('tap'); void viewer?.stepZoom(1 / 1.3); }, { class: 'chip round', icon: 'minus', 'aria-label': 'Zoom out' }),
      button('', () => { frame.audio.play('tap'); void viewer?.goHome(); }, { class: 'chip round', icon: 'reset', 'aria-label': 'Reset view' }));

    const showCard = (content) => {
      hush();
      frame.hideToast();
      cardSheet.replaceChildren(content);
      cardSheet.hidden = false;
      cardSheet.scrollTop = 0;
      sceneFoot.classList.add('has-card');
      frame.audio.play('card');
    };

    const hideCard = () => {
      hush();
      cardSheet.hidden = true;
      cardSheet.replaceChildren();
      sceneFoot.classList.remove('has-card');
    };

    /** How far down the view a spot should land, so that the card does not cover it. */
    const freeMiddle = () => {
      const view = panoHost.getBoundingClientRect();
      const card = cardSheet.getBoundingClientRect();
      const isBeside = card.left > view.left + view.width * 0.56;
      if (isBeside || view.height === 0) return 0.5;
      const top = topBar.getBoundingClientRect().bottom;
      return Math.min(0.5, Math.max(0.2, ((top + card.top) / 2 - view.top) / view.height));
    };

    const openHotspotCard = (spot, index) => {
      const list = new Set(foundSpots[place.id] ?? []);
      list.add(index);
      foundSpots[place.id] = [...list];
      saveSpots();
      viewer?.markHotspot(index, true);
      updateSpotProgress();

      const nextIndex = (index + 1) % place.hotspots.length;
      const speakBtn = speaker(`${spot.title}. ${spot.text}`);
      showCard(el('div', { class: 'fact-card', 'data-card': 'hotspot' },
        el('div', { class: 'fact-head' },
          el('div', {},
            el('h2', {}, spot.title),
            el('p', {}, `${place.name}\u00a0· Discovery ${index + 1} of ${place.hotspots.length}`)),
          speakBtn,
          button('', hideCard, { class: 'chip round quiet', icon: 'close', 'aria-label': 'Close discovery card' })),
        el('p', {}, spot.text),
        el('div', { class: 'chips' },
          lookUp(place.kiwixQuery, frame),
          place.hotspots.length > 1 && button('Next Spot', () => openHotspotCard(place.hotspots[nextIndex], nextIndex), { class: 'chip primary', icon: 'compass', 'data-action': 'next-spot' }))));
      void viewer?.showSpot(spot, freeMiddle());
    };

    const openAboutCard = () => {
      const climate = CLIMATES[place.climateZone];
      const speakBtn = speaker(`${place.name}, ${place.country}. ${place.fieldNotes}`);
      showCard(el('div', { class: 'fact-card', 'data-card': 'about' },
        el('div', { class: 'fact-head' },
          el('div', {},
            el('h2', {}, place.name),
            el('p', {}, `${place.country} · ${place.region} (${place.continent})`)),
          speakBtn,
          button('', hideCard, { class: 'chip round quiet', icon: 'close', 'aria-label': 'Close info card' })),
        el('p', {}, place.fieldNotes),
        el('dl', { class: 'fact-list' },
          el('div', {}, el('dt', {}, 'Habitat'), el('dd', {}, BIOMES[place.biome] ?? place.biome)),
          el('div', {}, el('dt', {}, 'Climate'), el('dd', {}, climate ? `${climate[0]} — ${climate[1]}` : place.climateZone)),
          el('div', {}, el('dt', {}, 'Local Time'), el('dd', {}, formatLocalTime(place.timeZoneOffset))),
          place.wonder && el('div', {}, el('dt', {}, 'Special'), el('dd', {}, place.wonder))),
        el('div', { class: 'chips' }, lookUp(place.kiwixQuery, frame))));
    };

    const openNearbyTray = () => {
      const neighbors = nearestPlaces(place, 3);
      showCard(el('div', { class: 'fact-card', 'data-card': 'nearby' },
        el('div', { class: 'fact-head' },
          el('div', {},
            el('h2', {}, 'Teleport Nearby'),
            el('p', {}, `Closest landmarks to ${place.name}`)),
          button('', hideCard, { class: 'chip round quiet', icon: 'close', 'aria-label': 'Close nearby list' })),
        el('div', { class: 'wl-nearby-list' },
          ...neighbors.map(({ place: neighbor, km, dir }) =>
            el('button', {
              type: 'button',
              class: 'wl-nearby-btn',
              'data-teleport': neighbor.id,
              onclick: () => {
                frame.audio.play('travel');
                openLandmark(neighbor);
              },
            },
              el('strong', {}, neighbor.name),
              el('span', { class: 'wl-nearby-dist' }, distanceText(km)),
              el('small', {}, `${neighbor.country} · ${dir}`))))));
    };

    const dock = el('div', { class: 'wl-scene-dock' },
      el('div', { class: 'wl-dock-group' },
        shortButton('About Place', 'About', openAboutCard, { class: 'chip', icon: 'book', 'data-action': 'about' }),
        shortButton('Teleport Nearby', 'Nearby', openNearbyTray, { class: 'chip primary', icon: 'jump', 'data-action': 'teleport-nearby' })),
      el('div', { class: 'wl-dock-group' },
        shortButton('Surprise Destination', 'Surprise', () => {
          frame.audio.play('travel');
          jumpToRandom();
        }, { class: 'chip', icon: 'dice', 'data-action': 'scene-surprise' }),
        shortButton(`Passport (${stampCount()}/${LOCATIONS.length})`, 'Passport', () => {
          frame.audio.play('tap');
          openPassport();
        }, { class: 'chip', icon: 'passport', 'data-action': 'scene-passport' })));

    const sceneFoot = el('div', { class: 'wl-scene-foot' },
      el('div', { class: 'wl-scene-middle' }, sceneZoom, cardSheet),
      dock);

    sceneScreen.append(panoHost, topBar, sceneFoot);

    viewer = new PanoViewer(panoHost, {
      label: `360 degree view of ${place.name} in ${place.country}`,
      onTick: () => frame.audio.play('tick'),
    });

    viewer.setHotspots(place.hotspots, openHotspotCard);
    const alreadyFound = new Set(foundSpots[place.id] ?? []);
    place.hotspots.forEach((_, idx) => {
      if (alreadyFound.has(idx)) viewer.markHotspot(idx, true);
    });

    const onReady = (picture) => {
      if (!picture || !viewer || currentPlace?.id !== place.id) return;
      viewer.setPicture(picture, { yaw: place.heading, pitch: place.tilt ?? 2, fov: 85, isArriving: true });
      cover.classList.add('is-gone');
      if (isNewStamp) {
        frame.audio.play('stamp');
        frame.toast(`World Passport stamped: ${place.name} (${stampCount()} / ${LOCATIONS.length})!`);
      }
    };

    const cached = panoramas.peek(place);
    if (cached) {
      onReady(cached);
    } else {
      void panoramas.paint(place, viewer.bestWidth, {
        onProgress: (share) => { coverProgress.value = share; },
      }).then(onReady).catch(() => {
        coverProgress.remove();
        cover.querySelector('span').textContent = 'This view could not be painted. Go back to the map and try another place.';
      });
    }
  }

  // --- World Passport Dialog -----------------------------------------------------------

  function openPassport() {
    passportDialog.replaceChildren();
    const total = stampCount();
    const continentsVisited = new Set(
      Object.keys(passport).map((id) => BY_ID.get(id)?.continent).filter(Boolean),
    ).size;

    const head = el('div', { class: 'wl-passport-head' },
      el('div', {},
        el('h2', { id: 'wl-passport-title' }, 'World Passport'),
        el('p', { class: 'muted' }, 'Visit 360° landmarks to collect rubber stamps from every continent!')),
      button('Close', () => {
        frame.audio.play('tap');
        passportDialog.close();
      }, { class: 'chip', icon: 'close' }));

    const stats = el('div', { class: 'wl-passport-stats' },
      el('span', { class: 'wl-stat-chip', 'data-passport': 'count' }, `${total} / ${LOCATIONS.length} Stamps`),
      el('span', { class: 'wl-stat-chip' }, `${continentsVisited} / ${CONTINENTS.length} Continents`));

    const grid = el('div', { class: 'wl-stamps-grid' });
    for (const place of LOCATIONS) {
      const date = passport[place.id];
      const isStamped = Boolean(date);
      const card = el('button', {
        type: 'button',
        class: `wl-stamp-card${isStamped ? ' is-stamped' : ''}${place.id === lastStampedId ? ' is-new' : ''}`,
        'data-stamp': place.id,
        onclick: () => {
          frame.audio.play('tap');
          passportDialog.close();
          openLandmark(place);
        },
      },
        passportStampSvg(place, isStamped),
        el('strong', {}, place.name),
        el('small', {}, isStamped ? `Visited ${date}` : `${place.country} · Not visited yet`));
      grid.append(card);
    }

    passportDialog.append(head, stats, grid);
    if (typeof passportDialog.showModal === 'function') passportDialog.showModal();
    else passportDialog.setAttribute('open', '');
  }

  refreshFilter();
}

void boot();
