/**
 * The GPU programs. They are written once in the older shader language; `forVersion` adapts them to
 * WebGL 2, so both kinds of context draw the same picture.
 */

const COLOR_MATH = `
vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }
vec3 toScreen(vec3 c) { return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }
// Rolls bright light off gently without washing out strong colors.
vec3 rollOff(vec3 c) {
  float top = max(c.r, max(c.g, c.b));
  if (top <= 0.76) return c;
  float squeezed = 1.0 - 0.0576 / (top - 0.52);
  vec3 even = c * (squeezed / top);
  float white = 1.0 - 1.0 / (0.15 * (top - squeezed) + 1.0);
  return mix(even, vec3(squeezed), white);
}`;

const NOISE = `
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return noise(p) * 0.55 + noise(p * 2.1 + 4.0) * 0.28 + noise(p * 4.3 + 9.0) * 0.17; }`;

export const MESH_VERTEX = `
attribute vec3 aPosition; attribute vec3 aNormal; attribute vec2 aUv; attribute vec3 aColor;
uniform mat4 uModel, uViewProjection, uShadowMatrix;
uniform mat3 uNormalMatrix;
uniform float uTime;
uniform vec3 uSway;
varying vec3 vWorld, vNormal, vColor, vLocal;
varying vec2 vUv;
varying vec4 vShadow;
void main() {
  vec3 p = aPosition;
  vLocal = p;
  vec4 world = uModel * vec4(p, 1.0);
  if (uSway.x > 0.0) {
    float reach = max(0.0, p.y - uSway.z);
    float phase = uTime * uSway.y + world.x * 0.9 + world.z * 0.7;
    world.x += sin(phase) * reach * uSway.x;
    world.z += cos(phase * 0.8) * reach * uSway.x * 0.6;
  }
  vWorld = world.xyz;
  vNormal = uNormalMatrix * aNormal;
  vUv = aUv;
  vColor = aColor;
  vShadow = uShadowMatrix * world;
  gl_Position = uViewProjection * world;
}`;

export const SHADOW_VERTEX = `
attribute vec3 aPosition;
uniform mat4 uModel, uViewProjection;
uniform float uTime;
uniform vec3 uSway;
varying vec3 vLocal;
void main() {
  vLocal = aPosition;
  vec4 world = uModel * vec4(aPosition, 1.0);
  if (uSway.x > 0.0) {
    float reach = max(0.0, aPosition.y - uSway.z);
    float phase = uTime * uSway.y + world.x * 0.9 + world.z * 0.7;
    world.x += sin(phase) * reach * uSway.x;
    world.z += cos(phase * 0.8) * reach * uSway.x * 0.6;
  }
  gl_Position = uViewProjection * world;
}`;
export const SHADOW_FRAGMENT = `void main() { gl_FragColor = vec4(1.0); }`;

/** Material effects by name. The numbers are what the shader calls them. */
export const EFFECTS = { none: 0, sun: 1, lava: 2, water: 3, glass: 4, air: 5, sky: 6 };

export const MESH_FRAGMENT = `
${COLOR_MATH}
${NOISE}
uniform vec3 uColor, uEmissive, uRimColor, uEye, uKeyPosition, uKeyColor, uSkyColor, uGroundColor, uFogColor;
uniform vec4 uKeyKind; // x: 1 for a lamp in the scene, 0 for far-off sunlight
uniform float uOpacity, uRough, uShine, uRim, uFog, uTime, uUseMap, uUnlit, uUseShadow, uEffect, uClip, uBump, uExposure;
uniform vec2 uUvShift, uTexel;
uniform sampler2D uMap;
uniform highp sampler2D uShadowMap;
varying vec3 vWorld, vNormal, vColor, vLocal;
varying vec2 vUv;
varying vec4 vShadow;

float litAmount(float facing) {
  if (uUseShadow < 0.5) return 1.0;
  vec3 p = vShadow.xyz / vShadow.w * 0.5 + 0.5;
  if (p.x < 0.002 || p.x > 0.998 || p.y < 0.002 || p.y > 0.998 || p.z > 1.0) return 1.0;
  float bias = 0.0012 + 0.0035 * (1.0 - facing);
  float sum = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    sum += step(p.z - bias, texture2D(uShadowMap, p.xy + vec2(float(x), float(y)) * uTexel * 1.3).r);
  }
  return sum / 9.0;
}

void main() {
  if (uClip > 0.0) {
    // Leaves out a slice of the ball, centered on +z.
    float around = abs(atan(vLocal.x, vLocal.z));
    if (around < uClip) discard;
  }
  vec4 base = vec4(toLinear(uColor * vColor), uOpacity);
  if (uUseMap > 0.5) {
    vec4 texel = texture2D(uMap, vUv + uUvShift);
    base *= vec4(toLinear(texel.rgb), texel.a);
  }
  vec3 toEye = uEye - vWorld;
  float away = length(toEye);
  vec3 v = toEye / away;
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
#ifdef HAS_SLOPES
  if (uBump != 0.0 && uUseMap > 0.5) {
    // The picture doubles as a height map: brighter is higher.
    float h = dot(texture2D(uMap, vUv + uUvShift).rgb, vec3(0.333));
    vec3 px = dFdx(vWorld), py = dFdy(vWorld);
    float hx = dFdx(h), hy = dFdy(h);
    vec3 r1 = cross(py, n), r2 = cross(n, px);
    float d = dot(px, r1);
    vec3 slope = sign(d) * (hx * r1 + hy * r2);
    n = normalize(abs(d) * n - slope * uBump);
  }
#endif
  float ndv = max(dot(n, v), 0.0);
  vec3 emissive = toLinear(uEmissive);
  float alpha = base.a;

  if (uEffect == 1.0) {
    float boil = fbm(vLocal * 3.2 + vec3(0.0, uTime * 0.12, uTime * 0.08));
    float spots = fbm(vLocal * 8.0 - vec3(uTime * 0.05));
    vec3 hot = mix(vec3(1.0, 0.26, 0.02), vec3(1.0, 0.86, 0.36), smoothstep(0.25, 0.75, boil));
    hot = mix(hot, vec3(1.0, 0.98, 0.82), smoothstep(0.55, 0.85, spots) * 0.8);
    hot = mix(vec3(1.0, 0.32, 0.03), hot, smoothstep(0.0, 0.6, ndv));
    gl_FragColor = vec4(toScreen(hot * 1.12), 1.0);
    return;
  }
  if (uEffect == 5.0) {
    // A thin shell of air: clear in the middle, glowing at the edge, soft where it meets space.
    float edge = 1.0 - ndv;
    vec3 sun = normalize(mix(uKeyPosition, uKeyPosition - vWorld, uKeyKind.x));
    float day = smoothstep(-0.35, 0.5, dot(n, sun));
    float glow = pow(edge, 2.6) * smoothstep(0.0, 0.34, ndv);
    gl_FragColor = vec4(toScreen(base.rgb), glow * uOpacity * day * 2.4);
    return;
  }
  if (uEffect == 2.0) {
    // Hot rock that slowly turns over.
    vec3 q = vLocal * 5.0;
    float a = fbm(q + vec3(0.0, uTime * 0.10, 0.0));
    float flow = fbm(q * 1.4 + vec3(a * 2.4 - uTime * 0.06, a * 1.6, uTime * 0.05));
    base.rgb *= mix(0.62, 1.36, flow);
    emissive *= mix(0.25, 2.1, smoothstep(0.36, 0.72, flow));
  }
  if (uEffect == 3.0) {
    float t = uTime * 0.8;
    vec2 w = vWorld.xz;
    float wx = noise(vec3(w * 2.6 + t * 0.5, t * 0.6)) - noise(vec3(w * 2.6 + vec2(0.12, 0.0) + t * 0.5, t * 0.6));
    float wz = noise(vec3(w * 2.6 + t * 0.5, t * 0.6)) - noise(vec3(w * 2.6 + vec2(0.0, 0.12) + t * 0.5, t * 0.6));
    n = normalize(n + vec3(wx, 0.0, wz) * 2.4 * step(0.5, n.y));
    ndv = max(dot(n, v), 0.0);
    base.rgb = mix(base.rgb, toLinear(uSkyColor), pow(1.0 - ndv, 3.0) * 0.55);
    alpha = clamp(alpha + pow(1.0 - ndv, 3.0) * 0.35, 0.0, 1.0);
  }

  vec3 color;
  if (uUnlit > 0.5) {
    color = base.rgb + emissive;
  } else {
    vec3 l = normalize(mix(uKeyPosition, uKeyPosition - vWorld, uKeyKind.x));
    float ndl = dot(n, l);
    float lit = max(ndl, 0.0);
    float shadow = lit > 0.0 ? litAmount(lit) : 1.0;
    vec3 key = toLinear(uKeyColor) * uKeyKind.y;
    vec3 around = mix(toLinear(uGroundColor), toLinear(uSkyColor), n.y * 0.5 + 0.5) * uKeyKind.z;
    // One GGX highlight: small and bright on smooth things, wide and faint on rough ones.
    vec3 h = normalize(l + v);
    float ndh = max(dot(n, h), 0.0);
    float a2 = pow(uRough, 4.0) + 0.0004;
    float spread = ndh * ndh * (a2 - 1.0) + 1.0;
    float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(h, v), 0.0), 5.0);
    float k = (uRough + 1.0) * (uRough + 1.0) * 0.125;
    float blocked = (lit * (1.0 - k) + k) * (ndv * (1.0 - k) + k);
    float highlight = min(a2 / (3.1416 * spread * spread) * fresnel / (4.0 * blocked + 0.001) * 3.1416, 12.0) * uShine;
    float rim = pow(1.0 - ndv, 3.0) * uRim;
    color = base.rgb * (key * lit * shadow + around);
    color += key * highlight * lit * shadow;
    color += toLinear(uRimColor) * rim * (0.35 + 0.65 * max(0.0, 0.6 + 0.4 * ndl));
    color += emissive;
    if (uEffect == 4.0) {
      float edge = pow(1.0 - ndv, 2.4);
      color = toLinear(uColor) * (0.25 + edge) + key * highlight * lit;
      alpha = clamp(uOpacity * (0.12 + edge * 1.3) + highlight * lit * 0.5, 0.0, 1.0);
    }
    color = rollOff(color * uExposure);
  }
  if (uFog > 0.0) color = mix(color, toLinear(uFogColor), 1.0 - exp(-pow(away * uFog, 2.0)));
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(toScreen(color), alpha);
}`;

export const BACKDROP_VERTEX = `
attribute vec3 aPosition;
varying vec2 vScreen;
void main() { vScreen = aPosition.xy; gl_Position = vec4(aPosition.xy, 0.99999, 1.0); }`;

export const BACKDROP_FRAGMENT = `
uniform vec3 uTop, uMiddle, uBottom;
uniform vec4 uGlow; // screen x, screen y, size, strength
uniform vec3 uGlowColor;
uniform float uAspect;
varying vec2 vScreen;
float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float y = vScreen.y * 0.5 + 0.5;
  vec3 color = y > 0.5 ? mix(uMiddle, uTop, smoothstep(0.5, 1.0, y)) : mix(uBottom, uMiddle, smoothstep(0.0, 0.5, y));
  float d = length((vScreen - uGlow.xy) * vec2(uAspect, 1.0)) / max(uGlow.z, 0.001);
  color += uGlowColor * exp(-d * d) * uGlow.w;
  color *= 1.0 - 0.16 * dot(vScreen, vScreen) * 0.5;
  // A little grain stops soft gradients from showing stripes.
  gl_FragColor = vec4(color + (grain(gl_FragCoord.xy) - 0.5) / 160.0, 1.0);
}`;

export const POINTS_VERTEX = `
attribute vec3 aPosition; attribute vec3 aColor; attribute vec3 aPoint; // size, phase, opacity
uniform mat4 uModel, uViewProjection;
uniform float uScale, uTime, uTwinkle, uAttenuate, uMaxSize;
varying vec4 vPoint;
varying float vSize;
void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  gl_Position = uViewProjection * world;
  float size = aPoint.x * uScale * (uAttenuate > 0.5 ? 1.0 / max(gl_Position.w, 0.001) : 1.0);
  float wink = 1.0 - uTwinkle * (0.5 + 0.5 * sin(uTime * (1.6 + fract(aPoint.y * 7.3) * 3.4) + aPoint.y * 6.2831));
  // Points thinner than a pixel get fainter instead of flickering.
  float faint = clamp(size / 1.6, 0.0, 1.0);
  gl_PointSize = clamp(size, 1.6, uMaxSize);
  vSize = size;
  vPoint = vec4(aColor, aPoint.z * wink * faint * faint);
}`;
export const POINTS_FRAGMENT = `
uniform float uSoft, uOpacity;
varying vec4 vPoint;
varying float vSize;
void main() {
  // A glow needs room. Small stars are plain dots.
  float soft = uSoft * smoothstep(3.0, 8.0, vSize);
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = dot(p, p);
  if (d > 1.0) discard;
  float round = smoothstep(1.0, 0.55, d);
  float glow = exp(-d * 5.5) * (1.0 - d);
  float core = smoothstep(0.16, 0.03, d);
  float a = mix(round, clamp(glow + core, 0.0, 1.0), soft);
  gl_FragColor = vec4(mix(vPoint.rgb, vec3(1.0), core * soft * 0.7), a * vPoint.a * uOpacity);
}`;

export const LINES_VERTEX = `
attribute vec3 aPosition; attribute vec3 aOther; attribute vec3 aColor; attribute vec3 aSide; // side, end, opacity
uniform mat4 uModel, uViewProjection;
uniform vec2 uHalf; // half the canvas, in pixels
uniform float uWidth;
varying vec3 vSide;
varying vec4 vLine;
void main() {
  vec4 here = uViewProjection * uModel * vec4(aPosition, 1.0);
  vec4 there = uViewProjection * uModel * vec4(aOther, 1.0);
  // Cuts the line where it passes behind the eye.
  float near = 0.02;
  if (here.w < near) here = mix(here, there, clamp((near - here.w) / max(there.w - here.w, 0.0001), 0.0, 1.0));
  vec2 a = here.xy / max(here.w, near) * uHalf;
  vec2 b = there.xy / max(there.w, near) * uHalf;
  vec2 along = b - a;
  along = length(along) > 0.0001 ? normalize(along) : vec2(1.0, 0.0);
  along *= aSide.y;
  vec2 push = vec2(-along.y, along.x) * aSide.x * uWidth * 0.5 - along * aSide.y * uWidth * 0.18;
  here.xy += push / uHalf * here.w;
  gl_Position = here;
  vSide = vec3(aSide.x, aSide.y, uWidth);
  vLine = vec4(aColor, aSide.z);
}`;
export const LINES_FRAGMENT = `
uniform float uSoft, uOpacity;
varying vec3 vSide;
varying vec4 vLine;
void main() {
  float d = abs(vSide.x);
  float crisp = smoothstep(1.0, 1.0 - 2.6 / max(vSide.z, 2.7), d);
  float glow = exp(-d * d * 7.0) * 0.55 + smoothstep(0.34, 0.12, d);
  gl_FragColor = vec4(vLine.rgb, mix(crisp, clamp(glow, 0.0, 1.0), uSoft) * vLine.a * uOpacity);
}`;

export function forVersion(source, { isFragment, isWebGL2, hasSlopes }) {
  const precision = 'precision highp float; precision highp int;\n';
  if (!isWebGL2) {
    return `${hasSlopes && isFragment ? '#extension GL_OES_standard_derivatives : enable\n#define HAS_SLOPES\n' : ''}${precision}${source}`;
  }
  const head = isFragment
    ? '#define HAS_SLOPES\n#define varying in\n#define texture2D texture\n#define gl_FragColor outColor\nout vec4 outColor;\n'
    : '#define attribute in\n#define varying out\n';
  return `#version 300 es\n${precision}${head}${source}`;
}
