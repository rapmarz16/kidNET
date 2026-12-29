import { computed, drawn, fbm, mix, noise, normalize, ramp, randomFrom, smooth } from '../shared/engine3d.js';

const globe = (colorAt, width = 512) => computed(width, width / 2, colorAt, { globe: true });

/** Round dents with bright rims, scattered over a ball. */
function craters(seed, count, biggest) {
  const random = randomFrom(seed);
  const list = Array.from({ length: count }, () => ({
    at: normalize([random() * 2 - 1, random() * 2 - 1, random() * 2 - 1]),
    size: 0.02 + random() ** 3 * biggest,
  }));
  return (x, y, z) => {
    let sum = 0;
    for (const { at, size } of list) {
      const near = 1 - (at[0] * x + at[1] * y + at[2] * z);
      const reach = (size * size) / 2;
      if (near > reach * 2.4) continue;
      const d = Math.sqrt(near / reach);
      sum += d < 1 ? mix(-0.24, 0.16, smooth(0.55, 1, d)) : 0.16 * (1 - smooth(1, 1.5, d));
    }
    return sum;
  };
}

function rocky(seed, stops, count, biggest) {
  const colors = ramp(stops);
  const dents = craters(seed, count, biggest);
  return globe((x, y, z) => {
    const value = fbm(x * 3 + seed, y * 3, z * 3, 5);
    const light = 1 + dents(x, y, z);
    return colors(value).map((part) => part * light);
  });
}

function gas(stops, { stretch = 9, stir = 0.5, spot = null, seed = 0 } = {}) {
  const colors = ramp(stops);
  return globe((x, y, z) => {
    const swirl = fbm(x * 3.2 + seed, y * 13, z * 3.2, 4) - 0.5;
    const fine = fbm(x * 7 + seed, y * 34, z * 7, 3) - 0.5;
    const at = noise(4.2 + seed, y * stretch + swirl * stir * 2.2, 1.5) * 0.75 + noise(9.1, y * stretch * 2.6 + swirl * stir * 2, 7) * 0.25;
    let color = colors(at * 1.3 - 0.15 + fine * 0.16);
    if (spot) {
      const lon = Math.atan2(x, z) - spot.lon;
      const d = Math.hypot(lon / spot.wide, (y - spot.lat) / spot.tall);
      const ring = 1 - smooth(0.75, 1.15, d + fine * 0.4);
      const inside = spot.colors(d + swirl * 0.6);
      color = color.map((part, i) => mix(part, inside[i], ring));
    }
    return color;
  });
}

export const planetTextures = {
  mercury: () => rocky(3, [[0.2, '#5d5650'], [0.5, '#978a7e'], [0.8, '#cbbcac']], 130, 0.26),
  venus: () => {
    const colors = ramp([[0.15, '#b98338'], [0.45, '#e2b765'], [0.65, '#f3dca2'], [0.9, '#fff4d2']]);
    return globe((x, y, z) => {
      const flow = fbm(x * 2, y * 5 + Math.abs(x) * 0.8, z * 2, 4);
      return colors(fbm(x * 2 + flow * 2.2, y * 6 + flow * 1.4, z * 2, 4));
    });
  },
  mars: () => {
    const colors = ramp([[0.2, '#6d2d18'], [0.42, '#a9482a'], [0.6, '#cf6f42'], [0.85, '#eaa877']]);
    const dents = craters(8, 60, 0.16);
    return globe((x, y, z) => {
      const rough = fbm(x * 2.6, y * 2.6, z * 2.6, 5);
      // Valles Marineris, a canyon as long as a continent.
      const lon = Math.atan2(x, z);
      const canyon = (1 - smooth(0.012, 0.05, Math.abs(y + 0.13 + (noise(lon * 5, 2) - 0.5) * 0.12))) * smooth(-1.3, -1.1, lon) * (1 - smooth(-0.35, -0.1, lon));
      const ice = smooth(0.9, 0.95, Math.abs(y) + (rough - 0.5) * 0.12);
      return colors(rough).map((part) => mix(part * (1 + dents(x, y, z) * 0.6) * (1 - canyon * 0.55), 0.96, ice));
    });
  },
  jupiter: () => gas([[0.1, '#8f5a3a'], [0.3, '#c68f63'], [0.46, '#ecd3ac'], [0.6, '#fbf0dc'], [0.75, '#d8a878'], [0.95, '#a5683f']], {
    stretch: 7, stir: 0.62,
    spot: { lon: 0.5, lat: -0.37, wide: 0.27, tall: 0.105, colors: ramp([[0, '#b5432a'], [0.5, '#d2694a'], [0.9, '#f0c9a4'], [1.2, '#fff2df']]) },
  }),
  saturn: () => gas([[0.1, '#a9854f'], [0.35, '#d7b87c'], [0.55, '#f2deac'], [0.8, '#fbf0cf'], [1, '#c4a062']], { stretch: 5.5, stir: 0.16, seed: 2 }),
  uranus: () => gas([[0, '#7cc9d2'], [0.5, '#a5e6ea'], [1, '#d6f8f6']], { stretch: 2.2, stir: 0.08, seed: 5 }),
  neptune: () => gas([[0.1, '#1f3fae'], [0.4, '#3a68e0'], [0.65, '#5d8df4'], [0.95, '#a9c8ff']], {
    stretch: 4, stir: 0.4, seed: 7,
    spot: { lon: -0.4, lat: -0.34, wide: 0.24, tall: 0.09, colors: ramp([[0, '#152b7c'], [0.8, '#2549bd'], [1.1, '#cfe0ff']]) },
  }),
  moon: () => {
    const colors = ramp([[0.25, '#6f7078'], [0.45, '#a3a4aa'], [0.7, '#d5d5d8']]);
    const dents = craters(21, 110, 0.2);
    return globe((x, y, z) => {
      const seas = smooth(0.5, 0.62, fbm(x * 1.7 + 3, y * 1.7, z * 1.7, 4)) * smooth(-0.2, 0.4, z);
      return colors(fbm(x * 4, y * 4, z * 4, 4)).map((part) => part * (1 + dents(x, y, z)) * (1 - seas * 0.38));
    }, 256);
  },
};

/** Saturn's rings from the inner edge (left) to the outer edge (right), see-through where the ice is thin. */
export const ringTexture = () =>
  drawn(512, 8, (context, width, height) => {
    const shadeAt = ramp([[0, '#8f7c5f'], [0.3, '#d9c394'], [0.6, '#f0dfb6'], [0.8, '#cdb88c'], [1, '#b7a47e']]);
    for (let x = 0; x < width; x++) {
      const t = x / width;
      const fine = noise(t * 90, 3) * 0.35 + noise(t * 26, 8) * 0.3;
      let alpha = 0.3 + 0.62 * smooth(0.16, 0.36, t) + fine - 0.32;
      alpha *= smooth(0, 0.05, t) * (1 - smooth(0.965, 1, t));
      // The Cassini Division, and the thin Encke Gap.
      alpha *= 1 - smooth(0.655, 0.672, t) * (1 - smooth(0.722, 0.738, t)) * 0.94;
      if (Math.abs(t - 0.9) < 0.006) alpha *= 0.2;
      const color = shadeAt(t).map((part) => Math.round(part * (0.86 + fine * 0.4) * 255));
      context.fillStyle = `rgba(${color.join(',')},${Math.max(0, Math.min(0.96, alpha)).toFixed(3)})`;
      context.fillRect(x, 0, 1, height);
    }
  });
