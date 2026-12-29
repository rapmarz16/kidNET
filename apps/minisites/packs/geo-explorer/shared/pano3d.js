/**
 * A 360° viewer: a picture on the inside of a sphere, with you in the middle.
 *
 * It draws with WebGL 2 or 1. When there is no WebGL, or the browser takes it away, the same view is
 * worked out pixel by pixel on a plain canvas instead. `?renderer=canvas2d` and `?renderer=webgl` in the
 * address choose one by hand.
 *
 * Pictures are equirectangular: twice as wide as high, north in the middle, south at both edges.
 */

const DEG = Math.PI / 180;
const MIN_FOV = 28;
const MAX_FOV = 105;
const MAX_PITCH = 88;
const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const POINT_NAMES = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
/** Any angle as degrees from 0 up to 360. */
export const compassDegrees = (yaw) => ((yaw % 360) + 360) % 360;
/** The shortest way to turn from one bearing to another, from -180 to 180. */
export const turnBetween = (from, to) => ((((to - from) % 360) + 540) % 360) - 180;
export const cardinal = (yaw) => POINTS[Math.round(compassDegrees(yaw) / 45) % 8];
export const cardinalName = (yaw) => POINT_NAMES[Math.round(compassDegrees(yaw) / 45) % 8];

export const prefersCalm = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/**
 * Where a direction lands on a flat view. `x` and `y` are in the same unit as `width` and `height`.
 * `view` has `yaw`, `pitch` and `fov` in degrees; `fov` is across the longer side.
 */
export function projectDirection(yaw, pitch, view, width, height) {
  const focal = Math.max(width, height) / 2 / Math.tan((view.fov * DEG) / 2);
  const turn = (yaw - view.yaw) * DEG;
  const [sinP, cosP] = [Math.sin(pitch * DEG), Math.cos(pitch * DEG)];
  const [sinV, cosV] = [Math.sin(view.pitch * DEG), Math.cos(view.pitch * DEG)];
  const right = cosP * Math.sin(turn);
  const ahead = cosP * Math.cos(turn);
  const depth = ahead * cosV + sinP * sinV;
  const up = sinP * cosV - ahead * sinV;
  if (depth <= 0.02) return { x: NaN, y: NaN, visible: false };
  const x = width / 2 + (right / depth) * focal;
  const y = height / 2 - (up / depth) * focal;
  return { x, y, visible: x >= 0 && x <= width && y >= 0 && y <= height };
}

// --- WebGL ----------------------------------------------------------------------------------

const VERTEX = `
attribute vec3 place;
attribute vec2 spot;
uniform mat4 camera;
varying vec2 at;
void main() {
  at = spot;
  gl_Position = camera * vec4(place, 1.0);
}`;
const FRAGMENT = `
precision mediump float;
varying vec2 at;
uniform sampler2D picture;
void main() {
  gl_FragColor = vec4(texture2D(picture, at).rgb, 1.0);
}`;

/** A sphere whose triangles face inward. x is east, y is up and north is toward -z. */
function insideOutSphere(columns = 96, rows = 48) {
  const vertices = [];
  const triangles = [];
  for (let row = 0; row <= rows; row++) {
    const pitch = (0.5 - row / rows) * Math.PI;
    for (let column = 0; column <= columns; column++) {
      const yaw = (column / columns - 0.5) * Math.PI * 2;
      vertices.push(Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), -Math.cos(pitch) * Math.cos(yaw), column / columns, row / rows);
      if (row === rows || column === columns) continue;
      const a = row * (columns + 1) + column;
      const b = a + columns + 1;
      triangles.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return { vertices: new Float32Array(vertices), triangles: new Uint16Array(triangles) };
}

class GlRenderer {
  name = 'webgl';

  constructor(canvas) {
    const options = { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' };
    const gl = canvas.getContext('webgl2', options) ?? canvas.getContext('webgl', options);
    if (!gl || gl.isContextLost()) throw new Error('WebGL is not available');
    this.gl = gl;
    this.canvas = canvas;
    this.version = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ? 2 : 1;
    this.largest = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('The view could not be set up');
    gl.useProgram(program);
    const { vertices, triangles } = insideOutSphere();
    this.count = triangles.length;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, triangles, gl.STATIC_DRAW);
    for (const [name, size, offset] of [['place', 3, 0], ['spot', 2, 12]]) {
      const at = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, 20, offset);
    }
    this.camera = gl.getUniformLocation(program, 'camera');
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    this.texture = gl.createTexture();
  }

  setPicture(picture) {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, picture.width > this.largest ? scaled(picture, this.largest) : picture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  draw({ yaw, pitch, fov }) {
    const { gl, canvas } = this;
    const { width, height } = canvas;
    const focal = 1 / Math.tan((fov * DEG) / 2);
    const [zoomX, zoomY] = width >= height ? [focal, (focal * width) / height] : [(focal * height) / width, focal];
    const [sinY, cosY, sinP, cosP] = [Math.sin(yaw * DEG), Math.cos(yaw * DEG), Math.sin(pitch * DEG), Math.cos(pitch * DEG)];
    // Rows of the view: right, up and back. Then a simple projection, as nothing overlaps.
    const right = [cosY, 0, sinY];
    const up = [-sinP * sinY, cosP, sinP * cosY];
    const back = [-cosP * sinY, -sinP, cosP * cosY];
    const camera = new Float32Array(16);
    for (let i = 0; i < 3; i++) {
      camera[i * 4] = right[i] * zoomX;
      camera[i * 4 + 1] = up[i] * zoomY;
      camera[i * 4 + 3] = -back[i];
    }
    gl.viewport(0, 0, width, height);
    gl.uniformMatrix4fv(this.camera, false, camera);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    return true;
  }

  dispose() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

// --- Plain canvas ---------------------------------------------------------------------------

/** How many pixels it may work out in one go, so that dragging stays smooth. */
const MOVING_PIXELS = 90_000;
const STILL_PIXELS = 1_000_000;
const SLICE_MS = 9;
const STEP = 8;

class SoftRenderer {
  name = 'canvas2d';

  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d', { alpha: false });
    if (!this.context) throw new Error('No canvas');
    this.buffer = document.createElement('canvas');
    this.bufferContext = this.buffer.getContext('2d');
    this.sharp = null;
  }

  setPicture(picture) {
    const { width, height } = picture;
    const copy = document.createElement('canvas');
    copy.width = width;
    copy.height = height;
    const context = copy.getContext('2d', { willReadFrequently: true });
    context.drawImage(picture, 0, 0);
    this.source = { width, height, pixels: new Uint32Array(context.getImageData(0, 0, width, height).data.buffer) };
    this.sharp = null;
  }

  /** Works out rows of the view until the time is up. Returns the next row to do. */
  #rows(image, view, from, isSharp, until) {
    const { width, height, data } = image;
    const out = new Uint32Array(data.buffer);
    const { width: sw, height: sh, pixels } = this.source;
    const focal = Math.max(width, height) / 2 / Math.tan((view.fov * DEG) / 2);
    const [sinP, cosP] = [Math.sin(view.pitch * DEG), Math.cos(view.pitch * DEG)];
    const base = view.yaw / 360 + 0.5;
    const find = (x, up) => {
      const right = x + 0.5 - width / 2;
      const ahead = focal * cosP - up * sinP;
      const high = up * cosP + focal * sinP;
      return [(base + Math.atan2(right, ahead) / (Math.PI * 2)) * sw, (0.5 - Math.atan2(high, Math.hypot(right, ahead)) / Math.PI) * sh];
    };
    let row = from;
    for (; row < height; row++) {
      if (row > from && row % 4 === 0 && performance.now() > until) break;
      const up = height / 2 - row - 0.5;
      let [u, v] = find(0, up);
      for (let x = 0; x < width; x += STEP) {
        // Only every eighth pixel is worked out exactly. Between them a straight line is close enough.
        let [nextU, nextV] = find(x + STEP, up);
        if (nextU - u > sw / 2) nextU -= sw;
        else if (u - nextU > sw / 2) nextU += sw;
        const isNearPole = Math.abs(nextU - u) > sw / 16;
        for (let i = 0; i < STEP && x + i < width; i++) {
          let pu = u + ((nextU - u) * i) / STEP;
          let pv = v + ((nextV - v) * i) / STEP;
          if (isNearPole) [pu, pv] = find(x + i, up);
          const at = row * width + x + i;
          if (!isSharp) {
            out[at] = pixels[clamp(Math.floor(pv), 0, sh - 1) * sw + (((Math.floor(pu) % sw) + sw) % sw)];
            continue;
          }
          pu -= 0.5;
          pv = clamp(pv - 0.5, 0, sh - 1.001);
          const [fu, fv] = [Math.floor(pu), Math.floor(pv)];
          const tx = Math.floor((pu - fu) * 256);
          const ty = Math.floor((pv - fv) * 256);
          const left = ((fu % sw) + sw) % sw;
          const next = left + 1 === sw ? 0 : left + 1;
          const [a, b] = [pixels[fv * sw + left], pixels[fv * sw + next]];
          const [c, d] = [pixels[(fv + 1) * sw + left], pixels[(fv + 1) * sw + next]];
          const [wa, wb, wc, wd] = [(256 - tx) * (256 - ty), tx * (256 - ty), (256 - tx) * ty, tx * ty];
          let mixed = 0xff000000;
          for (let shift = 0; shift < 24; shift += 8) {
            mixed |= (((a >>> shift) & 255) * wa + ((b >>> shift) & 255) * wb + ((c >>> shift) & 255) * wc + ((d >>> shift) & 255) * wd) >>> 16 << shift;
          }
          out[at] = mixed;
        }
        [u, v] = [nextU, nextV];
      }
    }
    return row;
  }

  #image(pixels) {
    const { width, height } = this.canvas;
    const shrink = Math.min(1, Math.sqrt(pixels / (width * height)));
    return new ImageData(Math.max(2, Math.round(width * shrink)), Math.max(2, Math.round(height * shrink)));
  }

  #show(image) {
    this.buffer.width = image.width;
    this.buffer.height = image.height;
    this.bufferContext.putImageData(image, 0, 0);
    this.context.imageSmoothingQuality = 'high';
    this.context.drawImage(this.buffer, 0, 0, this.canvas.width, this.canvas.height);
  }

  /** Quick and rough while the view moves, then sharp in small steps. Returns whether it is finished. */
  draw(view, isMoving) {
    if (!this.source) return true;
    const key = `${view.yaw} ${view.pitch} ${view.fov} ${this.canvas.width} ${this.canvas.height}`;
    if (isMoving || this.sharp?.key !== key) {
      const rough = this.#image(MOVING_PIXELS);
      this.#rows(rough, view, 0, false, Infinity);
      this.#show(rough);
      this.sharp = { key, image: null, row: 0 };
      return false;
    }
    const { sharp } = this;
    if (sharp.row < 0) return true;
    sharp.image ??= this.#image(STILL_PIXELS);
    sharp.row = this.#rows(sharp.image, view, sharp.row, true, performance.now() + SLICE_MS);
    if (sharp.row < sharp.image.height) return false;
    this.#show(sharp.image);
    sharp.row = -1;
    sharp.image = null;
    return true;
  }

  dispose() {
    this.source = null;
  }
}

function scaled(picture, width) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = width / 2;
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * Loads a 360° photo that is stored on this KidNet, for example one that a family adds to the pack.
 * `north` is the compass bearing in the middle of the photo.
 */
export async function loadPhoto(url, { north = 0 } = {}) {
  const address = new URL(url, location.href);
  if (!['data:', 'blob:'].includes(address.protocol) && address.host !== location.host) throw new Error('Photos must be stored on this KidNet');
  const image = new Image();
  image.src = address.href;
  await image.decode();
  if (Math.abs(image.naturalWidth / image.naturalHeight - 2) > 0.1) throw new Error('A 360° photo must be twice as wide as it is high');
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth >= 4096 ? 4096 : 2048;
  canvas.height = canvas.width / 2;
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  const shift = (compassDegrees(north) / 360) * canvas.width;
  for (const x of [shift - canvas.width, shift]) context.drawImage(image, x, 0, canvas.width, canvas.height);
  return canvas;
}

// --- Compass ----------------------------------------------------------------------------------

/** A turning compass rose with the bearing under it. Pressing it turns the view to north. */
function createCompass(onPress) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'pano-compass';
  const letters = [['N', 50, 17], ['E', 84, 54], ['S', 50, 91], ['W', 16, 54]]
    .map(([letter, x, y]) => `<text x="${x}" y="${y}" class="${letter === 'N' ? 'is-north' : ''}">${letter}</text>`).join('');
  const marks = Array.from({ length: 24 }, (_, i) => `<path d="M50 3v${i % 6 ? (i % 3 ? 3 : 5) : 0}" transform="rotate(${i * 15} 50 50)"/>`).join('');
  button.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="pano-dial" cx="50" cy="50" r="48"/>'
    + `<g class="pano-rose">${marks}<path class="is-point" d="M50 24l6 26h-12z"/><path class="is-tail" d="M50 76l6-26h-12z"/>`
    + `<path class="is-side" d="M74 50L50 46v8zM26 50L50 46v8z"/><circle cx="50" cy="50" r="3.500"/>${letters}</g>`
    + '<path class="pano-lubber" d="M50 0l5 8h-10z"/></svg><span class="pano-bearing"></span>';
  button.addEventListener('click', onPress);
  const rose = button.querySelector('.pano-rose');
  const text = button.querySelector('.pano-bearing');
  let shown = '';
  return {
    element: button,
    set(yaw) {
      rose.setAttribute('transform', `rotate(${(-yaw).toFixed(1)} 50 50)`);
      const label = `${cardinal(yaw)} ${Math.round(compassDegrees(yaw)) % 360}°`;
      if (label === shown) return;
      shown = label;
      text.textContent = label;
      button.setAttribute('aria-label', `You are looking ${cardinalName(yaw)}. Press to look north.`);
    },
  };
}

// --- The viewer -------------------------------------------------------------------------------

export class PanoViewer {
  /**
   * - `label`: what a screen reader calls the view. In a guessing game it must not give the place away
   * - `onLook(view)`: after each change of direction, and `onTick()`: at every eighth of a turn
   * - `onRenderer(name)`: when the way of drawing is chosen or has to change
   */
  constructor(container, { label = '360 degree view', onLook = null, onTick = null, onRenderer = null, renderer = null } = {}) {
    this.container = container;
    container.classList.add('pano');
    this.label = label;
    this.onLook = onLook;
    this.onTick = onTick;
    this.onRenderer = onRenderer;
    this.view = { yaw: 0, pitch: 0, fov: 85 };
    this.home = { ...this.view };
    this.speed = [0, 0];
    this.keys = new Set();
    this.pointers = new Map();
    this.glide = null;
    this.hotspots = [];
    this.isPaused = false;
    this.picture = null;
    this.sector = 0;
    this.wanted = renderer ?? new URLSearchParams(globalThis.location?.search ?? '').get('renderer');
    this.compass = createCompass(() => this.lookAt({ yaw: 0, pitch: 0 }));
    this.spots = document.createElement('div');
    this.spots.className = 'pano-spots';
    container.append(this.spots, this.compass.element);
    this.#start(this.wanted === 'canvas2d' ? 'canvas2d' : 'webgl');
    this.observer = new ResizeObserver(() => this.#resize());
    this.observer.observe(container);
    this.#resize();
    this.#listen();
  }

  get rendererName() {
    return this.renderer.name;
  }

  /** The widest picture that is worth giving to `setPicture`. */
  get bestWidth() {
    if (this.renderer.name !== 'webgl' || this.renderer.largest < 4096) return 2048;
    return (navigator.deviceMemory ?? 4) >= 4 && (navigator.hardwareConcurrency ?? 4) >= 4 ? 4096 : 2048;
  }

  #start(name) {
    const old = this.canvas;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'pano-canvas';
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute('role', 'application');
    this.canvas.setAttribute('aria-roledescription', '360 degree view');
    this.canvas.setAttribute('aria-label', `${this.label}. Use the arrow keys to look around and plus or minus to zoom.`);
    let next = null;
    if (name === 'webgl') {
      try {
        next = new GlRenderer(this.canvas);
      } catch {
        this.canvas = this.canvas.cloneNode(false); // A canvas that tried WebGL cannot be used for 2D.
      }
    }
    this.renderer?.dispose();
    this.renderer = next ?? new SoftRenderer(this.canvas);
    if (next) {
      const { canvas } = this;
      canvas.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        if (canvas === this.canvas && !this.isGone) this.#start('canvas2d');
      });
    }
    const hadFocus = old && old === document.activeElement;
    if (old) old.replaceWith(this.canvas);
    else this.container.prepend(this.canvas);
    this.container.dataset.renderer = this.renderer.name;
    if (this.width) this.#fit();
    if (this.picture) this.renderer.setPicture(this.picture);
    if (hadFocus) this.canvas.focus();
    this.#wake();
    this.onRenderer?.(this.renderer.name);
  }

  setLabel(label) {
    this.label = label;
    this.canvas.setAttribute('aria-label', `${label}. Use the arrow keys to look around and plus or minus to zoom.`);
  }

  /**
   * Shows a picture. `look` turns to a new direction at once; without it the view stays as it is. With
   * `look.isArriving` the view also settles in gently.
   */
  setPicture(picture, look = null) {
    this.picture = picture;
    this.renderer.setPicture(picture);
    if (look) {
      this.#stopGlide();
      this.speed = [0, 0];
      this.home = { yaw: look.yaw ?? 0, pitch: look.pitch ?? 0, fov: look.fov ?? 85 };
      // Upright screens are narrow, so they open a little wider to show enough of the place.
      if (this.height > this.width) this.home.fov = Math.min(MAX_FOV, this.home.fov + 12);
      Object.assign(this.view, this.home);
      // Arriving: the view settles in from a little further back.
      if (look.isArriving && !prefersCalm()) {
        this.view.fov = Math.min(MAX_FOV, this.home.fov + 14);
        void this.lookAt(this.home, { time: 1100 });
      }
      this.sector = Math.round(this.view.yaw / 45);
    }
    this.needsPicture = true;
    this.#wake();
  }

  /** Loads a 360° photo from this KidNet and shows it. */
  async setPhoto(url, options, look) {
    this.setPicture(await loadPhoto(url, options), look);
  }

  /** Buttons that stay on a spot in the picture. */
  setHotspots(list, onOpen) {
    this.spots.replaceChildren();
    this.hotspots = list.map((spot, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'pano-spot';
      button.setAttribute('aria-label', spot.title);
      const mark = document.createElement('i');
      mark.setAttribute('aria-hidden', 'true');
      const name = document.createElement('span');
      name.textContent = spot.title;
      button.append(mark, name);
      button.addEventListener('click', () => onOpen(spot, i));
      this.spots.append(button);
      return { spot, button, name, half: 0 };
    });
    this.#wake();
  }

  markHotspot(i, isFound) {
    this.hotspots[i]?.button.classList.toggle('is-found', isFound);
  }

  /** Where a direction is in the view, in CSS pixels. */
  project(yaw, pitch) {
    return projectDirection(yaw, pitch, this.view, this.width, this.height);
  }

  /** Turns to a direction. Resolves when it is there. */
  lookAt({ yaw = this.view.yaw, pitch = this.view.pitch, fov = this.view.fov }, { isInstant = prefersCalm(), time = null } = {}) {
    this.speed = [0, 0];
    this.#stopGlide();
    return new Promise((resolve) => {
      const from = { ...this.view };
      const turn = turnBetween(from.yaw, yaw);
      this.glide = {
        from, turn, goal: { yaw, pitch, fov }, pitch: clamp(pitch, -MAX_PITCH, MAX_PITCH), fov: clamp(fov, MIN_FOV, MAX_FOV),
        start: performance.now(), time: isInstant ? 1 : time ?? 420 + Math.abs(turn) * 5, done: resolve,
      };
      this.#wake();
    });
  }

  /**
   * Turns so that a spot in the picture lands `down` of the way from the top of the view to the bottom.
   * That keeps it in sight above a card that covers the lower part.
   */
  showSpot({ yaw, pitch }, down = 0.5) {
    const above = Math.atan(((0.5 - down) * this.height) / this.#focal) / DEG;
    return this.lookAt({ yaw, pitch: pitch - above });
  }

  goHome() {
    return this.lookAt(this.home);
  }

  /** Gives up a glide, but never leaves anybody waiting for its end. */
  #stopGlide() {
    const { glide } = this;
    this.glide = null;
    glide?.done();
  }

  /** One press of a zoom button. Quick presses add up. */
  stepZoom(factor) {
    const goal = this.glide?.goal ?? this.view;
    return this.lookAt({ ...goal, fov: clamp(goal.fov / factor, MIN_FOV, MAX_FOV) }, { time: 220 });
  }

  zoom(factor) {
    this.#stopGlide();
    this.view.fov = clamp(this.view.fov / factor, MIN_FOV, MAX_FOV);
    this.#wake();
  }

  pause(isPaused) {
    this.isPaused = isPaused;
    this.keys.clear();
    this.speed = [0, 0];
    if (!isPaused) this.#wake();
  }

  dispose() {
    this.isGone = true;
    this.observer.disconnect();
    this.renderer.dispose();
    this.container.replaceChildren();
  }

  // --- Moving -------------------------------------------------------------------------------------

  get #focal() {
    return Math.max(this.width, this.height) / 2 / Math.tan((this.view.fov * DEG) / 2);
  }

  #turn(yaw, pitch) {
    this.view.yaw = compassDegrees(this.view.yaw + yaw);
    this.view.pitch = clamp(this.view.pitch + pitch, -MAX_PITCH, MAX_PITCH);
  }

  #resize() {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (width === 0 || height === 0) return;
    this.width = width;
    this.height = height;
    this.#fit();
    this.#wake();
  }

  #fit() {
    const { width, height } = this;
    const sharpness = Math.min(globalThis.devicePixelRatio || 1, 2, Math.sqrt(3_200_000 / (width * height)));
    this.canvas.width = Math.round(width * sharpness);
    this.canvas.height = Math.round(height * sharpness);
  }

  #listen() {
    // Listening on the container keeps working when the canvas is swapped.
    const { container, pointers } = this;
    const isView = ({ target }) => target === this.canvas;
    container.addEventListener('pointerdown', (event) => {
      if (!isView(event) || (event.pointerType === 'mouse' && event.button !== 0)) return;
      this.canvas.setPointerCapture(event.pointerId);
      this.canvas.focus({ preventScroll: true });
      pointers.set(event.pointerId, [event.clientX, event.clientY, event.timeStamp]);
      this.#stopGlide();
      this.speed = [0, 0];
      container.classList.add('is-turning');
      this.#wake();
    });
    container.addEventListener('pointermove', (event) => {
      const last = pointers.get(event.pointerId);
      if (!last) return;
      const next = [event.clientX, event.clientY, event.timeStamp];
      if (pointers.size >= 2) {
        const other = [...pointers].find(([id]) => id !== event.pointerId)[1];
        const before = Math.hypot(last[0] - other[0], last[1] - other[1]);
        const after = Math.hypot(next[0] - other[0], next[1] - other[1]);
        if (before > 10 && after > 10) this.view.fov = clamp((this.view.fov * before) / after, MIN_FOV, MAX_FOV);
      }
      const share = 1 / pointers.size;
      const yaw = (-(next[0] - last[0]) / this.#focal / DEG) * share;
      const pitch = ((next[1] - last[1]) / this.#focal / DEG) * share;
      this.#turn(yaw, pitch);
      const time = Math.max(4, next[2] - last[2]);
      this.speed = [this.speed[0] * 0.5 + (yaw / time) * 0.5, this.speed[1] * 0.5 + (pitch / time) * 0.5];
      this.movedAt = event.timeStamp;
      pointers.set(event.pointerId, next);
      this.#wake();
    });
    const release = (event) => {
      if (!pointers.delete(event.pointerId)) return;
      if (pointers.size > 0) return;
      container.classList.remove('is-turning');
      if (prefersCalm() || event.timeStamp - (this.movedAt ?? 0) > 70) this.speed = [0, 0];
      this.#wake();
    };
    container.addEventListener('pointerup', release);
    container.addEventListener('pointercancel', release);
    container.addEventListener('wheel', (event) => {
      if (!isView(event) && !this.spots.contains(event.target)) return;
      event.preventDefault();
      this.zoom(Math.exp(-clamp(event.deltaY * (event.deltaMode === 1 ? 24 : 1), -120, 120) * 0.0022));
    }, { passive: false });
    container.addEventListener('keydown', (event) => {
      if (!isView(event) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.startsWith('Arrow')) this.keys.add(event.key);
      else if (event.key === '+' || event.key === '=') this.zoom(1.18);
      else if (event.key === '-' || event.key === '_') this.zoom(1 / 1.18);
      else if (event.key === 'Home') void this.goHome();
      else return;
      event.preventDefault();
      this.#wake();
    });
    container.addEventListener('keyup', (event) => this.keys.delete(event.key));
    container.addEventListener('focusout', () => this.keys.clear());
  }

  // --- Drawing ------------------------------------------------------------------------------------

  #wake() {
    if (this.frame || this.isGone) return;
    this.frame = requestAnimationFrame((now) => this.#step(now));
  }

  #step(now) {
    this.frame = 0;
    if (this.isPaused || !this.width) return;
    const time = Math.min(50, now - (this.lastStep ?? now - 16));
    this.lastStep = now;
    let isMoving = this.pointers.size > 0;
    if (this.glide) {
      const { from, turn, pitch, fov, start, time: total, done } = this.glide;
      const t = clamp((now - start) / total, 0, 1);
      const eased = t * t * (3 - 2 * t);
      this.view.yaw = compassDegrees(from.yaw + turn * eased);
      this.view.pitch = from.pitch + (pitch - from.pitch) * eased;
      this.view.fov = from.fov + (fov - from.fov) * eased;
      isMoving = true;
      if (t === 1) {
        this.glide = null;
        done();
      }
    } else if (this.keys.size > 0) {
      const pace = (this.view.fov / 85) * time * 0.075;
      const way = (more, less) => Number(this.keys.has(more)) - Number(this.keys.has(less));
      this.#turn(way('ArrowRight', 'ArrowLeft') * pace, way('ArrowUp', 'ArrowDown') * pace);
      isMoving = true;
    } else if (this.pointers.size === 0 && Math.hypot(...this.speed) > 0.002) {
      this.#turn(this.speed[0] * time, this.speed[1] * time);
      const slower = 0.95 ** (time / 16);
      this.speed = this.speed.map((part) => part * slower);
      isMoving = true;
    }

    const { yaw, pitch, fov } = this.view;
    const seen = `${yaw} ${pitch} ${fov} ${this.width} ${this.height}`;
    const hasMoved = seen !== this.seen;
    this.seen = seen;
    const isFinished = !this.picture || this.renderer.draw(this.view, hasMoved && !this.needsPicture);
    this.needsPicture = false;
    this.#place();
    if (hasMoved) {
      this.compass.set(yaw);
      const sector = Math.round(yaw / 45) % 8;
      if (sector !== this.sector) {
        this.sector = sector;
        this.onTick?.(sector);
      }
      this.onLook?.(this.view);
    }
    if (isMoving || !isFinished) this.#wake();
    else this.lastStep = undefined;
  }

  #place() {
    const names = [];
    for (const hotspot of this.hotspots) {
      const { spot, button, name } = hotspot;
      const { x, y, visible } = this.project(spot.yaw, spot.pitch);
      button.classList.toggle('is-away', !visible);
      if (!visible) continue;
      button.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      hotspot.half ||= name.offsetWidth / 2;
      const { half } = hotspot;
      // A name stays inside the view, and moves above its spot when another name is already below it.
      const middle = clamp(x, half + 4, Math.max(half + 4, this.width - half - 4));
      const isFree = (top) => !names.some(([left, right, high]) => left < middle + half && right > middle - half && Math.abs(high - top) < 28);
      const isAbove = !isFree(y + 21) && isFree(y - 49);
      names.push([middle - half, middle + half, isAbove ? y - 49 : y + 21]);
      button.classList.toggle('is-above', isAbove);
      name.style.translate = `${(middle - x).toFixed(1)}px`;
    }
  }
}
