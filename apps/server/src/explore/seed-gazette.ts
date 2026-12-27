export interface SeedArticle {
  /** Stable, and also the order in which articles take turns. */
  id: string;
  category: 'fun_fact' | 'trivia' | 'riddle' | 'featured_article';
  title: string;
  body: string;
  answer?: string;
  minAge: number;
}

type Entry = Omit<SeedArticle, 'id' | 'category'>;

/** Links stay on this KidNet: another Explore Wing exhibit, or a search of the local encyclopedia. */
const visit = (slug: string, label: string) => `\n\n[${label}](/apps/${slug}/)`;
const lookUp = (term: string) =>
  `\n\n[Look up “${term}”](/kiwix/search?pattern=${encodeURIComponent(term)})`;

const DINOS = visit('pocket-museum-dinosaurs', 'Visit Dino Bone Hall');
const OCEAN = visit('pocket-museum-ocean', 'Dive into the Deep Ocean Trench');
const SPACE = visit('pocket-museum-space', 'Open the Backyard Space Observatory');
const ATLAS = visit('offline-atlas', 'Find it on the World Atlas');

const FEATURED: Entry[] = [
  {
    title: 'The Squirrel Who Planted a Forest',
    minAge: 4,
    body:
      'Every autumn, squirrels hide acorns in the ground, one here and one there. They are saving snacks for winter.\n\n' +
      'A squirrel has a very good memory and a very good nose, but it does not dig up every single acorn. The forgotten ones stay tucked in the soil. When spring rain comes, some of them sprout!\n\n' +
      '**So a squirrel is a gardener by accident.** Next time you see a tall oak, imagine the small, busy paws that may have planted it.' +
      lookUp('squirrel'),
  },
  {
    title: 'How Bees Give Directions by Dancing',
    minAge: 4,
    body:
      'When a honeybee finds a patch of good flowers, she flies home and dances for her sisters.\n\n' +
      'She waggles in a straight line, loops back, and does it again. The direction of the waggle tells the other bees which way to fly, compared with the Sun. A longer waggle means the flowers are farther away.\n\n' +
      '**Try it:** hide a toy, then give a friend directions without talking. Can you invent a dance that works?' +
      lookUp('honey bee'),
  },
  {
    title: 'A Night with the Backyard Moon',
    minAge: 4,
    body:
      'The Moon does not make its own light. It is a big ball of rock, and we see it because the Sun shines on it.\n\n' +
      'As the Moon travels around Earth, we see different amounts of its sunny side. Sometimes it looks like a thin smile, and sometimes like a round coin.\n\n' +
      '**Try it:** draw the Moon tonight, then again in three days. What changed?' +
      SPACE,
  },
  {
    title: 'The Animal That Carries a Hotel',
    minAge: 7,
    body:
      'A sloth moves so slowly that tiny green algae grow in its fur. The green tint helps it hide among the leaves.\n\n' +
      'It is not alone in there, either. Small moths live in the fur too, along with beetles and other little guests. Scientists call this kind of sharing an **ecosystem**, and this one happens to hang upside down.\n\n' +
      'Three-toed sloths climb down from their trees only about once a week, to go to the bathroom.' +
      ATLAS,
  },
  {
    title: 'Mary Anning, Fossil Finder',
    minAge: 7,
    body:
      'More than 200 years ago, a girl named Mary Anning searched the cliffs of Lyme Regis in England for fossils to sell. Winter storms made the cliffs crumble, and that uncovered new treasures.\n\n' +
      'When she was about 12, she and her brother Joseph uncovered the skeleton of an **ichthyosaur**, a sea reptile shaped a little like a dolphin. Later she found the first complete plesiosaur.\n\n' +
      'She taught herself so much that famous scientists came to her with their questions.' +
      DINOS,
  },
  {
    title: 'Why Is the Sea Salty?',
    minAge: 7,
    body:
      'Rain is very slightly acidic, so it slowly wears away rocks on land. Rivers carry tiny amounts of the minerals from those rocks down to the sea.\n\n' +
      'When the Sun warms the ocean, water rises as vapour, but the salt stays behind. After billions of years, there is a lot of it: about **35 grams in every litre**, which is roughly two tablespoons.\n\n' +
      '**Try it:** dissolve salt in a saucer of water and leave it on a sunny windowsill. What is left when the water has gone?' +
      OCEAN,
  },
  {
    title: 'The Library That Travels by Camel',
    minAge: 10,
    body:
      'In parts of north-eastern Kenya, roads are sandy and villages are far apart. So in the 1990s the library service tried something new: it loaded boxes of books onto camels.\n\n' +
      'A camel can carry a heavy load, walks easily on sand and does not need fuel. When the caravan arrives, a tent goes up, mats go down, and the reading begins.\n\n' +
      '**Think about it:** if you had to bring books to a place that roads cannot reach, how would you do it? Libraries around the world have used boats, donkeys and even elephants.' +
      ATLAS,
  },
  {
    title: 'The Message in the Rings',
    minAge: 10,
    body:
      'Cut a slice through a tree trunk and you see rings. In places with seasons, a tree usually adds one each year: a pale band in spring, when it grows fast, and a dark band later in the summer.\n\n' +
      'Wide rings often mean a good year with plenty of rain. Narrow ones can mean drought. By matching the patterns in old trees, wooden beams and even sunken ships, scientists have built calendars that reach back thousands of years. The method is called **dendrochronology**.\n\n' +
      'They do not need to cut trees down, either. A thin core, narrower than a pencil, is enough.' +
      lookUp('dendrochronology'),
  },
  {
    title: 'Ada Lovelace and the Machine That Was Never Built',
    minAge: 13,
    body:
      'In 1843, Ada Lovelace published notes on the Analytical Engine, a mechanical computer designed by Charles Babbage. It would have been programmed with punched cards, but it was never finished.\n\n' +
      'Her notes include a step-by-step method for the machine to calculate **Bernoulli numbers**. It is often described as the first published computer program. How much of it was her own work and how much was Babbage’s is something historians still discuss.\n\n' +
      'Her boldest idea was more general: if a machine could follow rules about numbers, and numbers could stand for other things, then one day it might compose music.' +
      lookUp('Ada Lovelace'),
  },
];

const FUN_FACTS: Entry[] = [
  { title: 'Three Hearts', minAge: 4, body: 'An octopus has **three hearts** and blue blood. Two hearts help it breathe, and one sends blood around its body.' + OCEAN },
  { title: 'Pink from Lunch', minAge: 4, body: 'Flamingos hatch with **grey** feathers. They turn pink because of what they eat: tiny shrimp and algae.' + lookUp('flamingo') },
  { title: 'Holding Hands', minAge: 4, body: 'Sea otters sometimes **hold paws** while they nap, so that they do not float away from each other.' + lookUp('sea otter') },
  { title: 'A Very Long Lunch', minAge: 4, body: 'A giant panda can spend **half of its day** eating bamboo.' + ATLAS },
  { title: 'Bananas Are Berries', minAge: 7, body: 'To a botanist, a banana is a **berry**, but a strawberry is not! Real berries grow from one flower part called an ovary and keep their seeds inside.' + lookUp('berry') },
  { title: 'A Day Longer Than a Year', minAge: 7, body: 'Venus spins so slowly that one turn takes **243 Earth days**. It needs only 225 to go all the way around the Sun.' + SPACE },
  { title: 'Closer to You Than to Stegosaurus', minAge: 7, body: '*Tyrannosaurus rex* lived about 67 million years ago. *Stegosaurus* lived about 150 million years ago. So T. rex is closer in time to **us** than to Stegosaurus.' + DINOS },
  { title: 'Lightning Is Hotter Than the Sun’s Surface', minAge: 7, body: 'A lightning bolt can heat the air to around **30,000 °C**. That is about five times as hot as the surface of the Sun.' + lookUp('lightning') },
  { title: 'More Trees Than Stars', minAge: 10, body: 'Scientists estimate that Earth has about **3 trillion trees**. The Milky Way has perhaps 100 to 400 billion stars, so trees win.' + lookUp('tree') },
  { title: 'Honey Keeps', minAge: 10, body: 'Honey has so little water, and is so acidic, that germs can hardly grow in it. Sealed well, it can stay good for **many years**.' + lookUp('honey') },
  { title: 'A Teaspoon of Neutron Star', minAge: 13, body: 'A neutron star packs more mass than the Sun into a ball about **20 km wide**. One teaspoon of it would weigh billions of tonnes.' + SPACE },
];

const TRIVIA: Entry[] = [
  { title: 'Baby Names', minAge: 4, body: 'What do we call a baby kangaroo?\n- A cub\n- A joey\n- A kitten', answer: 'A joey\nA newborn joey is about as small as a jelly bean. It grows in its mother’s pouch.' },
  { title: 'Count the Legs', minAge: 4, body: 'How many legs does a spider have?\n- Six\n- Eight\n- Ten', answer: 'Eight\nInsects have six legs. Spiders have eight, so they are not insects!' },
  { title: 'The Red Planet', minAge: 4, body: 'Which planet is called the Red Planet?\n- Mars\n- Neptune\n- Saturn', answer: 'Mars\nIts dust is full of rusty iron.' },
  { title: 'Biggest Ever', minAge: 7, body: 'Which is the largest animal known to have ever lived?\n- Tyrannosaurus rex\n- African elephant\n- Blue whale', answer: 'Blue whale\nIt can grow to about 30 metres, and it is alive today.' },
  { title: 'Oceans of the World', minAge: 7, body: 'Which ocean is the largest?\n- Atlantic Ocean\n- Pacific Ocean\n- Indian Ocean', answer: 'Pacific Ocean\nIt covers more of Earth than all the land put together.' },
  { title: 'Hard as a Tooth', minAge: 7, body: 'What is the hardest substance in the human body?\n- Bone\n- Fingernail\n- Tooth enamel', answer: 'Tooth enamel\nIt is very hard, but it cannot grow back, so keep brushing.' },
  { title: 'Where Is It?', minAge: 10, body: 'On which continent is the Atacama, one of the driest deserts on Earth?\n- Africa\n- South America\n- Australia', answer: 'South America\nSome weather stations there have gone years without measurable rain.' },
  { title: 'Fast Light', minAge: 10, body: 'About how long does sunlight take to reach Earth?\n- 8 seconds\n- 8 minutes\n- 8 hours', answer: '8 minutes\nLight travels about 300,000 kilometres every second, and the Sun is about 150 million kilometres away.' },
  { title: 'Primes', minAge: 13, body: 'Which of these is a prime number?\n- 51\n- 53\n- 57', answer: '53\n51 is 3 × 17 and 57 is 3 × 19.' },
];

const RIDDLES: Entry[] = [
  { title: 'Full of Holes', minAge: 4, body: 'I am full of holes, but I can still hold water. What am I?', answer: 'A sponge!' },
  { title: 'Hands but No Claps', minAge: 4, body: 'I have two hands, but I cannot clap. What am I?', answer: 'A clock!' },
  { title: 'All Dressed Up', minAge: 4, body: 'I have a neck but no head, and I keep you warm. What am I?', answer: 'A jumper!' },
  { title: 'Getting Wetter', minAge: 7, body: 'The more I dry, the wetter I get. What am I?', answer: 'A towel.' },
  { title: 'A Room You Cannot Enter', minAge: 7, body: 'What kind of room has no doors and no windows?', answer: 'A mushroom.' },
  { title: 'Round the World', minAge: 7, body: 'What can travel all around the world while staying in one corner?', answer: 'A stamp.' },
  { title: 'Take Some Away', minAge: 7, body: 'The more you take away from me, the bigger I get. What am I?', answer: 'A hole.' },
  { title: 'Cities Without Houses', minAge: 10, body: 'I have cities but no houses, forests but no trees, and rivers but no water. What am I?', answer: 'A map.' + ATLAS },
  { title: 'Leaving Them Behind', minAge: 10, body: 'The more of them you take, the more you leave behind. What are they?', answer: 'Footsteps.' },
  { title: 'Spoken Without a Mouth', minAge: 13, body: 'I speak without a mouth and hear without ears. I have no body, but I come alive in a canyon. What am I?', answer: 'An echo.' },
];

const number = (category: SeedArticle['category'], entries: readonly Entry[]): SeedArticle[] =>
  entries.map((entry, index) => ({
    id: `acorn-${category.replace('_', '-')}-${String(index + 1).padStart(2, '0')}`,
    category,
    ...entry,
  }));

/** Original writing for KidNet. It never goes out of date, so it needs no news from outside. */
export const SEED_ARTICLES: readonly SeedArticle[] = [
  ...number('featured_article', FEATURED),
  ...number('fun_fact', FUN_FACTS),
  ...number('trivia', TRIVIA),
  ...number('riddle', RIDDLES),
];
