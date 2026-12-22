// Heavy eclipse work off the main thread.
import { Data, R2D } from './engine.js'; import { build } from './pathgeo.js'; import * as dem from './dem.js'; import pc from '../vendor/polygon-clipping.js';
let data; const ecl = new Map(), get = (i, o = {}) => { const k = i + JSON.stringify(o); if (!ecl.has(k)) { if (ecl.size > 6) ecl.clear(); ecl.set(k, data.eclipse(i, o)); } return ecl.get(k); };
const lite = l => l && { lat: l.lat, lon: l.lon, h: l.h, T: l.T, kind: l.kind, dur: l.dur || 0, durSeen: l.durSeen || 0, mag: l.mag, ratio: l.ratio, obsc: l.obsc, C1: l.C1, C2: l.C2, C3: l.C3, C4: l.C4, at: l.at, visible: l.visible, maxUp: l.maxUp, margin: l.margin, sunrise: l.sunrise, sunset: l.sunset };
const ends = {};
const ops = {
  async init({ eph, meta, limb }) { data = new Data(eph, meta, limb); return true; },
  async path({ i, h, opt, terrain, dur }) {
    const e = get(i, opt); let P = e.path(h, {}); 
    if (terrain && h === 0) { const pts = []; for (const b of P.branches) for (const r of b) for (const k of ['A', 'B']) if (r[k]) pts.push([r[k].lon, r[k].lat]); await dem.preload(pts, 7, 130); P = e.path(0, { terrain: (la, lo) => Math.max(0, dem.sample(la, lo, 7) || 0) / 1000 }); }
    return build(P, pc, dur);
  },
  /* Close-up of the edge with terrain at the zoom of the map: shows the ragged limits. */
  async detail({ i, opt, box, zoom, h, dur }) {
    const e = get(i, opt), g = e.gammaMin(), Z = Math.min(12, Math.max(8, Math.round(zoom))), inb = p => p && p.lat > box[1] && p.lat < box[3] && ((p.lon - box[0]) % 360 + 360) % 360 < box[2] - box[0]; let a = null, b = null;
    const P0 = e.path(h, { step: 12, outlines: false }); for (const rows of P0.branches) for (let k = 0; k < rows.length; k++) { const r = rows[k], hit = inb(r.A) || inb(r.B); if (hit) { const p = rows[k - 1]?.T ?? r.T, q = rows[k + 1]?.T ?? r.T; a = a === null ? p : Math.min(a, p); b = b === null ? q : Math.max(b, q); } } if (a === null) return null;
    const n = 420, times = []; for (let k = 0; k <= n; k++) times.push(a + (b - a) * k / n); for (const rows of P0.branches) for (const r of rows) if (r.T < a || r.T > b) times.push(r.T); times.sort((x, y) => x - y); for (let k = times.length - 1; k > 0; k--) if (times[k] === times[k - 1]) times.splice(k, 1); const rough = e.path(h, { times: [...times], outlines: false }), pts = []; for (const rows of rough.branches) for (const r of rows) for (const k of ['A', 'B']) if (inb(r[k])) pts.push([r[k].lon, r[k].lat]);
    const ek = i + JSON.stringify(opt) + h; if (ends.k !== ek) { ends.k = ek; ends.p = e.path(h, {}); } if (h > 0) return build(rough, pc, dur, ends.p); await dem.preload(pts, Z, 60); return build(e.path(0, { times, outlines: false, terrain: (la, lo) => Math.max(0, dem.sample(la, lo, Z) || 0) / 1000 }), pc, dur, ends.p);
  },
  async best({ i, h, opt }) { const b = get(i, opt).best(h); return b && { gd: lite(b.gd), ge: lite(b.ge) }; },
  /* Points along the centre line at height h, for the site finder and the altitude table. */
  async along({ i, h, opt, n = 80 }) {
    const e = get(i, opt), g = e.gammaMin(), ts = []; for (let T = -10800; T <= 10800; T += 30) if (e.axisPoint(g.T + T, h)) ts.push(g.T + T); if (!ts.length) return []; const a = ts[0], b = ts.at(-1), out = [];
    for (let k = 0; k <= n; k++) { const T = a + (b - a) * (k + .001) / (n + .002), p = e.axisPoint(T, h); if (!p) continue; const l = e.local(p.lat, p.lon, h), o = lite(l); o.lon = ((p.lon + 540) % 360) - 180; const gp = e.axisPoint(T, 0); o.axisT = T; o.ground = gp && { lat: gp.lat, lon: ((gp.lon + 540) % 360) - 180, alt: gp.alt * R2D }; const O = e.outline(T); o.half = O.none ? 0 : O.s1.R.reduce((x, y) => x + y, 0) / O.nphi; out.push(o); } return out;
  },
  /* Best point near a place, for every altitude. */
  async column({ i, lat, lon, hs, opt }) {
    const e = get(i, opt), out = [], c = Math.cos(lat / R2D), g0 = e.gammaMin().T; const d2 = p => p ? ((p.lon - lon + 540) % 360 - 180) ** 2 * c * c + (p.lat - lat) ** 2 : 1e9;
    for (const h of hs) { let bT = null, bd = 1e8; for (let T = -10800; T <= 10800; T += 30) { const d = d2(e.axisPoint(g0 + T, h)); if (d < bd) { bd = d; bT = g0 + T; } } if (bT === null) { out.push({ h, none: true }); continue; } let a = bT - 30, b = bT + 30; for (let k = 0; k < 24; k++) { const x = a + (b - a) / 3, y = b - (b - a) / 3; if (d2(e.axisPoint(x, h)) < d2(e.axisPoint(y, h))) b = y; else a = x; } const p = e.axisPoint((a + b) / 2, h); if (!p) { out.push({ h, none: true }); continue; } const o = lite(e.local(p.lat, p.lon, h)); o.lon = ((p.lon + 540) % 360) - 180; o.here = lite(e.local(lat, lon, h)); out.push(o); } return out;
  },
  async locals({ i, pts, opt }) { const e = get(i, opt); return pts.map(p => lite(e.local(p.lat, p.lon, p.h))); },
  /* Every eclipse 1900-2200 as seen from one place. */
  async fromHere({ lat, lon, h }) { const r = []; for (let i = 0; i < data.meta.n; i++) { const e = data.eclipse(i), l = e.local(lat, lon, h); if (l.kind !== 'none' && l.visible) r.push({ i, ms: e.ms(l.T), kind: l.dur && !l.durSeen ? 'partial' : l.kind, dur: l.durSeen || 0, obsc: l.obsc, alt: l.at.Max.app, up: l.maxUp }); if (i % 60 === 59) postMessage({ progress: i / data.meta.n }); } return r; },
};
onmessage = async ({ data: m }) => { try { postMessage({ id: m.id, ok: await ops[m.op](m.a) }); } catch (e) { postMessage({ id: m.id, err: e.message + '\n' + e.stack }); } };
