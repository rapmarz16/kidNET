/** What the map layers show: mountains, rivers, climates, seas and time zones, all worked out on the spot. */
import { CLIMATES } from './locations.js';
import { Pacer, clamp, fbm, mixColor, noise, rgb, smooth } from './paint-kit.js';

const DEG = Math.PI / 180;

/** `[lon, lat, …]` along each range, with how wide (degrees) and how high (0 to 1) it is. */
const RANGES = [
  [[-73, 9, -75, 4, -78, -1, -78, -8, -74, -14, -68.5, -17, -67.5, -23, -69, -30, -70.5, -37, -72, -44, -73.4, -51], 2.3, 1],
  [[-151, 63, -141, 61, -133, 58, -125, 53, -118, 51.5, -114, 47, -110, 43, -106.5, 39, -106, 34], 3, 0.72],
  [[-122, 49, -121.5, 44, -119, 38, -117, 34], 1.4, 0.6],
  [[-108, 30, -105, 25, -102, 20.5, -98, 18.5, -92, 15.5, -84.5, 10.5], 1.6, 0.55],
  [[-85, 34, -80, 38.5, -74, 42, -69, 46], 1.4, 0.3],
  [[72, 36, 77, 34, 82, 30, 87, 28.2, 93, 28.5, 98, 28], 2, 1],
  [[79, 34, 85, 33.5, 91, 33, 97, 33], 4.4, 0.86],
  [[68, 39, 74, 41.5, 81, 42.5, 87, 43.5], 2, 0.75],
  [[86, 49.5, 92, 48.5, 98, 47.5], 2.2, 0.55],
  [[100, 52, 110, 55, 122, 57, 133, 61, 143, 65, 155, 64], 3, 0.42],
  [[60, 67, 59, 61, 58.5, 55, 59, 51], 1.3, 0.34],
  [[6.5, 44.5, 8, 46.3, 11.5, 46.8, 15, 47], 1.3, 0.66],
  [[19, 49, 24, 48, 25.5, 45.5], 1.1, 0.36], [[-1.5, 43, 1.5, 42.5], 0.8, 0.45],
  [[7, 60, 12, 64, 17, 68], 1.7, 0.4], [[39, 43.6, 47, 41.5], 1.1, 0.68], [[43, 37.5, 47, 34, 52, 30.5, 56, 28], 1.8, 0.55],
  [[29, 37, 36, 38, 42, 39.5], 1.8, 0.42], [[-8, 31, -3, 33, 5, 35.5], 1.3, 0.5],
  [[38, 13, 39, 9.5, 37, 7], 2.6, 0.6], [[37, 0, 35.5, -4, 34, -9], 1.6, 0.46], [[28.5, -29.5, 30, -26.5], 1.4, 0.48],
  [[47, -15, 46.8, -20, 46.5, -23], 1.1, 0.3], [[9, 21, 7, 23.5], 1.8, 0.36], [[17.5, 20.5, 18.5, 21.5], 1.4, 0.42],
  [[14, -12, 15.5, -20], 1.7, 0.34], [[44, 14.5, 42.5, 18, 39.5, 22], 1.3, 0.45],
  [[146, -18, 150, -24, 151.5, -30, 148, -36.7], 1.3, 0.28], [[169, -44.5, 172, -42.5], 0.9, 0.6],
  [[136, -3.8, 141, -5, 147, -7.5], 1.2, 0.74], [[137, 35.8, 140, 38, 142.8, 43.5], 0.9, 0.5],
  [[98, 3, 101.5, -2, 104.5, -5], 0.8, 0.45], [[114, 2, 116.5, 5], 1, 0.36], [[121, 24, 121, 23], 0.6, 0.6],
  [[-45, -20, -43.5, -22.5], 1.8, 0.24], [[-62, 4.5, -60, 5], 1.6, 0.28], [[-88, -75, -84, -79], 2.6, 0.8],
  [[165, -72, 162, -78, 170, -84], 3, 0.7], [[157, 57, 160, 54], 1.1, 0.5],
];

/** Big rivers, from spring to sea. */
export const RIVERS = [
  ['Nile', [32.9, -1, 31.5, 3.5, 31.2, 9.5, 32.6, 15.6, 33.9, 19.4, 30.7, 20.5, 32.8, 24, 32.6, 26, 31, 29, 31.2, 31.4]],
  ['Amazon', [-75.5, -10, -73.3, -4.5, -70, -4.2, -65, -3.3, -60, -3.2, -55, -2.3, -51, -0.8]],
  ['Mississippi', [-95, 47.2, -93, 45, -91, 41.5, -90.2, 38.7, -89.5, 36, -91, 32.5, -90, 29.4]],
  ['Yangtze', [94, 33.5, 99, 29, 101.5, 26.3, 106.5, 29.6, 111.3, 30.7, 114.3, 30.6, 118.6, 32, 121.6, 31.6]],
  ['Huang He', [97, 35, 103.6, 36.1, 106.5, 39, 109.5, 40.6, 110.8, 35, 114.5, 34.9, 118.9, 37.7]],
  ['Congo', [27, -11, 26, -5, 25.2, 0.5, 21, 2, 17.8, -0.5, 15.5, -4.2, 12.6, -6]],
  ['Niger', [-10, 9.5, -6, 13.5, -3, 16.7, 0.2, 16.5, 3, 12.5, 6.5, 7.8, 6, 4.5]],
  ['Volga', [33, 57, 40, 57.5, 48, 56, 49, 53, 46, 49.5, 47.8, 46]],
  ['Danube', [8.5, 48, 13, 48.6, 16.4, 48.2, 19, 47.5, 19.5, 45.2, 23, 43.8, 27.5, 44.2, 29.5, 45.2]],
  ['Ganges', [78.5, 30.5, 80.3, 26.5, 85, 25.6, 88, 24.6, 90.5, 23]],
  ['Mekong', [95, 32.5, 99.5, 26, 101, 20, 104.7, 17.4, 105.8, 13, 106.5, 10]],
  ['Lena', [107.5, 54, 114, 59.5, 126, 62, 126.5, 66.500, 126.8, 72.5]],
  ['Ob', [85, 52.5, 83, 55, 77, 60.5, 69, 61, 66.6, 66.5, 71, 66.6]],
  ['Paraná', [-48, -18.7, -52, -21, -54.6, -25.5, -58.7, -27.4, -60.5, -32, -58.5, -34]],
  ['Murray', [148, -36.5, 144, -35.5, 141, -34.2, 139.3, -35.4]],
  ['Zambezi', [24, -12.5, 23.2, -16, 25.86, -17.9, 29, -16.5, 33, -16.2, 36.2, -18.8]],
  ['Mackenzie', [-117, 61, -123, 63, -128, 66, -134, 69]],
];

export const CONTINENT_LABELS = [
  ['Africa', 19, 6], ['Asia', 95, 47], ['Europe', 22, 53], ['North America', -101, 45], ['South America', -59, -11],
  ['Oceania', 134, -22], ['Antarctica', 80, -80],
];
export const OCEAN_LABELS = [
  ['Pacific Ocean', -145, 4], ['Atlantic Ocean', -37, 26], ['Indian Ocean', 78, -20], ['Southern Ocean', -110, -63], ['Arctic Ocean', -160, 79],
];

const within = (lon, lat, shape) => {
  let isInside = false;
  for (let i = 0, j = shape.length - 2; i < shape.length; j = i, i += 2) {
    const [xi, yi, xj, yj] = [shape[i], shape[i + 1], shape[j], shape[j + 1]];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) isInside = !isInside;
  }
  return isInside;
};

/** Simple outlines of the dry parts of the world. */
const DRY = [
  [-17.5, 28, -5, 32.5, 11, 34, 25, 32.5, 35, 32.5, 41, 36.5, 46, 33.5, 53, 36.5, 62, 38, 68, 34, 74, 32, 79, 27.6, 76, 23.5, 69, 22, 58, 20, 46, 11.5, 51.5, 11.5, 45, 1.5, 40, 3, 37, 6, 41, 12, 35.500, 14.5, 20, 13, 0, 13, -17.5, 14.5],
  [51, 44, 62, 50, 78, 49.500, 92, 49, 112, 47, 116, 43, 107, 38, 95, 37, 78, 36.5, 74, 39, 62, 37.5, 53, 38.5],
  [11.5, -14.5, 17, -19, 24, -20, 29, -21.5, 28, -25.5, 25.5, -32, 20, -32.500, 17.5, -31, 14, -23],
  [114, -21.5, 122, -18.5, 134, -18, 143, -20.5, 146.5, -26, 145, -33, 137, -32, 128, -31.5, 118.500, -30, 114, -27],
  [-81, -5, -79, -8, -74.5, -15.5, -69.7, -18.500, -68.5, -24, -69.5, -30, -71.8, -30, -71, -18, -77, -13],
  [-70, -31, -66, -29, -63.5, -36, -64, -41, -66, -46, -70, -46.500, -70.5, -38],
  [-117.500, 32.6, -119, 36.5, -120, 43, -112, 43, -104.5, 46, -100, 40, -100, 31, -101, 24, -106, 24, -112.500, 27, -114.5, 28],
];

let heights = null;
const [GRID_W, GRID_H] = [720, 360];

/** How high the land is, from 0 to 1, on a grid of half degrees. */
function mountains() {
  if (heights) return heights;
  heights = new Float32Array(GRID_W * GRID_H);
  for (const [line, wide, high] of RANGES) {
    for (let i = 0; i + 3 < line.length; i += 2) {
      const [ax, ay, bx, by] = line.slice(i, i + 4);
      const reach = Math.ceil(wide * 2.6 * 2);
      const steps = Math.ceil(Math.hypot(bx - ax, by - ay) * 1.4);
      for (let step = 0; step <= steps; step++) {
        const [lon, lat] = [ax + ((bx - ax) * step) / steps, ay + ((by - ay) * step) / steps];
        const stretch = 1 / Math.max(0.3, Math.cos(lat * DEG));
        const [cx, cy] = [Math.round((lon + 180) * 2), Math.round((90 - lat) * 2)];
        for (let dy = -reach; dy <= reach; dy++) {
          for (let dx = -Math.ceil(reach * stretch); dx <= reach * stretch; dx++) {
            const [x, y] = [cx + dx, cy + dy];
            if (y < 0 || y >= GRID_H) continue;
            const at = y * GRID_W + ((x % GRID_W) + GRID_W) % GRID_W;
            const value = high * Math.exp(-((dx / stretch / 2) ** 2 + (dy / 2) ** 2) / (wide * wide));
            if (value > heights[at]) heights[at] = value;
          }
        }
      }
    }
  }
  return heights;
}

export function heightAt(lon, lat) {
  const grid = mountains();
  const x = (((lon + 180) * 2) % GRID_W + GRID_W) % GRID_W;
  const y = clamp((90 - lat) * 2, 0, GRID_H - 1.001);
  const [x0, y0] = [Math.floor(x), Math.floor(y)];
  const x1 = (x0 + 1) % GRID_W;
  const [tx, ty] = [x - x0, y - y0];
  return (grid[y0 * GRID_W + x0] * (1 - tx) + grid[y0 * GRID_W + x1] * tx) * (1 - ty) + (grid[(y0 + 1) * GRID_W + x0] * (1 - tx) + grid[(y0 + 1) * GRID_W + x1] * tx) * ty;
}

/**
 * The kind of climate at a spot, as a key of `CLIMATES`. It is a simplified picture of the world: real
 * climates change little by little and have many more kinds.
 */
export function climateAt(lon, lat) {
  const wobble = (noise(lon * 0.35 + 50, lat * 0.35 + 50) - 0.5) * 3;
  const north = lat + wobble;
  if (lat < -60 || north > 71 || (lon > -58 && lon < -18 && lat > 59.9 && !(lon > -25 && lat < 67))) return 'polar';
  if (heightAt(lon, lat) > 0.56 && Math.abs(lat) < 44) return 'highland';
  if (DRY.some((shape) => within(lon + wobble * 0.3, lat + wobble * 0.3, shape))) return 'dry';
  if (lon < -100 && lat < 0 && lat > -30) return 'tropical';
  if (north < 0 ? north > -25 : north < (lon > 97 && lon < 122 ? 19.6 : 23.8)) return 'tropical';
  if (north < 0) return lon < -60 && lat < -49 ? 'cold' : 'temperate';
  // Warm sea keeps western coasts mild much further north than eastern ones.
  const edge = lon < -121 ? 56 : lon < -30 ? 41.8 : lon < -12 ? 62 : lon < 14 ? 60 : lon < 30 ? 60 - (lon - 14) * 0.8 : lon < 48 ? 44 : 38.5;
  return north < edge ? 'temperate' : 'cold';
}

const GROUND = {
  tropical: ['#5fa653', '#3f8a4a'], dry: ['#e6cd92', '#d6b376'], temperate: ['#9dc274', '#7fae60'],
  cold: ['#86aa7c', '#6b957a'], polar: ['#f4f9fc', '#dfeaf2'], highland: ['#b39a78', '#9a8368'],
};

const canvasOf = (width, height) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

/** Pictures of the whole world, made once: `{ canvas, readyAt, listeners }`. */
const worlds = new Map();

/**
 * A picture takes up to a second to work out, so it is made in small steps between other work. Until it
 * is there this returns `null`, and `onReady` is called once when there is something to draw.
 */
function world(name, width, prepare, onReady) {
  let entry = worlds.get(name);
  if (!entry) {
    entry = { canvas: null, readyAt: 0, listeners: new Set() };
    worlds.set(name, entry);
    void paintWorld(width, prepare()).then((canvas) => {
      Object.assign(entry, { canvas, readyAt: performance.now() });
      for (const listen of entry.listeners) listen();
      entry.listeners.clear();
    });
  }
  if (entry.canvas) return entry;
  if (onReady) entry.listeners.add(onReady);
  return null;
}

async function paintWorld(width, color) {
  const pacer = new Pacer();
  await pacer.pause();
  const canvas = canvasOf(width, width / 2);
  const context = canvas.getContext('2d');
  const image = context.createImageData(width, width / 2);
  for (let y = 0; y < width / 2; y++) {
    const lat = 90 - ((y + 0.5) / width) * 360;
    for (let x = 0; x < width; x++) {
      const [r, g, b] = color(((x + 0.5) / width) * 360 - 180, lat);
      const at = (y * width + x) * 4;
      image.data[at] = r;
      image.data[at + 1] = g;
      image.data[at + 2] = b;
      image.data[at + 3] = 255;
    }
    if (y % 4 === 3) await pacer.rest();
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

/** Green forests, yellow deserts, brown mountains and white ice, lit from the northwest. */
const relief = () => (lon, lat) => {
  const zone = climateAt(lon, lat);
  const rough = fbm(lon * 0.5 + 200, lat * 0.5 + 200, 3);
  let color = mixColor(GROUND[zone][0], GROUND[zone][1], smooth(0.3, 0.7, rough));
  const up = (x, y) => heightAt(x, y) * (0.72 + noise(x * 1.3 + 90, y * 1.3 + 90) * 0.56);
  const high = up(lon, lat);
  if (zone !== 'polar') {
    color = mixColor(color, '#a58a68', smooth(0.14, 0.5, high) * 0.8);
    color = mixColor(color, '#8c7a6c', smooth(0.5, 0.75, high) * 0.7);
    color = mixColor(color, '#fbfdff', smooth(0.78, 0.96, high + Math.abs(lat) * 0.004));
  }
  const slope = up(lon + 0.35, lat - 0.35) - up(lon - 0.35, lat + 0.35);
  const light = clamp(1 - slope * 2.3 + (rough - 0.5) * 0.09, 0.62, 1.2);
  return color.map((part) => Math.min(255, part * light));
};
export const reliefLayer = (onReady) => world('relief', 1080, relief, onReady);

const climates = () => {
  const colors = Object.fromEntries(Object.entries(CLIMATES).map(([key, [, , color]]) => [key, rgb(color)]));
  return (lon, lat) => colors[climateAt(lon, lat)];
};
export const climateLayer = (onReady) => world('climate', 1080, climates, onReady);

/** Where the Sun is straight overhead at a moment, near enough for a map. */
export function sunAt(now = new Date()) {
  const day = (Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - Date.UTC(now.getUTCFullYear(), 0, 0)) / 86_400_000;
  const hours = now.getUTCHours() + now.getUTCMinutes() / 60;
  return { lat: -23.44 * Math.cos(((day + 10) / 365.25) * Math.PI * 2), lon: (12 - hours) * 15 };
}

let night = null;
/** Darkness over the half of the world where it is night. It is worked out again every minute. */
export function nightLayer(now = new Date()) {
  const minute = Math.floor(now.getTime() / 60_000);
  if (night?.minute !== minute) night = { minute, canvas: paintNight(now) };
  return night.canvas;
}

function paintNight(now) {
  const [width, height] = [180, 90];
  const canvas = canvasOf(width, height);
  const context = canvas.getContext('2d');
  const image = context.createImageData(width, height);
  const sun = sunAt(now);
  for (let y = 0; y < height; y++) {
    const lat = (89 - y * 2) * DEG;
    for (let x = 0; x < width; x++) {
      const turn = (x * 2 - 179 - sun.lon) * DEG;
      const up = Math.sin(lat) * Math.sin(sun.lat * DEG) + Math.cos(lat) * Math.cos(sun.lat * DEG) * Math.cos(turn);
      const at = (y * width + x) * 4;
      image.data[at] = 14;
      image.data[at + 1] = 26;
      image.data[at + 2] = 68;
      image.data[at + 3] = smooth(0.06, -0.16, up) * 120;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}
