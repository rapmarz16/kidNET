/** Procedural shapes. Every shape is a `Geometry`, which can be moved, painted and merged with others. */
import { mat4, quat, rgb, seeded, v3 } from './math3d.js';

const TAU = Math.PI * 2;
/** Curved shapes use fewer triangles when there is no graphics card to draw them. */
let detail = 1;
export const setDetail = (value) => (detail = value);
const segments = (count, least = 5) => Math.max(least, Math.round(count * detail));

export class Geometry {
  positions = [];
  normals = [];
  uvs = [];
  colors = [];
  indices = [];

  vertex(position, normal, uv = [0, 0], color = [1, 1, 1]) {
    this.positions.push(...position);
    this.normals.push(...normal);
    this.uvs.push(...uv);
    this.colors.push(...color);
    return this.positions.length / 3 - 1;
  }

  /** A flat face from points in anticlockwise order, seen from outside. */
  face(points, color = [1, 1, 1], uvs = null) {
    const normal = v3.unit(v3.cross(v3.sub(points[1], points[0]), v3.sub(points[2], points[0])));
    const first = points.map((point, i) => this.vertex(point, normal, uvs?.[i] ?? flatUv(point, normal), color))[0];
    for (let i = 2; i < points.length; i++) this.indices.push(first, first + i - 1, first + i);
    return this;
  }

  get count() {
    return this.positions.length / 3;
  }

  /** Adds another shape, optionally placed and tinted. */
  add(other, { pos = [0, 0, 0], rot = null, scale = 1, color = null } = {}) {
    const turn = rot === null ? quat.none() : rot.length === 4 ? rot : quat.euler(...rot);
    const size = typeof scale === 'number' ? [scale, scale, scale] : scale;
    const matrix = mat4.compose(pos, turn, size);
    const base = this.count;
    const tint = color === null ? null : rgb(color);
    for (let i = 0; i < other.count; i++) {
      const at = i * 3;
      this.positions.push(...mat4.point(matrix, other.positions.slice(at, at + 3)));
      const normal = other.normals.slice(at, at + 3).map((part, axis) => part / size[axis]);
      this.normals.push(...v3.unit(quat.turn(turn, normal)));
      this.uvs.push(other.uvs[i * 2], other.uvs[i * 2 + 1]);
      for (let part = 0; part < 3; part++) this.colors.push(other.colors[at + part] * (tint?.[part] ?? 1));
    }
    const isInsideOut = size[0] * size[1] * size[2] < 0;
    for (let i = 0; i < other.indices.length; i += 3) {
      const [a, b, c] = [other.indices[i], other.indices[i + 1], other.indices[i + 2]];
      this.indices.push(base + a, base + (isInsideOut ? c : b), base + (isInsideOut ? b : c));
    }
    return this;
  }

  /** A moved copy. */
  at(pos, rot = null, scale = 1) {
    return new Geometry().add(this, { pos, rot, scale });
  }

  paint(color) {
    const tint = rgb(color);
    for (let i = 0; i < this.colors.length; i++) this.colors[i] = tint[i % 3];
    return this;
  }

  /** Paints every corner with `pick(position, normal)`. */
  paintBy(pick) {
    for (let i = 0; i < this.positions.length; i += 3) {
      const color = rgb(pick(this.positions.slice(i, i + 3), this.normals.slice(i, i + 3)));
      for (let part = 0; part < 3; part++) this.colors[i + part] = color[part];
    }
    return this;
  }

  /** Moves every point with `move(position)`, then works the shading out again. */
  warp(move) {
    const known = new Map();
    for (let i = 0; i < this.positions.length; i += 3) {
      const point = this.positions.slice(i, i + 3);
      // Corners that share a point must stay together, even when `move` is random.
      const key = point.map((part) => Math.round(part * 1000)).join();
      const moved = known.get(key) ?? move(point);
      known.set(key, moved);
      for (let part = 0; part < 3; part++) this.positions[i + part] = moved[part];
    }
    return this.shade();
  }

  /** Smooth shading, from the faces that share each corner's position. */
  shade() {
    const sums = new Map();
    const key = (i) => [0, 1, 2].map((part) => Math.round(this.positions[i * 3 + part] * 1000)).join();
    for (let i = 0; i < this.indices.length; i += 3) {
      const corners = this.indices.slice(i, i + 3);
      const [a, b, c] = corners.map((corner) => this.positions.slice(corner * 3, corner * 3 + 3));
      const normal = v3.cross(v3.sub(b, a), v3.sub(c, a));
      for (const corner of corners) {
        const known = sums.get(key(corner));
        if (known) for (let part = 0; part < 3; part++) known[part] += normal[part];
        else sums.set(key(corner), [...normal]);
      }
    }
    for (let i = 0; i < this.count; i++) {
      const normal = v3.unit(sums.get(key(i)) ?? [0, 1, 0]);
      for (let part = 0; part < 3; part++) this.normals[i * 3 + part] = normal[part];
    }
    return this;
  }

  /** Crisp facets, for stones, crystals and folded paper. */
  facet() {
    const flat = new Geometry();
    for (let i = 0; i < this.indices.length; i += 3) {
      const corners = this.indices.slice(i, i + 3);
      const points = corners.map((corner) => this.positions.slice(corner * 3, corner * 3 + 3));
      const normal = v3.unit(v3.cross(v3.sub(points[1], points[0]), v3.sub(points[2], points[0])));
      corners.forEach((corner, k) => {
        flat.vertex(points[k], normal, this.uvs.slice(corner * 2, corner * 2 + 2), this.colors.slice(corner * 3, corner * 3 + 3));
        flat.indices.push(i + k);
      });
    }
    return flat;
  }

  /** Typed arrays and the sphere around the shape, worked out once. */
  get data() {
    if (this.ready) return this.ready;
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < this.positions.length; i++) {
      low[i % 3] = Math.min(low[i % 3], this.positions[i]);
      high[i % 3] = Math.max(high[i % 3], this.positions[i]);
    }
    const center = this.count ? v3.lerp(low, high, 0.5) : [0, 0, 0];
    let radius = 0;
    for (let i = 0; i < this.positions.length; i += 3) {
      radius = Math.max(radius, v3.distance(center, this.positions.slice(i, i + 3)));
    }
    this.ready = {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      uvs: new Float32Array(this.uvs),
      colors: new Float32Array(this.colors),
      indices: this.count > 65535 ? new Uint32Array(this.indices) : new Uint16Array(this.indices),
      count: this.count, center, radius, low, high,
    };
    return this.ready;
  }
}

function flatUv([x, y, z], normal) {
  const [ax, ay, az] = normal.map(Math.abs);
  if (ay >= ax && ay >= az) return [x, z];
  return ax > az ? [z, y] : [x, y];
}

export const merge = (...shapes) => shapes.flat().reduce((all, shape) => all.add(shape), new Geometry());

/** A box with softened edges, centred on the origin. */
export function box(width, height, depth, bevel = 0) {
  const shape = new Geometry();
  const half = [width / 2, height / 2, depth / 2];
  const b = Math.min(bevel, ...half.map((side) => side * 0.98));
  const inner = half.map((side) => side - b);
  const signs = [-1, 1];
  for (let axis = 0; axis < 3; axis++) {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    for (const sign of signs) {
      const corner = (su, sv) => {
        const point = [0, 0, 0];
        point[axis] = half[axis] * sign;
        point[u] = inner[u] * su;
        point[v] = inner[v] * sv;
        return point;
      };
      const loop = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
      shape.face(sign > 0 ? loop : loop.reverse());
    }
  }
  if (b <= 0) return shape;
  for (let axis = 0; axis < 3; axis++) {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    for (const su of signs) {
      for (const sv of signs) {
        const edge = (end, onU) => {
          const point = [0, 0, 0];
          point[axis] = inner[axis] * end;
          point[u] = (onU ? half[u] : inner[u]) * su;
          point[v] = (onU ? inner[v] : half[v]) * sv;
          return point;
        };
        const loop = [edge(-1, true), edge(1, true), edge(1, false), edge(-1, false)];
        shape.face(su * sv < 0 ? loop : loop.reverse());
      }
    }
  }
  for (const x of signs) {
    for (const y of signs) {
      for (const z of signs) {
        const loop = [
          [half[0] * x, inner[1] * y, inner[2] * z],
          [inner[0] * x, half[1] * y, inner[2] * z],
          [inner[0] * x, inner[1] * y, half[2] * z],
        ];
        shape.face(x * y * z > 0 ? loop : loop.reverse());
      }
    }
  }
  return shape;
}

/** Spins a list of `[radius, height]` points, bottom first, round the Y axis. */
export function lathe(profile, sides = 24, { isFlat = false } = {}) {
  const shape = new Geometry();
  const around = segments(sides, 4);
  const lengths = [0];
  for (let i = 1; i < profile.length; i++) {
    lengths.push(lengths[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
  }
  // Each band has its own corners, so that a bottle keeps its sharp edges.
  for (let band = 0; band < profile.length - 1; band++) {
    const ends = [profile[band], profile[band + 1]];
    const slope = (i) => {
      const [a, b] = [profile[i], profile[i + 1]];
      return a && b ? v3.unit([b[1] - a[1], a[0] - b[0], 0]) : null;
    };
    const here = slope(band);
    const soften = (other) => (other && here[0] * other[0] + here[1] * other[1] > 0.6 ? v3.unit(v3.add(here, other)) : here);
    const normals = isFlat ? [here, here] : [soften(slope(band - 1)), soften(slope(band + 1))];
    const first = shape.count;
    for (let side = 0; side <= around; side++) {
      const angle = (side / around) * TAU;
      for (let end = 0; end < 2; end++) {
        const [radius, height] = ends[end];
        shape.vertex(
          [Math.cos(angle) * radius, height, Math.sin(angle) * radius],
          [Math.cos(angle) * normals[end][0], normals[end][1], Math.sin(angle) * normals[end][0]],
          [side / around, lengths[band + end] / (lengths.at(-1) || 1)],
        );
      }
    }
    for (let side = 0; side < around; side++) {
      const a = first + side * 2;
      if (ends[0][0] > 0) shape.indices.push(a, a + 1, a + 2);
      if (ends[1][0] > 0) shape.indices.push(a + 1, a + 3, a + 2);
    }
  }
  return isFlat ? shape.facet() : shape;
}

export const cylinder = (bottom, top, height, sides = 20, options) =>
  lathe([[0, -height / 2], [bottom, -height / 2], [top, height / 2], [0, height / 2]], sides, options);
export const cone = (radius, height, sides = 16, options) =>
  lathe([[0, -height / 2], [radius, -height / 2], [0, height / 2]], sides, options);

export function sphere(radius, sides = 28, rings = Math.ceil(sides / 2)) {
  const down = segments(rings, 4);
  const profile = Array.from({ length: down + 1 }, (_, i) => {
    const angle = (i / down) * Math.PI - Math.PI / 2;
    return [i === 0 || i === down ? 0 : Math.cos(angle) * radius, Math.sin(angle) * radius];
  });
  const shape = lathe(profile, sides);
  // A ball knows its exact normals.
  for (let i = 0; i < shape.normals.length; i++) shape.normals[i] = shape.positions[i] / radius;
  return shape;
}

/** A faceted, slightly lumpy stone. */
export function rock(radius, seed = 1, lumps = 0.25) {
  const random = seeded(seed);
  return sphere(radius, 9, 6).warp((point) => v3.scale(point, 1 - lumps / 2 + random() * lumps)).facet();
}

export function torus(radius, thickness, sides = 36, tubeSides = 12, arc = TAU) {
  const points = Array.from({ length: segments(sides, 8) + 1 }, (_, i, all = segments(sides, 8)) => {
    const angle = (i / all) * arc;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius, 0];
  });
  return tube(points, thickness, tubeSides, { isClosed: arc >= TAU, up: [0, 0, 1] });
}

/** A round tube through `points`. `radius` may be a function of the distance along it, from 0 to 1. */
export function tube(points, radius, sides = 10, { isClosed = false, up = [0, 1, 0.001] } = {}) {
  const shape = new Geometry();
  const around = segments(sides, 4);
  const last = points.length - 1;
  const size = typeof radius === 'function' ? radius : () => radius;
  let side = null;
  points.forEach((point, i) => {
    const before = points[i > 0 ? i - 1 : isClosed ? last - 1 : 0];
    const after = points[i < last ? i + 1 : isClosed ? 1 : last];
    const forward = v3.unit(v3.sub(after, before));
    side = v3.unit(v3.cross(side ? v3.cross(forward, side) : up, forward));
    const over = v3.cross(forward, side);
    for (let k = 0; k <= around; k++) {
      const angle = (k / around) * TAU;
      const normal = v3.add(v3.scale(side, Math.cos(angle)), v3.scale(over, Math.sin(angle)));
      shape.vertex(v3.along(point, normal, size(i / last)), normal, [k / around, i / last]);
    }
  });
  for (let i = 0; i < last; i++) {
    for (let k = 0; k < around; k++) {
      const a = i * (around + 1) + k;
      const b = a + around + 1;
      shape.indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  if (!isClosed) {
    for (const end of [0, last]) {
      const forward = v3.unit(v3.sub(points[end === 0 ? 0 : last], points[end === 0 ? 1 : last - 1]));
      const middle = shape.vertex(points[end], forward);
      const ring = end * (around + 1);
      const first = shape.count;
      for (let k = 0; k <= around; k++) shape.vertex(shape.positions.slice((ring + k) * 3, (ring + k) * 3 + 3), forward);
      for (let k = 0; k < around; k++) {
        if (end === 0) shape.indices.push(middle, first + k + 1, first + k);
        else shape.indices.push(middle, first + k, first + k + 1);
      }
    }
  }
  return shape;
}

/** A smooth curve through a few points. */
export function curve(points, steps = 24, isLoop = false) {
  const total = isLoop ? points.length : points.length - 1;
  const get = (i) => (isLoop ? points[(i + points.length) % points.length] : points[Math.min(points.length - 1, Math.max(0, i))]);
  return Array.from({ length: steps + 1 }, (_, step) => {
    const along = (step / steps) * total;
    const i = Math.min(Math.floor(along), total - 1);
    const t = along - i;
    const [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)];
    return b.map((_part, axis) =>
      0.5 * (2 * b[axis] + (c[axis] - a[axis]) * t
        + (2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis]) * t * t
        + (3 * b[axis] - a[axis] - 3 * c[axis] + d[axis]) * t * t * t));
  });
}

/** A level sheet facing up, centred on the origin. `height(x, z)` shapes the ground. */
export function plane(width, depth, across = 1, along = 1, height = null) {
  const shape = new Geometry();
  for (let j = 0; j <= along; j++) {
    for (let i = 0; i <= across; i++) {
      const [x, z] = [(i / across - 0.5) * width, (j / along - 0.5) * depth];
      shape.vertex([x, height ? height(x, z) : 0, z], [0, 1, 0], [i / across, 1 - j / along]);
    }
  }
  for (let j = 0; j < along; j++) {
    for (let i = 0; i < across; i++) {
      const a = j * (across + 1) + i;
      const b = a + across + 1;
      shape.indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return height ? shape.shade() : shape;
}

/** An upright card facing +Z. */
export const card = (width, height) => plane(width, height).at([0, 0, 0], [Math.PI / 2, 0, 0]);

/** Which way round a flat outline of `[x, y]` points goes: positive is anticlockwise. */
export const outlineArea = (points) =>
  points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length];
    return sum + (x * ny - nx * y) / 2;
  }, 0);

/** Splits an anticlockwise outline into triangles, as indices, by cutting off ears. */
export function triangulate(points) {
  const left = points.map((_, i) => i);
  const result = [];
  const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let tries = 0;
  while (left.length > 3 && tries < left.length) {
    const [ia, ib, ic] = [left[0], left[1], left[2]];
    const [a, b, c] = [points[ia], points[ib], points[ic]];
    const isEar = turn(a, b, c) > 1e-9 && !left.slice(3).some((i) => {
      const p = points[i];
      return turn(a, b, p) >= 0 && turn(b, c, p) >= 0 && turn(c, a, p) >= 0;
    });
    if (isEar) {
      result.push(ia, ib, ic);
      left.splice(1, 1);
      tries = 0;
    } else tries += 1;
    left.push(left.shift());
  }
  if (left.length >= 3) result.push(left[0], left[1], left[2]);
  return result;
}

/** A flat outline of `[x, y]` points given thickness along Z, centred on Z = 0. */
export function extrude(outline, depth, bevel = 0) {
  const points = outlineArea(outline) > 0 ? outline : [...outline].reverse();
  const shape = new Geometry();
  const half = depth / 2;
  const inset = bevel > 0 ? points.map((point, i) => {
    const before = points[(i + points.length - 1) % points.length];
    const after = points[(i + 1) % points.length];
    const a = v3.unit([point[1] - before[1], before[0] - point[0], 0]);
    const b = v3.unit([after[1] - point[1], point[0] - after[0], 0]);
    const out = v3.unit(v3.add(a, b));
    return [point[0] - out[0] * bevel, point[1] - out[1] * bevel];
  }) : points;
  const triangles = triangulate(points);
  for (const side of [1, -1]) {
    const first = shape.count;
    for (const [x, y] of inset) shape.vertex([x, y, half * side], [0, 0, side], [x, y]);
    for (let i = 0; i < triangles.length; i += 3) {
      const [a, b, c] = [triangles[i], triangles[i + 1], triangles[i + 2]];
      if (side > 0) shape.indices.push(first + a, first + b, first + c);
      else shape.indices.push(first + a, first + c, first + b);
    }
  }
  const wall = half - bevel;
  points.forEach(([x, y], i) => {
    const next = (i + 1) % points.length;
    const [nx, ny] = points[next];
    shape.face([[x, y, -wall], [nx, ny, -wall], [nx, ny, wall], [x, y, wall]]);
    if (bevel > 0) {
      const [[ix, iy], [jx, jy]] = [inset[i], inset[next]];
      shape.face([[x, y, wall], [nx, ny, wall], [jx, jy, half], [ix, iy, half]]);
      shape.face([[nx, ny, -wall], [x, y, -wall], [ix, iy, -half], [jx, jy, -half]]);
    }
  });
  return shape;
}

/** The outline of a star, for medals and pick-ups. */
export const starOutline = (outer, inner, points = 5) =>
  Array.from({ length: points * 2 }, (_, i) => {
    const angle = (i / (points * 2)) * TAU + Math.PI / 2;
    const radius = i % 2 ? inner : outer;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
  });

/** A six-sided crystal standing on the origin. */
export const crystal = (radius, height, sides = 6) => {
  const kept = detail;
  detail = 1;
  const shape = lathe([[0, 0], [radius * 0.8, 0], [radius, height * 0.62], [0, height]], sides, { isFlat: true });
  detail = kept;
  return shape;
};

/** A cut gem, centred on the origin. */
export const gem = (radius, height = radius * 1.5, sides = 6) => {
  const kept = detail;
  detail = 1;
  const shape = lathe([[0, -height * 0.55], [radius, height * 0.12], [radius * 0.6, height * 0.45], [0, height * 0.45]], sides, { isFlat: true });
  detail = kept;
  return shape;
};
