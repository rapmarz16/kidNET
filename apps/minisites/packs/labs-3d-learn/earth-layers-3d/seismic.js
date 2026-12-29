/**
 * What earthquake waves do inside the Earth. This is plain mathematics with no drawing in it: rays
 * bend because waves travel at different speeds at different depths, just as they do in the real Earth.
 */

export const EARTH_KM = 6371;
/** Distances from the center, as parts of the Earth's radius. */
export const CORE = (EARTH_KM - 2891) / EARTH_KM;
export const INNER = (EARTH_KM - 5150) / EARTH_KM;

const between = (from, to, t) => from + (to - from) * t;

/** Speed in kilometers a second at `r` (0 center, 1 surface). S waves cannot cross the liquid outer core. */
export function waveSpeed(kind, r) {
  if (r > CORE) {
    const t = (1 - r) / (1 - CORE);
    return kind === 'P' ? between(7.8, 13.7, t ** 0.72) : between(4.4, 7.3, t ** 0.72);
  }
  if (r > INNER) return kind === 'P' ? between(8.1, 10.3, (CORE - r) / (CORE - INNER)) : 0;
  return kind === 'P' ? 11.1 : 0;
}

/**
 * Follows one ray from the surface. `takeOff` is its angle away from straight down.
 * Returns places every `step` seconds as `[r, angle]`, where `angle` is measured round the center.
 */
export function traceRay(kind, takeOff, { step = 6, limit = 1500 } = {}) {
  const perUnit = 1 / EARTH_KM;
  let r = 0.9999;
  let angle = 0;
  let isGoingDown = true;
  // This number stays the same along the whole ray: Snell's law inside a ball.
  const p = Math.sin(Math.abs(takeOff)) * r / waveSpeed(kind, r);
  const side = Math.sign(takeOff) || 1;
  const places = [[r, 0]];
  let end = 'lost';
  for (let time = 0; time < limit; time += step) {
    const speed = waveSpeed(kind, r);
    const slant = Math.min(1, (p * speed) / r);
    const travel = speed * step * perUnit;
    const lean = Math.sqrt(Math.max(0, 1 - slant * slant));
    let next = r + (isGoingDown ? -1 : 1) * travel * lean;
    angle += (travel * slant) / Math.max(r, 0.02);
    if (isGoingDown) {
      if (next < 0.004) {
        // Straight through the middle and out the other side.
        next = 0.004;
        angle += Math.PI;
        isGoingDown = false;
      } else {
        const below = waveSpeed(kind, next);
        if (below === 0) {
          places.push([CORE, side * angle]);
          end = 'stopped';
          break;
        }
        if ((p * below) / next >= 0.9995) isGoingDown = false;
      }
    }
    r = Math.max(0.004, next);
    if (r >= 1) {
      places.push([1, side * angle]);
      end = 'surface';
      break;
    }
    places.push([r, side * angle]);
  }
  return { kind, places, end, step };
}

/** A fan of rays going every way from one earthquake. */
export function quakeRays(kind, count = 61) {
  const rays = [];
  for (let i = 0; i < count; i++) rays.push(traceRay(kind, ((i / (count - 1)) * 2 - 1) * 1.45));
  return rays;
}

// --- Conditions at depth ----------------------------------------------------------------

const TEMPERATURE = [[0, 15], [35, 600], [100, 1300], [410, 1500], [660, 1650], [2600, 2600], [2891, 3700], [5150, 5000], [6371, 5200]];
/** In gigapascals: about 10,000 times the air pressure around us. */
const PRESSURE = [[0, 0], [35, 1], [660, 24], [2891, 136], [5150, 329], [6371, 364]];

function lookUp(table, depth) {
  for (let i = 1; i < table.length; i++) {
    if (depth > table[i][0]) continue;
    const [from, low] = table[i - 1];
    const [to, high] = table[i];
    return between(low, high, (depth - from) / (to - from));
  }
  return table.at(-1)[1];
}
export const temperatureAt = (depth) => lookUp(TEMPERATURE, depth);
export const pressureAt = (depth) => lookUp(PRESSURE, depth);

export function layerAt(depth) {
  if (depth <= 35) return 'crust';
  if (depth <= 660) return 'upper';
  if (depth <= 2891) return 'lower';
  return depth <= 5150 ? 'outer' : 'inner';
}
