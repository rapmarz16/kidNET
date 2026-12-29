/**
 * The backup for browsers without WebGL: fills triangles one pixel at a time into a small picture
 * with its own depth buffer, then stretches it over a Canvas 2D. It takes the same frames as
 * `gl3d.js`, with lighting worked out at each corner instead of at each pixel.
 */
import { clamp, rgb, v3 } from './math3d.js';
import { paintSky } from './textures.js';

const MIN_PIXELS = 36_000;
const MAX_PIXELS = 150_000;
const NEAR = 0.08;
/** Where each value sits for one corner. */
const [X, Y, INVERSE, RED, GREEN, BLUE, U, V, CLIP_X, CLIP_Y, CLIP_W] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const SIZE = 11;

const linear = (c) => c * c * (0.75 + 0.25 * c);
const FILM_TOP = 6;
const film = new Float32Array(2048);
for (let i = 0; i < film.length; i++) {
  const c = (i / (film.length - 1)) * FILM_TOP;
  film[i] = clamp((c * (2.35 * c + 0.05)) / (c * (2.1 * c + 0.62) + 0.13), 0, 1) ** (1 / 2.2) * 255;
}
const develop = (c) => film[clamp(Math.round((c / FILM_TOP) * (film.length - 1)), 0, film.length - 1)];

export function createSoftRenderer(canvas) {
  const screen = canvas.getContext('2d', { alpha: false });
  const small = document.createElement('canvas');
  const smallPen = small.getContext('2d', { alpha: false });
  const textures = new WeakMap();
  const stamps = new Map();
  let budget = 90_000;
  let [width, height] = [0, 0];
  let image, pixels, depth;
  let corners = new Float32Array(SIZE * 4096);
  let skyLook = null;
  let sky = null;

  function fitSmall() {
    const shape = canvas.width / Math.max(1, canvas.height);
    const wide = Math.max(8, Math.round(Math.sqrt(Math.min(budget, canvas.width * canvas.height) * shape)));
    const tall = Math.max(8, Math.round(wide / shape));
    if (wide === width && tall === height) return;
    [width, height] = [wide, tall];
    small.width = width;
    small.height = height;
    image = smallPen.createImageData(width, height);
    pixels = image.data;
    depth = new Float32Array(width * height);
  }

  /** The same picture at three sizes, so that far-away textures do not sparkle. */
  function textureFor(source) {
    if (!source) return null;
    if (!textures.has(source)) {
      textures.set(source, [128, 32, 8].map((size) => {
        const copy = document.createElement('canvas');
        copy.width = size;
        copy.height = size;
        const pen = copy.getContext('2d', { willReadFrequently: true });
        pen.imageSmoothingQuality = 'high';
        pen.translate(0, size);
        pen.scale(1, -1);
        pen.drawImage(source.canvas, 0, 0, size, size);
        return { size, data: pen.getImageData(0, 0, size, size).data, isClamped: source.isSmoothEdged };
      }));
    }
    return textures.get(source);
  }

  function skyAt(x, y, z) {
    const column = Math.floor((Math.atan2(z, x) / (2 * Math.PI) + 0.5) * sky.width) % sky.width;
    const row = clamp(Math.floor((0.5 - Math.asin(clamp(y, -1, 1)) / Math.PI) * sky.height), 0, sky.height - 1);
    return (row * sky.width + column) * 4;
  }

  /** The sky is looked up on a coarse grid and blended between, because it has few details. */
  function drawSky(frame) {
    const cell = 6;
    const across = Math.ceil(width / cell) + 1;
    const down = Math.ceil(height / cell) + 1;
    const grid = new Float32Array(across * down * 3);
    const m = frame.unview;
    for (let j = 0; j < down; j++) {
      for (let i = 0; i < across; i++) {
        const x = ((i * cell) / width) * 2 - 1;
        const y = 1 - ((j * cell) / height) * 2;
        const w = m[3] * x + m[7] * y + m[11] + m[15];
        const d = v3.unit([
          (m[0] * x + m[4] * y + m[8] + m[12]) / w - frame.eye[0],
          (m[1] * x + m[5] * y + m[9] + m[13]) / w - frame.eye[1],
          (m[2] * x + m[6] * y + m[10] + m[14]) / w - frame.eye[2],
        ]);
        const at = skyAt(...d);
        for (let part = 0; part < 3; part++) grid[(j * across + i) * 3 + part] = sky.pixels[at + part];
      }
    }
    for (let y = 0; y < height; y++) {
      const j = Math.floor(y / cell);
      const fy = y / cell - j;
      for (let x = 0; x < width; x++) {
        const i = Math.floor(x / cell);
        const fx = x / cell - i;
        const a = (j * across + i) * 3;
        const b = a + across * 3;
        const at = (y * width + x) * 4;
        for (let part = 0; part < 3; part++) {
          const upper = grid[a + part] + (grid[a + part + 3] - grid[a + part]) * fx;
          const lower = grid[b + part] + (grid[b + part + 3] - grid[b + part]) * fx;
          pixels[at + part] = upper + (lower - upper) * fy;
        }
        pixels[at + 3] = 255;
      }
    }
    depth.fill(0);
  }

  function project(at) {
    const inverse = 1 / corners[at + CLIP_W];
    corners[at + INVERSE] = inverse;
    corners[at + X] = (corners[at + CLIP_X] * inverse * 0.5 + 0.5) * width;
    corners[at + Y] = (0.5 - corners[at + CLIP_Y] * inverse * 0.5) * height;
  }

  /** Moves, lights and projects every corner of a shape. */
  function prepare({ matrix: m, turn: t, geometry, material }, frame) {
    const { positions, normals, uvs, colors, count } = geometry.data;
    // Two spare corners for triangles that are cut by the edge of the view.
    if (corners.length < (count + 4) * SIZE) corners = new Float32Array((count + 4) * SIZE * 1.5);
    const { view, eye, sun, sunLight, skyLight, groundLight, lights, exposure, fog } = frame;
    const { shine, gloss, rim, mirror } = material;
    const air = rgb(frame.sky.horizon).map((part) => part * 255);
    const fogDensity = material.isFogFree ? 0 : fog;
    for (let i = 0; i < count; i++) {
      const p = i * 3;
      const at = i * SIZE;
      const [lx, ly, lz] = [positions[p], positions[p + 1], positions[p + 2]];
      const x = m[0] * lx + m[4] * ly + m[8] * lz + m[12];
      const y = m[1] * lx + m[5] * ly + m[9] * lz + m[13];
      const z = m[2] * lx + m[6] * ly + m[10] * lz + m[14];
      let nx = t[0] * normals[p] + t[3] * normals[p + 1] + t[6] * normals[p + 2];
      let ny = t[1] * normals[p] + t[4] * normals[p + 1] + t[7] * normals[p + 2];
      let nz = t[2] * normals[p] + t[5] * normals[p + 1] + t[8] * normals[p + 2];
      const size = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= size;
      ny /= size;
      nz /= size;
      let [vx, vy, vz] = [eye[0] - x, eye[1] - y, eye[2] - z];
      const far = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1;
      vx /= far;
      vy /= far;
      vz /= far;
      let facing = nx * vx + ny * vy + nz * vz;
      if (facing < 0 && material.isDoubleSided) {
        facing = -facing;
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      facing = Math.max(0, facing);
      const edge = (1 - facing) ** 3;
      const sunny = Math.max(0, nx * sun[0] + ny * sun[1] + nz * sun[2]);
      let glint = 0;
      if (shine > 0) {
        const [hx, hy, hz] = [vx + sun[0], vy + sun[1], vz + sun[2]];
        const half = (nx * hx + ny * hy + nz * hz) / (Math.sqrt(hx * hx + hy * hy + hz * hz) || 1);
        glint = half > 0 ? half ** gloss * shine : 0;
      }
      const seenAt = mirror > 0 ? skyAt(2 * facing * nx - vx, 2 * facing * ny - vy, 2 * facing * nz - vz) : 0;
      const mist = fogDensity > 0 ? 1 - Math.exp(-((far * fogDensity) ** 1.6)) : 0;
      for (let part = 0; part < 3; part++) {
        const base = linear(colors[p + part] * material.color[part]);
        let color = base;
        if (!material.isUnlit) {
          let light = groundLight[part] + (skyLight[part] - groundLight[part]) * (ny * 0.5 + 0.5) + sunLight[part] * sunny;
          for (const lamp of lights) {
            const [tx, ty, tz] = [lamp.pos[0] - x, lamp.pos[1] - y, lamp.pos[2] - z];
            const away = Math.sqrt(tx * tx + ty * ty + tz * tz);
            if (away >= lamp.range) continue;
            const power = (1 - away / lamp.range) ** 2;
            light += lamp.color[part] * power * (0.25 + 0.75 * Math.max(0, (nx * tx + ny * ty + nz * tz) / away));
          }
          color = base * light;
          if (mirror > 0) {
            const seen = linear(sky.pixels[seenAt + part] / 255) * 1.25;
            color += (seen - color) * mirror * (0.14 + 0.86 * edge);
          }
          color += sunLight[part] * glint + skyLight[part] * edge * rim;
        }
        const shown = develop((color + material.emissive[part]) * exposure);
        corners[at + RED + part] = shown + ((material.isAdditive ? 0 : air[part]) - shown) * mist;
      }
      corners[at + U] = uvs[i * 2] * material.uv[0] + material.uv[2];
      corners[at + V] = uvs[i * 2 + 1] * material.uv[1] + material.uv[3];
      corners[at + CLIP_X] = view[0] * x + view[4] * y + view[8] * z + view[12];
      corners[at + CLIP_Y] = view[1] * x + view[5] * y + view[9] * z + view[13];
      const w = view[3] * x + view[7] * y + view[11] * z + view[15];
      corners[at + CLIP_W] = w;
      if (w >= NEAR) project(at);
    }
    return count;
  }

  /** A new corner where the line from `a` to `b` meets the near edge of the view. */
  function cut(a, b, into) {
    const t = (NEAR - corners[a + CLIP_W]) / (corners[b + CLIP_W] - corners[a + CLIP_W]);
    for (let part = RED; part < SIZE; part++) corners[into + part] = corners[a + part] + (corners[b + part] - corners[a + part]) * t;
    project(into);
    return into;
  }

  function drawMesh(item, frame) {
    const { material, geometry } = item;
    const { indices } = geometry.data;
    const spare = prepare(item, frame) * SIZE;
    const levels = textureFor(material.map);
    for (let i = 0; i < indices.length; i += 3) {
      const all = [indices[i] * SIZE, indices[i + 1] * SIZE, indices[i + 2] * SIZE];
      const isIn = all.map((at) => corners[at + CLIP_W] >= NEAR);
      const inside = isIn.filter(Boolean).length;
      if (inside === 0) continue;
      if (inside === 3) {
        fill(all[0], all[1], all[2], material, levels);
        continue;
      }
      // Turned so that the odd one out comes first.
      const odd = isIn.indexOf(inside === 1);
      const [a, b, c] = [all[odd], all[(odd + 1) % 3], all[(odd + 2) % 3]];
      const ab = cut(a, b, spare);
      const ac = cut(a, c, spare + SIZE);
      if (inside === 1) fill(a, ab, ac, material, levels);
      else {
        fill(ab, b, c, material, levels);
        fill(ab, c, ac, material, levels);
      }
    }
  }

  function fill(a, b, c, material, levels) {
    const [ax, ay, bx, by, cx, cy] = [corners[a + X], corners[a + Y], corners[b + X], corners[b + Y], corners[c + X], corners[c + Y]];
    let area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    // The screen's Y axis points down, so faces towards us turn clockwise.
    if (area > 0) {
      if (!material.isDoubleSided) return;
      return fill(a, c, b, material, levels);
    }
    if (area > -1e-6) return;
    area = -area;
    const top = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5));
    const bottom = Math.min(height - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    if (top > bottom || Math.max(ax, bx, cx) < 0 || Math.min(ax, bx, cx) > width) return;

    let picture = null;
    if (levels) {
      const spread = Math.abs((corners[b + U] - corners[a + U]) * (corners[c + V] - corners[a + V])
        - (corners[b + V] - corners[a + V]) * (corners[c + U] - corners[a + U]));
      const density = Math.sqrt(spread / area) * 128;
      // Water is always the soft version, because it moves.
      picture = levels[density < 2.5 && !material.ripple ? 0 : density < 10 ? 1 : 2];
    }
    // How each value changes for one step right, and one step down.
    const slopes = (va, vb, vc) => [
      -((vb - va) * (cy - ay) - (vc - va) * (by - ay)) / area,
      -((vc - va) * (bx - ax) - (vb - va) * (cx - ax)) / area,
    ];
    const [ia, ib, ic] = [corners[a + INVERSE], corners[b + INVERSE], corners[c + INVERSE]];
    const [ix, iy] = slopes(ia, ib, ic);
    const [ra, ga, ba] = [corners[a + RED], corners[a + GREEN], corners[a + BLUE]];
    const [rx, ry] = slopes(ra, corners[b + RED], corners[c + RED]);
    const [gx, gy] = slopes(ga, corners[b + GREEN], corners[c + GREEN]);
    const [lx, ly] = slopes(ba, corners[b + BLUE], corners[c + BLUE]);
    const [ua, va] = [corners[a + U] * ia, corners[a + V] * ia];
    const [ux, uy] = picture ? slopes(ua, corners[b + U] * ib, corners[c + U] * ic) : [0, 0];
    const [wx, wy] = picture ? slopes(va, corners[b + V] * ib, corners[c + V] * ic) : [0, 0];
    const { alpha, isAdditive } = material;
    const isSolid = alpha >= 1 && !isAdditive && !picture?.isClamped;
    const edges = [[ax, ay, bx, by], [bx, by, cx, cy], [cx, cy, ax, ay]];

    for (let y = top; y <= bottom; y++) {
      const py = y + 0.5;
      let left = 0;
      let right = width - 1;
      for (const [x0, y0, x1, y1] of edges) {
        const rise = y1 - y0;
        if (rise === 0) continue;
        const cross = x0 + ((py - y0) / rise) * (x1 - x0) - 0.5;
        if (rise > 0) left = Math.max(left, Math.ceil(cross));
        else right = Math.min(right, Math.ceil(cross) - 1);
      }
      if (left > right) continue;
      const [dx, dy] = [left + 0.5 - ax, py - ay];
      let inverse = ia + ix * dx + iy * dy;
      let r = ra + rx * dx + ry * dy;
      let g = ga + gx * dx + gy * dy;
      let l = ba + lx * dx + ly * dy;
      let u = ua + ux * dx + uy * dy;
      let v = va + wx * dx + wy * dy;
      let at = y * width + left;
      for (let x = left; x <= right; x++, at++) {
        if (inverse > depth[at]) {
          let [red, green, blue, cover] = [r, g, l, alpha];
          if (picture) {
            const { size, data, isClamped } = picture;
            const tu = Math.floor((u / inverse) * size);
            const tv = Math.floor((v / inverse) * size);
            const texel = isClamped
              ? (clamp(tv, 0, size - 1) * size + clamp(tu, 0, size - 1)) * 4
              : ((tv & (size - 1)) * size + (tu & (size - 1))) * 4;
            red *= data[texel] / 255;
            green *= data[texel + 1] / 255;
            blue *= data[texel + 2] / 255;
            cover *= data[texel + 3] / 255;
          }
          const to = at * 4;
          if (isSolid) {
            depth[at] = inverse;
            pixels[to] = red;
            pixels[to + 1] = green;
            pixels[to + 2] = blue;
          } else {
            const keep = isAdditive ? 1 : 1 - cover;
            pixels[to] = pixels[to] * keep + red * cover;
            pixels[to + 1] = pixels[to + 1] * keep + green * cover;
            pixels[to + 2] = pixels[to + 2] * keep + blue * cover;
          }
        }
        inverse += ix;
        r += rx;
        g += gx;
        l += lx;
        u += ux;
        v += wx;
      }
    }
  }

  /** A small picture of one kind of sprite in one colour. */
  function stampFor(kind, color) {
    const tint = color.map((part) => clamp(Math.round(part * 8), 0, 8) * 31.875);
    const key = `${kind}:${tint}`;
    if (stamps.has(key)) return stamps.get(key);
    const stamp = document.createElement('canvas');
    stamp.width = 64;
    stamp.height = 64;
    const pen = stamp.getContext('2d');
    const paint = (alpha) => `rgb(${tint.join(' ')} / ${alpha * 100}%)`;
    const fade = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
    const steps = {
      0: [[0, 1], [0.15, 0.75], [0.5, 0.2], [1, 0]],
      1: [[0, 1], [0.8, 1], [1, 0]],
      2: [[0, 1], [0.12, 0.8], [0.35, 0.15], [1, 0]],
      3: [[0, 0], [0.72, 0], [0.86, 1], [1, 0]],
      4: [[0, 0.7], [0.5, 0.45], [1, 0]],
    }[kind] ?? [[0, 1], [1, 1]];
    for (const [stop, alpha] of steps) fade.addColorStop(stop, paint(alpha));
    pen.fillStyle = fade;
    pen.fillRect(0, 0, 64, 64);
    if (kind === 2) {
      pen.fillStyle = paint(0.9);
      pen.beginPath();
      for (let i = 0; i < 8; i++) {
        const far = i % 2 ? 4 : 30;
        pen.lineTo(32 + Math.cos((i / 4) * Math.PI) * far, 32 + Math.sin((i / 4) * Math.PI) * far);
      }
      pen.fill();
    }
    if (stamps.size > 400) stamps.clear();
    stamps.set(key, stamp);
    return stamp;
  }

  function drawSprites(frame) {
    const [wide, tall] = [canvas.width, canvas.height];
    const m = frame.view;
    const place = ([x, y, z]) => {
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      return w < NEAR ? null : [
        ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * wide,
        (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * tall,
        w,
      ];
    };
    const zoom = frame.zoom * tall * 0.5;
    for (const sprite of frame.sprites) {
      const at = place(sprite.pos);
      if (!at || at[0] < -tall || at[0] > wide + tall) continue;
      const [px, py] = [Math.floor((at[0] / wide) * width), Math.floor((at[1] / tall) * height)];
      const isSeen = px < 0 || py < 0 || px >= width || py >= height || depth[py * width + px] * 0.985 < 1 / at[2];
      const size = (sprite.size * zoom) / at[2];
      screen.globalAlpha = clamp(sprite.alpha, 0, 1);
      screen.globalCompositeOperation = sprite.kind === 1 || sprite.kind === 4 || sprite.kind === 6 ? 'source-over' : 'lighter';
      if (sprite.kind === 5) {
        const end = place(sprite.to);
        if (!end || (!isSeen && depth[py * width + px] * 0.9 > 1 / at[2])) continue;
        const color = sprite.color.map((part) => clamp(part, 0, 1) * 255).join(' ');
        for (const [thick, strength] of [[1.6, 35], [0.7, 100]]) {
          screen.strokeStyle = `rgb(${color} / ${strength}%)`;
          screen.lineWidth = Math.max(1, size * thick);
          screen.lineCap = 'round';
          screen.beginPath();
          screen.moveTo(at[0], at[1]);
          screen.lineTo(end[0], end[1]);
          screen.stroke();
        }
      } else if (isSeen && size > 0.4) screen.drawImage(stampFor(sprite.kind, sprite.color), at[0] - size, at[1] - size, size * 2, size * 2);
    }
    screen.globalAlpha = 1;
    screen.globalCompositeOperation = 'source-over';
  }

  return {
    kind: 'canvas2d',
    resize(wide, tall) {
      canvas.width = wide;
      canvas.height = tall;
    },
    /** Draws fewer pixels on slow computers and more on fast ones. */
    tune(factor) {
      budget = clamp(budget * factor, MIN_PIXELS, MAX_PIXELS);
    },
    render(frame) {
      if (skyLook !== frame.sky) {
        skyLook = frame.sky;
        sky = paintSky(skyLook);
      }
      fitSmall();
      drawSky(frame);
      for (const item of frame.solid) drawMesh(item, frame);
      for (const item of frame.clear) drawMesh(item, frame);
      smallPen.putImageData(image, 0, 0);
      screen.imageSmoothingEnabled = true;
      screen.imageSmoothingQuality = 'high';
      screen.drawImage(small, 0, 0, canvas.width, canvas.height);
      drawSprites(frame);
    },
    forget() {},
  };
}
