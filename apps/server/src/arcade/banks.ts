import type { AgeTier } from '@kidnet/shared';

// Original word lists and questions, written for KidNet and checked for young children.

export interface Word {
  text: string;
  /** Shown to the drawer, who may not read yet. */
  picture?: string;
}

const pictured = (words: Record<string, string>): Word[] =>
  Object.entries(words).map(([text, picture]) => ({ text, picture }));
const plainWords = (words: string): Word[] => words.split(',').map((text) => ({ text: text.trim() }));

export const WORDS: Readonly<Record<AgeTier, readonly Word[]>> = {
  1: pictured({
    cat: '🐱', dog: '🐶', sun: '☀️', fish: '🐟', ball: '⚽', tree: '🌳', house: '🏠', car: '🚗',
    apple: '🍎', star: '⭐', moon: '🌙', hat: '🎩', bee: '🐝', duck: '🦆', boat: '⛵', cake: '🎂',
    egg: '🥚', bus: '🚌', key: '🔑', shoe: '👟', frog: '🐸', cow: '🐮', heart: '❤️', bed: '🛏️',
    book: '📖', cup: '🥤', leaf: '🍃', snail: '🐌',
  }),
  2: pictured({
    rainbow: '🌈', butterfly: '🦋', elephant: '🐘', banana: '🍌', castle: '🏰', rocket: '🚀', snowman: '⛄',
    penguin: '🐧', umbrella: '☂️', bicycle: '🚲', spider: '🕷️', guitar: '🎸', pizza: '🍕', turtle: '🐢',
    flower: '🌻', robot: '🤖', glasses: '👓', carrot: '🥕', octopus: '🐙', giraffe: '🦒', candle: '🕯️',
    mushroom: '🍄', crown: '👑', 'ice cream': '🍦', train: '🚂', ladder: '🪜', whale: '🐳', pencil: '✏️',
  }),
  3: plainWords(
    'lighthouse, volcano, skateboard, treasure map, helicopter, waterfall, campfire, dragon, telescope, ' +
      'parachute, scarecrow, submarine, windmill, astronaut, backpack, cactus, dinosaur, drum kit, ' +
      'fireworks, hedgehog, jellyfish, kangaroo, magnet, microscope, pyramid, roller coaster, sandcastle, ' +
      'tree house, wizard, anchor',
  ),
  4: plainWords(
    'gravity, time machine, orchestra, constellation, avalanche, eclipse, marathon, invention, whirlpool, ' +
      'reflection, recycling, migration, skyscraper, detective, hibernation, labyrinth, photographer, ' +
      'solar system, stage fright, traffic jam, weather forecast, earthquake, compass, echo, juggling, ' +
      'daydream, tug of war, black hole, chess, evolution',
  ),
};

export interface TriviaQuestion {
  topic: 'Animals' | 'Space' | 'Science' | 'Geography' | 'Books' | 'Fun facts';
  question: string;
  answer: string;
  wrong: readonly [string, string, string];
}

type Row = [question: string, answer: string, wrong1: string, wrong2: string, wrong3: string];
const about = (topic: TriviaQuestion['topic'], rows: Row[]): TriviaQuestion[] =>
  rows.map(([question, answer, ...wrong]) => ({ topic, question, answer, wrong }));

export const TRIVIA: Readonly<Record<AgeTier, readonly TriviaQuestion[]>> = {
  1: [
    ...about('Animals', [
      ['Which animal says "moo"?', '🐮 Cow', '🐱 Cat', '🦆 Duck', '🐸 Frog'],
      ['Which animal has a very long neck?', '🦒 Giraffe', '🐷 Pig', '🐭 Mouse', '🐢 Turtle'],
      ['Which animal carries its house on its back?', '🐌 Snail', '🐶 Dog', '🐴 Horse', '🐰 Rabbit'],
      ['Which of these lives in water?', '🐟 Fish', '🐔 Chicken', '🐑 Sheep', '🐨 Koala'],
    ]),
    ...about('Space', [
      ['What do we see shining in the sky on a sunny day?', '☀️ The Sun', '🍎 An apple', '🚗 A car', '🐟 A fish'],
      ['What can fly to space?', '🚀 A rocket', '🚲 A bicycle', '⛵ A boat', '🚌 A bus'],
      ['When do we usually see the stars?', '🌙 At night', '🌞 At lunchtime', '🥣 At breakfast', '🏫 At school time'],
    ]),
    ...about('Science', [
      ['What is ice made of?', '💧 Water', '🪵 Wood', '🧦 Socks', '🍞 Bread'],
      ['What do plants need to grow?', '☀️ Water and light', '🍕 Pizza', '📺 Television', '👟 Shoes'],
      ['What do you use to smell a flower?', '👃 Your nose', '👂 Your ears', '👣 Your feet', '👋 Your hands'],
    ]),
    ...about('Geography', [
      ['Where do you find lots of sand and waves?', '🏖️ At the beach', '🛏️ In bed', '🚌 On a bus', '📚 In a library'],
      ['What is very tall and made of rock?', '⛰️ A mountain', '🥞 A pancake', '🌷 A tulip', '🎈 A balloon'],
      ['What falls from the clouds?', '🌧️ Rain', '🍌 Bananas', '🧸 Toys', '🪑 Chairs'],
    ]),
    ...about('Books', [
      ['How many little pigs are in the story?', '3', '1', '7', '10'],
      ['Who did Little Red Riding Hood visit?', '👵 Her grandma', '👨‍🚀 An astronaut', '🤡 A clown', '🐧 A penguin'],
      ['In the story, what did Jack climb?', '🌱 A beanstalk', '🛝 A slide', '🧱 A wall', '🪜 A ladder'],
    ]),
    ...about('Fun facts', [
      ['How many legs does a spider have?', '8', '2', '4', '6'],
      ['What colour do you get from blue and yellow paint?', '🟢 Green', '🔴 Red', '🟣 Purple', '⚫ Black'],
      ['How many wheels does a tricycle have?', '3', '1', '2', '4'],
      ['Which shape is round?', '⚪ Circle', '🔺 Triangle', '🟦 Square', '⭐ Star'],
    ]),
  ],
  2: [
    ...about('Animals', [
      ['What is a baby kangaroo called?', 'A joey', 'A cub', 'A kitten', 'A foal'],
      ['Which is the biggest animal in the world?', 'Blue whale', 'Elephant', 'Giraffe', 'Great white shark'],
      ['What do caterpillars turn into?', 'Butterflies or moths', 'Spiders', 'Beetles', 'Snails'],
      ['Which bird cannot fly but swims very well?', 'Penguin', 'Eagle', 'Robin', 'Owl'],
    ]),
    ...about('Space', [
      ['Which planet do we live on?', 'Earth', 'Mars', 'Jupiter', 'Venus'],
      ['Which planet is famous for its big, bright rings?', 'Saturn', 'Mercury', 'Earth', 'Mars'],
      ['What is the Sun?', 'A star', 'A planet', 'A moon', 'A comet'],
      ['Which planet is called the Red Planet?', 'Mars', 'Neptune', 'Saturn', 'Uranus'],
    ]),
    ...about('Science', [
      ['What pulls things down to the ground?', 'Gravity', 'Magnetism', 'Wind', 'Light'],
      ['What does water become when it freezes?', 'Ice', 'Steam', 'Sand', 'Salt'],
      ['Which part of the body pumps blood?', 'The heart', 'The lungs', 'The stomach', 'The brain'],
      ['Which part of a plant usually grows underground?', 'The roots', 'The petals', 'The leaves', 'The seeds'],
    ]),
    ...about('Geography', [
      ['Which is the largest ocean?', 'Pacific Ocean', 'Atlantic Ocean', 'Indian Ocean', 'Arctic Ocean'],
      ['In which country are the pyramids of Giza?', 'Egypt', 'France', 'Japan', 'Canada'],
      ['What do we call land with water all around it?', 'An island', 'A valley', 'A desert', 'A forest'],
      ['Which is the coldest continent?', 'Antarctica', 'Africa', 'Asia', 'Europe'],
    ]),
    ...about('Books', [
      ['In "Alice in Wonderland", who does Alice follow down a hole?', 'The White Rabbit', 'A red fox', 'A brown bear', 'A tortoise'],
      ['What grew when Pinocchio told a lie?', 'His nose', 'His feet', 'His hair', 'His ears'],
      ['Who won the race against the hare?', 'The tortoise', 'The fox', 'The lion', 'The mouse'],
    ]),
    ...about('Fun facts', [
      ['How many colours do we usually count in a rainbow?', '7', '3', '5', '12'],
      ['How many sides does a hexagon have?', '6', '4', '5', '8'],
      ['Which insects make honey?', 'Bees', 'Ants', 'Flies', 'Ladybirds'],
      ['How many days are there in a leap year?', '366', '365', '364', '360'],
    ]),
  ],
  3: [
    ...about('Animals', [
      ['How many hearts does an octopus have?', '3', '1', '2', '8'],
      ['Which is the fastest land animal?', 'Cheetah', 'Lion', 'Horse', 'Ostrich'],
      ['Which of these mammals lays eggs?', 'Platypus', 'Dolphin', 'Bat', 'Koala'],
      ['What do we call animals that eat only plants?', 'Herbivores', 'Carnivores', 'Omnivores', 'Predators'],
    ]),
    ...about('Space', [
      ['Which is the largest planet in our solar system?', 'Jupiter', 'Saturn', 'Earth', 'Neptune'],
      ['About how long does sunlight take to reach Earth?', '8 minutes', '1 second', '1 day', '1 month'],
      ['Who was the first person to walk on the Moon?', 'Neil Armstrong', 'Yuri Gagarin', 'Buzz Aldrin', 'Sally Ride'],
      ['What is our galaxy called?', 'The Milky Way', 'Andromeda', 'The Big Dipper', 'Orion'],
    ]),
    ...about('Science', [
      ['Which gas do plants take in to make their food?', 'Carbon dioxide', 'Oxygen', 'Helium', 'Hydrogen'],
      ['What is the chemical formula for water?', 'H₂O', 'CO₂', 'O₂', 'NaCl'],
      ['How many bones does an adult usually have?', '206', '52', '118', '365'],
      ['What kind of rock comes from cooled lava?', 'Igneous', 'Sedimentary', 'Metamorphic', 'Limestone'],
    ]),
    ...about('Geography', [
      ['What is the capital of Australia?', 'Canberra', 'Sydney', 'Melbourne', 'Perth'],
      ['Which is the highest mountain above sea level?', 'Mount Everest', 'K2', 'Kilimanjaro', 'Mont Blanc'],
      ['Which is the largest hot desert?', 'Sahara', 'Gobi', 'Kalahari', 'Mojave'],
      ['Which continent is Brazil in?', 'South America', 'Africa', 'Europe', 'Asia'],
    ]),
    ...about('Books', [
      ['Who wrote "The Jungle Book"?', 'Rudyard Kipling', 'Mark Twain', 'Lewis Carroll', 'Jules Verne'],
      ['In "Treasure Island", what kind of character is Long John Silver?', 'A pirate', 'A teacher', 'A king', 'A detective'],
      ['What carries Dorothy to the land of Oz?', 'A cyclone', 'A ship', 'A dragon', 'A train'],
    ]),
    ...about('Fun facts', [
      ['How many squares are there on a chessboard?', '64', '32', '49', '100'],
      ['How many strings does a violin have?', '4', '3', '5', '6'],
      ['What is the smallest prime number?', '2', '0', '1', '3'],
      ['Which instrument has black and white keys?', 'Piano', 'Trumpet', 'Drum', 'Harp'],
    ]),
  ],
  4: [
    ...about('Animals', [
      ['What is a group of crows traditionally called?', 'A murder', 'A pride', 'A pod', 'A colony'],
      ['Which of these is a marsupial?', 'Wombat', 'Otter', 'Sloth', 'Meerkat'],
      ['What do we call animals without a backbone?', 'Invertebrates', 'Vertebrates', 'Mammals', 'Amphibians'],
      ['How do bats that hunt in the dark usually find insects?', 'Echolocation', 'Smell alone', 'Infrared eyes', 'Vibrations in the ground'],
    ]),
    ...about('Space', [
      ['Which planet is the hottest in our solar system?', 'Venus', 'Mercury', 'Mars', 'Jupiter'],
      ['What does a light-year measure?', 'Distance', 'Time', 'Brightness', 'Speed'],
      ['Which space telescope was launched in 1990?', 'Hubble', 'James Webb', 'Kepler', 'Chandra'],
      ['Which moon is the largest in our solar system?', 'Ganymede', 'Titan', 'Our Moon', 'Europa'],
    ]),
    ...about('Science', [
      ['What is the chemical symbol for gold?', 'Au', 'Ag', 'Go', 'Gd'],
      ['Which part of a cell holds most of its DNA?', 'The nucleus', 'The membrane', 'The ribosomes', 'The cytoplasm'],
      ['What unit measures electrical resistance?', 'Ohm', 'Volt', 'Watt', 'Ampere'],
      ['Who proposed the general theory of relativity?', 'Albert Einstein', 'Isaac Newton', 'Marie Curie', 'Galileo Galilei'],
    ]),
    ...about('Geography', [
      ['Which country has the most natural lakes?', 'Canada', 'Brazil', 'India', 'Egypt'],
      ['What is the capital of New Zealand?', 'Wellington', 'Auckland', 'Christchurch', 'Hamilton'],
      ['Which line of latitude is at 0 degrees?', 'The Equator', 'The Tropic of Cancer', 'The Arctic Circle', 'The Prime Meridian'],
      ['Which river flows through Baghdad?', 'Tigris', 'Nile', 'Danube', 'Ganges'],
    ]),
    ...about('Books', [
      ['Who wrote "Frankenstein"?', 'Mary Shelley', 'Jane Austen', 'Bram Stoker', 'Charles Dickens'],
      ['Which detective lives at 221B Baker Street?', 'Sherlock Holmes', 'Hercule Poirot', 'Miss Marple', 'Father Brown'],
      ['Who wrote "Romeo and Juliet"?', 'William Shakespeare', 'Homer', 'Leo Tolstoy', 'Oscar Wilde'],
    ]),
    ...about('Fun facts', [
      ['What is the only even prime number?', '2', '4', '6', '8'],
      ['What does "www" stand for?', 'World Wide Web', 'Wide World Wires', 'Web With Words', 'World Web Window'],
      ['How many bits are there in a byte?', '8', '4', '16', '32'],
      ['What do the inside angles of a flat triangle add up to?', '180°', '90°', '270°', '360°'],
    ]),
  ],
};
