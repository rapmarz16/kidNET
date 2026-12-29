import { beamId } from './truss.js';

/**
 * Every place to build. `panels` and `step` set the grid along the road, `up` and `down` how many rows
 * can be built above and below it. `supports` are the joints that rest on rock or on a tower: `xy` holds
 * a joint still, and `y` lets it slide, because real bridges need room to grow on hot days. `keepOut`
 * lists places that must stay clear as `[left, low, right, high]`, `wind` is a sideways push in kN on
 * every joint, and `quake` shakes with that share of the weight. `gift` is a material seen for the first time.
 */

/** An example is written as `from>to` pairs for each material. */
const join = (kinds) => Object.fromEntries(Object.entries(kinds).flatMap(([kind, list]) => list.split(' ').map((pair) => [beamId(...pair.split('>')), kind])));

export const WORLDS = [
  { id: 'valley', name: 'Green Valley', mark: '🌳', about: 'Learn to build with triangles.' },
  { id: 'coast', name: 'Sunny Coast', mark: '🏝️', about: 'Bamboo, cables, boats and wind.' },
  { id: 'redrock', name: 'Red Rock', mark: '🏜️', about: 'Stone arches and heavy trains.' },
  { id: 'peaks', name: 'Frozen Peaks', mark: '🏔️', about: 'Earthquakes, lava and the longest bridges.' },
];

export const LEVELS = [
  {
    id: 'hop', world: 'valley', name: 'Puddle Hop', mark: '🐸', panels: 2, step: 2.4, up: 1, down: 0, depth: 3, look: 'meadow',
    train: ['handcar'], budget: 130, materials: ['wood'],
    supports: { '0,0': 'xy', '2,0': 'y' },
    about: 'Bix the beaver wants to cross the puddle. The road alone folds in the middle.',
    tip: 'Make a big triangle: up from the left bank, down to the right bank, and a post in the middle.',
    learn: 'A triangle cannot change shape unless one of its sides breaks. That is why bridges are full of them!',
    example: join({
      wood: '0,0>1,1 1,1>2,0 1,0>1,1',
    }),
  },
  {
    id: 'creek', world: 'valley', name: 'Little Creek', mark: '🌿', panels: 4, step: 2, up: 2, down: 1, depth: 4, look: 'meadow',
    train: ['engine'], budget: 290, materials: ['wood'],
    supports: { '0,0': 'xy', '4,0': 'y' },
    about: 'A short hop over a stream, but this time a real steam engine is waiting.',
    tip: 'Go up, along and down again. Then fill the squares with slanted beams.',
    learn: 'A square made of four sticks leans over when you push it. One slanted beam cuts it into two triangles, and it stands still.',
    example: join({
      wood: '0,0>1,1 3,1>4,0 1,0>1,1 1,1>2,1 1,1>2,0 2,0>2,1 2,1>3,1 3,0>3,1 2,0>3,1',
    }),
  },
  {
    id: 'pond', world: 'valley', name: 'Duck Pond', mark: '🦆', panels: 4, step: 2.2, up: 0, down: 2, depth: 5.2, look: 'autumn',
    train: ['tram'], budget: 370, materials: ['wood'],
    supports: { '0,0': 'xy', '4,0': 'y', '0,-1': 'xy', '4,-1': 'xy' },
    about: 'The town wants a clear view of the ducks, so build under the road.',
    tip: 'Yellow dots are solid rock. Lean on the ones below the road.',
    learn: 'When you lean on the walls, the rock pushes back. Engineers call that a reaction force.',
    example: join({
      wood: '0,-1>1,-1 3,-1>4,-1 1,-1>2,-1 2,-1>3,-1 1,-1>1,0 2,-1>2,0 3,-1>3,0 0,0>1,-1 1,0>2,-1 2,-1>3,0 3,-1>4,0',
    }),
  },
  {
    id: 'mill', world: 'valley', name: 'Mill Stream', mark: '🌾', panels: 5, step: 2.2, up: 2, down: 1, depth: 5, look: 'autumn',
    train: ['engine', 'wagon'], budget: 620, materials: ['wood', 'steel'], gift: 'steel',
    supports: { '0,0': 'xy', '5,0': 'y' },
    about: 'The flour wagon is heavy! Your new steel beams can help.',
    tip: 'Watch the colors. Swap only the red beams for steel, and leave the green ones as wood.',
    learn: 'The beams near the middle of a long gap work hardest. Good engineers put the strong stuff there.',
    example: join({
      steel: '0,0>1,1 4,1>5,0 1,1>2,1 3,1>4,1',
      wood: '1,0>1,1 1,1>2,0 2,0>2,1 2,1>3,1 2,1>3,0 3,0>3,1 2,0>3,1 4,0>4,1 3,0>4,1',
    }),
  },
  {
    id: 'gully', world: 'valley', name: 'Fern Gully', mark: '🌲', panels: 6, step: 2.2, up: 2, down: 2, depth: 6, look: 'forest',
    train: ['engine', 'wagon'], budget: 820, materials: ['wood', 'steel'],
    supports: { '0,0': 'xy', '6,0': 'y' },
    about: 'A longer gap in the deep forest. Every extra step makes the beams work harder.',
    tip: 'The long top beams are squashed the most. Try steel there.',
    learn: 'In a bridge like this the top is squashed and the bottom is pulled, just like a ruler when you bend it.',
    example: join({
      steel: '0,0>1,1 5,1>6,0 1,1>2,1 1,1>2,0 2,1>3,1 3,1>4,1 4,1>5,1 4,0>5,1',
      wood: '1,0>1,1 2,0>2,1 2,1>3,0 3,0>3,1 4,0>4,1 3,0>4,1 5,0>5,1',
    }),
  },
  {
    id: 'bamboo', world: 'coast', name: 'Bamboo Bay', mark: '🎋', panels: 6, step: 2, up: 2, down: 2, depth: 4.5, look: 'jungle',
    train: ['tram', 'coach'], budget: 600, materials: ['wood', 'bamboo', 'steel'], gift: 'bamboo',
    supports: { '0,0': 'xy', '6,0': 'y' },
    about: 'Bamboo grows here. It is light and cheap, but it does not like to be squashed.',
    tip: 'After a test, tap a beam. If it is pulled, bamboo is a bargain.',
    learn: 'People in Asia have built with bamboo for thousands of years. For its weight it can be pulled as hard as some steel!',
    example: join({
      steel: '0,0>1,1 5,1>6,0 1,1>2,1 2,1>3,1 3,1>4,1 4,1>5,1',
      bamboo: '1,0>1,1 1,1>2,0 2,0>2,1 2,1>3,0 3,0>3,1 4,0>4,1 3,0>4,1 5,0>5,1 4,0>5,1',
    }),
  },
  {
    id: 'harbor', world: 'coast', name: 'Harbor Crossing', mark: '⛵', panels: 8, step: 2, up: 3, down: 0, depth: 5, look: 'coast',
    train: ['engine', 'wagon'], budget: 1090, materials: ['wood', 'bamboo', 'steel'],
    supports: { '0,0': 'xy', '8,0': 'y' },
    about: 'Sailing boats pass underneath, so nothing may hang below the road.',
    tip: 'A taller truss is a stronger truss. Try two rows in the middle.',
    learn: 'Twice as tall means about half the force in the long beams. That is why big bridges are so high.',
    example: join({
      steel: '0,0>1,1 1,1>2,2 4,2>5,2 6,2>7,1 7,1>8,0',
      wood: '2,2>3,2 3,2>4,2 5,2>6,2 2,1>3,1 5,1>6,1',
      bamboo: '1,0>1,1 2,0>2,1 2,1>2,2 3,0>3,1 3,1>3,2 4,0>4,1 4,1>4,2 5,0>5,1 5,1>5,2 6,0>6,1 6,1>6,2 7,0>7,1 1,1>2,1 3,1>4,1 4,1>5,1 6,1>7,1 1,1>2,0 2,1>3,0 2,2>3,1 3,1>4,0 3,2>4,1 4,0>5,1 4,1>5,2 5,0>6,1 5,1>6,2 6,0>7,1',
    }),
  },
  {
    id: 'ropes', world: 'coast', name: 'Rope Ridge', mark: '🌉', panels: 6, step: 2.4, up: 3, down: 0, depth: 7, look: 'jungle',
    train: ['tram', 'coach'], budget: 830, materials: ['wood', 'cable', 'steel'], gift: 'cable',
    supports: { '0,0': 'xy', '6,0': 'y', '0,3': 'xy', '6,3': 'xy' },
    about: 'Two old towers stand on the cliffs. Hang the road from them with your new cables.',
    tip: 'Pull a cable from the top of a tower to every dot on the road.',
    learn: 'A cable can only pull. A bridge that hangs from towers on straight cables is called a cable-stayed bridge.',
    example: join({
      cable: '0,3>1,0 0,3>2,0 0,3>3,0 5,0>6,3 4,0>6,3 3,0>6,3',
    }),
  },
  {
    id: 'gale', world: 'coast', name: 'Gale Point', mark: '🌬️', panels: 7, step: 2.2, up: 2, down: 1, depth: 6, look: 'storm',
    train: ['engine', 'coach'], budget: 1010, materials: ['wood', 'bamboo', 'steel'], wind: 9, sag: 0.0135,
    supports: { '0,0': 'xy', '7,0': 'y' },
    about: 'Hold on to your hat! Strong wind pushes the bridge to the left and to the right.',
    tip: 'Wind can turn a push into a pull. The strength check tries both sides for you.',
    learn: 'In 1940 the Tacoma Narrows Bridge twisted itself to pieces in the wind. Bridges are tested in wind tunnels ever since.',
    example: join({
      steel: '0,0>1,1 6,1>7,0 1,1>2,1 1,1>2,0 2,1>3,1 3,1>4,1 4,1>5,1 5,1>6,1 4,0>5,1 5,0>6,1',
      bamboo: '1,0>1,1 3,0>3,1 3,1>4,0 4,0>4,1 3,0>4,1',
      wood: '2,0>2,1 2,1>3,0 5,0>5,1 6,0>6,1',
    }),
  },
  {
    id: 'ships', world: 'coast', name: 'Tall Ships', mark: '🚢', panels: 8, step: 2.4, up: 3, down: 3, depth: 8.5, look: 'coast',
    train: ['engine', 'wagon', 'wagon'], budget: 730, materials: ['wood', 'bamboo', 'cable', 'steel'],
    supports: { '0,0': 'xy', '8,0': 'y', '2,-1': 'xy', '6,-1': 'xy' }, keepOut: [[2, -4, 6, 0]],
    about: 'Two piers may help you, but the big ships need the whole channel between them.',
    tip: 'Bridge the short gaps first. Then make a tall truss over the channel.',
    learn: 'Many harbor bridges have one wide opening in the middle, so that ships have room to steer.',
    example: join({
      steel: '2,-1>2,0 6,-1>6,0',
      bamboo: '0,0>1,1 1,0>1,1 1,1>2,0 1,1>2,1 2,1>3,0 3,0>3,1 2,1>3,1 3,1>4,0 4,0>4,1 4,0>5,1 5,0>5,1 5,1>6,1 5,0>6,1 6,1>7,1 6,0>7,1 7,0>7,1 7,1>8,0',
      wood: '2,0>2,1 3,1>4,1 4,1>5,1 6,0>6,1',
    }),
  },
  {
    id: 'echo', world: 'redrock', name: 'Echo Canyon', mark: '🏜️', panels: 8, step: 2, up: 0, down: 3, depth: 9, look: 'desert',
    train: ['engine', 'wagon', 'wagon'], budget: 810, materials: ['wood', 'stone', 'steel'], gift: 'stone',
    supports: { '0,0': 'xy', '8,0': 'y', '0,-2': 'xy', '8,-2': 'xy' },
    about: 'Eagles nest above, so build below. The canyon walls can help to hold you up.',
    tip: 'An arch pushes its load into the walls. Squashed beams are a perfect job for stone.',
    learn: 'You used the canyon itself to help. Arch bridges have done that for over 2,000 years.',
    example: join({
      stone: '0,-2>1,-1 7,-1>8,-2 1,-1>2,-1 6,-1>7,-1 1,-1>1,0 2,-1>2,0 4,-1>4,0 7,-1>7,0',
      wood: '2,-1>3,-1 3,-1>4,-1 4,-1>5,-1 5,-1>6,-1 3,-1>3,0 5,-1>5,0 6,-1>6,0 0,0>1,-1 2,0>3,-1 3,0>4,-1 4,-1>5,0 5,-1>6,0 7,-1>8,0',
      steel: '1,0>2,-1 6,-1>7,0',
    }),
  },
  {
    id: 'spires', world: 'redrock', name: 'Twin Spires', mark: '🗿', panels: 9, step: 2.8, up: 2, down: 2, depth: 10, look: 'desert',
    train: ['diesel', 'tanker', 'wagon'], budget: 1140, materials: ['wood', 'stone', 'steel'],
    supports: { '0,0': 'xy', '9,0': 'y', '3,-1': 'xy', '6,-1': 'xy' },
    about: 'Two spires of rock turn one giant gap into three small ones.',
    tip: 'Stand the road on both spires first. Then every part is a short bridge.',
    learn: 'Half the gap needs far less than half the material. That is why long bridges stand on many piers.',
    example: join({
      wood: '0,0>1,1 2,1>3,0 1,0>1,1 1,1>2,1 1,1>2,0 2,0>2,1 1,0>2,1 3,0>4,1 5,1>6,0 4,0>4,1 4,1>5,1 4,1>5,0 5,0>5,1 4,0>5,1 6,0>7,1 8,1>9,0 7,0>7,1 7,1>8,1 7,1>8,0 8,0>8,1 7,0>8,1 3,-1>3,0 6,-1>6,0 2,0>3,-1 3,-1>4,0 5,0>6,-1 6,-1>7,0',
    }),
  },
  {
    id: 'arch', world: 'redrock', name: 'Old Stone Arch', mark: '🏛️', panels: 8, step: 2.2, up: 0, down: 3, depth: 10, look: 'canyon',
    train: ['diesel', 'tanker'], budget: 1020, materials: ['wood', 'stone'],
    supports: { '0,0': 'xy', '8,0': 'y', '0,-3': 'xy', '8,-3': 'xy', '0,-1': 'xy', '8,-1': 'xy' },
    about: 'The steel delivery is late. Can you do it the Roman way, with stone and wood?',
    tip: 'Start low on both walls and curve up to the middle. Keep the stone squashed.',
    learn: 'Roman builders used no glue at all in many arches. The stones simply squeeze each other tight.',
    example: join({
      stone: '0,-3>1,-2 1,-2>2,-1 6,-1>7,-2 7,-2>8,-3 2,-1>2,0 6,-1>6,0',
      wood: '2,-1>3,-1 3,-1>4,-1 4,-1>5,-1 5,-1>6,-1 1,-1>1,0 1,-2>1,-1 3,-1>3,0 4,-1>4,0 5,-1>5,0 7,-1>7,0 7,-2>7,-1 0,0>1,-1 0,-1>1,-2 1,0>2,-1 2,0>3,-1 3,0>4,-1 4,-1>5,0 5,-1>6,0 6,-1>7,0 7,-1>8,0 7,-2>8,-1 0,-1>1,-1 7,-1>8,-1',
    }),
  },
  {
    id: 'mesa', world: 'redrock', name: 'Heavy Haul Mesa', mark: '⛏️', panels: 7, step: 2.5, up: 3, down: 1, depth: 8, look: 'canyon',
    train: ['diesel', 'tanker', 'tanker'], budget: 1130, materials: ['wood', 'stone', 'steel'],
    supports: { '0,0': 'xy', '7,0': 'y' },
    about: 'The mine is sending its heaviest train. No ledges, no piers, just you and your truss.',
    tip: 'Build two rows high, and give every red beam steel.',
    learn: 'Engineers always design for more than the heaviest load. The extra strength is called the safety factor.',
    example: join({
      stone: '0,0>1,1 1,1>2,2 2,2>3,2 3,2>4,2 4,2>5,2 5,2>6,1 6,1>7,0',
      wood: '1,0>1,1 2,0>2,1 2,1>2,2 3,0>3,1 3,1>3,2 4,0>4,1 4,1>4,2 5,0>5,1 5,1>5,2 6,0>6,1 1,1>2,1 2,1>3,1 3,1>4,1 4,1>5,1 5,1>6,1 1,1>2,0 2,1>3,0 2,2>3,1 3,1>4,0 3,2>4,1 4,0>5,1 4,1>5,2 5,0>6,1',
    }),
  },
  {
    id: 'grand', world: 'redrock', name: 'Grand Canyon Express', mark: '🚂', panels: 8, step: 3.5, up: 3, down: 1, depth: 14, look: 'canyon',
    train: ['engine', 'wagon', 'wagon'], budget: 1850, materials: ['wood', 'stone', 'steel'],
    supports: { '0,0': 'xy', '8,0': 'y' },
    about: 'The longest gap in the desert. Everything you have learned comes together here.',
    tip: 'Go tall in the middle and low at the ends.',
    learn: 'Long beams buckle sooner, so big trusses add small beams halfway to keep the long ones straight.',
    example: join({
      stone: '0,0>1,1 1,1>2,2 2,2>3,2 3,2>4,2 4,2>5,2 5,2>6,2 6,2>7,1 7,1>8,0',
      wood: '1,0>1,1 2,0>2,1 2,1>2,2 3,0>3,1 3,1>3,2 4,0>4,1 4,1>4,2 5,0>5,1 5,1>5,2 6,0>6,1 6,1>6,2 7,0>7,1 1,1>2,1 2,1>3,1 3,1>4,1 4,1>5,1 5,1>6,1 6,1>7,1 1,1>2,0 2,1>3,0 2,2>3,1 3,1>4,0 3,2>4,1 4,0>5,1 4,1>5,2 5,0>6,1 5,1>6,2 6,0>7,1',
    }),
  },
  {
    id: 'pillar', world: 'peaks', name: 'Pillar Pass', mark: '🏔️', panels: 8, step: 3, up: 2, down: 2, depth: 10, look: 'snow',
    train: ['diesel', 'diesel', 'tanker'], budget: 1230, materials: ['wood', 'steel', 'titanium'], gift: 'titanium',
    supports: { '0,0': 'xy', '8,0': 'y', '4,-1': 'xy' },
    about: 'A rock pillar stands in the middle, and two engines pull the snow train. Meet titanium!',
    tip: 'One titanium beam in the right place beats ten in the wrong place.',
    learn: 'Titanium is as strong as steel but weighs about half as much. Planes and rockets use it too.',
    example: join({
      steel: '0,0>1,1 7,1>8,0 4,-1>4,0 3,0>4,-1 4,-1>5,0',
      wood: '3,1>4,0 1,0>1,1 1,1>2,1 1,1>2,0 2,0>2,1 2,1>3,1 3,0>3,1 2,0>3,1 4,0>5,1 5,0>5,1 5,1>6,1 5,1>6,0 6,0>6,1 6,1>7,1 7,0>7,1 6,0>7,1',
    }),
  },
  {
    id: 'rumble', world: 'peaks', name: 'Rumble Ridge', mark: '💥', panels: 8, step: 2.4, up: 3, down: 2, depth: 9, look: 'snow',
    train: ['express', 'coach', 'coach'], budget: 1570, materials: ['wood', 'cable', 'steel', 'titanium'], quake: 0.35,
    supports: { '0,0': 'xy', '8,0': 'y' },
    about: 'The ground shakes here! An earthquake rattles everything from side to side.',
    tip: 'Heavy bridges get shaken harder. Keep it light, and keep it full of triangles.',
    learn: 'In earthquake country, bridges rest on rubber pads that let the ground move while the road stays calm.',
    example: join({
      steel: '0,0>1,1 1,1>2,2 2,2>3,2 3,2>4,2 4,2>5,2 5,2>6,2 6,2>7,1 7,1>8,0',
      wood: '1,0>1,1 2,0>2,1 2,1>2,2 3,0>3,1 3,1>3,2 4,0>4,1 4,1>4,2 5,0>5,1 5,1>5,2 6,0>6,1 6,1>6,2 7,0>7,1 1,1>2,1 2,1>3,1 3,1>4,1 4,1>5,1 5,1>6,1 6,1>7,1 1,1>2,0 2,1>3,0 2,2>3,1 3,1>4,0 3,2>4,1 4,0>5,1 4,1>5,2 5,0>6,1 5,1>6,2 6,0>7,1',
    }),
  },
  {
    id: 'aurora', world: 'peaks', name: 'Aurora Gorge', mark: '🌌', panels: 10, step: 2.4, up: 3, down: 0, depth: 9, look: 'aurora',
    train: ['diesel', 'tanker', 'coach', 'coach'], budget: 1190, materials: ['wood', 'cable', 'steel', 'titanium'],
    supports: { '0,0': 'xy', '10,0': 'y', '3,3': 'xy', '7,3': 'xy' },
    about: 'Northern lights shine over two towers in the gorge. Hang the night express from them.',
    tip: 'Fan the cables out from the top of each tower, to both sides.',
    learn: 'The towers of a cable bridge are squashed, and the cables are pulled. Each part does what it is best at.',
    example: join({
      cable: '1,0>3,3 2,0>3,3 3,0>3,3 3,3>4,0 3,3>5,0 7,3>9,0 7,3>8,0 7,0>7,3 6,0>7,3 5,0>7,3',
    }),
  },
  {
    id: 'lava', world: 'peaks', name: 'Lava Leap', mark: '🌋', panels: 8, step: 3, up: 3, down: 0, depth: 8, look: 'volcano',
    train: ['diesel', 'tanker', 'wagon'], budget: 1670, materials: ['wood', 'stone', 'steel', 'titanium'],
    supports: { '0,0': 'xy', '8,0': 'y' },
    about: 'Do not look down! Hot lava flows under the road, and the train is loaded with rock.',
    tip: 'Nothing may hang low. Build tall and strengthen the top beams.',
    learn: 'Steel turns soft long before it melts. Bridges near great heat need special paint or concrete to stay cool.',
    example: join({
      stone: '0,0>1,1 1,1>2,2 2,2>3,2 3,2>4,2 4,2>5,2 5,2>6,2 6,2>7,1 7,1>8,0 5,1>6,1',
      wood: '1,0>1,1 2,0>2,1 2,1>2,2 3,0>3,1 3,1>3,2 4,0>4,1 4,1>4,2 5,0>5,1 5,1>5,2 6,0>6,1 6,1>6,2 7,0>7,1 1,1>2,1 2,1>3,1 3,1>4,1 4,1>5,1 6,1>7,1 1,1>2,0 2,1>3,0 2,2>3,1 3,1>4,0 3,2>4,1 4,0>5,1 4,1>5,2 5,0>6,1 6,0>7,1',
      steel: '5,1>6,2',
    }),
  },
  {
    id: 'cloud', world: 'peaks', name: 'Cloud Viaduct', mark: '☁️', panels: 12, step: 2.4, up: 3, down: 3, depth: 13, look: 'snow',
    train: ['diesel', 'express', 'tanker', 'coach'], budget: 1420, materials: ['wood', 'bamboo', 'cable', 'stone', 'steel', 'titanium'], wind: 7,
    supports: { '0,0': 'xy', '12,0': 'y', '4,-2': 'xy', '8,-2': 'xy' },
    about: 'The final challenge: the longest bridge of all, high in the clouds, in the wind.',
    tip: 'Stand on both pillars, brace them with triangles, and finish one part at a time.',
    learn: 'The Millau Viaduct in France is taller than the Eiffel Tower. Its train of trucks drives above the clouds!',
    example: join({
      stone: '0,0>1,1 11,1>12,0 4,-2>4,-1 8,-2>8,-1',
      bamboo: '3,1>4,0 1,0>1,1 1,1>2,0 2,0>2,1 3,0>3,1 2,0>3,1 4,0>5,1 7,1>8,0 5,0>5,1 5,1>6,1 5,1>6,0 6,0>6,1 6,1>7,1 7,0>7,1 6,0>7,1 8,0>9,1 9,0>9,1 9,1>10,0 10,0>10,1 11,0>11,1 10,0>11,1 3,-1>3,0 3,-1>4,-1 5,-1>5,0 4,-1>5,-1 7,-1>7,0 7,-1>8,-1 9,-1>9,0 8,-1>9,-1',
      wood: '1,1>2,1 2,1>3,1 9,1>10,1 10,1>11,1 4,-1>4,0 3,0>4,-1 4,-1>5,0 8,-1>8,0 7,0>8,-1 8,-1>9,0 3,-1>4,-2 4,-2>5,-1 7,-1>8,-2 8,-2>9,-1',
    }),
  },
];

/** Free building: every material, no budget, and any train. It has no example and gives no stars. */
export const PLAYGROUND = {
  id: 'playground', world: 'playground', name: 'Free Build', mark: '🏗️', panels: 10, step: 2.4, up: 4, down: 3, depth: 10, look: 'meadow',
  train: ['engine', 'wagon'], budget: Infinity, materials: ['wood', 'bamboo', 'cable', 'stone', 'steel', 'titanium'], isFree: true,
  supports: { '0,0': 'xy', '10,0': 'y', '0,3': 'xy', '10,3': 'xy', '0,-2': 'xy', '10,-2': 'xy' },
  about: 'Your own building site. Every material, no budget, any train you like.',
  tip: 'Build the longest, tallest or silliest bridge you can think of.',
};
export const TRAINS = [
  { id: 'light', name: 'Light', mark: '🚃', train: ['tram'] },
  { id: 'medium', name: 'Medium', mark: '🚂', train: ['engine', 'wagon'] },
  { id: 'heavy', name: 'Heavy', mark: '🏋️', train: ['diesel', 'tanker', 'tanker'] },
];
