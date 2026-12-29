/** The five floors. Each is grown from its own seed, so a floor is the same every time. */
import { seeded } from '../shared/math3d.js';

export const FLOORS = [
  { name: 'Moss Gate', cells: 4, keys: 1, seed: 11, loops: 0.3, par: 60, tint: '#7f8fa8', glow: ['#39e6c4', '#5aa9ff'] },
  { name: 'Lantern Walk', cells: 5, keys: 2, seed: 24, loops: 0.16, par: 125, tint: '#8a83a8', glow: ['#b98bff', '#ff7ad0'] },
  { name: 'Prism Court', cells: 6, keys: 3, seed: 37, loops: 0.12, par: 270, tint: '#7c95a0', glow: ['#ffd23f', '#ff8a4a'] },
  { name: 'Moonwell', cells: 7, keys: 3, seed: 52, loops: 0.1, par: 380, tint: '#7486b0', glow: ['#6fd0ff', '#ffffff'] },
  { name: 'Heart of the Garden', cells: 8, keys: 4, seed: 68, loops: 0.08, par: 560, tint: '#93799c', glow: ['#ff5f8f', '#7dff8a'] },
];
const STEPS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

/** `isOpen(x, z)` tells paths from walls, on a grid of blocks that is one path, one wall, and so on. */
export function buildFloor(index) {
  const { cells, keys, seed, loops } = FLOORS[index];
  const size = cells * 2 + 1;
  const random = seeded(seed);
  const open = new Set();
  const at = (x, z) => z * size + x;
  const isOpen = (x, z) => x >= 0 && z >= 0 && x < size && z < size && open.has(at(x, z));

  // Walks to a random neighbour until stuck, then steps back to try another way.
  const start = [1, 1];
  const path = [start];
  open.add(at(...start));
  while (path.length > 0) {
    const [x, z] = path.at(-1);
    const ways = STEPS.filter(([dx, dz]) => {
      const [nx, nz] = [x + dx * 2, z + dz * 2];
      return nx > 0 && nz > 0 && nx < size && nz < size && !open.has(at(nx, nz));
    });
    if (ways.length === 0) {
      path.pop();
      continue;
    }
    const [dx, dz] = ways[Math.floor(random() * ways.length)];
    open.add(at(x + dx, z + dz)).add(at(x + dx * 2, z + dz * 2));
    path.push([x + dx * 2, z + dz * 2]);
  }
  // A few extra openings, so that there is more than one way round.
  for (let z = 1; z < size - 1; z++) {
    for (let x = 1; x < size - 1; x++) {
      if ((x + z) % 2 === 0 || isOpen(x, z) || random() > loops) continue;
      const isBetween = x % 2 === 0 ? isOpen(x - 1, z) && isOpen(x + 1, z) : isOpen(x, z - 1) && isOpen(x, z + 1);
      if (isBetween) open.add(at(x, z));
    }
  }

  const steps = distances(isOpen, size, start);
  const rooms = [];
  for (let z = 1; z < size; z += 2) for (let x = 1; x < size; x += 2) rooms.push([x, z]);
  const far = (room) => steps.get(at(...room));
  const exits = (room) => STEPS.filter(([dx, dz]) => isOpen(room[0] + dx, room[1] + dz)).length;
  const exit = rooms.reduce((best, room) => (far(room) > far(best) ? room : best));
  // Keys like dead ends, away from the start and from each other.
  const chosen = [];
  while (chosen.length < keys) {
    const score = (room) => Math.min(far(room), ...[exit, ...chosen].map((other) => Math.abs(other[0] - room[0]) + Math.abs(other[1] - room[1]))) + (exits(room) === 1 ? 4 : 0);
    chosen.push(rooms.filter((room) => ![start, exit, ...chosen].includes(room)).reduce((best, room) => (score(room) > score(best) ? room : best)));
  }
  const taken = new Set([start, exit, ...chosen].map(([x, z]) => at(x, z)));
  const shards = rooms.filter((room) => !taken.has(at(...room)) && random() < 0.55);
  return { size, isOpen, start, exit, keys: chosen, shards, seed };
}

/** How many blocks away everything is, walking. */
export function distances(isOpen, size, from) {
  const steps = new Map([[from[1] * size + from[0], 0]]);
  const queue = [from];
  while (queue.length > 0) {
    const [x, z] = queue.shift();
    for (const [dx, dz] of STEPS) {
      const next = (z + dz) * size + x + dx;
      if (!isOpen(x + dx, z + dz) || steps.has(next)) continue;
      steps.set(next, steps.get(z * size + x) + 1);
      queue.push([x + dx, z + dz]);
    }
  }
  return steps;
}
