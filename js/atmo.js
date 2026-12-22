// Standard atmosphere, refraction by ray tracing, and horizon dip for an observer at any height (km).
const D2R = Math.PI / 180;
export const RE_MEAN = 6371.0088;
// US Standard Atmosphere 1976: base geopotential height (km), temperature (K), lapse (K/km), pressure (hPa)
const L = [[0, 288.15, -6.5, 1013.25], [11, 216.65, 0, 226.32], [20, 216.65, 1, 54.749], [32, 228.65, 2.8, 8.6802], [47, 270.65, 0, 1.1091], [51, 270.65, -2.8, 0.66939], [71, 214.65, -2, 0.039564]];
export function stdAtm(z) {                         // geometric height km -> {T,p,rho}
  const h = Math.max(-0.5, z) * 6356.766 / (6356.766 + Math.max(-0.5, z));
  let i = L.length - 1; while (i > 0 && h < L[i][0]) i--;
  const [hb, Tb, lr, pb] = L[i], T = Math.max(150, Tb + lr * (h - hb));
  const p = lr ? pb * Math.pow(Tb / T, 34.1632 / lr) : pb * Math.exp(-34.1632 * (h - hb) / Tb);
  return { T, p, rho: p * 100 / (287.053 * T) };
}
const N0 = 2.775e-4 / 1.225;                        // refractivity per kg/m3 (550 nm)
const nr = z => z > 90 ? 0 : N0 * stdAtm(z).rho;
export const refractivity = nr;

const NH = 27, NA = 40;                             // heights 0..52 km, angles from the horizon upward
let lut = null, hor = null;
const hAt = i => 52 * (i / (NH - 1)) ** 2;
const iAt = h => Math.sqrt(Math.max(0, Math.min(52, h)) / 52) * (NH - 1);
function trace(h, a) {                              // total bending (rad) for a ray leaving height h at apparent altitude a (rad)
  let r = RE_MEAN + h, bend = 0;
  for (let k = 0; k < 6000; k++) {
    const z = r - RE_MEAN; if (z > 80) break; if (z < -0.02) return NaN;
    const ds = Math.max(0.4, Math.min(6, 0.4 / (Math.abs(Math.sin(a)) + 0.02) * (1 + z / 12)));
    const am = a + ds / 2 * Math.cos(a) / r, rm = r + ds / 2 * Math.sin(a), zm = rm - RE_MEAN;
    const g = (nr(zm + 0.05) - nr(zm - 0.05)) / 0.1, db = -g * Math.cos(am) * ds;
    bend += db; a += ds * Math.cos(am) / rm - db; r += ds * Math.sin(am);
  }
  return bend;
}
function build() {
  if (lut) return; lut = new Float64Array(NH * NA); hor = new Float64Array(NH);
  for (let i = 0; i < NH; i++) {
    const h = hAt(i); hor[i] = -Math.acos(Math.min(1, (1 + nr(0)) * RE_MEAN / ((1 + nr(h)) * (RE_MEAN + h))));
    for (let j = 0; j < NA; j++) {
      let a = hor[i] + (Math.PI / 2 - hor[i]) * (j / (NA - 1)) ** 2.5, b = trace(h, a);
      for (let k = 0; k < 8 && !(b === b); k++) { a += 2e-5; b = trace(h, a); }
      lut[i * NA + j] = b === b ? b : 0;
    }
  }
}
const lerp = (a, b, t) => a + (b - a) * t;
export function horizonApp(h) { build(); const x = iAt(h), i = Math.min(NH - 2, x | 0); return lerp(hor[i], hor[i + 1], x - i); }
export function bending(h, a) {                     // apparent altitude (rad) -> refraction (rad)
  build(); const x = iAt(h), i = Math.min(NH - 2, x | 0), f = x - i, ho = horizonApp(h);
  const y = Math.pow(Math.max(0, (a - ho) / (Math.PI / 2 - ho)), 0.4) * (NA - 1), j = Math.min(NA - 2, y | 0), g = Math.min(1, y - j);
  const v = k => lerp(lut[k * NA + j], lut[k * NA + j + 1], g); return lerp(v(i), v(i + 1), f);
}
export function horizonTrue(h) { const a = horizonApp(h); return a - bending(h, a); }
export function trueToApp(h, t) {                   // true altitude -> apparent
  let a = t; const lo = horizonApp(h);
  for (let k = 0; k < 12; k++) a = lerp(a, t + bending(h, Math.max(lo, a)), 0.8);
  return a;
}
// Refraction shifts which straight ray reaches an observer. Equivalent extra observer height (km) for the unrefracted geometry.
export function liftKm(h, t) {
  const lo = horizonTrue(h); if (t < lo) t = lo; if (t > 0.6) return 0;
  const a = trueToApp(h, t), r = RE_MEAN + h; return Math.max(0, r * ((1 + nr(h)) * Math.cos(a) / Math.cos(t) - 1));
}
export { D2R };
/* How refraction maps the sky around the Sun: apparent height above its centre -> true height above it. Sampled finely at the disc, coarsely out to 10 degrees, always rising, so nothing can appear twice. */
export const BEND_N = 49, BEND_C = .006, BEND_U = 4.1; const bendAt = k => BEND_C * Math.sinh((k / (BEND_N - 1) * 2 - 1) * BEND_U);
export function bendTable(h, alt, out = new Float32Array(BEND_N)) {
  const lo = horizonApp(h), f = a => a - bending(h, Math.max(lo, a)), f0 = f(alt), w = .0012; let last = -9;
  for (let k = 0; k < BEND_N; k++) { const o = bendAt(k), y = (f(alt + o - w) + 2 * f(alt + o) + f(alt + o + w)) / 4 - f0; last = out[k] = Math.max(y, last + 1e-7); }
  const mid = out[(BEND_N - 1) / 2]; for (let k = 0; k < BEND_N; k++) out[k] -= mid; return out;
}
export function bendLook(t, o) { // the same smooth interpolation the shader uses
  const x = Math.max(0, Math.min(BEND_N - 1, (Math.asinh(o / BEND_C) / BEND_U + 1) / 2 * (BEND_N - 1))), i = Math.min(BEND_N - 2, x | 0), g = x - i, a = t[Math.max(0, i - 1)], b = t[i], c = t[i + 1], d = t[Math.min(BEND_N - 1, i + 2)], m0 = Math.min((c - a) / 2, 3 * Math.min(b - a || c - b, c - b)), m1 = Math.min((d - b) / 2, 3 * Math.min(c - b, d - c || c - b));
  return ((2 * g - 3) * g * g + 1) * b + ((g - 2) * g + 1) * g * m0 + (3 - 2 * g) * g * g * c + (g - 1) * g * g * m1 + Math.sign(o) * Math.max(0, Math.abs(o) - BEND_C * Math.sinh(BEND_U));
}
