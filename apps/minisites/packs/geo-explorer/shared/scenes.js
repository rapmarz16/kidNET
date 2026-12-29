/** Every painted place, by the id it has in `locations.js`. */
import { AFRICA } from './scenes-africa.js';
import { AMERICAS } from './scenes-americas.js';
import { ASIA } from './scenes-asia.js';
import { EUROPE } from './scenes-europe.js';
import { SOUTH } from './scenes-south.js';

export const SCENES = { ...AFRICA, ...ASIA, ...EUROPE, ...AMERICAS, ...SOUTH };
