import { mountSession, node, button } from '../shared/kidnet-play.js';
import * as audio from '../shared/audio.js';

const ELEMENTS = {
  air: { name: 'Air', icon: '🌬️', cat: 'Nature', fact: 'Earth’s atmosphere is mostly nitrogen and oxygen, wrapping our planet like a gentle blanket.' },
  water: { name: 'Water', icon: '💧', cat: 'Nature', fact: 'Water is the only everyday substance on Earth found naturally as a solid, liquid, and gas.' },
  earth: { name: 'Earth', icon: '🌍', cat: 'Nature', fact: 'Healthy topsoil is teeming with billions of helpful microbes and earthworms.' },
  fire: { name: 'Fire', icon: '🔥', cat: 'Nature', fact: 'Fire needs three things to burn: heat, fuel, and oxygen.' },
  steam: { name: 'Steam', icon: '♨️', cat: 'Weather', fact: 'When water heats to 100°C it turns into invisible water vapor and misty steam.' },
  mud: { name: 'Mud', icon: '🟤', cat: 'Nature', fact: 'Swallows and potter wasps sculpt cozy nests out of wet mud.' },
  lava: { name: 'Lava', icon: '🌋', cat: 'Nature', fact: 'Molten rock is called magma underground and lava once it reaches the surface.' },
  dust: { name: 'Dust', icon: '✨', cat: 'Nature', fact: 'Tiny dust motes in the sky help water vapor condense into raindrops.' },
  rain: { name: 'Rain', icon: '🌧️', cat: 'Weather', fact: 'Raindrops are actually shaped like tiny hamburger buns as they fall, not teardrops!' },
  cloud: { name: 'Cloud', icon: '☁️', cat: 'Weather', fact: 'A fluffy cumulus cloud can weigh as much as a hundred elephants, yet floats on warm air.' },
  stone: { name: 'Stone', icon: '🪨', cat: 'Nature', fact: 'Rocks slowly recycle over millions of years through the rock cycle.' },
  sand: { name: 'Sand', icon: '🏖️', cat: 'Nature', fact: 'Most beach sand is made of tiny worn-down crystals of quartz and crushed shells.' },
  plant: { name: 'Plant', icon: '🌱', cat: 'Life', fact: 'Plants drink water and breathe carbon dioxide to make food from sunlight.' },
  wind: { name: 'Wind', icon: '💨', cat: 'Weather', fact: 'Wind happens when warm air rises and cooler air rushes in to take its place.' },
  energy: { name: 'Energy', icon: '⚡', cat: 'Inventions', fact: 'Energy cannot be created or destroyed—it only transforms from one kind to another.' },
  brick: { name: 'Brick', icon: '🧱', cat: 'Inventions', fact: 'People have baked clay mud into sturdy bricks for over 9,000 years.' },
  glass: { name: 'Glass', icon: '🪟', cat: 'Inventions', fact: 'Heating silica sand to extreme temperatures melts it into clear, smooth glass.' },
  volcano: { name: 'Volcano', icon: '🗻', cat: 'Nature', fact: 'Volcanoes built whole island chains like Hawaii from the ocean floor upward.' },
  ocean: { name: 'Ocean', icon: '🌊', cat: 'Nature', fact: 'Oceans cover over 70% of Earth and make more than half of the oxygen we breathe.' },
  storm: { name: 'Storm', icon: '⛈️', cat: 'Weather', fact: 'Lightning heats the air around it five times hotter than the surface of the Sun!' },
  rainbow: { name: 'Rainbow', icon: '🌈', cat: 'Weather', fact: 'Raindrops act like tiny glass prisms, splitting white sunlight into seven bright colors.' },
  tree: { name: 'Tree', icon: '🌳', cat: 'Life', fact: 'Trees share nutrients underground through a vast network of friendly fungi.' },
  flower: { name: 'Flower', icon: '🌸', cat: 'Life', fact: 'Bright petals and sweet scents invite bees and butterflies to carry pollen.' },
  metal: { name: 'Metal', icon: '⚙️', cat: 'Inventions', fact: 'Metals are strong, shiny, and conduct both heat and electricity smoothly.' },
  house: { name: 'House', icon: '🏠', cat: 'Inventions', fact: 'Architects design homes for every climate—from thick adobe walls to breezy stilt houses.' },
  mountain: { name: 'Mountain', icon: '⛰️', cat: 'Nature', fact: 'The Himalayas are still growing a few millimeters taller every year!' },
  snow: { name: 'Snow', icon: '❄️', cat: 'Weather', fact: 'Every snowflake starts as a tiny six-sided ice crystal shaped by temperature and humidity.' },
  ice: { name: 'Ice', icon: '🧊', cat: 'Weather', fact: 'Unlike most solids, ice is less dense than liquid water—that is why icebergs float.' },
  forest: { name: 'Forest', icon: '🌲', cat: 'Life', fact: 'Forests are home to over 80% of all land animals, plants, and insects.' },
  wood: { name: 'Wood', icon: '🪵', cat: 'Nature', fact: 'Each ring inside a tree trunk records one year of weather and growth.' },
  boat: { name: 'Boat', icon: '⛵', cat: 'Inventions', fact: 'Boats float because their curved hulls push aside a weight of water equal to their own.' },
  fish: { name: 'Fish', icon: '🐟', cat: 'Life', fact: 'Fish breathe underwater by pulling dissolved oxygen through feathery gills.' },
  bird: { name: 'Bird', icon: '🐦', cat: 'Life', fact: 'Birds have lightweight hollow bones and feathers engineered for soaring flight.' },
  dinosaur: { name: 'Dinosaur', icon: '🦕', cat: 'Life', fact: 'Modern birds are living descendants of small feathered dinosaurs!' },
  fossil: { name: 'Fossil', icon: '🦴', cat: 'Nature', fact: 'Fossils form when minerals slowly replace ancient bones or shells inside rock.' },
  lens: { name: 'Lens', icon: '🔍', cat: 'Inventions', fact: 'Curved lenses bend light rays to magnify tiny bugs or distant planets.' },
  telescope: { name: 'Telescope', icon: '🔭', cat: 'Space', fact: 'Galileo pointed one of the first telescopes at Jupiter and discovered four big moons!' },
  sky: { name: 'Sky', icon: '🌤️', cat: 'Space', fact: 'The daytime sky looks blue because air molecules scatter short blue light waves.' },
  star: { name: 'Star', icon: '⭐', cat: 'Space', fact: 'Every star in the night sky is a giant glowing ball of plasma like our Sun.' },
  sun: { name: 'Sun', icon: '☀️', cat: 'Space', fact: 'Sunlight takes about eight minutes and twenty seconds to race from the Sun to Earth.' },
  moon: { name: 'Moon', icon: '🌙', cat: 'Space', fact: 'The Moon’s gentle gravity pulls on Earth’s oceans to create daily high and low tides.' },
  planet: { name: 'Planet', icon: '🪐', cat: 'Space', fact: 'Saturn’s gorgeous rings are made of billions of sparkling ice and rock chunks.' },
  rocket: { name: 'Rocket', icon: '🚀', cat: 'Space', fact: 'Rockets push hot exhaust downward so Newton’s Third Law pushes the spacecraft skyward.' },
  astronaut: { name: 'Astronaut', icon: '🧑‍🚀', cat: 'Space', fact: 'In microgravity, astronauts actually grow up to two inches taller while in orbit!' },
  galaxy: { name: 'Galaxy', icon: '🌌', cat: 'Space', fact: 'Our Milky Way galaxy contains over 100 billion stars swirling in grand spiral arms.' },
  aurora: { name: 'Aurora', icon: '🌠', cat: 'Space', fact: 'Solar particles dancing with Earth’s upper atmosphere paint glowing curtains of northern lights.' },
  wheat: { name: 'Wheat', icon: '🌾', cat: 'Food', fact: 'Grinding golden wheat grains makes flour for bread, pasta, and pancakes.' },
  flour: { name: 'Flour', icon: '🥣', cat: 'Food', fact: 'Millstones powered by wind or water ground flour for centuries.' },
  dough: { name: 'Dough', icon: '🥟', cat: 'Food', fact: 'Tiny yeast bubbles puff dough up like soft edible sponges.' },
  bread: { name: 'Bread', icon: '🍞', cat: 'Food', fact: 'Warm crusty bread is one of humanity’s oldest shared foods around the world.' },
  fruit: { name: 'Fruit', icon: '🍎', cat: 'Food', fact: 'Fruits protect a plant’s seeds and tempt animals to carry them to new soil.' },
  pie: { name: 'Fruit Pie', icon: '🥧', cat: 'Food', fact: 'Baking fruit inside golden pastry seals in sweet juices and spices.' },
  sugar: { name: 'Honey & Sugar', icon: '🍯', cat: 'Food', fact: 'Honeybees visit millions of flowers to make a single jar of golden honey.' },
  cake: { name: 'Birthday Cake', icon: '🎂', cat: 'Food', fact: 'Baking soda reacts with batter in a warm oven to lift cakes light and fluffy.' },
  cheese: { name: 'Cheese', icon: '🧀', cat: 'Food', fact: 'There are over 1,800 varieties of cheese crafted across the world.' },
  pizza: { name: 'Pizza', icon: '🍕', cat: 'Food', fact: 'Modern Margherita pizza was inspired by the red, white, and green colors of Italy.' },
  icecream: { name: 'Ice Cream', icon: '🍦', cat: 'Food', fact: 'Churning cream while freezing keeps ice crystals tiny so every scoop stays smooth.' },
  bee: { name: 'Honeybee', icon: '🐝', cat: 'Life', fact: 'Bees perform a figure-eight "waggle dance" to tell hive-mates where the best flowers grow.' },
  butterfly: { name: 'Butterfly', icon: '🦋', cat: 'Life', fact: 'Butterflies taste sweet flower nectar using tiny sensors on their feet!' },
  coral: { name: 'Coral Reef', icon: '🪸', cat: 'Life', fact: 'Coral reefs are built by tiny living animals called polyps and shelter 25% of marine life.' },
  whale: { name: 'Blue Whale', icon: '🐋', cat: 'Life', fact: 'The blue whale is the largest animal ever known to live on Earth—bigger than any dinosaur.' },
  frog: { name: 'Frog', icon: '🐸', cat: 'Life', fact: 'Frogs absorb water right through their skin instead of drinking with their mouths.' },
  turtle: { name: 'Sea Turtle', icon: '🐢', cat: 'Life', fact: 'A turtle’s shell is fused right onto its ribs and spine—it cannot crawl out of it.' },
  owl: { name: 'Owl', icon: '🦉', cat: 'Life', fact: 'Special fringed wing feathers let owls glide through the night sky in total silence.' },
  wheel: { name: 'Wheel', icon: '🛞', cat: 'Inventions', fact: 'The earliest wheels were actually potter’s wheels for spinning clay bowls!' },
  windmill: { name: 'Windmill', icon: '🌬️', cat: 'Inventions', fact: 'Modern wind turbines turn clean breeze directly into electricity for towns.' },
  clock: { name: 'Clock', icon: '🕰️', cat: 'Inventions', fact: 'Mechanical clocks use swinging pendulums or tiny vibrating quartz crystals to keep time.' },
  compass: { name: 'Compass', icon: '🧭', cat: 'Inventions', fact: 'A magnetized needle aligns with Earth’s magnetic field to point explorers north.' },
  music: { name: 'Music', icon: '🎵', cat: 'Inventions', fact: 'Every musical note is a steady vibration moving through the air in waves.' },
  guitar: { name: 'Guitar', icon: '🎸', cat: 'Inventions', fact: 'Tighter and shorter strings vibrate faster, making higher pitched musical notes.' },
  book: { name: 'Book', icon: '📖', cat: 'Inventions', fact: 'Paper was invented nearly 2,000 years ago from plant fibers pressed into thin sheets.' },
  robot: { name: 'Friendly Robot', icon: '🤖', cat: 'Inventions', fact: 'Rovers like Perseverance are space robots exploring ancient Martian riverbeds.' },
  kite: { name: 'Kite', icon: '🪁', cat: 'Inventions', fact: 'Kites fly using lift—the same upward airflow principle that lifts airplane wings.' },
  bicycle: { name: 'Bicycle', icon: '🚲', cat: 'Inventions', fact: 'Bicycles are one of the most energy-efficient machines ever invented for moving people.' },
  train: { name: 'Steam Train', icon: '🚂', cat: 'Inventions', fact: 'Early locomotives boiled water into pressurized steam to push heavy iron wheels.' },
  lighthouse: { name: 'Lighthouse', icon: '🗼', cat: 'Inventions', fact: 'Fresnel lenses focus lighthouse lamps so ships can spot rocky coasts miles away.' },
  castle: { name: 'Castle', icon: '🏰', cat: 'Inventions', fact: 'Medieval castles were often bustling villages with bakeries, gardens, and workshops.' },
  island: { name: 'Island', icon: '🏝️', cat: 'Nature', fact: 'Islands often evolve one-of-a-kind animals found nowhere else on the planet.' },
  garden: { name: 'Garden', icon: '🌻', cat: 'Life', fact: 'Companion planting lets friendly flowers protect vegetables from hungry garden pests.' },
  lantern: { name: 'Paper Lantern', icon: '🏮', cat: 'Inventions', fact: 'Warm air inside a lantern is lighter than cool air outside, making sky lanterns drift upward.' },
  snowman: { name: 'Snowman', icon: '⛄', cat: 'Weather', fact: 'Packing moist snow gently melts and refreezes crystals together so snowballs stick.' },
  glacier: { name: 'Glacier', icon: '🏔️', cat: 'Nature', fact: 'Glaciers are slow-moving rivers of ancient compressed snow that carve deep U-shaped valleys.' },
  waterfall: { name: 'Waterfall', icon: '🏞️', cat: 'Nature', fact: 'Angel Falls in Venezuela plunges nearly a kilometer straight down from a flat-topped mountain!' },
  comet: { name: 'Comet', icon: '☄️', cat: 'Space', fact: 'Comets are dusty snowballs from the outer solar system that grow glowing tails near the Sun.' },
  prism: { name: 'Prism', icon: '🔺', cat: 'Inventions', fact: 'Each color of light bends at a slightly different angle when passing through a glass triangle.' },
  campfire: { name: 'Campfire', icon: '🏕️', cat: 'Nature', fact: 'Glowing embers radiate infrared warmth long after the tall yellow flames settle down.' },
  balloon: { name: 'Hot Air Balloon', icon: '🎈', cat: 'Inventions', fact: 'The Montgolfier brothers launched the first hot air balloon flight in 1783.' },
  sailboat: { name: 'Tall Ship', icon: '🚢', cat: 'Inventions', fact: 'Curved sails act like vertical wings so boats can even zigzag upwind!' },
  honeycomb: { name: 'Honeycomb', icon: '🐝', cat: 'Life', fact: 'Bees build hexagonal wax cells because hexagons hold the most honey with the least wax.' },
  treehouse: { name: 'Treehouse', icon: '🏡', cat: 'Inventions', fact: 'Careful treehouse builders use flexible bolts so the living tree can keep growing.' },
  dragonfly: { name: 'Dragonfly', icon: '🪲', cat: 'Life', fact: 'Dragonflies can hover, fly sideways, and even zoom backward with four independent wings!' },
  milk: { name: 'Cream & Milk', icon: '🥛', cat: 'Food', fact: 'Mammals nourish their young with milk packed with calcium for strong growing bones.' },
};

const RAW_RECIPES = [
  ['water', 'fire', 'steam'],
  ['water', 'earth', 'mud'],
  ['earth', 'fire', 'lava'],
  ['air', 'earth', 'dust'],
  ['air', 'water', 'rain'],
  ['air', 'steam', 'cloud'],
  ['lava', 'water', 'stone'],
  ['stone', 'wind', 'sand'],
  ['stone', 'water', 'sand'],
  ['earth', 'rain', 'plant'],
  ['earth', 'water', 'mud'],
  ['air', 'air', 'wind'],
  ['fire', 'air', 'energy'],
  ['mud', 'fire', 'brick'],
  ['sand', 'fire', 'glass'],
  ['lava', 'earth', 'volcano'],
  ['lava', 'mountain', 'volcano'],
  ['water', 'water', 'ocean'],
  ['cloud', 'energy', 'storm'],
  ['rain', 'sun', 'rainbow'],
  ['rain', 'fire', 'rainbow'],
  ['plant', 'earth', 'tree'],
  ['plant', 'rain', 'flower'],
  ['stone', 'fire', 'metal'],
  ['brick', 'brick', 'house'],
  ['earth', 'earth', 'mountain'],
  ['cloud', 'cold', 'snow'],
  ['rain', 'wind', 'snow'],
  ['water', 'snow', 'ice'],
  ['tree', 'tree', 'forest'],
  ['tree', 'metal', 'wood'],
  ['wood', 'water', 'boat'],
  ['ocean', 'plant', 'fish'],
  ['water', 'plant', 'fish'],
  ['air', 'plant', 'bird'],
  ['sky', 'plant', 'bird'],
  ['earth', 'bird', 'dinosaur'],
  ['stone', 'dinosaur', 'fossil'],
  ['earth', 'dinosaur', 'fossil'],
  ['glass', 'glass', 'lens'],
  ['lens', 'star', 'telescope'],
  ['lens', 'sky', 'telescope'],
  ['air', 'cloud', 'sky'],
  ['sky', 'fire', 'sun'],
  ['sky', 'energy', 'star'],
  ['sky', 'stone', 'moon'],
  ['earth', 'star', 'planet'],
  ['metal', 'fire', 'rocket'],
  ['rocket', 'house', 'astronaut'],
  ['star', 'star', 'galaxy'],
  ['sky', 'rainbow', 'aurora'],
  ['storm', 'sun', 'aurora'],
  ['plant', 'sun', 'wheat'],
  ['wheat', 'stone', 'flour'],
  ['flour', 'water', 'dough'],
  ['dough', 'fire', 'bread'],
  ['tree', 'sun', 'fruit'],
  ['dough', 'fruit', 'pie'],
  ['plant', 'energy', 'sugar'],
  ['flower', 'bee', 'sugar'],
  ['dough', 'sugar', 'cake'],
  ['water', 'grass', 'milk'],
  ['plant', 'house', 'milk'],
  ['milk', 'energy', 'cheese'],
  ['dough', 'cheese', 'pizza'],
  ['milk', 'ice', 'icecream'],
  ['milk', 'snow', 'icecream'],
  ['flower', 'air', 'bee'],
  ['flower', 'bird', 'butterfly'],
  ['ocean', 'flower', 'coral'],
  ['ocean', 'fish', 'whale'],
  ['mud', 'fish', 'frog'],
  ['sand', 'fish', 'turtle'],
  ['bird', 'moon', 'owl'],
  ['wood', 'stone', 'wheel'],
  ['house', 'wind', 'windmill'],
  ['wheel', 'metal', 'clock'],
  ['metal', 'star', 'compass'],
  ['air', 'bird', 'music'],
  ['wood', 'music', 'guitar'],
  ['wood', 'plant', 'book'],
  ['metal', 'energy', 'robot'],
  ['wind', 'book', 'kite'],
  ['wheel', 'wheel', 'bicycle'],
  ['steam', 'metal', 'train'],
  ['house', 'ocean', 'lighthouse'],
  ['house', 'stone', 'castle'],
  ['ocean', 'volcano', 'island'],
  ['ocean', 'sand', 'island'],
  ['flower', 'house', 'garden'],
  ['fire', 'book', 'lantern'],
  ['snow', 'earth', 'snowman'],
  ['ice', 'mountain', 'glacier'],
  ['mountain', 'water', 'waterfall'],
  ['ice', 'star', 'comet'],
  ['glass', 'rainbow', 'prism'],
  ['wood', 'fire', 'campfire'],
  ['air', 'fire', 'balloon'],
  ['boat', 'wind', 'sailboat'],
  ['bee', 'house', 'honeycomb'],
  ['tree', 'house', 'treehouse'],
  ['water', 'butterfly', 'dragonfly'],
];

const recipeMap = new Map();
for (const [a, b, res] of RAW_RECIPES) {
  if (!ELEMENTS[a] || !ELEMENTS[b] || !ELEMENTS[res]) continue;
  const key = [a, b].sort().join('+');
  if (!recipeMap.has(key)) recipeMap.set(key, res);
}

const TOTAL_ELEMENTS = Object.keys(ELEMENTS).length;
const CATEGORIES = ['All', 'Nature', 'Weather', 'Life', 'Food', 'Inventions', 'Space'];

const main = node('main', '', 'wide');
const hud = node('div', '', 'hud');
const title = node('h1', 'Pocket Alchemy Lab');
const progressPill = node('span', `4 / ${TOTAL_ELEMENTS} Discovered`, 'pill');
hud.append(title, progressPill);

const grid = node('div', '', 'alchemy-grid');

// Left: Cauldron + fact card + actions
const leftCard = node('section', '', 'card cauldron-box');
const slotsRow = node('div', '', 'slots');
const slotA = node('button', 'Tap an element to place here', 'slot');
const plus = node('div', '+', 'plus');
const slotB = node('button', 'Tap a second element', 'slot');
slotsRow.append(slotA, plus, slotB);

const btnRow = node('div', '', 'row');
const mixBtn = button(btnRow, '✨ Combine!', () => tryCombine(), 'primary');
button(btnRow, 'Clear Cauldron', () => clearSlots());
button(btnRow, '💡 Smart Hint', () => showHint());
button(btnRow, '↻ New Lab', () => resetLab());

const statusEl = node('div', '', 'status');
const factCard = node('div', '', 'fact-card');
const bestEl = node('div', '', 'best');
leftCard.append(slotsRow, btnRow, statusEl, factCard, bestEl);

// Right: Discovered elements tray
const rightCard = node('aside');
const searchInput = node('input', '', 'search-input');
searchInput.type = 'search';
searchInput.placeholder = 'Filter your discovered elements...';
searchInput.setAttribute('aria-label', 'Filter discovered elements');

const tabs = node('div', '', 'tabs');
const tray = node('div', '', 'tray');
rightCard.append(searchInput, tabs, tray);

grid.append(leftCard, rightCard);
main.append(hud, grid);

const live = mountSession(main, bestEl);

let discovered = ['air', 'water', 'earth', 'fire'];
let selectedA = null;
let selectedB = null;
let activeCat = 'All';
let newestId = null;

function showFact(id) {
  const el = ELEMENTS[id];
  if (!el) return;
  factCard.replaceChildren(
    node('strong', `${el.icon} ${el.name}  ·  ${el.cat}`),
    node('p', el.fact),
  );
}

function renderSlots() {
  if (selectedA) {
    const a = ELEMENTS[selectedA];
    slotA.textContent = `${a.icon} ${a.name}`;
    slotA.className = 'slot filled';
  } else {
    slotA.textContent = '1. Pick first element';
    slotA.className = 'slot';
  }
  if (selectedB) {
    const b = ELEMENTS[selectedB];
    slotB.textContent = `${b.icon} ${b.name}`;
    slotB.className = 'slot filled';
  } else {
    slotB.textContent = '2. Pick second element';
    slotB.className = 'slot';
  }
  mixBtn.disabled = !(selectedA && selectedB);
}

function renderTabs() {
  tabs.replaceChildren();
  for (const cat of CATEGORIES) {
    const b = button(tabs, cat, () => {
      activeCat = cat;
      renderTabs();
      renderTray();
    });
    b.setAttribute('aria-pressed', String(activeCat === cat));
    b.style.minHeight = '38px';
    b.style.padding = '4px 10px';
    b.style.fontSize = '13px';
  }
}

function renderTray() {
  tray.replaceChildren();
  const q = searchInput.value.trim().toLowerCase();
  const filtered = discovered
    .filter((id) => ELEMENTS[id])
    .filter((id) => activeCat === 'All' || ELEMENTS[id].cat === activeCat)
    .filter((id) => !q || ELEMENTS[id].name.toLowerCase().includes(q));

  for (const id of filtered) {
    const el = ELEMENTS[id];
    const b = button(tray, `${el.icon} ${el.name}`, () => pickElement(id), id === newestId ? 'el-btn new-glow' : 'el-btn');
    b.title = el.fact;
  }
  progressPill.textContent = `${discovered.length} / ${TOTAL_ELEMENTS} Discovered`;
}

function pickElement(id) {
  audio.pop(66, 1.2);
  showFact(id);
  if (!selectedA) {
    selectedA = id;
  } else if (!selectedB) {
    selectedB = id;
    renderSlots();
    tryCombine();
    return;
  } else {
    selectedA = id;
    selectedB = null;
  }
  renderSlots();
}

function clearSlots() {
  selectedA = null;
  selectedB = null;
  renderSlots();
}

function tryCombine() {
  if (!selectedA || !selectedB) return;
  const key = [selectedA, selectedB].sort().join('+');
  const result = recipeMap.get(key);
  const aName = ELEMENTS[selectedA].name;
  const bName = ELEMENTS[selectedB].name;

  if (result) {
    const resEl = ELEMENTS[result];
    const isNew = !discovered.includes(result);
    if (isNew) {
      discovered.push(result);
      newestId = result;
      live.writeSave({ discovered });
      audio.flourish();
      statusEl.textContent = `NEW DISCOVERY! ${aName} + ${bName} = ${resEl.icon} ${resEl.name}!`;
      live.submit(discovered.length * 10, `${discovered.length} / ${TOTAL_ELEMENTS}`);
    } else {
      audio.chime(72);
      statusEl.textContent = `${aName} + ${bName} makes ${resEl.icon} ${resEl.name} (already in your notebook).`;
    }
    showFact(result);
    selectedA = result;
    selectedB = null;
    renderSlots();
    renderTray();
  } else {
    audio.errorBuzz();
    statusEl.textContent = `${aName} + ${bName} fizzed gently—no new combo. Try another pair or tap Smart Hint!`;
    selectedB = null;
    renderSlots();
  }
}

function showHint() {
  const owned = new Set(discovered);
  const candidates = [];
  for (const [key, res] of recipeMap.entries()) {
    if (owned.has(res)) continue;
    const [a, b] = key.split('+');
    if (owned.has(a) && owned.has(b)) {
      candidates.push([a, b, res]);
    }
  }
  if (candidates.length === 0) {
    statusEl.textContent = 'Amazing! You have discovered every single element in Pocket Alchemy Lab!';
    audio.fanfare();
    return;
  }
  const [a, , res] = candidates[Math.floor(Math.random() * candidates.length)];
  audio.chime(74);
  statusEl.textContent = `Hint: Try mixing ${ELEMENTS[a].icon} ${ELEMENTS[a].name} with something else to create a ${ELEMENTS[res].cat} discovery!`;
}

function resetLab() {
  discovered = ['air', 'water', 'earth', 'fire'];
  newestId = null;
  clearSlots();
  live.writeSave({ discovered });
  statusEl.textContent = 'Fresh notebook! Combine two elements to start discovering.';
  showFact('air');
  renderTray();
}

slotA.onclick = () => {
  selectedA = null;
  renderSlots();
};
slotB.onclick = () => {
  selectedB = null;
  renderSlots();
};
searchInput.oninput = () => renderTray();

live.ready.then(() => {
  const saved = live.loadSave(null);
  if (saved && Array.isArray(saved.discovered) && saved.discovered.length >= 4) {
    discovered = saved.discovered.filter((id) => Boolean(ELEMENTS[id]));
  }
  statusEl.textContent = 'Pick any two elements to mix them in the cauldron—you can even mix an element with itself!';
  showFact(discovered[discovered.length - 1] || 'air');
  renderTabs();
  renderSlots();
  renderTray();
});
