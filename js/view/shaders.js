// GLSL for the simulator. World axes: x east, y north, z up, km, camera at the origin. Radiance is in units of the Sun's illuminance above the air (128,000 lux).
export const COMMON = `
precision highp float; precision highp sampler2D;
#define PI 3.14159265
uniform float uH; uniform vec3 uSun; uniform vec3 uAxis; uniform vec3 uOff; uniform vec4 uEcl; uniform float uExp;
uniform sampler2D tTrans; uniform sampler2D tMS; uniform sampler2D tEcl; uniform sampler2D tG; uniform sampler2D tIrr;
const float R = 6371.0; const float TOP = 100.0; const vec3 BR = vec3(5.802e-3, 13.558e-3, 33.1e-3); const float BM = 3.2e-3; const float BME = 3.6e-3; const vec3 OZ = vec3(0.65e-3, 1.881e-3, 0.085e-3);
float muHor(float h) { float q = R / (R + h); return -sqrt(max(0.0, 1.0 - q * q)); }
vec3 trans(float h, float mu) { float m0 = muHor(h); float x = pow(clamp((mu - m0) / (1.0 - m0), 0.0, 1.0), 0.4); return texture(tTrans, vec2((x * 127.0 + 0.5) / 128.0, (sqrt(clamp(h / TOP, 0.0, 1.0)) * 63.0 + 0.5) / 64.0)).rgb; }
vec3 sunTrans(float h, float mu) { return trans(h, mu) * clamp((mu - muHor(h)) / 0.0093 + 0.5, 0.0, 1.0); }
vec3 msc(float h, float mu) { return texture(tMS, vec2(((mu * 0.5 + 0.5) * 31.0 + 0.5) / 32.0, (sqrt(clamp(h / TOP, 0.0, 1.0)) * 31.0 + 0.5) / 32.0)).rgb; }
// sunlight left at any point p of the 3D shadow, per colour (limb darkening reddens it near totality)
vec3 ecl(vec3 p) { float a = dot(p, uAxis); vec3 d = uOff + (p - uAxis * a) * uEcl.z; float k = uEcl.y * (1.0 + a * uEcl.w), x = length(d) / uEcl.x; return texture(tEcl, vec2((sqrt(clamp(x / (1.0 + k), 0.0, 1.0)) * 511.0 + 0.5) / 512.0, (clamp((k - 0.9) / 0.2, 0.0, 1.0) * 16.0 + 0.5) / 17.0)).rgb + 9e-7; }
float hgt(vec3 p) { vec2 q = p.xy; float z = p.z + R + uH; return dot(q, q) / (sqrt(dot(q, q) + z * z) + z) + p.z + uH; }
// share of scattered light that still arrives from the sunlit air around the shadow
vec3 around(vec3 p, float h) { vec2 t = sign(p.xy) * sqrt(min(vec2(1.0), abs(p.xy) / 900.0)); float s = h < 8.0 ? h / 8.0 : h < 20.0 ? 1.0 + (h - 8.0) / 12.0 : min(3.0, 2.0 + (h - 20.0) / 25.0); float s0 = min(2.0, floor(s)), f = s - s0; vec2 uv = (t * 0.5 + 0.5) * 63.0 / 64.0 + 0.5 / 64.0; return mix(texture(tG, vec2(uv.x, (uv.y + s0) / 4.0)).rgb, texture(tG, vec2(uv.x, (uv.y + s0 + 1.0) / 4.0)).rgb, f); }
`;
export const QUAD = `out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export const GPASS = COMMON + `
in vec2 vUv; out vec4 o;
void main() {
  float y = vUv.y * 4.0, s = floor(y); vec2 t = (vec2(vUv.x, y - s) - 0.5 / 64.0) * 64.0 / 63.0 * 2.0 - 1.0, q = sign(t) * t * t * 900.0; float z = s < 0.5 ? 0.0 : s < 1.5 ? 8.0 : s < 2.5 ? 20.0 : 45.0;
  float drop = dot(q, q) / (2.0 * R), hs = z * 0.6 + 4.0; vec3 c = vec3(q, hs - drop - uH), S = vec3(0.0), W = vec3(0.0); vec3 L = vec3(96.0, 80.0, 70.0) * (1.0 + z / 20.0); float r0 = 0.0;
  for (int j = 0; j < 14; j++) { float r1 = 6.0 * pow(1.42, float(j)), r = 0.5 * (r0 + r1); vec3 w = exp(-r / L) * (r1 - r0) * r / (r + 14.0) / 10.0; for (int i = 0; i < 10; i++) { float a = (float(i) + 0.5 * mod(float(j), 2.0)) * 0.6283185; vec2 e = r * vec2(cos(a), sin(a)); float dd = dot(q + e, q + e) / (2.0 * R); S += w * ecl(vec3(q + e, hs - dd - uH)); W += w; } r0 = r1; }
  o = vec4(S / W, 1.0);
}`;
export const TERR_V = `
out vec3 vP; out vec3 vN; out vec2 vUv; out float vE; in float elev; uniform mat3 uRot;
#include <common>
#include <logdepthbuf_pars_vertex>
void main() { vec4 p = modelMatrix * vec4(position, 1.0); vP = p.xyz; vN = normalize(uRot * normal); vUv = uv; vE = elev; gl_Position = projectionMatrix * viewMatrix * p;
#include <logdepthbuf_vertex>
}`;
export const TERR_F = COMMON + `
in vec3 vP; in vec3 vN; in vec2 vUv; in float vE; out vec4 o; uniform sampler2D tMap; uniform float uHas; uniform float uBand; uniform float uTime; uniform float uDetail; uniform float uPxT; uniform vec2 uCam;
#include <logdepthbuf_pars_fragment>
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
#include <logdepthbuf_fragment>
  vec3 a = mix(vec3(0.05, 0.06, 0.05), texture(tMap, vUv).rgb, uHas); a = pow(a, vec3(2.05)); a = mix(vec3(dot(a, vec3(0.3, 0.6, 0.1))), a, 0.82) * 1.25 + 0.006; a = min(a, vec3(0.9)); vec3 N = normalize(vN); float dist = length(vP), h = max(0.0, vE); vec3 V = -vP / dist;
  bool sea = vE <= 0.0005 && a.b >= a.r * 1.05; vec3 up = normalize(vP + vec3(0.0, 0.0, R + uH)); if (sea) N = up;
  if (!sea && dist < 3.0 && uDetail > 0.0) { vec2 q = vP.xy * 1000.0 + uCam; float m = dist * 1000.0 * uPxT * 2.2 / max(0.05, abs(dot(N, V))), n = 0.0, fr = 0.12; vec2 dn = vec2(0.0); for (int i = 0; i < 6; i++) { float w = clamp(1.4 - fr * m, 0.0, 1.0); if (w <= 0.0) break; float k = ns(q * fr); n += (k - 0.5) * w; dn += (vec2(ns(q * fr + 31.7), ns(q * fr + 71.3)) - 0.5) * w; fr *= 2.7; q = mat2(0.8, 0.6, -0.6, 0.8) * q; } a *= clamp(1.0 + n * 1.3, 0.2, 2.4); N = normalize(N + vec3(dn, 0.0) * 0.28); }
  float mu = dot(up, uSun); vec3 F = ecl(vP), E = sunTrans(h, mu) * F; if (uBand > 0.0 && dist < 0.35) { vec2 q = vP.xy * 1000.0; float w = sin(q.x * 9.0 + 3.0 * ns(q * 1.3 + uTime * 0.7) + uTime * 16.0 + ns(q * 0.35) * 6.0); E *= 1.0 + uBand * 0.05 * w * (1.0 - smoothstep(0.02, 0.35, dist)); }
  vec3 G = around(vP, h), sky = texture(tIrr, vec2((clamp((mu + 0.3) / 1.3, 0.0, 1.0) * 63.0 + 0.5) / 64.0, 0.5)).rgb * G;
  vec3 c = a / PI * (E * max(0.0, dot(N, uSun)) + sky * (0.65 + 0.35 * dot(N, up)));
  if (sea) { vec3 H = normalize(V + uSun); float nh = max(dot(N, H), 0.0), fr = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0), al = 0.045, dn = nh * nh * (al - 1.0) + 1.0; c = c * (1.0 - fr) + min(fr, 0.75) * sky / PI * 1.3 + E * (al / (PI * dn * dn)) * (0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0)) * 0.25; }
  o = vec4(c * uExp, 1.0 / (1.0 + dist));
}`;
export const SKY = COMMON + `
in vec2 vUv; out vec4 o; uniform mat4 uInv; uniform sampler2D tTerr; uniform float uSteps; uniform vec2 uRes; uniform float uFrame;
void main() {
  vec4 q = uInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 v = normalize(q.xyz / q.w); float a = texture(tTerr, vUv).a, r = R + uH, b = r * v.z;
  float dT = b * b - r * r + (R + TOP) * (R + TOP), t0 = 0.0; if (dT < 0.0) { o = vec4(0.0, 0.0, 0.0, 1.0); return; } float t1 = -b + sqrt(dT); if (uH > TOP) t0 = max(0.0, -b - sqrt(dT)); float g = b * b - r * r + R * R; if (v.z < 0.0 && g > 0.0) t1 = min(t1, -b - sqrt(g)); if (a > 0.0) t1 = min(t1, 1.0 / a - 1.0);
  float ct = dot(v, uSun), pr = 3.0 / (16.0 * PI) * (1.0 + ct * ct), gg = 0.78, pm = 3.0 / (8.0 * PI) * (1.0 - gg * gg) * (1.0 + ct * ct) / ((2.0 + gg * gg) * pow(1.0 + gg * gg - 2.0 * gg * ct, 1.5));
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); vec3 L = vec3(0.0), T = vec3(1.0); float n = uSteps, len = t1 - t0, pw = uH < 25.0 ? 2.0 : 1.35, s0 = 0.0;
  for (float i = 0.0; i < n; i += 1.0) {
    float s1 = pow((i + 1.0) / n, pw), ds = (s1 - s0) * len, t = t0 + (s0 + (s1 - s0) * mix(0.3, 0.7, jit)) * len; s0 = s1; vec3 p = v * t; float h = max(0.0, hgt(p)); vec3 up = normalize(p + vec3(0.0, 0.0, R + uH)); float mu = dot(up, uSun);
    float dr = exp(-h / 8.0), dm = exp(-h / 1.2), doz = max(0.0, 1.0 - abs(h - 25.0) / 15.0); vec3 sr = BR * dr; float sm = BM * dm; vec3 ex = sr + BME * dm + OZ * doz, st = exp(-ex * ds);
    vec3 S = sunTrans(h, mu) * ecl(p) * (sr * pr + sm * pm) + msc(h, mu) * around(p, h) * (sr + sm); L += T * S * (1.0 - st) / max(ex, vec3(1e-9)); T *= st;
  }
  o = vec4(L * uExp, T.g);
}`;
/* Procedural corona, baked in polar form: x = position angle from solar north, y = log radius. */
const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float ns(vec2 p, float per) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 j = vec2(mod(i.x + 1.0, per), i.y); i.x = mod(i.x, per); return mix(mix(hash(i), hash(j), f.x), mix(hash(i + vec2(0, 1)), hash(j + vec2(0, 1)), f.x), f.y); }
float fb(vec2 p, float per) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * ns(p, per); p = p * 2.0 + vec2(0.0, 17.3); per *= 2.0; a *= 0.5; } return s; }`;
export const CORONA = `precision highp float; in vec2 vUv; out vec4 o; uniform float uSeed; uniform float uAct; uniform vec4 uStr[10];
${NOISE}
void main() {
  float ph = vUv.x * 6.2831853, r = exp(vUv.y * 2.7), e = r - 1.0, sl = abs(cos(ph)), eq = 1.0 - sl; // sl = 1 at the solar poles
  float hole = mix(mix(0.32, 1.0, smoothstep(0.12, 0.62, eq)), 0.88, uAct);
  float K = (2.565 * pow(r, -17.0) + 1.425 * pow(r, -7.0)) * mix(1.0, hole, smoothstep(0.0, 0.25, e)) + 0.05 * pow(r, -2.5);
  float st = 0.0; for (int i = 0; i < 10; i++) { vec4 s = uStr[i]; if (s.w <= 0.0) continue; float d = ph - s.x - s.z * e * 0.12; d = mod(d + 3.14159265, 6.2831853) - 3.14159265; float cusp = 1.1 + 0.5 * s.w, w = mix(s.y, s.y * 0.26, smoothstep(0.0, cusp, e)) * (1.0 + 0.03 * e), g = exp(-pow(abs(d) / w, 2.0) * 1.2), edge = exp(-pow((abs(d) - w * 0.92) / (w * 0.16), 2.0)) * smoothstep(cusp * 1.1, 0.2, e); st += s.w * (g * 0.8 + edge * 0.22) * (0.70 * pow(r, -4.2) + 0.085 * pow(r, -2.2)) * smoothstep(-0.02, 0.12, e);
    float q = length(vec2(d * r, e)); st += s.w * 0.12 * exp(-e * 5.0) * pow(0.5 + 0.5 * sin(q * 46.0 + uSeed), 3.0) * exp(-pow(q / 0.42, 2.0)); }
  float bend = 0.10 * sin(ph * 2.0 + uSeed) * e / (1.0 + e), u = vUv.x + bend * 0.05; float f1 = fb(vec2(u * 48.0, uSeed + e * 0.55), 48.0), f2 = fb(vec2(u * 170.0, uSeed * 2.0 + e * 0.35), 170.0), f3 = ns(vec2(u * 900.0, uSeed * 3.0 + e * 0.5), 900.0);
  float fil = mix(1.0, 0.45 + 1.1 * f1, 0.62) * mix(1.0, 0.4 + 1.2 * f2, 0.6) * mix(1.0, 0.75 + 0.5 * f3, 0.45); float pl = pow(fb(vec2(vUv.x * 120.0, uSeed * 5.0 + e * 0.12), 120.0), 2.0) * smoothstep(0.30, 0.02, eq) * (1.0 - uAct * 0.85);
  o = vec4((K * mix(1.0, fil, smoothstep(0.0, 0.18, e)) + st * mix(1.0, fil, 0.85) + pl * 1.6 * pow(r, -4.5)), 0.0, 0.0, 1.0);
}`;
export const PROM = `precision highp float; in vec2 vUv; out vec4 o; uniform float uSeed; uniform vec4 uPr[12];
${NOISE}
void main() {
  float ph = vUv.x * 6.2831853, z = vUv.y * vUv.y * 0.16, d0 = 0.0;
  for (int i = 0; i < 12; i++) { vec4 p = uPr[i]; if (p.z <= 0.0) continue; float s = mod(ph - p.x + 3.14159265, 6.2831853) - 3.14159265; float w = p.y, H = p.z; if (abs(s) > w * 2.5) continue; vec2 q = vec2(s / w, z / H), k = vec2(s, z) * 60.0 + p.w * 31.0; float wx = fb(k * vec2(1.0, 0.7), 4096.0) - 0.5, wy = fb(k * 0.8 + 7.7, 4096.0) - 0.5; q += vec2(wx, wy) * vec2(0.9, 0.55); float b;
    if (p.w < 0.4) { float rr = length(vec2(q.x, q.y * 0.95)); b = exp(-pow((rr - 0.78) / 0.15, 2.0)) + 0.35 * exp(-pow((rr - 0.45) / 0.12, 2.0)); }        // loop
    else if (p.w < 0.75) b = smoothstep(1.05, 0.55, abs(q.x)) * smoothstep(1.0, 0.35, q.y) * (0.35 + 0.9 * pow(fb(vec2(s * 330.0, z * 45.0 + p.w * 9.0), 4096.0) * 1.5, 3.0));          // hedgerow
    else b = exp(-pow((q.x - 0.45 * q.y * q.y) / (0.22 + 0.5 * q.y * q.y), 2.0)) * smoothstep(1.1, 0.2, q.y);                                   // leaning plume
    float thr = 0.35 + 1.3 * pow(fb(vec2(s, z) * vec2(420.0, 260.0) + vec2(wx, wy) * 9.0 + p.w * 5.0, 4096.0) * 1.45, 2.0); d0 += b * thr * smoothstep(-0.001, 0.002, z); }
  float spic = 0.0055 + 0.0030 * ns(vec2(vUv.x * 2600.0, uSeed), 2600.0) + 0.0022 * ns(vec2(vUv.x * 700.0, uSeed + 3.0), 700.0); float chrom = exp(-pow(z / spic, 2.0));
  o = vec4(d0 * 24.0, chrom * 220.0, 0.0, 1.0);
}`;
export const FINAL = COMMON + `
in vec2 vUv; out vec4 o; uniform mat4 uInv; uniform sampler2D tTerr; uniform sampler2D tSky; uniform sampler2D tCor; uniform sampler2D tProm; uniform sampler2D tLimb; uniform sampler2D tMoon; uniform vec2 uRes; uniform vec2 uSRes;
uniform vec3 uRt; uniform vec3 uUp; uniform vec3 uRefr; uniform vec2 uMoon; uniform vec4 uLun; uniform vec3 uSolN; uniform vec4 uEm[8]; uniform float uEmN; uniform float uFilt; uniform float uPx; uniform vec3 uLv; uniform vec3 uLn; uniform vec3 uLe; uniform float uSkyL; uniform float uSeedT; uniform float uGlare; uniform mat4 uVP; uniform float uOpen;
// share of one light source that clears the terrain
float clear(vec2 e) { vec4 k = uVP * vec4(uSun + uRt * e.x + uUp * e.y / uRefr.x, 0.0); vec2 u = k.xy / k.w * 0.5 + 0.5; if (k.w <= 0.0 || any(lessThan(u, vec2(0.0))) || any(greaterThan(u, vec2(1.0)))) return uOpen; float n = 0.0; vec2 px = max(vec2(1.0), 0.0022 / uPx * vec2(1.0)) / uRes; for (int i = 0; i < 5; i++) { vec2 d = i == 0 ? vec2(0.0) : i == 1 ? vec2(1, 0) : i == 2 ? vec2(-1, 0) : i == 3 ? vec2(0, 1) : vec2(0, -1); n += texture(tTerr, clamp(u + d * px, 0.0, 1.0)).a > 0.0 ? 0.0 : 0.2; } return n; }
// x = right, y = up (true, unrefracted) from the Sun's centre, radians
vec3 srgb(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, vec3(1e-6)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 tone(vec3 c) { float m = max(c.r, max(c.g, c.b)); float t = m * (1.0 + m / 30.0) / (0.72 + m); t = min(t, 1.0); vec3 d = c * (t / max(m, 1e-9)); d = mix(d, vec3(t), 0.10); vec3 k = c + 0.09 * m; k = k * (1.0 + k / 30.0) / (0.72 + k); k = 1.0 - exp(-k * (1.0 + k * k * 1.6)); /* strong light fills red, then green, then blue: orange, yellow, white */ return mix(d, k, smoothstep(0.45, 0.95, t)); }
uniform float uBend[49];
float bend(float o) { // true height above the Sun's centre for an apparent one; rises everywhere (atmo.js bendTable)
  float s = abs(o) / 0.006, x = clamp((sign(o) * log(s + sqrt(s * s + 1.0)) / 4.1 + 1.0) * 24.0, 0.0, 48.0); int i = min(47, int(x)); float g = x - float(i), a = uBend[max(0, i - 1)], b = uBend[i], c = uBend[i + 1], d = uBend[min(48, i + 2)], e = c - b, l = i > 0 ? b - a : e, r = i < 47 ? d - c : e, m0 = min((c - a) * 0.5, 3.0 * min(l, e)), m1 = min((d - b) * 0.5, 3.0 * min(e, r));
  return ((2.0 * g - 3.0) * g * g + 1.0) * b + ((g - 2.0) * g + 1.0) * g * m0 + (3.0 - 2.0 * g) * g * g * c + (g - 1.0) * g * g * m1 + sign(o) * max(0.0, abs(o) - 0.180971);
}
float limbH(float th) { float x = fract(th / 6.2831853) * 3600.0; float i = floor(x), f = x - i; return mix(texelFetch(tLimb, ivec2(int(mod(i, 60.0)), int(floor(i / 60.0))), 0).r, texelFetch(tLimb, ivec2(int(mod(i + 1.0, 60.0)), int(mod(floor((i + 1.0) / 60.0), 60.0))), 0).r, f); }
void main() {
  vec4 q = uInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 v = normalize(q.xyz / q.w); vec4 te = texture(tTerr, vUv); float ta = te.a;
  vec2 g = vUv * uSRes - 0.5, i0 = floor(g), f = g - i0; vec4 S = vec4(0.0); float W = 0.0; for (int k = 0; k < 4; k++) { vec2 d = vec2(float(k & 1), float(k >> 1)), uv = (i0 + d + 0.5) / uSRes; float a = texture(tTerr, uv).a, w = (d.x > 0.5 ? f.x : 1.0 - f.x) * (d.y > 0.5 ? f.y : 1.0 - f.y) * (exp(-abs(log((a + 1e-4) / (ta + 1e-4))) * 5.0) + 1e-3); S += w * texture(tSky, uv); W += w; } S /= W;
  vec3 c; float sky = step(ta, 0.0); vec3 Tm = pow(vec3(S.a), vec3(0.47, 1.0, 2.2)); c = te.rgb * Tm * (1.0 - sky) + S.rgb; float mu = v.z; vec3 cel = vec3(0.0);
  float cs = dot(v, uSun); vec3 Tv = sky > 0.5 ? trans(uH, max(mu, muHor(uH) + 1e-5)) : vec3(0.0); vec3 Ts = sunTrans(uH, uSun.z);
  if (cs > 0.80) {
    vec2 a = vec2(dot(v, uRt), dot(v, uUp)); vec2 p = vec2(a.x, bend(asin(clamp(a.y, -1.0, 1.0)))); float rs = uEcl.x, px = uPx; float r = length(p) / rs; vec2 m = p - uMoon; float mr = length(m), covered = 0.0, gap = 1.0;
    if (sky > 0.5) {
      if (mr < rs * 1.4) { float th = atan(dot(m, uLun.xy), dot(m, uLun.zw)); float lim = uEcl.y * rs * (1.0 + limbH(th) / 1737.4); covered = clamp((lim - mr) / px + 0.5, 0.0, 1.0); gap = clamp((rs - r * rs + mr - lim) / px, 0.0, 1.0); /* width of Sun left showing here, so nothing leaks once the edges meet */ }
      float disc = min(gap, min(clamp((rs - r * rs) / px + 0.5, 0.0, 1.0), 1.0 - covered)); float mm = 1.0 - sqrt(max(0.0, 1.0 - min(r, 1.0) * min(r, 1.0))); vec3 ld = vec3(1.0) - vec3(0.33, 0.44, 0.60) * mm - vec3(0.24, 0.23, 0.17) * mm * mm; float Bs = 1.0 / (PI * rs * rs) * 1.22;
      if (uFilt > 0.5) { cel += disc * ld * vec3(1.0, 0.50, 0.12) * 1.7 * clamp(Ts.g * 1.6, 0.05, 1.0); }
      else {
        float pa = fract(atan(p.x * uSolN.y - p.y * uSolN.x, dot(p, uSolN.xy)) / 6.2831853 + 1.0); vec3 lum = vec3(0.0); float re = max(r, 1.0);
        float co = textureLod(tCor, vec2(pa, clamp(log(re) / 2.7, 0.0, 1.0)), 0.0).r * step(1.0, r) * smoothstep(13.5, 3.5, re); vec4 pr = r >= 1.0 && r < 1.16 ? textureLod(tProm, vec2(pa, sqrt((r - 1.0) / 0.16)), 0.0) : vec4(0.0);
        // corona and prominences: eye-like compression keeps structure from the bright inner ring to the faint streamers, but the sky still drowns what is fainter than it
        float Lc = co * 1e-6 * Bs * (1.0 - covered) * Tv.g, seen = Lc / (Lc + 0.6 * uSkyL + 1.6e-5); float cd = pow(clamp(Lc / (1.6e-6 * Bs), 0.0, 1.0), 0.50) * seen * uGlare; vec3 tint = Tv / max(max(Tv.r, Tv.g), max(Tv.b, 1e-6)); tint = mix(tint, sqrt(tint), 0.35);
        vec3 cc = tint * vec3(1.0, 0.985, 0.97) * cd * 1.55; float Lp = (pr.r + pr.g) * 1e-6 * Bs * (1.0 - covered) * Tv.r; float pd = pow(clamp(Lp / (1.5e-5 * Bs), 0.0, 3.0), 0.55) * (Lp / (Lp + 2.0 * uSkyL + 1e-7)); cc = mix(cc, vec3(1.0, 0.10, 0.24) * tint * 1.15, clamp(pd, 0.0, 1.0) * 0.92);
        cel += cc; // full Sun
        c += disc * ld * Ts * Bs * uExp;
        // earthshine on the Moon's night side, only when the sky is dark enough
        if (covered > 0.0 && r < 1.3) { vec2 mq = vec2(dot(m, uLun.xy), dot(m, uLun.zw)) / (uEcl.y * rs); float zz = sqrt(max(0.0, 1.0 - dot(mq, mq))); vec3 n = uLv * zz + uLe * mq.x + uLn * mq.y; vec2 muv = vec2(atan(n.y, n.x) / 6.2831853 + 0.5, asin(clamp(n.z, -1.0, 1.0)) / PI + 0.5); float al = pow(textureLod(tMoon, muv, 0.0).g, 2.2); float Le = al * 1.1e-5 * Tv.g; cel += covered * vec3(0.85, 0.93, 1.0) * 0.08 * al * Le / (Le + uSkyL * 0.8 + 1e-7); }
      }
    }
    if (uFilt < 0.999) { // glare from every exposed bead or crescent segment
      vec3 gl = vec3(0.0); for (int i = 0; i < 8; i++) { if (float(i) >= uEmN) break; vec2 d = a - vec2(uEm[i].x, uEm[i].y / uRefr.x); float t2 = dot(d, d) * 3282.8, E = uEm[i].z * clear(uEm[i].xy); if (E <= 0.0) continue; float ang2 = atan(d.y, d.x); float rn = 0.5 + 0.17 * (sin(ang2 * 17.0 + 1.3) + sin(ang2 * 29.0 + 2.1 * sin(ang2 * 3.0)) + sin(ang2 * 61.0 + 4.0 + 1.7 * sin(ang2 * 7.0 + 1.0))); float ray = 1.0 + 0.75 * pow(clamp(rn, 0.0, 1.0), 3.0) * exp(-t2 / 90.0); gl += E * (0.55 / (t2 + 0.012) * mix(1.0, ray, 0.12 * smoothstep(0.0, 0.05, t2) + 0.88 * smoothstep(0.08, 1.2, t2)) * 0.09 + 0.004 / (pow(t2, 1.5) + 0.0004) * 0.5 + 0.02 / (t2 + 4.0)) / (1.0 + t2 / 60.0); }
      c += gl * Ts * uExp * mix(0.6, 1.0, sky) * 17.0 * uGlare * pow(smoothstep(0.80, 1.0, cs), 1.5);
    }
  }
  c *= 1.0 - uFilt; vec3 b = tone(c); b = 1.0 - (1.0 - b) * (1.0 - tone(cel)); b = srgb(b); float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5; o = vec4(b + n / 255.0, 1.0);
}`;
export const METER = `precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o; uniform sampler2D tTerr; uniform sampler2D tSky; uniform float uExp;
void main() { vec4 t = texture(tTerr, vUv), s = texture(tSky, vUv); vec3 c = (t.rgb * s.a + s.rgb) / uExp; float l = clamp((log2(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-12)) + 40.0) / 44.0, 0.0, 1.0); float a = floor(l * 255.0) / 255.0; o = vec4(a, (l - a) * 255.0, t.a > 0.0 ? 1.0 : 0.0, 1.0); }`;
export const STAR_V = `in vec2 aS; in vec3 aC; out vec3 vC; out float vA; uniform float uLim; uniform float uScale; uniform sampler2D tTerr;
void main() { vec4 p = projectionMatrix * viewMatrix * vec4(position * 100.0, 1.0); vec2 u = p.xy / p.w * 0.5 + 0.5; float hid = texture(tTerr, u).a > 0.0 || p.w < 0.0 ? 1.0 : 0.0; float d = uLim - aS.x - aS.y; vA = clamp(d * 0.45, 0.0, 1.0) * (1.0 - hid); vC = aC; gl_Position = vA <= 0.0 ? vec4(9.0, 9.0, 9.0, 1.0) : vec4(p.xy, 0.0, p.w); gl_PointSize = uScale * clamp(1.6 + d * 0.55, 1.6, 7.0); }`;
export const STAR_F = `precision highp float; in vec3 vC; in float vA; out vec4 o; uniform sampler2D tTerr; void main() { if (texelFetch(tTerr, ivec2(gl_FragCoord.xy), 0).a > 0.0) discard; float r = length(gl_PointCoord - 0.5) * 2.0; o = vec4(vC * vA * exp(-r * r * 4.5), 1.0); }`;
