/**
 * The worlds of the orrery. `size` is the diameter compared with the Earth, `year` is in Earth days,
 * `start` is where on its path the planet was at noon on 1 January 2000 (degrees), `tilt` is in
 * degrees and `day` is one turn in hours (minus means backwards).
 */
export const PLANETS = [
  {
    id: 'mercury', name: 'Mercury', color: '#a99a8c', size: 0.383, orbit: 3.6, show: 0.26, year: 87.97, start: 252.3, tilt: 0.03, day: 1407.6, moons: 'None', away: 0.39,
    about: 'The smallest planet, and the closest to the Sun. It is covered in craters, a bit like our Moon.',
    more: 'A year on Mercury lasts only 88 Earth days, so you would have a birthday every three months!',
  },
  {
    id: 'venus', name: 'Venus', color: '#e6c27a', size: 0.949, orbit: 5, show: 0.42, year: 224.7, start: 182, tilt: 177.4, day: -5832.5, moons: 'None', away: 0.72,
    about: 'The hottest planet of all. Thick yellow clouds trap the Sun’s heat like a blanket.',
    more: 'Venus spins backwards, and so slowly that one full spin takes longer than its whole year.',
  },
  {
    id: 'earth', name: 'Earth', color: '#4f9de0', size: 1, orbit: 6.6, show: 0.45, year: 365.26, start: 100.5, tilt: 23.4, day: 23.93, moons: '1 (the Moon)', away: 1,
    about: 'Our home! It is the only world we know of with oceans on top and living things everywhere.',
    more: 'The Earth leans over by about 23 degrees. That lean is what gives us summer and winter.',
  },
  {
    id: 'mars', name: 'Mars', color: '#d2693c', size: 0.532, orbit: 8.2, show: 0.33, year: 686.98, start: 355.4, tilt: 25.2, day: 24.62, moons: '2, both tiny', away: 1.52,
    about: 'The red planet. Its dusty ground is full of rusty iron, and it has ice at its poles.',
    more: 'Olympus Mons on Mars is the tallest volcano we know: about two and a half times as high as Mount Everest.',
  },
  {
    id: 'jupiter', name: 'Jupiter', color: '#dcae83', size: 11.21, orbit: 11.4, show: 1.05, year: 4332.6, start: 34.4, tilt: 3.1, day: 9.93, moons: 'More than 90', away: 5.2,
    about: 'The giant! More than 1,000 Earths could fit inside. Its stripes are bands of racing clouds.',
    more: 'The Great Red Spot is a storm wider than the Earth. People have watched it for well over 150 years.',
  },
  {
    id: 'saturn', name: 'Saturn', color: '#e8d09a', size: 9.45, orbit: 15.2, show: 0.88, year: 10_759, start: 49.9, tilt: 26.7, day: 10.66, moons: 'More than 270', away: 9.58,
    about: 'Famous for its rings, which are made of countless pieces of ice and rock, from dust to house-sized.',
    more: 'Saturn is so light for its size that it would float, if you could find a big enough bath.',
  },
  {
    id: 'uranus', name: 'Uranus', color: '#9fe0e4', size: 4.01, orbit: 18.6, show: 0.62, year: 30_689, start: 313.2, tilt: 97.8, day: -17.24, moons: 'At least 28', away: 19.2,
    about: 'An ice giant that lies on its side and rolls around the Sun like a ball.',
    more: 'Uranus was the first planet found with a telescope, by William Herschel in 1781.',
  },
  {
    id: 'neptune', name: 'Neptune', color: '#4a74e6', size: 3.88, orbit: 21.8, show: 0.6, year: 60_182, start: 304.9, tilt: 28.3, day: 16.11, moons: 'At least 16', away: 30.1,
    about: 'The farthest planet from the Sun: deep blue, freezing cold and very, very windy.',
    more: 'Winds on Neptune can blow at about 2,000 kilometers an hour, faster than a jet plane.',
  },
];

export const SUN = {
  id: 'sun', name: 'The Sun', color: '#ffb52e', size: 109,
  about: 'Our star! It is a giant ball of glowing gas, and its light and warmth make life on Earth possible.',
  more: 'Sunlight takes about 8 minutes and 20 seconds to reach us. You always see the Sun as it was 8 minutes ago.',
};
export const MOON = {
  id: 'moon', name: 'The Moon', color: '#cfcfd4', size: 0.273,
  about: 'The Earth’s only moon goes round us about once a month. Its dark patches are old lava plains.',
  more: 'The Moon always shows us the same side, because it spins exactly once each time it goes round.',
};

const EPOCH = Date.UTC(2000, 0, 1, 12);
export const DAY_MS = 86_400_000;
export const daysSince2000 = (ms) => (ms - EPOCH) / DAY_MS;

/** Where a planet is on its path, in radians, seen from above the Sun's north pole. */
export const angleOf = ({ start, year }, days) => ((start + (days / year) * 360) * Math.PI) / 180;
