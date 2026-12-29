/**
 * Real stars. Each is `[name or '', right ascension in hours, declination in degrees, brightness,
 * color]`. A smaller brightness number is brighter. `lines` join stars by their place in the list.
 * `far` gives distances in light-years, for the constellations that can be seen from the side.
 */

export const COLORS = { b: '#a9c7ff', w: '#f4f7ff', y: '#fff0c4', o: '#ffcf94', r: '#ffa27a' };

export const CONSTELLATIONS = [
  {
    id: 'orion', name: 'Orion', means: 'the Hunter', mark: '🏹',
    stars: [['Betelgeuse', 5.919, 7.41, 0.5, 'r'], ['Rigel', 5.242, -8.2, 0.13, 'b'], ['Bellatrix', 5.419, 6.35, 1.64, 'b'], ['Mintaka', 5.533, -0.3, 2.23, 'b'], ['Alnilam', 5.604, -1.2, 1.69, 'b'], ['Alnitak', 5.679, -1.94, 1.77, 'b'], ['Saiph', 5.796, -9.67, 2.06, 'b'], ['Meissa', 5.585, 9.93, 3.4, 'b']],
    lines: [[0, 2], [0, 5], [2, 3], [3, 4], [4, 5], [5, 6], [3, 1], [6, 1], [0, 7], [2, 7]],
    far: [550, 860, 250, 1200, 2000, 1260, 650, 1100],
    clue: 'Look for three bright stars in a short, straight row. They are the hunter’s belt.',
    myth: 'In Greek stories Orion was a giant hunter. He was stung by a scorpion, so the two were put on opposite sides of the sky.',
    science: 'Below the belt is a fuzzy patch: the Orion Nebula, a cloud where new stars are being born right now.',
  },
  {
    id: 'ursa-major', name: 'Ursa Major', means: 'the Great Bear', mark: '🐻',
    stars: [['Dubhe', 11.062, 61.75, 1.79, 'o'], ['Merak', 11.031, 56.38, 2.37, 'w'], ['Phecda', 11.897, 53.69, 2.44, 'w'], ['Megrez', 12.257, 57.03, 3.31, 'w'], ['Alioth', 12.9, 55.96, 1.77, 'w'], ['Mizar', 13.399, 54.93, 2.27, 'w'], ['Alkaid', 13.792, 49.31, 1.86, 'b'], ['', 8.504, 60.72, 3.36, 'y'], ['', 9.525, 63.06, 3.65, 'w'], ['', 9.85, 59.04, 3.8, 'w'], ['', 9.548, 51.68, 3.17, 'w'], ['Talitha', 8.987, 48.04, 3.14, 'w'], ['', 11.161, 44.5, 3.0, 'o'], ['', 10.372, 41.5, 3.05, 'r'], ['', 11.308, 33.09, 3.49, 'o'], ['', 11.767, 47.78, 3.7, 'o']],
    lines: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6], [0, 8], [8, 7], [7, 9], [9, 1], [9, 10], [10, 11], [2, 15], [15, 12], [12, 13], [15, 14]],
    far: [123, 80, 83, 81, 83, 83, 104],
    clue: 'Look north for seven stars shaped like a big ladle. They are the bear’s back and tail.',
    myth: 'Many peoples saw a bear here, in Greece and in North America too. The seven brightest stars are called the Big Dipper or the Plough.',
    science: 'Draw a line through the two stars at the end of the bowl and keep going. It points to the North Star!',
  },
  {
    id: 'ursa-minor', name: 'Ursa Minor', means: 'the Little Bear', mark: '🧸',
    stars: [['Polaris', 2.53, 89.26, 1.98, 'y'], ['', 17.537, 86.59, 4.35, 'w'], ['', 16.766, 82.04, 4.2, 'y'], ['', 15.734, 77.79, 4.3, 'w'], ['', 16.292, 75.76, 4.6, 'w'], ['Pherkad', 15.345, 71.83, 3.0, 'w'], ['Kochab', 14.845, 74.16, 2.08, 'o']],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]],
    clue: 'Look north. It is a small, faint ladle, and the end of its handle never moves.',
    myth: 'Sailors steered by its brightest star for thousands of years. It always shows where north is.',
    science: 'Polaris sits almost exactly above the North Pole. While Earth turns, every other star seems to circle round it.',
  },
  {
    id: 'cassiopeia', name: 'Cassiopeia', means: 'the Queen', mark: '👑',
    stars: [['Caph', 0.153, 59.15, 2.28, 'w'], ['Schedar', 0.675, 56.54, 2.24, 'o'], ['Navi', 0.945, 60.72, 2.47, 'b'], ['Ruchbah', 1.43, 60.24, 2.68, 'w'], ['Segin', 1.907, 63.67, 3.37, 'b']],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4]],
    far: [54, 228, 550, 99, 410],
    clue: 'Look in the north for five stars that make a letter W or M.',
    myth: 'Queen Cassiopeia boasted about her beauty. As a punishment she has to circle the North Star on her throne, half the time upside down.',
    science: 'In the year 1572 a star exploded here. It was so bright that people could see it by day.',
  },
  {
    id: 'cygnus', name: 'Cygnus', means: 'the Swan', mark: '🦢',
    stars: [['Deneb', 20.69, 45.28, 1.25, 'w'], ['Sadr', 20.371, 40.26, 2.23, 'y'], ['', 20.77, 33.97, 2.48, 'o'], ['', 19.75, 45.13, 2.87, 'b'], ['', 19.938, 35.08, 3.9, 'o'], ['Albireo', 19.512, 27.96, 3.05, 'o']],
    lines: [[0, 1], [1, 4], [4, 5], [1, 2], [1, 3]],
    clue: 'Look for a large cross. It is a swan flying along the Milky Way with its wings wide open.',
    myth: 'The god Zeus once dressed up as a swan. Others see the Northern Cross here.',
    science: 'Deneb is a giant. It shines with the light of tens of thousands of Suns, so we see it from very far away.',
  },
  {
    id: 'lyra', name: 'Lyra', means: 'the Harp', mark: '🎶',
    stars: [['Vega', 18.616, 38.78, 0.03, 'w'], ['', 18.746, 37.6, 4.35, 'w'], ['', 18.908, 36.9, 4.3, 'r'], ['Sulafat', 18.982, 32.69, 3.25, 'b'], ['Sheliak', 18.835, 33.36, 3.5, 'b']],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 1]],
    clue: 'Find one very bright, white star with a tiny slanted box next to it.',
    myth: 'This is the harp of Orpheus. When he played, wild animals lay down to listen, and even rocks were moved.',
    science: 'Vega is close, only 25 light-years away. In about 12,000 years it will be our north star.',
  },
  {
    id: 'aquila', name: 'Aquila', means: 'the Eagle', mark: '🦅',
    stars: [['Altair', 19.846, 8.87, 0.76, 'w'], ['Tarazed', 19.771, 10.61, 2.72, 'o'], ['Alshain', 19.922, 6.41, 3.7, 'y'], ['', 19.09, 13.86, 2.99, 'w'], ['', 19.425, 3.11, 3.36, 'w'], ['', 19.104, -4.88, 3.43, 'b'], ['', 20.188, -0.82, 3.24, 'b'], ['', 19.874, 1.01, 3.9, 'y']],
    lines: [[1, 0], [0, 2], [1, 3], [3, 4], [4, 5], [2, 7], [7, 6], [0, 4]],
    clue: 'Find a bright star with a fainter one on each side, like a bird with spread wings.',
    myth: 'The eagle carried thunderbolts for Zeus. In China, Altair is a herder who may meet the weaver Vega once a year.',
    science: 'Altair spins so fast that a day there lasts about 9 hours. It is squashed like a tangerine!',
  },
  {
    id: 'leo', name: 'Leo', means: 'the Lion', mark: '🦁',
    stars: [['Regulus', 10.14, 11.97, 1.36, 'b'], ['', 10.122, 16.76, 3.48, 'w'], ['Algieba', 10.333, 19.84, 2.01, 'o'], ['Adhafera', 10.278, 23.42, 3.43, 'y'], ['', 9.879, 26.01, 3.88, 'o'], ['', 9.764, 23.77, 2.97, 'y'], ['Zosma', 11.235, 20.52, 2.56, 'w'], ['Denebola', 11.818, 14.57, 2.14, 'w'], ['Chertan', 11.237, 15.43, 3.33, 'w']],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [2, 6], [6, 7], [7, 8], [8, 0], [6, 8]],
    clue: 'Look for a backwards question mark. That is the lion’s mane, with a bright star at the bottom.',
    myth: 'No arrow could hurt this lion. The hero Heracles had to wrestle it with his bare hands.',
    science: 'Every November, shooting stars called the Leonids seem to fly out of the lion’s mane.',
  },
  {
    id: 'bootes', name: 'Boötes', means: 'the Herder', mark: '🪁',
    stars: [['Arcturus', 14.261, 19.18, -0.05, 'o'], ['Izar', 14.75, 27.07, 2.4, 'o'], ['', 15.258, 33.31, 3.47, 'y'], ['Nekkar', 15.032, 40.39, 3.5, 'y'], ['Seginus', 14.535, 38.31, 3.03, 'w'], ['', 14.53, 30.37, 3.6, 'o'], ['Muphrid', 13.911, 18.4, 2.68, 'y']],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 6]],
    clue: 'Follow the curve of the Great Bear’s tail to a bright orange star at the bottom of a kite.',
    myth: 'He drives the Great Bear round and round the North Star.',
    science: 'Arcturus is an old giant star, about 25 times as wide as the Sun.',
  },
  {
    id: 'corona', name: 'Corona Borealis', means: 'the Northern Crown', mark: '💎',
    stars: [['', 15.549, 31.36, 4.1, 'b'], ['Nusakan', 15.464, 29.11, 3.7, 'w'], ['Alphecca', 15.578, 26.71, 2.23, 'w'], ['', 15.712, 26.3, 3.8, 'w'], ['', 15.827, 26.07, 4.6, 'y'], ['', 15.96, 26.88, 4.15, 'o']],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]],
    clue: 'It is a small half circle of stars next to the kite of Boötes.',
    myth: 'The god Dionysus threw Princess Ariadne’s wedding crown into the sky, and its jewels became stars.',
    science: 'One faint star here flares up about every 80 years. For a few nights it can be seen without a telescope.',
  },
  {
    id: 'scorpius', name: 'Scorpius', means: 'the Scorpion', mark: '🦂',
    stars: [['Antares', 16.49, -26.43, 1.06, 'r'], ['', 16.353, -25.59, 2.9, 'b'], ['Dschubba', 16.006, -22.62, 2.29, 'b'], ['', 16.091, -19.81, 2.56, 'b'], ['', 15.981, -26.11, 2.89, 'b'], ['', 16.598, -28.22, 2.82, 'b'], ['', 16.836, -34.29, 2.29, 'o'], ['', 16.865, -38.05, 3.0, 'b'], ['', 16.91, -42.36, 3.6, 'o'], ['', 17.203, -43.24, 3.3, 'w'], ['Sargas', 17.622, -43.0, 1.86, 'y'], ['', 17.793, -40.13, 3.0, 'y'], ['', 17.708, -39.03, 2.39, 'b'], ['Shaula', 17.56, -37.1, 1.62, 'b']],
    lines: [[3, 2], [2, 4], [2, 1], [1, 0], [0, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 12], [12, 13]],
    clue: 'Find a bright red star with a long, curved tail that ends in a hook.',
    myth: 'This is the scorpion that stung Orion. When it rises, Orion runs away below the horizon.',
    science: 'Antares is a red supergiant. If it stood where our Sun is, it would swallow Earth and Mars.',
  },
  {
    id: 'sagittarius', name: 'Sagittarius', means: 'the Archer', mark: '🫖',
    stars: [['Kaus Australis', 18.403, -34.38, 1.79, 'b'], ['Kaus Media', 18.35, -29.83, 2.72, 'o'], ['Kaus Borealis', 18.466, -25.42, 2.82, 'o'], ['', 18.761, -26.99, 3.17, 'b'], ['Nunki', 18.921, -26.3, 2.05, 'b'], ['', 19.116, -27.67, 3.32, 'o'], ['Ascella', 19.044, -29.88, 2.6, 'w'], ['Alnasl', 18.097, -30.42, 2.98, 'o']],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3], [6, 0], [1, 3], [1, 7], [7, 0]],
    clue: 'Look for a teapot! It has a lid, a handle and a spout.',
    myth: 'The archer is a centaur, half human and half horse, aiming an arrow at the scorpion’s heart.',
    science: 'The middle of our galaxy is just beyond the teapot’s spout. A giant black hole hides there.',
  },
  {
    id: 'gemini', name: 'Gemini', means: 'the Twins', mark: '👯',
    stars: [['Castor', 7.577, 31.89, 1.58, 'w'], ['Pollux', 7.755, 28.03, 1.16, 'o'], ['', 7.185, 30.25, 4.4, 'o'], ['Mebsuta', 6.732, 25.13, 3.06, 'y'], ['Tejat', 6.383, 22.51, 2.87, 'r'], ['Propus', 6.248, 22.51, 3.3, 'r'], ['', 7.599, 26.9, 4.06, 'o'], ['Wasat', 7.335, 21.98, 3.53, 'w'], ['Mekbuda', 7.068, 20.57, 3.9, 'y'], ['Alhena', 6.629, 16.4, 1.93, 'w'], ['', 7.741, 24.4, 3.57, 'y'], ['', 6.88, 33.96, 3.6, 'w'], ['', 7.302, 16.54, 3.58, 'w'], ['', 6.755, 12.9, 3.35, 'y']],
    lines: [[0, 2], [2, 3], [3, 4], [4, 5], [2, 11], [2, 6], [1, 6], [6, 7], [7, 8], [8, 9], [6, 10], [7, 12], [12, 13]],
    clue: 'Find two bright stars close together. They are the heads of two children standing side by side.',
    myth: 'Castor and Pollux were twin brothers who never wanted to be apart. Sailors asked them for good luck.',
    science: 'Castor looks like one star, but it is really six stars circling each other.',
  },
  {
    id: 'taurus', name: 'Taurus', means: 'the Bull', mark: '🐂',
    stars: [['Aldebaran', 4.599, 16.51, 0.85, 'o'], ['Elnath', 5.438, 28.61, 1.65, 'b'], ['', 5.627, 21.14, 3.0, 'b'], ['', 4.478, 15.87, 3.4, 'w'], ['', 4.33, 15.63, 3.65, 'y'], ['', 4.382, 17.54, 3.77, 'y'], ['Ain', 4.477, 19.18, 3.53, 'o'], ['', 4.011, 12.49, 3.4, 'b'], ['', 3.413, 9.03, 3.6, 'y'], ['Alcyone', 3.791, 24.11, 2.87, 'b'], ['', 3.75, 24.11, 3.7, 'b'], ['', 3.82, 24.05, 3.62, 'b'], ['', 3.763, 24.37, 3.87, 'b'], ['', 3.772, 23.95, 4.14, 'b']],
    lines: [[0, 2], [0, 3], [3, 4], [4, 5], [5, 6], [6, 1], [4, 7], [7, 8]],
    clue: 'Find an orange star in a small V shape. That is the bull’s face, with two long horns.',
    myth: 'Zeus turned into a snow-white bull and carried Princess Europa across the sea. Europe is named after her.',
    science: 'The tiny cluster on the bull’s back is the Pleiades, or Seven Sisters: young stars that were born together.',
  },
  {
    id: 'canis-major', name: 'Canis Major', means: 'the Great Dog', mark: '🐕',
    stars: [['Sirius', 6.752, -16.72, -1.46, 'w'], ['Mirzam', 6.378, -17.96, 1.98, 'b'], ['', 7.05, -23.83, 3.0, 'b'], ['Wezen', 7.14, -26.39, 1.83, 'y'], ['Adhara', 6.977, -28.97, 1.5, 'b'], ['Aludra', 7.402, -29.3, 2.45, 'b'], ['', 6.936, -17.05, 4.4, 'b'], ['', 7.063, -15.63, 4.1, 'b'], ['Furud', 6.338, -30.06, 3.0, 'b']],
    lines: [[0, 1], [0, 6], [6, 7], [0, 2], [2, 3], [3, 5], [3, 4], [4, 8]],
    clue: 'Follow Orion’s belt down to the brightest star in the whole night sky.',
    myth: 'This dog runs behind Orion and helps him hunt. The hot “dog days” of summer are named after its star, Sirius.',
    science: 'Sirius is bright because it is close: less than 9 light-years away. A tiny white dwarf circles round it.',
  },
  {
    id: 'pegasus', name: 'Pegasus', means: 'the Winged Horse', mark: '🐴',
    stars: [['Markab', 23.079, 15.21, 2.49, 'b'], ['Scheat', 23.063, 28.08, 2.42, 'r'], ['Alpheratz', 0.14, 29.09, 2.06, 'b'], ['Algenib', 0.22, 15.18, 2.83, 'b'], ['Homam', 22.691, 10.83, 3.4, 'b'], ['Biham', 22.17, 6.2, 3.5, 'w'], ['Enif', 21.736, 9.88, 2.39, 'o'], ['Matar', 22.717, 30.22, 2.94, 'y'], ['', 22.117, 25.35, 3.77, 'w']],
    lines: [[0, 1], [1, 2], [2, 3], [3, 0], [0, 4], [4, 5], [5, 6], [1, 7], [7, 8]],
    clue: 'Look for a huge, empty square of four stars.',
    myth: 'A horse with wings that could fly up to the gods. Wherever its hoof struck the ground, a spring appeared.',
    science: 'The first planet ever found around a star like our Sun is here. It was discovered in 1995.',
  },
  {
    id: 'andromeda', name: 'Andromeda', means: 'the Princess', mark: '🌌',
    stars: [['Alpheratz', 0.14, 29.09, 2.06, 'b'], ['', 0.655, 30.86, 3.27, 'o'], ['Mirach', 1.162, 35.62, 2.05, 'r'], ['Almach', 2.065, 42.33, 2.1, 'o'], ['', 0.946, 38.5, 3.87, 'w'], ['', 0.83, 41.08, 4.5, 'b']],
    lines: [[0, 1], [1, 2], [2, 3], [2, 4], [4, 5]],
    clue: 'Start at a corner of the great square of Pegasus and follow a curved line of stars.',
    myth: 'The princess was chained to a rock for a sea monster, until Perseus flew by and saved her.',
    science: 'A faint smudge here is the Andromeda Galaxy. Its light left 2.5 million years ago. It is the farthest thing you can see without a telescope.',
  },
  {
    id: 'perseus', name: 'Perseus', means: 'the Hero', mark: '🛡️',
    stars: [['Mirfak', 3.405, 49.86, 1.8, 'y'], ['', 3.08, 53.51, 2.9, 'y'], ['', 2.845, 55.9, 3.8, 'o'], ['', 3.715, 47.79, 3.0, 'b'], ['', 3.964, 40.01, 2.9, 'b'], ['', 3.902, 31.88, 2.85, 'b'], ['Algol', 3.136, 40.96, 2.1, 'b'], ['', 3.086, 38.84, 3.4, 'r']],
    lines: [[2, 1], [1, 0], [0, 3], [3, 4], [4, 5], [0, 6], [6, 7]],
    clue: 'Look between the W of Cassiopeia and the bull for a star with two bent legs below it.',
    myth: 'Perseus holds the head of Medusa, whose look turned people to stone. The star Algol is her eye.',
    science: 'Algol winks! Every 2.9 days a dimmer star passes in front of it, and it fades for a few hours.',
  },
  {
    id: 'crux', name: 'Crux', means: 'the Southern Cross', mark: '✨',
    stars: [['Acrux', 12.443, -63.1, 0.77, 'b'], ['Mimosa', 12.795, -59.69, 1.25, 'b'], ['Gacrux', 12.519, -57.11, 1.63, 'r'], ['Imai', 12.252, -58.75, 2.8, 'b']],
    lines: [[0, 2], [1, 3]],
    far: [320, 280, 88, 345],
    clue: 'It is the smallest constellation of all: four bright stars that make a cross. You must be in the south.',
    myth: 'People in Australia saw the head of an emu in the dark cloud beside it. The cross is on the flags of Australia, New Zealand and Brazil.',
    science: 'There is no bright star above the South Pole, but the long arm of the cross points the way there.',
  },
  {
    id: 'centaurus', name: 'Centaurus', means: 'the Centaur', mark: '🐎',
    stars: [['Rigil Kentaurus', 14.66, -60.83, -0.27, 'y'], ['Hadar', 14.064, -60.37, 0.61, 'b'], ['', 13.665, -53.47, 2.3, 'b'], ['', 13.926, -47.29, 2.55, 'b'], ['', 12.692, -48.96, 2.17, 'w'], ['', 12.139, -50.72, 2.6, 'b'], ['', 13.825, -41.69, 3.4, 'b'], ['Menkent', 14.111, -36.37, 2.06, 'o'], ['', 13.343, -36.71, 2.75, 'w'], ['', 14.592, -42.16, 2.3, 'b']],
    lines: [[0, 2], [1, 2], [2, 3], [2, 4], [4, 5], [3, 6], [6, 7], [6, 8], [3, 9]],
    clue: 'Look for two very bright stars next to the Southern Cross.',
    myth: 'Chiron the centaur was kind and wise. He taught heroes about medicine, music and the stars.',
    science: 'Rigil Kentaurus is part of the nearest group of stars to our Sun, only a little over 4 light-years away.',
  },
  {
    id: 'carina', name: 'Carina', means: 'the Ship’s Keel', mark: '⛵',
    stars: [['Canopus', 6.399, -52.7, -0.74, 'w'], ['Avior', 8.375, -59.51, 1.86, 'o'], ['Aspidiske', 9.285, -59.28, 2.21, 'w'], ['', 10.716, -64.39, 2.76, 'b'], ['Miaplacidus', 9.22, -69.72, 1.68, 'w']],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]],
    clue: 'Go south and find the second brightest star in the sky. It is at one end of a long shape.',
    myth: 'This was part of a giant ship: the Argo, which carried Jason and his heroes to find the Golden Fleece.',
    science: 'Spacecraft use Canopus to find their way, because it is bright and far from the Sun in the sky.',
  },
];

/** Bright stars that belong to other constellations. */
export const LONERS = [
  ['Procyon', 7.655, 5.22, 0.34, 'y'], ['Capella', 5.278, 46, 0.08, 'y'], ['Spica', 13.42, -11.16, 0.98, 'b'], ['Fomalhaut', 22.961, -29.62, 1.16, 'w'], ['Achernar', 1.629, -57.24, 0.46, 'b'],
  ['', 5.992, 44.95, 1.9, 'w'], ['Hamal', 2.12, 23.46, 2, 'o'], ['', 0.727, -17.99, 2.04, 'o'], ['', 20.427, -56.74, 1.94, 'b'], ['', 22.137, -46.96, 1.74, 'b'], ['Alphard', 9.46, -8.66, 1.98, 'o'],
  ['', 17.582, 12.56, 2.08, 'w'], ['', 17.943, 51.49, 2.23, 'o'],
];

// --- Where things are in the sky -----------------------------------------------------------------

const RAD = Math.PI / 180;

/** A star's direction, fixed to the sky: y points to the north pole of the sky. */
export const directionOf = (hours, degrees, radius = 1) => {
  const [a, d] = [hours * 15 * RAD, degrees * RAD];
  return [Math.sin(a) * Math.cos(d) * radius, Math.sin(d) * radius, Math.cos(a) * Math.cos(d) * radius];
};

/** The middle of the month, as a share of the year since the March equinox. `month` is 1 to 12. */
const yearShare = (month) => ((month - 0.5) * 30.44 - 79) / 365.25;

/** Which right ascension stands due south (or north) at `clock` hours, such as 21 for nine in the evening. */
export const skyHours = (month, clock) => (((yearShare(month) * 24 + clock - 12) % 24) + 24) % 24;

/** The month in which something is highest at nine in the evening. */
export const bestMonth = (hours) => {
  const share = (((hours - 9) / 24) % 1 + 1) % 1;
  return ((Math.floor((share * 365.25 + 79) / 30.44) % 12) + 12) % 12 + 1;
};

/**
 * Turns the sky for a place and time, as the columns of a rotation. Afterwards +x is east, +y is
 * straight up and -z is north.
 */
export function skyTurn(latitude, hours) {
  const [l, f] = [hours * 15 * RAD, latitude * RAD];
  const [sl, cl, sf, cf] = [Math.sin(l), Math.cos(l), Math.sin(f), Math.cos(f)];
  return [[cl, cf * sl, sf * sl], [0, sf, -cf], [-sl, cf * cl, sf * cl]];
}
export const turned = (columns, [x, y, z]) => [0, 1, 2].map((i) => columns[0][i] * x + columns[1][i] * y + columns[2][i] * z);

/** The highest something climbs, in degrees above the horizon. */
export const highest = (latitude, degrees) => 90 - Math.abs(latitude - degrees);

export function middleOf({ stars }) {
  const sum = stars.reduce((total, [, hours, degrees]) => directionOf(hours, degrees).map((part, i) => total[i] + part), [0, 0, 0]);
  const size = Math.hypot(...sum);
  const [x, y, z] = sum.map((part) => part / size);
  return { hours: ((Math.atan2(x, z) / RAD / 15) + 24) % 24, degrees: Math.asin(y) / RAD, direction: [x, y, z] };
}
