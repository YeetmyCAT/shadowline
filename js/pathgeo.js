// Turns the engine's path rows into map shapes. The rounded ends (where only part of the shadow touches the Earth) are merged as true outlines.
import { wrapLon } from './engine.js';
const D = Math.PI / 180;
const near = (lon, ref) => lon + 360 * Math.round((ref - lon) / 360);
function proj(c) {                                   // azimuthal equidistant about c = [lon, lat]
  const sl = Math.sin(c[1] * D), cl = Math.cos(c[1] * D);
  return { f([lo, la]) { const s = Math.sin(la * D), k = Math.cos(la * D), dl = (lo - c[0]) * D, q = Math.min(1, Math.max(-1, sl * s + cl * k * Math.cos(dl))), r = Math.acos(q), m = r < 1e-9 ? 1 : r / Math.sin(r); return [m * k * Math.sin(dl) * 6371, m * (cl * s - sl * k * Math.cos(dl)) * 6371]; },
    i([x, y]) { x /= 6371; y /= 6371; const r = Math.hypot(x, y); if (r < 1e-9) return [...c]; const s = Math.sin(r), k = Math.cos(r); return [c[0] + Math.atan2(x * s, r * cl * k - y * sl * s) / D, Math.asin(Math.max(-1, Math.min(1, k * sl + y * s * cl / r))) / D]; } };
}
const okRing = r => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return Math.abs(a) > 1e-3; };
function cap(polys, pc) {
  if (!polys.length) return []; let x = 0, y = 0, z = 0; for (const p of polys) for (const [lo, la] of p) { x += Math.cos(la * D) * Math.cos(lo * D); y += Math.cos(la * D) * Math.sin(lo * D); z += Math.sin(la * D); }
  const P = proj([Math.atan2(y, x) / D, Math.atan2(z, Math.hypot(x, y)) / D]), R = polys.map(p => p.map(q => P.f(q).map(v => Math.round(v * 200) / 200))).filter(okRing).map(r => [[...r, r[0]]]); if (!R.length) return [];
  let U; try { U = pc.union(R[0], ...R.slice(1)); } catch { U = R.map(r => r); }
  return U.map(poly => poly.map(ring => { const o = []; let ref = null; const n = ring.length; for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n], L = i < n - 1 ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0, k = Math.max(1, Math.ceil(L / 150)); for (let j = 0; j < k; j++) { const g = P.i([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]); g[0] = near(g[0], ref ?? wrapLon(g[0])); ref = g[0]; o.push(g); } } o.push(o[0]); return o; }));
}
const line = (rows, k) => { const out = []; let run = [], ref = null; for (const r of rows) { const p = r[k]; if (!p || (run.length && Math.abs(near(p.lon, ref) - ref) > 60)) { if (run.length > 1) out.push(run); run = []; if (!p) continue; } const lo = run.length ? near(p.lon, ref) : wrapLon(p.lon); run.push([lo, p.lat]); ref = lo; } if (run.length > 1) out.push(run); return out; };
export function build(path, pc, durMax, ends) {        // ends: a path whose outlines close the rounded ends
  const res = { fill: [], A: [], B: [], center: [], T0: path.T0, h: path.h, sigma: path.sigma }; if (!path.branches.length) return res;
  const start = [], end = []; if (ends) for (const rows of ends.branches) { const ok = r => r.A && r.B; for (const r of rows) if (r.poly && !(ends.keep && ok(r))) (r.T < ends.T0 ? start : end).push(r.poly); } const lead = (durMax || 120) / 2 + (ends ? 70 : 25);
  for (const [bi, rows] of path.branches.entries()) {
    res.A.push(...line(rows, 'A')); res.B.push(...line(rows, 'B')); const both = r => r.A && r.B;
    let cen = null; for (const r of rows) if (r.c) { const p = { T: r.T, lat: r.c.lat, lon: wrapLon(r.c.lon), alt: r.c.alt, total: r.total, br: bi }; if (cen && Math.abs(near(p.lon, cen.at(-1).lon) - cen.at(-1).lon) > 60 && Math.abs(p.lat) < 80 && Math.abs(near(p.lon, cen.at(-1).lon) - cen.at(-1).lon) < 300) cen = null; if (!cen) res.center.push(cen = []); if (cen.length) p.lon = near(p.lon, cen.at(-1).lon); cen.push(p); }
    const first = rows.findIndex(both), last = rows.length - 1 - [...rows].reverse().findIndex(both);
    for (const r of rows) if (r.poly && !(path.keep && both(r))) (r.T < path.T0 ? start : end).push(r.poly);
    if (first < 0) continue; const T1 = rows[first].T + lead, T2 = rows[last].T - lead, Tm = (rows[first].T + rows[last].T) / 2; let ring = null;
    const flush = () => { if (ring && ring.a.length > 1) res.fill.push([[...ring.a, ...ring.b.reverse(), ring.a[0]]]); ring = null; };
    for (let i = first; i <= last; i++) {
      const r = rows[i], q = rows[i + 1]; if (!both(r)) { flush(); continue; } if (!q || !both(q)) { flush(); continue; }
      const quad = [[r.A.lon, r.A.lat], [q.A.lon, q.A.lat], [q.B.lon, q.B.lat], [r.B.lon, r.B.lat]];
      if (bi === 1) { (r.T < path.T0 ? start : end).push(quad); continue; } if (r.T < T1 && r.T < Tm) { start.push(quad); continue; } if (r.T >= T2 && r.T >= Tm) { flush(); end.push(quad); continue; }
      if (!ring) { const a = wrapLon(r.A.lon); ring = { a: [[a, r.A.lat]], b: [[near(r.B.lon, a), r.B.lat]] }; }
      const la = ring.a.at(-1)[0]; ring.a.push([near(q.A.lon, la), q.A.lat]); ring.b.push([near(q.B.lon, near(q.A.lon, la)), q.B.lat]); if (ring.a.length > 8) { flush(); }
    } flush();
  }
  if (path.branches.length > 1) for (const k of ['A', 'B', 'c']) {        // the path rounds the horizon: tie the two crossings together
    const [n, f] = path.branches; for (const s of [1, -1]) { const side = r => (r.T < path.T0) === (s > 0), g = L => { const o = L.filter(r => r[k] && side(r)); return s > 0 ? o[0] : o.at(-1); }, a = g(n), b = g(f); if (!a || !b || Math.abs(a.T - b.T) > 120) continue; const x = wrapLon(a[k].lon), y = near(b[k].lon, x); if (Math.abs(x - y) > 60 || Math.abs(a[k].lat - b[k].lat) > 20) continue; if (k === 'c') res.center.push([{ T: a.T, lat: a.c.lat, lon: x }, { T: b.T, lat: b.c.lat, lon: y }]); else res[k].push([[x, a[k].lat], [y, b[k].lat]]); }
  }
  res.capS = cap(start, pc); res.capE = cap(end, pc); res.fill.push(...res.capS, ...res.capE); return res;
}
