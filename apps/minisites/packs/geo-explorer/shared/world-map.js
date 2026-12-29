/**
 * A world map that needs no internet: real coastlines, a grid, layers, pins and guesses.
 *
 * Drag or use the arrow keys to move, pinch or scroll to zoom from 1× to 10×. The map goes round and
 * round sideways, like the globe does.
 */
import { COASTLINES } from './coastlines.js';
import { distanceText, greatCircle, haversineKm, wrapLon } from './geo-math.js';
import { CONTINENT_LABELS, OCEAN_LABELS, RIVERS, climateLayer, nightLayer, reliefLayer } from './world-layers.js';

export * from './geo-math.js';

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 10;
/** Degrees of longitude are drawn a little narrower than degrees of latitude, so shapes look right. */
const SQUEEZE = 0.8;
const TOP = 84;
const BOTTOM = -86;
const FADE_MS = 350;
/** Russia ends a little east of the 180° line. */
const EAST_END = 191;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const prefersCalm = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

const PALETTE = {
  sea: ['#a9d8e6', '#7dbcd3'], land: '#f1ead6', coast: '#3c6c7a', grid: 'rgba(20,70,90,0.16)', line: 'rgba(20,70,90,0.36)', river: '#4f9ec4',
};

let shapes = null;
/**
 * The coastlines as paths in degrees, with y pointing down: `fill` for the land and `shore` for its edge.
 * Small islands only matter up close.
 */
function landShapes() {
  if (shapes) return shapes;
  const make = () => ({ fill: new Path2D(), shore: new Path2D() });
  const [all, large] = [make(), make()];
  for (const ring of COASTLINES) {
    let [west, east, south, north] = [360, -360, 90, -90];
    for (let i = 0; i < ring.length; i += 2) {
      west = Math.min(west, ring[i]);
      east = Math.max(east, ring[i]);
      south = Math.min(south, ring[i + 1]);
      north = Math.max(north, ring[i + 1]);
    }
    const size = Math.max(east - west, north - south);
    const trace = ({ fill, shore }, gap) => {
      let [lastX, lastY] = [NaN, NaN];
      let isInland = false;
      for (let i = 0; i < ring.length; i += 2) {
        const [x, y] = [ring[i], -ring[i + 1]];
        if (i > 0 && i < ring.length - 2 && y < 84 && Math.abs(x - lastX) + Math.abs(y - lastY) < gap) continue;
        if (i === 0) fill.moveTo(x, y);
        else fill.lineTo(x, y);
        // Antarctica has no shore at the pole.
        isInland = y > 89 || (y > 84 && Math.abs(x) === 180);
        if (i === 0 || isInland) shore.moveTo(x, y);
        else shore.lineTo(x, y);
        [lastX, lastY] = [x, y];
      }
      fill.closePath();
      if (!isInland) shore.lineTo(ring[0], -ring[1]);
    };
    trace(all, 0);
    if (size > 0.9) trace(large, 0.4);
  }
  shapes = { all, large };
  return shapes;
}

const element = (tag, className, text = '') => {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
};

export class WorldMap {
  /**
   * - `label`: the map's name for screen readers
   * - `onPick({ lat, lon })`: when a spot is tapped, or chosen with the arrow keys and Enter
   * - `onPin(id)`: when a pin is opened
   */
  constructor(container, { label = 'World map', onPick = null, onPin = null, layers = { physical: true } } = {}) {
    this.container = container;
    container.classList.add('geomap');
    this.onPick = onPick;
    this.onPin = onPin;
    this.layers = { physical: false, climate: false, time: false, wonders: false, ...layers };
    this.center = { lon: 12, lat: 14 };
    this.zoom = 1;
    this.pins = [];
    this.marks = [];
    this.arcs = [];
    this.pointers = new Map();
    this.keys = new Set();
    this.redraw = () => this.#wake();
    this.canvas = element('canvas', 'geomap-canvas');
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute('role', 'application');
    this.canvas.setAttribute('aria-label', `${label}. Use the arrow keys to move the map and plus or minus to zoom.${onPick ? ' Press Enter to choose the spot in the middle.' : ''}`);
    this.context = this.canvas.getContext('2d');
    this.pinLayer = element('div', 'geomap-pins');
    this.cross = element('div', 'geomap-cross');
    this.cross.setAttribute('aria-hidden', 'true');
    container.prepend(this.canvas, this.pinLayer, this.cross);
    this.observer = new ResizeObserver(() => this.#resize());
    this.observer.observe(container);
    this.#listen();
    this.#resize();
  }

  // --- Where things are ----------------------------------------------------------------------------

  /** CSS pixels for one degree of latitude. */
  get scale() {
    return (this.width / (360 * SQUEEZE)) * this.zoom;
  }

  /** The picture spot of a place. Without `isExact`, the copy of the world nearest the middle is used. */
  toScreen(lon, lat, isExact = false) {
    const away = isExact ? lon - this.center.lon : wrapLon(lon - this.center.lon);
    return [this.width / 2 + away * SQUEEZE * this.scale, this.height / 2 - (lat - this.center.lat) * this.scale];
  }

  toPlace(x, y) {
    return {
      lon: wrapLon(this.center.lon + (x - this.width / 2) / (SQUEEZE * this.scale)),
      lat: clamp(this.center.lat - (y - this.height / 2) / this.scale, -90, 90),
    };
  }

  #settle() {
    this.zoom = clamp(this.zoom, MIN_ZOOM, MAX_ZOOM);
    this.center.lon = wrapLon(this.center.lon);
    const half = this.height / 2 / this.scale;
    this.center.lat = half * 2 >= TOP - BOTTOM ? (TOP + BOTTOM) / 2 : clamp(this.center.lat, BOTTOM + half, TOP - half);
  }

  /** Gives up a glide, but never leaves anybody waiting for its end. */
  #stopGlide() {
    const { glide } = this;
    this.glide = null;
    glide?.done();
  }

  setView({ lon = this.center.lon, lat = this.center.lat, zoom = this.zoom }, { isInstant = prefersCalm(), time = 700 } = {}) {
    this.#stopGlide();
    this.speed = null;
    if (isInstant || !this.width) {
      this.center = { lon, lat };
      this.zoom = zoom;
      if (this.width) this.#settle();
      this.#wake();
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.glide = {
        goal: { lon, lat, zoom },
        from: { ...this.center, zoom: this.zoom }, turn: wrapLon(lon - this.center.lon), lat, zoom: clamp(zoom, MIN_ZOOM, MAX_ZOOM),
        start: performance.now(), time, done: resolve,
      };
      this.#wake();
    });
  }

  /** Shows an area `width` degrees wide. */
  showArea({ lon, lat, width }, options) {
    this.wanted = { lon, lat, width };
    return this.setView({ lon, lat, zoom: clamp(360 / width, MIN_ZOOM, MAX_ZOOM) }, options);
  }

  /** Fits all the places in view, going the short way round the globe. */
  fit(places, { room = 1.5, closest = 6, ...options } = {}) {
    const [first] = places;
    if (!first) return Promise.resolve();
    const lons = places.map(({ lon }) => first.lon + wrapLon(lon - first.lon));
    const lats = places.map(({ lat }) => lat);
    const [west, east, south, north] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
    const wide = Math.max(4, (east - west) * room);
    const tall = Math.max(4, (north - south) * room);
    const zoom = Math.min(360 / wide, this.height ? (this.height * 360 * SQUEEZE) / (this.width * tall) : 360 / wide, closest);
    return this.setView({ lon: (west + east) / 2, lat: (south + north) / 2, zoom }, options);
  }

  /** One press of a zoom button. Quick presses add up. */
  stepZoom(factor) {
    const { lon = this.center.lon, lat = this.center.lat, zoom = this.zoom } = this.glide?.goal ?? {};
    return this.setView({ lon, lat, zoom: clamp(zoom * factor, MIN_ZOOM, MAX_ZOOM) }, { time: 260 });
  }

  zoomBy(factor, x = this.width / 2, y = this.height / 2) {
    this.#stopGlide();
    const before = this.toPlace(x, y);
    this.zoom = clamp(this.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    // The spot under the fingers stays under the fingers.
    this.center.lon = before.lon - (x - this.width / 2) / (SQUEEZE * this.scale);
    this.center.lat = before.lat + (y - this.height / 2) / this.scale;
    this.#settle();
    this.#wake();
  }

  // --- What is on it ----------------------------------------------------------------------------------

  setLayer(name, isOn) {
    this.layers[name] = isOn;
    this.container.classList.toggle(`shows-${name}`, isOn);
    this.#wake();
  }

  /** Buttons for places. Each pin has `id`, `lat`, `lon`, `name`, and may have `isWonder`, `isStamped` and `note`. */
  setPins(pins) {
    const old = new Map(this.pins.map((pin) => [pin.id, pin.button]));
    this.pins = pins.map((pin) => {
      const button = old.get(pin.id) ?? this.#pinButton(pin);
      old.delete(pin.id);
      button.classList.toggle('is-wonder', Boolean(pin.isWonder));
      button.classList.toggle('is-stamped', Boolean(pin.isStamped));
      button.querySelector('span').textContent = pin.note ? `${pin.name} · ${pin.note}` : pin.name;
      button.setAttribute('aria-label', `${pin.name}${pin.note ? `, ${pin.note}` : ''}${pin.isStamped ? ', visited' : ''}`);
      return { ...pin, button };
    });
    for (const button of old.values()) button.remove();
    this.#wake();
  }

  #pinButton(pin) {
    const button = element('button', 'geomap-pin');
    button.type = 'button';
    button.dataset.id = pin.id;
    button.innerHTML = '<svg viewBox="0 0 24 30" aria-hidden="true"><path class="pin-body" d="M12 1.500C6 1.500 1.800 5.900 1.800 11.400 1.800 18.400 12 28.500 12 28.500S22.200 18.400 22.200 11.400C22.200 5.900 18 1.500 12 1.500z"/>'
      + '<circle class="pin-eye" cx="12" cy="11.300" r="4.200"/><path class="pin-star" d="M12 5.200l1.900 3.900 4.300.6-3.100 3 .7 4.300-3.800-2-3.800 2 .7-4.300-3.100-3 4.300-.6z"/></svg><span></span>';
    button.addEventListener('focus', () => {
      if (!button.matches(':focus-visible')) return;
      const { lon, lat } = this.pins.find(({ id }) => id === pin.id);
      const [x, y] = this.toScreen(lon, lat);
      if (x < 40 || y < 40 || x > this.width - 40 || y > this.height - 20) void this.setView({ lon, lat });
    });
    button.addEventListener('click', (event) => {
      // A tap between two pins opens the nearer one. The keyboard opens the one that has the focus.
      if (event.detail === 0) this.onPin?.(pin.id);
    });
    this.pinLayer.append(button);
    return button;
  }

  /** Flags on the map: `{ lat, lon, kind: 'guess' | 'target' | 'step', label }`. */
  setMarks(marks) {
    this.marks = marks;
    this.#wake();
  }

  /** Lines along the globe from one place to another. */
  setArcs(arcs) {
    this.arcs = arcs.map(({ from, to, label = '' }) => ({ path: greatCircle(from, to), label, share: 1 }));
    this.#wake();
  }

  /** Shows a guess, then draws the way to the real place. Resolves with the distance when it is done. */
  async reveal(guess, target, { unit = 'km', onStart = null } = {}) {
    const km = haversineKm(guess, target);
    this.setArcs([]);
    this.setMarks([{ ...guess, kind: 'guess' }, { ...target, kind: 'target', isHidden: true }]);
    // The shortest way often swings far north or south of both places. All of it should be in view.
    const way = greatCircle(guess, target).map(([lon, lat]) => ({ lon, lat }));
    await this.fit(way, { room: 1.35 });
    onStart?.();
    this.setArcs([{ from: guess, to: target }]);
    const [arc] = this.arcs;
    if (!prefersCalm() && this.width) {
      arc.share = 0;
      await new Promise((resolve) => {
        this.drawing = { arc, start: performance.now(), time: clamp(500 + km / 8, 700, 2000), done: resolve };
        this.#wake();
      });
    }
    arc.label = distanceText(km, unit);
    this.setMarks([{ ...guess, kind: 'guess' }, { ...target, kind: 'target' }]);
    return km;
  }

  setArcLabel(text) {
    if (this.arcs[0]) this.arcs[0].label = text;
    this.#wake();
  }

  dispose() {
    this.isGone = true;
    this.observer.disconnect();
    this.container.replaceChildren();
  }

  // --- Hands and keys ------------------------------------------------------------------------------------

  #resize() {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (width === 0 || height === 0) return;
    this.width = width;
    this.height = height;
    const sharpness = Math.min(globalThis.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(width * sharpness);
    this.canvas.height = Math.round(height * sharpness);
    this.sharpness = sharpness;
    this.#settle();
    this.#wake();
  }

  #spotOf(event) {
    const box = this.canvas.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  }

  #listen() {
    const { container, pointers } = this;
    const isMap = ({ target }) => target === this.canvas || this.pinLayer.contains(target);
    let start = null;
    container.addEventListener('pointerdown', (event) => {
      if (!isMap(event) || (event.pointerType === 'mouse' && event.button !== 0)) return;
      const spot = this.#spotOf(event);
      container.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, [...spot, event.timeStamp]);
      start = pointers.size === 1 ? { spot, time: event.timeStamp } : null;
      this.#stopGlide();
      this.speed = null;
      this.cross.classList.remove('is-on');
      if (event.target === this.canvas) this.canvas.focus({ preventScroll: true });
    });
    container.addEventListener('pointermove', (event) => {
      const last = pointers.get(event.pointerId);
      if (!last) return;
      const next = [...this.#spotOf(event), event.timeStamp];
      pointers.set(event.pointerId, next);
      if (start && Math.hypot(next[0] - start.spot[0], next[1] - start.spot[1]) > 9) start = null;
      if (start) return;
      if (pointers.size >= 2) {
        const other = [...pointers].find(([id]) => id !== event.pointerId)[1];
        const before = Math.hypot(last[0] - other[0], last[1] - other[1]);
        const after = Math.hypot(next[0] - other[0], next[1] - other[1]);
        if (before > 10 && after > 10) this.zoomBy(after / before, (next[0] + other[0]) / 2, (next[1] + other[1]) / 2);
      }
      const share = 1 / pointers.size;
      const [dx, dy] = [(next[0] - last[0]) * share, (next[1] - last[1]) * share];
      this.#shift(dx, dy);
      const time = Math.max(4, next[2] - last[2]);
      const old = this.speed ?? [0, 0];
      this.speed = [old[0] * 0.5 + (dx / time) * 0.5, old[1] * 0.5 + (dy / time) * 0.5];
      this.movedAt = event.timeStamp;
    });
    const release = (event) => {
      if (!pointers.delete(event.pointerId)) return;
      if (start && event.type === 'pointerup') {
        this.speed = null;
        this.#tap(...start.spot, event);
      } else if (pointers.size > 0 || prefersCalm() || event.timeStamp - (this.movedAt ?? 0) > 70) this.speed = null;
      start = null;
      this.#wake();
    };
    container.addEventListener('pointerup', release);
    container.addEventListener('pointercancel', release);
    container.addEventListener('wheel', (event) => {
      if (!isMap(event)) return;
      event.preventDefault();
      this.zoomBy(Math.exp(-clamp(event.deltaY * (event.deltaMode === 1 ? 24 : 1), -150, 150) * 0.0026), ...this.#spotOf(event));
    }, { passive: false });
    container.addEventListener('keydown', (event) => {
      if (event.target !== this.canvas || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.startsWith('Arrow')) this.keys.add(event.key);
      else if (event.key === '+' || event.key === '=') this.zoomBy(1.3);
      else if (event.key === '-' || event.key === '_') this.zoomBy(1 / 1.3);
      else if ((event.key === 'Enter' || event.key === ' ') && this.onPick) this.onPick(this.toPlace(this.width / 2, this.height / 2));
      else return;
      event.preventDefault();
      this.cross.classList.toggle('is-on', this.onPick !== null);
      this.#wake();
    });
    container.addEventListener('keyup', (event) => this.keys.delete(event.key));
    container.addEventListener('focusout', () => {
      this.keys.clear();
      this.cross.classList.remove('is-on');
    });
  }

  #tap(x, y, event) {
    const reach = event.pointerType === 'mouse' ? 26 : 40;
    let nearest = null;
    for (const pin of this.pins) {
      const [px, py] = this.toScreen(pin.lon, pin.lat);
      const away = Math.hypot(px - x, py - 15 - y);
      if (away < reach && away < (nearest?.away ?? Infinity)) nearest = { pin, away };
    }
    if (nearest) this.onPin?.(nearest.pin.id);
    else this.onPick?.(this.toPlace(x, y));
  }

  #shift(dx, dy) {
    this.center.lon -= dx / (SQUEEZE * this.scale);
    this.center.lat += dy / this.scale;
    this.#settle();
    this.#wake();
  }

  // --- Drawing ----------------------------------------------------------------------------------------------

  #wake() {
    if (this.frame || this.isGone) return;
    this.frame = requestAnimationFrame((now) => this.#step(now));
  }

  #step(now) {
    this.frame = 0;
    if (!this.width) return;
    const time = Math.min(50, now - (this.lastStep ?? now - 16));
    this.lastStep = now;
    let isMoving = false;
    if (this.glide) {
      const { from, turn, lat, zoom, start, time: total, done } = this.glide;
      const t = clamp((now - start) / total, 0, 1);
      const eased = t * t * (3 - 2 * t);
      this.center = { lon: from.lon + turn * eased, lat: from.lat + (lat - from.lat) * eased };
      this.zoom = from.zoom * (zoom / from.zoom) ** eased;
      this.#settle();
      isMoving = true;
      if (t === 1) {
        this.glide = null;
        done();
      }
    } else if (this.keys.size > 0) {
      const way = (more, less) => (Number(this.keys.has(more)) - Number(this.keys.has(less))) * time * 0.32;
      this.#shift(way('ArrowLeft', 'ArrowRight'), way('ArrowUp', 'ArrowDown'));
      isMoving = true;
    } else if (this.speed && this.pointers.size === 0) {
      this.#shift(this.speed[0] * time, this.speed[1] * time);
      this.speed = this.speed.map((part) => part * 0.93 ** (time / 16));
      if (Math.hypot(...this.speed) < 0.02) this.speed = null;
      isMoving = true;
    }
    if (this.drawing) {
      const { arc, start, time: total, done } = this.drawing;
      arc.share = clamp((now - start) / total, 0, 1);
      isMoving = true;
      if (arc.share === 1) {
        this.drawing = null;
        done();
      }
    }
    this.#draw();
    this.#placePins();
    if (isMoving || this.isFading) this.#wake();
    else this.lastStep = undefined;
  }

  #placePins() {
    for (const { lon, lat, button } of this.pins) {
      const [x, y] = this.toScreen(lon, lat);
      const isAway = x < -30 || y < -10 || x > this.width + 30 || y > this.height + 40;
      button.classList.toggle('is-away', isAway);
      if (!isAway) button.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
    this.container.classList.toggle('is-close', this.zoom > 3.2);
  }

  #draw() {
    const { context: g, width, height, scale, sharpness, layers, center } = this;
    const land = this.zoom > 2.2 ? landShapes().all : landShapes().large;
    const toX = (lon) => width / 2 + (lon - center.lon) * SQUEEZE * scale;
    const toY = (lat) => height / 2 - (lat - center.lat) * scale;
    g.setTransform(sharpness, 0, 0, sharpness, 0, 0);
    const sea = g.createLinearGradient(0, toY(90), 0, toY(-90));
    for (const [stop, color] of [[0, 1], [0.5, 0], [1, 1]]) sea.addColorStop(stop, PALETTE.sea[color]);
    g.fillStyle = sea;
    g.fillRect(0, 0, width, height);

    // One copy of the world for each turn round the globe that is in view.
    const copies = [];
    for (let turn = -2; turn <= 2; turn++) if (toX(turn * 360 + EAST_END) > 0 && toX(turn * 360 - 180) < width) copies.push(turn * 360);
    const picture = layers.climate ? climateLayer(this.redraw) : layers.physical ? reliefLayer(this.redraw) : null;
    // A picture that has only just been made fades in.
    const shown = !picture ? 0 : prefersCalm() ? 1 : clamp((performance.now() - picture.readyAt) / FADE_MS, 0, 1);
    this.isFading = Boolean(picture) && shown < 1;
    for (const turn of copies) {
      g.save();
      g.translate(toX(turn), toY(0));
      g.scale(SQUEEZE * scale, scale);
      g.lineJoin = 'round';
      g.strokeStyle = 'rgba(255,255,255,0.45)';
      g.lineWidth = 6 / scale;
      g.stroke(land.shore);
      g.fillStyle = PALETTE.land;
      g.fill(land.fill, 'evenodd');
      if (picture) {
        g.save();
        g.clip(land.fill, 'evenodd');
        g.globalAlpha = shown;
        g.imageSmoothingQuality = 'high';
        g.drawImage(picture.canvas, -180, -90, 360, 180);
        g.drawImage(picture.canvas, 0, 0, (picture.canvas.width * (EAST_END - 180)) / 360, picture.canvas.height, 180, -90, EAST_END - 180, 180);
        g.restore();
      }
      if (layers.physical) {
        g.strokeStyle = PALETTE.river;
        g.lineWidth = Math.min(2.4, 0.8 + this.zoom * 0.2) / scale;
        g.lineCap = 'round';
        g.beginPath();
        for (const [, line] of RIVERS) curve(g, line);
        g.stroke();
      }
      g.strokeStyle = PALETTE.coast;
      g.lineWidth = 0.9 / scale;
      g.stroke(land.shore);
      g.restore();
    }
    if (layers.time) this.#drawTime(toX, toY, copies);
    this.#drawLines(toX, toY);
    this.taken = layers.time ? [[0, 0, width, Math.max(0, toY(90)) + 40]] : [];
    this.#keepClear();
    this.#drawNames(toX, toY, copies);
    this.#drawArcs();
    this.#drawMarks();
  }

  #drawLines(toX, toY) {
    const { context: g, width, height, zoom } = this;
    const step = zoom > 6 ? 5 : zoom > 2.6 ? 10 : 30;
    g.lineWidth = 1;
    const west = this.center.lon - width / 2 / (SQUEEZE * this.scale);
    const east = this.center.lon + width / 2 / (SQUEEZE * this.scale);
    for (let lon = Math.ceil(west / step) * step; lon <= east; lon += step) {
      g.strokeStyle = wrapLon(lon) === 0 ? PALETTE.line : PALETTE.grid;
      line(g, toX(lon), Math.max(0, toY(90)), toX(lon), Math.min(height, toY(-90)));
    }
    for (let lat = -90 + step; lat < 90; lat += step) {
      const y = toY(lat);
      if (y < 0 || y > height) continue;
      g.strokeStyle = lat === 0 ? PALETTE.line : PALETTE.grid;
      line(g, 0, y, width, y);
    }
    // The tropics and polar circles.
    g.setLineDash([5, 5]);
    g.strokeStyle = 'rgba(170,80,40,0.35)';
    for (const lat of [66.56, 23.44, -23.44, -66.56]) line(g, 0, toY(lat), width, toY(lat));
    g.setLineDash([]);
  }

  #drawTime(toX, toY, copies) {
    const { context: g, height } = this;
    const now = new Date();
    const night = nightLayer(now);
    const top = Math.max(0, toY(90));
    const room = 15 * SQUEEZE * this.scale;
    const every = room > 44 ? 1 : room > 22 ? 2 : room > 14.7 ? 3 : 4;
    for (const turn of copies) {
      for (let zone = -12; zone <= 12; zone++) {
        const [from, to] = [Math.max(-180, zone * 15 - 7.5), Math.min(180, zone * 15 + 7.5)];
        const x = toX(turn + from);
        const wide = toX(turn + to) - x;
        const tall = Math.min(height, toY(-90)) - top;
        g.fillStyle = zone % 2 ? 'rgba(255,196,84,0.32)' : 'rgba(120,96,210,0.2)';
        g.fillRect(x, top, wide, tall);
      }
      g.imageSmoothingEnabled = true;
      g.drawImage(night, toX(turn - 180), toY(90), toX(turn + 180) - toX(turn - 180), toY(-90) - toY(90));
      // The clocks come last, so that they can be read at night too.
      for (let zone = -11; zone <= 11; zone++) {
        const middle = toX(turn + zone * 15);
        const hour = (now.getUTCHours() + zone + 24) % 24;
        if (zone % every !== 0) continue;
        this.#text(`${hour}:${String(now.getUTCMinutes()).padStart(2, '0')}`, middle, top + 14, 'center', '#2b2157', 13, 'rgba(255,255,255,0.92)');
        this.#text(zone === 0 ? 'UTC' : `${zone > 0 ? '+' : '−'}${Math.abs(zone)}`, middle, top + 30, 'center', '#40367a', 11, 'rgba(255,255,255,0.88)');
      }
    }
  }

  #text(text, x, y, align, color, size = 11, halo = 'rgba(255,255,255,0.75)') {
    const { context: g } = this;
    g.font = fontOf(size);
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 3;
    g.strokeStyle = halo;
    g.strokeText(text, x, y);
    g.fillStyle = color;
    g.fillText(text, x, y);
  }

  /** Pins, flags and their names are more important than the names on the map, so they keep their room. */
  #keepClear() {
    for (const { lon, lat } of this.pins) {
      const [x, y] = this.toScreen(lon, lat);
      this.taken.push([x - 11, y - 32, x + 11, y]);
    }
    for (const mark of this.marks) {
      if (mark.isHidden) continue;
      const [x, y] = this.toScreen(mark.lon, mark.lat);
      this.taken.push([x - 14, y - 40, x + 14, y + 2]);
    }
    for (const mark of this.marks) {
      if (mark.isHidden || !mark.label) continue;
      const [x, y] = this.toScreen(mark.lon, mark.lat);
      mark.at = this.#place(mark.label, x, [y + 13, y - 50, y + 29, y - 66], 13, true);
    }
  }

  /**
   * Finds room for a name on one of the lines `ys`, and keeps it. Returns the middle of the name, or `null`
   * when every line is taken. With `isNeeded` it gets a place anyway, inside the edges of the map.
   */
  #place(text, x, ys, size, isNeeded = false) {
    const { context: g, width, height } = this;
    g.font = fontOf(size);
    const half = g.measureText(text).width / 2 + 4;
    if (isNeeded && x > -20 && x < width + 20) x = half * 2 > width ? width / 2 : clamp(x, half, width - half);
    const boxAt = (y) => [x - half, y - size * 0.65, x + half, y + size * 0.65];
    const isFree = ([left, top, right, bottom]) => (!isNeeded || (top > 0 && bottom < height))
      && !this.taken.some(([l, t, r, b]) => left < r && right > l && top < b && bottom > t);
    const y = ys.find((at) => isFree(boxAt(at))) ?? (isNeeded ? ys[0] : null);
    if (y === null) return null;
    this.taken.push(boxAt(y));
    return [x, y];
  }

  #drawNames(toX, toY, copies) {
    const { layers, width, height, zoom } = this;
    const write = (name, lon, lat, color, size, halo, moves) => {
      const [x, y] = [toX(lon), toY(lat)];
      if (x < -90 || x > width + 90 || y < -20 || y > height + 20) return;
      const at = this.#place(name, x, moves.map((move) => y + move * size), size);
      if (at) this.#text(name, ...at, 'center', color, size, halo);
    };
    if (layers.physical && width >= 300) {
      const size = clamp(width / 70, 11, 17) + Math.min(5, zoom - 1);
      for (const turn of copies) for (const [name, lon, lat] of CONTINENT_LABELS) write(name, lon + turn, lat, '#23404b', size, undefined, [0, 1.6, -1.6, 3, -3]);
      for (const turn of copies) for (const [name, lon, lat] of OCEAN_LABELS) write(name, lon + turn, lat, '#14506f', Math.max(11, size * 0.82), 'rgba(255,255,255,0.5)', [0, 1.8, -1.8]);
      if (zoom >= 3) for (const turn of copies) for (const [name, line] of RIVERS) {
        const middle = Math.floor(line.length / 4) * 2;
        write(name, line[middle] + turn, line[middle + 1], '#1a608a', 12, undefined, [-0.7, 0.9]);
      }
    }
    if (layers.time || width < 300) return;
    const step = zoom > 6 ? 5 : zoom > 2.6 ? 10 : 30;
    for (let lat = -90 + step; lat < 90; lat += step) {
      const y = toY(lat);
      if (y < 8 || y > height) continue;
      const text = lat === 0 ? 'Equator' : `${Math.abs(lat)}°${lat > 0 ? 'N' : 'S'}`;
      const half = lat === 0 ? 24 : 15;
      if (this.#place(text, 6 + half, [y - 8], 11)) this.#text(text, 6, y - 8, 'left', 'rgba(20,60,80,0.85)');
    }
  }

  #drawArcs() {
    const { context: g, width, height } = this;
    for (const { path, share, label } of this.arcs) {
      const last = share * (path.length - 1);
      const shown = path.slice(0, Math.floor(last) + 1);
      if (last > shown.length - 1) {
        const [a, b] = [path[shown.length - 1], path[shown.length]];
        const t = last - shown.length + 1;
        shown.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
      const lines = this.#copiesOf(shown);
      for (const [color, thick, dash] of [['rgba(255,255,255,0.9)', 6.5, []], ['#c8352b', 3, [9, 6]]]) {
        g.strokeStyle = color;
        g.lineWidth = thick;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.setLineDash(dash);
        for (const spots of lines) {
          g.beginPath();
          for (const [x, y] of spots) g.lineTo(x, y);
          g.stroke();
        }
      }
      g.setLineDash([]);
      if (share < 1) {
        for (const spots of lines) {
          const [x, y] = spots.at(-1);
          g.fillStyle = '#c8352b';
          g.strokeStyle = '#ffffff';
          g.lineWidth = 2;
          g.beginPath();
          g.arc(x, y, 6.5, 0, 7);
          g.fill();
          g.stroke();
        }
      }
      if (!label) continue;
      // The distance goes beside the middle of the line, on the copy where that is in view.
      const middle = lines.map((spots) => spots[Math.floor(spots.length / 2)]).find(([x, y]) => x > 0 && x < width && y > 0 && y < height);
      if (!middle) continue;
      const [x, y] = middle;
      const at = this.#place(label, x, [y - 18, y + 20, y - 38, y + 40], 16, true);
      this.#text(label, ...at, 'center', '#8c1f18', 16, 'rgba(255,255,255,0.95)');
    }
  }

  /** A path on every copy of the world that is in view. It may leave at one edge and come back at the other. */
  #copiesOf(path) {
    const lons = path.map(([lon]) => lon);
    const [west, east] = [Math.min(...lons), Math.max(...lons)];
    const reach = this.width / 2 / (SQUEEZE * this.scale);
    const lines = [];
    for (let turn = -3; turn <= 3; turn++) {
      if (east + turn * 360 < this.center.lon - reach || west + turn * 360 > this.center.lon + reach) continue;
      lines.push(path.map(([lon, lat]) => this.toScreen(lon + turn * 360, lat, true)));
    }
    return lines;
  }

  #drawMarks() {
    const { context: g } = this;
    for (const { lat, lon, kind, isHidden } of this.marks) {
      if (isHidden) continue;
      const [x, y] = this.toScreen(lon, lat);
      const isTarget = kind === 'target';
      g.fillStyle = 'rgba(10,30,40,0.28)';
      g.beginPath();
      g.ellipse(x + 2, y + 1, 8, 3.5, 0, 0, 7);
      g.fill();
      g.save();
      g.translate(x, y);
      g.fillStyle = isTarget ? '#1d7f55' : '#c8352b';
      g.strokeStyle = '#ffffff';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(-4, -10, -13, -15, -13, -25);
      g.arc(0, -25, 13, Math.PI, 0);
      g.bezierCurveTo(13, -15, 4, -10, 0, 0);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = '#ffffff';
      g.beginPath();
      if (isTarget) for (let i = 0; i < 10; i++) g.lineTo(Math.sin((i * Math.PI) / 5) * (i % 2 ? 3.4 : 8), -25 - Math.cos((i * Math.PI) / 5) * (i % 2 ? 3.4 : 8));
      else g.arc(0, -25, 5, 0, 7);
      g.fill();
      g.restore();
    }
    for (const { label, at, isHidden } of this.marks) {
      if (label && at && !isHidden) this.#text(label, ...at, 'center', '#17343f', 13, 'rgba(255,255,255,0.95)');
    }
  }
}

const fontOf = (size) => `650 ${size}px ui-rounded, "Segoe UI", system-ui, sans-serif`;

function line(g, x0, y0, x1, y1) {
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
}

/** A smooth line through `[lon, lat, …]`, for rivers. */
function curve(g, points) {
  g.moveTo(points[0], -points[1]);
  for (let i = 2; i + 3 < points.length; i += 2) {
    g.quadraticCurveTo(points[i], -points[i + 1], (points[i] + points[i + 2]) / 2, -(points[i + 1] + points[i + 3]) / 2);
  }
  g.lineTo(points.at(-2), -points.at(-1));
}
