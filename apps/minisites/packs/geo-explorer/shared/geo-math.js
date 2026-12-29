/** Distances on the globe, and what a guess is worth. All sums, no screen. */

const DEG = Math.PI / 180;
export const EARTH_RADIUS_KM = 6371.0088;
export const KM_PER_MILE = 1.609344;
export const MAX_POINTS = 5000;
/** Closer than this counts as exactly right: a fingertip on the map is about this wide. */
export const PERFECT_KM = 25;

/** The shortest way over the ground between two `{ lat, lon }` places, by the haversine formula. */
export function haversineKm(a, b) {
  const [latA, latB] = [a.lat * DEG, b.lat * DEG];
  const rise = Math.sin((latB - latA) / 2) ** 2;
  const turn = Math.sin(((b.lon - a.lon) * DEG) / 2) ** 2;
  const share = Math.min(1, rise + Math.cos(latA) * Math.cos(latB) * turn);
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(share));
}

export const kmToMiles = (km) => km / KM_PER_MILE;

/** `1234.5` becomes `1,235 km` or `767 mi`. */
export function distanceText(km, unit = 'km') {
  const value = unit === 'mi' ? kmToMiles(km) : km;
  const text = value < 10 ? (Math.round(value * 10) / 10).toString() : Math.round(value).toString().replace(/\B(?=(\d{3})+$)/g, ',');
  return `${text} ${unit === 'mi' ? 'mi' : 'km'}`;
}

/** For each continent: the middle of its view on the map, how wide that view is, and its scoring scale. */
export const CONTINENT_VIEWS = {
  Africa: { lon: 19, lat: 1, width: 92, scale: 900 },
  Asia: { lon: 92, lat: 32, width: 120, scale: 1100 },
  Europe: { lon: 10, lat: 52, width: 66, scale: 480 },
  'North America': { lon: -94, lat: 40, width: 110, scale: 950 },
  'South America': { lon: -62, lat: -22, width: 84, scale: 850 },
  Oceania: { lon: 170, lat: -26, width: 150, scale: 1100 },
  Antarctica: { lon: 52, lat: -72, width: 260, scale: 900 },
};
export const WORLD_SCALE = 2000;

/** How quickly points fall with distance: gently for the whole world, faster inside one continent. */
export const scaleFor = (continent = null) => CONTINENT_VIEWS[continent]?.scale ?? WORLD_SCALE;

/** From 5,000 points for a perfect guess down to 0 on the other side of the world. */
export function scoreFor(km, continent = null) {
  if (!Number.isFinite(km) || km < 0) return 0;
  return Math.round(MAX_POINTS * Math.exp(-Math.max(0, km - PERFECT_KM) / scaleFor(continent)));
}

/** What is left of the points after 0, 1, 2 or 3 hints. */
export const HINT_SHARES = [1, 0.9, 0.75, 0.55];
export const afterHints = (points, hints) => Math.round(points * HINT_SHARES[Math.min(3, Math.max(0, hints))]);

/** Points along the shortest path between two places. Longitudes run on past 180 instead of jumping. */
export function greatCircle(a, b, steps = 64) {
  const vector = ({ lat, lon }) => [Math.cos(lat * DEG) * Math.cos(lon * DEG), Math.cos(lat * DEG) * Math.sin(lon * DEG), Math.sin(lat * DEG)];
  const [from, to] = [vector(a), vector(b)];
  const angle = haversineKm(a, b) / EARTH_RADIUS_KM;
  const path = [];
  let last = a.lon;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Exactly opposite places have no single shortest path, so nudge around the zero.
    const size = Math.sin(angle);
    const [wa, wb] = angle < 1e-6 || Math.abs(size) < 1e-6 ? [1 - t, t] : [Math.sin((1 - t) * angle) / size, Math.sin(t * angle) / size];
    const [x, y, z] = from.map((part, axis) => part * wa + to[axis] * wb);
    let lon = Math.atan2(y, x) / DEG;
    while (lon - last > 180) lon -= 360;
    while (lon - last < -180) lon += 360;
    last = lon;
    path.push([lon, Math.atan2(z, Math.hypot(x, y)) / DEG]);
  }
  return path;
}

export const wrapLon = (lon) => ((((lon + 180) % 360) + 360) % 360) - 180;

const DIRECTIONS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
/** The compass direction to set off in, from one place to another. */
export function directionTo(a, b) {
  const turn = (b.lon - a.lon) * DEG;
  const y = Math.sin(turn) * Math.cos(b.lat * DEG);
  const x = Math.cos(a.lat * DEG) * Math.sin(b.lat * DEG) - Math.sin(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.cos(turn);
  return DIRECTIONS[Math.round((((Math.atan2(y, x) / DEG) + 360) % 360) / 45) % 8];
}

/** Numbers that look random but are the same every time for the same text. */
export function seeded(text) {
  let state = 2166136261;
  for (const letter of text) state = Math.imul(state ^ letter.codePointAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
