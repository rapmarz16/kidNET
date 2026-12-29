import {
  TAU, add, clamp, cross, distance, dot, length, mix, normalize, normalMatrix, rgb, scale, sub, transformPoint,
} from './math3d.js';

/**
 * A triangle mesh. Builders below return one, and every method returns the same mesh, so shapes can
 * be moved, painted and merged in one line: `merge(sphere(1).paint('#f00').move(0, 2, 0), box(1, 1, 1))`.
 */
export class Geometry {
  constructor({ positions, normals, uvs, colors = null, indices }) {
    this.positions = positions;
    this.normals = normals;
    this.uvs = uvs ?? new Array((positions.length / 3) * 2).fill(0);
    this.colors = colors;
    this.indices = indices;
    this.version = 0;
    /** Makes a simpler copy for the software renderer. */
    this.simpler = null;
  }

  get count() {
    return this.positions.length / 3;
  }

  /** Tells both renderers that the numbers have changed. */
  touch() {
    this.version++;
    this.sphere = null;
    return this;
  }

  #both(change) {
    change(this);
    if (this.simpler) {
      const make = this.simpler;
      this.simpler = () => change(make());
    }
    return this.touch();
  }

  apply(matrix) {
    const normals = normalMatrix(matrix);
    return this.#both((mesh) => {
      const { positions: p, normals: n } = mesh;
      for (let i = 0; i < p.length; i += 3) {
        [p[i], p[i + 1], p[i + 2]] = transformPoint(matrix, [p[i], p[i + 1], p[i + 2]]);
        const [x, y, z] = [n[i], n[i + 1], n[i + 2]];
        [n[i], n[i + 1], n[i + 2]] = normalize([
          normals[0] * x + normals[3] * y + normals[6] * z,
          normals[1] * x + normals[4] * y + normals[7] * z,
          normals[2] * x + normals[5] * y + normals[8] * z,
        ]);
      }
      return mesh;
    });
  }

  move(x, y, z) {
    return this.#both((mesh) => {
      const p = mesh.positions;
      for (let i = 0; i < p.length; i += 3) {
        p[i] += x;
        p[i + 1] += y;
        p[i + 2] += z;
      }
      return mesh;
    });
  }

  stretch(x, y = x, z = x) {
    return this.apply(new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]));
  }

  turn(axis, angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const m = {
      x: [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1],
      y: [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1],
      z: [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    }[axis];
    return this.apply(new Float32Array(m));
  }

  /** One color, or a function of each corner's position and normal that returns one. */
  paint(color) {
    const pick = typeof color === 'function' ? color : () => color;
    return this.#both((mesh) => {
      const { positions: p, normals: n } = mesh;
      mesh.colors = new Array(p.length);
      for (let i = 0; i < p.length; i += 3) {
        const [r, g, b] = rgb(pick([p[i], p[i + 1], p[i + 2]], [n[i], n[i + 1], n[i + 2]]));
        mesh.colors[i] = r;
        mesh.colors[i + 1] = g;
        mesh.colors[i + 2] = b;
      }
      return mesh;
    });
  }

  /** Moves every corner along its normal by `amount(position)`, for rocks, leaves and clouds. */
  bump(amount) {
    return this.#both((mesh) => {
      const { positions: p, normals: n } = mesh;
      for (let i = 0; i < p.length; i += 3) {
        const push = amount([p[i], p[i + 1], p[i + 2]]);
        p[i] += n[i] * push;
        p[i + 1] += n[i + 1] * push;
        p[i + 2] += n[i + 2] * push;
      }
      return mesh.smooth();
    });
  }

  /** Recalculates soft normals, joining corners that share a place. */
  smooth() {
    const { positions: p, indices } = this;
    const shared = new Map();
    const keys = [];
    for (let i = 0; i < p.length; i += 3) {
      const key = `${Math.round(p[i] * 1e4)},${Math.round(p[i + 1] * 1e4)},${Math.round(p[i + 2] * 1e4)}`;
      if (!shared.has(key)) shared.set(key, [0, 0, 0]);
      keys.push(shared.get(key));
    }
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]];
      const corner = (k) => [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]];
      const n = cross(sub(corner(b), corner(a)), sub(corner(c), corner(a)));
      for (const k of new Set([keys[a], keys[b], keys[c]])) for (let j = 0; j < 3; j++) k[j] += n[j];
    }
    this.normals = keys.flatMap((sum) => normalize(sum));
    return this.touch();
  }

  /** Gives every triangle its own flat face, for a crisp paper-craft look. */
  flat() {
    const { positions: p, uvs, colors, indices } = this;
    const out = { positions: [], normals: [], uvs: [], colors: colors ? [] : null, indices: [] };
    for (let i = 0; i < indices.length; i += 3) {
      const corners = [indices[i], indices[i + 1], indices[i + 2]];
      const [a, b, c] = corners.map((k) => [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]]);
      const n = normalize(cross(sub(b, a), sub(c, a)));
      for (const k of corners) {
        out.indices.push(out.positions.length / 3);
        out.positions.push(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]);
        out.normals.push(...n);
        out.uvs.push(uvs[k * 2], uvs[k * 2 + 1]);
        out.colors?.push(...[0, 1, 2].map((j) => (colors[corners[0] * 3 + j] + colors[corners[1] * 3 + j] + colors[corners[2] * 3 + j]) / 3));
      }
    }
    Object.assign(this, out);
    this.simpler = null;
    return this.touch();
  }

  /** Turns every triangle round if they face away from the normals. */
  flipIfInside() {
    const { positions: p, normals: n, indices } = this;
    let score = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const corner = (k) => [p[indices[k] * 3], p[indices[k] * 3 + 1], p[indices[k] * 3 + 2]];
      const face = cross(sub(corner(i + 1), corner(i)), sub(corner(i + 2), corner(i)));
      score += dot(face, [n[indices[i] * 3], n[indices[i] * 3 + 1], n[indices[i] * 3 + 2]]);
    }
    if (score < 0) for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
    return this.touch();
  }

  /** The middle of the mesh and how far it reaches, cached until the next change. */
  bounds() {
    if (this.sphere) return this.sphere;
    const p = this.positions;
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i++) {
      low[i % 3] = Math.min(low[i % 3], p[i]);
      high[i % 3] = Math.max(high[i % 3], p[i]);
    }
    const center = p.length ? scale(add(low, high), 0.5) : [0, 0, 0];
    let radius = 0;
    for (let i = 0; i < p.length; i += 3) radius = Math.max(radius, distance(center, [p[i], p[i + 1], p[i + 2]]));
    this.sphere = { center, radius };
    return this.sphere;
  }
}

/** Joins meshes into one, so a whole creature is a single draw call. */
export function merge(...parts) {
  const meshes = parts.flat(Infinity).filter(Boolean);
  const join = (list) => {
    const out = { positions: [], normals: [], uvs: [], colors: [], indices: [] };
    for (const mesh of list) {
      const start = out.positions.length / 3;
      for (const value of mesh.positions) out.positions.push(value);
      for (const value of mesh.normals) out.normals.push(value);
      for (const value of mesh.uvs) out.uvs.push(value);
      if (mesh.colors) for (const value of mesh.colors) out.colors.push(value);
      else for (let i = 0; i < mesh.positions.length; i++) out.colors.push(1);
      for (const index of mesh.indices) out.indices.push(index + start);
    }
    return new Geometry(out);
  };
  const whole = join(meshes);
  if (meshes.some((mesh) => mesh.simpler)) {
    const makers = meshes.map((mesh) => mesh.simpler ?? (() => mesh));
    whole.simpler = () => join(makers.map((make) => make()));
  }
  return whole;
}

/** A grid of corners bent into a surface by `place(u, v)`, which returns position and normal. */
function surface(columns, rows, place) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const u = column / columns;
      const v = row / rows;
      const [position, normal] = place(u, v);
      positions.push(...position);
      normals.push(...normal);
      uvs.push(u, v);
      if (row === rows || column === columns) continue;
      const a = row * (columns + 1) + column;
      const b = a + columns + 1;
      indices.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  return new Geometry({ positions, normals, uvs, indices });
}

/**
 * A ball. Its texture is an ordinary world map: longitude -180 to 180 across, north at the top, with
 * longitude 0 facing +z, which matches `onGlobe`.
 */
export function sphere(radius = 1, columns = 32, rows = 20) {
  const mesh = surface(columns, rows, (u, v) => {
    const lon = (u - 0.5) * TAU;
    const lat = (0.5 - v) * Math.PI;
    const n = [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
    return [scale(n, radius), n];
  });
  if (columns > 14) mesh.simpler = () => sphere(radius, clamp(Math.round(columns / 2), 12, 26), clamp(Math.round(rows / 2), 8, 16));
  return mesh;
}

/** Spins an outline of `[radius, height]` points, bottom to top, around the y axis. */
export function lathe(profile, columns = 24, { from = 0, sweep = TAU } = {}) {
  const parts = [];
  for (let i = 0; i + 1 < profile.length; i++) {
    const [r0, y0] = profile[i];
    const [r1, y1] = profile[i + 1];
    const slope = normalize([y1 - y0, r0 - r1, 0]);
    parts.push(
      surface(columns, 1, (u, v) => {
        const angle = from + u * sweep;
        const r = mix(r1, r0, v);
        return [
          [Math.sin(angle) * r, mix(y1, y0, v), Math.cos(angle) * r],
          [Math.sin(angle) * slope[0], slope[1], Math.cos(angle) * slope[0]],
        ];
      }),
    );
  }
  const mesh = merge(parts);
  mesh.colors = null;
  if (columns > 14) mesh.simpler = () => lathe(profile, 12, { from, sweep });
  return mesh;
}

export const cylinder = (top = 1, bottom = 1, height = 1, columns = 20) =>
  lathe([[0, -height / 2], [bottom, -height / 2], [top, height / 2], [0, height / 2]], columns);
export const cone = (radius = 1, height = 1, columns = 18) => lathe([[0, -height / 2], [radius, -height / 2], [0, height / 2]], columns);
/** A cylinder with rounded ends. `height` is the length of the straight part. */
export function capsule(radius = 0.5, height = 1, columns = 16) {
  const mesh = sphere(radius, columns, 12);
  const p = mesh.positions;
  for (let i = 1; i < p.length; i += 3) p[i] += p[i] >= 0 ? height / 2 : -height / 2;
  mesh.simpler = null;
  return mesh.touch();
}
/** A flat ring facing up. The texture runs from the inner edge (u = 0) to the outer edge (u = 1). */
export function ring(inner, outer, columns = 96) {
  const mesh = surface(1, columns, (u, v) => {
    const r = mix(inner, outer, u);
    return [[Math.sin(v * TAU) * r, 0, Math.cos(v * TAU) * r], [0, 1, 0]];
  }).flipIfInside();
  mesh.simpler = columns > 40 ? () => ring(inner, outer, 40) : null;
  return mesh;
}
export function torus(radius = 1, tube = 0.3, columns = 32, rows = 12, sweep = TAU) {
  return surface(columns, rows, (u, v) => {
    const a = u * sweep;
    const b = -v * TAU;
    const n = [Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)];
    return [[Math.cos(a) * radius + n[0] * tube, n[1] * tube, Math.sin(a) * radius + n[2] * tube], n];
  }).flipIfInside();
}

/** A level sheet, `width` along x and `depth` along z, raised by `height(x, z)`. */
export function sheet(width, depth, columns = 1, rows = 1, height = null) {
  const mesh = surface(columns, rows, (u, v) => {
    const x = (u - 0.5) * width;
    const z = (v - 0.5) * depth;
    return [[x, height ? height(x, z) : 0, z], [0, 1, 0]];
  });
  return height ? mesh.smooth() : mesh;
}

/** An upright picture facing +z. */
export const card = (width = 1, height = 1) => sheet(width, height).turn('x', Math.PI / 2);

/** A box, with softened edges when `bevel` is more than 0. */
export function box(width = 1, height = 1, depth = 1, bevel = 0) {
  const half = [width / 2, height / 2, depth / 2];
  if (bevel <= 0) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    for (let axis = 0; axis < 3; axis++) {
      for (const side of [1, -1]) {
        const n = [0, 0, 0];
        n[axis] = side;
        const across = axis === 1 ? [1, 0, 0] : axis === 0 ? [0, 0, -side] : [side, 0, 0];
        const up = cross(n, across);
        const start = positions.length / 3;
        for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const corner = add(n, add(scale(across, u), scale(up, v)));
          positions.push(corner[0] * half[0], corner[1] * half[1], corner[2] * half[2]);
          normals.push(...n);
          uvs.push((u + 1) / 2, (1 - v) / 2);
        }
        indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
      }
    }
    return new Geometry({ positions, normals, uvs, indices });
  }
  // Every face of a rounded box is a small grid, pulled in to an inner box and pushed out again.
  const inner = half.map((side) => Math.max(0, side - bevel));
  const steps = 5;
  const parts = [];
  const plain = box(2, 2, 2);
  for (let face = 0; face < 6; face++) {
    const at = (i) => plain.positions.slice((face * 4 + i) * 3, (face * 4 + i) * 3 + 3);
    const [a, b, , d] = [at(0), at(1), at(2), at(3)];
    const edge = (t) => [-1, -0.999, 0, 0.999, 1][t];
    const mesh = surface(steps - 1, steps - 1, (u, v) => {
      const s = (edge(Math.round(u * (steps - 1))) + 1) / 2;
      const t = (edge(Math.round((1 - v) * (steps - 1))) + 1) / 2;
      const cube = add(a, add(scale(sub(b, a), s), scale(sub(d, a), t)));
      const core = cube.map((value, axis) => clamp(value * half[axis], -inner[axis], inner[axis]));
      const isCorner = (value) => Math.abs(value) > 0.9995;
      const n = normalize(cube.map((value) => (isCorner(value) ? Math.sign(value) : 0)));
      return [add(core, scale(n, bevel)), n];
    });
    parts.push(mesh);
  }
  const mesh = merge(parts);
  mesh.colors = null;
  mesh.simpler = () => box(width, height, depth);
  return mesh;
}

/** A pipe through a list of points. `radius` may be a function of the distance along it, 0 to 1. */
export function tube(points, radius = 0.1, columns = 8) {
  const sizeAt = typeof radius === 'function' ? radius : () => radius;
  const last = points.length - 1;
  let side = null;
  const frames = points.map((point, i) => {
    const along = normalize(sub(points[Math.min(last, i + 1)], points[Math.max(0, i - 1)]));
    if (!side) side = normalize(cross(Math.abs(along[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], along));
    side = normalize(sub(side, scale(along, dot(side, along))));
    return { point, side, up: cross(along, side) };
  });
  return surface(columns, last, (u, v) => {
    const i = Math.round(v * last);
    const { point, side: across, up } = frames[i];
    const n = add(scale(across, Math.cos(u * TAU)), scale(up, Math.sin(u * TAU)));
    return [add(point, scale(n, sizeAt(i / last))), n];
  }).flipIfInside();
}

/** A flat polygon in the xy plane, given as `[x, y]` corners counter-clockwise, pushed out along z. */
export function extrude(outline, depth) {
  const triangles = triangulate(outline);
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  for (const side of [1, -1]) {
    const start = positions.length / 3;
    for (const [x, y] of outline) {
      positions.push(x, y, (side * depth) / 2);
      normals.push(0, 0, side);
      uvs.push(x, y);
    }
    for (const [a, b, c] of triangles) indices.push(start + a, start + (side > 0 ? b : c), start + (side > 0 ? c : b));
  }
  outline.forEach(([x0, y0], i) => {
    const [x1, y1] = outline[(i + 1) % outline.length];
    const n = normalize([y1 - y0, x0 - x1, 0]);
    const start = positions.length / 3;
    positions.push(x0, y0, depth / 2, x0, y0, -depth / 2, x1, y1, -depth / 2, x1, y1, depth / 2);
    for (let k = 0; k < 4; k++) {
      normals.push(...n);
      uvs.push(0, 0);
    }
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  });
  return new Geometry({ positions, normals, uvs, indices });
}

/** Cuts a simple polygon into triangles by clipping ears. */
export function triangulate(outline) {
  const rest = outline.map((_, i) => i);
  const out = [];
  const area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = 0;
  while (rest.length > 3 && guard++ < 2000) {
    const ear = rest.findIndex((_, i) => {
      const [ia, ib, ic] = [rest.at(i - 1), rest[i], rest[(i + 1) % rest.length]];
      const [a, b, c] = [outline[ia], outline[ib], outline[ic]];
      if (area(a, b, c) <= 1e-9) return false;
      return !rest.some((k) => {
        if (k === ia || k === ib || k === ic) return false;
        const p = outline[k];
        return area(a, b, p) >= 0 && area(b, c, p) >= 0 && area(c, a, p) >= 0;
      });
    });
    const i = Math.max(0, ear);
    out.push([rest.at(i - 1), rest[i], rest[(i + 1) % rest.length]]);
    rest.splice(i, 1);
  }
  out.push([...rest]);
  return out;
}

/** Where a ray first meets a mesh, or `null`. Works in the mesh's own space. */
export function intersect(geometry, origin, direction, isDoubleSided = false, accept = null) {
  const { center, radius } = geometry.bounds();
  const to = sub(center, origin);
  const size = length(direction);
  const along = dot(to, direction) / size;
  const missSquared = dot(to, to) - along * along;
  if (missSquared > radius * radius || along < -radius) return null;
  const { positions: p, indices } = geometry;
  let best = null;
  for (let i = 0; i < indices.length; i += 3) {
    const [ia, ib, ic] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
    const e1 = [p[ib] - p[ia], p[ib + 1] - p[ia + 1], p[ib + 2] - p[ia + 2]];
    const e2 = [p[ic] - p[ia], p[ic + 1] - p[ia + 1], p[ic + 2] - p[ia + 2]];
    const h = cross(direction, e2);
    const determinant = dot(e1, h);
    if (isDoubleSided ? Math.abs(determinant) < 1e-12 : determinant < 1e-12) continue;
    const s = [origin[0] - p[ia], origin[1] - p[ia + 1], origin[2] - p[ia + 2]];
    const u = dot(s, h) / determinant;
    if (u < 0 || u > 1) continue;
    const q = cross(s, e1);
    const v = dot(direction, q) / determinant;
    if (v < 0 || u + v > 1) continue;
    const t = dot(e2, q) / determinant;
    if (t <= 1e-5 || (best && t >= best.t)) continue;
    const point = [origin[0] + direction[0] * t, origin[1] + direction[1] * t, origin[2] + direction[2] * t];
    if (accept && !accept(point)) continue;
    best = { t, point, normal: normalize(cross(e1, e2)), triangle: i / 3 };
  }
  return best;
}
