const at = (lon, lat) => ({ lon, lat });

export const CONTINENTS = [
  { id: 'africa', name: 'Africa', fill: '#f0b45f', ...at(20, 8), term: 'Africa', facts: [['Size', '30 million km²'], ['Countries', '54'], ['Highest point', 'Kilimanjaro, 5,895 m']], story: 'The second-largest continent, and the only one crossed by the equator and both tropics. The very first people lived here.', wow: 'The Sahara is nearly as big as the whole of the United States.' },
  { id: 'antarctica', name: 'Antarctica', fill: '#f7fbfd', ...at(20, -79), term: 'Antarctica', facts: [['Size', '14 million km²'], ['Countries', 'None'], ['Highest point', 'Mount Vinson, 4,892 m']], story: 'The coldest, windiest and driest continent. Nobody lives here all their life, but scientists come to work.', wow: 'The ice is almost 2 km thick on average.' },
  { id: 'asia', name: 'Asia', fill: '#e58f7b', ...at(92, 48), term: 'Asia', facts: [['Size', '44 million km²'], ['People', 'More than half of the world'], ['Highest point', 'Mount Everest, 8,849 m']], story: 'The largest continent, with frozen forests in the north, high mountains in the middle and warm islands in the south-east.', wow: 'It holds both the highest mountain and the lowest shore on Earth.' },
  { id: 'europe', name: 'Europe', fill: '#b79ad0', ...at(24, 51), term: 'Europe', facts: [['Size', '10 million km²'], ['Longest river', 'Volga'], ['Highest point', 'Mount Elbrus, 5,642 m']], story: 'A continent with a very wiggly coast. It is joined to Asia, and the Ural Mountains are often used as the border.', wow: 'It has the smallest country in the world, Vatican City, which you could walk across in 20 minutes.' },
  { id: 'north-america', name: 'North America', fill: '#8fc48a', ...at(-97, 47), term: 'North America', facts: [['Size', '25 million km²'], ['Longest river', 'Missouri'], ['Highest point', 'Denali, 6,190 m']], story: 'It reaches from the icy Arctic to the warm Caribbean and includes Greenland, the largest island in the world.', wow: 'Canada has more lakes than any other country.' },
  { id: 'oceania', name: 'Oceania', fill: '#f2cf63', ...at(134, -19), term: 'Oceania', facts: [['Largest country', 'Australia'], ['Islands', 'Thousands'], ['Highest point', 'Puncak Jaya, 4,884 m']], story: 'Australia, New Zealand, New Guinea and thousands of islands spread across the Pacific Ocean.', wow: 'People settled these far-off islands by reading the stars, the waves and the flight of birds.' },
  { id: 'south-america', name: 'South America', fill: '#74bfb0', ...at(-59, -9), term: 'South America', facts: [['Size', '18 million km²'], ['Longest river', 'Amazon'], ['Highest point', 'Aconcagua, 6,961 m']], story: 'It has the largest rainforest, the longest chain of mountains on land and one of the driest deserts.', wow: 'The Amazon carries more water than any other river.' },
];

/** `areas` are `[longitude, latitude, half width, half height]` in degrees, and are trimmed to the land. */
export const BIOMES = [
  { name: 'Tropical rainforest', fill: '#2f7d4a', ...at(-62, -4), areas: [[-62, -4, 13, 9], [21, 0, 10, 5], [112, 1, 9, 7], [140, -5, 11, 5], [101, 3, 5, 9]], term: 'rainforest', facts: [['Weather', 'Hot and wet all year'], ['Look for', 'Toucans, monkeys, orchids']], story: 'Trees grow so thickly that little light reaches the ground. More kinds of plants and animals live here than anywhere else on land.', wow: 'Rain can take ten minutes to drip from the treetops to the forest floor.' },
  { name: 'Hot desert', fill: '#e9b44c', ...at(10, 23), areas: [[10, 23, 26, 8], [46, 22, 11, 9], [129, -25, 13, 6], [-70, -23, 3, 6], [-112, 31, 6, 5], [20, -24, 6, 5]], term: 'desert', facts: [['Weather', 'Very dry, with cold nights'], ['Look for', 'Camels, cacti, fennec foxes']], story: 'Less than 25 cm of rain falls in a whole year. Many animals sleep underground by day and come out at night.', wow: 'Most deserts are rocky or gravelly. Only about a fifth are covered in sand.' },
  { name: 'Savanna', fill: '#c5b044', ...at(28, -11), areas: [[28, -11, 11, 8], [12, 12, 27, 3], [37, 3, 6, 9], [-47, -13, 7, 8], [134, -16, 12, 3]], term: 'savanna', facts: [['Weather', 'Warm, with wet and dry seasons'], ['Look for', 'Lions, zebras, baobab trees']], story: 'Wide grassland with a few scattered trees. Great herds walk long distances to follow the rain.', wow: 'Some termite mounds here are taller than a grown-up.' },
  { name: 'Temperate forest', fill: '#7aa84f', ...at(-80, 40), areas: [[-80, 40, 10, 7], [12, 50, 16, 6], [118, 33, 8, 7], [138, 37, 4, 4], [172, -41, 5, 6], [-73, -41, 3, 5]], term: 'temperate forest', facts: [['Weather', 'Four seasons'], ['Look for', 'Oaks, foxes, woodpeckers']], story: 'Many trees here drop their leaves in autumn, rest in winter and start again in spring.', wow: 'The fallen leaves become rich soil that feeds the next generation of trees.' },
  { name: 'Grassland', fill: '#b9cf6a', ...at(-101, 42), areas: [[-101, 42, 9, 9], [68, 49, 24, 4], [-63, -35, 6, 5], [25, -29, 4, 3], [108, 46, 9, 4]], term: 'grassland', facts: [['Weather', 'Hot summers, cold winters'], ['Look for', 'Bison, wild horses, prairie dogs']], story: 'It is too dry here for forests, but grass does very well. It is called prairie, steppe or pampas in different places.', wow: 'Most of a prairie plant is hidden: some roots go down more than 3 metres.' },
  { name: 'Taiga', fill: '#4f8a80', ...at(95, 60), areas: [[95, 60, 47, 7], [-112, 57, 27, 6], [-73, 52, 12, 5], [22, 63, 13, 4]], term: 'taiga', facts: [['Weather', 'Long, snowy winters'], ['Look for', 'Moose, wolves, spruce trees']], story: 'A huge belt of evergreen forest around the top of the world. Cone-shaped trees let the snow slide off.', wow: 'It is the largest forest region on land.' },
  { name: 'Tundra', fill: '#a9b9b4', ...at(-100, 66), areas: [[-105, 67, 44, 5], [105, 72, 62, 5], [-80, 73, 26, 6]], term: 'tundra', facts: [['Weather', 'Freezing, with a short summer'], ['Look for', 'Caribou, Arctic foxes, mosses']], story: 'The soil below the surface stays frozen all year, so trees cannot put down deep roots.', wow: 'In midsummer the Sun does not set for weeks.' },
  { name: 'Ice sheet', fill: '#ffffff', ...at(-42, 74), areas: [[-42, 74, 24, 13], [0, -80, 180, 13]], term: 'ice sheet', facts: [['Weather', 'Freezing all year'], ['Look for', 'Penguins (south), polar bears (north)']], story: 'Snow that fell long ago, pressed into ice. It flows very slowly toward the sea.', wow: 'Deep ice holds bubbles of air from hundreds of thousands of years ago.' },
];

export const WILDLIFE = [
  { name: 'Giant panda', ...at(104, 31), term: 'giant panda', facts: [['Home', 'Mountain forests of China'], ['Eats', 'Bamboo']], story: 'It has an extra “thumb”, really a wrist bone, for holding bamboo.', wow: 'A newborn panda weighs about as much as an apple.' },
  { name: 'Red kangaroo', ...at(144, -30), term: 'red kangaroo', facts: [['Home', 'Dry plains of Australia'], ['Eats', 'Grass']], story: 'The largest animal with a pouch. It uses its strong tail like a fifth leg.', wow: 'It can leap about 8 metres in one bound.' },
  { name: 'Emperor penguin', ...at(70, -71), term: 'emperor penguin', facts: [['Home', 'Antarctica'], ['Eats', 'Fish, squid and krill']], story: 'Fathers keep the egg warm on their feet all through the dark winter, huddled together against the wind.', wow: 'It can dive deeper than 500 metres.' },
  { name: 'Polar bear', ...at(-93, 73), term: 'polar bear', facts: [['Home', 'Arctic sea ice'], ['Eats', 'Mostly seals']], story: 'Its fur looks white, but the hairs are see-through, and the skin below is black.', wow: 'It can smell a seal from about a kilometre away.' },
  { name: 'African elephant', ...at(24, -18), term: 'African elephant', facts: [['Home', 'Savannas and forests of Africa'], ['Eats', 'Grass, leaves and bark']], story: 'The largest animal on land. Grandmothers lead the family and remember where to find water.', wow: 'A trunk has tens of thousands of muscle parts and no bones.' },
  { name: 'Jaguar', ...at(-57, -19), term: 'jaguar', facts: [['Home', 'Rainforests and wetlands of the Americas'], ['Eats', 'Many kinds of animals']], story: 'The biggest cat in the Americas, and one that loves to swim.', wow: 'You can tell it from a leopard by the small dots inside its spots.' },
  { name: 'Bald eagle', ...at(-134, 59), term: 'bald eagle', facts: [['Home', 'Lakes and coasts of North America'], ['Eats', 'Mostly fish']], story: 'It is not bald at all: its head is covered in white feathers.', wow: 'It builds the largest tree nests of any bird in the world.' },
  { name: 'Snow leopard', ...at(80, 35), term: 'snow leopard', facts: [['Home', 'High mountains of Asia'], ['Eats', 'Wild sheep and goats']], story: 'Its wide paws work like snowshoes, and it wraps its long tail around itself like a scarf.', wow: 'It cannot roar.' },
  { name: 'Ring-tailed lemur', ...at(45.5, -23), term: 'ring-tailed lemur', facts: [['Home', 'Madagascar'], ['Eats', 'Fruit, leaves and flowers']], story: 'Lemurs live in the wild only on Madagascar and small islands close by. In the morning they sit and sunbathe.', wow: 'Rivals have “stink fights”, waving smelly tails at each other.' },
  { name: 'European hedgehog', ...at(4, 47.5), term: 'hedgehog', facts: [['Home', 'Gardens and woods of Europe'], ['Eats', 'Beetles, worms and caterpillars']], story: 'It rolls into a ball when it is afraid, and it sleeps through the winter.', wow: 'It has about 5,000 spines.' },
  { name: 'Bengal tiger', ...at(80, 23), term: 'Bengal tiger', facts: [['Home', 'Forests and swamps of South Asia'], ['Eats', 'Deer and wild pigs']], story: 'Tigers are the biggest cats of all, and good swimmers too.', wow: 'No two tigers have the same stripes.' },
  { name: 'Andean condor', ...at(-70, -33), term: 'Andean condor', facts: [['Home', 'The Andes mountains'], ['Eats', 'Animals that have already died']], story: 'By cleaning up, it helps to keep the mountains healthy.', wow: 'Its wings stretch more than 3 metres, and it can glide for hours with hardly a flap.' },
];

const capital = (name, country, lon, lat, story) => ({ name, ...at(lon, lat), term: name, facts: [['Capital of', country]], story });
export const CAPITALS = [
  capital('Washington, D.C.', 'United States', -77, 38.9, 'Its museums stand side by side along a wide green park, and many of them are free.'),
  capital('Ottawa', 'Canada', -75.7, 45.4, 'In winter its canal freezes and becomes a very long ice rink.'),
  capital('Mexico City', 'Mexico', -99.1, 19.4, 'It is built on an old lake bed, 2,240 metres up, where the Aztec city of Tenochtitlan stood.'),
  capital('Havana', 'Cuba', -82.4, 23.1, 'Known for music, colourful streets and well-loved old cars.'),
  capital('Bogotá', 'Colombia', -74.1, 4.7, 'High in the Andes. On Sundays, many big roads are open only to bikes and walkers.'),
  capital('Lima', 'Peru', -77, -12, 'It almost never rains here, but sea fog hangs over the city in winter.'),
  capital('Brasília', 'Brazil', -47.9, -15.8, 'Planned from scratch. Seen from above, it looks like an aeroplane or a bird.'),
  capital('Buenos Aires', 'Argentina', -58.4, -34.6, 'The home of tango, on the bank of a river so wide that you cannot see across.'),
  capital('Santiago', 'Chile', -70.7, -33.5, 'You can see the snowy Andes from the middle of the city.'),
  capital('Reykjavík', 'Iceland', -21.9, 64.1, 'The most northern capital of any country. Hot water from underground warms the houses.'),
  capital('London', 'United Kingdom', -0.1, 51.5, 'Its underground railway is the oldest in the world. It opened in 1863.'),
  capital('Madrid', 'Spain', -3.7, 40.4, 'Close to the middle of Spain, and one of the highest capitals in Europe.'),
  capital('Paris', 'France', 2.4, 48.9, 'The Eiffel Tower was only meant to stand for 20 years.'),
  capital('Berlin', 'Germany', 13.4, 52.5, 'It is said to have more bridges than Venice.'),
  capital('Rome', 'Italy', 12.5, 41.9, 'People have lived here for almost 3,000 years.'),
  capital('Athens', 'Greece', 23.7, 38, 'The Parthenon has watched over the city for more than 2,400 years.'),
  capital('Stockholm', 'Sweden', 18.1, 59.3, 'It is spread over 14 islands.'),
  capital('Ankara', 'Türkiye', 32.9, 39.9, 'Angora goats and Angora cats take their name from this city’s old name.'),
  capital('Cairo', 'Egypt', 31.2, 30, 'The great pyramids of Giza stand at the edge of the city.'),
  capital('Accra', 'Ghana', -0.2, 5.6, 'A lively city on the Atlantic coast, close to where the zero line of longitude meets the sea.'),
  capital('Abuja', 'Nigeria', 7.5, 9.1, 'Chosen because it is near the middle of the country. A huge rock called Aso watches over it.'),
  capital('Addis Ababa', 'Ethiopia', 38.7, 9, 'Its name means “new flower”.'),
  capital('Nairobi', 'Kenya', 36.8, -1.3, 'It has a national park with lions and giraffes right beside the city.'),
  capital('Riyadh', 'Saudi Arabia', 46.7, 24.7, 'Its name means “the gardens”, and it is in the middle of a desert.'),
  capital('New Delhi', 'India', 77.2, 28.6, 'It was planned as a garden city with wide avenues full of trees.'),
  capital('Kathmandu', 'Nepal', 85.3, 27.7, 'Many climbers start their trip to Mount Everest here.'),
  capital('Ulaanbaatar', 'Mongolia', 106.9, 47.9, 'The coldest capital in the world. It moved more than 20 times before settling here.'),
  capital('Beijing', 'China', 116.4, 39.9, 'The Forbidden City in the centre has hundreds of old palace buildings.'),
  capital('Seoul', 'South Korea', 127, 37.6, 'Five royal palaces stand among the skyscrapers.'),
  capital('Tokyo', 'Japan', 139.7, 35.7, 'Together with its neighbours, it is one of the largest cities on Earth.'),
  capital('Bangkok', 'Thailand', 100.5, 13.8, 'Its full ceremonial name is one of the longest place names in the world.'),
  capital('Hanoi', 'Vietnam', 105.8, 21, 'A city of lakes. One has a famous legend about a turtle and a magic sword.'),
  capital('Manila', 'Philippines', 121, 14.6, 'It sits on a wide bay that is famous for its sunsets.'),
  capital('Canberra', 'Australia', 149.1, -35.3, 'Built between Sydney and Melbourne, because both wanted to be the capital.'),
  capital('Wellington', 'New Zealand', 174.8, -41.3, 'The most southern capital of any country, and a very windy one.'),
];

export const LANDMARKS = [
  { name: 'Great Pyramid of Giza', ...at(31.1, 29.4), term: 'Great Pyramid of Giza', facts: [['Where', 'Egypt'], ['Age', 'About 4,500 years']], story: 'Built from around 2 million blocks of stone as a tomb for the pharaoh Khufu.', wow: 'It was the tallest building in the world for more than 3,800 years.' },
  { name: 'Great Wall of China', ...at(110, 40), term: 'Great Wall of China', facts: [['Where', 'China'], ['Length', 'Thousands of kilometres']], story: 'Not one wall but many, built and repaired over about 2,000 years.', wow: 'Sticky rice was mixed into some of the mortar to make it stronger.' },
  { name: 'Machu Picchu', ...at(-72.5, -13.2), term: 'Machu Picchu', facts: [['Where', 'Peru'], ['Age', 'Nearly 600 years']], story: 'An Inca town high in the mountains. Its stones fit together so well that they needed no mortar.', wow: 'Llamas still wander through it.' },
  { name: 'Grand Canyon', ...at(-112, 36), term: 'Grand Canyon', facts: [['Where', 'United States'], ['Depth', 'Up to about 1.8 km']], story: 'The Colorado River carved it over millions of years. The layers of rock are like pages of a history book.', wow: 'The rock at the bottom is almost 2 billion years old.' },
  { name: 'Mount Everest', ...at(87, 28), term: 'Mount Everest', facts: [['Where', 'Nepal and China'], ['Height', '8,849 m']], story: 'The highest mountain above the sea. People in Nepal call it Sagarmatha, and Tibetans call it Chomolungma.', wow: 'There are fossils of sea animals near the top.' },
  { name: 'Great Barrier Reef', ...at(147.5, -17.5), term: 'Great Barrier Reef', facts: [['Where', 'Australia'], ['Length', 'About 2,300 km']], story: 'Built by tiny animals called corals. It is home to more than 1,500 kinds of fish.', wow: 'It is the largest structure made by living things.' },
  { name: 'Victoria Falls', ...at(25.9, -17.9), term: 'Victoria Falls', facts: [['Where', 'Zambia and Zimbabwe'], ['Width', 'About 1.7 km']], story: 'Its local name, Mosi-oa-Tunya, means “the smoke that thunders”.', wow: 'Under a full moon, its spray can make a rainbow at night.' },
  { name: 'Stonehenge', ...at(-1.8, 51.2), term: 'Stonehenge', facts: [['Where', 'England'], ['Age', 'About 5,000 years']], story: 'A ring of giant stones that lines up with the Sun on the longest and shortest days.', wow: 'Some of the smaller stones came from Wales, more than 200 km away.' },
  { name: 'Taj Mahal', ...at(78, 27.2), term: 'Taj Mahal', facts: [['Where', 'India'], ['Finished', 'Around 1653']], story: 'A white marble tomb that Emperor Shah Jahan built for his wife Mumtaz Mahal.', wow: 'Its colour seems to change, from pink at dawn to gold in moonlight.' },
  { name: 'Moai of Rapa Nui', ...at(-109.4, -27.1), term: 'Easter Island', facts: [['Where', 'Easter Island, Chile'], ['Statues', 'Almost 1,000']], story: 'People carved these stone figures on a small island far out in the Pacific.', wow: 'The famous “heads” have whole bodies buried under the soil.' },
  { name: 'Uluru', ...at(131, -25.3), term: 'Uluru', facts: [['Where', 'Australia'], ['Height', '348 m']], story: 'A huge sandstone rock, sacred to the Anangu people, who have cared for it for thousands of years.', wow: 'It glows red at sunrise and sunset.' },
  { name: 'Statue of Liberty', ...at(-73, 40.5), term: 'Statue of Liberty', facts: [['Where', 'New York, United States'], ['Opened', '1886']], story: 'A present from the people of France. It crossed the ocean in 350 pieces.', wow: 'It is made of copper. It turned green as it aged.' },
];
