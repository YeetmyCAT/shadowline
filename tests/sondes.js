// Flies the balloon model against real radiosonde ascents (GPS positions, University of Wyoming BUFR archive).
import fs from 'fs'; import { fetchColumns, fly, distKm, posAtTime } from '../js/balloon.js';
const dir = process.argv[2]; fs.mkdirSync(dir, { recursive: true });
if (process.argv[3] !== 'fetch') { /* cached files only */ }
const st = ['72558', '72518', '72402', '72317', '72215', '72249', '72364', '72469', '72572', '72681', '72776', '72764', '72649', '72426', '74389'], days = ['2026-12-20 12:00:00', '2026-08-12 12:00:00'];
const res = [], med = a => [...a].sort((x, y) => x - y)[a.length >> 1];
async function one(id, day) {
  const f = `${dir}/${id}_${day.slice(0, 10)}.csv`; if (!fs.existsSync(f)) { if (process.argv[3] !== 'fetch') return; const r = await fetch(`https://weather.uwyo.edu/wsgi/sounding?datetime=${encodeURIComponent(day)}&id=${id}&src=BUFR&type=TEXT:CSV`, { signal: AbortSignal.timeout(30000) }); fs.writeFileSync(f, await r.text()); }
  const d = fs.readFileSync(f, 'utf8').split('\n').slice(1).map(l => l.split(',')).filter(c => c.length > 6).map(c => ({ t: Date.parse(c[0].replace(' ', 'T') + 'Z'), lon: +c[1], lat: +c[2], h: +c[4] * 6371008.8 / (6371008.8 - c[4]) })).filter(x => x.t && x.lat && x.h); if (d.length < 200) return;
  let k = 0; d.forEach((x, i) => { if (x.h > d[k].h) k = i; }); const a = d[0], b = d[k]; if (b.h < 20000) return; const asc = (b.h - a.h) / (b.t - a.t) * 1000, mid = d[k >> 1];
  const cols = await fetchColumns([[a.lat, a.lon], [mid.lat, mid.lon], [b.lat, b.lon]].filter((p, i, A) => A.findIndex(r => Math.hypot(r[0] - p[0], r[1] - p[1]) < .1) === i), a.t - 36e5, b.t + 36e5);
  const fl = fly(cols, a, a.t, { ascent: asc, descent: 6, burst: b.h, ground: a.h }), e = h => { const q = d.find(x => x.h > h); return q ? distKm(posAtTime(fl, q.t), q) : NaN; };
  // same flight but matching height instead of a constant climb rate, to separate wind error from climb-rate error
  const eh = h => { const q = d.find(x => x.h > h), m = fl.pts.find(x => x.h >= h); return q && m ? distKm(m, q) : NaN; };
  res.push({ id, day: day.slice(0, 10), burst: b.h, drift: distKm(a, b), eB: distKm(fl.burst, b), e18: e(18000), h18: eh(18000) });
}
const q = days.flatMap(d => st.map(s => [s, d])), run = async () => { while (q.length) { const [s, d] = q.shift(); try { await one(s, d); } catch (e) { console.log(s, d, e.message); } } }; await Promise.all([run(), run(), run()]);
for (const r of res) console.log(r.day, r.id, 'top', (r.burst / 1000).toFixed(1), 'km | drift', r.drift.toFixed(0).padStart(4), 'km | error at 18 km', r.e18.toFixed(1).padStart(5), '| at top', r.eB.toFixed(1).padStart(5));
const hi = res.filter(r => r.burst > 28000), s = a => `median ${med(a).toFixed(1)} km, 80% within ${[...a].sort((x, y) => x - y)[Math.floor(a.length * .8)].toFixed(1)} km`; console.log(res.length, 'flights | drift', s(res.map(r => r.drift)), '| error at top', s(res.map(r => r.eB)), '|', hi.length, 'above 28 km:', s(hi.map(r => r.eB)));
