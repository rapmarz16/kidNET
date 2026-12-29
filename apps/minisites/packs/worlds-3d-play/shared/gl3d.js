/**
 * Draws a frame with WebGL 2 or WebGL 1. The shaders are GLSL ES 1.00, which both understand.
 * `soft3d.js` draws the same frames without a graphics card.
 */
import { mat4, rgb, v3 } from './math3d.js';

const VERTEX_FLOATS = 11;
export const SPRITE_FLOATS = 10;
const SHADOW_SIZE = 1536;
const SKY_WIDTH = 2048;

const COMMON = `
  precision highp float;
  const float PI = 3.14159265;
  vec2 skyUv(vec3 d) { return vec2(atan(d.z, d.x) / (2.0 * PI) + 0.5, 0.5 + asin(clamp(d.y, -1.0, 1.0)) / PI); }
`;

const MESH_VERTEX = `
  attribute vec3 aPosition; attribute vec3 aNormal; attribute vec2 aUv; attribute vec3 aColor;
  uniform mat4 uModel; uniform mat4 uView; uniform mat4 uShadowView; uniform mat3 uTurn; uniform vec4 uUv;
  varying vec3 vPosition; varying vec3 vNormal; varying vec2 vUv; varying vec3 vColor; varying vec3 vShadow;
  void main() {
    vec4 world = uModel * vec4(aPosition, 1.0);
    vPosition = world.xyz;
    vNormal = uTurn * aNormal;
    vUv = aUv * uUv.xy + uUv.zw;
    vColor = aColor;
    vShadow = (uShadowView * vec4(world.xyz + normalize(vNormal) * 0.05, 1.0)).xyz * 0.5 + 0.5;
    gl_Position = uView * world;
  }
`;

const MESH_FRAGMENT = `
  varying vec3 vPosition; varying vec3 vNormal; varying vec2 vUv; varying vec3 vColor; varying vec3 vShadow;
  uniform vec3 uEye, uSun, uSunLight, uSkyLight, uGroundLight, uEmissive;
  uniform vec4 uColor;
  uniform vec4 uSurface; // shine, gloss, rim, mirror
  uniform vec4 uStyle;   // toon, unlit, edge, ripple
  uniform vec4 uAir;     // fog density, exposure, additive, time
  uniform vec2 uShadowUse; // strength, one texel
  uniform sampler2D uMap, uShadowMap, uSky;
  #if LIGHTS > 0
  uniform vec4 uLightPlace[LIGHTS]; uniform vec3 uLightColor[LIGHTS];
  #endif

  float depthAt(vec2 at) { return dot(texture2D(uShadowMap, at), vec4(1.0, 1.0 / 255.0, 1.0 / 65025.0, 1.0 / 16581375.0)); }
  float sunReaches() {
    if (uShadowUse.x <= 0.0) return 1.0;
    vec2 off = abs(vShadow.xy - 0.5);
    float edge = max(off.x, off.y);
    if (edge > 0.5 || vShadow.z > 1.0) return 1.0;
    float z = vShadow.z - 0.0012;
    float lit = 0.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++)
      lit += step(z, depthAt(vShadow.xy + vec2(float(x), float(y)) * uShadowUse.y * 1.25));
    return mix(1.0, mix(lit / 9.0, 1.0, smoothstep(0.42, 0.5, edge)), uShadowUse.x);
  }
  vec3 linear(vec3 c) { return c * c * (0.75 + 0.25 * c); }
  vec3 film(vec3 c) { c *= uAir.y; return pow(clamp(c * (2.35 * c + 0.05) / (c * (2.1 * c + 0.62) + 0.13), 0.0, 1.0), vec3(1.0 / 2.2)); }

  void main() {
    vec4 texel = texture2D(uMap, vUv);
    vec3 view = uEye - vPosition;
    float far = length(view);
    view /= far;
    vec3 n = normalize(vNormal);
    if (!gl_FrontFacing) n = -n;
    if (uStyle.w > 0.0) {
      vec2 a = vUv + uAir.w * vec2(0.021, 0.013);
      vec2 b = vUv * 1.7 - uAir.w * vec2(0.016, 0.024);
      float h = texture2D(uMap, a).r + texture2D(uMap, b).r;
      float hx = texture2D(uMap, a + vec2(0.012, 0.0)).r + texture2D(uMap, b + vec2(0.012, 0.0)).r;
      float hy = texture2D(uMap, a + vec2(0.0, 0.012)).r + texture2D(uMap, b + vec2(0.0, 0.012)).r;
      n = normalize(n + vec3(h - hx, 0.0, h - hy) * uStyle.w);
      texel = vec4(vec3(0.55 + h * 0.28 + smoothstep(1.72, 1.95, h) * 0.5), 1.0);
    }
    vec3 base = linear(vColor * uColor.rgb * texel.rgb);
    float alpha = uColor.a * texel.a;
    float facing = max(dot(n, view), 0.0);
    float rim = pow(1.0 - facing, 3.0);
    vec3 color = base;
    if (uStyle.y < 0.5) {
      float sun = max(dot(n, uSun), 0.0);
      sun = mix(sun, smoothstep(0.02, 0.1, sun) * 0.55 + smoothstep(0.45, 0.55, sun) * 0.45, uStyle.x);
      float reaches = sunReaches();
      vec3 light = mix(uGroundLight, uSkyLight, n.y * 0.5 + 0.5) + uSunLight * sun * reaches;
      vec3 shine = uSunLight * pow(max(dot(n, normalize(view + uSun)), 0.0), uSurface.y) * uSurface.x * reaches;
      #if LIGHTS > 0
      for (int i = 0; i < LIGHTS; i++) {
        vec3 to = uLightPlace[i].xyz - vPosition;
        float away = length(to);
        float power = clamp(1.0 - away / uLightPlace[i].w, 0.0, 1.0);
        power *= power;
        to /= away;
        light += uLightColor[i] * power * (0.25 + 0.75 * max(dot(n, to), 0.0));
        shine += uLightColor[i] * power * pow(max(dot(n, normalize(view + to)), 0.0), uSurface.y) * uSurface.x;
      }
      #endif
      color = base * light;
      if (uSurface.w > 0.0) {
        vec3 seen = linear(texture2D(uSky, skyUv(reflect(-view, n))).rgb) * 1.25;
        color = mix(color, seen, uSurface.w * (0.14 + 0.86 * rim));
      }
      color += shine + uSkyLight * rim * uSurface.z;
    }
    color += uEmissive * texel.rgb;
    alpha = mix(alpha, 1.0, rim * uStyle.z);
    color = film(color);
    float fog = 1.0 - exp(-pow(far * uAir.x, 1.6));
    vec3 air = texture2D(uSky, skyUv(normalize(vec3(-view.x, max(-view.y, 0.02), -view.z)))).rgb;
    color = mix(color, uAir.z > 0.5 ? vec3(0.0) : air, fog);
    gl_FragColor = vec4(color * alpha, alpha * (1.0 - uAir.z));
  }
`;

const SHADOW_VERTEX = `
  attribute vec3 aPosition; uniform mat4 uModel; uniform mat4 uView;
  void main() { gl_Position = uView * uModel * vec4(aPosition, 1.0); }
`;
const SHADOW_FRAGMENT = `
  void main() {
    vec4 packed4 = fract(gl_FragCoord.z * vec4(1.0, 255.0, 65025.0, 16581375.0));
    gl_FragColor = packed4 - packed4.yzww * vec4(1.0 / 255.0, 1.0 / 255.0, 1.0 / 255.0, 0.0);
  }
`;

const SCREEN_VERTEX = `
  attribute vec2 aCorner; varying vec2 vAt;
  void main() { vAt = aCorner; gl_Position = vec4(aCorner, 0.99999, 1.0); }
`;
const SKY_FRAGMENT = `
  varying vec2 vAt; uniform mat4 uUnview; uniform sampler2D uSky;
  void main() {
    vec4 far = uUnview * vec4(vAt, 1.0, 1.0);
    vec4 near = uUnview * vec4(vAt, -1.0, 1.0);
    gl_FragColor = vec4(texture2D(uSky, skyUv(normalize(far.xyz / far.w - near.xyz / near.w))).rgb, 1.0);
  }
`;
/** Paints the whole sky once, so that shiny things can reflect it. Keep in step with `skyShade`. */
const BAKE_FRAGMENT = `
  varying vec2 vAt;
  uniform vec3 uTop, uHorizon, uGround, uSun, uSunColor, uCloudColor, uHazeA, uHazeB;
  uniform vec4 uAmounts; // clouds, stars, nebula, sun glow
  uniform float uDisc, uBelow;
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float cloudy(vec3 p) {
    float sum = 0.0, size = 0.5;
    for (int i = 0; i < 6; i++) { sum += noise(p) * size; p = p * 2.03 + 1.7; size *= 0.5; }
    return sum;
  }
  void main() {
    float yaw = vAt.x * PI, pitch = vAt.y * PI * 0.5;
    vec3 d = vec3(cos(pitch) * cos(yaw), sin(pitch), cos(pitch) * sin(yaw));
    vec3 color = d.y > 0.0 ? mix(uHorizon, uTop, pow(min(1.0, d.y * 1.35), 0.62)) : mix(uHorizon, uGround, pow(min(1.0, -d.y * 2.2), 0.6));
    if (uAmounts.z > 0.0) {
      float warp = cloudy(d * 2.2 + 5.0);
      float a = cloudy(d * 2.6 + warp * 1.6), b = cloudy(d * 3.1 + 11.0 - warp);
      color = mix(color, uHazeA, smoothstep(0.42, 0.78, a) * uAmounts.z);
      color = mix(color, uHazeB, smoothstep(0.46, 0.8, b) * uAmounts.z * 0.85);
      color += uHazeA * pow(smoothstep(0.5, 0.8, a * 0.6 + b * 0.5), 3.0) * uAmounts.z * 0.7;
      color *= 1.0 - smoothstep(0.5, 0.75, cloudy(d * 4.0 + 20.0)) * 0.55 * uAmounts.z;
    }
    float up = uBelow > 0.5 ? abs(d.y) : d.y;
    if (uAmounts.x > 0.0 && up > 0.02) {
      vec3 p = vec3(d.x, sign(d.y) * 4.0, d.z) / (up + 0.22) * vec3(1.5, 0.0, 1.5) + vec3(3.0, 4.0 * sign(d.y), 1.0);
      float thick = cloudy(p), above = cloudy(p + uSun * 0.16);
      float cloud = smoothstep(1.0 - uAmounts.x, 1.2 - uAmounts.x, thick) * smoothstep(0.02, 0.2, up);
      vec3 shade = mix(uCloudColor, mix(uTop, uCloudColor, 0.62), clamp((above - thick) * 3.0 + 0.45, 0.0, 1.0));
      color = mix(color, shade, cloud * 0.94);
    }
    if (uAmounts.y > 0.0) {
      vec3 cell = floor(d * 190.0);
      float chance = hash(cell + 3.0);
      float dot1 = smoothstep(0.55, 0.05, length(fract(d * 190.0) - 0.5));
      color += vec3(0.85, 0.9, 1.0) * dot1 * smoothstep(1.0 - 0.012 * uAmounts.y, 1.0, chance) * smoothstep(-0.05, 0.25, d.y + 0.35 * step(0.99, uAmounts.y) + uAmounts.z);
    }
    float near = max(0.0, dot(d, uSun));
    float halo = pow(near, 6.0) * 0.18 + pow(near, 60.0) * 0.35 + smoothstep(0.9985, 0.9991, near) * uDisc;
    color += uSunColor * halo * uAmounts.w + (hash(vec3(gl_FragCoord.xy, 1.0)) - 0.5) / 160.0;
    gl_FragColor = vec4(color, 1.0);
  }
`;

const SPRITE_VERTEX = `
  attribute vec3 aPosition; attribute vec2 aUv; attribute vec4 aColor; attribute float aKind;
  uniform mat4 uView; varying vec2 vAt; varying vec4 vColor; varying float vKind;
  void main() { vAt = aUv; vColor = aColor; vKind = aKind; gl_Position = uView * vec4(aPosition, 1.0); }
`;
const SPRITE_FRAGMENT = `
  varying vec2 vAt; varying vec4 vColor; varying float vKind;
  void main() {
    float r = length(vAt), a, core = 0.0, light = 1.0;
    if (vKind < 0.5) { a = pow(max(0.0, 1.0 - r), 2.2); core = pow(max(0.0, 1.0 - r * 2.2), 2.0); }
    else if (vKind < 1.5) { a = smoothstep(1.0, 0.75, r); light = 0.0; core = smoothstep(0.5, 0.0, length(vAt - vec2(-0.3, 0.3))) * 0.6; }
    else if (vKind < 2.5) {
      vec2 p = abs(vAt);
      a = clamp(0.05 / (p.x * p.y * 14.0 + 0.05) - 0.12, 0.0, 1.0) * smoothstep(1.0, 0.1, r);
      core = smoothstep(0.3, 0.0, r);
    }
    else if (vKind < 3.5) a = smoothstep(0.72, 0.84, r) * smoothstep(1.0, 0.88, r);
    else if (vKind < 4.5) { a = pow(max(0.0, 1.0 - r * r), 1.5) * 0.75; light = 0.0; }
    else if (vKind < 5.5) { float x = abs(vAt.x); a = pow(1.0 - x, 2.0) * 0.8; core = smoothstep(0.34, 0.12, x); }
    else { a = 1.0; light = 0.0; }
    a *= vColor.a;
    gl_FragColor = vec4((vColor.rgb + core * 0.75) * a, a * (1.0 - light));
  }
`;

const MESH_ATTRIBUTES = [['aPosition', 3], ['aNormal', 3], ['aUv', 2], ['aColor', 3]];
const SPRITE_ATTRIBUTES = [['aPosition', 3], ['aUv', 2], ['aColor', 4], ['aKind', 1]];

/** Throws when the browser has no usable WebGL. */
export function createGlRenderer(canvas) {
  const options = { alpha: false, antialias: true, powerPreference: 'high-performance' };
  const gl = canvas.getContext('webgl2', options) ?? canvas.getContext('webgl', options);
  if (!gl) throw new Error('WebGL is not available');
  const isGl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  if (!isGl2) gl.getExtension('OES_element_index_uint');
  const maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE);

  const programs = new Map();
  const shapes = new WeakMap();
  const textures = new WeakMap();

  function program(name, vertex, fragment, attributes, defines = '') {
    const key = name + defines;
    if (programs.has(key)) return programs.get(key);
    const handle = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, defines + COMMON + source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new Error(`${key}: ${gl.getShaderInfoLog(shader)}`);
      }
      gl.attachShader(handle, shader);
    }
    attributes.forEach(([attribute], place) => gl.bindAttribLocation(handle, place, attribute));
    gl.linkProgram(handle);
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`${key}: ${gl.getProgramInfoLog(handle)}`);
    }
    const at = {};
    const total = gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS) ?? 0;
    for (let i = 0; i < total; i++) {
      const uniform = gl.getActiveUniform(handle, i).name.replace('[0]', '');
      at[uniform] = gl.getUniformLocation(handle, uniform);
    }
    programs.set(key, { handle, at });
    return programs.get(key);
  }
  const meshProgram = (lights) => program('mesh', MESH_VERTEX, MESH_FRAGMENT, MESH_ATTRIBUTES, `#define LIGHTS ${lights}\n`);

  function useAttributes(attributes, stride) {
    let offset = 0;
    attributes.forEach(([, size], place) => {
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, size, gl.FLOAT, false, stride * 4, offset * 4);
      offset += size;
    });
    for (let place = attributes.length; place < 4; place++) gl.disableVertexAttribArray(place);
  }

  function shapeFor(geometry) {
    const known = shapes.get(geometry);
    if (known) return known;
    const { positions, normals, uvs, colors, indices, count } = geometry.data;
    const mixed = new Float32Array(count * VERTEX_FLOATS);
    for (let i = 0; i < count; i++) {
      mixed.set(positions.subarray(i * 3, i * 3 + 3), i * VERTEX_FLOATS);
      mixed.set(normals.subarray(i * 3, i * 3 + 3), i * VERTEX_FLOATS + 3);
      mixed.set(uvs.subarray(i * 2, i * 2 + 2), i * VERTEX_FLOATS + 6);
      mixed.set(colors.subarray(i * 3, i * 3 + 3), i * VERTEX_FLOATS + 8);
    }
    const shape = {
      vertices: gl.createBuffer(), elements: gl.createBuffer(), size: indices.length,
      type: indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    };
    gl.bindBuffer(gl.ARRAY_BUFFER, shape.vertices);
    gl.bufferData(gl.ARRAY_BUFFER, mixed, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, shape.elements);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    shapes.set(geometry, shape);
    return shape;
  }

  let lastShape = null;
  function drawShape(geometry) {
    const shape = shapeFor(geometry);
    if (shape !== lastShape) {
      gl.bindBuffer(gl.ARRAY_BUFFER, shape.vertices);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, shape.elements);
      useAttributes(MESH_ATTRIBUTES, VERTEX_FLOATS);
      lastShape = shape;
    }
    gl.drawElements(gl.TRIANGLES, shape.size, shape.type, 0);
  }

  const white = (() => {
    const handle = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, handle);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    return handle;
  })();
  const sharpest = gl.getExtension('EXT_texture_filter_anisotropic');

  function textureFor(source) {
    if (!source) return white;
    const known = textures.get(source);
    if (known) return known;
    const handle = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, handle);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source.canvas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const wrap = source.isSmoothEdged ? gl.CLAMP_TO_EDGE : gl.REPEAT;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    if (sharpest) gl.texParameterf(gl.TEXTURE_2D, sharpest.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    textures.set(source, handle);
    return handle;
  }

  /** A picture that can be drawn into. */
  function target(width, height, filter, hasDepth) {
    const picture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, picture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, hasDepth ? gl.CLAMP_TO_EDGE : gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picture, 0);
    if (hasDepth) {
      const depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    }
    const isUsable = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { picture, frame, width, height, isUsable };
  }

  const shadowSize = Math.min(maxTexture, SHADOW_SIZE);
  const shadow = target(shadowSize, shadowSize, gl.NEAREST, true);
  const skyWidth = Math.min(maxTexture, SKY_WIDTH);
  const sky = target(skyWidth, skyWidth / 2, gl.LINEAR, false);
  if (!sky.isUsable && !gl.isContextLost()) throw new Error('WebGL cannot draw into textures');

  const corners = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const spriteBuffer = gl.createBuffer();
  let spriteRoom = 0;

  function fillScreen() {
    lastShape = null;
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    useAttributes([['aCorner', 2]], 2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  let bakedSky = null;
  function bakeSky(look) {
    if (bakedSky === look) return;
    bakedSky = look;
    const { handle, at } = program('bake', SCREEN_VERTEX, BAKE_FRAGMENT, [['aCorner', 2]]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sky.frame);
    gl.viewport(0, 0, sky.width, sky.height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(handle);
    const colors = { uTop: look.top, uHorizon: look.horizon, uGround: look.ground, uSunColor: look.sunColor, uCloudColor: look.cloudColor, uHazeA: look.nebula[0], uHazeB: look.nebula[1] };
    for (const [name, color] of Object.entries(colors)) gl.uniform3fv(at[name], rgb(color));
    gl.uniform3fv(at.uSun, v3.unit(look.sunDirection));
    gl.uniform4f(at.uAmounts, look.clouds, look.stars, look.nebulaAmount, look.sunGlow);
    gl.uniform1f(at.uDisc, look.sunDisc);
    gl.uniform1f(at.uBelow, look.hasCloudsBelow ? 1 : 0);
    fillScreen();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  const bind = (place, handle) => {
    gl.activeTexture(gl.TEXTURE0 + place);
    gl.bindTexture(gl.TEXTURE_2D, handle);
  };

  function drawShadows(frame) {
    const { handle, at } = program('shadow', SHADOW_VERTEX, SHADOW_FRAGMENT, [['aPosition', 3]]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.frame);
    gl.viewport(0, 0, shadow.width, shadow.height);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(handle);
    gl.uniformMatrix4fv(at.uView, false, frame.shadow.matrix);
    gl.disable(gl.CULL_FACE);
    for (const item of frame.casters) {
      gl.uniformMatrix4fv(at.uModel, false, item.matrix);
      drawShape(item.geometry);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function drawMeshes(items, { at }) {
    for (const { matrix, turn, geometry, material } of items) {
      gl.uniformMatrix4fv(at.uModel, false, matrix);
      gl.uniformMatrix3fv(at.uTurn, false, turn);
      gl.uniform4f(at.uColor, ...material.color, material.alpha);
      gl.uniform3f(at.uEmissive, ...material.emissive);
      gl.uniform4f(at.uSurface, material.shine, material.gloss, material.rim, material.mirror);
      gl.uniform4f(at.uStyle, material.toon, material.isUnlit ? 1 : 0, material.edge, material.ripple);
      gl.uniform4f(at.uUv, ...material.uv);
      gl.uniform4f(at.uAir, material.isFogFree ? 0 : frameNow.fog, frameNow.exposure, material.isAdditive ? 1 : 0, frameNow.time);
      if (material.isDoubleSided) gl.disable(gl.CULL_FACE);
      else gl.enable(gl.CULL_FACE);
      bind(0, textureFor(material.map));
      drawShape(geometry);
    }
  }

  let frameNow = null;
  return {
    kind: isGl2 ? 'webgl2' : 'webgl',
    gl,
    resize(width, height) {
      canvas.width = width;
      canvas.height = height;
    },
    render(frame) {
      if (gl.isContextLost()) return;
      frameNow = frame;
      lastShape = null;
      bakeSky(frame.sky);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      const hasShadows = shadow.isUsable && frame.shadow !== null;
      if (hasShadows) drawShadows(frame);

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const lights = frame.lights.length === 0 ? 0 : frame.lights.length <= 4 ? 4 : 8;
      const mesh = meshProgram(lights);
      const { at } = mesh;
      gl.useProgram(mesh.handle);
      gl.uniform1i(at.uMap, 0);
      gl.uniform1i(at.uShadowMap, 1);
      gl.uniform1i(at.uSky, 2);
      bind(1, shadow.picture);
      bind(2, sky.picture);
      gl.uniformMatrix4fv(at.uView, false, frame.view);
      gl.uniformMatrix4fv(at.uShadowView, false, hasShadows ? frame.shadow.matrix : mat4.identity());
      gl.uniform2f(at.uShadowUse, hasShadows ? frame.shadow.strength : 0, 1 / shadow.width);
      gl.uniform3fv(at.uEye, frame.eye);
      gl.uniform3fv(at.uSun, frame.sun);
      gl.uniform3fv(at.uSunLight, frame.sunLight);
      gl.uniform3fv(at.uSkyLight, frame.skyLight);
      gl.uniform3fv(at.uGroundLight, frame.groundLight);
      if (lights > 0) {
        const places = new Float32Array(lights * 4).fill(1);
        const colors = new Float32Array(lights * 3);
        frame.lights.forEach((light, i) => {
          places.set([...light.pos, light.range], i * 4);
          colors.set(light.color, i * 3);
        });
        gl.uniform4fv(at.uLightPlace, places);
        gl.uniform3fv(at.uLightColor, colors);
      }
      drawMeshes(frame.solid, mesh);

      // The sky fills whatever is still empty.
      const backdrop = program('sky', SCREEN_VERTEX, SKY_FRAGMENT, [['aCorner', 2]]);
      gl.useProgram(backdrop.handle);
      gl.uniformMatrix4fv(backdrop.at.uUnview, false, frame.unview);
      gl.uniform1i(backdrop.at.uSky, 2);
      gl.disable(gl.CULL_FACE);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(false);
      fillScreen();

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(mesh.handle);
      drawMeshes(frame.clear, mesh);

      if (frame.spriteCount > 0) {
        const sprites = program('sprite', SPRITE_VERTEX, SPRITE_FRAGMENT, SPRITE_ATTRIBUTES);
        gl.useProgram(sprites.handle);
        gl.uniformMatrix4fv(sprites.at.uView, false, frame.view);
        gl.disable(gl.CULL_FACE);
        gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuffer);
        const used = frame.spriteVertices.subarray(0, frame.spriteCount * 6 * SPRITE_FLOATS);
        if (used.length > spriteRoom) {
          spriteRoom = frame.spriteVertices.length;
          gl.bufferData(gl.ARRAY_BUFFER, spriteRoom * 4, gl.DYNAMIC_DRAW);
        }
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, used);
        useAttributes(SPRITE_ATTRIBUTES, SPRITE_FLOATS);
        gl.drawArrays(gl.TRIANGLES, 0, frame.spriteCount * 6);
        lastShape = null;
      }
      gl.depthMask(true);
    },
    /** Frees a level's shapes when it is taken away. */
    forget(geometry) {
      const shape = shapes.get(geometry);
      if (!shape) return;
      gl.deleteBuffer(shape.vertices);
      gl.deleteBuffer(shape.elements);
      shapes.delete(geometry);
    },
  };
}
