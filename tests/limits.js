// The path edge and the local solver are separate code. At an edge point the local solver must say "exactly grazing".
import { data, find } from './load.js';
const ds = process.argv.slice(2); for (const d of ds.length ? ds : ['2026-08-12', '2027-08-02', '2024-04-08', '2023-10-14', '2031-11-14', '2150-06-14', '2045-08-12']) {
  const e = data.eclipse(find(d)); for (const h of [0, 30.48, 45.72]) {
    const s = Date.now(), p = e.path(h), ms = Date.now() - s; for (const [bi, b] of p.branches.entries()) {
      const m = [], lo = []; b.forEach((r, i) => { if (i % 25 === 7) for (const q of [r.A, r.B]) if (q) { const l = e.local(q.lat, q.lon, h); if (l.margin === undefined) { m.push(NaN); continue; } 
        // margin (arcsec) to km on the plane of the sky at the Moon's distance
        (q.alt > 0.1 ? m : lo).push(l.margin / 206265 * 366000); } });
      const st = a => a.length ? `n${a.length} max|${Math.max(...a.map(Math.abs)).toFixed(3)}| km mean ${(a.reduce((x, y) => x + y, 0) / a.length).toFixed(3)}` : '-';
      console.log(d, 'h', h, 'branch', bi, 'rows', b.length, 'both', b.filter(r => r.A && r.B).length, 'edge error: high sun', st(m), '| low sun', st(lo), ms, 'ms');
    }
  }
}
