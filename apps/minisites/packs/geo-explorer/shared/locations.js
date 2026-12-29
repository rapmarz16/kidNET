/**
 * The 36 places of the pack. Each `id` has a painting of the same name in `scenes.js`.
 *
 * - `heading`: where to look first, in degrees clockwise from north. `tilt` is how far up to look, when it
 *   is not nearly level, so that tall sights fit in the first view
 * - `timeZoneOffset`: hours from Greenwich in standard time
 * - `clues`: from far away to nearly there. None of them names the place
 * - `hotspots`: `yaw` is a compass bearing and `pitch` is degrees above the horizon
 */

export const CONTINENTS = ['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania', 'Antarctica'];

export const BIOMES = {
  desert: 'Deserts', savanna: 'Savannas', rainforest: 'Rainforests', forest: 'Forests', grassland: 'Grasslands',
  mountain: 'Mountains', river: 'Rivers and waterfalls', coast: 'Coasts and islands', ocean: 'Under the sea', city: 'Cities', polar: 'Ice and snow',
};

export const CLIMATES = {
  tropical: ['Tropical', 'Hot all year, with plenty of rain', '#2f9e62'],
  dry: ['Dry', 'Very little rain: deserts and dry plains', '#e8b85a'],
  temperate: ['Mild', 'Warm summers and cool winters', '#8cc26a'],
  cold: ['Cold', 'Short summers and long, snowy winters', '#5f9fc9'],
  polar: ['Polar', 'Ice and snow nearly all year', '#dcecf7'],
  highland: ['High mountains', 'Colder and colder as you climb', '#a58bc4'],
};

const spot = (yaw, pitch, title, text) => ({ yaw, pitch, title, text });

export const LOCATIONS = [
  // --- Africa ------------------------------------------------------------------------------
  {
    id: 'giza-pyramids', name: 'Pyramids of Giza', country: 'Egypt', region: 'North Africa', continent: 'Africa',
    lat: 29.9792, lon: 31.1342, biome: 'desert', climateZone: 'dry', timeZoneOffset: 2, wonder: 'Ancient wonder', heading: 8,
    clues: [
      'You are in the Northern Hemisphere, on the continent of Africa.',
      'It almost never rains here. A huge sandy desert starts right behind you, and a very long river flows nearby.',
      'Kings called pharaohs were buried under these giant stone triangles.',
    ],
    fieldNotes: 'The Great Pyramid was built about 4,500 years ago from around 2.3 million blocks of stone. For more than 3,800 years, nothing that people had built was taller.',
    kiwixQuery: 'Giza pyramid complex',
    hotspots: [
      spot(28, 6, 'The Great Pyramid', 'King Khufu’s pyramid stood 147 meters tall when it was new. Wind and stone collectors have made it about 8 meters shorter.'),
      spot(352, 8, 'Khafre’s pyramid', 'It looks the tallest because it stands on higher ground. Smooth white stone still covers its tip, as it once covered all of it.'),
      spot(80.5, 3, 'The Great Sphinx', 'A lion’s body with a human head, carved from one giant piece of rock. It is 73 meters long.'),
      spot(343, -4, 'Camels', 'A camel’s hump stores fat, not water. Long eyelashes keep the blowing sand out of its eyes.'),
    ],
  },
  {
    id: 'serengeti-savanna', name: 'Serengeti Plains', country: 'Tanzania', region: 'East Africa', continent: 'Africa',
    lat: -2.333, lon: 34.833, biome: 'savanna', climateZone: 'tropical', timeZoneOffset: 3, wonder: 'World Heritage', heading: 30,
    clues: [
      'You are just south of the equator, on the continent of Africa.',
      'It is warm all year. Rainy months turn the grass green, and dry months turn it gold.',
      'More than a million wildebeest walk in a huge circle here every year, following the rain.',
    ],
    fieldNotes: 'Serengeti comes from a Maasai word often translated as “endless plains”. Each year about 1.5 million wildebeest travel in a great loop to find fresh grass, with zebras and gazelles beside them.',
    kiwixQuery: 'Serengeti',
    hotspots: [
      spot(39, 1, 'Giraffes', 'The tallest animals on Earth. A giraffe’s neck has seven bones, just like yours, but each one can be 25 centimeters long.'),
      spot(336.5, -2, 'Elephants', 'An elephant family is led by its oldest female. Her good memory helps everyone find water in the dry season.'),
      spot(92, -5, 'Zebras', 'Every zebra has its own pattern of stripes, like a fingerprint. The stripes also seem to confuse biting flies.'),
      spot(20, 9, 'Acacia tree', 'Its flat top spreads out like an umbrella, and long thorns guard its leaves.'),
    ],
  },
  {
    id: 'victoria-falls', name: 'Victoria Falls', country: 'Zambia and Zimbabwe', region: 'Southern Africa', continent: 'Africa',
    lat: -17.9243, lon: 25.8572, biome: 'river', climateZone: 'tropical', timeZoneOffset: 2, wonder: 'Natural wonder', heading: 0,
    clues: [
      'You are in the Southern Hemisphere, on the continent of Africa.',
      'A wide, warm river suddenly drops into a deep crack in the rock. Its spray keeps a small rainforest wet.',
      'Local people call this place “the smoke that thunders”. It lies between two countries that both start with Z.',
    ],
    fieldNotes: 'The Zambezi River falls over a cliff 1.7 kilometers wide and about 108 meters high. Its local name, Mosi-oa-Tunya, means “the smoke that thunders”, because the spray can be seen from many kilometers away.',
    kiwixQuery: 'Victoria Falls',
    hotspots: [
      spot(0, -4, 'The falling water', 'In the rainy season, enough water falls here every minute to fill about 200 Olympic swimming pools.'),
      spot(103, 14, 'Rainbow', 'Sunlight bends inside tiny drops of spray and splits into colors. At full moon you may even see a faint “moonbow”.'),
      spot(178, 6, 'The rainforest', 'Spray falls here like rain all year round, so palms and ferns grow in a place that is dry for many months.'),
    ],
  },
  {
    id: 'avenue-of-the-baobabs', name: 'Avenue of the Baobabs', country: 'Madagascar', region: 'Indian Ocean islands', continent: 'Africa',
    lat: -20.2508, lon: 44.4183, biome: 'savanna', climateZone: 'tropical', timeZoneOffset: 3, wonder: null, heading: 0, tilt: 8,
    clues: [
      'You are in the Southern Hemisphere, on a very large island beside Africa.',
      'It is hot, with a short rainy season and a long dry one. Trees here store water in their thick trunks.',
      'Lemurs live in the wild on this island and nowhere else on Earth.',
    ],
    fieldNotes: 'These baobabs are up to 30 meters tall, and some are hundreds of years old. Madagascar has six kinds of baobab that grow nowhere else in the wild.',
    kiwixQuery: 'Avenue of the Baobabs',
    hotspots: [
      spot(12, 14, 'Grandidier’s baobab', 'It looks as if it grows upside down! Its fat trunk stores water for the dry months.'),
      spot(28, -5, 'Ring-tailed lemurs', 'They wave their striped tails high like flags, so that the family stays together.'),
      spot(359.5, 0, 'Ox cart', 'Strong, humped cattle called zebu pull wooden carts along the red dirt road.'),
      spot(279, 9, 'Sunset', 'Evening light passes through more air than light at noon. The air scatters the blue away and leaves the reds.'),
    ],
  },
  {
    id: 'table-mountain', name: 'Table Mountain', country: 'South Africa', region: 'Southern Africa', continent: 'Africa',
    lat: -33.9628, lon: 18.4098, biome: 'coast', climateZone: 'temperate', timeZoneOffset: 2, wonder: 'World Heritage', heading: 184,
    clues: [
      'You are in the Southern Hemisphere, near the southern tip of a continent.',
      'Summers are dry and winters are rainy. A cold ocean current flows past sandy beaches.',
      'Penguins walk on beaches in Africa! A flat-topped mountain watches over the city of Cape Town.',
    ],
    fieldNotes: 'Table Mountain is about 1,085 meters high and its top is nearly flat for 3 kilometers. When clouds spill over the edge, people say that the “tablecloth” has been laid.',
    kiwixQuery: 'Table Mountain',
    hotspots: [
      spot(184, 9, 'The flat top', 'Its hard sandstone was made from sand laid down in water more than 400 million years ago.'),
      spot(161, -12, 'African penguins', 'These penguins like warm weather! They are nicknamed “jackass penguins” because they bray like donkeys.'),
      spot(166, 13, 'Devil’s Peak', 'An old story tells of a pirate who had a smoking contest here. His smoke became the mountain’s cloud.'),
      spot(13, -3, 'Proteas', 'The king protea is South Africa’s national flower. Some proteas need a wildfire before their seeds will grow.'),
    ],
  },
  {
    id: 'djenne-mosque', name: 'Great Mosque of Djenné', country: 'Mali', region: 'West Africa', continent: 'Africa',
    lat: 13.9051, lon: -4.5551, biome: 'desert', climateZone: 'dry', timeZoneOffset: 0, wonder: 'World Heritage', heading: 270,
    clues: [
      'You are in the Northern Hemisphere, in the western part of Africa.',
      'It is hot and dusty, close to the edge of the Sahara. Once a year a big river floods the plain.',
      'This is the largest mud-brick building in the world. Neighbors repair it together in a yearly festival.',
    ],
    fieldNotes: 'The Great Mosque is built from sun-dried mud bricks and covered in smooth mud plaster. Rain washes some of it away, so each year the whole town joins in to put on a new layer.',
    kiwixQuery: 'Great Mosque of Djenné',
    hotspots: [
      spot(270, 12, 'Mud-brick towers', 'The ostrich eggs on top of the towers stand for new life. Thick walls keep the inside cool on hot days.'),
      spot(255, 7, 'Wooden beams', 'Bundles of palm wood stick out of the walls. They make the walls stronger, and workers stand on them to add new mud.'),
      spot(330, -5, 'Clay pots', 'Water stays cool in a clay pot. A little soaks through the sides, and as it dries it takes heat away.'),
      spot(210, -2, 'Market stalls', 'On Mondays the square fills with people who sell cloth, spices, fish and grain.'),
    ],
  },
  // --- Asia ----------------------------------------------------------------------------------
  {
    id: 'great-wall-mutianyu', name: 'Great Wall at Mutianyu', country: 'China', region: 'East Asia', continent: 'Asia',
    lat: 40.4319, lon: 116.5704, biome: 'forest', climateZone: 'cold', timeZoneOffset: 8, wonder: 'New Seven Wonders', heading: 180,
    clues: [
      'You are in the Northern Hemisphere, in the east of the largest continent.',
      'Winters are icy and summers are hot. Forests on the steep hills turn red and gold in autumn.',
      'This stone path has watchtowers. Together, all its parts stretch for more than 20,000 kilometers.',
    ],
    fieldNotes: 'The Great Wall is not one wall but many, built and rebuilt over more than 2,000 years. All the parts together measure about 21,196 kilometers. You cannot see it from the Moon with your own eyes, though many people say so!',
    kiwixQuery: 'Mutianyu',
    hotspots: [
      spot(194, -4, 'Watchtower', 'Soldiers slept, stored food and kept watch here. They warned each other with smoke by day and fire by night.'),
      spot(209, -14, 'Notches in the wall', 'The gaps along the top are called crenels. Guards could look out through them and still be safe.'),
      spot(120, -4, 'Autumn hills', 'When the days get shorter, leaves lose their green. Then the yellows and reds can show.'),
    ],
  },
  {
    id: 'mount-fuji', name: 'Mount Fuji', country: 'Japan', region: 'East Asia', continent: 'Asia',
    lat: 35.3606, lon: 138.7274, biome: 'mountain', climateZone: 'temperate', timeZoneOffset: 9, wonder: 'World Heritage', heading: 188, tilt: 5,
    clues: [
      'You are in the Northern Hemisphere, on an island in the east of Asia.',
      'Four clear seasons: pink blossoms in spring and snow on the high ground in winter. The ground sometimes shakes.',
      'Red gates called torii mark holy places here. The country’s highest mountain is a quiet volcano.',
    ],
    fieldNotes: 'At 3,776 meters, Mount Fuji is the highest mountain in Japan. It is a volcano that last erupted in 1707. Artists have painted its smooth, even shape for hundreds of years.',
    kiwixQuery: 'Mount Fuji',
    hotspots: [
      spot(188, 13, 'The volcano', 'Many eruptions laid down layer after layer of lava and ash. That built the smooth cone you see.'),
      spot(222, 3, 'Torii gate', 'A torii marks the way into the grounds of a Shinto shrine. Walking through it means entering a special place.'),
      spot(114, 12, 'Pagoda', 'A tall wooden pillar in the middle helps many pagodas to sway, not fall, in an earthquake.'),
      spot(125, 6, 'Cherry blossoms', 'Families picnic under the trees in spring. This is called hanami, “looking at flowers”.'),
    ],
  },
  {
    id: 'taj-mahal', name: 'Taj Mahal', country: 'India', region: 'South Asia', continent: 'Asia',
    lat: 27.1751, lon: 78.0421, biome: 'city', climateZone: 'dry', timeZoneOffset: 5.5, wonder: 'New Seven Wonders', heading: 0,
    clues: [
      'You are in the Northern Hemisphere, in the south of Asia.',
      'Most of the year is hot and dry. Then the monsoon brings heavy summer rain.',
      'An emperor built this white marble tomb for the wife he loved. The country is famous for its curry, cricket and tigers.',
    ],
    fieldNotes: 'Emperor Shah Jahan built the Taj Mahal in memory of his wife, Mumtaz Mahal. About 20,000 people worked on it for more than 20 years from 1632. Its white marble seems to change color with the light of the day.',
    kiwixQuery: 'Taj Mahal',
    hotspots: [
      spot(0, 11, 'The great dome', 'With the ornament on its tip, the building stands about 73 meters high, as tall as a 20-floor tower.'),
      spot(0, -10, 'The long pool', 'The still water works as a mirror, so that you see the Taj Mahal twice.'),
      spot(180, 9, 'The great gate', 'The gate hides the view. Visitors see the white tomb all at once when they step through.'),
      spot(311, 3, 'Red sandstone mosque', 'Two matching red buildings stand on either side. Nearly everything here is the same on the left and on the right.'),
    ],
  },
  {
    id: 'angkor-wat', name: 'Angkor Wat', country: 'Cambodia', region: 'Southeast Asia', continent: 'Asia',
    lat: 13.4125, lon: 103.867, biome: 'rainforest', climateZone: 'tropical', timeZoneOffset: 7, wonder: 'World Heritage', heading: 90,
    clues: [
      'You are in the Northern Hemisphere, in the southeast of Asia.',
      'It is hot and sticky. Jungle grows quickly over old stones, and rice grows in flooded fields.',
      'This temple is on the country’s flag. Its five towers look like lotus buds.',
    ],
    fieldNotes: 'Angkor Wat was built in the 1100s and is one of the largest religious monuments in the world. It began as a Hindu temple and later became a Buddhist one. A wide moat runs all the way around it.',
    kiwixQuery: 'Angkor Wat',
    hotspots: [
      spot(90, 11, 'Five towers', 'They stand for the five peaks of Mount Meru, the home of the gods in Hindu stories.'),
      spot(90, -8, 'Lotus pond', 'Lotus flowers close at night and open again in the morning sun.'),
      spot(70, 0, 'Naga', 'A many-headed snake from old stories. Stone nagas guard the path to the temple.'),
      spot(27.5, -3, 'Monks', 'Buddhist monks in orange robes still visit and pray here today.'),
    ],
  },
  {
    id: 'petra-treasury', name: 'Petra', country: 'Jordan', region: 'Western Asia', continent: 'Asia',
    lat: 30.3285, lon: 35.4444, biome: 'desert', climateZone: 'dry', timeZoneOffset: 3, wonder: 'New Seven Wonders', heading: 250, tilt: 15,
    clues: [
      'You are in the Northern Hemisphere, in the west of Asia.',
      'This is a rocky desert. Rare, sudden rain has cut narrow gorges through pink sandstone.',
      'Traders with camels grew rich in this “rose-red city”, which they carved straight into the cliffs.',
    ],
    fieldNotes: 'About 2,000 years ago the Nabataeans carved Petra out of solid rock. They were so clever with dams, pipes and water tanks that a big city could live in the desert.',
    kiwixQuery: 'Petra',
    hotspots: [
      spot(250, 14, 'The Treasury', 'It was carved from the top down and is about 39 meters high. It was probably a tomb for a king, not a place for treasure.'),
      spot(250, 42, 'The stone urn', 'People once thought that gold was hidden in this urn. You can still see bullet marks from those who tried to break it open. It is solid stone!'),
      spot(76.5, 9, 'The Siq', 'The way in is a winding crack in the rock, over a kilometer long and in places only 3 meters wide.'),
      spot(233, 2, 'Camels', 'Camel caravans carried spices, silk and sweet-smelling incense through Petra.'),
    ],
  },
  {
    id: 'everest-base-camp', name: 'Mount Everest', country: 'Nepal and China', region: 'South Asia', continent: 'Asia',
    lat: 27.9881, lon: 86.925, biome: 'mountain', climateZone: 'highland', timeZoneOffset: 5.75, wonder: 'Natural wonder', heading: 92,
    clues: [
      'You are in the Northern Hemisphere, in the middle of Asia.',
      'It is freezing, and the air is so thin that you breathe hard. Ice and bare rock are all around you.',
      'Colorful prayer flags flutter here. Yaks carry the bags of climbers who want to stand on top of the world.',
    ],
    fieldNotes: 'Everest is the highest mountain above sea level: 8,849 meters. Two plates of the Earth’s crust are still pushing together here, so it grows a tiny bit each year. Tenzing Norgay and Edmund Hillary were the first known to reach the top, in 1953.',
    kiwixQuery: 'Mount Everest',
    hotspots: [
      spot(92, 25, 'The summit', 'In Nepali the mountain is called Sagarmatha, and in Tibetan Chomolungma. At the top, each breath holds only a third of the oxygen you are used to.'),
      spot(40, 3, 'Prayer flags', 'The five colors stand for sky, wind, fire, water and earth. The wind is said to carry their good wishes everywhere.'),
      spot(232, -2, 'Yaks', 'Thick, shaggy hair and big lungs help yaks to live high in the cold mountains.'),
      spot(137.5, -4, 'Base camp', 'Climbers live here for weeks, so that their bodies can slowly get used to the thin air.'),
    ],
  },
  {
    id: 'ha-long-bay', name: 'Ha Long Bay', country: 'Vietnam', region: 'Southeast Asia', continent: 'Asia',
    lat: 20.9101, lon: 107.1839, biome: 'coast', climateZone: 'temperate', timeZoneOffset: 7, wonder: 'World Heritage', heading: 6,
    clues: [
      'You are in the Northern Hemisphere, in the southeast of Asia.',
      'Summers are hot and wet, and winters are mild and misty. Rain has slowly carved the limestone.',
      'The name of this bay means “where the dragon comes down”. People here love noodle soup called phở.',
    ],
    fieldNotes: 'About 1,600 islands rise out of this bay. In the story, a dragon came down from the mountains and its tail carved the valleys, which the sea then filled. Scientists say that rain wore away the soft limestone.',
    kiwixQuery: 'Ha Long Bay',
    hotspots: [
      spot(24, 9, 'Limestone islands', 'These steep towers are called karsts. Many of them hide caves with stone icicles inside.'),
      spot(6, 3, 'Junk boat', 'Thin wooden ribs stretch right across the sail. A sailor can fold it like a fan.'),
      spot(124, 0, 'Floating village', 'Families lived on the water here for many years. They fished, and children went to school by boat.'),
    ],
  },
  // --- Europe ----------------------------------------------------------------------------------
  {
    id: 'eiffel-tower', name: 'Eiffel Tower', country: 'France', region: 'Western Europe', continent: 'Europe',
    lat: 48.8584, lon: 2.2945, biome: 'city', climateZone: 'temperate', timeZoneOffset: 1, wonder: 'World Heritage', heading: 315, tilt: 14,
    clues: [
      'You are in the Northern Hemisphere, in the west of Europe.',
      'The weather is mild, with some rain in every season. A river curls through the city.',
      'People buy long, crusty baguettes here. Many said that this iron tower was ugly when it was new.',
    ],
    fieldNotes: 'The Eiffel Tower was built for a world fair in 1889 and was meant to stand for only 20 years. It was saved because it made a great radio mast. On hot days its iron grows, and the tower gets up to 15 centimeters taller.',
    kiwixQuery: 'Eiffel Tower',
    hotspots: [
      spot(315, 24, 'The iron tower', 'It is 330 meters tall and held together by 2.5 million rivets. It gets a new coat of paint about every seven years.'),
      spot(338, -5, 'Picnic', 'The long lawn is called the Champ de Mars. It is a favorite place for a picnic.'),
      spot(135, 4, 'Military School', 'The École Militaire is more than 250 years old. Napoleon was a student here.'),
      spot(50, 6, 'Paris apartments', 'Many streets were rebuilt in the 1800s with cream-colored stone, iron balconies and gray roofs.'),
    ],
  },
  {
    id: 'rome-colosseum', name: 'Colosseum', country: 'Italy', region: 'Southern Europe', continent: 'Europe',
    lat: 41.8902, lon: 12.4922, biome: 'city', climateZone: 'temperate', timeZoneOffset: 1, wonder: 'New Seven Wonders', heading: 18, tilt: 9,
    clues: [
      'You are in the Northern Hemisphere, in the south of Europe.',
      'Summers are hot and dry, and winters are mild. Umbrella-shaped pine trees grow between old stones.',
      'Gladiators fought in this giant stone ring. The country is shaped like a boot and is the home of pizza.',
    ],
    fieldNotes: 'The Colosseum opened in the year 80 and could hold about 50,000 people. It had numbered entrances, just like a stadium today. Lifts under the floor raised animals and scenery up into the arena.',
    kiwixQuery: 'Colosseum',
    hotspots: [
      spot(18, 14, 'Rows of arches', 'An arch passes the weight above it down both sides. That lets a wall be tall, strong and full of openings.'),
      spot(300, 6, 'Arch of Constantine', 'It was put up in the year 315 to celebrate a victory of Emperor Constantine.'),
      spot(233, 5, 'Roman Forum', 'These columns stood in the busy heart of ancient Rome, with its markets, courts and temples.'),
      spot(322, 12, 'Umbrella pines', 'These pines give us pine nuts, which people use to make green pesto sauce.'),
    ],
  },
  {
    id: 'stonehenge', name: 'Stonehenge', country: 'United Kingdom', region: 'Northern Europe', continent: 'Europe',
    lat: 51.1789, lon: -1.8262, biome: 'grassland', climateZone: 'temperate', timeZoneOffset: 0, wonder: 'World Heritage', heading: 50,
    clues: [
      'You are in the Northern Hemisphere, on an island in the northwest of Europe.',
      'It is often cloudy and hardly ever very hot or very cold. Sheep graze on green, rolling hills.',
      'Nobody knows for sure why people dragged these huge stones here 4,500 years ago. The island is also known for red buses and tea.',
    ],
    fieldNotes: 'The biggest stones weigh about as much as four elephants each. The smaller bluestones came from Wales, more than 200 kilometers away. On the longest day of the year, the Sun rises in line with the stones.',
    kiwixQuery: 'Stonehenge',
    hotspots: [
      spot(38, 5, 'The great circle', 'The stones across the top fit onto the others with knobs and holes, as carpenters join wood.'),
      spot(50, 6, 'Midsummer sunrise', 'Around June 21 people still gather here to watch the Sun come up beside the Heel Stone.'),
      spot(306, 1, 'Burial mounds', 'These grassy bumps are called barrows. Important people were buried under them long ago.'),
      spot(200, -2, 'Sheep', 'Sheep have grazed on these plains for thousands of years. They keep the grass short.'),
    ],
  },
  {
    id: 'santorini-oia', name: 'Santorini', country: 'Greece', region: 'Southern Europe', continent: 'Europe',
    lat: 36.4618, lon: 25.3753, biome: 'coast', climateZone: 'temperate', timeZoneOffset: 2, wonder: null, heading: 340,
    clues: [
      'You are in the Northern Hemisphere, on an island in the south of Europe.',
      'Summer is hot, dry and windy. The cliffs are the edge of a volcano that blew up long ago.',
      'White houses with blue domes look out over the sea. The Olympic Games were invented in this country.',
    ],
    fieldNotes: 'Santorini is what was left after a giant volcano erupted about 3,600 years ago. The middle sank and the sea rushed in. White walls send the hot sunshine away and keep the houses cool.',
    kiwixQuery: 'Santorini',
    hotspots: [
      spot(338, -2, 'Blue domes', 'Many blue-domed buildings are small churches. The colors match the Greek flag.'),
      spot(262, -4, 'The caldera', 'This round bay is the inside of the old volcano. The water is up to about 390 meters deep.'),
      spot(18, 5, 'Windmill', 'The island wind once turned these mills to grind grain into flour.'),
      spot(292, -10, 'Cat', 'Cats nap in the sun all over the Greek islands, and neighbors often feed them.'),
    ],
  },
  {
    id: 'kinderdijk-windmills', name: 'Windmills of Kinderdijk', country: 'Netherlands', region: 'Western Europe', continent: 'Europe',
    lat: 51.8836, lon: 4.6396, biome: 'river', climateZone: 'temperate', timeZoneOffset: 1, wonder: 'World Heritage', heading: 0,
    clues: [
      'You are in the Northern Hemisphere, in the west of Europe.',
      'The land is flat, green and wet. Much of it lies lower than the sea, so water must be pumped away.',
      'Everyone rides a bicycle, tulips bloom in spring, and these windmills kept feet dry.',
    ],
    fieldNotes: 'Nineteen windmills were built here around 1740 to pump water out of the low land and into the river. About a quarter of the Netherlands lies below sea level. People protect it with dikes, pumps and huge gates.',
    kiwixQuery: 'Kinderdijk',
    hotspots: [
      spot(334, 8, 'Windmill', 'The wind turns the sails, the sails turn a big wheel, and the wheel scoops water up to a higher canal.'),
      spot(4, -4, 'Cyclists', 'This country has more bicycles than people!'),
      spot(298, -6, 'Swans', 'Swans often stay with the same partner for many years.'),
      spot(30, 6, 'Miller’s home', 'Families lived inside the mills. By setting the sails in a special way, a miller could send messages.'),
    ],
  },
  {
    id: 'iceland-northern-lights', name: 'Skógafoss', country: 'Iceland', region: 'Northern Europe', continent: 'Europe',
    lat: 63.5321, lon: -19.5114, biome: 'river', climateZone: 'cold', timeZoneOffset: 0, wonder: null, heading: 44, tilt: 12,
    clues: [
      'You are far north, on an island close to the Arctic Circle.',
      'Winter days are very short. Glaciers sit on top of volcanoes, and hot water bubbles out of the ground.',
      'Vikings settled here, and houses had roofs of grass. On clear winter nights green lights dance in the sky.',
    ],
    fieldNotes: 'Skógafoss drops 60 meters over a cliff that used to be the seashore. The northern lights shine when tiny particles from the Sun hit gases high up in our air. Oxygen glows green and red, and nitrogen blue and purple.',
    kiwixQuery: 'Skógafoss',
    hotspots: [
      spot(78, 30, 'Northern lights', 'They glow about 100 kilometers above you, higher than airplanes can fly.'),
      spot(10, 14, 'The waterfall', 'An old story says that a Viking hid a chest of gold behind the water.'),
      spot(96, 0, 'Turf houses', 'A thick layer of soil and grass kept the warmth in. Trees for building were hard to find.'),
      spot(143, -3, 'Icelandic horses', 'Small, strong and woolly. They have an extra-smooth step of their own called the tölt.'),
    ],
  },
  // --- North America ------------------------------------------------------------------------------
  {
    id: 'grand-canyon', name: 'Grand Canyon', country: 'United States', region: 'North America', continent: 'North America',
    lat: 36.0544, lon: -112.1401, biome: 'desert', climateZone: 'dry', timeZoneOffset: -7, wonder: 'Natural wonder', heading: 5,
    clues: [
      'You are in the Northern and Western Hemispheres, in North America.',
      'It is dry and sunny, with twisted juniper trees. A river far below has cut through layer after layer of rock.',
      'This giant canyon is in Arizona. Condors with wings 3 meters wide glide above it.',
    ],
    fieldNotes: 'The Colorado River has carved this canyon for about 5 to 6 million years. It is 446 kilometers long and up to 1.8 kilometers deep. The rocks at the bottom are almost 2 billion years old.',
    kiwixQuery: 'Grand Canyon',
    hotspots: [
      spot(355, -5, 'Layers of rock', 'Each stripe was once sand, mud or sea floor. The deeper you look, the further back in time you see.'),
      spot(28, -9, 'The deep canyon', 'It can be more than 15 degrees warmer at the bottom than up here on the rim.'),
      spot(14, 10, 'California condor', 'The largest land bird in North America. Only 22 wild condors were left in the 1980s, and people have helped them to come back.'),
      spot(98, 2, 'Juniper', 'It grows slowly, twists in the wind and can live for hundreds of years with very little rain.'),
    ],
  },
  {
    id: 'statue-of-liberty', name: 'Statue of Liberty', country: 'United States', region: 'North America', continent: 'North America',
    lat: 40.6892, lon: -74.0445, biome: 'city', climateZone: 'temperate', timeZoneOffset: -5, wonder: 'World Heritage', heading: 315, tilt: 16,
    clues: [
      'You are in the Northern and Western Hemispheres, on the east coast of a continent.',
      'Summers are warm and winters can be snowy. You stand on a small island in a busy harbor.',
      'Yellow taxis and skyscrapers fill the city across the water. This green lady was a gift from France.',
    ],
    fieldNotes: 'The statue was a gift from the people of France and opened in 1886. Her copper skin is about as thick as two small coins. It was brown when it was new, and the sea air slowly turned it green.',
    kiwixQuery: 'Statue of Liberty',
    hotspots: [
      spot(315, 27, 'Lady Liberty', 'She stands for freedom. The seven points on her crown are often said to stand for the seven seas and continents.'),
      spot(46, 5, 'Manhattan', 'One World Trade Center is the tallest tower here. It is 1,776 feet high, to match the year 1776.'),
      spot(76, 0, 'Bridge', 'Strong steel cables hang from tall towers and carry the road over the water.'),
      spot(98, 0, 'Ferry', 'Boats are the only way for visitors to reach the island.'),
    ],
  },
  {
    id: 'chichen-itza', name: 'Chichén Itzá', country: 'Mexico', region: 'Mexico', continent: 'North America',
    lat: 20.6843, lon: -88.5678, biome: 'rainforest', climateZone: 'tropical', timeZoneOffset: -6, wonder: 'New Seven Wonders', heading: 24, tilt: 6,
    clues: [
      'You are in the Northern and Western Hemispheres, south of the United States.',
      'It is hot all year. The land is flat and forested, and rain sinks into deep, round pools called cenotes.',
      'The Maya built this step pyramid. The country also gave us tacos, chocolate and the Day of the Dead.',
    ],
    fieldNotes: 'The pyramid works as a giant calendar. Its four stairways and the top step add up to 365, one for each day of the year. At the start of spring and autumn, a shadow like a snake slides down the stairs.',
    kiwixQuery: 'Chichen Itza',
    hotspots: [
      spot(24, 15, 'El Castillo', 'The pyramid is about 30 meters high. A smaller, older pyramid is hidden inside.'),
      spot(82, 2, 'Temple of the Warriors', 'Rows of carved columns once held up a roof. Many show warriors in feather headdresses.'),
      spot(305, 3, 'The great ball court', 'Players kept a heavy rubber ball in the air with their hips and aimed for stone rings high on the wall.'),
      spot(38, -2, 'Iguana', 'Iguanas need the Sun to warm up, so old stones make perfect beds.'),
    ],
  },
  {
    id: 'moraine-lake', name: 'Moraine Lake', country: 'Canada', region: 'North America', continent: 'North America',
    lat: 51.3217, lon: -116.186, biome: 'mountain', climateZone: 'cold', timeZoneOffset: -7, wonder: 'World Heritage', heading: 208, tilt: 5,
    clues: [
      'You are in the Northern and Western Hemispheres, in the north of a continent.',
      'Winters are long and snowy. Glaciers grind the mountains into powder that turns this lake bright blue.',
      'Grizzly bears live in these Rocky Mountains. A maple leaf is on the country’s flag.',
    ],
    fieldNotes: 'The lake gets its bright blue from “rock flour”, a fine powder that glaciers grind off the mountains. The powder floats in the water and scatters blue light. The lake is frozen for more than half of the year.',
    kiwixQuery: 'Moraine Lake',
    hotspots: [
      spot(178, 19, 'Valley of the Ten Peaks', 'The peaks are more than 3,000 meters high. They were once numbered from one to ten in the Stoney language.'),
      spot(199.5, -5, 'Red canoes', 'First Nations people invented the canoe. Light boats were perfect for rivers and lakes.'),
      spot(20, 6, 'Conifer forest', 'Snow slides right off the sloping branches, so they do not break in winter.'),
      spot(176.6, -34, 'Ground squirrel', 'It fills its cheeks with seeds and sleeps under the snow for most of the winter.'),
    ],
  },
  {
    id: 'arenal-volcano', name: 'Arenal Volcano', country: 'Costa Rica', region: 'Central America', continent: 'North America',
    lat: 10.4626, lon: -84.7032, biome: 'rainforest', climateZone: 'tropical', timeZoneOffset: -6, wonder: null, heading: 88, tilt: 6,
    clues: [
      'You are a little north of the equator, on a narrow bridge of land between two oceans.',
      'Warm rain falls on most days, and thick forest covers the slopes of a volcano.',
      'Toucans and sloths live here. This small country has no army and is famous for looking after nature.',
    ],
    fieldNotes: 'Arenal looked quiet until it suddenly erupted in 1968. It stayed active until 2010. Costa Rica covers only a tiny part of the Earth’s land but is home to about one in every 20 kinds of living things.',
    kiwixQuery: 'Arenal Volcano',
    hotspots: [
      spot(101, 13, 'The volcano', 'Its cone is about 1,670 meters high. For years people watched glowing rocks tumble down its sides at night.'),
      spot(74.5, 10, 'Toucan', 'Its big beak is light and hollow. It helps the bird to reach fruit and to cool down.'),
      spot(24, 15, 'Sloth', 'A sloth moves so slowly that tiny green plants grow in its fur. It climbs down only about once a week.'),
      spot(286, 7, 'Hanging bridge', 'Bridges let scientists and visitors walk among the treetops, where most rainforest animals live.'),
    ],
  },
  // --- South America --------------------------------------------------------------------------------
  {
    id: 'machu-picchu', name: 'Machu Picchu', country: 'Peru', region: 'Andes', continent: 'South America',
    lat: -13.1631, lon: -72.545, biome: 'mountain', climateZone: 'highland', timeZoneOffset: -5, wonder: 'New Seven Wonders', heading: 342, tilt: 4,
    clues: [
      'You are in the Southern and Western Hemispheres, in South America.',
      'You are high up in green mountains. Clouds drift past, and the days are mild but the nights are cold.',
      'The Inca built this stone city without wheels or iron tools. Llamas still walk between the walls.',
    ],
    fieldNotes: 'The Inca built Machu Picchu around 1450, some 2,430 meters above the sea. They cut stones so exactly that no cement was needed. The city was left empty about 100 years later, and forest grew over it.',
    kiwixQuery: 'Machu Picchu',
    hotspots: [
      spot(339, 14, 'Huayna Picchu', 'This steep peak’s name means “young mountain”. Inca steps climb all the way to the top.'),
      spot(338, -13, 'The stone city', 'About 200 buildings stood here: homes, temples and storehouses. Clever drains carried the rain away.'),
      spot(352, -21, 'Llamas', 'Llamas carried loads for the Inca and gave them wool. An annoyed llama may spit!'),
      spot(18, 14, 'Andean condor', 'It can glide for hours without flapping its wings, riding on rising warm air.'),
    ],
  },
  {
    id: 'rio-de-janeiro', name: 'Rio de Janeiro', country: 'Brazil', region: 'Brazil', continent: 'South America',
    lat: -22.9519, lon: -43.2105, biome: 'coast', climateZone: 'tropical', timeZoneOffset: -3, wonder: 'New Seven Wonders', heading: 100,
    clues: [
      'You are in the Southern and Western Hemispheres, on the coast of the Atlantic Ocean.',
      'It is warm and often rainy. Round granite hills and green forest rise straight out of the city.',
      'People here speak Portuguese, love football and dance the samba at carnival.',
    ],
    fieldNotes: 'The statue of Christ the Redeemer stands on top of Mount Corcovado, 710 meters above the sea. It opened in 1931 and is 30 meters tall. The forest around it was planted again by hand in the 1800s.',
    kiwixQuery: 'Christ the Redeemer (statue)',
    hotspots: [
      spot(270, 28, 'Christ the Redeemer', 'The arms are 28 meters from fingertip to fingertip. Lightning strikes the statue several times a year.'),
      spot(98, 0, 'Sugarloaf Mountain', 'This hill is one solid lump of granite, 396 meters high.'),
      spot(101.5, 1.5, 'Cable car', 'The first cable car went up here in 1912. The ride to the top has two parts.'),
      spot(112, -8, 'City and beaches', 'More than six million people live between the hills and the sea. Copacabana beach is 4 kilometers long.'),
    ],
  },
  {
    id: 'amazon-river', name: 'Amazon River', country: 'Brazil', region: 'Amazon Basin', continent: 'South America',
    lat: -3.4653, lon: -62.2159, biome: 'rainforest', climateZone: 'tropical', timeZoneOffset: -4, wonder: null, heading: 5,
    clues: [
      'You are very close to the equator, in South America.',
      'It is hot and wet all year. Every year the river floods the forest, sometimes up to the treetops.',
      'Pink dolphins swim in this river. No other river on Earth carries so much water.',
    ],
    fieldNotes: 'The Amazon carries more water than the next seven largest rivers together. The rainforest around it is home to about one in ten of all the kinds of animals and plants we know.',
    kiwixQuery: 'Amazon River',
    hotspots: [
      spot(333, -10, 'Giant water lilies', 'The leaves can be over 2 meters wide. Ribs underneath make them so strong that a small child could sit on one.'),
      spot(13, -4, 'Pink river dolphins', 'They bend their necks to swim between trees when the forest is flooded.'),
      spot(67, 2, 'Houses on stilts', 'The river can rise by more than 10 meters. Stilts keep the floors dry.'),
      spot(296, 11, 'Macaws', 'These big parrots can live for more than 50 years and often stay with one partner.'),
      spot(157, -16, 'Capybara', 'The largest rodent in the world, and a very good swimmer.'),
    ],
  },
  {
    id: 'salar-de-uyuni', name: 'Salar de Uyuni', country: 'Bolivia', region: 'Andes', continent: 'South America',
    lat: -20.1338, lon: -67.4891, biome: 'desert', climateZone: 'highland', timeZoneOffset: -4, wonder: null, heading: 4,
    clues: [
      'You are in the Southern and Western Hemispheres, in South America.',
      'You are high up, where it is sunny, windy and cold at night. A huge old lake dried out here.',
      'The ground is not snow but salt! After rain it becomes the biggest mirror on Earth.',
    ],
    fieldNotes: 'This is the largest salt flat in the world, over 10,000 square kilometers. It lies 3,650 meters above the sea. The ground is so flat that satellites use it to check how well they measure height.',
    kiwixQuery: 'Salar de Uyuni',
    hotspots: [
      spot(4, 4, 'Tunupa volcano', 'In an old Aymara story, the giantess Tunupa cried when she fed her baby. Her milk and tears became the white plain.'),
      spot(156, -4, 'Flamingos', 'They come here to raise their chicks. Tiny red life in the salty water turns their feathers pink.'),
      spot(208, 1, 'Cactus island', 'This hill was once an island in a lake. Its giant cacti grow only about 1 centimeter a year.'),
      spot(59, -1, 'Salt cones', 'Workers scrape the salt into piles so that it dries in the sun and wind.'),
    ],
  },
  {
    id: 'torres-del-paine', name: 'Torres del Paine', country: 'Chile', region: 'Patagonia', continent: 'South America',
    lat: -50.9423, lon: -73.4068, biome: 'mountain', climateZone: 'cold', timeZoneOffset: -3, wonder: null, heading: 342,
    clues: [
      'You are far south in the Western Hemisphere, near the tip of South America.',
      'It is cool and extremely windy. Glaciers drop blocks of blue ice into the lakes.',
      'Guanacos, wild cousins of the llama, live here in Patagonia. The country is long and very thin.',
    ],
    fieldNotes: 'The three granite towers are up to about 2,850 meters high. Ice wore away the softer rock around them. The wind here can blow faster than 100 kilometers an hour.',
    kiwixQuery: 'Torres del Paine National Park',
    hotspots: [
      spot(340, 13, 'The granite towers', 'Melted rock cooled slowly deep underground, about 12 million years ago. Later, ice uncovered it.'),
      spot(348, -1, 'Icebergs', 'Old glacier ice is pressed so hard that hardly any air is left in it. That makes it look blue.'),
      spot(26, -5, 'Guanacos', 'They call loudly to warn the herd when a puma is near.'),
      spot(84, 0, 'Bent trees', 'The strong west wind blows so often that trees grow leaning over.'),
    ],
  },
  // --- Oceania ----------------------------------------------------------------------------------------
  {
    id: 'sydney-harbour', name: 'Sydney Harbour', country: 'Australia', region: 'Australia', continent: 'Oceania',
    lat: -33.8568, lon: 151.2153, biome: 'coast', climateZone: 'temperate', timeZoneOffset: 10, wonder: 'World Heritage', heading: 302,
    clues: [
      'You are in the Southern and Eastern Hemispheres, on the coast of the Pacific Ocean.',
      'Summers are warm and winters are mild. Here it is summer at Christmas!',
      'This concert hall looks like white sails. Kangaroos and koalas live in the same country.',
    ],
    fieldNotes: 'The Opera House opened in 1973 after 14 years of building. More than a million tiles cover its roof “shells”. The architect, Jørn Utzon, found their shape by thinking of pieces of one big ball.',
    kiwixQuery: 'Sydney Opera House',
    hotspots: [
      spot(288.5, 6, 'Sydney Opera House', 'Rain washes the shiny tiles clean, so the roof stays bright by itself.'),
      spot(322, 6, 'Harbour Bridge', 'People call it “the Coathanger”. Its steel arch opened in 1932 and is 503 meters long.'),
      spot(244, 8, 'City skyline', 'The golden turret on Sydney Tower looks out over the whole city.'),
      spot(244, -19, 'Cockatoos', 'These clever, noisy parrots have learned to open rubbish bins!'),
      spot(128, 11, 'Gum trees', 'Eucalyptus trees are called gum trees here. Their oily leaves are a koala’s favorite food.'),
    ],
  },
  {
    id: 'uluru', name: 'Uluru', country: 'Australia', region: 'Central Australia', continent: 'Oceania',
    lat: -25.3444, lon: 131.0369, biome: 'desert', climateZone: 'dry', timeZoneOffset: 9.5, wonder: 'World Heritage', heading: 88,
    clues: [
      'You are in the Southern and Eastern Hemispheres, far from any coast.',
      'This is a hot, red desert with prickly grass. The sand is red because the iron in it has rusted.',
      'The Anangu people have cared for this holy rock for tens of thousands of years. Kangaroos hop past it.',
    ],
    fieldNotes: 'Uluru rises 348 meters above the plain, and most of the rock is still under the ground. It is sacred to the Anangu, its traditional owners. They ask visitors not to climb it, and since 2019 nobody may.',
    kiwixQuery: 'Uluru',
    hotspots: [
      spot(92, 6, 'The great rock', 'The rock is gray inside. Iron in its surface has rusted, and at sunset it glows like fire.'),
      spot(64, -2, 'Red kangaroos', 'The largest of all kangaroos. One jump can carry them 8 meters.'),
      spot(268, 3, 'Kata Tjuta', 'The name means “many heads”: 36 domes of rock. The tallest is even higher than Uluru.'),
      spot(172, -17, 'Thorny devil', 'This little lizard drinks through its skin. Grooves between its spikes lead dew to its mouth.'),
    ],
  },
  {
    id: 'milford-sound', name: 'Milford Sound', country: 'New Zealand', region: 'South Island', continent: 'Oceania',
    lat: -44.6414, lon: 167.8974, biome: 'coast', climateZone: 'temperate', timeZoneOffset: 12, wonder: 'World Heritage', heading: 312,
    clues: [
      'You are in the Southern and Eastern Hemispheres, on an island in the Pacific Ocean.',
      'This is one of the wettest places on Earth. Glaciers carved the steep valley, and the sea filled it.',
      'Māori people call it Piopiotahi. The kiwi, a bird that cannot fly, lives in this country.',
    ],
    fieldNotes: 'Glaciers carved this deep valley, and then the sea flowed in: that is a fjord. It rains here on about 180 days a year. After a storm, hundreds of new waterfalls appear.',
    kiwixQuery: 'Milford Sound',
    hotspots: [
      spot(297, 20, 'Mitre Peak', 'It rises 1,683 meters straight from the sea. It is named after a bishop’s pointed hat, a mitre.'),
      spot(352, 6, 'Waterfalls', 'Rain rushes down the bare rock because there is hardly any soil to soak it up.'),
      spot(328, -3, 'Fur seals', 'They come up on the rocks to warm themselves and rest after hunting for fish.'),
      spot(22, -9, 'Kea', 'A mountain parrot that loves to play. It is known for pulling rubber off cars!'),
      spot(232, 9, 'Tree ferns', 'The silver fern is a symbol of New Zealand. Ferns are older than the dinosaurs.'),
    ],
  },
  {
    id: 'rapa-nui-moai', name: 'Rapa Nui (Easter Island)', country: 'Chile', region: 'Polynesia', continent: 'Oceania',
    lat: -27.1258, lon: -109.2769, biome: 'grassland', climateZone: 'tropical', timeZoneOffset: -6, wonder: 'World Heritage', heading: 126,
    clues: [
      'You are in the Southern and Western Hemispheres, in the middle of the Pacific Ocean.',
      'It is warm, windy and grassy. Three old volcanoes made this small island.',
      'Hundreds of giant stone heads stand here. The nearest neighbors live 2,000 kilometers away.',
    ],
    fieldNotes: 'The Rapa Nui people carved nearly 1,000 statues, called moai, from the 1200s on. The statues honor their ancestors, and most of them look inland to watch over the villages.',
    kiwixQuery: 'Moai',
    hotspots: [
      spot(126, 5, 'Ahu Tongariki', 'Fifteen moai stand on this platform. A huge wave knocked them down in 1960, and people put them back up in the 1990s.'),
      spot(168, 7, 'A red topknot', 'Some moai wear a pukao made of red volcanic rock. It may show long hair tied up in a bun.'),
      spot(292, 7, 'Rano Raraku', 'Almost all the moai were carved in this old volcano. Hundreds are still here, some of them unfinished.'),
      spot(256, -3, 'A fallen moai', 'In one test, people “walked” a moai upright by rocking it from side to side with ropes.'),
    ],
  },
  {
    id: 'great-barrier-reef', name: 'Great Barrier Reef', country: 'Australia', region: 'Coral Sea', continent: 'Oceania',
    lat: -18.2871, lon: 147.6992, biome: 'ocean', climateZone: 'tropical', timeZoneOffset: 10, wonder: 'Natural wonder', heading: 340, tilt: 0,
    clues: [
      'You are in the Southern and Eastern Hemispheres, and you are under water!',
      'The sea is warm, shallow and clear, so sunlight reaches the bottom.',
      'Tiny animals built this, the largest living structure on Earth. It lies along the coast of Queensland.',
    ],
    fieldNotes: 'The reef is more than 2,300 kilometers long and is made of about 2,900 smaller reefs. Corals look like plants, but they are colonies of tiny animals. When the sea gets too warm, they lose their color. That is called bleaching.',
    kiwixQuery: 'Great Barrier Reef',
    hotspots: [
      spot(338, 5, 'Green sea turtle', 'It breathes air like you, but can hold its breath for hours while it sleeps.'),
      spot(64, -24, 'Clownfish', 'A coat of slime protects clownfish from the anemone’s sting. In return, they keep the anemone clean.'),
      spot(140, 17, 'Manta ray', 'A gentle giant that eats some of the smallest animals in the sea.'),
      spot(172, -20, 'Giant clam', 'It can weigh more than 200 kilograms and live for 100 years.'),
    ],
  },
  // --- Antarctica -----------------------------------------------------------------------------------------
  {
    id: 'antarctic-peninsula', name: 'Neko Harbour', country: 'Antarctic Peninsula', region: 'Antarctic Peninsula', continent: 'Antarctica',
    lat: -64.8446, lon: -62.53, biome: 'polar', climateZone: 'polar', timeZoneOffset: -3, wonder: null, heading: 0,
    clues: [
      'You are extremely far south, on a continent where nobody lives for good.',
      'Ice covers nearly everything. In summer it warms up to just above freezing at the coast.',
      'Gentoo penguins nest here. This long arm of land points toward South America.',
    ],
    fieldNotes: 'Antarctica belongs to no country. More than 50 countries have signed a treaty to keep it for peace and science. The ice on this continent holds most of the fresh water on Earth.',
    kiwixQuery: 'Antarctic Peninsula',
    hotspots: [
      spot(35.5, -20, 'Gentoo penguins', 'The fastest swimmers of all penguins. They give each other pebbles as presents for their nests.'),
      spot(352, -2, 'Humpback whale', 'It travels thousands of kilometers to eat krill here in summer. Each tail has its own pattern.'),
      spot(18, 3, 'Icebergs', 'Only about a tenth of an iceberg shows above the water. The rest hides below.'),
      spot(154, 4, 'Research station', 'Scientists study the ice, the weather and the animals. Bright red is easy to find in a snowstorm.'),
      spot(283, -8, 'Seals', 'A thick layer of fat called blubber keeps seals warm in icy water.'),
    ],
  },
  {
    id: 'mount-erebus', name: 'Mount Erebus and Cape Evans', country: 'Ross Island', region: 'Ross Sea', continent: 'Antarctica',
    lat: -77.6366, lon: 166.4173, biome: 'polar', climateZone: 'polar', timeZoneOffset: 12, wonder: null, heading: 50,
    clues: [
      'You are only about 1,400 kilometers from the South Pole.',
      'The Sun does not set for months in summer, and does not rise for months in winter. Even the sea freezes.',
      'An explorers’ hut from 1911 still stands here, below a volcano that is always steaming.',
    ],
    fieldNotes: 'Mount Erebus is the southernmost active volcano on Earth, and a lake of lava bubbles in its crater. Captain Scott’s team lived in the wooden hut in 1911. The cold has kept their food and tools just as they left them.',
    kiwixQuery: 'Mount Erebus',
    hotspots: [
      spot(64, 13, 'Mount Erebus', 'This volcano is 3,794 meters high. Hot steam freezes into tall towers of ice on its slopes.'),
      spot(28, 5, 'Scott’s hut', 'Twenty-five men spent the dark winter here. Seaweed was packed into the walls to keep out the cold.'),
      spot(262, -9, 'Emperor penguins', 'The tallest penguins. In winter, fathers keep the egg warm on their feet for two months.'),
      spot(226, -4, 'Weddell seals', 'They live further south than any other wild mammal and chew holes in the ice so that they can breathe.'),
      spot(186, 1, 'Signpost', 'Every direction from the South Pole is north! From here, home is a very long way away.'),
    ],
  },
];

export const byId = new Map(LOCATIONS.map((place) => [place.id, place]));

/** `9.5` becomes `UTC+9:30`. */
export function offsetText(hours) {
  const minutes = Math.round(Math.abs(hours) * 60);
  if (minutes === 0) return 'UTC';
  return `UTC${hours < 0 ? '−' : '+'}${Math.floor(minutes / 60)}${minutes % 60 ? `:${String(minutes % 60).padStart(2, '0')}` : ''}`;
}

/** The clock time at a place, without summer time. */
export function timeAt(place, now = new Date()) {
  const there = new Date(now.getTime() + place.timeZoneOffset * 3_600_000);
  return `${there.getUTCHours()}:${String(there.getUTCMinutes()).padStart(2, '0')}`;
}
