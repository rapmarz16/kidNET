/**
 * The 3D engine that every lab shares: a stage with a camera you can turn, zoom and fly, taps on
 * things in the scene, labels, and a picture drawn by WebGL 2, WebGL 1 or plain 2D canvas, whichever
 * the device has. It has no dependencies and never touches the network.
 */
import { intersect } from './geometry3d.js';
import {
  clamp, distance, ease, invert, lerp3, lookAt, mix, multiply, perspective, rgb, sub, transformDirection, transformPoint,
} from './math3d.js';
import { GlRenderer, cameraAxes } from './render-gl.js';
import { SoftRenderer } from './render-soft.js';
import { Node } from './scene3d.js';

export * from './geometry3d.js';
export * from './math3d.js';
export * from './scene3d.js';
export * from './textures3d.js';

const TAP_SLOP = 9;
const TAP_MS = 600;
/** How close to something small a finger has to land, in CSS pixels. */
const TAP_REACH = 30;
const PITCH_LIMIT = Math.PI / 2 - 0.02;

export const prefersCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// --- Camera ---------------------------------------------------------------------------

/**
 * In `orbit` mode the camera circles `target`. In `look` mode it stands at `target` and looks around:
 * yaw 0 is towards -z and grows to the right.
 */
export class Camera {
  constructor(options = {}) {
    Object.assign(this, {
      mode: 'orbit', target: [0, 0, 0], yaw: 0.6, pitch: 0.4, distance: 6, fieldOfView: 0.8,
      minDistance: 1.5, maxDistance: 30, minPitch: -PITCH_LIMIT, maxPitch: PITCH_LIMIT,
      minView: 0.35, maxView: 1.5, near: 0.05, far: 200, spin: 0, follow: null, shift: [0, 0], wantedShift: [0, 0],
    }, options);
    this.goal = { target: [...this.target], yaw: this.yaw, pitch: this.pitch, distance: this.distance, fieldOfView: this.fieldOfView };
    this.home = { ...this.goal, target: [...this.target] };
    this.flight = null;
    this.eye = [0, 0, 0];
    this.pixelRatio = 1;
    this.resize(1);
    this.update(0);
  }

  resize(aspect) {
    this.aspect = aspect;
  }

  turn(yaw, pitch) {
    this.flight = null;
    this.goal.yaw += yaw;
    this.goal.pitch = clamp(this.goal.pitch + pitch, this.minPitch, this.maxPitch);
  }

  /** More than 1 moves closer. */
  zoom(factor) {
    this.flight = null;
    if (this.mode === 'look') this.goal.fieldOfView = clamp(this.goal.fieldOfView / factor, this.minView, this.maxView);
    else this.goal.distance = clamp(this.goal.distance / factor, this.minDistance, this.maxDistance);
  }

  /** Glides to a new view. Anything left out stays as it is. `follow` keeps a moving node in the middle. */
  flyTo({ follow = null, ...view }, seconds = 1.5) {
    this.follow = follow;
    const from = { target: [...this.target], yaw: this.yaw, pitch: this.pitch, distance: this.distance, fieldOfView: this.fieldOfView };
    const to = { ...from, target: follow ? follow.place : from.target, ...view };
    // The short way round.
    to.yaw = from.yaw + Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw));
    this.flight = { from, to, time: 0, seconds: prefersCalm() ? 0.01 : seconds };
  }

  goHome(seconds = 1.2) {
    this.flyTo({ ...this.home, target: [...this.home.target] }, seconds);
  }

  update(seconds) {
    if (this.flight) {
      const { from, to } = this.flight;
      this.flight.time += seconds;
      const t = clamp(this.flight.time / this.flight.seconds);
      const e = ease.inOut(t);
      const target = this.follow ? this.follow.place : to.target;
      this.target = lerp3(from.target, target, e);
      for (const key of ['yaw', 'pitch', 'distance', 'fieldOfView']) this[key] = mix(from[key], to[key], e);
      this.goal = { target: [...target], yaw: this.yaw, pitch: this.pitch, distance: this.distance, fieldOfView: this.fieldOfView };
      if (t >= 1) this.flight = null;
    } else {
      this.goal.yaw += this.spin * seconds;
      if (this.follow) this.target = this.follow.place;
      const near = 1 - Math.exp(-seconds * 11);
      if (!this.follow) this.target = lerp3(this.target, this.goal.target, near);
      for (const key of ['yaw', 'pitch', 'distance', 'fieldOfView']) this[key] = mix(this[key], this.goal[key], near);
    }
    const [sy, cy, sp, cp] = [Math.sin(this.yaw), Math.cos(this.yaw), Math.sin(this.pitch), Math.cos(this.pitch)];
    let look = this.target;
    if (this.mode === 'look') {
      this.eye = [...this.target];
      look = [this.eye[0] + sy * cp, this.eye[1] + sp, this.eye[2] - cy * cp];
    } else {
      this.eye = [this.target[0] + sy * cp * this.distance, this.target[1] + sp * this.distance, this.target[2] + cy * cp * this.distance];
    }
    // Tall, narrow screens get a taller view, so nothing falls off the sides.
    const half = Math.atan(Math.tan(this.fieldOfView / 2) / clamp(this.aspect, 0.55, 1));
    this.projection = perspective(half * 2, this.aspect, this.near, this.far);
    // Slides the picture sideways, so a card can sit next to the thing it is about.
    const slide = 1 - Math.exp(-seconds * 5);
    this.shift = this.shift.map((part, i) => mix(part, this.wantedShift[i], slide));
    this.projection[8] = -this.shift[0];
    this.projection[9] = -this.shift[1];
    this.view = lookAt(this.eye, look);
    this.viewProjection = multiply(this.projection, this.view);
    Object.assign(this, cameraAxes(this.eye, look));
  }
}

// --- Stage ----------------------------------------------------------------------------

export class Stage {
  /**
   * Fills `host` with a canvas. `world` describes the surroundings:
   * - `sky`: `top`, `middle` and `bottom` colors, and an optional `glow`
   * - `light`: `position`, `color`, `strength`, `ambient`, `sky`, `ground`, and `isLamp` for a light inside the scene
   * - `shadow`: `center` and `radius` of what casts shadows, or `null`
   * - `fog`: `color` and `density`
   */
  constructor(host, { world = {}, camera = {}, label = '3D view' } = {}) {
    this.host = host;
    this.root = new Node({ name: 'scene' });
    this.camera = new Camera(camera);
    this.world = { time: 0, sky: {}, light: {}, shadow: null, fog: { color: [0, 0, 0], density: 0 } };
    this.setWorld({
      sky: { top: '#0b1330', middle: '#1b2a56', bottom: '#0b1026' },
      light: { position: [4, 8, 6], color: '#fff3dc', strength: 1.5, ambient: 0.75, sky: '#bcd4ff', ground: '#6b5a4a' },
      ...world,
    });
    this.label = label;
    this.frames = new Set();
    this.tweens = new Set();
    this.labels = [];
    this.quality = 1;
    this.slow = 0;
    this.measured = 0;
    this.isPaused = false;
    this.onTap = null;
    this.onHover = null;
    /** Called when a drag starts. Return `{ move, end }` to take the drag over from the camera. */
    this.onGrab = null;
    this.onRenderer = null;
    this.overlay = document.createElement('div');
    this.overlay.className = 'lab-labels';
    host.append(this.overlay);

    const wanted = new URLSearchParams(location.search).get('renderer');
    this.#startRenderer(wanted === 'canvas2d' ? 0 : wanted === 'webgl' ? 1 : 2);
    new ResizeObserver(() => this.#fit()).observe(host);
    this.#fit();
    this.last = performance.now();
    requestAnimationFrame((now) => this.#frame(now));
  }

  setWorld({ sky, light, shadow, fog }) {
    const { world } = this;
    if (sky) world.sky = { ...world.sky, ...sky };
    if (light) world.light = { ...world.light, ...light };
    if (shadow !== undefined) world.shadow = shadow;
    if (fog) world.fog = { ...world.fog, ...fog };
    for (const key of ['top', 'middle', 'bottom', 'glowColor']) if (world.sky[key]) world.sky[key] = rgb(world.sky[key]);
    for (const key of ['color', 'sky', 'ground']) if (world.light[key]) world.light[key] = rgb(world.light[key]);
    world.fog.color = rgb(world.fog.color);
  }

  add(...nodes) {
    this.root.add(...nodes);
    return nodes[0];
  }

  // --- Drawing ------------------------------------------------------------------------

  #startRenderer(version) {
    const make = () => {
      const canvas = document.createElement('canvas');
      canvas.className = 'lab-canvas';
      canvas.tabIndex = 0;
      canvas.setAttribute('role', 'application');
      canvas.setAttribute('aria-label', this.label);
      return canvas;
    };
    this.canvas?.remove();
    this.canvas = make();
    this.renderer = version > 0 ? GlRenderer.create(this.canvas, { version }) : null;
    if (!this.renderer) {
      // A canvas that has tried WebGL can never be used for 2D drawing.
      this.canvas = make();
      this.renderer = new SoftRenderer(this.canvas);
    }
    this.isSoft = this.renderer instanceof SoftRenderer;
    this.host.prepend(this.canvas);
    this.host.dataset.renderer = this.renderer.name;
    this.#listen();
    if (!this.isSoft) this.#guardContext();
    this.onRenderer?.(this.renderer.name);
  }

  /** Tablets take the graphics chip away from pages now and then. Carry on, with or without it. */
  #guardContext() {
    const { canvas } = this;
    let timer;
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      timer = setTimeout(() => {
        this.#startRenderer(0);
        this.#fit();
      }, 3000);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      clearTimeout(timer);
      const { gl, isWebGL2 } = this.renderer;
      try {
        this.renderer = new GlRenderer(canvas, gl, isWebGL2);
      } catch {
        this.#startRenderer(0);
        this.#fit();
      }
    });
  }

  #fit() {
    const { width, height } = this.host.getBoundingClientRect();
    if (width < 2 || height < 2) return;
    this.width = width;
    this.height = height;
    const ratio = this.isSoft ? 1 : Math.min(devicePixelRatio || 1, 2) * this.quality;
    this.canvas.width = Math.max(2, Math.round(width * ratio));
    this.canvas.height = Math.max(2, Math.round(height * ratio));
    this.camera.pixelRatio = ratio;
    this.camera.resize(width / height);
  }

  /** Runs `step(seconds, time)` before every picture. Returns a function that stops it. */
  onFrame(step) {
    this.frames.add(step);
    return () => this.frames.delete(step);
  }

  /** Runs `step` with a value that goes from 0 to 1. Resolves when it is done or replaced. */
  tween(seconds, step, curve = ease.inOut) {
    return new Promise((resolve) => {
      const tween = { time: 0, seconds: prefersCalm() ? Math.min(seconds, 0.15) : seconds, step, curve, resolve };
      this.tweens.add(tween);
    });
  }

  #frame(now) {
    requestAnimationFrame((next) => this.#frame(next));
    const elapsed = now - this.last;
    if (this.isPaused || this.width === undefined) {
      this.last = now;
      return;
    }
    if (this.isSoft && elapsed < 32) return;
    this.last = now;
    const seconds = Math.min(elapsed / 1000, 0.1);
    this.#watchSpeed(elapsed);
    this.world.time += seconds;
    for (const tween of [...this.tweens]) {
      tween.time += seconds;
      const t = clamp(tween.time / tween.seconds);
      tween.step(tween.curve(t));
      if (t < 1) continue;
      this.tweens.delete(tween);
      tween.resolve();
    }
    for (const step of this.frames) step(seconds, this.world.time);
    this.draw(seconds);
    this.#placeLabels();
  }

  /** Draws fewer pixels when the device cannot keep up. */
  #watchSpeed(elapsed) {
    if (this.isSoft || elapsed > 400) return;
    this.slow += elapsed;
    if (++this.measured < 45) return;
    const average = this.slow / this.measured;
    this.slow = this.measured = 0;
    if (average < 30 || this.quality <= 0.45) return;
    this.quality *= 0.78;
    this.#fit();
  }

  draw(seconds = 0) {
    this.root.update(null, this.camera);
    this.camera.update(seconds);
    const nodes = [];
    const collect = (node) => {
      if (!node.visible) return;
      if (node.kind) nodes.push(node);
      for (const child of node.children) collect(child);
    };
    collect(this.root);
    this.nodes = nodes;
    this.renderer.render(this.world, this.camera, nodes);
  }

  /** The current view as a new canvas of any size, such as for a picture to keep. */
  snapshot(width, height) {
    const { canvas, camera } = this;
    const before = [canvas.width, canvas.height, camera.aspect, camera.pixelRatio];
    [canvas.width, canvas.height] = [width, height];
    camera.pixelRatio = width / (this.width || width);
    camera.resize(width / height);
    this.draw();
    const copy = document.createElement('canvas');
    copy.width = width;
    copy.height = height;
    copy.getContext('2d').drawImage(canvas, 0, 0);
    [canvas.width, canvas.height] = before;
    camera.resize(before[2]);
    camera.pixelRatio = before[3];
    this.draw();
    return copy;
  }

  // --- Finding things -------------------------------------------------------------------

  /** A point in the scene to CSS pixels in the view, with its depth. `null` behind the camera. */
  project(point) {
    const m = this.camera.viewProjection;
    const depth = m[3] * point[0] + m[7] * point[1] + m[11] * point[2] + m[15];
    if (depth < 0.02) return null;
    const [x, y] = transformPoint(m, point);
    return { x: ((x / depth) * 0.5 + 0.5) * this.width, y: (0.5 - (y / depth) * 0.5) * this.height, depth };
  }

  /** The line of sight through a spot in the view. */
  ray(x, y) {
    const inverse = invert(this.camera.viewProjection);
    const at = (z) => {
      const p = [(x / this.width) * 2 - 1, 1 - (y / this.height) * 2, z];
      const w = inverse[3] * p[0] + inverse[7] * p[1] + inverse[11] * p[2] + inverse[15];
      return transformPoint(inverse, p).map((part) => part / w);
    };
    const near = at(-1);
    return { origin: near, direction: sub(at(1), near) };
  }

  /** The first thing under a spot in the view: `{ node, point, normal, local, triangle }` or `null`. */
  pick(x, y, accept = (node) => node.isPickable) {
    const { origin, direction } = this.ray(x, y);
    let best = null;
    for (const node of this.nodes ?? []) {
      if (node.kind !== 'mesh' || !accept(node) || node.geometry.indices.length === 0) continue;
      const { clip, doubleSided } = node.material;
      const inverse = invert(node.world);
      const hit = intersect(
        node.geometry, transformPoint(inverse, origin), transformDirection(inverse, direction), doubleSided,
        clip > 0 ? (point) => Math.abs(Math.atan2(point[0], point[2])) >= clip : null,
      );
      if (hit && (!best || hit.t < best.t)) {
        best = { ...hit, node, local: hit.point, localNormal: hit.normal };
      }
    }
    if (best) {
      best.point = transformPoint(best.node.world, best.local);
      best.normal = transformDirection(best.node.world, best.localNormal);
    }
    return best;
  }

  /** What a tap there means: the thing itself, or something tappable very close by. */
  targetAt(x, y) {
    const hit = this.pick(x, y);
    const target = hit?.node.target;
    if (target) return { target, hit };
    let best = null;
    const visit = (node) => {
      if (!node.visible) return;
      if (node.tap && node.isPickable) {
        const at = this.project(node.place);
        const away = at ? Math.hypot(at.x - x, at.y - y) : Infinity;
        const isHidden = hit && at && at.depth > distance(this.camera.eye, hit.point) * 1.02;
        if (away < TAP_REACH && !isHidden && (!best || away < best.away)) best = { away, target: node.tap };
      }
      for (const child of node.children) visit(child);
    };
    visit(this.root);
    return { target: best?.target ?? null, hit };
  }

  /** How many CSS pixels a length in the scene covers at some depth. */
  pixels(size, depth) {
    return (size * this.camera.projection[5] * this.height) / 2 / depth;
  }

  // --- Labels ---------------------------------------------------------------------------

  /**
   * An HTML label that sticks to a node, or to `() => [x, y, z]`. With `onTap` it is a button, so
   * everything in the scene can be reached with a keyboard too. `lift` raises it by some pixels, or by
   * `(depth) => pixels`.
   */
  addLabel(anchor, text, { onTap = null, lift = 0, className = '', isShown = null, priority = 0 } = {}) {
    const element = document.createElement(onTap ? 'button' : 'span');
    if (onTap) {
      element.type = 'button';
      element.addEventListener('click', onTap);
    }
    element.className = `lab-label ${className}`;
    const inner = document.createElement('span');
    inner.append(text);
    element.append(inner);
    this.overlay.append(element);
    const label = {
      element, anchor, lift, isShown, priority, size: null,
      setText: (next) => {
        inner.replaceChildren(next);
        label.size = null;
      },
      remove: () => {
        element.remove();
        this.labels = this.labels.filter((other) => other !== label);
      },
    };
    this.labels.push(label);
    return label;
  }

  #placeLabels() {
    const placed = [];
    const ready = [];
    for (const label of this.labels) {
      const point = typeof label.anchor === 'function' ? label.anchor() : label.anchor.place;
      const at = point && (!label.isShown || label.isShown()) ? this.project(point) : null;
      const isInside = at && at.x > -40 && at.y > -40 && at.x < this.width + 40 && at.y < this.height + 40;
      if (!isInside) {
        label.element.hidden = true;
        continue;
      }
      ready.push([label, at]);
    }
    ready.sort((a, b) => b[0].priority - a[0].priority || a[1].depth - b[1].depth);
    for (const [label, { x, y, depth }] of ready) {
      const { element } = label;
      element.hidden = false;
      label.size ??= [element.offsetWidth, element.offsetHeight];
      const [w, h] = label.size;
      const lift = typeof label.lift === 'function' ? label.lift(depth) : label.lift;
      const box = [x - w / 2, y - h / 2 - lift, x + w / 2, y + h / 2 - lift];
      const isCovered = placed.some((other) => box[0] < other[2] - 4 && box[2] > other[0] + 4 && box[1] < other[3] - 4 && box[3] > other[1] + 4);
      element.classList.toggle('is-covered', isCovered);
      if (!isCovered) placed.push(box);
      element.style.transform = `translate(${box[0].toFixed(1)}px, ${box[1].toFixed(1)}px)`;
    }
  }

  // --- Fingers, mouse and keys --------------------------------------------------------------

  #listen() {
    const { canvas } = this;
    const pointers = new Map();
    let start = null;
    let grab = null;
    let pinch = null;
    const at = (event) => {
      const box = canvas.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    const spread = () => {
      const [a, b] = [...pointers.values()];
      return { size: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    const speed = () => (this.camera.mode === 'look' ? this.camera.fieldOfView / this.height : 0.0062);

    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId);
      const point = at(event);
      pointers.set(event.pointerId, point);
      if (pointers.size === 1) {
        start = { ...point, time: performance.now(), hasMoved: false };
        grab = event.button === 0 ? this.onGrab?.(point, event) ?? null : null;
      } else if (pointers.size === 2) {
        grab?.cancel?.();
        grab = null;
        start = null;
        pinch = spread();
      }
    });
    canvas.addEventListener('pointermove', (event) => {
      const before = pointers.get(event.pointerId);
      const point = at(event);
      if (!before) {
        if (event.pointerType === 'mouse') this.onHover?.(point);
        return;
      }
      pointers.set(event.pointerId, point);
      if (pointers.size === 2) {
        const next = spread();
        this.camera.zoom(next.size / pinch.size);
        this.camera.turn((pinch.x - next.x) * speed(), (next.y - pinch.y) * speed());
        pinch = next;
        return;
      }
      if (!start) return;
      if (!start.hasMoved && Math.hypot(point.x - start.x, point.y - start.y) < TAP_SLOP) return;
      if (!start.hasMoved) {
        start.hasMoved = true;
        canvas.classList.add('is-turning');
      }
      if (grab) grab.move?.(point);
      else {
        this.camera.turn((before.x - point.x) * speed(), (point.y - before.y) * speed());
      }
    });
    const lift = (event) => {
      if (!pointers.delete(event.pointerId)) return;
      canvas.classList.remove('is-turning');
      const point = at(event);
      if (event.type === 'pointercancel') grab?.cancel?.();
      else if (start && !start.hasMoved && performance.now() - start.time < TAP_MS && !grab?.isExclusive) {
        this.onTap?.({ ...point, ...this.targetAt(point.x, point.y), button: event.button });
      } else grab?.end?.(point);
      if (grab?.isExclusive && start && !start.hasMoved && event.type !== 'pointercancel') grab.tap?.(point);
      grab = null;
      start = null;
    };
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('pointercancel', lift);
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.camera.zoom(Math.exp(-clamp(event.deltaY, -120, 120) * 0.0016));
    }, { passive: false });
    canvas.addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || this.onKey?.(event)) return;
      const step = this.camera.mode === 'look' ? 0.1 : -0.16;
      const turns = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] };
      if (turns[event.key]) this.camera.turn(...turns[event.key]);
      else if (event.key === '+' || event.key === '=') this.camera.zoom(1.2);
      else if (event.key === '-') this.camera.zoom(1 / 1.2);
      else if (event.key === 'Home') this.camera.goHome();
      else return;
      event.preventDefault();
    });
  }
}
