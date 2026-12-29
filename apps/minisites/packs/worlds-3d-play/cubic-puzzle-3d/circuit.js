/**
 * Light on the outside of a cube. Beams run straight across tiles and round the edges from face to
 * face. A tile is known by where its middle is, and a beam by its tile, its way and its colour.
 */
import { v3 } from '../shared/math3d.js';

/** `u` points right and `v` points down when a face is seen from outside. */
export const FACES = [
  { name: 'front', n: [0, 0, 1], u: [1, 0, 0], v: [0, -1, 0] },
  { name: 'right', n: [1, 0, 0], u: [0, 0, -1], v: [0, -1, 0] },
  { name: 'back', n: [0, 0, -1], u: [-1, 0, 0], v: [0, -1, 0] },
  { name: 'left', n: [-1, 0, 0], u: [0, 0, 1], v: [0, -1, 0] },
  { name: 'top', n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { name: 'bottom', n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, -1] },
];

/** Colours are sums of light: red 1, green 2 and blue 4. All together they are white. */
export const LIGHT = { R: 1, G: 2, Y: 3, B: 4, M: 5, C: 6, W: 7 };
const WAYS = { '>': [1, 0], '<': [-1, 0], '^': [0, -1], v: [0, 1] };
/** Mirrors and splitters lean like the character. */
const LEANING = {
  '/': { kind: 'mirror', state: '/' }, '\\': { kind: 'mirror', state: '\\' },
  s: { kind: 'splitter', state: '/' }, z: { kind: 'splitter', state: '\\' },
  o: { kind: 'socket', state: '' },
};

const keyOf = (point) => point.map((part) => Math.round(part * 2)).join();

/**
 * Reads a cube from six faces of rows, in the order of `FACES`:
 *
 * - `/` and `\` are mirrors, and `s` and `z` splitters that lean the same two ways
 * - `o` is a socket that can hold a mirror, and `*` a prism
 * - `^ v < >` are lamps, and the letters of `LIGHT` are crystals that want that colour
 */
export function readCube(faces) {
  const size = faces[0].length;
  const tiles = [];
  faces.forEach((rows, face) => {
    const { n, u, v } = FACES[face];
    rows.forEach((row, r) => {
      [...row].forEach((mark, c) => {
        const pos = v3.along(v3.along(v3.scale(n, size / 2), u, c - (size - 1) / 2), v, r - (size - 1) / 2);
        const tile = { index: tiles.length, face, r, c, pos, n, u, v, kind: 'empty', state: '' };
        if (LEANING[mark]) Object.assign(tile, LEANING[mark]);
        else if (WAYS[mark]) Object.assign(tile, { kind: 'lamp', way: v3.add(v3.scale(u, WAYS[mark][0]), v3.scale(v, WAYS[mark][1])) });
        else if (LIGHT[mark]) Object.assign(tile, { kind: 'crystal', wants: LIGHT[mark] });
        else if (mark === '*') tile.kind = 'prism';
        else if (mark !== '.') throw new Error(`Unknown tile ${mark}`);
        tile.canTurn = ['mirror', 'splitter', 'socket'].includes(tile.kind);
        tiles.push(tile);
      });
    });
  });
  const byPlace = new Map(tiles.map((tile) => [keyOf(tile.pos), tile]));
  return { size, tiles, byPlace, turning: tiles.filter(({ canTurn }) => canTurn) };
}

/** The tile next to this one, and the way a beam goes on there. */
export function next({ size, byPlace }, tile, way) {
  const straight = byPlace.get(keyOf(v3.add(tile.pos, way)));
  if (straight && v3.dot(v3.sub(straight.pos, tile.pos), tile.n) === 0 && Math.abs(v3.dot(straight.pos, way)) < size / 2) return { tile: straight, way };
  return { tile: byPlace.get(keyOf(v3.along(v3.along(tile.pos, way, 0.5), tile.n, -0.5))), way: v3.scale(tile.n, -1) };
}

const bounce = ({ u, v }, state, way) => {
  const [a, b] = [v3.dot(way, u), v3.dot(way, v)];
  const sign = state === '/' ? -1 : 1;
  return v3.add(v3.scale(u, b * sign), v3.scale(v, a * sign));
};

/** Where light goes after a tile, as `{ way, light }`. `states` holds the lean of each tile that turns. */
function after(tile, state, way, light) {
  if (tile.kind === 'crystal' || tile.kind === 'lamp') return [];
  if (tile.kind === 'splitter') return [{ way, light }, { way: bounce(tile, state, way), light }];
  if (tile.kind === 'prism') {
    // Red bends to the left, green goes straight on and blue bends to the right.
    const left = v3.cross(tile.n, way);
    return [{ way: left, light: light & 1 }, { way, light: light & 2 }, { way: v3.scale(left, -1), light: light & 4 }].filter((ray) => ray.light);
  }
  return [{ way: state ? bounce(tile, state, way) : way, light }];
}

/**
 * Follows all the light. Returns the crossings `{ tile, from, to, light, step }`, where `from` and
 * `to` are ways or `null`, the light that every crystal gets, and whether all have what they want.
 */
export function trace(cube, states = cube.tiles.map(({ state }) => state)) {
  const crossings = [];
  const got = new Map();
  const seen = new Set();
  const queue = [];
  const go = (tile, way, light, step) => {
    const there = next(cube, tile, way);
    queue.push({ ...there, light, step });
  };
  for (const tile of cube.tiles) {
    if (tile.kind !== 'lamp') continue;
    crossings.push({ tile, from: null, to: tile.way, light: 7, step: 0 });
    go(tile, tile.way, 7, 1);
  }
  for (let i = 0; i < queue.length; i++) {
    const { tile, way, light, step } = queue[i];
    const key = `${tile.index}:${way.join()}:${light}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (tile.kind === 'crystal') got.set(tile.index, (got.get(tile.index) ?? 0) | light);
    const onward = after(tile, states[tile.index], way, light);
    if (onward.length === 0) crossings.push({ tile, from: way, to: null, light, step });
    for (const ray of onward) {
      crossings.push({ tile, from: way, to: ray.way, light: ray.light, step });
      go(tile, ray.way, ray.light, step + 1);
    }
  }
  const crystals = cube.tiles.filter(({ kind }) => kind === 'crystal');
  return { crossings, got, isSolved: crystals.length > 0 && crystals.every(({ index, wants }) => got.get(index) === wants) };
}

/** What a tap does to a tile. Sockets go from empty to each lean and back to empty. */
export function turned({ kind }, state) {
  if (kind === 'socket') return { '': '/', '/': '\\', '\\': '' }[state];
  return state === '/' ? '\\' : '/';
}
