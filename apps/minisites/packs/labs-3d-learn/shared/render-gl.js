import { addScaled, cross, distance, lookAt, multiply, normalMatrix, normalize, orthographic, scale } from './math3d.js';
import { isClear } from './scene3d.js';
import {
  BACKDROP_FRAGMENT, BACKDROP_VERTEX, EFFECTS, LINES_FRAGMENT, LINES_VERTEX, MESH_FRAGMENT, MESH_VERTEX,
  POINTS_FRAGMENT, POINTS_VERTEX, SHADOW_FRAGMENT, SHADOW_VERTEX, forVersion,
} from './shaders3d.js';

const CONTEXT_OPTIONS = { alpha: false, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false };
const ATTRIBUTES = ['aPosition', 'aNormal', 'aUv', 'aColor', 'aPoint', 'aOther', 'aSide'];

/** Draws scenes on the graphics chip, with WebGL 2 where there is one and WebGL 1 where not. */
export class GlRenderer {
  /** Resolves to `null` where WebGL is missing or broken, and the software renderer takes over. */
  static create(canvas, { version = 2 } = {}) {
    let gl = null;
    try {
      if (version >= 2) gl = canvas.getContext('webgl2', CONTEXT_OPTIONS);
      const isWebGL2 = Boolean(gl);
      gl ??= canvas.getContext('webgl', CONTEXT_OPTIONS);
      return gl ? new GlRenderer(canvas, gl, isWebGL2) : null;
    } catch (error) {
      console.info('WebGL could not start, so this lab draws without it.', error.message);
      return null;
    }
  }

  constructor(canvas, gl, isWebGL2) {
    this.canvas = canvas;
    this.gl = gl;
    this.name = isWebGL2 ? 'webgl2' : 'webgl';
    this.isWebGL2 = isWebGL2;
    this.buffers = new WeakMap();
    this.textures = new WeakMap();
    if (!isWebGL2) {
      this.hasSlopes = Boolean(gl.getExtension('OES_standard_derivatives'));
      this.hasBigMeshes = Boolean(gl.getExtension('OES_element_index_uint'));
      this.hasDepthTextures = Boolean(gl.getExtension('WEBGL_depth_texture'));
      if (!this.hasBigMeshes) throw new Error('No large meshes');
    } else this.hasDepthTextures = true;
    this.maxPoint = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1];
    this.meshes = this.#program(MESH_VERTEX, MESH_FRAGMENT);
    this.shadows = this.#program(SHADOW_VERTEX, SHADOW_FRAGMENT);
    this.points = this.#program(POINTS_VERTEX, POINTS_FRAGMENT);
    this.lines = this.#program(LINES_VERTEX, LINES_FRAGMENT);
    this.backdrop = this.#program(BACKDROP_VERTEX, BACKDROP_FRAGMENT);
    this.screen = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.screen);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), gl.STATIC_DRAW);
    this.blank = this.#solidTexture();
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
  }

  #program(vertex, fragment) {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, forVersion(source, {
        isFragment: type === gl.FRAGMENT_SHADER, isWebGL2: this.isWebGL2, hasSlopes: this.hasSlopes,
      }));
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new Error(gl.getShaderInfoLog(shader) ?? 'A shader did not compile');
      }
      gl.attachShader(program, shader);
    }
    // The same numbers in every program, so buffers never need re-pointing for the wrong one.
    ATTRIBUTES.forEach((name, i) => gl.bindAttribLocation(program, i, name));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getProgramInfoLog(program) ?? 'A program did not link');
    }
    const uniforms = {};
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) ?? 0;
    for (let i = 0; i < count; i++) {
      const { name } = gl.getActiveUniform(program, i);
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    return { program, uniforms };
  }

  #solidTexture() {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    return texture;
  }

  #texture(source) {
    const { gl } = this;
    let entry = this.textures.get(source);
    if (entry?.version === source.version) return entry.texture;
    entry ??= { texture: gl.createTexture() };
    entry.version = source.version;
    this.textures.set(source, entry);
    gl.bindTexture(gl.TEXTURE_2D, entry.texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source.canvas);
    const { width, height } = source.canvas;
    const isPowerOfTwo = (width & (width - 1)) === 0 && (height & (height - 1)) === 0;
    const canTile = this.isWebGL2 || isPowerOfTwo;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, source.repeatX && canTile ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, source.repeat && canTile ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (canTile) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      this.anisotropy ??= gl.getExtension('EXT_texture_filter_anisotropic');
      if (this.anisotropy) gl.texParameterf(gl.TEXTURE_2D, this.anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    return entry.texture;
  }

  /** Keeps the buffers of one mesh, set of points or set of lines up to date. */
  #upload(source, arrays) {
    const { gl } = this;
    let entry = this.buffers.get(source);
    if (entry?.version === source.version) return entry;
    entry ??= { attributes: new Map(), index: null };
    entry.version = source.version;
    this.buffers.set(source, entry);
    const { attributes, indices, count } = arrays();
    for (const [location, [size, data]] of Object.entries(attributes)) {
      if (!data) {
        entry.attributes.delete(Number(location));
        continue;
      }
      const buffer = entry.attributes.get(Number(location))?.buffer ?? gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data instanceof Float32Array ? data : new Float32Array(data), gl.DYNAMIC_DRAW);
      entry.attributes.set(Number(location), { buffer, size });
    }
    if (indices) {
      entry.index ??= gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, entry.index);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(indices), gl.DYNAMIC_DRAW);
    }
    entry.count = count;
    return entry;
  }

  #bind(entry) {
    const { gl } = this;
    for (let location = 0; location < ATTRIBUTES.length; location++) {
      const attribute = entry.attributes.get(location);
      if (attribute) {
        gl.bindBuffer(gl.ARRAY_BUFFER, attribute.buffer);
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, attribute.size, gl.FLOAT, false, 0, 0);
      } else {
        gl.disableVertexAttribArray(location);
        gl.vertexAttrib3f(location, 1, 1, 1);
      }
    }
    if (entry.index) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, entry.index);
  }

  #mesh(geometry) {
    return this.#upload(geometry, () => ({
      attributes: { 0: [3, geometry.positions], 1: [3, geometry.normals], 2: [2, geometry.uvs], 3: [3, geometry.colors] },
      indices: geometry.indices,
      count: geometry.indices.length,
    }));
  }

  // --- Shadows --------------------------------------------------------------------------

  #shadowTarget(size) {
    if (this.shadowMap?.size === size) return this.shadowMap;
    const { gl } = this;
    const depth = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, depth);
    if (this.isWebGL2) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [name, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    // Older browsers need a color picture too, even though nobody looks at it.
    const color = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, color);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    const isReady = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.shadowMap = { size, depth, frame, isReady };
    return this.shadowMap;
  }

  #drawShadows(world, meshes) {
    const { gl } = this;
    const { center, radius, detail = 1024 } = world.shadow;
    const map = this.#shadowTarget(detail);
    if (!map.isReady) return null;
    const direction = normalize(world.light.position);
    const eye = addScaled(center, direction, radius * 2);
    const up = Math.abs(direction[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0];
    const matrix = multiply(orthographic(radius, 0.01, radius * 4), lookAt(eye, center, up));
    gl.bindFramebuffer(gl.FRAMEBUFFER, map.frame);
    gl.viewport(0, 0, map.size, map.size);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 3);
    const { program, uniforms } = this.shadows;
    gl.useProgram(program);
    gl.uniformMatrix4fv(uniforms.uViewProjection, false, matrix);
    gl.uniform1f(uniforms.uTime, world.time);
    for (const node of meshes) {
      const { material } = node;
      if (!material.casts || material.additive || (isClear(material) && material.opacity < 0.7)) continue;
      const entry = this.#mesh(node.geometry);
      this.#bind(entry);
      gl.uniformMatrix4fv(uniforms.uModel, false, node.world);
      gl.uniform3fv(uniforms.uSway, material.sway ?? [0, 0, 0]);
      gl.drawElements(gl.TRIANGLES, entry.count, gl.UNSIGNED_INT, 0);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { matrix, map };
  }

  // --- The picture ------------------------------------------------------------------------

  render(world, camera, nodes) {
    const { gl, canvas } = this;
    if (gl.isContextLost()) return;
    const meshes = nodes.filter((node) => node.kind === 'mesh' && node.geometry.indices.length > 0);
    const shadow = world.shadow && this.hasDepthTextures ? this.#drawShadows(world, meshes) : null;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.#drawBackdrop(world);

    this.#beginMeshes(world, camera, shadow);
    const clear = [];
    for (const node of nodes) {
      if (node.kind === 'mesh' && !isClear(node.material)) {
        if (node.geometry.indices.length > 0) this.#drawMesh(node, false);
      } else clear.push([node, distance(camera.eye, node.place)]);
    }
    clear.sort((a, b) => a[0].order - b[0].order || b[1] - a[1]);
    gl.enable(gl.BLEND);
    let current = 'mesh';
    for (const [node] of clear) {
      if (node.kind === 'mesh') {
        if (node.geometry.indices.length === 0) continue;
        if (current !== 'mesh') this.#beginMeshes(world, camera, shadow);
        this.#drawMesh(node, true);
      } else if (node.kind === 'points') this.#drawPoints(node, world, camera);
      else this.#drawLines(node, camera);
      current = node.kind;
    }
    gl.disable(gl.BLEND);
    gl.depthMask(true);
  }

  #drawBackdrop({ sky }) {
    const { gl, canvas } = this;
    const { program, uniforms } = this.backdrop;
    gl.useProgram(program);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    for (let i = 1; i < ATTRIBUTES.length; i++) gl.disableVertexAttribArray(i);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.screen);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.uniform3fv(uniforms.uTop, sky.top);
    gl.uniform3fv(uniforms.uMiddle, sky.middle);
    gl.uniform3fv(uniforms.uBottom, sky.bottom);
    gl.uniform4fv(uniforms.uGlow, sky.glow ?? [0, 0, 1, 0]);
    gl.uniform3fv(uniforms.uGlowColor, sky.glowColor ?? [0, 0, 0]);
    gl.uniform1f(uniforms.uAspect, canvas.width / canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
  }

  #beginMeshes(world, camera, shadow) {
    const { gl } = this;
    const { program, uniforms: u } = this.meshes;
    const { light, fog } = world;
    gl.useProgram(program);
    gl.uniformMatrix4fv(u.uViewProjection, false, camera.viewProjection);
    gl.uniform3fv(u.uEye, camera.eye);
    gl.uniform3fv(u.uKeyPosition, light.isLamp ? light.position : normalize(light.position));
    gl.uniform3fv(u.uKeyColor, light.color);
    gl.uniform4f(u.uKeyKind, light.isLamp ? 1 : 0, light.strength, light.ambient, 0);
    gl.uniform3fv(u.uSkyColor, light.sky);
    gl.uniform3fv(u.uGroundColor, light.ground);
    gl.uniform3fv(u.uFogColor, fog.color);
    gl.uniform1f(u.uTime, world.time);
    gl.uniform1f(u.uExposure, light.exposure ?? 1);
    gl.uniform1i(u.uMap, 0);
    gl.uniform1i(u.uShadowMap, 1);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, shadow ? shadow.map.depth : this.blank);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniformMatrix4fv(u.uShadowMatrix, false, shadow ? shadow.matrix : camera.viewProjection);
    if (shadow) gl.uniform2f(u.uTexel, 1 / shadow.map.size, 1 / shadow.map.size);
    this.frame = { fog: fog.density, hasShadow: Boolean(shadow) };
  }

  #drawMesh(node, isBlended) {
    const { gl } = this;
    const { uniforms: u } = this.meshes;
    const { geometry, material: m, world } = node;
    if (m.opacity <= 0) return;
    const entry = this.#mesh(geometry);
    const map = m.map ? this.#texture(m.map) : this.blank;
    this.#bind(entry);
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.uniformMatrix4fv(u.uModel, false, world);
    gl.uniformMatrix3fv(u.uNormalMatrix, false, normalMatrix(world));
    gl.uniform3fv(u.uColor, m.color);
    gl.uniform3fv(u.uEmissive, m.emissive);
    gl.uniform3fv(u.uRimColor, m.rimColor);
    gl.uniform3fv(u.uSway, m.sway ?? [0, 0, 0]);
    gl.uniform2fv(u.uUvShift, m.shift);
    gl.uniform1f(u.uOpacity, m.opacity);
    gl.uniform1f(u.uRough, m.rough);
    gl.uniform1f(u.uShine, m.shine);
    gl.uniform1f(u.uRim, m.rim);
    gl.uniform1f(u.uUseMap, m.map ? 1 : 0);
    gl.uniform1f(u.uUnlit, m.unlit ? 1 : 0);
    gl.uniform1f(u.uUseShadow, m.receives && this.frame.hasShadow ? 1 : 0);
    gl.uniform1f(u.uFog, m.fog ? this.frame.fog : 0);
    gl.uniform1f(u.uEffect, EFFECTS[m.effect]);
    gl.uniform1f(u.uClip, m.clip);
    gl.uniform1f(u.uBump, m.bump);
    if (m.doubleSided) gl.disable(gl.CULL_FACE);
    else gl.enable(gl.CULL_FACE);
    if (isBlended) {
      gl.depthMask(m.depthWrite ?? false);
      gl.blendFunc(gl.SRC_ALPHA, m.additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    } else gl.depthMask(m.depthWrite ?? true);
    gl.drawElements(gl.TRIANGLES, entry.count, gl.UNSIGNED_INT, 0);
  }

  #drawPoints(node, world, camera) {
    if (node.count === 0 || node.opacity <= 0) return;
    const { gl, canvas } = this;
    const { program, uniforms: u } = this.points;
    gl.useProgram(program);
    const entry = this.#upload(node, () => ({
      attributes: { 0: [3, node.positions], 3: [3, node.colors], 4: [3, node.details] },
      count: node.count,
    }));
    this.#bind(entry);
    gl.uniformMatrix4fv(u.uModel, false, node.world);
    gl.uniformMatrix4fv(u.uViewProjection, false, camera.viewProjection);
    // An attenuated size is in scene units. Otherwise it is in CSS pixels.
    gl.uniform1f(u.uScale, node.attenuate ? canvas.height * camera.projection[5] : camera.pixelRatio * 2);
    gl.uniform1f(u.uAttenuate, node.attenuate ? 1 : 0);
    gl.uniform1f(u.uTime, world.time);
    gl.uniform1f(u.uTwinkle, node.twinkle);
    gl.uniform1f(u.uMaxSize, this.maxPoint);
    gl.uniform1f(u.uSoft, node.soft);
    gl.uniform1f(u.uOpacity, node.opacity);
    gl.depthMask(false);
    gl.blendFunc(gl.SRC_ALPHA, node.additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.POINTS, 0, node.count);
  }

  #drawLines(node, camera) {
    if (node.lines.length === 0 || node.opacity <= 0) return;
    const { gl, canvas } = this;
    const { program, uniforms: u } = this.lines;
    gl.useProgram(program);
    const entry = this.#upload(node, () => {
      const positions = [];
      const others = [];
      const colors = [];
      const sides = [];
      const indices = [];
      for (const { from, to, color, opacity } of node.lines) {
        const start = positions.length / 3;
        for (const [here, there, end] of [[from, to, 1], [to, from, -1]]) {
          for (const side of [1, -1]) {
            positions.push(...here);
            others.push(...there);
            colors.push(...color);
            sides.push(side, end, opacity);
          }
        }
        indices.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
      }
      return { attributes: { 0: [3, positions], 3: [3, colors], 5: [3, others], 6: [3, sides] }, indices, count: indices.length };
    });
    this.#bind(entry);
    gl.uniformMatrix4fv(u.uModel, false, node.world);
    gl.uniformMatrix4fv(u.uViewProjection, false, camera.viewProjection);
    gl.uniform2f(u.uHalf, canvas.width / 2, canvas.height / 2);
    gl.uniform1f(u.uWidth, node.width * camera.pixelRatio);
    gl.uniform1f(u.uSoft, node.soft);
    gl.uniform1f(u.uOpacity, node.opacity);
    gl.disable(gl.CULL_FACE);
    if (!node.depthTest) gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.blendFunc(gl.SRC_ALPHA, node.additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.drawElements(gl.TRIANGLES, entry.count, gl.UNSIGNED_INT, 0);
    gl.enable(gl.DEPTH_TEST);
  }
}

/** The three directions of a camera, for things that turn to face it. */
export function cameraAxes(eye, target) {
  const back = normalize([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
  const right = normalize(cross([0, 1, 0], back));
  return { back, right, up: cross(back, right), forward: scale(back, -1) };
}
