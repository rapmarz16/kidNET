import { beamId, keyOf } from './truss.js';

/**
 * The six canyons. `panels` and `step` set the grid along the road, `up` and `down` how many rows can
 * be built above and below it. `supports` are the joints that rest on rock: `xy` holds a joint still,
 * and `y` lets it slide, because real bridges need room to grow on hot days.
 */

const join = (list) => Object.fromEntries(list.map(([ax, ay, bx, by, kind]) => [beamId(keyOf(ax, ay), keyOf(bx, by)), kind]));

/** A Pratt truss: slanted beams lean towards the middle, so the long ones are pulled and not squashed. */
function pratt(from, to, side, { chord = 'steel', post = 'wood', slant = 'steel', end = 'steel' } = {}) {
  const middle = (from + to) / 2;
  const list = [[from, 0, from + 1, side, end], [to, 0, to - 1, side, end]];
  for (let i = from + 1; i < to; i++) {
    list.push([i, 0, i, side, post]);
    if (i + 1 < to) list.push([i, side, i + 1, side, chord]);
    if (i < middle && i + 1 < to) list.push([i, side, i + 1, 0, slant]);
    if (i > middle && i - 1 > from) list.push([i, side, i - 1, 0, slant]);
  }
  return list;
}

/** Two rows high in the middle and one at the ends, with every square cut into triangles. */
const tall = [
  [0, 0, 1, 1, 'steel'], [1, 1, 2, 2, 'steel'], [2, 2, 3, 2, 'steel'], [3, 2, 4, 2, 'steel'], [4, 2, 5, 2, 'steel'], [5, 2, 6, 2, 'steel'], [6, 2, 7, 1, 'steel'], [7, 1, 8, 0, 'steel'],
  [1, 0, 1, 1, 'wood'], [7, 0, 7, 1, 'wood'], [1, 1, 2, 0, 'wood'], [7, 1, 6, 0, 'wood'],
  ...[2, 3, 4, 5, 6].flatMap((i) => [[i, 0, i, 1, 'wood'], [i, 1, i, 2, 'wood']]),
  ...[1, 2, 3, 4, 5, 6].map((i) => [i, 1, i + 1, 1, 'wood']),
  [2, 2, 3, 1, 'wood'], [3, 1, 4, 0, 'wood'], [6, 2, 5, 1, 'wood'], [5, 1, 4, 0, 'wood'], [2, 1, 3, 0, 'wood'], [6, 1, 5, 0, 'wood'], [3, 2, 4, 1, 'wood'], [5, 2, 4, 1, 'wood'],
];

export const LEVELS = [
  {
    id: 'creek', name: 'Little Creek', mark: '🌿', panels: 4, step: 2, up: 2, down: 1, depth: 4, look: 'meadow', train: ['engine'], budget: 330,
    supports: { '0,0': 'xy', '4,0': 'y' },
    about: 'A short hop over a stream. A road alone folds up. Which shape will hold it?',
    tip: 'Make triangles! Start at the left bank, go up, along, and back down to the road.',
    example: join(pratt(0, 4, 1, { chord: 'wood', slant: 'wood', end: 'steel' })),
  },
  {
    id: 'gully', name: 'Fern Gully', mark: '🌲', panels: 6, step: 2, up: 2, down: 2, depth: 6, look: 'forest', train: ['engine', 'wagon'], budget: 760,
    supports: { '0,0': 'xy', '6,0': 'y' },
    about: 'A longer gap and a heavier train. The beams near the middle work hardest.',
    tip: 'Use strong steel for the long top beams, and cheap wood where the colors stay pale.',
    example: join(pratt(0, 6, 1, {})),
  },
  {
    id: 'harbor', name: 'Harbor Crossing', mark: '⛵', panels: 8, step: 2, up: 3, down: 0, depth: 5, look: 'coast', train: ['engine', 'wagon'], budget: 1200,
    supports: { '0,0': 'xy', '8,0': 'y' },
    about: 'Sailing boats pass underneath, so nothing may hang below the road.',
    tip: 'A taller truss is a stronger truss. Try two rows in the middle.',
    example: join(tall),
  },
  {
    id: 'echo', name: 'Echo Canyon', mark: '🏜️', panels: 8, step: 2, up: 0, down: 3, depth: 9, look: 'desert', train: ['engine', 'wagon', 'wagon'], budget: 1050,
    supports: { '0,0': 'xy', '8,0': 'y', '0,-2': 'xy', '8,-2': 'xy' },
    about: 'Eagles nest above, so build below. The canyon walls can help to hold you up.',
    tip: 'Lean on the ledges in the rock. A shape like an arch pushes its load into the walls.',
    example: join([
      [0, -2, 1, -1, 'steel'], [1, -1, 2, -1, 'steel'], [2, -1, 3, -1, 'steel'], [3, -1, 4, -1, 'steel'], [4, -1, 5, -1, 'steel'], [5, -1, 6, -1, 'steel'], [6, -1, 7, -1, 'steel'], [7, -1, 8, -2, 'steel'],
      ...[1, 2, 3, 4, 5, 6, 7].map((i) => [i, 0, i, -1, i === 1 || i === 7 ? 'steel' : 'wood']),
      [0, 0, 1, -1, 'wood'], [1, 0, 2, -1, 'steel'], [2, 0, 3, -1, 'steel'], [3, 0, 4, -1, 'wood'], [8, 0, 7, -1, 'wood'], [7, 0, 6, -1, 'steel'], [6, 0, 5, -1, 'steel'], [5, 0, 4, -1, 'wood'],
    ]),
  },
  {
    id: 'pillar', name: 'Pillar Pass', mark: '🏔️', panels: 8, step: 3, up: 2, down: 2, depth: 10, look: 'snow', train: ['engine', 'engine', 'wagon'], budget: 1550,
    supports: { '0,0': 'xy', '8,0': 'y', '4,-1': 'xy' },
    about: 'A rock pillar stands in the middle. Use it well, and the long gap turns into two short ones.',
    tip: 'Hold the road up in the middle first, right on top of the pillar. Then bridge each half.',
    example: join([
      ...pratt(0, 4, 1, {}), ...pratt(4, 8, 1, {}),
      [4, 0, 4, -1, 'steel'], [3, 0, 4, -1, 'wood'], [5, 0, 4, -1, 'wood'],
    ]),
  },
  {
    id: 'grand', name: 'Grand Canyon Express', mark: '🚂', panels: 8, step: 3.5, up: 3, down: 1, depth: 14, look: 'canyon', train: ['engine', 'wagon', 'wagon'], budget: 2100,
    supports: { '0,0': 'xy', '8,0': 'y' },
    about: 'The longest gap and the heaviest train. Everything you have learned comes together here.',
    tip: 'Go tall in the middle and low at the ends. Check which beams turn dark, and make those steel.',
    example: join(tall),
  },
];
