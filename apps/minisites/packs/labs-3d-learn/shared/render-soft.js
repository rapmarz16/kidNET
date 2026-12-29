import { clamp, dot, length, multiply, normalMatrix, normalize, sub } from './math3d.js';

/**
 * Draws the same scenes with ordinary 2D canvas shapes, for devices without WebGL: every triangle is
 * projected, lit, sorted from far to near and painted.
 */
export class SoftRenderer {
  name = 'canvas2d';

  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d', { alpha: false });
    this.simple = new WeakMap();
    this.glows = new Map();
  }

  #geometry(geometry) {
    if (!geometry.simpler) return geometry;
    const known = this.simple.get(geometry);
    if (known?.version === geometry.version) return known.mesh;
    const mesh = geometry.simpler();
    this.simple.set(geometry, { version: geometry.version, mesh });
    return mesh;
  }

  render(world, camera, nodes) {
    const { context: c, canvas } = this;
    const { width, height } = canvas;
    this.#backdrop(world, width, height);
    const shapes = [];
    for (const node of nodes) {
      if (node.kind === 'mesh') this.#mesh(node, world, camera, shapes);
      else if (node.kind === 'points') this.#points(node, world, camera, shapes);
      else this.#lines(node, camera, shapes);
    }
    shapes.sort((a, b) => a.layer - b.layer || b.depth - a.depth);
    c.lineJoin = 'round';
    for (const shape of shapes) {
      c.globalAlpha = shape.alpha;
      c.globalCompositeOperation = shape.additive ? 'lighter' : 'source-over';
      shape.draw(c);
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }

  #backdrop({ sky }, width, height) {
    const { context: c } = this;
    const css = (color) => `rgb(${color.map((part) => Math.round(clamp(part) * 255)).join(',')})`;
    const gradient = c.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, css(sky.top));
    gradient.addColorStop(0.5, css(sky.middle));
    gradient.addColorStop(1, css(sky.bottom));
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = gradient;
    c.fillRect(0, 0, width, height);
    if (!sky.glow?.[3]) return;
    const [x, y, size, strength] = sky.glow;
    const at = [(x * 0.5 + 0.5) * width, (0.5 - y * 0.5) * height];
    const glow = c.createRadialGradient(...at, 0, ...at, size * height);
    const tint = sky.glowColor.map((part) => Math.round(clamp(part) * 255)).join(',');
    glow.addColorStop(0, `rgba(${tint},${clamp(strength)})`);
    glow.addColorStop(1, `rgba(${tint},0)`);
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = glow;
    c.fillRect(0, 0, width, height);
    c.globalCompositeOperation = 'source-over';
  }

  #mesh(node, world, camera, shapes) {
    const { material: m } = node;
    if (m.opacity <= 0) return;
    if (node.facesCamera && m.map) {
      this.#picture(node, camera, shapes);
      return;
    }
    const { width, height } = this.canvas;
    const mesh = this.#geometry(node.geometry);
    const { positions: p, normals: n, uvs, colors, indices } = mesh;
    const matrix = multiply(camera.viewProjection, node.world);
    const w = node.world;
    const nm = normalMatrix(w);
    const count = p.length / 3;
    const screen = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const [x, y, z] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
      const depth = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
      screen[i * 3] = ((matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12]) / depth * 0.5 + 0.5) * width;
      screen[i * 3 + 1] = (0.5 - (matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]) / depth * 0.5) * height;
      screen[i * 3 + 2] = depth;
    }
    // Floors have a negative order: painting them first keeps them under everything else.
    const layer = Math.min(0, node.order);
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]];
      const [da, db, dc] = [screen[a * 3 + 2], screen[b * 3 + 2], screen[c * 3 + 2]];
      if (da < 0.02 || db < 0.02 || dc < 0.02) continue;
      const [ax, ay, bx, by, cx, cy] = [screen[a * 3], screen[a * 3 + 1], screen[b * 3], screen[b * 3 + 1], screen[c * 3], screen[c * 3 + 1]];
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      const isBack = area > 0;
      if (Math.abs(area) < 0.02 || (isBack && !m.doubleSided)) continue;
      if (Math.max(ax, bx, cx) < 0 || Math.min(ax, bx, cx) > width || Math.max(ay, by, cy) < 0 || Math.min(ay, by, cy) > height) continue;
      const local = [0, 1, 2].map((k) => (p[a * 3 + k] + p[b * 3 + k] + p[c * 3 + k]) / 3);
      if (m.clip > 0 && Math.abs(Math.atan2(local[0], local[2])) < m.clip) continue;
      const soft = [0, 1, 2].map((k) => n[a * 3 + k] + n[b * 3 + k] + n[c * 3 + k]);
      let normal = normalize([0, 1, 2].map((k) => nm[k] * soft[0] + nm[k + 3] * soft[1] + nm[k + 6] * soft[2]));
      if (isBack) normal = normal.map((part) => -part);
      const place = [0, 1, 2].map((k) => w[k] * local[0] + w[k + 4] * local[1] + w[k + 8] * local[2] + w[k + 12]);
      let tint = m.color;
      let alpha = m.opacity;
      if (colors) tint = tint.map((part, k) => (part * (colors[a * 3 + k] + colors[b * 3 + k] + colors[c * 3 + k])) / 3);
      if (m.map) {
        // The three u values can sit either side of a seam, so take the middle of the closest pair.
        const u = (uvs[a * 2] + uvs[b * 2] + uvs[c * 2]) / 3 + m.shift[0];
        const v = (uvs[a * 2 + 1] + uvs[b * 2 + 1] + uvs[c * 2 + 1]) / 3 + m.shift[1];
        const texel = m.map.sample(u, v);
        tint = tint.map((part, k) => part * texel[k]);
        alpha *= texel[3];
      }
      const { color, opacity } = light(m, tint, alpha, normal, place, world, camera);
      if (opacity < 0.01) continue;
      const css = `rgb(${color[0]},${color[1]},${color[2]})`;
      shapes.push({
        layer, depth: (da + db + dc) / 3 - node.order * 0.001, alpha: opacity, additive: m.additive,
        draw(context) {
          context.fillStyle = css;
          context.beginPath();
          context.moveTo(ax, ay);
          context.lineTo(bx, by);
          context.lineTo(cx, cy);
          context.closePath();
          context.fill();
          if (opacity < 0.98) return;
          // Covers the hairline gaps between neighbors.
          context.strokeStyle = css;
          context.lineWidth = 1.1;
          context.stroke();
        },
      });
    }
  }

  /** A picture that faces the camera is simply drawn, soft edges and all. */
  #picture(node, camera, shapes) {
    const { width, height } = this.canvas;
    const { material: m, place } = node;
    const v = camera.viewProjection;
    const [x, y, depth] = [0, 1, 3].map((k) => v[k] * place[0] + v[k + 4] * place[1] + v[k + 8] * place[2] + v[k + 12]);
    if (depth < 0.02) return;
    const size = (Math.hypot(node.world[0], node.world[1], node.world[2]) * camera.projection[5] * height) / 2 / depth;
    const left = ((x / depth) * 0.5 + 0.5) * width - size / 2;
    const top = (0.5 - (y / depth) * 0.5) * height - size / 2;
    shapes.push({
      layer: Math.min(0, node.order), depth, alpha: m.opacity, additive: m.additive,
      draw: (context) => context.drawImage(m.map.canvas, left, top, size, size),
    });
  }

  #glow([r, g, b]) {
    const key = [r, g, b].map((part) => Math.round(part * 12)).join();
    if (!this.glows.has(key)) {
      const sprite = document.createElement('canvas');
      sprite.width = sprite.height = 48;
      const context = sprite.getContext('2d');
      const gradient = context.createRadialGradient(24, 24, 0, 24, 24, 24);
      const tint = [r, g, b].map((part) => Math.round(part * 255)).join(',');
      gradient.addColorStop(0, '#ffffff');
      gradient.addColorStop(0.22, `rgba(${tint},0.95)`);
      gradient.addColorStop(0.5, `rgba(${tint},0.28)`);
      gradient.addColorStop(1, `rgba(${tint},0)`);
      context.fillStyle = gradient;
      context.fillRect(0, 0, 48, 48);
      this.glows.set(key, sprite);
    }
    return this.glows.get(key);
  }

  #points(node, world, camera, shapes) {
    if (node.opacity <= 0) return;
    const { width, height } = this.canvas;
    const matrix = multiply(camera.viewProjection, node.world);
    const { positions: p, colors, details } = node;
    const perUnit = node.attenuate ? height * camera.projection[5] : camera.pixelRatio * 2;
    for (let i = 0; i < node.count; i++) {
      const [x, y, z] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
      const depth = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
      if (depth < 0.02) continue;
      const sx = ((matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12]) / depth * 0.5 + 0.5) * width;
      const sy = (0.5 - (matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]) / depth * 0.5) * height;
      if (sx < -20 || sy < -20 || sx > width + 20 || sy > height + 20) continue;
      const size = Math.max(1.2, details[i * 3] * perUnit / (node.attenuate ? depth : 1));
      const phase = details[i * 3 + 1];
      const wink = 1 - node.twinkle * (0.5 + 0.5 * Math.sin(world.time * (1.6 + ((phase * 7.3) % 1) * 3.4) + phase * 6.28));
      const color = [colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]];
      const sprite = node.soft > 0.5 && size > 3 ? this.#glow(color) : null;
      const css = `rgb(${color.map((part) => Math.round(part * 255)).join(',')})`;
      shapes.push({
        layer: Math.min(0, node.order), depth, alpha: clamp(details[i * 3 + 2] * wink * node.opacity), additive: node.additive,
        draw(context) {
          if (sprite) context.drawImage(sprite, sx - size / 2, sy - size / 2, size, size);
          else {
            context.fillStyle = css;
            context.beginPath();
            context.arc(sx, sy, size / 2, 0, 6.3);
            context.fill();
          }
        },
      });
    }
  }

  #lines(node, camera, shapes) {
    if (node.opacity <= 0) return;
    const { width, height } = this.canvas;
    const matrix = multiply(camera.viewProjection, node.world);
    const project = ([x, y, z]) => [0, 1, 3].map((k) => matrix[k] * x + matrix[k + 4] * y + matrix[k + 8] * z + matrix[k + 12]);
    for (const { from, to, color, opacity } of node.lines) {
      let a = project(from);
      let b = project(to);
      if (a[2] < 0.02 && b[2] < 0.02) continue;
      const cut = (behind, front) => {
        const t = (0.02 - behind[2]) / (front[2] - behind[2]);
        return behind.map((part, k) => part + (front[k] - part) * t);
      };
      if (a[2] < 0.02) a = cut(a, b);
      if (b[2] < 0.02) b = cut(b, a);
      const at = ([x, y, w]) => [((x / w) * 0.5 + 0.5) * width, (0.5 - (y / w) * 0.5) * height];
      const [x0, y0] = at(a);
      const [x1, y1] = at(b);
      const css = `rgb(${color.map((part) => Math.round(part * 255)).join(',')})`;
      // Round ends would show as dots where see-through lines meet.
      const isFaint = opacity * node.opacity < 0.95;
      shapes.push({
        layer: node.depthTest ? Math.min(0, node.order) : 1, depth: Math.max(0, (a[2] + b[2]) / 2 - 0.02),
        alpha: clamp(opacity * node.opacity), additive: node.additive,
        draw(context) {
          context.strokeStyle = css;
          context.lineCap = isFaint ? 'butt' : 'round';
          context.lineWidth = Math.max(1, node.width * camera.pixelRatio * (node.soft > 0.5 ? 0.45 : 0.9));
          context.beginPath();
          context.moveTo(x0, y0);
          context.lineTo(x1, y1);
          context.stroke();
        },
      });
    }
  }
}

const linear = (part) => part ** 2.2;
const display = (part) => Math.round(clamp(part) ** (1 / 2.2) * 255);

/** The same light as the GPU version, worked out once for each triangle. */
function light(m, tint, alpha, normal, place, world, camera) {
  const base = tint.map(linear);
  const glow = m.emissive.map(linear);
  const toEye = normalize(sub(camera.eye, place));
  const facing = Math.max(0, dot(normal, toEye));
  const edge = 1 - facing;
  let color;
  let opacity = alpha;
  if (m.effect === 'sun') {
    const flicker = 0.9 + 0.1 * Math.sin(place[0] * 9 + place[1] * 7 + world.time * 1.4);
    color = [1, (0.42 + 0.4 * facing) * flicker, 0.06 + 0.22 * facing];
  } else if (m.effect === 'air') {
    color = base;
    opacity = clamp(edge ** 2.6 * clamp(facing / 0.34) * m.opacity * 2);
  } else if (m.unlit) color = base.map((part, k) => part + glow[k]);
  else {
    const { light: key } = world;
    const toKey = normalize(key.isLamp ? sub(key.position, place) : key.position);
    const lit = Math.max(0, dot(normal, toKey));
    const half = normalize([0, 1, 2].map((k) => toKey[k] + toEye[k]));
    const spark = Math.max(0, dot(normal, half)) ** (4 + 60 * (1 - m.rough) ** 2) * 0.35 * (1 - m.rough) * m.shine;
    const up = normal[1] * 0.5 + 0.5;
    const churn = m.effect === 'lava' ? 0.8 + 0.4 * Math.sin(place[0] * 7 + place[1] * 9 + world.time * 0.7) : 1;
    color = base.map((part, k) => {
      const beam = linear(key.color[k]) * key.strength;
      const around = (linear(key.ground[k]) * (1 - up) + linear(key.sky[k]) * up) * key.ambient;
      return part * churn * (beam * lit + around) + beam * spark * lit + linear(m.rimColor[k]) * edge ** 3 * m.rim * 0.6 + glow[k] * churn;
    });
    if (m.effect === 'glass') opacity = clamp(m.opacity * (0.12 + edge ** 2.4 * 1.3));
    color = color.map((part) => part * (key.exposure ?? 1)).map((part) => (part > 0.76 ? 1 - 0.0576 / (part - 0.52) : part));
  }
  if (world.fog.density > 0 && m.fog) {
    const mist = 1 - Math.exp(-((length(sub(camera.eye, place)) * world.fog.density) ** 2));
    color = color.map((part, k) => part + (linear(world.fog.color[k]) - part) * mist);
  }
  return { color: color.map(display), opacity };
}
