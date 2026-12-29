/**
 * Paints a whole view, all the way round, onto one 360° picture (twice as wide as it is high: the
 * middle is north, the left and right edges are south, the top is straight up).
 *
 * Every place is described in meters around the visitor in `scenes-*.js`. Painting goes:
 * sky, then land walked outwards one compass direction at a time, then landmarks from far to near,
 * then water that mirrors everything above it.
 */
import { Ink, Pacer, RAD, chance, clamp, css, fbm, mix, mixColor, noise, polar, rgb, smooth } from './paint-kit.js';
import { SCENES } from './scenes.js';

const FAR = 60_000;

export const canvasOf = (width, height) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

/** Fills in whatever a scene does not say about its light and air. */
function lightOf(scene) {
  const sky = { top: '#2a6fc4', middle: '#6fa9e0', low: '#cfe4f2', glow: '#fff3d0', cover: 0.35, cloud: '#ffffff', cloudShade: '#a9b8c9', ...scene.sky };
  const [bearing, height] = scene.sun ?? [140, 45];
  const flat = Math.cos(height * RAD);
  const sun = [Math.sin(bearing * RAD) * flat, Math.cos(bearing * RAD) * flat, Math.sin(height * RAD)];
  return { sky, sun, sunAt: [bearing, height], ambient: 0.5, warmth: '#fff6e6', shadow: '#5f7396', view: 14_000, haze: sky.low, ...scene.air };
}

// --- Sky ---------------------------------------------------------------------------------

async function paintSky(scene, light, width, pacer) {
  const height = width / 2;
  // The sky goes a little below the horizon, for places high up.
  const rows = Math.ceil(height * 0.62);
  const canvas = canvasOf(width, height);
  const context = canvas.getContext('2d');
  const image = context.createImageData(width, rows);
  const { data } = image;
  const { sky, sun } = light;
  const [top, middle, low, glow, cloud, shade] = [sky.top, sky.middle, sky.low, sky.glow, sky.cloud, sky.cloudShade].map(rgb);
  const ink = new Ink();
  const shift = scene.seed * 7.7;
  for (let row = 0; row < rows; row++) {
    const pitch = (0.5 - (row + 0.5) / height) * Math.PI;
    const up = Math.sin(pitch);
    const flat = Math.cos(pitch);
    for (let column = 0; column < width; column++) {
      const yaw = ((column + 0.5) / width) * Math.PI * 2 - Math.PI;
      const east = Math.sin(yaw) * flat;
      const north = Math.cos(yaw) * flat;
      const toSun = east * sun[0] + north * sun[1] + up * sun[2];
      if (sky.paint) sky.paint(ink, { yaw: yaw / RAD, pitch: pitch / RAD, east, north, up, toSun });
      else {
        const lift = Math.max(0, up);
        ink.set(low).mix(middle, smooth(0, 0.3, lift)).mix(top, smooth(0.2, 0.95, lift));
        const near = Math.max(0, toSun);
        ink.mix(glow, near ** 6 * 0.3 + near ** 60 * 0.45);
        if (up > 0.015 && sky.cover > 0) {
          // Clouds lie on a flat ceiling, so they shrink towards the horizon by themselves.
          const reach = 1.5 / (up + 0.13);
          const [cx, cy] = [east * reach + shift, north * reach * 1.25 - shift];
          const puff = fbm(cx, cy, 5) + (noise(cx * 0.35, cy * 0.35) - 0.5) * 0.35;
          const edge = 0.72 - sky.cover * 0.42;
          const thick = smooth(edge, edge + 0.2, puff);
          if (thick > 0) {
            const lit = clamp(0.62 + (puff - fbm(cx + sun[0] * 0.18, cy + sun[1] * 0.18, 3)) * 3.2);
            const [r, g, b] = [ink.r, ink.g, ink.b];
            ink.set(shade).mix(cloud, lit).mix(glow, near ** 8 * 0.5);
            const amount = thick * smooth(0.015, 0.14, up) * (sky.cloudStrength ?? 0.94);
            [ink.r, ink.g, ink.b] = [mix(r, ink.r, amount), mix(g, ink.g, amount), mix(b, ink.b, amount)];
          }
        }
        if (toSun > 0.9994 && !sky.noSun) ink.mix('#fffdf0', smooth(0.9994, 0.9997, toSun));
      }
      const i = (row * width + column) * 4;
      // A pinch of grain hides the steps between nearly equal colors.
      const grain = ((Math.imul(column * 374761 + row * 668265, 1274126177) >>> 24) / 255) * 2;
      data[i] = ink.r + grain;
      data[i + 1] = ink.g + grain;
      data[i + 2] = ink.b + grain;
      data[i + 3] = 255;
    }
    await pacer.rest();
  }
  context.fillStyle = css(rgb(light.haze));
  context.fillRect(0, 0, width, height);
  context.putImageData(image, 0, 0);
  return canvas;
}

// --- Land --------------------------------------------------------------------------------

/**
 * Walks outwards from the visitor in every compass direction. Whatever rises above all that came
 * before is visible, so each picture column is filled from the ground up.
 */
async function paintLand(scene, light, eye, width, pacer) {
  const height = width / 2;
  const count = width * height;
  const pixels = new ImageData(width, height);
  const { data } = pixels;
  /** How far away the land in each pixel is, and how deep the water there is (0 is dry). */
  const depth = new Float32Array(count).fill(Infinity);
  const wet = new Uint8Array(count);
  const { land } = scene;
  const level = land.water ?? -Infinity;
  const { sun, view } = light;
  const haze = rgb(light.haze);
  const shadow = rgb(light.shadow);
  const warmth = rgb(light.warmth).map((part) => part / 255);
  const ink = new Ink();
  const far = land.far ?? FAR;
  const growth = land.detail ?? 1.016;
  const spot = { x: 0, y: 0, z: 0, d: 0, steep: 0, lit: 1, bearing: 0 };
  const quarter = Math.floor(height * 0.86);
  // Like a camera, brightens evening light so that flat ground keeps most of its own color.
  const exposure = mix(1, 1 / (light.ambient + (1 - light.ambient) * Math.max(0, sun[2]) * 1.35), scene.exposure ?? 0.75);

  for (let column = 0; column < width; column++) {
    const yaw = ((column + 0.5) / width) * Math.PI * 2 - Math.PI;
    const [east, north] = [Math.sin(yaw), Math.cos(yaw)];
    spot.bearing = ((yaw / RAD) + 360) % 360;
    // Straight down, neighbors look at the same spot, so three in four columns are copies there.
    const isCopy = column % 4 !== 0;
    let filled = height;
    let crest = height;
    let steepest = -Infinity;
    let lastD = 0.02;
    let lastZ = Math.max(level, land.height(0, 0));
    let lastTrueZ = lastZ;
    for (let d = 0.25; d < far && filled > 0; d = d * growth + 0.01) {
      const [x, y] = [east * d, north * d];
      const trueZ = land.height(x, y);
      const z = Math.max(level, trueZ);
      const tilt = (z - eye) / d;
      if (tilt > steepest) {
        const exact = (0.5 - Math.atan(tilt) / Math.PI) * height;
        const first = Math.max(0, Math.ceil(exact));
        crest = exact;
        if (first < filled) {
          const isWater = trueZ < level;
          let lit = 1;
          let steep = 0;
          if (!isWater) {
            const step = Math.max(0.12, d * 0.012);
            const slopeX = (land.height(x + step, y) - trueZ) / step;
            const slopeY = (land.height(x, y + step) - trueZ) / step;
            const length = Math.hypot(slopeX, slopeY, 1);
            steep = 1 - 1 / length;
            lit = Math.max(0, (-slopeX * sun[0] - slopeY * sun[1] + sun[2]) / length);
          }
          const fog = 1 - Math.exp(-((d / view) ** 1.15));
          for (let row = filled - 1; row >= first; row--) {
            const i = row * width + column;
            depth[i] = d;
            if (isCopy && row > quarter && column > 0) {
              const from = (i - (column % 4)) * 4;
              data[i * 4] = data[from];
              data[i * 4 + 1] = data[from + 1];
              data[i * 4 + 2] = data[from + 2];
              data[i * 4 + 3] = 255;
              wet[i] = wet[i - (column % 4)];
              continue;
            }
            const rise = Math.tan((0.5 - (row + 0.5) / height) * Math.PI);
            const t = clamp((eye + lastD * rise - lastZ) / (z - lastZ - (d - lastD) * rise || 1e-6));
            const at = mix(lastD, d, t);
            if (isWater) {
              const deep = level - mix(lastTrueZ, trueZ, t);
              wet[i] = 1 + clamp(deep / (land.shallows ?? 3)) * 254;
              data[i * 4 + 3] = 255;
              continue;
            }
            spot.x = east * at;
            spot.y = north * at;
            spot.z = mix(lastZ, z, t);
            spot.d = at;
            spot.steep = steep;
            spot.lit = lit;
            land.color(ink, spot);
            // Sunlight is warm and shade is cool.
            const bright = (light.ambient + (1 - light.ambient) * spot.lit * 1.35) * exposure;
            const cool = (1 - Math.min(1, spot.lit * 1.6)) * 0.22;
            ink.light(bright).mix(shadow, cool);
            if (spot.lit > 0) {
              ink.r *= mix(1, warmth[0], spot.lit);
              ink.g *= mix(1, warmth[1], spot.lit);
              ink.b *= mix(1, warmth[2], spot.lit);
            }
            ink.mix(haze, fog);
            data[i * 4] = ink.r;
            data[i * 4 + 1] = ink.g;
            data[i * 4 + 2] = ink.b;
            data[i * 4 + 3] = 255;
          }
          filled = first;
        }
        steepest = tilt;
      }
      lastD = d;
      lastZ = z;
      lastTrueZ = trueZ;
    }
    if (filled > 0 && filled < height) {
      // The skyline covers only part of its last pixel, which keeps ridges smooth.
      const i = ((filled - 1) * width + column) * 4;
      const isWater = wet[filled * width + column] > 0;
      for (let part = 0; part < 3; part++) data[i + part] = isWater ? haze[part] : data[i + width * 4 + part];
      data[i + 3] = 255 * clamp(filled - crest);
    }
    if (column % 8 === 7) await pacer.rest();
  }
  return { pixels, depth, wet };
}

/** Water: what is above it, upside down and wobbling, over its own color. */
async function paintWater(scene, light, eye, land, mirror, width, pacer) {
  const height = width / 2;
  const { deep = '#1c4a63', shallow = '#4f9a9c', foam = 0.4, ripple = 1, clear = 0.55, still = 0 } = scene.water ?? {};
  const level = scene.land.water;
  const [small, smallHeight] = [mirror.width, mirror.height];
  const seen = mirror.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, small, smallHeight).data;
  const { data } = land.pixels;
  const { sun, sky } = light;
  const [dark, pale] = [rgb(deep), rgb(shallow)];
  const haze = rgb(light.haze);
  const glow = mixColor(sky.glow, '#ffffff', 0.4);
  const ink = new Ink();
  const image = [0, 0, 0];
  for (let row = Math.floor(height / 2); row < height; row++) {
    const pitch = (0.5 - (row + 0.5) / height) * Math.PI;
    const down = Math.max(1e-4, -pitch);
    const d = (eye - level) / Math.tan(Math.min(down, 1.5707));
    const mirrored = 0.03 + 0.97 * (1 - Math.sin(down)) ** 4;
    const fade = 1 / (1 + d * 0.02);
    for (let column = 0; column < width; column++) {
      const i = row * width + column;
      if (land.wet[i] === 0) continue;
      const yaw = ((column + 0.5) / width) * Math.PI * 2 - Math.PI;
      const [x, y] = [Math.sin(yaw) * d, Math.cos(yaw) * d];
      // Close by, waves have a shape. Far away they only shake the picture up and down.
      const near = noise(x * 1.7 + y * 0.4, y * 2.6) - 0.5 + (noise(x * 5, y * 6.5) - 0.5) * 0.5;
      // Towards the right edge they turn into what the left edge starts with, so that they meet in the south.
      const long = mix(noise(column * 0.012 + 50, row * 0.55 + 40), noise((column - width) * 0.012 + 50, row * 0.55 + 40), smooth(width * 0.9, width, column));
      const broad = long - 0.5 + (noise(x * 0.12, y * 0.16) - 0.5) * 0.6;
      const wave = (near * fade + broad * (1 - fade * 0.7)) * ripple * (1 - still);
      const lookUp = clamp(down + wave * 0.09 * (0.35 + down), 0, 1.5);
      const lookYaw = yaw + near * fade * 0.05 * ripple * (1 - still);
      const sx = Math.floor((((lookYaw / (Math.PI * 2) + 0.5) % 1) + 1) % 1 * small);
      // The horizon's own row still holds unpainted water, so reflections start just above it.
      const sy = Math.min(smallHeight / 2 - 2, Math.floor((0.5 - lookUp / Math.PI) * smallHeight));
      const from = (sy * small + sx) * 4;
      image[0] = seen[from];
      image[1] = seen[from + 1];
      image[2] = seen[from + 2];
      const depth = (land.wet[i] - 1) / 254;
      ink.set(pale).mix(dark, depth).light(0.9 + wave * 0.5);
      ink.mix(image, clamp(mirrored + still * 0.35 + (1 - clear) * 0.12));
      const flat = Math.cos(lookUp);
      const toSun = Math.sin(lookYaw) * flat * sun[0] + Math.cos(lookYaw) * flat * sun[1] + Math.sin(lookUp) * sun[2];
      if (toSun > 0.94) ink.mix(glow, smooth(0.94, 1, toSun) * smooth(-0.05, 0.4, wave + still * 0.2) * 0.85);
      if (depth < 0.2 && foam > 0 && d < 500) ink.mix('#ffffff', smooth(0.2, 0, depth) * smooth(500, 90, d) * smooth(0.42, 0.7, noise(x * 0.9, y * 0.9) + near * 0.4) * foam);
      ink.mix(haze, (1 - Math.exp(-((d / light.view) ** 1.15))) * 0.85);
      data[i * 4] = ink.r;
      data[i * 4 + 1] = ink.g;
      data[i * 4 + 2] = ink.b;
    }
    if (row % 8 === 7) await pacer.rest();
  }
}

// --- Landmarks ---------------------------------------------------------------------------

/** Draws buildings, trees and animals in the right direction and size. Distances are in meters. */
export class Brush {
  constructor(scene, light, eye, width, depth) {
    this.width = width;
    this.height = width / 2;
    this.canvas = canvasOf(width, this.height);
    this.g = this.canvas.getContext('2d', { willReadFrequently: false });
    this.g.lineJoin = 'round';
    this.g.lineCap = 'round';
    this.light = light;
    this.eye = eye;
    this.landHeight = scene.land.height;
    this.water = scene.land.water ?? -Infinity;
    this.random = chance(scene.id);
    this.depth = depth;
    this.queue = [];
  }

  /** Remembers something to draw. The farthest things are drawn first. */
  add(distance, draw) {
    this.queue.push({ distance, draw });
  }

  ground(x, y) {
    return Math.max(this.water, this.landHeight(x, y));
  }

  between(low, high) {
    return low + this.random() * (high - low);
  }

  pick(list) {
    return list[Math.floor(this.random() * list.length)];
  }

  px(yaw) {
    return ((((yaw / 360 + 0.5) % 1) + 1) % 1) * this.width;
  }

  py(pitch) {
    return (0.5 - pitch / 180) * this.height;
  }

  /** The color of something this far away, on its sunny or shady side. */
  tone(color, distance, light = 0.75, alpha = 1) {
    const lit = Math.max(0.12, light);
    const { ambient, shadow, warmth, haze, view } = this.light;
    const sunny = rgb(color).map((part, i) => part * (ambient + (1 - ambient) * lit * 1.35) * mix(1, rgb(warmth)[i] / 255, lit));
    const shaded = mixColor(sunny, shadow, (1 - Math.min(1, lit * 1.6)) * 0.22);
    return css(mixColor(shaded, haze, 1 - Math.exp(-((distance / view) ** 1.15))), alpha);
  }

  /** Repeats a drawing that crosses the south edge of the picture on the other side. */
  wrap(left, right, draw) {
    for (const shift of [0, -this.width, this.width]) {
      if (right + shift < 0 || left + shift > this.width) continue;
      this.g.save();
      this.g.translate(shift, 0);
      draw(this.g);
      this.g.restore();
    }
  }

  /**
   * Something flat that always faces the visitor. `draw(g, tone, random)` works in
   * meters, with y down and its foot at 0, 0.
   */
  sprite(bearing, distance, draw, { z, reach = 60, size = 1, flip = false, shade = 0, mirror = 0 } = {}) {
    this.add(distance, () => {
      const [x, y] = polar(bearing, distance);
      const foot = (z ?? this.ground(x, y)) - this.eye;
      const slant = Math.hypot(distance, foot);
      const scale = (this.width / 360 / RAD / slant) * size;
      const cx = this.px(bearing);
      const cy = this.py(Math.atan2(foot, distance) / RAD);
      const wide = (reach * scale) / size;
      this.wrap(cx - wide, cx + wide, (g) => {
        g.translate(cx, cy);
        g.scale(flip ? -scale : scale, scale);
        if (shade > 0) {
          g.fillStyle = `rgba(24,28,44,0.3)`;
          g.beginPath();
          g.ellipse(0, 0, shade, Math.max(0.02, shade * clamp(-foot / slant + 0.02, 0.03, 1)), 0, 0, 7);
          g.fill();
        }
        const tone = (color, lit, alpha) => this.tone(color, distance, lit, alpha);
        if (mirror > 0) {
          // Still water shows small things nearby upside down, right under their feet.
          g.save();
          g.globalAlpha = mirror;
          g.scale(1, -1);
          draw(g, tone, chance(distance));
          g.restore();
        }
        draw(g, tone, chance(distance));
      });
    });
  }

  /**
   * A large, flat-fronted landmark, drawn in meters like a sprite and then bent the way a real wall
   * looks when it is close and tall.
   */
  facade(bearing, distance, { width, height, z, below = 0 }, draw) {
    this.add(distance, () => {
      const [x, y] = polar(bearing, distance);
      const foot = (z ?? this.ground(x, y)) - this.eye;
      const perDegree = this.width / 360;
      const scale = Math.min(perDegree / RAD / distance, 2600 / width, 2600 / (height + below));
      const flat = canvasOf(Math.ceil(width * scale), Math.ceil((height + below) * scale));
      const g = flat.getContext('2d', { willReadFrequently: true });
      g.lineJoin = 'round';
      g.scale(scale, scale);
      g.translate(width / 2, height);
      draw(g, (color, lit, alpha) => this.tone(color, distance, lit, alpha), chance(distance));
      const from = g.getImageData(0, 0, flat.width, flat.height);
      const side = Math.atan2(width / 2, distance);
      const top = Math.atan2(foot + height, distance);
      const bottom = Math.min(Math.atan2(foot - below, distance), Math.atan2(foot - below, Math.hypot(distance, width / 2)));
      const wide = Math.ceil((side * 2 * perDegree) / RAD);
      const startY = Math.floor(this.py(top / RAD));
      const tall = Math.ceil(this.py(bottom / RAD)) - startY;
      const bent = canvasOf(wide, tall);
      const into = bent.getContext('2d').createImageData(wide, tall);
      for (let column = 0; column < wide; column++) {
        const yaw = ((column + 0.5) / wide) * side * 2 - side;
        const u = (Math.tan(yaw) * distance + width / 2) * scale - 0.5;
        const away = distance / Math.cos(yaw);
        for (let row = 0; row < tall; row++) {
          const pitch = (0.5 - (startY + row + 0.5) / this.height) * Math.PI;
          const v = (height - (Math.tan(pitch) * away - foot)) * scale - 0.5;
          sample(from, u, v, into.data, (row * wide + column) * 4);
        }
      }
      bent.getContext('2d').putImageData(into, 0, 0);
      const left = this.px(bearing) - wide / 2;
      this.wrap(left, left + wide, (target) => target.drawImage(bent, left, startY));
    });
  }

  /** The outline of a shape in space, as picture points. */
  #trace(points) {
    const path = [];
    let last = null;
    for (let i = 0; i <= points.length; i++) {
      const [ax, ay, az] = points[(i + points.length - 1) % points.length];
      const [bx, by, bz] = points[i % points.length];
      const steps = i === 0 ? 1 : clamp(Math.ceil((Math.hypot(bx - ax, by - ay, bz - az) / Math.max(0.5, Math.min(Math.hypot(ax, ay), Math.hypot(bx, by)))) * 14), 1, 60);
      for (let step = i === 0 ? steps : 1; step <= steps; step++) {
        const t = step / steps;
        const [x, y, z] = [mix(ax, bx, t), mix(ay, by, t), mix(az, bz, t) - this.eye];
        let yaw = Math.atan2(x, y) / RAD;
        if (last !== null) while (yaw - last > 180) yaw -= 360;
        if (last !== null) while (yaw - last < -180) yaw += 360;
        last = yaw;
        path.push([(yaw / 360 + 0.5) * this.width, this.py(Math.atan2(z, Math.hypot(x, y)) / RAD)]);
      }
    }
    // An outline around the visitor's feet goes all the way round, so it also covers straight down.
    if (Math.abs(path.at(-1)[0] - path[0][0]) > this.width / 2) path.push([path.at(-1)[0], this.height], [path[0][0], this.height]);
    return path;
  }

  /** Fills a flat shape in space straight away. `color` is ready-made CSS. */
  fill(points, color, { line = 0.8, isOpen = false } = {}) {
    const path = this.#trace(points);
    const xs = path.map(([x]) => x);
    this.wrap(Math.min(...xs), Math.max(...xs), (g) => {
      g.beginPath();
      for (const [x, y] of path) g.lineTo(x, y);
      if (isOpen) {
        g.strokeStyle = color;
        g.lineWidth = line;
        g.stroke();
        return;
      }
      g.closePath();
      g.fillStyle = color;
      g.fill();
      if (line > 0) {
        g.strokeStyle = color;
        g.lineWidth = line;
        g.stroke();
      }
    });
  }

  /** A line in space, `thick` meters wide, such as a rope or a cable. */
  rope(points, color, thick, distance) {
    const scale = this.width / 360 / RAD / distance;
    const there = [...points, ...points.slice(1, -1).reverse()];
    this.fill(there, this.tone(color, distance), { isOpen: true, line: Math.max(0.9, thick * scale) });
  }

  /**
   * An upright wall between two spots on the ground, seen from its outside: the side where `to` is on
   * the left. `decorate` adds windows and doors in meters along and up the wall.
   */
  wall([x0, y0], [x1, y1], low, high, color, decorate) {
    const length = Math.hypot(x1 - x0, y1 - y0);
    const [nx, ny] = [(y0 - y1) / length, (x1 - x0) / length];
    if (nx * x0 + ny * y0 >= 0) return;
    const distance = Math.hypot((x0 + x1) / 2, (y0 + y1) / 2);
    const { sun } = this.light;
    const lit = clamp(nx * sun[0] + ny * sun[1]) * 0.95 + 0.05;
    const spot = (u, v) => [mix(x0, x1, u / length), mix(y0, y1, u / length), low + v];
    this.fill([spot(0, 0), spot(length, 0), spot(length, high - low), spot(0, high - low)], this.tone(color, distance, lit));
    decorate?.({
      length, height: high - low, distance, lit,
      box: (u, v, w, h, tint, alpha = 1) => this.fill([spot(u, v), spot(u + w, v), spot(u + w, v + h), spot(u, v + h)], this.tone(tint, distance, lit, alpha), { line: 0 }),
      arch: (u, v, w, h, tint) => {
        const curve = Array.from({ length: 9 }, (_, i) => [u + w / 2 + (Math.cos((i / 8) * Math.PI) * w) / 2, v + h - w / 2 + (Math.sin((i / 8) * Math.PI) * w) / 2]);
        this.fill([spot(u, v), spot(u + w, v), ...curve.map(([a, b]) => spot(a, b))], this.tone(tint, distance, lit), { line: 0 });
      },
      line: (u, v, u1, v1, tint, thick = 0.1, alpha = 1) =>
        this.fill([spot(u, v), spot(u1, v1)], this.tone(tint, distance, lit, alpha), { isOpen: true, line: Math.max(0.5, (thick * this.width) / 360 / RAD / distance) }),
    });
  }

  /** A straight-sided solid on a footprint. `taper` shrinks its top: 0 makes a point. */
  solid(footprint, low, high, color, { taper = 1, top = color, decorate, order } = {}) {
    const center = footprint.reduce(([x, y], [a, b]) => [x + a / footprint.length, y + b / footprint.length], [0, 0]);
    const distance = order ?? Math.hypot(...center);
    this.add(distance, () => {
      const crown = footprint.map(([x, y]) => [mix(center[0], x, taper), mix(center[1], y, taper)]);
      const sides = footprint.map((from, i) => {
        const j = (i + 1) % footprint.length;
        return { i, j, away: Math.hypot((from[0] + footprint[j][0]) / 2, (from[1] + footprint[j][1]) / 2) };
      });
      const { sun } = this.light;
      if (taper === 1) {
        for (const { i, j } of sides.sort((a, b) => b.away - a.away)) this.wall(footprint[j], footprint[i], low, high, color, decorate);
      } else {
        for (const { i, j, away } of sides.sort((a, b) => b.away - a.away)) {
          const [ax, ay] = footprint[i];
          const [bx, by] = footprint[j];
          const [mx, my] = [(ax + bx) / 2 - center[0], (ay + by) / 2 - center[1]];
          const reach = Math.hypot(mx, my);
          const lean = Math.atan2(reach * (1 - taper), high - low);
          const normal = [(mx / reach) * Math.cos(lean), (my / reach) * Math.cos(lean), Math.sin(lean)];
          const facing = normal[0] * (ax + mx + center[0] - ax) + normal[1] * (my + center[1]) + normal[2] * (low - this.eye);
          if (facing >= 0) continue;
          const lit = clamp(normal[0] * sun[0] + normal[1] * sun[1] + normal[2] * sun[2]);
          this.fill([[ax, ay, low], [bx, by, low], [...crown[j], high], [...crown[i], high]], this.tone(color, away, lit));
        }
      }
      if (high < this.eye && taper > 0) this.fill(crown.map((point) => [...point, high]), this.tone(top, distance, clamp(sun[2]) * 0.9 + 0.1));
    });
  }

  /** A box. `turn` is the compass bearing its front faces. */
  box(x, y, w, d, low, high, color, { turn = 0, ...options } = {}) {
    this.solid(corners(x, y, w, d, turn), low, high, color, options);
  }

  /** A roof with a ridge along the box's width. */
  gable(x, y, w, d, low, high, color, { turn = 0, over = 0.4, order } = {}) {
    const [a, b, c, e] = corners(x, y, w + over * 2, d + over * 2, turn);
    const half = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, high];
    const [left, right] = [half(b, c), half(a, e)];
    const distance = (order ?? Math.hypot(x, y)) - 0.01;
    this.add(distance, () => {
      const { sun } = this.light;
      const slopes = [[[a, b], [left, right], 0], [[c, e], [right, left], 180]];
      const away = ([[p, q]]) => Math.hypot(p[0] + q[0], p[1] + q[1]);
      for (const [[p, q], [r, s], spin] of slopes.sort((one, two) => away(two) - away(one))) {
        const [nx, ny] = polar(turn + spin, 0.7);
        this.fill([[...p, low], [...q, low], r, s], this.tone(color, distance, clamp(nx * sun[0] + ny * sun[1] + 0.7 * sun[2])));
      }
      for (const [p, q, tip] of [[b, c, left], [a, e, right]]) {
        const [mx, my] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        if ((mx - x) * mx + (my - y) * my < 0) this.fill([[...p, low], [...q, low], tip], this.tone(color, distance, 0.3));
      }
    });
  }

  /** Scatters something over a ring around the visitor. `draw(bearing, distance)` adds each one. */
  scatter(count, [near, far], draw, { from = 0, to = 360, where } = {}) {
    for (let i = 0; i < count; i++) {
      const bearing = this.between(from, to);
      const distance = near * (far / near) ** this.random();
      const [x, y] = polar(bearing, distance);
      if (where && !where(x, y, distance, bearing)) continue;
      draw(bearing, distance, x, y);
    }
  }

  /** Draws everything that was added. Land nearer than a cover distance hides what is behind it. */
  async paint(covers, land, pacer) {
    const waiting = [...covers].sort((a, b) => b - a);
    let drawn = 0;
    for (const { distance, draw } of this.queue.sort((a, b) => b.distance - a.distance)) {
      while (waiting.length > 0 && distance < waiting[0]) await this.#cover(waiting.shift(), land, pacer);
      this.g.save();
      draw();
      this.g.restore();
      drawn += 1;
      if (drawn % 24 === 0) {
        // The browser puts drawing off until somebody looks at it. Hundreds of trees at once would freeze the page.
        this.g.getImageData(0, 0, 1, 1);
        await pacer.pause();
      } else await pacer.rest();
    }
    for (const distance of waiting) await this.#cover(distance, land, pacer);
  }

  async #cover(distance, { pixels, wet }, pacer) {
    const { width, height } = pixels;
    const canvas = canvasOf(width, height);
    const context = canvas.getContext('2d');
    const band = 128;
    for (let top = 0; top < height; top += band) {
      const rows = Math.min(band, height - top);
      const from = top * width;
      const layer = new ImageData(pixels.data.slice(from * 4, (from + rows * width) * 4), width, rows);
      for (let i = 0; i < rows * width; i++) {
        if (this.depth[from + i] >= distance || wet[from + i] > 0) layer.data[i * 4 + 3] = 0;
      }
      context.putImageData(layer, 0, top);
      await pacer.rest();
    }
    this.g.drawImage(canvas, 0, 0, this.width, this.height);
  }
}

/** The corners of a turned rectangle: front left, front right, back right, back left, from outside. */
export function corners(x, y, w, d, turn = 0) {
  const [fx, fy] = polar(turn, d / 2);
  const [sx, sy] = polar(turn + 90, w / 2);
  return [[x + fx + sx, y + fy + sy], [x + fx - sx, y + fy - sy], [x - fx - sx, y - fy - sy], [x - fx + sx, y - fy + sy]];
}

/** Copies one softly blended pixel. */
function sample({ data, width, height }, u, v, into, at) {
  const x = Math.floor(u);
  const y = Math.floor(v);
  if (x < -1 || y < -1 || x >= width || y >= height) return;
  const tx = u - x;
  const ty = v - y;
  let [r, g, b, a] = [0, 0, 0, 0];
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 2; i++) {
      if (x + i < 0 || y + j < 0 || x + i >= width || y + j >= height) continue;
      const from = ((y + j) * width + x + i) * 4;
      const share = (i ? tx : 1 - tx) * (j ? ty : 1 - ty) * data[from + 3];
      r += data[from] * share;
      g += data[from + 1] * share;
      b += data[from + 2] * share;
      a += share;
    }
  }
  if (a <= 0) return;
  into[at] = r / a;
  into[at + 1] = g / a;
  into[at + 2] = b / a;
  into[at + 3] = a;
}

// --- The whole picture -------------------------------------------------------------------

/**
 * Paints the view at `id`. `width` is 1024, 2048 or 4096. Resolves with a canvas.
 * `signal` stops the work when the child has already moved on.
 */
export async function paintScene(id, { width = 2048, signal, onProgress = () => {} } = {}) {
  const make = SCENES[id];
  if (!make) throw new Error(`No scene is called "${id}"`);
  const scene = { id, seed: chance(id)() * 100, ...make() };
  const pacer = new Pacer(signal);
  const light = lightOf(scene);
  const eye = scene.eyeLevel ?? Math.max(scene.land.water ?? -Infinity, scene.land.height(0, 0)) + (scene.eye ?? 1.7);
  const height = width / 2;

  const sky = await paintSky(scene, light, width / 2, pacer);
  onProgress(0.2);
  const land = await paintLand(scene, light, eye, width, pacer);
  onProgress(0.65);

  const canvas = canvasOf(width, height);
  const g = canvas.getContext('2d');
  const landCanvas = canvasOf(width, height);
  const putLand = () => landCanvas.getContext('2d').putImageData(land.pixels, 0, 0);
  g.imageSmoothingQuality = 'high';
  g.drawImage(sky, 0, 0, width, height);

  const brush = new Brush(scene, light, eye, width, land.depth);
  scene.landmarks?.(brush);
  await brush.paint(scene.covers ?? [], land, pacer);
  onProgress(0.85);

  if (Number.isFinite(scene.land.water)) {
    putLand();
    const mirror = canvasOf(width / 2, height / 2);
    const small = mirror.getContext('2d', { willReadFrequently: true });
    for (const layer of [canvas, landCanvas, brush.canvas]) {
      await pacer.pause();
      small.drawImage(layer, 0, 0, mirror.width, mirror.height);
      // Drawing is put off until somebody looks. Looking now keeps the work in three small steps.
      small.getImageData(0, 0, 1, 1);
    }
    await pacer.pause();
    await paintWater(scene, light, eye, land, mirror, width, pacer);
  }
  putLand();
  g.drawImage(landCanvas, 0, 0);
  g.drawImage(brush.canvas, 0, 0);

  // Bright air around the sun, in front of everything.
  const [bearing, up] = light.sunAt;
  if (!light.sky.noSun) {
    const [cx, cy] = [brush.px(bearing), brush.py(up)];
    for (const shift of [-width, 0, width]) {
      const flare = g.createRadialGradient(cx + shift, cy, 0, cx + shift, cy, width * 0.09);
      flare.addColorStop(0, css(rgb(light.sky.glow), 0.5));
      flare.addColorStop(0.25, css(rgb(light.sky.glow), 0.16));
      flare.addColorStop(1, css(rgb(light.sky.glow), 0));
      g.globalCompositeOperation = 'screen';
      g.fillStyle = flare;
      g.fillRect(cx + shift - width * 0.09, cy - width * 0.09, width * 0.18, width * 0.18);
    }
    g.globalCompositeOperation = 'source-over';
  }
  onProgress(1);
  return canvas;
}
