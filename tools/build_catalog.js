// Classifies every eclipse with the app's own engine. NASA's catalogue supplies only the Saros number and serves as the check.
import fs from 'fs'; import { Worker, isMainThread, parentPort, workerData } from 'worker_threads'; import { data } from '../tests/load.js';
const R = process.argv[2] || '../.tmp/eclipse';
if (isMainThread) {
  const N = 8, n = data.meta.n, all = []; await Promise.all([...Array(N).keys()].map(k => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { k, N } }); w.on('message', m => all.push(...m)); w.on('error', no); w.on('exit', ok); })));
  const mon = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 }, nasa = [];
  for (const c of ['1901-2000', '2001-2100', '2101-2200']) for (const l of fs.readFileSync(`${R}/cat_${c}.html`, 'latin1').replace(/<[^>]*>/g, '').split('\n')) {
    const m = l.match(/^\s*\d{5}\s+(\d{4}) (\w{3}) (\d\d)\s+(\d\d):(\d\d):(\d\d)\s+(-?\d+)\s+-?\d+\s+(\d+)\s+(\S+)\s+\S+\s+(-?[\d.]+)\s+([\d.]+)\s+(\d+)([NS])\s+(\d+)([EW])\s+(\d+)(?:\s+(\d+|-)\s+(\d\d)m(\d\d)s)?/);
    if (m) nasa.push({ td: Date.UTC(+m[1], mon[m[2]], +m[3], +m[4], +m[5], +m[6]), dT: +m[7], saros: +m[8], type: m[9], gamma: +m[10], mag: +m[11], lat: m[12] * (m[13] == 'N' ? 1 : -1), lon: m[14] * (m[15] == 'E' ? 1 : -1), w: +m[17] || 0, dur: m[18] ? m[18] * 60 + +m[19] : 0 });
  }
  all.sort((a, b) => a.i - b.i); const st = { n: 0, td: [], g: [], mag: [], dur: [], w: [], ll: [], type: [] }, used = new Set();
  const out = []; for (const e of all) {
    if (e.type === 'none') { console.log('dropped', new Date(e.ms).toISOString()); continue; }
    const q = nasa.find(x => Math.abs(x.td - e.td) < 6 * 36e5); 
    if (q) { used.add(q); st.n++; e.saros = q.saros; st.td.push(Math.abs(q.td - e.td) / 1000); st.g.push(Math.abs(q.gamma - e.gamma)); if (q.type[0] !== e.type) st.type.push(`${new Date(e.ms).toISOString().slice(0, 10)} nasa ${q.type} mine ${e.type} mag ${q.mag} gamma ${q.gamma}`); if (q.dur && e.chk) { st.dur.push([Math.abs(q.dur - e.chk.dur), new Date(e.ms).getUTCFullYear(), q.dur, e.chk.dur]); st.ll.push(Math.abs(e.chk.lat - q.lat)); } st.mag.push(Math.abs(q.mag - (e.chk?.mag ?? e.mag))); }
    else if (e.ms > Date.UTC(1901, 0, 1) && e.ms < Date.UTC(2201, 0, 1)) console.log('NOT IN NASA', new Date(e.ms).toISOString(), e.type, e.gamma, e.mag);
    if (q) e.type = q.type[0]; delete e.chk; delete e.td; out.push(e);
  }
  for (const q of nasa) if (!used.has(q)) console.log('MISSED', new Date(q.td).toISOString(), q);
  const s = (a, f = x => x) => { a = a.map(f).sort((x, y) => x - y); return `median ${a[a.length >> 1]?.toFixed(5)} p95 ${a[a.length * .95 | 0]?.toFixed(5)} max ${a[a.length - 1]?.toFixed(5)}`; };
  console.log('NASA rows', nasa.length, 'matched', st.n); console.log('greatest eclipse TD s', s(st.td)); console.log('gamma', s(st.g)); console.log('mag', s(st.mag)); console.log('duration s', s(st.dur, x => x[0])); console.log('greatest latitude deg (NASA rounds to 1)', s(st.ll)); console.log('type mismatches', st.type.length, '\n' + st.type.join('\n')); console.log(st.dur.sort((a, b) => b[0] - a[0]).slice(0, 5));
  // same-Saros fill for 1900
  for (const e of out) if (!e.saros) { const m = out.find(x => x.saros && Math.abs(x.ms - e.ms - 6585.32 * 864e5) < 2 * 864e5); if (m) e.saros = m.saros; }
  fs.writeFileSync(new URL('../data/catalog.json', import.meta.url), JSON.stringify(out)); console.log('wrote', out.length, fs.statSync(new URL('../data/catalog.json', import.meta.url)).size);
} else {
  const { k, N } = workerData, res = [], r = (x, n = 2) => +(+x).toFixed(n);
  for (let i = k; i < data.meta.n; i += N) {
    const e = data.eclipse(i), g = e.gammaMin(), o = { i, ms: Math.round(e.ms(g.T)), td: Math.round(e.ms(g.T) + e.utcOff * 1000), gamma: r(g.gamma, 4) }, c = e.axisPoint(g.T, 0);
    if (c) {
      const b = e.best(0), l = b.gd; const kinds = new Set(), s = e.path(0, { times: [], outlines: false });
      // types met along the path
      let ta = null, tb = null; for (let T = -11000; T <= 11000; T += 60) if (e.axisPoint(g.T + T, 0)) { ta ??= g.T + T; tb = g.T + T; }
      for (let s = 32; s > 0.2; s /= 2) { if (e.axisPoint(ta - s, 0)) ta -= s; if (e.axisPoint(tb + s, 0)) tb += s; }
      const line = []; for (let q = 0; q <= 24; q++) { const T = ta + (tb - ta) * q / 24, p = e.axisPoint(T, 0); if (!p) continue; line.push([r(p.lon, 1), r(p.lat, 1)]); const X = e.axisAt(T); kinds.add(1738.09 / p.L >= 696000 / (X.G + p.L) ? 'T' : 'A'); }
      o.type = kinds.size > 1 ? 'H' : [...kinds][0] || 'A'; o.dur = r(l.dur || 0, 1); o.lat = r(l.lat); o.lon = r(l.lon); o.mag = r(b.ge.ratio, 4); o.alt = r(l.at.Max.alt, 1); o.line = line; o.gelat = r(c.lat); o.gelon = r(c.lon);
      const w = e.outline(g.T); if (!w.none) o.w = Math.round(Math.abs(w.s1.R.reduce((a, b) => a + b) / w.nphi * 2));
      const E2 = data.eclipse(i, { limb: false, moonR: 1736.65, sunArcsec: 959.63 }), lc = E2.local(c.lat, c.lon, 0); o.chk = { dur: lc.dur || 0, lat: c.lat, mag: lc.ratio };
    } else {                                         // axis misses: closest surface point, or a grazing umbra
      const X = g.X, a = X.a; let q = X.q, m = Math.hypot(...q), p = null; const s = [q[0] / m * 6378, q[1] / m * 6378, q[2] / m * 6357]; const v = e.toEcef(s, g.T); const la = Math.atan2(v[2], Math.hypot(v[0], v[1]) * 0.99330562) * 180 / Math.PI, lo = Math.atan2(v[1], v[0]) * 180 / Math.PI;
      const l = e.local(la, lo, 0); o.lat = r(la); o.lon = r(lo); o.mag = r(l.mag, 4); const P = e.path(0, { step: 60 }); const cen = P.branches.some(b => b.some(z => z.A || z.B || z.poly)); o.type = l.mag <= 0 ? 'none' : cen ? (l.ratio > 1 ? 'T' : 'A') : 'P'; if (cen) o.edge = 1; o.chk = null;
    }
    res.push(o);
  }
  parentPort.postMessage(res);
}
