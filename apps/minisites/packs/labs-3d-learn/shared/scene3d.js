import { compose, identity, multiply, rgb } from './math3d.js';

/** One thing in the scene, with a place, a turn, a size and children that move with it. */
export class Node {
  constructor({ position = [0, 0, 0], rotation = [0, 0, 0], size = 1, name = '', visible = true, order = 0 } = {}) {
    this.position = position;
    this.rotation = rotation;
    this.size = size;
    this.name = name;
    this.visible = visible;
    /** See-through things with a higher order are drawn later. Floors and skies use minus numbers. */
    this.order = order;
    /** Set this to place the node with a whole matrix instead. */
    this.matrix = null;
    this.world = identity();
    this.children = [];
    this.parent = null;
    /** Always turned towards the camera, like a glow. */
    this.facesCamera = false;
    /** What a tap on this node, or on anything inside it, means. */
    this.tap = null;
    this.isPickable = true;
  }

  add(...nodes) {
    for (const node of nodes.flat()) {
      node.parent?.remove(node);
      node.parent = this;
      this.children.push(node);
    }
    return this;
  }

  remove(node) {
    this.children = this.children.filter((child) => child !== node);
    node.parent = null;
  }

  clear() {
    for (const child of this.children) child.parent = null;
    this.children = [];
  }

  /** The middle of this node in the scene. */
  get place() {
    return [this.world[12], this.world[13], this.world[14]];
  }

  /** The nearest `tap` on the way up from here. */
  get target() {
    return this.tap ?? this.parent?.target ?? null;
  }

  update(parentWorld, camera) {
    const local = this.matrix ?? compose(this.position, this.rotation, this.size);
    if (parentWorld) multiply(parentWorld, local, this.world);
    else this.world.set(local);
    if (this.facesCamera && camera) {
      const grown = parentWorld ? Math.hypot(parentWorld[0], parentWorld[1], parentWorld[2]) : 1;
      const s = (typeof this.size === 'number' ? this.size : this.size[0]) * grown;
      const { right, up, back } = camera;
      this.world.set([
        right[0] * s, right[1] * s, right[2] * s, 0,
        up[0] * s, up[1] * s, up[2] * s, 0,
        back[0] * s, back[1] * s, back[2] * s, 0,
      ]);
    }
    for (const child of this.children) if (child.visible) child.update(this.world, camera);
  }
}

/** How a surface looks. Colors are `#rrggbb` or `[r, g, b]`. */
export function material(options = {}) {
  const {
    color = '#ffffff', map = null, opacity = 1, rough = 0.65, shine = 1, rim = 0.12, rimColor = '#bcd8ff',
    emissive = '#000000', glow = 1, unlit = false, effect = 'none', doubleSided = false, additive = false,
    bump = 0, clip = 0, sway = null, shift = [0, 0], casts = true, receives = true, depthWrite = null, fog = true,
  } = options;
  return {
    color: rgb(color), map, opacity, rough, shine, rim, rimColor: rgb(rimColor),
    emissive: rgb(emissive).map((part) => part * glow), unlit, effect, doubleSided, additive,
    bump, clip, sway, shift, casts, receives, depthWrite, fog,
  };
}

export const isClear = (mat) =>
  mat.opacity < 1 || mat.additive || mat.effect === 'glass' || mat.effect === 'air' || mat.effect === 'water' || mat.isClear === true;

export class Mesh extends Node {
  constructor(geometry, look = {}, options = {}) {
    super(options);
    this.geometry = geometry;
    this.material = look.rimColor instanceof Array ? look : material(look);
    this.kind = 'mesh';
  }
}

/** Stars, sparks, rain and snow. Each point is `{ at, color, size, phase, opacity }`. */
export class Points extends Node {
  constructor(points, { soft = 1, twinkle = 0, attenuate = true, additive = true, opacity = 1, ...options } = {}) {
    super(options);
    this.kind = 'points';
    this.isPickable = false;
    Object.assign(this, { soft, twinkle, attenuate, additive, opacity });
    this.version = 0;
    this.set(points);
  }

  set(points) {
    const count = points.length;
    this.count = count;
    this.positions = new Float32Array(count * 3);
    this.colors = new Float32Array(count * 3);
    this.details = new Float32Array(count * 3);
    points.forEach(({ at, color = '#ffffff', size = 1, phase = i01(points, at), opacity = 1 }, i) => {
      this.positions.set(at, i * 3);
      this.colors.set(rgb(color), i * 3);
      this.details.set([size, phase, opacity], i * 3);
    });
    this.version++;
  }

  /** Call after changing `positions`, `colors` or `details` in place. */
  touch() {
    this.version++;
  }
}
const i01 = (_, at) => Math.abs(Math.sin(at[0] * 12.9 + at[1] * 78.2 + at[2] * 37.7) * 43758.5) % 1;

/** Lines that stay the same width on screen. Each is `{ from, to, color, opacity }`. */
export class Lines extends Node {
  constructor(lines, { width = 2, soft = 0, additive = false, opacity = 1, depthTest = true, ...options } = {}) {
    super(options);
    this.kind = 'lines';
    this.isPickable = false;
    Object.assign(this, { width, soft, additive, opacity, depthTest });
    this.version = 0;
    this.set(lines);
  }

  set(lines) {
    this.lines = lines.map(({ from, to, color = '#ffffff', opacity = 1 }) => ({ from, to, color: rgb(color), opacity }));
    this.version++;
  }
}

/** Joins a list of points into lines. */
export const path = (points, look = {}, isClosed = false) =>
  points.slice(isClosed ? 0 : 1).map((to, i) => ({ from: isClosed ? points.at(i - 1) : points[i], to, ...look }));
