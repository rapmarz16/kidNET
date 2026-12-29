import { Mesh, Node, Points, TAU, clamp, fbm, merge, mix, noise, randomFrom, sheet, shade, smooth, sphere, tube } from '../shared/engine3d.js';
import {
  beetle, bird, butterfly, frog, jellyfish, octopus, scorpion, seal, sloth, snake, spots, swimmer, turtle, walker,
} from './creatures.js';
import {
  anemone, auroraTexture, brainCoral, branchCoral, fern, floe, flower, grass, iceberg, jungleTree, land, layers, leaf, palm, pebbles, rock, starfish,
  tableCoral, tubeSponge, water, waterfall,
} from './scenery.js';

/**
 * The four habitats. Each has its sky colors, and `build()` which returns:
 * - `root`: everything in it
 * - `spots`: what there is to discover. `at` is a node or `() => [x, y, z]`, `when` is a kind of
 *   weather it needs, and `tap` lists the nodes that count as touching it
 * - `move(time, { rain, night })`: moves the animals
 * - `floor(x, z)`: where raindrops land
 */

/** Sends an animal along `path(t)`, facing where it goes. */
function wander(node, path, speed, pace = 1) {
  const step = 0.02;
  return (time) => {
    const t = time * speed;
    const here = path(t);
    const next = path(t + step);
    const [dx, dy, dz] = [next[0] - here[0], next[1] - here[1], next[2] - here[2]];
    node.position = here;
    node.rotation = [-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0];
    node.move?.(time, pace);
  };
}
const solid = (geometry, look) => new Mesh(merge(geometry), { rough: 0.85, rim: 0.08, ...look });

function rainforest() {
  const root = new Node();
  const stream = (z) => 0.55 + Math.sin(z * 1.7 + 0.4) * 0.38;
  const height = (x, z) => {
    const cliff = smooth(-0.82, -1.06, z + (noise(x * 2.2, 5) - 0.5) * 0.24);
    const bed = 1 - smooth(0.16, 0.42, Math.abs(x - stream(z)));
    const low = 0.16 + fbm(x * 1.3, z * 1.3, 2, 3) * 0.26 - bed * 0.42;
    const high = 1.12 + fbm(x * 1.5, z * 1.5, 8, 3) * 0.2 - (1 - smooth(0.12, 0.3, Math.abs(x - 0.34))) * 0.18;
    return mix(low, high, cliff);
  };
  root.add(land(height, (x, y, z, n) => {
    const patch = noise(x * 5, z * 5, 3);
    if (n[1] < 0.72) return shade('#7c6a55', 0.7 + fbm(x * 5, y * 9, z * 5, 3) * 0.6);
    if (y < 0.06) return shade('#a98f62', 0.8 + patch * 0.3);
    return shade(patch > 0.55 ? '#5c9b3e' : '#477f39', 0.8 + fbm(x * 9, z * 9, 1, 3) * 0.45);
  }, layers([[0.09, '#3b2a1d'], [0.4, '#6d4629'], [0.85, '#a5522e'], [1.5, '#c0683a'], [9, '#8a7b70']])));
  root.add(water(height, 0.03, { color: '#3fa6a0', opacity: 0.72 }));
  const pool = new Mesh(sheet(0.7, 0.92, 4, 4).move(0.34, 1.13, -1.54), { color: '#4fb4ae', opacity: 0.8, effect: 'water', rough: 0.12, casts: false }, { order: 2 });
  pool.isPickable = false;
  const falls = waterfall(0.42, 1.2);
  const cascade = new Node({ position: [0.4, 0.58, -0.76], rotation: [-0.13, 0, 0] });
  cascade.add(falls.back, falls.streaks);
  const mist = new Points(Array.from({ length: 34 }, (_, i) => ({ at: [0.4 + (noise(i, 1) - 0.5) * 0.7, 0.05 + noise(i, 2) * 0.24, -0.62 + noise(i, 3) * 0.3], size: 0.09, color: '#e9ffff', opacity: 0.3 })), { twinkle: 0.7, additive: false, order: 4 });
  root.add(pool, cascade, mist);

  const giant = jungleTree(-1.05, height(-1.05, -0.25) - 0.03, -0.25, 2.25, 0.98, 3);
  const trees = [giant, jungleTree(-0.95, height(-0.95, -1.5), -1.5, 1.15, 0.6, 5), jungleTree(1.45, height(1.45, -1.5), -1.5, 1.25, 0.62, 8), jungleTree(1.62, height(1.62, 0.1), 0.1, 1.15, 0.42, 11)];
  const young = palm(1.5, height(1.5, 1.3), 1.3, 0.95, 4);
  root.add(solid([...trees.map(({ wood }) => wood), young.wood]));
  const roof = solid(trees.map(({ leaves }) => leaves), { sway: [0.012, 1.1, 0.8] });
  const random = randomFrom(12);
  const bushes = [];
  for (let i = 0; i < 30; i++) {
    const x = (random() - 0.5) * 3.7;
    const z = -0.6 + random() * 2.4;
    if (Math.abs(x - stream(z)) < 0.44 || (x < -0.2 && x > -1.2 && z > 0.8)) continue;
    bushes.push(fern(x, height(x, z), z, 0.17 + random() * 0.17, ['#4fae3c', '#3c9a55', '#7cc04a'][i % 3], i));
  }
  for (const [x, z, color] of [[-1.7, 0.6, '#ff5d8f'], [-0.35, 0.35, '#ffb02e'], [1.1, 0.95, '#ff6a3c'], [-1.45, 1.6, '#c77dff'], [-0.1, 1.2, '#ff5d8f']]) bushes.push(flower(x, height(x, z), z, 0.2, color));
  // Vines from the tall tree.
  const vines = [[-0.55, -0.1], [-1.5, 0.15], [-1.35, -0.7]].map(([x, z], k) => tube(Array.from({ length: 9 }, (_, i) => [x + Math.sin(i + k) * 0.03, 2.15 - i * 0.12, z + Math.cos(i * 1.3) * 0.03]), 0.012, 5).paint('#4d8a3a'));
  root.add(solid([bushes, young.leaves, vines], { sway: [0.05, 1.7, 0.2], doubleSided: true, rough: 0.6 }), roof);

  // Broad leaves by the water, one of them with a frog on it.
  const seat = [-0.28, height(-0.28, 1.45), 1.45];
  root.add(solid([0, 1, 2, 3, 4].map((i) => leaf(0.62, 0.17, 0.62, i % 2 ? '#58b848' : '#3f9f4a', { lift: 0.95 }).turn('y', i * 1.26 + 0.5).move(...seat)), { doubleSided: true, rough: 0.35 }));
  const hopper = frog();
  hopper.position = [seat[0] + 0.15, seat[1] + 0.21, seat[2] + 0.27];
  hopper.rotation = [0, 0.7, 0];
  hopper.size = 1.15;

  const hanger = sloth();
  const bough = [giant.branch[0] + 0.42, giant.branch[1] - 0.22, giant.branch[2] + 0.32];
  root.add(solid(tube([giant.branch, [bough[0], bough[1] + 0.02, bough[2]], [bough[0] + 0.5, bough[1] + 0.12, bough[2] + 0.22]], (t) => 0.05 - t * 0.025, 8).paint('#7c5f44')));
  hanger.position = [bough[0] + 0.12, bough[1], bough[2] + 0.05];
  hanger.rotation = [0, 1.15, 0];
  const toucan = bird({ body: '#17171c', chest: '#fff0c4', beak: '#ff9620', beakSize: 0.125, face: '#fff0c4', iris: '#1c4f8a', size: 0.72 });
  const morpho = butterfly('#2f8dff', 1.05);
  const jaguar = walker({ body: '#e2a24a', belly: '#f8e3bd', leg: '#dd9c45', long: 0.36, tall: 0.18, wide: 0.145, legs: 0.18, legWide: 0.05, head: 0.13, neck: 0.07, neckUp: 0.03, snout: 0.06, tail: 0.3, tailWide: 0.03, tailTip: '#2b1d14', earSize: 0.045, coat: spots('#e2a24a', '#3a2616') });
  const line = new Node();
  const ants = Array.from({ length: 11 }, (_, i) => {
    const ant = new Node({ size: 1.25 });
    ant.add(new Mesh(merge(
      sphere(0.016, 8, 6).move(0, 0.022, 0.03).paint('#a8401f'), sphere(0.012, 7, 5).move(0, 0.02, 0.006).paint('#8c3318'), sphere(0.02, 8, 6).move(0, 0.024, -0.026).paint('#a8401f'),
      [1, -1].map((side) => [0, 1, 2].map((k) => tube([[0, 0.02, 0.01 - k * 0.008], [side * 0.022, 0.03, 0.02 - k * 0.018], [side * 0.034, 0, 0.026 - k * 0.026]], 0.0025, 4).paint('#6e2812'))),
      i % 3 !== 2 && leaf(0.1, 0.034, 0.1, '#7bd048', { lift: 0.5 }).move(0, 0.045, -0.04),
    ), { doubleSided: true }));
    line.add(ant);
    return ant;
  });
  root.add(hopper, hanger, toucan, morpho, jaguar, line);
  const onGround = (x, z) => [x, Math.max(height(x, z), 0.0), z];
  const fly = wander(morpho, (t) => [0.15 + Math.sin(t) * 1.05, 0.95 + Math.sin(t * 2.3) * 0.22, 0.75 + Math.cos(t * 1.4) * 0.6], 0.5);
  const flight = wander(toucan, (t) => [0.55 + Math.sin(t) * 1.25, 1.85 + Math.sin(t * 2) * 0.18, 0.1 + Math.cos(t) * 0.95], 0.55);
  const prowl = wander(jaguar, (t) => onGround(-1.08 + Math.sin(t) * 0.62, 0.86 + Math.cos(t) * 0.42), 0.42);
  const fireflies = new Points(Array.from({ length: 46 }, (_, i) => ({ at: [(noise(i * 3, 1) - 0.5) * 4.6, 0.3 + noise(i * 3, 2) * 1.2, (noise(i * 3, 3) - 0.2) * 3], size: 0.075, color: '#e8ff7a' })), { twinkle: 1, order: 6 });
  root.add(fireflies);
  return {
    root,
    floor: (x, z) => Math.max(0.03, height(x, z)),
    move(time, { night }) {
      falls.streaks.material.shift = [0, -time * 0.75];
      for (const animal of [hopper, hanger]) animal.move(time);
      fly(time);
      flight(time);
      jaguar.visible = night > 0.35;
      if (jaguar.visible) prowl(time);
      fireflies.opacity = night;
      ants.forEach((ant, i) => {
        const t = (time * 0.035 + i / ants.length) % 1;
        const at = (k) => onGround(-1.85 + k * 1.6, 1.62 + Math.sin(k * 9) * 0.1);
        const [here, next] = [at(t), at(t + 0.01)];
        ant.position = here;
        ant.rotation = [-Math.atan2(next[1] - here[1], 0.016), Math.atan2(next[0] - here[0], next[2] - here[2]), 0];
      });
    },
    spots: [
      { id: 'frog', name: 'Tree frog', mark: '🐸', at: hopper, text: 'Its sticky toes hold on to wet leaves. It sleeps by day and wakes up at night.', more: 'Red eyes that pop open can startle a hungry bird, so the frog has time to jump away.', facts: [['Eats', 'Insects'], ['Home', 'Leaves near water']] },
      { id: 'sloth', name: 'Sloth', mark: '🦥', at: hanger, text: 'The slowest mammal in the world. It hangs upside down and hardly ever climbs down.', more: 'Tiny green plants called algae grow in its fur. That makes a sloth hard to see!', facts: [['Eats', 'Leaves'], ['Sleeps', 'Up to 15 hours in zoos']] },
      { id: 'toucan', name: 'Toucan', mark: '🐦', at: toucan, text: 'Its huge beak is light, because it is mostly air inside. It reaches fruit on thin twigs.', more: 'A toucan can send warm blood into its beak to cool down on a hot day.', facts: [['Eats', 'Fruit and insects'], ['Home', 'Holes in trees']] },
      { id: 'butterfly', name: 'Blue morpho', mark: '🦋', at: morpho, text: 'This butterfly is as wide as your hand. When it closes its wings, it looks like a brown leaf.', more: 'Its wings have no blue color in them at all. Tiny ridges bounce blue light back to you.', facts: [['Eats', 'Juice of old fruit'], ['Home', 'Rainforest']] },
      { id: 'ants', name: 'Leafcutter ants', mark: '🐜', at: () => ants[5].place, tap: [line], text: 'They cut leaves and carry them home like little green sails.', more: 'They do not eat the leaves. They feed them to a fungus garden underground, and eat the fungus!', facts: [['Can carry', 'Many times their own weight'], ['Home', 'Huge nests underground']] },
      { id: 'tree', name: 'Giant tree', mark: '🌳', at: () => [-1.05, 2.5, -0.25], tap: [roof], text: 'The tops of the tall trees make a green roof called the canopy. Most rainforest animals live up there.', more: 'Rainforest trees drink water and breathe it out again. That helps to make the next rain!', facts: [['Can grow', 'Over 60 m tall'], ['Roots', 'Wide, like walls']] },
      { id: 'jaguar', name: 'Jaguar', mark: '🐆', at: jaguar, when: 'night', text: 'A strong and quiet hunter. Its spots look like the shadows of leaves.', more: 'Most cats don’t like water, but jaguars are great swimmers.', facts: [['Eats', 'Meat and fish'], ['Hunts', 'Mostly at dusk and dawn']] },
    ],
  };
}

function reef() {
  const root = new Node();
  const LEVEL = 1.72;
  const height = (x, z) => -0.42 + fbm(x * 1.1, z * 1.1, 4, 3) * 0.4 + smooth(0.2, -1.7, z) * 0.55 * (0.7 + noise(x * 1.6, 2) * 0.6);
  root.add(land(height, (x, y, z) => {
    const ripple = Math.sin(z * 26 + fbm(x * 2, z * 2, 1, 2) * 9) * 0.05;
    return shade('#f1dfb0', 0.86 + ripple + noise(x * 12, z * 12) * 0.12 + y * 0.15);
  }, layers([[0.16, '#efdcab'], [0.42, '#dcc48e'], [0.75, '#d8b79c'], [9, '#b9a08c']])));
  root.add(water(height, LEVEL, { color: '#2ba9d6', opacity: 0.34, side: 0.13 }));

  const still = [];
  const put = (make, x, z, ...rest) => still.push(make(x, height(x, z) - 0.02, z, ...rest));
  put(branchCoral, -1.35, -0.85, 0.8, '#ff7e6b', 2);
  put(branchCoral, 0.6, -1.4, 0.7, '#b47bff', 5);
  put(branchCoral, 1.6, 0.35, 0.5, '#ffa63d', 9);
  put(branchCoral, -1.62, 0.9, 0.42, '#ff86b8', 12);
  put(branchCoral, 1.0, 1.55, 0.34, '#6f9bff', 15);
  put(brainCoral, -0.3, -0.98, 0.42, '#8dc25a');
  put(brainCoral, 1.3, 1.02, 0.24, '#e0a14b');
  put(tableCoral, 1.35, -0.8, 0.52, '#58b9a6');
  put(tableCoral, -0.9, -1.62, 0.44, '#d987c9');
  put(tubeSponge, -0.82, -0.3, 0.5, '#ffcf3f');
  put(tubeSponge, 0.35, -0.72, 0.36, '#ff6f91');
  put(rock, 1.55, -1.6, 0.4, '#8f8a96', 3);
  put(rock, 0.2, -1.8, 0.34, '#8f8a96', 7);
  const corals = solid(still, { rough: 0.6 });
  const [ax, az] = [-0.35, 0.72];
  const home = solid(anemone(ax, height(ax, az), az, 0.42), { sway: [0.18, 1.7, height(ax, az) + 0.12], rough: 0.4, rim: 0.35 });
  const random = randomFrom(5);
  const blades = Array.from({ length: 34 }, (_, i) => {
    const [x, z] = [-1.75 + random() * 1.2, 1.15 + random() * 0.75];
    return grass(x, height(x, z), z, 0.26 + random() * 0.18, '#4fa65c', i, 4);
  });
  const weed = solid(blades, { sway: [0.22, 1.4, -0.3], doubleSided: true });
  const star = solid(starfish(0.62, height(0.62, 1.25) + 0.045, 1.25, 0.2, '#ff7a3a'));
  root.add(corals, home, weed, star, solid(pebbles(50, 9, height, '#e9d3ae', (r) => [(r() - 0.5) * 3.8, (r() - 0.5) * 3.8])));

  const clownPaint = (z, y) => (Math.abs(z - 0.5) < 0.1 || Math.abs(z + 0.02) < 0.11 || Math.abs(z + 0.62) < 0.08 ? '#ffffff' : Math.abs(z - 0.5) < 0.15 || Math.abs(z + 0.02) < 0.16 ? '#2a1712' : y > 0.9 ? '#e0641a' : '#ff8426');
  const clowns = [0, 1].map((i) => {
    const fish = swimmer({ long: 0.17 - i * 0.04, tall: 0.09 - i * 0.02, wide: 0.05 - i * 0.01, paint: clownPaint, fin: '#ff8426', back: 0.07 });
    root.add(fish);
    const y = height(ax, az) + 0.5;
    return wander(fish, (t) => [ax + Math.sin(t + i * 2.6) * 0.3, y + Math.sin(t * 1.7 + i) * 0.09 + i * 0.1, az + Math.cos(t + i * 2.6) * 0.25], 0.8);
  });
  const clownHome = root.children.at(-2);
  const school = Array.from({ length: 13 }, (_, i) => {
    const fish = swimmer({ long: 0.1, tall: 0.062, wide: 0.024, paint: (z) => (z < -0.55 ? '#ffe04a' : '#3f8cff'), fin: '#ffe04a', back: 0.045, eyeSize: 0.013 });
    root.add(fish);
    const [dx, dy, dz] = [noise(i, 1) - 0.5, noise(i, 2) - 0.5, noise(i, 3) - 0.5].map((part) => part * 0.75);
    return { fish, go: wander(fish, (t) => [Math.sin(t) * 1.2 + dx, 0.95 + Math.sin(t * 1.6) * 0.14 + dy * 0.6, -0.35 + Math.cos(t) * 0.85 + dz], 0.42) };
  });
  const paddler = turtle();
  paddler.size = 1.05;
  const glide = wander(paddler, (t) => [Math.sin(t) * 1.28, 1.22 + Math.sin(t * 2.1) * 0.12, 0.3 + Math.cos(t) * 1.05], -0.26);
  const jelly = jellyfish();
  const den = octopus();
  den.size = 0.95;
  root.add(paddler, jelly, den);
  const bubbles = new Points(Array.from({ length: 42 }, (_, i) => ({ at: [[-0.82, 0.35, 1.5][i % 3] + (noise(i, 5) - 0.5) * 0.2, 0, [-0.3, -0.72, -1.4][i % 3] + (noise(i, 6) - 0.5) * 0.2], size: 0.03 + noise(i, 7) * 0.035, color: '#e8fbff', opacity: 0.75 })), { soft: 0.25, additive: false, order: 1 });
  const plankton = new Points(Array.from({ length: 150 }, (_, i) => ({ at: [(noise(i * 2.3, 1) - 0.5) * 4.6, -0.1 + noise(i * 2.3, 2) * 1.75, (noise(i * 2.3, 3) - 0.5) * 4.6].map((part, axis) => (axis === 1 ? part : clamp(part, -1.95, 1.95))), size: 0.045, color: i % 3 ? '#4fe6ff' : '#8effc0' })), { twinkle: 0.9, order: 6 });
  root.add(bubbles, plankton);
  return {
    root,
    floor: () => LEVEL,
    move(time, { night, rain }) {
      clowns.forEach((go) => go(time));
      school.forEach(({ go }) => go(time));
      glide(time);
      jelly.position = [0.95 + Math.sin(time * 0.24) * 0.35, 0.95 + Math.sin(time * 0.5) * 0.18, 1.15 + Math.cos(time * 0.2) * 0.25];
      jelly.move(time);
      // The octopus comes out of the rocks when it is dark.
      const out = smooth(0.2, 0.9, night);
      den.visible = out > 0.02;
      den.position = [mix(0.5, 0.28, out), height(0.28, 1.0) + 0.02, mix(-0.3, 0.12, out)];
      den.size = 0.95 * (0.2 + out * 0.8);
      den.move(time);
      plankton.opacity = night;
      for (let i = 0; i < bubbles.count; i++) {
        const t = (time * (0.16 + noise(i, 8) * 0.12) + noise(i, 9) * 7) % 1;
        bubbles.positions[i * 3 + 1] = mix(-0.1, LEVEL - 0.04, t);
      }
      bubbles.touch();
      root.rotation[2] = Math.sin(time * 1.3) * 0.004 * rain;
    },
    spots: [
      { id: 'clownfish', name: 'Clownfish', mark: '🐠', at: () => [ax, height(ax, az) + 0.5, az], tap: [home, clownHome], text: 'Its house is an anemone. The arms sting other fish, but not the clownfish!', more: 'The clownfish chases away fish that nibble the anemone. They look after each other.', facts: [['Eats', 'Plankton and algae'], ['Home', 'Sea anemones']] },
      { id: 'coral', name: 'Coral', mark: '🪸', at: () => [-1.35, 0.55, -0.85], tap: [corals], text: 'Coral looks like a plant or a rock, but it is made by thousands of tiny animals.', more: 'When the sea gets too warm, coral turns white and sick. Keeping our planet cool keeps reefs colorful.', facts: [['Grows', 'About 1 to 10 cm a year'], ['Home to', 'A quarter of all sea life']] },
      { id: 'turtle', name: 'Sea turtle', mark: '🐢', at: paddler, text: 'It flies through the water with its flippers, and comes up to breathe air.', more: 'A mother turtle often swims back to the same beach where she hatched to lay her own eggs.', facts: [['Eats', 'Seagrass, sponges and jellyfish'], ['Can live', 'Over 50 years']] },
      { id: 'school', name: 'School of fish', mark: '🐟', at: () => school[0].fish.place, tap: school.map(({ fish }) => fish), text: 'Little fish swim close together. A big fish finds it hard to pick just one!', more: 'Each fish feels the water move with a line of tiny sensors down its side. That is how they all turn at once.', facts: [['Eats', 'Plankton and algae'], ['Called', 'A school or a shoal']] },
      { id: 'jellyfish', name: 'Jellyfish', mark: '🪼', at: jelly, text: 'It has no brain, no bones and no heart. It swims by opening and closing like an umbrella.', more: 'Jellyfish were in the sea long before the first dinosaurs.', facts: [['Made of', 'Mostly water'], ['Eats', 'Plankton and small fish']] },
      { id: 'starfish', name: 'Sea star', mark: '⭐', at: () => [0.62, 0.0, 1.25], tap: [star], text: 'It walks on hundreds of tiny tube feet under its arms.', more: 'If a sea star loses an arm, it can grow a new one!', facts: [['Eats', 'Mussels, algae and more'], ['Is it a fish?', 'No!']] },
      { id: 'octopus', name: 'Octopus', mark: '🐙', at: den, when: 'night', text: 'Eight arms, three hearts and blue blood! It hides by day and hunts at night.', more: 'An octopus can change its color and its skin in less than a second to look like a rock.', facts: [['Eats', 'Crabs and shellfish'], ['Clever?', 'Very! It can open jars']] },
    ],
  };
}

function tundra() {
  const root = new Node();
  const shore = (z) => 0.35 + Math.sin(z * 1.4 + 1) * 0.3;
  const height = (x, z) => {
    const isLand = smooth(0.2, -0.24, x - shore(z) + (noise(x * 3, z * 3) - 0.5) * 0.2);
    const hill = smooth(0.4, -1.8, z) * smooth(0.3, -1.7, x) * 0.62;
    return mix(-0.78 + fbm(x * 2, z * 2, 1, 2) * 0.16, 0.2 + fbm(x * 1.4, z * 1.4, 6, 3) * 0.2 + hill, isLand);
  };
  const isMeadow = (x, z) => smooth(0.72, 0.3, Math.hypot(x + 1.25, z - 1.3)) + (noise(x * 4, z * 4) - 0.5) * 0.5 > 0.5;
  root.add(land(height, (x, y, z, n) => {
    if (y < -0.1) return shade('#6f8b98', 0.8 + noise(x * 6, z * 6) * 0.3);
    if (isMeadow(x, z)) return shade(noise(x * 8, z * 8, 2) > 0.5 ? '#97a05c' : '#b08c54', 0.8 + noise(x * 16, z * 16) * 0.35);
    return n[1] < 0.7 ? '#bcd9e8' : shade('#f6fbff', 0.93 + fbm(x * 6, z * 6, 2, 3) * 0.12);
  }, layers([[0.12, '#eaf6fd'], [0.34, '#7a5b41'], [0.95, '#9fc4d6'], [9, '#87a9bd']], 0.05)));
  root.add(water(height, 0, { color: '#2f7fa8', opacity: 0.66, side: 0.36 }));
  const ice = solid([iceberg(1.5, 0.05, -1.4, 0.55, 3), iceberg(0.95, 0, -1.72, 0.3, 8), floe(1.22, 0.02, 0.72, 0.46, 2), floe(1.72, 0.01, 1.52, 0.24, 5), floe(0.86, 0.01, 1.62, 0.2, 9), floe(1.7, 0.01, -0.35, 0.2, 12)], { rough: 0.25, shine: 1.4, rim: 0.3 });
  root.add(ice);
  const stones = solid([rock(-0.62, height(-0.62, 0.12), 0.12, 0.24, '#8a919b', 4), rock(-1.75, height(-1.75, 0.4), 0.4, 0.17, '#8a919b', 9), rock(-1.6, height(-1.6, -1.6), -1.6, 0.5, '#939ba6', 14, 0.9), rock(-0.75, height(-0.75, -1.75), -1.75, 0.34, '#939ba6', 18)]);
  const random = randomFrom(4);
  const blooms = [];
  for (let i = 0; i < 38; i++) {
    const [x, z] = [-1.9 + random() * 1.4, 0.75 + random() * 1.15];
    if (!isMeadow(x, z)) continue;
    blooms.push(i % 3 ? flower(x, height(x, z), z, 0.085 + random() * 0.05, ['#c86bff', '#ffe26a', '#ff8fbf', '#ffffff'][i % 4]) : grass(x, height(x, z), z, 0.12, '#a9a55a', i, 5));
  }
  const meadow = solid(blooms, { sway: [0.12, 3, 0.2], doubleSided: true });
  root.add(stones, meadow);

  const bear = walker({ body: '#fbf6e9', belly: '#f1e8d4', leg: '#f6efdf', long: 0.44, tall: 0.235, wide: 0.2, legs: 0.22, legWide: 0.082, head: 0.155, neck: 0.12, neckUp: 0.05, snout: 0.09, snoutColor: '#f1e8d4', tail: 0.05, tailWide: 0.035, tailTip: '#fbf6e9', earSize: 0.045 });
  const fox = walker({ body: '#ffffff', belly: '#f2f6fa', leg: '#eef3f8', long: 0.2, tall: 0.105, wide: 0.085, legs: 0.12, legWide: 0.027, head: 0.085, neck: 0.05, neckUp: 0.05, snout: 0.06, tail: 0.26, tailWide: 0.055, tailTip: '#ffffff', ears: 'pointed', earSize: 0.04 });
  const owl = bird({ body: '#fbfbf7', chest: '#ffffff', beak: '#3a3a40', beakSize: 0.022, wing: '#eceae2', iris: '#f2b81c', size: 0.85 });
  owl.position = [-0.62, height(-0.62, 0.12) + 0.15, 0.12];
  owl.rotation = [0, 0.5, 0];
  const lounger = seal();
  lounger.position = [1.2, 0.09, 0.74];
  lounger.rotation = [0, 0.9, 0];
  const narwhal = swimmer({ long: 0.42, tall: 0.13, wide: 0.12, paint: (z, y) => (y < -0.25 ? '#e9eef0' : noise(z * 9, y * 9, 2) > 0.5 ? '#6f8290' : '#a7b7c0'), fin: '#6f8290', back: 0.02, flat: true, horn: 0.5, eyeAt: 0.74, eyeSize: 0.016 });
  root.add(bear, fox, owl, lounger, narwhal);
  const onSnow = (x, z) => [x, Math.max(0.02, height(x, z)), z];
  const plod = wander(bear, (t) => onSnow(-0.95 + Math.sin(t) * 0.52, -0.62 + Math.cos(t) * 0.42), 0.26);
  const trot = wander(fox, (t) => onSnow(-0.72 + Math.sin(t) * 0.55, 0.98 + Math.cos(t) * 0.58), -0.5);
  const dive = wander(narwhal, (t) => [1.28 + Math.sin(t) * 0.36, -0.13 + Math.max(0, Math.sin(t * 2)) * 0.13, 0.05 + Math.cos(t) * 1.2], 0.3);
  const map = auroraTexture();
  const curtains = [[0, -1.9, 0.0, 1.15], [0.4, -2.5, 0.5, 1.4]].map(([x, z, phase, tall], k) => {
    const wave = sheet(6.2, tall, 48, 1).turn('x', Math.PI / 2);
    const p = wave.positions;
    for (let i = 0; i < p.length; i += 3) p[i + 2] += Math.sin(p[i] * 1.5 + phase * 4) * 0.4;
    wave.touch();
    const curtain = new Mesh(wave, { map, unlit: true, additive: true, doubleSided: true, opacity: 0, casts: false, fog: false }, { position: [x, 2.35 + k * 0.35, z], order: 5 });
    root.add(curtain);
    return curtain;
  });
  return {
    root,
    snows: true,
    floor: (x, z) => Math.max(0, height(x, z)),
    move(time, { night }) {
      plod(time);
      trot(time);
      dive(time);
      owl.move(time, Math.sin(time * 0.4) > 0.9 ? 1 : 0);
      lounger.move(time);
      curtains.forEach((curtain, k) => {
        curtain.visible = night > 0.05;
        curtain.material.opacity = night * (0.75 + Math.sin(time * 0.9 + k * 2) * 0.2);
        curtain.material.shift = [Math.sin(time * 0.11 + k) * 0.06, 0];
        curtain.position[0] = Math.sin(time * 0.17 + k * 2) * 0.3;
      });
    },
    spots: [
      { id: 'polar-bear', name: 'Polar bear', mark: '🐻‍❄️', at: bear, text: 'The biggest bear of all. Thick fur and fat keep it warm on the ice.', more: 'Under its white fur, a polar bear has black skin!', facts: [['Eats', 'Mostly seals'], ['Swims', 'For hours']] },
      { id: 'fox', name: 'Arctic fox', mark: '🦊', at: fox, text: 'White in winter, brown in summer. It is always dressed to hide!', more: 'It uses its fluffy tail like a blanket when it sleeps.', facts: [['Eats', 'Lemmings, birds and leftovers'], ['Hears', 'Mice under the snow']] },
      { id: 'owl', name: 'Snowy owl', mark: '🦉', at: owl, text: 'This owl hunts by day as well as by night, because Arctic summer has no dark nights.', more: 'It has feathers all the way down to its toes, like fluffy slippers.', facts: [['Eats', 'Lemmings'], ['Nests', 'On the ground']] },
      { id: 'seal', name: 'Seal', mark: '🦭', at: lounger, text: 'It rests on the ice and dives for fish. A thick layer of fat, called blubber, keeps it warm.', more: 'Seals can sleep in the water, and come up to breathe without waking up.', facts: [['Eats', 'Fish and squid'], ['Dives', 'For many minutes']] },
      { id: 'narwhal', name: 'Narwhal', mark: '🐋', at: narwhal, text: 'A real whale with a long, twisted tusk. People call it the unicorn of the sea.', more: 'The tusk is a tooth! It can grow up to 3 meters long, and it can feel the water around it.', facts: [['Eats', 'Fish and squid'], ['Dives', 'Over 1 km deep']] },
      { id: 'flowers', name: 'Tundra flowers', mark: '🌼', at: () => [-1.3, 0.42, 1.4], tap: [meadow], text: 'Summer is short and cold here, so plants stay small and grow close to the ground.', more: 'Under the ground lies soil that stays frozen all year. It is called permafrost. Look for it in the cut side!', facts: [['Height', 'Often only a few cm'], ['Bloom', 'In June and July']] },
      { id: 'aurora', name: 'Northern lights', mark: '🌌', at: () => [0.2, 2.75, -1.6], tap: curtains, when: 'night', text: 'Tiny bits from the Sun hit the air high above us and make it glow green and purple.', more: 'The far south has them too. There they are called the southern lights.', facts: [['Height', 'About 100 km or more'], ['Real name', 'Aurora borealis']] },
    ],
  };
}

function desert() {
  const root = new Node();
  const [px, pz] = [0.55, 0.62];
  const height = (x, z) => {
    const dune = (at, size) => Math.exp(-(((z - at + Math.sin(x * 1.1) * 0.25) / size) ** 2));
    const crest = dune(-1.35, 0.42) * 0.72 * (0.7 + noise(x * 0.9, 3) * 0.6) + dune(-0.45, 0.3) * 0.22 * smooth(0.9, -1.4, x);
    const bowl = 1 - smooth(0.42, 0.86, Math.hypot((x - px) * 0.85, z - pz));
    return 0.14 + crest + fbm(x * 1.2, z * 1.2, 9, 3) * 0.14 - bowl * 0.5;
  };
  root.add(land(height, (x, y, z) => {
    const away = Math.hypot((x - px) * 0.85, z - pz);
    const ripple = Math.sin((z * 1.0 + Math.sin(x * 2) * 0.12) * 58 + noise(x * 3, z * 3) * 5) * 0.035;
    const sand = shade('#f0c077', 0.92 + ripple + (y - 0.2) * 0.14 + noise(x * 20, z * 20) * 0.05);
    const green = clamp(smooth(1.02, 0.72, away + (noise(x * 7, z * 7) - 0.5) * 0.4) * (y > -0.05 ? 1 : 0));
    return sand.map((part, i) => mix(part, [0.45, 0.62, 0.28][i] * (0.85 + noise(x * 18, z * 18) * 0.3), green * 0.85));
  }, layers([[0.3, '#eab66c'], [0.55, '#d99a53'], [0.85, '#c67b43'], [1.2, '#ddb27d'], [9, '#a9694a']])));
  const pool = water(height, 0.0, { color: '#2fa3b5', opacity: 0.78 });
  root.add(pool[1]);

  const palms = [[1.35, -0.3, 1.5, 2, true], [1.7, 0.3, 1.05, 5, true], [0.12, -0.3, 1.3, 7, true], [1.75, -0.75, 0.8, 10, false]].map(([x, z, tall, seed, fruit]) => palm(x, height(x, z) - 0.03, z, tall, seed, { fruit, color: '#6aa84c' }));
  const wood = solid(palms.map((one) => one.wood));
  const random = randomFrom(21);
  const reeds = Array.from({ length: 26 }, (_, i) => {
    const a = random() * TAU;
    const r = 0.68 + random() * 0.18;
    const [x, z] = [px + Math.sin(a) * r / 0.85, pz + Math.cos(a) * r];
    return z < 1.92 && x < 1.92 && grass(x, height(x, z) - 0.01, z, 0.16 + random() * 0.16, '#79b04a', i, 6);
  });
  const fronds = solid([palms.map((one) => one.leaves), reeds], { sway: [0.035, 1.3, 0.2], doubleSided: true, rough: 0.55 });
  root.add(wood, fronds, solid([rock(-1.55, height(-1.55, 1.5), 1.5, 0.3, '#c98757', 2, 0.9), rock(-1.12, height(-1.12, 1.72), 1.72, 0.19, '#d3925f', 6), rock(-1.75, height(-1.75, -0.2), -0.2, 0.17, '#c98757', 11)]));
  // Seeds wait in the sand for years. When it rains they flower.
  const blooms = Array.from({ length: 34 }, (_, i) => {
    const [x, z] = [-1.85 + random() * 1.7, -0.2 + random() * 1.75];
    const holder = new Node({ position: [x, height(x, z), z], size: 0.001 });
    holder.add(solid(flower(0, 0, 0, 0.13 + random() * 0.1, ['#ff6fae', '#ffd447', '#ffffff', '#b27bff'][i % 4]), { sway: [0.15, 2.5, 0] }));
    return holder;
  });
  root.add(blooms);

  const camel = walker({ body: '#cf9a5b', belly: '#d9ab70', leg: '#c48e50', long: 0.42, tall: 0.23, wide: 0.17, legs: 0.5, legWide: 0.05, head: 0.115, neck: 0.3, neckUp: 0.4, snout: 0.1, snoutColor: '#ddb27a', hump: 0.2, tail: 0.2, tailWide: 0.022, tailTip: '#6e4a28', earSize: 0.035, nose: '#6e4a28' });
  camel.size = 0.88;
  const fennec = walker({ body: '#f1cf95', belly: '#fff3dc', leg: '#efcb90', long: 0.17, tall: 0.09, wide: 0.075, legs: 0.11, legWide: 0.023, head: 0.085, neck: 0.04, neckUp: 0.05, snout: 0.045, snoutColor: '#fff3dc', tail: 0.2, tailWide: 0.042, tailTip: '#4a3524', ears: 'pointed', earSize: 0.105 });
  const viper = snake();
  const sting = scorpion();
  const roller = beetle();
  root.add(camel, fennec, viper, sting, roller);
  const onSand = (x, z) => [x, height(x, z), z];
  const amble = wander(camel, (t) => onSand(-0.95 + Math.sin(t) * 0.55, 0.62 + Math.cos(t) * 0.32), 0.24);
  const scout = wander(fennec, (t) => onSand(-0.8 + Math.sin(t) * 0.9, 1.35 + Math.cos(t) * 0.35), -0.5);
  const slide = wander(viper, (t) => onSand(-0.55 + Math.sin(t) * 0.85, -0.78 + Math.cos(t) * 0.12), 0.24);
  const push = wander(roller, (t) => onSand(0.2 + Math.sin(t) * 0.75, 1.72 + Math.cos(t) * 0.12), 0.2);
  sting.position = onSand(-1.72, 0.85);
  sting.position[1] += 0.01;
  sting.rotation = [0, 1.1, 0];
  sting.size = 1.15;
  let bloom = 0;
  return {
    root,
    floor: (x, z) => Math.max(0, height(x, z)),
    move(time, { night, rain }, seconds) {
      amble(time);
      slide(time);
      push(time);
      fennec.visible = sting.visible = night > 0.35;
      if (night > 0.35) {
        scout(time);
        sting.move(time);
      }
      bloom = clamp(bloom + seconds * (rain > 0.6 ? 0.45 : rain < 0.2 ? -0.05 : 0));
      blooms.forEach((one, i) => {
        one.size = Math.max(0.001, smooth(i / 60, i / 60 + 0.45, bloom));
        one.visible = one.size > 0.01;
      });
    },
    spots: [
      { id: 'camel', name: 'Camel', mark: '🐪', at: camel, text: 'It stores fat in its hump, not water. The fat gives it energy on long walks.', more: 'Camels have three eyelids and two rows of long lashes to keep the sand out.', facts: [['Eats', 'Tough and thorny plants'], ['Drinks', 'Up to 100 liters at once']] },
      { id: 'oasis', name: 'Oasis', mark: '💧', at: () => [px, 0.08, pz], tap: [pool[1]], text: 'Water from deep underground comes up here. Wherever there is water, the desert is full of life.', more: 'Some of the water under the Sahara fell as rain thousands of years ago.', facts: [['Water from', 'Underground'], ['Home to', 'Palms, birds and people']] },
      { id: 'palm', name: 'Date palm', mark: '🌴', at: () => [1.35, 1.75, -0.3], tap: [wood, fronds], text: 'Its roots reach down to the water. Sweet, sticky dates grow under its leaves.', more: 'A seed that was about 2,000 years old grew into a date palm! People named it Methuselah.', facts: [['Gives', 'Dates and shade'], ['Grows', 'Over 20 m tall']] },
      { id: 'snake', name: 'Horned viper', mark: '🐍', at: viper, text: 'It throws its body sideways over the hot sand. This is called sidewinding.', more: 'It wriggles down into the sand until only its eyes and horns stick out.', facts: [['Eats', 'Lizards and mice'], ['Danger', 'It has venom']] },
      { id: 'beetle', name: 'Dung beetle', mark: '🪲', at: roller, text: 'It rolls balls of dung, feeds on them and lays its eggs in them. A very useful cleaner!', more: 'Some dung beetles find their way at night by looking at the Milky Way.', facts: [['Eats', 'Dung'], ['Can push', 'Much more than its own weight']] },
      { id: 'flowers', name: 'Desert flowers', mark: '🌸', at: () => [-1.05, height(-1.05, 0.95) + 0.22, 0.95], tap: blooms, when: 'rain', text: 'Seeds sleep in the dry sand, sometimes for years. When rain comes, they wake up and bloom!', more: 'Some deserts turn pink, yellow and white after good rain. People travel far to see it.', facts: [['Wait for', 'Rain'], ['Live', 'Only a few weeks']] },
      { id: 'fennec', name: 'Fennec fox', mark: '🦊', at: fennec, when: 'night', text: 'The smallest fox in the world, with the biggest ears for its size. They let heat out and hear tiny sounds.', more: 'Fur under its feet protects it from hot sand.', facts: [['Eats', 'Insects, plants and mice'], ['Sleeps', 'In a cool den by day']] },
      { id: 'scorpion', name: 'Scorpion', mark: '🦂', at: sting, when: 'night', text: 'It hides under rocks by day and comes out when it is cool. The sting is at the end of its tail.', more: 'Scorpions glow blue-green under ultraviolet light. Nobody is quite sure why!', facts: [['Eats', 'Insects and spiders'], ['Legs', 'Eight, like a spider']] },
    ],
  };
}

export const WORLDS = [
  {
    id: 'rainforest', name: 'Rainforest', mark: '🌴', build: rainforest, rainName: 'Rainy', noun: 'rainforest',
    about: 'Warm and wet all year. More kinds of plants and animals live here than anywhere else on land.',
    sky: { day: ['#8fd3dc', '#cfeee0', '#e9efcf'], rain: ['#5f7f86', '#90aaa6', '#a9b9a4'], night: ['#0b1c33', '#18384a', '#1f3f3c'] },
  },
  {
    id: 'reef', name: 'Coral reef', mark: '🐠', build: reef, rainName: 'Rainy', noun: 'reef',
    about: 'A busy city under the sea, built by tiny coral animals in warm, clear, sunny water.',
    sky: { day: ['#7fcdf0', '#c4ecf4', '#f3ead0'], rain: ['#5c7d92', '#8facb9', '#a7bbbd'], night: ['#0a1838', '#16315c', '#1a3a5a'] },
  },
  {
    id: 'tundra', name: 'Arctic', mark: '❄️', build: tundra, rainName: 'Snowy', noun: 'Arctic',
    about: 'The cold, treeless land and icy sea at the top of the world. The ground stays frozen underneath.',
    sky: { day: ['#a9cdea', '#dcebf5', '#f7eee6'], rain: ['#8496a8', '#b1bfca', '#c9d2d8'], night: ['#070f2a', '#102348', '#1b3350'] },
  },
  {
    id: 'desert', name: 'Desert', mark: '🏜️', build: desert, rainName: 'Rainy', noun: 'desert',
    about: 'Hardly any rain falls here. Days are very hot and nights can be freezing. Life gathers round the oasis.',
    sky: { day: ['#79c0e6', '#f3dcae', '#f6cf95'], rain: ['#75808c', '#b3a591', '#bfa98a'], night: ['#0f1438', '#2b2a58', '#4a3a58'] },
  },
];
