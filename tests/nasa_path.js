// Compares path limits, centre line, duration and width with NASA's published path tables (same Delta T and Moon radius as NASA).
import fs from 'fs'; import { data, find } from './load.js'; import { geo2ecef } from '../js/engine.js';
const R = process.argv[2] || '../.tmp/eclipse', km = (a, b) => Math.hypot(...geo2ecef(a[0], a[1], 0).map((x, i) => x - geo2ecef(b[0], b[1], 0)[i]));
for (const [f, d, dT] of [['p2026', '2026-08-12', null], ['p2027', '2027-08-02', null]]) {
  const rows = fs.readFileSync(`${R}/${f}.html`, 'latin1').replace(/<[^>]*>/g, '').split('\n').map(l => l.match(/^\s*(\d\d):(\d\d)\s+(\d+) ([\d.]+)([NS]) (\d+) ([\d.]+)([EW])\s+(\d+) ([\d.]+)([NS]) (\d+) ([\d.]+)([EW])\s+(\d+) ([\d.]+)([NS]) (\d+) ([\d.]+)([EW])\s+([\d.]+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d\d)m([\d.]+)s/)).filter(Boolean);
  const ll = (m, k) => [(+m[k] + m[k + 1] / 60) * (m[k + 2] === 'N' ? 1 : -1), (+m[k + 3] + m[k + 4] / 60) * (m[k + 5] === 'E' ? 1 : -1)];
  for (const tryDT of [69.2, 72.8, 75.4, 77.1, 78.4]) {
    const e = data.eclipse(find(d), { dT: tryDT, limb: false, moonR: 1736.65, sunArcsec: 959.63 }); e.utcOff = tryDT; const base = Date.parse(d), err = { c: [], n: [], s: [], dur: [] };
    for (const m of rows.filter((_, i) => i % 6 === 3)) { const T = e.fromMs(base + (m[1] * 60 + +m[2]) * 6e4), c = e.axisPoint(T, 0); if (!c) continue; err.c.push(km([c.lat, c.lon], ll(m, 15))); err.dur.push((e.local(c.lat, c.lon, 0).dur || 0) - (m[25] * 60 + +m[26])); if (tryDT > 0) { const p = e.path(0, { times: [T - 5, T], outlines: false }).branches[0]?.[1]; if (p?.A && p.B) { const a = [p.A.lat, p.A.lon], b = [p.B.lat, p.B.lon], N = ll(m, 3), S = ll(m, 9); err.n.push(Math.min(km(a, N), km(b, N))); err.s.push(Math.min(km(a, S), km(b, S))); } } }
    const s = a => `mean ${(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2)} max ${Math.max(...a.map(Math.abs)).toFixed(2)}`; console.log(d, 'dT', tryDT, rows.length, 'rows | centre km', s(err.c), '| N', s(err.n), '| S', s(err.s), '| duration s', s(err.dur));
  }
}
