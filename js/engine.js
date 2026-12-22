// Eclipse engine. Positions come from JPL DE440 polynomials, the lunar edge from LOLA topography.
// Units: km, radians, seconds. T is TT seconds from the eclipse epoch. Frame: true equator and CIO of date.
import { horizonTrue, horizonApp, trueToApp, liftKm, RE_MEAN } from './atmo.js';

export const AU = 149597870.7, R_MOON = 1737.4, A_E = 6378.137, F_E = 1 / 298.257223563;
const AS = Math.PI / 648000, TAU = 2 * Math.PI, D2R = Math.PI / 180, R2D = 180 / Math.PI;
const NTH = 3600, ND = 145;
export const SUN_ARCSEC = 959.95;                   // eclipse-derived photospheric radius at 1 au (Quaglia et al. 2021)
export const OMEGA = TAU * 1.00273781191135448 / 86400;

/* ---------- Delta T ---------- */
const DT0 = 1900, DT = [-2.7, -1.48, -0.08, 1.26, 2.59, 3.92, 5.2, 6.29, 7.68, 9.13, 10.38, 11.64, 13.23, 14.69, 16, 17.19, 18.19, 19.13, 20.14, 20.86, 21.41, 22.06, 22.51, 23.01, 23.46, 23.63, 23.95, 24.39, 24.34, 24.1, 24.02, 23.98, 23.89, 23.93, 23.88, 23.91, 23.76, 23.91, 23.96, 24.04, 24.35, 24.82, 25.3, 25.77, 26.27, 26.76, 27.27, 27.77, 28.25, 28.7, 29.15, 29.57, 29.97, 30.36, 30.72, 31.07, 31.349, 31.677, 32.166, 32.671, 33.15, 33.584, 33.992, 34.466, 35.03, 35.738, 36.546, 37.429, 38.291, 39.204, 40.182, 41.17, 42.227, 43.373, 44.4841, 45.4761, 46.4567, 47.5214, 48.5344, 49.5861, 50.5387, 51.3808, 52.1668, 52.9565, 53.7882, 54.3427, 54.8713, 55.3222, 55.8197, 56.3, 56.8553, 57.5653, 58.3092, 59.1218, 59.9845, 60.7853, 61.6287, 62.295, 62.9659, 63.4673, 63.8285, 64.0908, 64.2998, 64.4734, 64.5736, 64.6876, 64.8452, 65.1464, 65.4573, 65.7768, 66.0699, 66.3246, 66.603, 66.9069, 67.281, 67.6439, 68.1024, 68.5927, 68.9676, 69.2202, 69.3612, 69.3594, 69.2945, 69.2039, 69.1752, 69.1377, 69.1099, 69.25, 69.45, 69.72, 70.04, 70.36, 70.65, 71.0];
const Y_END = DT0 + DT.length - 1, R_END = 0.35, TAU_LOD = 50, OBS_END = 2026.97;
// After the IERS prediction window the clock drift relaxes, over about 50 years, to the long-term tidal trend (Stephenson et al. 2016).
export function deltaT(y) {
  if (y <= DT0) return DT[0];
  if (y < Y_END) { const i = Math.floor(y - DT0), f = y - DT0 - i; return DT[i] + (DT[i + 1] - DT[i]) * f; }
  const q = x => 32.5 * ((x - 1825) / 100) ** 2, d = y - Y_END, r0 = 0.0065 * (Y_END - 1825);
  return DT[DT.length - 1] + q(y) - q(Y_END) + (R_END - r0) * TAU_LOD * (1 - Math.exp(-d / TAU_LOD));
}
export function sigmaDeltaT(y) {                    // 1-sigma (s); Huber (2006) random-walk length-of-day model
  if (y < 1955) return 0.05 + (1955 - y) * 0.004;
  if (y <= OBS_END) return 0.003;
  const n = y - OBS_END; return 0.02 + 365.25 * n * Math.sqrt(n * 0.058 / 3 * (1 + n / 2500)) / 1000;
}
const LEAPS = [[2017, 37], [2015.5, 36], [2012.5, 35], [2009, 34], [2006, 33], [1999, 32], [1997.5, 31], [1996, 30], [1994.5, 29], [1993.5, 28], [1992.5, 27], [1991, 26], [1990, 25], [1988, 24], [1985.5, 23], [1983.5, 22], [1982.5, 21], [1981.5, 20], [1980, 19], [1979, 18], [1978, 17], [1977, 16], [1976, 15], [1975, 14], [1974, 13], [1973, 12], [1972.5, 11], [1972, 10]];
export function ttMinusUtc(y, dT) {                 // leap seconds where they exist, otherwise UT1
  if (y >= 2035 || y < 1972) return dT; for (const [a, n] of LEAPS) if (y >= a) return n + 32.184; return dT;
}
export const jdToMs = jd => (jd - 2440587.5) * 86400000;
export const jdYear = jd => 2000 + (jd - 2451544.5) / 365.2425;

/* ---------- small vector helpers ---------- */
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], unit = a => mul(a, 1 / len(a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const vec = { dot, len, sub, add, mul, unit, cross };

export function geo2ecef(lat, lon, h) {             // degrees, km
  const s = Math.sin(lat * D2R), c = Math.cos(lat * D2R), e2 = F_E * (2 - F_E), N = A_E / Math.sqrt(1 - e2 * s * s);
  return [(N + h) * c * Math.cos(lon * D2R), (N + h) * c * Math.sin(lon * D2R), (N * (1 - e2) + h) * s];
}
export function ecef2geo(p) {
  const e2 = F_E * (2 - F_E), r = Math.hypot(p[0], p[1]); let la = Math.atan2(p[2], r * (1 - e2)), h = 0;
  for (let i = 0; i < 4; i++) { const s = Math.sin(la), N = A_E / Math.sqrt(1 - e2 * s * s); h = r > 1 ? r / Math.cos(la) - N : Math.abs(p[2]) - N * (1 - e2); la = Math.atan2(p[2], r * (1 - e2 * N / (N + h))); }
  return { lat: la * R2D, lon: Math.atan2(p[1], p[0]) * R2D, h };
}
export const wrapLon = l => ((l + 540) % 360 + 360) % 360 - 180;
const upAt = (lat, lon) => [Math.cos(lat * D2R) * Math.cos(lon * D2R), Math.cos(lat * D2R) * Math.sin(lon * D2R), Math.sin(lat * D2R)];

/* ---------- limb-darkened light of a partly covered Sun ---------- */
// LD at 450/550/650 nm; returns the RGB fraction of sunlight left. x = separation / rs, k = rm / rs.
const U = [[0.33, 0.24], [0.44, 0.23], [0.60, 0.17]];
export function sunFraction(x, k) {
  if (x >= 1 + k) return [1, 1, 1]; if (k >= 1 && x <= k - 1) return [0, 0, 0];
  const n = 48, out = [0, 0, 0]; let t0 = 0, t1 = 0, t2 = 0;
  const lo = 0;
  for (let i = 0; i < n; i++) {                     // rings, denser at the limb where the last light is
    const q = (i + .5) / n, r = lo + (1 - lo) * (1 - (1 - q) * (1 - q)), dr = 2 * (1 - q) / n;
    let f; if (r <= k - x) f = 0; else if (r >= x + k || r <= x - k) f = 1;
    else f = 1 - Math.acos(Math.max(-1, Math.min(1, (r * r + x * x - k * k) / (2 * r * x || 1e-9)))) / Math.PI;
    const m = 1 - Math.sqrt(Math.max(0, 1 - r * r)), w = r * dr;
    const a = w * (1 - U[0][0] * m - U[0][1] * m * m), b = w * (1 - U[1][0] * m - U[1][1] * m * m), c = w * (1 - U[2][0] * m - U[2][1] * m * m);
    t0 += a; t1 += b; t2 += c; out[0] += a * f; out[1] += b * f; out[2] += c * f;
  }
  return [out[0] / t0, out[1] / t1, out[2] / t2];
}
export function obscuration(d, rs, rm) {            // fraction of the disc area covered
  if (d >= rs + rm) return 0; if (d <= Math.abs(rs - rm)) return rm >= rs ? 1 : (rm / rs) ** 2;
  const a = Math.acos((d * d + rs * rs - rm * rm) / (2 * d * rs)), b = Math.acos((d * d + rm * rm - rs * rs) / (2 * d * rm));
  return (rs * rs * (a - Math.sin(2 * a) / 2) + rm * rm * (b - Math.sin(2 * b) / 2)) / (Math.PI * rs * rs);
}

/* ---------- data ---------- */
export class Data {
  constructor(ephBuf, meta, limbBuf) { this.e = new Float64Array(ephBuf); this.meta = meta; this.limb = new Int16Array(limbBuf); }
  eclipse(i, opt) { return new Eclipse(this, i, opt); }
}
export class Eclipse {
  constructor(data, i, opt = {}) {
    this.data = data; this.i = i; this.jd0 = data.meta.t0[i]; this.H = data.meta.halfDays * 86400;
    this.c = data.e.subarray(i * data.meta.stride, (i + 1) * data.meta.stride);
    this.year = jdYear(this.jd0); this.dT = opt.dT ?? deltaT(this.year); this.sigma = sigmaDeltaT(this.year);
    this.sunR = Math.sin((opt.sunArcsec ?? SUN_ARCSEC) * AS) * AU; this.moonR = opt.moonR ?? R_MOON; this.useLimb = opt.limb ?? true;
    this.utcOff = ttMinusUtc(this.year, this.dT);
  }
  ms(T) { return jdToMs(this.jd0) + (T - this.utcOff) * 1000; }                 // TT offset -> UTC milliseconds
  fromMs(ms) { return (ms - jdToMs(this.jd0)) / 1000 + this.utcOff; }
  poly(k, n, x) { const c = this.c; let v = 0; for (let j = n - 1; j >= 0; j--) v = v * x + c[k + j]; return v; }
  sun(T) { const x = T / this.H, n = 10; return [this.poly(0, n, x), this.poly(n, n, x), this.poly(2 * n, n, x)]; }
  moon(T) { const x = T / this.H, n = 10; return [this.poly(30, n, x), this.poly(40, n, x), this.poly(50, n, x)]; }
  moonRot(T) { const x = T / this.H, q = new Array(9); for (let j = 0; j < 9; j++) q[j] = this.poly(60 + 4 * j, 4, x); return q; }
  era(T) { const u = this.jd0 - 2451545 + (T - this.dT) / 86400; return TAU * ((0.7790572732640 + 0.00273781191135448 * u + (u % 1)) % 1); }
  toCirs(p, T) { const t = this.era(T), c = Math.cos(t), s = Math.sin(t); return [c * p[0] - s * p[1], s * p[0] + c * p[1], p[2]]; }
  toEcef(p, T) { const t = this.era(T), c = Math.cos(t), s = Math.sin(t); return [c * p[0] + s * p[1], -s * p[0] + c * p[1], p[2]]; }

  /* Everything seen by one observer at one moment. lift adds the refraction-equivalent height. */
  view(T, lat, lon, h) {
    const up = this.toCirs(upAt(lat, lon), T); let S = this.sun(T), M = this.moon(T);
    let o = this.toCirs(geo2ecef(lat, lon, h), T);
    let s = sub(S, o); const alt0 = Math.asin(dot(s, up) / len(s)); const lf = alt0 < 0.6 ? liftKm(h, alt0) : 0;
    if (lf) { o = add(o, up, lf); s = sub(S, o); }
    const m = sub(M, o), ds = len(s), dm = len(m), su = mul(s, 1 / ds), mu = mul(m, 1 / dm);
    return { s, m, ds, dm, su, mu, up, o, sep: Math.asin(Math.min(1, len(cross(su, mu)))), rs: Math.asin(this.sunR / ds), rm: Math.asin(this.moonR / dm), alt: Math.asin(Math.max(-1, Math.min(1, dot(su, up)))) };
  }
  altaz(u, lat, lon, T) {                           // unit vector (CIRS) -> true alt, az (rad)
    const e = this.toEcef(u, T), la = lat * D2R, lo = lon * D2R, sl = Math.sin(la), cl = Math.cos(la), so = Math.sin(lo), co = Math.cos(lo);
    const E = -so * e[0] + co * e[1], N = -sl * co * e[0] - sl * so * e[1] + cl * e[2], Z = cl * co * e[0] + cl * so * e[1] + sl * e[2];
    return { alt: Math.asin(Math.max(-1, Math.min(1, Z))), az: (Math.atan2(E, N) + TAU) % TAU };
  }
  /* Lunar edge profile seen along direction mu (observer to Moon). Returns heights in km above the reference sphere and the sky axes. */
  limbProfile(T, mu, dm, n = NTH, stepD = 0.25) {
    const q = this.moonRot(T), v = [-(q[0] * mu[0] + q[1] * mu[1] + q[2] * mu[2]), -(q[3] * mu[0] + q[4] * mu[1] + q[5] * mu[2]), -(q[6] * mu[0] + q[7] * mu[1] + q[8] * mu[2])];
    let no = [-v[2] * v[0], -v[2] * v[1], 1 - v[2] * v[2]]; no = unit(no); const e = cross(no, v);
    const back = w => [q[0] * w[0] + q[3] * w[1] + q[6] * w[2], q[1] * w[0] + q[4] * w[1] + q[7] * w[2], q[2] * w[0] + q[5] * w[1] + q[8] * w[2]];
    const prof = new Float32Array(n), L = this.data.limb;
    if (this.useLimb) {
      const ns = Math.round(6 / stepD), cd = [], sd = [];
      for (let k = -ns; k <= ns; k++) { const d = k * stepD * D2R + R_MOON / dm; cd.push(Math.cos(d)); sd.push(Math.sin(d)); }
      for (let i = 0; i < n; i++) {
        const t = TAU * i / n, c = Math.cos(t), s = Math.sin(t), rx = c * no[0] + s * e[0], ry = c * no[1] + s * e[1], rz = c * no[2] + s * e[2]; let best = -1e9;
        for (let k = 0; k < cd.length; k++) {
          const px = cd[k] * rx + sd[k] * v[0], py = cd[k] * ry + sd[k] * v[1], pz = cd[k] * rz + sd[k] * v[2];
          let a = Math.atan2(py, pz) * R2D * 10; if (a < 0) a += NTH; let b = Math.asin(Math.max(-1, Math.min(1, px))) * R2D * 4 + 72; b = b < 0 ? 0 : b > ND - 1.001 ? ND - 1.001 : b;
          const i0 = a | 0, fa = a - i0, j0 = b | 0, fb = b - j0, r0 = (i0 % NTH) * ND + j0, r1 = ((i0 + 1) % NTH) * ND + j0;
          const h = ((L[r0] * (1 - fb) + L[r0 + 1] * fb) * (1 - fa) + (L[r1] * (1 - fb) + L[r1 + 1] * fb) * fa) * 0.0005;
          const R = R_MOON + h, x = R * cd[k] * (1 + R * sd[k] / dm); if (x > best) best = x;
        }
        prof[i] = best - R_MOON * Math.sqrt(1 + (R_MOON / dm) ** 2);
      }
    } else prof.fill(this.moonR - R_MOON);
    return { prof, n, north: back(no), east: back(e), v };
  }
  /* >0 when the Sun is entirely covered (total) or the Moon entirely inside the Sun (annular). Radians. */
  margins(w, P) {
    const ox = dot(w.su, P.east) - dot(w.mu, P.east), oy = dot(w.su, P.north) - dot(w.mu, P.north), rs = w.rs, base = Math.asin(R_MOON / w.dm), k = 1 / w.dm, n = P.n, st = P.cs || (P.cs = trig(n)); let tot = 1e9, ann = 1e9;
    const d2 = ox * ox + oy * oy, g = rs * rs - d2;
    for (let i = 0; i < n; i++) {
      const p = ox * st[2 * i + 1] + oy * st[2 * i], q = g + p * p, e = q > 0 ? p + Math.sqrt(q) : -1e3, m = base + P.prof[i] * k - e; if (m < tot) tot = m; if (-m < ann) ann = -m;
    }
    return { tot, ann };
  }

  /* Full local circumstances. h in km. */
  local(lat, lon, h = 0, opt = {}) {
    const V = T => this.view(T, lat, lon, h), lim = this.H * 0.98; let a = -lim, b = lim;
    let best = 0, bs = 9; for (let T = a; T <= b; T += 600) { const s = V(T).sep; if (s < bs) { bs = s; best = T; } }
    a = best - 600; b = best + 600; const gr = 0.381966;
    for (let i = 0; i < 34; i++) { const x = a + gr * (b - a), y = b - gr * (b - a); if (V(x).sep < V(y).sep) b = y; else a = x; }
    const Tm = (a + b) / 2, w = V(Tm), hz = horizonTrue(h), res = { T: Tm, lat, lon, h, hz };
    const ext = w.rs + w.rm; res.mag = Math.max(0, (ext - w.sep) / (2 * w.rs)); res.obsc = obscuration(w.sep, w.rs, w.rm); res.ratio = w.rm / w.rs; res.kind = 'none'; res.maxAltTrue = w.alt; Object.assign(res, { sep: w.sep });
    if (w.sep >= ext) return res;
    const root = (f, x, y) => { let fx = f(x); for (let i = 0; i < 40; i++) { const m = (x + y) / 2, fm = f(m); if ((fm > 0) === (fx > 0)) { x = m; fx = fm; } else y = m; if (y - x < 0.004 && x - y < 0.004) break; } return (x + y) / 2; };
    const pf = T => { const z = V(T); return z.rs + z.rm - z.sep; };
    const out = dir => { let T = Tm; while (Math.abs(T) < lim && pf(T) > 0) T += dir * 600; return Math.abs(T) >= lim ? T : root(pf, T - dir * 600, T); };
    res.kind = 'partial'; res.C1 = out(-1); res.C4 = out(1);
    if (Math.abs(w.rs - w.rm) + 0.0001 > w.sep && !opt.quick) {                     // near-central: use the real lunar edge
      const P = opt.profile || this.limbProfile(Tm, w.mu, w.dm); res.profile = P;
      const total = w.rm > w.rs * 0.9995, key = total ? 'tot' : 'ann';
      let mf = T => this.margins(V(T), P)[key], kind = total ? 'total' : 'annular';
      const peak = f => { let bT = Tm, bm = -9; for (let d = -40; d <= 40; d += 4) { const m = f(Tm + d); if (m > bm) { bm = m; bT = Tm + d; } } let x = bT - 4, y = bT + 4; for (let i = 0; i < 16; i++) { const p = x + gr * (y - x), q = y - gr * (y - x); if (f(p) > f(q)) y = q; else x = p; } bT = (x + y) / 2; return [bT, f(bT)]; };
      let [bT, bm] = peak(mf);
      if (bm <= 0 && Math.abs(w.rm / w.rs - 1) < 0.004) { const k2 = total ? 'ann' : 'tot', g = T => this.margins(V(T), P)[k2], r = peak(g); if (r[1] > 0) { mf = g; bT = r[0]; bm = r[1]; kind = total ? 'annular' : 'total'; } }
      res.margin = bm / AS; res.edgeKind = kind;
      if (bm > 0) {
        res.kind = kind; const go = dir => { let T = bT, s = 8; while (mf(T) > 0 && Math.abs(T - bT) < 1200) T += dir * s; return root(mf, T - dir * s, T); };
        res.C2 = go(-1); res.C3 = go(1); res.dur = res.C3 - res.C2; res.Tc = bT; res.obsc = kind === 'total' ? 1 : (w.rm / w.rs) ** 2;
        const f2 = T => { const z = V(T); return Math.abs(z.rs - z.rm) - z.sep; }; if (f2(Tm) > 0) { const g2 = d => { let T = Tm; while (f2(T) > 0 && Math.abs(T - Tm) < 1200) T += d * 8; return root(f2, T - d * 8, T); }; res.smooth = [g2(-1), g2(1)]; }
        res.real = res.dur; if (res.smooth) res.dur = res.smooth[1] - res.smooth[0]; // published lengths use a perfectly round Moon; `real` keeps the length with its mountains, which C2 and C3 follow
      }
    }
    const pos = T => { const z = V(T), A = this.altaz(z.su, lat, lon, T); return { T, alt: A.alt * R2D, az: A.az * R2D, app: trueToApp(h, A.alt) * R2D, up: A.alt > hz }; };
    res.at = {}; for (const k of ['C1', 'C2', 'T', 'C3', 'C4']) if (res[k] !== undefined) res.at[k === 'T' ? 'Max' : k] = pos(res[k]);
    res.visible = Object.values(res.at).some(p => p.up); res.maxUp = res.at.Max.up; res.centralUp = res.dur > 0 && (pos((res.C2 + res.C3) / 2).up || res.at.C2.up || res.at.C3.up);
    if (res.dur > 0) {                              // the part of the central phase that is above the horizon
      const u2 = res.at.C2.up, u3 = res.at.C3.up, hzf = T => pos(T).alt * D2R - hz; res.durSeen = u2 && u3 ? res.dur : u2 || u3 ? (() => { const c = root(hzf, res.C2, res.C3); return Math.min(res.dur, u2 ? c - res.C2 : res.C3 - c); })() : 0;
    }
    // sunrise and sunset inside the event
    let pa = pos(res.C1).up; for (let T = res.C1 + 120; T <= res.C4 + 120; T += 120) { const u = pos(T).up; if (u !== pa) { const c = root(t => pos(t).alt * D2R - hz, T - 120, T); if (u) res.sunrise = c; else res.sunset = c; } pa = u; }
    return res;
  }

  /* ---------- shadow geometry ---------- */
  axisAt(T) { const S = this.sun(T), M = this.moon(T), g = sub(S, M), G = len(g), a = mul(g, 1 / G), L0 = dot(M, a); return { S, M, a, G, L0, q: sub(M, mul(a, L0)) }; }
  // Intersect the line p + a*t with the ellipsoid raised by h. Returns [towards the Sun, away from it] or null.
  hit(p, a, h) {
    const A = A_E + h, B = A_E * (1 - F_E) + h, k = A / B, P = [p[0], p[1], p[2] * k], D = [a[0], a[1], a[2] * k], dd = dot(D, D), b = dot(P, D), c = dot(P, P) - A * A, q = b * b - dd * c;
    if (q < 0) return null; const r = Math.sqrt(q); return [(-b + r) / dd, (-b - r) / dd];
  }
  /* Umbra (or antumbra) outline as a radial function about a centre, at two distances from the Moon. */
  outline(T, nphi = 120, prof, forceKind) {
    const X = this.axisAt(T), { a, G, L0 } = X, NT = 900;
    let Lg = L0; const c0 = this.hit(X.q, a, 0); if (c0) Lg = L0 - c0[0];
    const P = prof || this.limbProfile(T, a, Lg, 1800, 0.25), rs = L => this.sunR / (G + L), rmm = R_MOON / Lg;
    const total = forceKind ? forceKind === 'total' : rmm >= rs(Lg);
    const st = trig(NT), g = P.n / NT;
    const solve = L => {
      const rS = Math.asin(rs(L)), base = Math.asin(R_MOON / L), w = new Float64Array(NT), nx = new Float64Array(NT), ny = new Float64Array(NT), sg = total ? 1 : -1;
      for (let i = 0; i < NT; i++) {
        let r = total ? 1e9 : -1e9, at = i * g; for (let j = 0; j < g; j++) { const x = P.prof[i * g + j]; if (total ? x < r : x > r) { r = x; at = i * g + j; } }
        const t = TAU * at / P.n, R = base + r / L; w[i] = sg * (R * R - rS * rS) / (2 * R); nx[i] = sg * Math.sin(t); ny[i] = sg * Math.cos(t);
      }
      let cx = 0, cy = 0; const m0 = (x, y) => { let m = 1e9, k = 0; const d2 = (x * x + y * y) / (2 * base) * sg; for (let i = 0; i < NT; i++) { const q = w[i] + d2 - nx[i] * x - ny[i] * y; if (q < m) { m = q; k = i; } } return [m, k]; };
      let [m, k] = m0(0, 0); if (m < 2e-6) { let s = 4e-5; for (let it = 0; it < 90; it++) { const X1 = cx - nx[k] * s, Y1 = cy - ny[k] * s, r = m0(X1, Y1); if (r[0] > m) { cx = X1; cy = Y1; m = r[0]; k = r[1]; } else s *= 0.7; if (s < 1e-8) break; } }
      if (m <= 0) return null; const R = new Float64Array(nphi), conv = L * (G + L) / G;
      const rad = ph => {
        const ux = Math.sin(ph), uy = Math.cos(ph), Aq = sg / (2 * base), cu = 2 * Aq * (cx * ux + cy * uy), cc = Aq * (cx * cx + cy * cy); let r = 1;
        for (let i = 0; i < NT; i++) { const nd = nx[i] * ux + ny[i] * uy; if (nd < 0.02) continue; const C = w[i] - nx[i] * cx - ny[i] * cy + cc, B = nd - cu, D = B * B - 4 * Aq * C; if (D <= 0) continue; const q = 2 * C / (B + Math.sqrt(D)); if (q < r) r = q; }
        return Math.max(0, r) * conv;
      };
      for (let f = 0; f < nphi; f++) R[f] = rad(TAU * f / nphi);
      return { rad, R, cx: cx * conv, cy: cy * conv, L };
    };
    let L1 = Lg, L2 = c0 ? Lg + 3000 : Lg + 1500, s1 = solve(L1), s2 = solve(L2); if (!s1) return { X, none: true, total }; if (!s2) s2 = s1;
    return { X, s1, s2, total, nphi, east: P.east, north: P.north, P };
  }
  /* Offset from the axis (km, CIRS) of outline point f at distance L from the Moon. */
  offs(O, ux, uy, L, R1, R2) {
    const t = O.s2 === O.s1 ? 0 : (L - O.s1.L) / (O.s2.L - O.s1.L), r = Math.max(0, R1 + (R2 - R1) * t), x = O.s1.cx + (O.s2.cx - O.s1.cx) * t + ux * r, y = O.s1.cy + (O.s2.cy - O.s1.cy) * t + uy * r;
    return [O.east[0] * x + O.north[0] * y, O.east[1] * x + O.north[1] * y, O.east[2] * x + O.north[2] * y];
  }
  /* Put a shadow-edge direction on the surface at height h (km). br 0 = first crossing, 1 = far crossing seen below the horizontal. */
  ground(O, T, ux, uy, R1, R2, h, br = 0, terrain) {
    const { a, M } = O.X; let L = O.s1.L, hh = h, out = null;
    for (let it = 0; it < (terrain ? 9 : 5); it++) {
      const p = add(M, this.offs(O, ux, uy, L, R1, R2)), p0 = sub(p, mul(a, dot(p, a))), r = this.hit(p0, a, hh); if (!r) return null;
      const t = r[br], q = add(p0, a, t); L = dot(M, a) - t; const g = ecef2geo(this.toEcef(q, T)), up = this.toCirs(upAt(g.lat, g.lon), T), alt = Math.asin(dot(up, a)); out = { lat: g.lat, lon: g.lon, alt, q };
      const h0 = terrain ? h + (terrain(g.lat, g.lon) - h) * (it < 5 ? 1 : 0.6) : h; hh = h0 + liftKm(h0, alt); out.h = h0;
    }
    if (br === 1 && out.alt < horizonTrue(h)) return null; return out;
  }
  axisPoint(T, h, br = 0) {
    const X = this.axisAt(T); let hh = h, out = null;
    for (let i = 0; i < 4; i++) { const r = this.hit(X.q, X.a, hh); if (!r) return null; const q = add(X.q, X.a, r[br]), g = ecef2geo(this.toEcef(q, T)), up = this.toCirs(upAt(g.lat, g.lon), T), alt = Math.asin(dot(up, X.a)); out = { lat: g.lat, lon: g.lon, alt, q, L: X.L0 - r[br] }; hh = h + liftKm(h, alt); }
    if (br === 1 && out.alt < horizonTrue(h)) return null; return out;
  }
  gammaMin() { const f = T => len(this.axisAt(T).q); let a = -7200, b = 7200; for (let i = 0; i < 50; i++) { const x = a + (b - a) / 3, y = b - (b - a) / 3; if (f(x) < f(y)) b = y; else a = x; } const T = (a + b) / 2, X = this.axisAt(T); return { T, gamma: len(X.q) / A_E * Math.sign(X.q[2]), X }; }

  /* Radius of the shadow (km) at distance L where a fraction of the Sun's diameter is covered (mag 0 = penumbra edge). */
  magRadius(L, G, mag) { const rs = this.sunR / (G + L), rm = this.moonR / L; return (rs + rm - 2 * rs * mag) * L * (G + L) / G; }

  /* ---------- the path ---------- */
  path(h = 0, opt = {}) {
    const g = this.gammaMin(), out = { h, branches: [], T0: g.T, gamma: g.gamma, dT: this.dT, sigma: this.sigma }, step = opt.step || 24, terrain = opt.terrain;
    // time span in which the shadow can touch the surface
    const reach = T => { const X = this.axisAt(T), L = X.L0, r = Math.abs(this.magRadius(L, X.G, 1)); return len(X.q) < A_E + h + r + 40; };
    let ta = g.T, tb = g.T; if (!reach(g.T)) return out; while (reach(ta) && ta > -this.H) ta -= 60; while (reach(tb) && tb < this.H) tb += 60;
    // time samples: fine at both ends, where the shadow races along the horizon
    const base = opt.times || []; if (!opt.times) { const span = tb - ta; let T = ta; while (T <= tb) { base.push(T); const d = Math.min(T - ta, tb - T) - 60; T += d < 120 ? 4 : d < 400 ? 8 : Math.min(step, span / 40); } }
    let P = null, Pk = 0; const outs = [];
    for (let i = 0; i < base.length; i++) { const T = base[i]; if (!P || T - Pk > 90) { const X = this.axisAt(T), c = this.hit(X.q, X.a, h); P = this.limbProfile(T, X.a, X.L0 - (c ? c[0] : 0), 1800, 0.25); Pk = T; } outs.push(this.outline(T, opt.nphi || 120, P)); }
    for (let br = 0; br < 2; br++) {
      const rows = [];
      for (let i = 0; i < base.length; i++) {
        const T = base[i], O = outs[i], c = this.axisPoint(T, h, br), row = { T, c, total: O.total }; rows.push(row); if (O.none) continue;
        // which outline directions form the edge of the path: normal perpendicular to the motion over the ground
        const O2 = outs[i ? i - 1 : 1], X2 = O2.X, dt = T - base[i ? i - 1 : 1], vs = mul(sub(O.X.q, X2.q), 1 / dt), e = O.east, n = O.north; row.O = O;
        const lim = sgn => {
          let qpt = c ? c.q : O.X.q, r = null;
          for (let k = 0; k < 2; k++) {
            const vo = [-OMEGA * qpt[1], OMEGA * qpt[0], 0], v = sub(vs, vo), vx = dot(v, e), vy = dot(v, n), m = Math.hypot(vx, vy) || 1, ux = -vy / m * sgn, uy = vx / m * sgn; let bf = 0, bv = -1e9;
            for (let f = 0; f < O.nphi; f++) { const ph = TAU * f / O.nphi, x = O.s1.R[f] * (Math.sin(ph) * ux + Math.cos(ph) * uy); if (x > bv) { bv = x; bf = f; } }
            let ph = TAU * bf / O.nphi, r1 = O.s1.R[bf], r2 = O.s2.R[bf];
            if (k) { const p0 = ph; bv = -1e9; for (let j = -10; j <= 10; j++) { const q = p0 + j * TAU / O.nphi / 10, R = O.s1.rad(q), x = R * (Math.sin(q) * ux + Math.cos(q) * uy); if (x > bv) { bv = x; ph = q; r1 = R; } } r2 = O.s2.rad(ph); }
            r = this.ground(O, T, Math.sin(ph), Math.cos(ph), r1, r2, h, br, terrain); if (!r) return null; qpt = r.q;
          } return r;
        };
        row.A = lim(1); row.B = lim(-1);
        if (opt.outlines !== false && (!row.A || !row.B || (opt.keepOutlines && i % opt.keepOutlines === 0))) row.poly = this.outlinePoly(O, T, h, br);
      }
      if (rows.some(r => r.c || r.A || r.B || (r.poly && r.poly.length > 2))) out.branches.push(rows);
    }
    return out;
  }
  outlinePoly(O, T, h, br = 0, terrain) {
    if (O.none) return null; const n = O.nphi, pts = [], ok = [], G = (x, r1, r2) => this.ground(O, T, Math.sin(x), Math.cos(x), r1, r2, h, br, terrain);
    for (let f = 0; f < n; f++) { const p = G(TAU * f / n, O.s1.R[f], O.s2.R[f]); pts.push(p); ok.push(!!p); }
    if (!ok.some(Boolean)) return null; const res = [];
    for (let f = 0; f < n; f++) {
      const g = (f + 1) % n; if (ok[f]) res.push([pts[f].lon, pts[f].lat]);
      if (ok[f] !== ok[g]) {                         // walk the edge to the horizon
        let lo = ok[f] ? 0 : 1, hi = 1 - lo, b = null; for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2, p = G(TAU * (f + m) / n, O.s1.R[f] * (1 - m) + O.s1.R[g] * m, O.s2.R[f] * (1 - m) + O.s2.R[g] * m); if (p) { b = p; lo = m; } else hi = m; } if (b) res.push([b.lon, b.lat]);
      }
    }
    return res.length > 2 ? res : null;
  }
  /* Longest central eclipse and the greatest-eclipse point at height h. */
  best(h = 0) {
    const g = this.gammaMin(), c = this.axisPoint(g.T, h); if (!c) return null; const ge = this.local(c.lat, c.lon, h); let bd = -1, bT = g.T;
    for (let d = -5400; d <= 5400; d += 450) { const p = this.axisPoint(g.T + d, h); if (!p) continue; const l = this.local(p.lat, p.lon, h); if (l.dur > bd) { bd = l.dur; bT = g.T + d; } }
    const f = T => { const p = this.axisPoint(T, h); return p ? (this.local(p.lat, p.lon, h).dur || 0) : 0; };
    let a = bT - 450, b = bT + 450; for (let i = 0; i < 9; i++) { const x = a + (b - a) / 3, y = b - (b - a) / 3; if (f(x) > f(y)) b = y; else a = x; }
    const p = this.axisPoint((a + b) / 2, h) || c; return { ge, gd: this.local(p.lat, p.lon, h) };
  }
  /* Rings of equal eclipse magnitude around the axis, on the sunlit side only. */
  ring(T, mag, h = 0, n = 144) {
    const X = this.axisAt(T), e = unit(cross(X.a, [0, 0, 1])), k = cross(X.a, e), res = []; let run = [];
    for (let i = 0; i <= n; i++) {
      const t = TAU * i / n, u = add(mul(e, Math.cos(t)), k, Math.sin(t)); let L = X.L0, r = null; for (let j = 0; j < 3; j++) { const R = this.magRadius(L, X.G, mag); r = this.hit(add(X.q, u, R), X.a, h); if (!r) break; L = X.L0 - r[0]; }
      if (r) { const g = ecef2geo(this.toEcef(add(add(X.q, u, this.magRadius(L, X.G, mag)), X.a, r[0]), T)); run.push([g.lon, g.lat]); } else if (run.length) { res.push(run); run = []; }
    }
    if (run.length > 1) res.push(run); return res;
  }
}
const TR = {}; function trig(n) { if (!TR[n]) { const t = TR[n] = new Float64Array(2 * n); for (let i = 0; i < n; i++) { t[2 * i] = Math.cos(TAU * i / n); t[2 * i + 1] = Math.sin(TAU * i / n); } } return TR[n]; }
export { AS, D2R, R2D, TAU, upAt, horizonApp, horizonTrue, trueToApp };
