/**
 * KidNet's own small 3D engine: a scene of shapes, a camera, sun and sky, shadows, particles and
 * picking. It draws with WebGL 2 or 1, and with Canvas 2D when a browser has neither.
 */
import { plane, setDetail } from './geometry.js';
import { SPRITE_FLOATS, createGlRenderer } from './gl3d.js';
import { clamp, damp, dampAngle, mat4, quat, rgb, v3 } from './math3d.js';
import { createSoftRenderer } from './soft3d.js';
import { texture } from './textures.js';

export * from './geometry.js';
export * from './math3d.js';
export { customTexture, texture } from './textures.js';

const MAX_SPRITES = 3000;
const SPRITE_KINDS = { glow: 0, ball: 1, sparkle: 2, ring: 3, puff: 4, beam: 5, confetti: 6 };
const SPRITE_CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
const CONTEXT_PATIENCE_MS = 3000;

// --- Things in the scene -------------------------------------------------------------

/** `power` above 1 makes a colour glow brighter than white paper. */
export const glow = (color, power = 1) => v3.scale(rgb(color), power);

/**
 * How a surface looks. `map` is the name of a texture or a texture. `mirror` reflects the sky,
 * `rim` lights the outline, `edge` makes clear things solid at their outline, like glass.
 */
export function material({ color = '#ffffff', map = null, uv = [1, 1, 0, 0], emissive = [0, 0, 0], ...look } = {}) {
  return {
    alpha: 1, shine: 0.15, gloss: 32, rim: 0.12, mirror: 0, toon: 0, edge: 0, ripple: 0,
    isUnlit: false, isAdditive: false, isDoubleSided: false, isFogFree: false, castsShadow: true,
    ...look,
    isReady: true,
    color: rgb(color),
    map: typeof map === 'string' ? texture(map) : map,
    uv: [...uv, 0, 0].slice(0, 4),
    emissive: rgb(emissive),
  };
}

/** Something with a place in the world, and perhaps a shape. Children move with it. */
export class Node {
  constructor(geometry = null, look = null, { pos = [0, 0, 0], rot = null, scale = 1, ...rest } = {}) {
    this.geometry = geometry;
    this.material = look && (look.isReady ? look : material(look));
    this.pos = [...pos];
    this.rot = rot === null ? quat.none() : rot.length === 4 ? rot : quat.euler(...rot);
    this.scale = scale;
    this.isVisible = true;
    this.children = [];
    this.parent = null;
    this.matrix = mat4.identity();
    Object.assign(this, rest);
  }

  add(...nodes) {
    for (const node of nodes.flat()) {
      node.parent?.remove(node);
      node.parent = this;
      this.children.push(node);
    }
    return nodes.length === 1 ? nodes[0] : this;
  }

  remove(node) {
    this.children = this.children.filter((child) => child !== node);
    node.parent = null;
  }

  /** Adds a shape inside this one. */
  mesh(geometry, look, place) {
    return this.add(new Node(geometry, look, place));
  }

  group(place) {
    return this.add(new Node(null, null, place));
  }

  turn(x, y, z) {
    this.rot = quat.euler(x, y, z);
    return this;
  }

  refresh() {
    const size = typeof this.scale === 'number' ? [this.scale, this.scale, this.scale] : this.scale;
    mat4.compose(this.pos, this.rot, size, this.matrix);
    if (this.parent) mat4.mul(this.parent.matrix, Float32Array.from(this.matrix), this.matrix);
  }

  /** Where a point of this node is in the world, right now. */
  toWorld(point = [0, 0, 0]) {
    this.parent?.toWorld();
    this.refresh();
    return mat4.point(this.matrix, point);
  }
}

/** A soft dark patch, for showing how high something is above the ground. */
export const blob = (radius, alpha = 0.45) =>
  new Node(plane(radius * 2, radius * 2), { color: '#0a1020', map: 'shadow', alpha, isUnlit: true, castsShadow: false, shine: 0, rim: 0 });

const DAY = {
  top: '#2f8fe8', horizon: '#cfeeff', ground: '#8fc7e8', sunColor: '#fff3c9', sunDirection: [0.45, 0.72, 0.35],
  sunGlow: 1, sunDisc: 1, clouds: 0.5, cloudColor: '#ffffff', hasCloudsBelow: false, stars: 0, nebula: ['#7a2fd0', '#1f7bd8'], nebulaAmount: 0,
  // Light, not colour: these say how bright the world is.
  sunLight: [2.5, 2.3, 1.95], skyLight: [0.62, 0.78, 1.02], groundLight: [0.42, 0.4, 0.34], fog: 0.006, exposure: 0.66,
};

// --- The world -----------------------------------------------------------------------

/**
 * Fills `stage` with a live 3D picture. Add `?renderer=canvas2d` or `?renderer=webgl` to the
 * address to choose how it is drawn.
 */
export function createWorld(stage, { label }) {
  const surface = document.createElement('div');
  surface.className = 'kn-surface';
  surface.setAttribute('role', 'img');
  surface.setAttribute('aria-label', label);
  stage.prepend(surface);

  const wanted = new URLSearchParams(location.search).get('renderer');
  let canvas;
  let renderer;

  function useCanvas(create) {
    const next = document.createElement('canvas');
    const made = create(next);
    canvas?.remove();
    canvas = next;
    renderer = made;
    surface.append(canvas);
    surface.dataset.renderer = made.kind;
    setDetail(made.kind === 'canvas2d' ? 0.6 : 1);
  }

  function useWebGl() {
    useCanvas((next) => {
      const made = createGlRenderer(next);
      let giveUp;
      next.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        giveUp = setTimeout(() => {
          useCanvas(createSoftRenderer);
          fit();
        }, CONTEXT_PATIENCE_MS);
      });
      next.addEventListener('webglcontextrestored', () => {
        clearTimeout(giveUp);
        try {
          renderer = createGlRenderer(next);
        } catch {
          useCanvas(createSoftRenderer);
        }
        fit();
      });
      return made;
    });
  }

  try {
    if (wanted === 'canvas2d') throw new Error('Canvas 2D was asked for');
    useWebGl();
  } catch {
    useCanvas(createSoftRenderer);
  }

  // --- Size and speed ---

  let quality = 1;
  let [slowFrames, frameTime] = [0, 16];
  function fit() {
    const box = surface.getBoundingClientRect();
    const ratio = Math.min(devicePixelRatio || 1, renderer.kind === 'canvas2d' ? 1 : 2) * quality;
    renderer.resize(Math.max(2, Math.round(box.width * ratio)), Math.max(2, Math.round(box.height * ratio)));
  }
  new ResizeObserver(fit).observe(surface);
  fit();

  /** Gives slower devices fewer pixels, so that games stay smooth. */
  function watchSpeed(seconds) {
    frameTime += (seconds * 1000 - frameTime) * 0.06;
    if (renderer.kind === 'canvas2d') {
      if (++slowFrames % 40 === 0) renderer.tune(frameTime > 36 ? 0.8 : frameTime < 22 ? 1.12 : 1);
      return;
    }
    slowFrames = frameTime > 27 ? slowFrames + 1 : 0;
    if (slowFrames > 50 && quality > 0.5) {
      quality *= 0.8;
      slowFrames = 0;
      fit();
    }
  }

  // --- State ---

  const world = {
    surface,
    root: new Node(),
    camera: { pos: [0, 6, 10], target: [0, 0, 0], up: [0, 1, 0], fov: 0.9, near: 0.1, far: 400 },
    sky: { ...DAY },
    /** Lamps: `{ pos, color, range }`, with colours as light. The eight nearest are used. */
    lights: [],
    /** The part of the world with sharp shadows. */
    shadow: { center: [0, 0, 0], radius: 14, strength: 0.85 },
    time: 0,
    get isSoftware() {
      return renderer.kind === 'canvas2d';
    },
    get aspect() {
      return canvas.width / canvas.height;
    },
    setSky: (look) => (world.sky = { ...DAY, ...look }),
    mesh: (...args) => world.root.mesh(...args),
    group: (place) => world.root.group(place),
    /** Empties the world for the next level. */
    clear() {
      const forget = (node) => {
        if (node.geometry) renderer.forget(node.geometry);
        node.children.forEach(forget);
      };
      forget(world.root);
      world.root = new Node();
      world.lights = [];
      particles.length = 0;
    },
    sprite,
    burst,
    shake: (amount) => (shaking = Math.max(shaking, amount)),
    ray,
    pick,
    project,
    render,
    /** Calls `step(seconds)` before each frame is drawn. */
    run(step) {
      let last = 0;
      const frame = (now) => {
        const seconds = (now - last) / 1000;
        last = now;
        // After a pause, carry on as if no time had passed.
        if (seconds < 0.5) watchSpeed(seconds);
        const small = Math.min(0.05, seconds);
        step(small);
        render(small);
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    },
  };

  // --- Sprites and particles ---

  const particles = [];
  const spriteVertices = new Float32Array(MAX_SPRITES * 6 * SPRITE_FLOATS);
  let sprites = [];
  let shaking = 0;

  /** Draws a flat, bright mark for one frame. A `beam` reaches from `pos` to `to`. */
  function sprite({ pos, to = null, size = 0.3, color = '#ffffff', alpha = 1, kind = 'glow', spin = 0 }) {
    if (sprites.length < MAX_SPRITES) sprites.push({ pos, to, size, color: rgb(color), alpha, kind: SPRITE_KINDS[kind], spin });
  }

  /** Throws a handful of particles into the air. */
  function burst({
    pos, count = 16, colors = ['#ffffff'], speed = 3, up = 0, spread = 0, size = 0.18, life = 0.9,
    gravity = 6, drag = 1.2, kind = 'glow', direction = null, cone = 1,
  }) {
    const total = Math.min(world.isSoftware ? Math.ceil(count / 2) : count, 1500 - particles.length);
    for (let i = 0; i < total; i++) {
      const angle = Math.random() * Math.PI * 2;
      const height = Math.random() * 2 - 1;
      const flat = Math.sqrt(1 - height * height);
      let way = [Math.cos(angle) * flat, height, Math.sin(angle) * flat];
      if (direction) way = v3.unit(v3.along(direction, way, cone));
      const fast = speed * (0.35 + Math.random() * 0.65);
      const lasts = life * (0.6 + Math.random() * 0.4);
      particles.push({
        pos: v3.along(pos, way, spread * Math.random()),
        velocity: v3.add(v3.scale(way, fast), [0, up, 0]),
        color: rgb(colors[i % colors.length]), size: size * (0.6 + Math.random() * 0.8),
        left: lasts, life: lasts, gravity, drag, kind, spin: Math.random() * 6, spinning: (Math.random() - 0.5) * 8,
      });
    }
  }

  function moveParticles(seconds) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const bit = particles[i];
      bit.left -= seconds;
      if (bit.left <= 0) {
        particles[i] = particles.at(-1);
        particles.pop();
        continue;
      }
      const slow = Math.exp(-bit.drag * seconds);
      bit.velocity = [bit.velocity[0] * slow, bit.velocity[1] * slow - bit.gravity * seconds, bit.velocity[2] * slow];
      bit.pos = v3.along(bit.pos, bit.velocity, seconds);
      bit.spin += bit.spinning * seconds;
      const age = bit.left / bit.life;
      const grow = bit.kind === 'puff' ? 1.8 - age * 0.9 : 0.35 + age * 0.65;
      sprite({ ...bit, size: bit.size * grow, alpha: Math.min(1, age * 2.2) });
    }
  }

  function layOutSprites(view, eye) {
    const right = [view[0], view[4], view[8]];
    const over = [view[1], view[5], view[9]];
    // Solid marks first, so that light shines on top of them.
    const isLight = (kind) => kind === 0 || kind === 2 || kind === 3 || kind === 5;
    sprites.sort((a, b) => isLight(a.kind) - isLight(b.kind));
    let at = 0;
    for (const { pos, to, size, color, alpha, kind, spin } of sprites) {
      let sideways;
      let upwards;
      let middle = pos;
      if (to) {
        const along = v3.scale(v3.sub(to, pos), 0.5);
        middle = v3.add(pos, along);
        upwards = along;
        sideways = v3.scale(v3.unit(v3.cross(along, v3.sub(middle, eye))), size);
      } else {
        const [c, s] = [Math.cos(spin) * size, Math.sin(spin) * size];
        sideways = [0, 1, 2].map((i) => right[i] * c + over[i] * s);
        upwards = [0, 1, 2].map((i) => over[i] * c - right[i] * s);
      }
      for (const [x, y] of SPRITE_CORNERS) {
        for (let i = 0; i < 3; i++) spriteVertices[at++] = middle[i] + sideways[i] * x + upwards[i] * y;
        spriteVertices[at++] = x;
        spriteVertices[at++] = y;
        spriteVertices[at++] = color[0];
        spriteVertices[at++] = color[1];
        spriteVertices[at++] = color[2];
        spriteVertices[at++] = alpha;
        spriteVertices[at++] = kind;
      }
    }
  }

  // --- Looking ---

  let seen = { view: mat4.identity(), unview: mat4.identity(), eye: [0, 0, 0], zoom: 1 };

  function look(jolt = [0, 0, 0]) {
    const { camera } = world;
    // Tall, narrow screens see a little more, so that nothing is lost at the sides.
    const half = Math.tan(camera.fov / 2) * Math.max(1, Math.min(2.1, 1.25 / world.aspect));
    const eye = v3.add(camera.pos, jolt);
    const lens = mat4.perspective(Math.atan(half) * 2, world.aspect, camera.near, camera.far);
    const facing = mat4.look(eye, v3.add(camera.target, jolt), camera.up);
    const view = mat4.mul(lens, facing);
    seen = { view, facing, unview: mat4.invert(view), eye, zoom: 1 / half };
  }

  /** The line from the camera through a point of the page, such as a pointer event's. */
  function ray({ clientX, clientY }) {
    const box = surface.getBoundingClientRect();
    const x = ((clientX - box.left) / box.width) * 2 - 1;
    const y = 1 - ((clientY - box.top) / box.height) * 2;
    const [ax, ay, az, aw] = mat4.clip(seen.unview, [x, y, 1]);
    return { from: seen.eye, way: v3.unit(v3.sub([ax / aw, ay / aw, az / aw], seen.eye)) };
  }

  /** Where a point of the world is on the page, relative to the picture: `[x, y, distance]`. */
  function project(point) {
    const [x, y, , w] = mat4.clip(seen.view, point);
    const box = surface.getBoundingClientRect();
    return [(x / w * 0.5 + 0.5) * box.width, (0.5 - y / w * 0.5) * box.height, w];
  }

  /** The nearest of `nodes`, or of what is inside them, under a pointer event or on a ray. */
  function pick(where, nodes) {
    const line = where.way ? where : ray(where);
    let best = null;
    const visit = (node, owner) => {
      if (!node.isVisible) return;
      if (node.geometry) {
        const hit = hitShape(line, node);
        if (hit && (!best || hit.distance < best.distance)) best = { ...hit, node: owner, part: node };
      }
      for (const child of node.children) visit(child, owner);
    };
    for (const node of nodes) visit(node, node);
    return best;
  }

  // --- Drawing ---

  function render(seconds) {
    world.time += seconds;
    shaking = Math.max(0, shaking - seconds * 1.6);
    const jolt = shaking > 0 ? [0, 0, 0].map(() => (Math.random() - 0.5) * shaking * 0.5) : undefined;
    look(jolt);
    moveParticles(seconds);

    const { sky, shadow } = world;
    const sun = v3.unit(sky.sunDirection);
    const shadowMatrix = mat4.mul(
      mat4.ortho(shadow.radius, 0.1, shadow.radius * 6),
      mat4.look(v3.along(steady(shadow.center, shadow.radius / 60), sun, shadow.radius * 3), steady(shadow.center, shadow.radius / 60), [0, 1, 0]),
    );
    const [solid, clear, casters] = [[], [], []];
    const visit = (node) => {
      if (!node.isVisible) return;
      node.refresh();
      const { geometry, material: surfaceLook, matrix } = node;
      if (geometry && geometry.data.count > 0 && surfaceLook.alpha > 0.002) {
        const { center, radius } = geometry.data;
        const middle = mat4.point(matrix, center);
        const reach = radius * Math.max(v3.length([matrix[0], matrix[1], matrix[2]]), v3.length([matrix[4], matrix[5], matrix[6]]), v3.length([matrix[8], matrix[9], matrix[10]]));
        const item = { geometry, material: surfaceLook, matrix, turn: turnOf(matrix), far: v3.distance(middle, seen.eye) };
        const isClear = surfaceLook.alpha < 1 || surfaceLook.isAdditive || surfaceLook.map?.isSmoothEdged;
        if (isInView(middle, reach)) (isClear ? clear : solid).push(item);
        if (!isClear && surfaceLook.castsShadow && v3.distance(middle, shadow.center) < shadow.radius * 1.6 + reach) casters.push(item);
      }
      node.children.forEach(visit);
    };
    visit(world.root);
    // Nearest first saves work, and farthest first is right for clear things.
    solid.sort((a, b) => a.far - b.far);
    clear.sort((a, b) => b.far - a.far);

    const lights = world.lights.length <= 8 ? world.lights : [...world.lights]
      .sort((a, b) => v3.distance(a.pos, world.camera.target) - v3.distance(b.pos, world.camera.target)).slice(0, 8);
    if (!world.isSoftware) layOutSprites(seen.facing, seen.eye);
    renderer.render({
      ...seen, solid, clear, casters, lights, sun, sky, time: world.time,
      sunLight: sky.sunLight, skyLight: sky.skyLight, groundLight: sky.groundLight, fog: sky.fog, exposure: sky.exposure,
      shadow: shadow.strength > 0 ? { matrix: shadowMatrix, strength: shadow.strength } : null,
      sprites, spriteVertices, spriteCount: sprites.length,
    });
    sprites = [];
  }

  function isInView(point, radius) {
    const [x, y, , w] = mat4.clip(seen.view, point);
    const slack = radius * seen.zoom * 1.5;
    return w > -radius && Math.abs(x) < w + slack / Math.min(1, world.aspect) + radius && Math.abs(y) < w + slack + radius;
  }

  return world;
}

const steady = (point, step) => point.map((part) => Math.round(part / step) * step);

/** Turns normals the right way, even for shapes stretched in one direction. */
function turnOf(m) {
  return new Float32Array([
    m[5] * m[10] - m[6] * m[9], m[6] * m[8] - m[4] * m[10], m[4] * m[9] - m[5] * m[8],
    m[9] * m[2] - m[10] * m[1], m[10] * m[0] - m[8] * m[2], m[8] * m[1] - m[9] * m[0],
    m[1] * m[6] - m[2] * m[5], m[2] * m[4] - m[0] * m[6], m[0] * m[5] - m[1] * m[4],
  ]);
}

function hitShape({ from, way }, node) {
  node.toWorld();
  const back = mat4.invert(node.matrix);
  const start = mat4.point(back, from);
  const step = mat4.direction(back, way);
  const { center, radius, positions, indices } = node.geometry.data;
  const to = v3.sub(center, start);
  const along = v3.dot(to, step) / v3.dot(step, step);
  if (v3.distance(v3.scale(step, along), to) > radius) return null;
  let distance = Infinity;
  let normal = null;
  const corner = (i) => {
    const at = indices[i] * 3;
    return [positions[at], positions[at + 1], positions[at + 2]];
  };
  for (let i = 0; i < indices.length; i += 3) {
    const a = corner(i);
    const [ab, ac] = [v3.sub(corner(i + 1), a), v3.sub(corner(i + 2), a)];
    const p = v3.cross(step, ac);
    const size = v3.dot(ab, p);
    if (size < 1e-10) continue;
    const t = v3.sub(start, a);
    const u = v3.dot(t, p) / size;
    if (u < 0 || u > 1) continue;
    const q = v3.cross(t, ab);
    const v = v3.dot(step, q) / size;
    if (v < 0 || u + v > 1) continue;
    const reach = v3.dot(ac, q) / size;
    if (reach > 1e-4 && reach < distance) {
      distance = reach;
      normal = v3.cross(ab, ac);
    }
  }
  if (!normal) return null;
  return { distance, point: v3.along(from, way, distance), normal: v3.unit(mat4.direction(node.matrix, normal)) };
}

/** Where a ray meets a flat surface through `point`, or `null`. */
export function hitPlane({ from, way }, point, normal) {
  const slope = v3.dot(way, normal);
  if (Math.abs(slope) < 1e-6) return null;
  const distance = v3.dot(v3.sub(point, from), normal) / slope;
  return distance > 0 ? v3.along(from, way, distance) : null;
}

// --- Cameras -------------------------------------------------------------------------

/** A camera that circles `target`. Drag to turn it, and pinch or scroll to come closer. */
export function createOrbit(world, {
  target = [0, 0, 0], distance = 12, yaw = 0.6, pitch = 0.5, nearest = 4, farthest = 30, lowest = -0.2, highest = 1.45,
  canDrag = () => true, smoothing = 9,
} = {}) {
  const orbit = { target: [...target], distance, yaw, pitch, isDragging: false };
  const now = { target: [...target], distance, yaw, pitch };
  const fingers = new Map();
  let pinch = 0;

  const { surface } = world;
  surface.addEventListener('pointerdown', (event) => {
    if (!canDrag(event)) return;
    fingers.set(event.pointerId, [event.clientX, event.clientY]);
    pinch = 0;
  });
  addEventListener('pointermove', (event) => {
    const last = fingers.get(event.pointerId);
    if (!last) return;
    const [dx, dy] = [event.clientX - last[0], event.clientY - last[1]];
    fingers.set(event.pointerId, [event.clientX, event.clientY]);
    if (fingers.size === 1) {
      orbit.isDragging = true;
      orbit.yaw -= dx * 0.008;
      orbit.pitch = clamp(orbit.pitch + dy * 0.006, lowest, highest);
    } else {
      const [a, b] = [...fingers.values()];
      const apart = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch > 0) orbit.distance = clamp((orbit.distance * pinch) / apart, nearest, farthest);
      pinch = apart;
    }
  });
  for (const type of ['pointerup', 'pointercancel']) {
    addEventListener(type, (event) => {
      fingers.delete(event.pointerId);
      pinch = 0;
      if (fingers.size === 0) orbit.isDragging = false;
    });
  }
  surface.addEventListener('wheel', (event) => {
    event.preventDefault();
    orbit.distance = clamp(orbit.distance * (1 + clamp(event.deltaY, -200, 200) * 0.0012), nearest, farthest);
  }, { passive: false });

  orbit.nudge = (turn, tilt = 0) => {
    orbit.yaw += turn;
    orbit.pitch = clamp(orbit.pitch + tilt, lowest, highest);
  };
  /** Jumps straight to where it was heading. */
  orbit.settle = () => Object.assign(now, { target: [...orbit.target], distance: orbit.distance, yaw: orbit.yaw, pitch: orbit.pitch });
  orbit.update = (seconds) => {
    now.yaw = dampAngle(now.yaw, orbit.yaw, smoothing, seconds);
    now.pitch = damp(now.pitch, orbit.pitch, smoothing, seconds);
    now.distance = damp(now.distance, orbit.distance, smoothing, seconds);
    now.target = v3.damp(now.target, orbit.target, smoothing, seconds);
    const flat = Math.cos(now.pitch) * now.distance;
    world.camera.target = now.target;
    world.camera.pos = v3.add(now.target, [Math.sin(now.yaw) * flat, Math.sin(now.pitch) * now.distance, Math.cos(now.yaw) * flat]);
  };
  return orbit;
}
